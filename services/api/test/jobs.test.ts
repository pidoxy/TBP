import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { makeJobs } from "../src/lib/jobs";
import { makeLogger } from "../src/lib/logger";
import { makeMetrics } from "../src/lib/metrics";
import { sweepRetention } from "../src/lib/retention";
import { resetDb, startHarness, type Harness } from "./helpers";

let h: Harness;
beforeAll(async () => { h = await startHarness({ METRICS_TOKEN: "metrics-token-0123456789abcdef" }); });
afterAll(async () => { await h.close(); });
beforeEach(async () => { await resetDb(h); });

const log = makeLogger("silent");
const mk = (over: Partial<Parameters<typeof makeJobs>[2]> = {}) =>
  makeJobs(h.deps.unscopedDb, log, { pollMs: 20, backoffMs: 0, staleLockMs: 60_000, concurrency: 4, ...over });

describe("durable job queue (ADR-12)", () => {
  it("persists a job and runs it exactly once, even with two workers draining at the same time", async () => {
    const ran: string[] = [];
    const a = mk(), b = mk();
    for (const w of [a, b]) w.register("t.once", async (p) => { ran.push(String(p.n)); await new Promise((r) => setTimeout(r, 20)); });
    for (let n = 0; n < 12; n++) await a.enqueue("t.once", { n });
    await Promise.all([a.drain(), b.drain()]);
    expect(ran.sort()).toEqual(Array.from({ length: 12 }, (_, n) => String(n)).sort());
    expect(await h.deps.unscopedDb.job.count({ where: { status: "DONE" } })).toBe(12);
  });

  it("retries with backoff, then marks FAILED with the last error", async () => {
    let tries = 0;
    const w = mk();
    w.register("t.fail", async () => { tries++; throw new Error(`nope ${tries}`); });
    await w.enqueue("t.fail", {}, { maxAttempts: 3 });
    await w.drain();
    const j = await h.deps.unscopedDb.job.findFirstOrThrow({ where: { name: "t.fail" } });
    expect(tries).toBe(3);
    expect(j).toMatchObject({ status: "FAILED", attempts: 3, lastError: "nope 3" });
  });

  it("waits for the backoff before the next attempt", async () => {
    const w = mk({ backoffMs: 60_000 });
    let tries = 0;
    w.register("t.slow", async () => { tries++; throw new Error("x"); });
    await w.enqueue("t.slow");
    await w.drain();
    const j = await h.deps.unscopedDb.job.findFirstOrThrow({ where: { name: "t.slow" } });
    expect(tries).toBe(1);
    expect(j.status).toBe("QUEUED");
    expect(j.runAt.getTime()).toBeGreaterThan(Date.now() + 50_000);
  });

  it("re-claims a job whose worker died mid-run (stale lock)", async () => {
    const w = mk({ staleLockMs: 1_000 });
    let ran = 0;
    w.register("t.crash", async () => { ran++; });
    const id = (await w.enqueue("t.crash"))!;
    await h.deps.unscopedDb.job.update({ where: { id }, data: { status: "RUNNING", lockedAt: new Date(Date.now() - 5_000), lockedBy: "dead-worker", attempts: 1 } });
    await w.drain();
    expect(ran).toBe(1);
    expect((await h.deps.unscopedDb.job.findUniqueOrThrow({ where: { id } })).status).toBe("DONE");
  });

  it("dedupes by key, so recurring jobs are enqueued once per slot across instances", async () => {
    const a = mk(), b = mk();
    for (const w of [a, b]) w.register("t.tick", async () => undefined);
    const ids = await Promise.all([a.enqueue("t.tick", {}, { dedupeKey: "t.tick:1" }), b.enqueue("t.tick", {}, { dedupeKey: "t.tick:1" })]);
    expect(ids.filter(Boolean)).toHaveLength(1);
  });

  it("refuses to enqueue a job with no handler (typos fail loudly)", async () => {
    await expect(mk().enqueue("t.unknown")).rejects.toThrow(/unknown job/);
  });

  it("the worker loop picks up work on its own and stops cleanly", async () => {
    const w = mk();
    let ran = 0;
    w.register("t.loop", async () => { ran++; });
    w.start();
    await w.enqueue("t.loop");
    for (let i = 0; i < 50 && ran === 0; i++) await new Promise((r) => setTimeout(r, 20));
    await w.stop();
    expect(ran).toBe(1);
  });
});

