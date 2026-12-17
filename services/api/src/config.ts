import { z } from "zod";

const bool = z.enum(["true", "false"]).transform((v) => v === "true");

const Schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().default(4000),
  DATABASE_URL: z.string().min(1),
  APP_BASE_URL: z.string().url().default("http://localhost:3000"),
  CORS_ORIGIN: z.string().min(1).default("http://localhost:3000"),
  SESSION_SECRET: z.string().min(32, "SESSION_SECRET must be at least 32 chars"),
  ACCESS_TTL_MIN: z.coerce.number().int().positive().default(15),
  REFRESH_TTL_DAYS: z.coerce.number().int().positive().default(30),
  COOKIE_SECURE: bool.optional(),
  ENGINE_URL: z.string().url().default("http://localhost:8000"),
  ENGINE_INTERNAL_KEY: z.string().min(16, "ENGINE_INTERNAL_KEY must be at least 16 chars"),
  ENGINE_TIMEOUT_MS: z.coerce.number().int().positive().default(60_000),
  STORAGE_DRIVER: z.enum(["fs", "memory", "s3"]).default("fs"),
  STORAGE_ALLOW_FS_IN_PROD: bool.default("false"),
  STORAGE_ENDPOINT: z.string().url().optional(),         // R2 / MinIO / any S3-compatible endpoint; omit for AWS S3
  STORAGE_REGION: z.string().default("auto"),
  STORAGE_BUCKET: z.string().optional(),
  STORAGE_KEY_ID: z.string().optional(),
  STORAGE_SECRET: z.string().optional(),
  STORAGE_FORCE_PATH_STYLE: bool.default("false"),
  STORAGE_DIR: z.string().default("./.storage"),
  EMAIL_DRIVER: z.enum(["console", "smtp", "memory"]).default("console"),
  EMAIL_FROM: z.string().default("AidCare <no-reply@aidcare.pidoxy.com>"),
  EMAIL_HOST: z.string().optional(),
  EMAIL_PORT: z.coerce.number().int().optional(),
  EMAIL_USERNAME: z.string().optional(),
  EMAIL_PASSWORD: z.string().optional(),
  LOG_LEVEL: z.string().default("info"),
  RATE_LIMIT_ENABLED: bool.default("true"),
  PUBLIC_TRIAGE_ENABLED: bool.default("true"),
  ENABLE_MIXED_LANGUAGE: bool.default("false"),   // "Mixed (auto)" language setting: off for now (owner, 2026-10-11); existing MIXED consultations keep working
  PUBLIC_TRIAGE_PER_IP_10MIN: z.coerce.number().int().default(20),
  PUBLIC_TRIAGE_DAILY_CAP: z.coerce.number().int().default(3000),
  ORG_DAILY_AI_TURNS: z.coerce.number().int().default(2000),        // per organisation per UTC day: a runaway client or stolen login cannot run up the AI bill
  WS_IDLE_MINUTES: z.coerce.number().int().default(15),
  WS_SWEEP_SECONDS: z.coerce.number().int().default(30),          // revoked sessions are dropped within this; one batched query per sweep           // server drops sockets with no client activity (each open socket keeps an instance billed)   // spend cap: total anonymous AI turns per UTC day, all callers
  FEATURE_PUBLIC_PERSISTENCE: bool.default("false"),
  FEATURE_CROSS_LANGUAGE: bool.default("false"),
  MAX_UPLOAD_BYTES: z.coerce.number().int().default(10 * 1024 * 1024),
  FEATURE_COPILOT: bool.default("false"),          // Tier 2 (docs/12): parked; no Core route depends on it
  JOBS_WORKER_ENABLED: bool.default("true"),       // every instance may run the durable job worker (ADR-12); turn off for API-only replicas
  JOBS_POLL_MS: z.coerce.number().int().positive().default(2_000),
  JOBS_BACKOFF_MS: z.coerce.number().int().nonnegative().default(15_000),   // retry n waits backoff × 2^(n-1)
  JOBS_STALE_LOCK_MS: z.coerce.number().int().positive().default(5 * 60_000),
  JOBS_CONCURRENCY: z.coerce.number().int().positive().default(4),
  METRICS_TOKEN: z.string().min(24).optional(),    // GET /metrics needs "Authorization: Bearer <token>"; unset = endpoint off
  PUBLIC_ASR_PER_IP_10MIN: z.coerce.number().int().default(10),
  TURNSTILE_SECRET_KEY: z.string().min(10).optional(),   // bot protection for public triage (FR-PUB-04); unset = off
  TURNSTILE_SITE_KEY: z.string().min(10).optional(),     // the public half, sent to the browser by GET /config
  // Cost (NFR-14). Budget for the model cost of one completed triage, in USD: shown to admins and used by the cost alert.
  TRIAGE_COST_BUDGET_USD: z.coerce.number().positive().default(0.005),
  PUBLIC_DAILY_AI_USD: z.coerce.number().positive().optional(),   // optional dollar cap on anonymous AI spend per UTC day, on top of the turn cap
  PUBLIC_HUMAN_PASS_MIN: z.coerce.number().int().min(5).max(120).default(30),   // one challenge covers a conversation of this length
});

export type Config = z.infer<typeof Schema> & { cookieSecure: boolean; corsOrigins: string[]; isProd: boolean };

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = Schema.safeParse(env);
  if (!parsed.success) {
    const msg = parsed.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Invalid configuration:\n${msg}`);
  }
  const c = parsed.data;
  const isProd = c.NODE_ENV === "production";
  if (isProd && c.CORS_ORIGIN.split(",").some((o) => o.trim() === "*")) throw new Error("CORS_ORIGIN must not be '*' in production");
  if (c.STORAGE_DRIVER === "s3" && !(c.STORAGE_BUCKET && c.STORAGE_KEY_ID && c.STORAGE_SECRET)) throw new Error("STORAGE_DRIVER=s3 needs STORAGE_BUCKET, STORAGE_KEY_ID and STORAGE_SECRET");
  if (c.TURNSTILE_SECRET_KEY && !c.TURNSTILE_SITE_KEY) throw new Error("TURNSTILE_SITE_KEY is required when TURNSTILE_SECRET_KEY is set");
  if (isProd && c.FEATURE_COPILOT) throw new Error("FEATURE_COPILOT is a separate tier (docs/12) and must stay off in Core production");
  if (isProd && c.STORAGE_DRIVER !== "s3" && !c.STORAGE_ALLOW_FS_IN_PROD) throw new Error("Production needs STORAGE_DRIVER=s3: container disks are wiped on every deploy and patient documents would be lost");
  return {
    ...c,
    isProd,
    cookieSecure: c.COOKIE_SECURE ?? isProd,
    corsOrigins: c.CORS_ORIGIN.split(",").map((s) => s.trim()).filter(Boolean),
  };
}
