import { hostname } from "node:os";
import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import type { Logger } from "./logger";
import type { UnscopedDb } from "./prisma";
import type { Metrics } from "./metrics";

/**
 * Durable background jobs in Postgres (ADR-12, implemented 2026-11-26; replaces the in-process runner).
 *
 * - A job is a handler name plus a payload of ids only (never patient data).
 * - Every API instance may run the worker. Jobs are claimed with `FOR UPDATE SKIP LOCKED`, so each attempt runs on one
 *   instance only, and jobs survive restarts and deploys.
 * - A failed attempt is retried with exponential backoff until `maxAttempts`, then marked FAILED with its last error.
 * - A job whose worker died mid-run is claimed again once its lock is older than `staleLockMs`. Handlers must therefore be
 *   idempotent (safe to run twice).
 * - Recurring work (retention sweeps) uses `every()`: each instance tries to enqueue one job per time slot, and the unique
 *   `dedupeKey` lets only the first one in.
 */
export interface JobContext { attempt: number; jobId: string; log: Logger }
export type JobHandler = (payload: Record<string, unknown>, ctx: JobContext) => Promise<void>;
export interface EnqueueOptions { runAt?: Date; dedupeKey?: string; maxAttempts?: number }

export interface Jobs {
  register(name: string, handler: JobHandler): void;
  /** Returns the job id, or null when a job with the same dedupeKey already exists. */
  enqueue(name: string, payload?: Record<string, unknown>, opts?: EnqueueOptions): Promise<string | null>;
  /** Enqueue `name` once per `everyMs` slot across all instances, while the worker runs. */
  every(name: string, everyMs: number): void;
  /** Claim and run up to `batch` due jobs. Returns how many ran. */
  runOnce(batch?: number): Promise<number>;
  /** Run due jobs until none are left (tests, graceful shutdown). */
  drain(): Promise<void>;
  start(): void;
  stop(): Promise<void>;
}

export interface JobsOptions { pollMs: number; backoffMs: number; staleLockMs: number; concurrency: number; metrics?: Metrics }

/** Prisma stores DateTime columns as UTC wall-clock `timestamp` values, so raw SQL must compare against UTC too: a bare now()
 *  is converted with the session time zone (Africa/Lagos on a developer machine) and would be an hour off. */
const NOW = Prisma.sql`(now() AT TIME ZONE 'UTC')`;
const utc = (d: Date) => Prisma.sql`(${d}::timestamptz AT TIME ZONE 'UTC')`;

interface ClaimedJob { id: string; name: string; payload: Prisma.JsonValue; attempts: number; maxAttempts: number }

export function makeJobs(db: UnscopedDb, log: Logger, opts: JobsOptions): Jobs {
  const handlers = new Map<string, JobHandler>();
  const recurring: { name: string; everyMs: number; timer?: NodeJS.Timeout }[] = [];
  const workerId = `${hostname()}:${process.pid}:${randomUUID().slice(0, 8)}`;
  let poller: NodeJS.Timeout | null = null;
  let inFlight: Promise<unknown> = Promise.resolve();
  let stopping = false;

  const claim = async (batch: number): Promise<ClaimedJob[]> => db.$queryRaw<ClaimedJob[]>`
    UPDATE "jobs" SET "status" = 'RUNNING', "lockedAt" = ${NOW}, "lockedBy" = ${workerId}, "attempts" = "attempts" + 1
    WHERE "id" IN (
      SELECT "id" FROM "jobs"
      WHERE ("status" = 'QUEUED' AND "runAt" <= ${NOW})
         OR ("status" = 'RUNNING' AND "lockedAt" < ${NOW} - make_interval(secs => ${opts.staleLockMs / 1000}))
      ORDER BY "runAt" LIMIT ${batch}
      FOR UPDATE SKIP LOCKED)
    RETURNING "id", "name", "payload", "attempts", "maxAttempts"`;

  const runJob = async (j: ClaimedJob) => {
    const handler = handlers.get(j.name);
    const started = Date.now();
    const jl = log.child({ job: j.name, jobId: j.id, attempt: j.attempts });
    try {
      if (!handler) throw new Error(`no handler registered for job "${j.name}"`);
      await handler((j.payload ?? {}) as Record<string, unknown>, { attempt: j.attempts, jobId: j.id, log: jl });
      await db.job.update({ where: { id: j.id }, data: { status: "DONE", finishedAt: new Date(), lockedAt: null, lockedBy: null, lastError: null } });
      opts.metrics?.jobFinished(j.name, "done", Date.now() - started);
    } catch (e) {
      const err = String((e as Error)?.message ?? e).slice(0, 500);
      const last = j.attempts >= j.maxAttempts;
      const delay = opts.backoffMs * 2 ** (j.attempts - 1);
      await db.job.update({
        where: { id: j.id },
        data: last
          ? { status: "FAILED", finishedAt: new Date(), lockedAt: null, lockedBy: null, lastError: err }
          : { status: "QUEUED", runAt: new Date(Date.now() + delay), lockedAt: null, lockedBy: null, lastError: err },
      });
      opts.metrics?.jobFinished(j.name, last ? "failed" : "retry", Date.now() - started);
      if (last) jl.error({ err }, "job failed for good"); else jl.warn({ err, retryInMs: delay }, "job failed; will retry");
    }
  };

  const runOnce = async (batch = opts.concurrency) => {
    const jobs = await claim(batch);
    await Promise.all(jobs.map(runJob));
    return jobs.length;
  };

  const tick = () => {
    if (stopping) return;
    inFlight = runOnce()
      .catch((e) => log.warn({ err: (e as Error).message }, "job poll failed"))
      .finally(() => { if (!stopping) poller = setTimeout(tick, opts.pollMs); });
  };

  const enqueue: Jobs["enqueue"] = async (name, payload = {}, o = {}) => {
    if (!handlers.has(name)) throw new Error(`enqueue: unknown job "${name}"`);
    const rows = await db.$queryRaw<{ id: string }[]>`
      INSERT INTO "jobs" ("id", "name", "payload", "maxAttempts", "runAt", "dedupeKey")
      VALUES (${randomUUID()}::uuid, ${name}, ${JSON.stringify(payload)}::jsonb, ${o.maxAttempts ?? 3}, ${utc(o.runAt ?? new Date())}, ${o.dedupeKey ?? null})
      ON CONFLICT ("dedupeKey") DO NOTHING
      RETURNING "id"`;
    return rows[0]?.id ?? null;
  };

  const enqueueSlot = (r: { name: string; everyMs: number }) => {
    const slot = Math.floor(Date.now() / r.everyMs);
    return enqueue(r.name, {}, { dedupeKey: `${r.name}:${slot}`, maxAttempts: 1 })
      .catch((e) => log.warn({ job: r.name, err: (e as Error).message }, "could not schedule recurring job"));
  };

  return {
    register(name, handler) { handlers.set(name, handler); },
    enqueue,
    every(name, everyMs) { recurring.push({ name, everyMs }); },
    runOnce,
    async drain() {
      await inFlight;
      while ((await runOnce(50)) > 0) { /* keep going until nothing is due */ }
    },
    start() {
      stopping = false;
      for (const r of recurring) { void enqueueSlot(r); r.timer = setInterval(() => void enqueueSlot(r), Math.min(r.everyMs, 5 * 60_000)); r.timer.unref(); }
      tick();
      log.info({ workerId, handlers: [...handlers.keys()] }, "job worker started");
    },
    async stop() {
      stopping = true;
      if (poller) clearTimeout(poller);
      for (const r of recurring) if (r.timer) clearInterval(r.timer);
      await inFlight;
    },
  };
}
