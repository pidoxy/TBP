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
  STORAGE_DRIVER: z.enum(["fs", "memory"]).default("fs"),
  STORAGE_DIR: z.string().default("./.storage"),
  EMAIL_DRIVER: z.enum(["console", "smtp", "memory"]).default("console"),
  EMAIL_FROM: z.string().default("AidCare <no-reply@aidcare.pidoxy.com>"),
  EMAIL_HOST: z.string().optional(),
  EMAIL_PORT: z.coerce.number().int().optional(),
  EMAIL_USERNAME: z.string().optional(),
  EMAIL_PASSWORD: z.string().optional(),
  LOG_LEVEL: z.string().default("info"),
  RATE_LIMIT_ENABLED: bool.default("true"),
  FEATURE_PUBLIC_PERSISTENCE: bool.default("false"),
  FEATURE_CROSS_LANGUAGE: bool.default("false"),
  MAX_UPLOAD_BYTES: z.coerce.number().int().default(10 * 1024 * 1024),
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
  return {
    ...c,
    isProd,
    cookieSecure: c.COOKIE_SECURE ?? isProd,
    corsOrigins: c.CORS_ORIGIN.split(",").map((s) => s.trim()).filter(Boolean),
  };
}
