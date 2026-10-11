import { makeVatarClient, type VatarClient } from "./lib/vatar";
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

export function buildDeps(cfg: Config = loadConfig(), overrides: Partial<{ engine: EngineClient; mailer: Mailer; storage: Storage; vatar: VatarClient }> = {}): Deps {
  const log = makeLogger(cfg.NODE_ENV === "test" ? "silent" : cfg.LOG_LEVEL);
  const { db, unscopedDb } = makeDb(cfg.DATABASE_URL);
  const audit = makeAudit(unscopedDb, cfg.SESSION_SECRET);
  const mailer = overrides.mailer ?? makeMailer(cfg, log);
  const storage = overrides.storage ?? makeStorage(cfg);
  const engine = overrides.engine ?? new HttpEngineClient({ baseUrl: cfg.ENGINE_URL, internalKey: cfg.ENGINE_INTERNAL_KEY, timeoutMs: cfg.ENGINE_TIMEOUT_MS });
  const auth = makeAuthService({ cfg, db: unscopedDb, audit, mailer });
  const mw = makeAuthMiddleware(cfg, unscopedDb);
  return { cfg, log, db, unscopedDb, audit, mailer, storage, engine, auth, mw, jobs: makeJobs(log), events: makeEvents(), quota: makeQuota(unscopedDb), vatar: overrides.vatar ?? makeVatarClient(cfg) };
}