describe("retention sweep (PRD §9.3)", () => {
  it("deletes only rows past their retention period", async () => {
    const db = h.deps.unscopedDb;
    const old = new Date(Date.now() - 40 * 86_400_000);
    await db.publicTriageSession.createMany({ data: [
      { languageSetting: "EN", expiresAt: new Date(Date.now() - 1000) },
      { languageSetting: "EN", expiresAt: new Date(Date.now() + 86_400_000) },
    ] });
    await db.rateCounter.createMany({ data: [{ key: "old", windowStart: old, count: 1 }, { key: "new", windowStart: new Date(), count: 1 }] });
    await db.idempotencyKey.createMany({ data: [
      { userId: "00000000-0000-4000-8000-000000000001", key: "a", organizationId: "00000000-0000-4000-8000-000000000009", scope: "s", requestHash: "h", createdAt: new Date(Date.now() - 25 * 3_600_000) },
      { userId: "00000000-0000-4000-8000-000000000001", key: "b", organizationId: "00000000-0000-4000-8000-000000000009", scope: "s", requestHash: "h" },
    ] });
    await db.job.createMany({ data: [
      { name: "x", status: "DONE", finishedAt: old }, { name: "x", status: "DONE", finishedAt: new Date() }, { name: "x", status: "QUEUED" },
    ] });
    const out = await sweepRetention(db, log);
    expect(out).toMatchObject({ publicSessions: 1, rateCounters: 1, idempotencyKeys: 1, doneJobs: 1 });
    expect(await db.publicTriageSession.count()).toBe(1);
    expect(await db.rateCounter.findMany({ select: { key: true } })).toEqual([{ key: "new" }]);
    expect(await db.job.count()).toBe(2);
  });

  it("is registered as a recurring job in the API", async () => {
    const id = await h.deps.jobs.enqueue("retention.sweep");
    expect(id).toBeTruthy();
    await h.deps.jobs.drain();
    expect((await h.deps.unscopedDb.job.findUniqueOrThrow({ where: { id: id! } })).status).toBe("DONE");
  });
});

describe("metrics (NFR-09)", () => {
  it("is token-protected and reports route templates, never raw ids", async () => {
    await fetch(`${h.url}/api/v1/patients/7d1c1c1e-0000-4000-8000-000000000000`, { headers: { origin: "http://localhost:3000" } });
    expect((await fetch(`${h.url}/metrics`)).status).toBe(401);
    const res = await fetch(`${h.url}/metrics`, { headers: { authorization: "Bearer metrics-token-0123456789abcdef" } });
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain("aidcare_http_request_duration_ms_count");
    expect(body).toContain('route="/patients/:id"');   // the route template
    expect(body).not.toContain("7d1c1c1e");
  });

  it("is switched off when no token is configured", async () => {
    const h2 = await startHarness({ METRICS_TOKEN: undefined });
    try { expect((await fetch(`${h2.url}/metrics`)).status).toBe(404); } finally { await h2.close(); }
  });

  it("counts engine calls by operation and outcome", () => {
    const m = makeMetrics();
    m.engineCall("triageTurn", "ok", 120);
    m.engineCall("triageTurn", "error", 30_000);
    const t = m.render();
    expect(t).toMatch(/aidcare_engine_call_duration_ms_count\{op="triageTurn",outcome="ok"\} 1/);
    expect(t).toMatch(/aidcare_engine_call_duration_ms_count\{op="triageTurn",outcome="error"\} 1/);
  });
});
