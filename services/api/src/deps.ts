import type { Config } from "./config";
import type { Audit } from "./lib/audit";
import type { Logger } from "./lib/logger";
import type { Mailer } from "./lib/mailer";
import type { Db, UnscopedDb } from "./lib/prisma";
import type { Storage } from "./lib/storage";
import type { AuthService } from "./auth/service";
import type { AuthMiddleware } from "./auth/middleware";
import type { EngineClient } from "./engine/client";
import type { Jobs } from "./lib/jobs";
import type { Events } from "./lib/events";
import type { Quota } from "./lib/quota";
import type { Metrics } from "./lib/metrics";
import type { HumanCheck } from "./lib/human";

/** Everything a module needs, injected once at startup (and replaced with fakes in tests). */
export interface Deps {
  cfg: Config;
  log: Logger;
  db: Db;                 // tenant-guarded
  unscopedDb: UnscopedDb; // auth/jobs only (allow-listed by test/tenancy.test.ts)
  audit: Audit;
  mailer: Mailer;
  storage: Storage;
  engine: EngineClient;
  auth: AuthService;
  mw: AuthMiddleware;
  jobs: Jobs;
  events: Events;
  quota: Quota;           // shared counters (rate limits, daily AI caps) in Postgres
  metrics: Metrics;       // Prometheus counters/histograms (GET /metrics)
  human: HumanCheck;      // public-triage bot protection (Turnstile → short-lived pass)
}
