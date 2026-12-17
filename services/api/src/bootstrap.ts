import { makeQuota } from "./lib/quota";
import { loadConfig, type Config } from "./config";
import type { Deps } from "./deps";
import { makeAuthMiddleware } from "./auth/middleware";
import { makeAuthService } from "./auth/service";
import { HttpEngineClient, type EngineClient } from "./engine/client";
import { makeAudit } from "./lib/audit";
import { makeEvents } from "./lib/events";
import { makeJobs } from "./lib/jobs";
import { makeLogger } from "./lib/logger";
import { makeMailer, type Mailer } from "./lib/mailer";
import { makeDb } from "./lib/prisma";
import { makeStorage, type Storage } from "./lib/storage";
import { makeHumanCheck, type HumanCheck } from "./lib/human";
import { makeMetrics } from "./lib/metrics";
import { instrumentEngine } from "./engine/instrument";
import { registerJobs } from "./jobs";

export function buildDeps(cfg: Config = loadConfig(), overrides: Partial<{ engine: EngineClient; mailer: Mailer; storage: Storage; human: HumanCheck }> = {}): Deps {
  const log = makeLogger(cfg.NODE_ENV === "test" ? "silent" : cfg.LOG_LEVEL);
  const { db, unscopedDb } = makeDb(cfg.DATABASE_URL);
  const audit = makeAudit(unscopedDb, cfg.SESSION_SECRET);
  const mailer = overrides.mailer ?? makeMailer(cfg, log);
  const storage = overrides.storage ?? makeStorage(cfg);
  const metrics = makeMetrics();
  const engine = instrumentEngine(overrides.engine ?? new HttpEngineClient({ baseUrl: cfg.ENGINE_URL, internalKey: cfg.ENGINE_INTERNAL_KEY, timeoutMs: cfg.ENGINE_TIMEOUT_MS }), metrics);
  const auth = makeAuthService({ cfg, db: unscopedDb, audit, mailer });
  const mw = makeAuthMiddleware(cfg, unscopedDb);
  const jobs = makeJobs(unscopedDb, log, { pollMs: cfg.JOBS_POLL_MS, backoffMs: cfg.JOBS_BACKOFF_MS, staleLockMs: cfg.JOBS_STALE_LOCK_MS, concurrency: cfg.JOBS_CONCURRENCY, metrics });
  const deps: Deps = { cfg, log, db, unscopedDb, audit, mailer, storage, engine, auth, mw, jobs, events: makeEvents(), quota: makeQuota(unscopedDb), metrics, human: overrides.human ?? makeHumanCheck(cfg) };
  registerJobs(deps);
  return deps;
}
