import type { Logger } from "./logger";

/** Minimal in-process job runner with retries (docs/04 ADR-12: swapped for a Postgres queue when we scale past one instance). */
export interface Jobs { enqueue(name: string, fn: () => Promise<void>): void; drain(): Promise<void> }

export function makeJobs(log: Logger, opts = { attempts: 3, baseDelayMs: 500 }): Jobs {
  const running = new Set<Promise<void>>();
  const run = async (name: string, fn: () => Promise<void>) => {
    for (let i = 1; i <= opts.attempts; i++) {
      try { await fn(); return; } catch (e) {
        log.warn({ job: name, attempt: i, err: (e as Error).message }, "job failed");
        if (i < opts.attempts) await new Promise((r) => setTimeout(r, opts.baseDelayMs * i));
      }
    }
    log.error({ job: name }, "job exhausted retries");
  };
  return {
    enqueue(name, fn) { const p = run(name, fn).finally(() => running.delete(p)); running.add(p); },
    async drain() { while (running.size) await Promise.all([...running]); },
  };
}
