import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    environment: "node", testTimeout: 30_000, hookTimeout: 30_000,
    fileParallelism: false, // tests share one scratch database
    env: {
      NODE_ENV: "test",
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgresql://mac@localhost:5432/aidcare_core_test",
      DIRECT_URL: process.env.TEST_DATABASE_URL ?? "postgresql://mac@localhost:5432/aidcare_core_test",
      SESSION_SECRET: "test-session-secret-0123456789abcdef0123",
      ENGINE_INTERNAL_KEY: "test-internal-key-0123456789",
      EMAIL_DRIVER: "memory", STORAGE_DRIVER: "memory", RATE_LIMIT_ENABLED: "false", JOBS_BACKOFF_MS: "0", WS_SWEEP_SECONDS: "2", ENABLE_MIXED_LANGUAGE: "true",
      CORS_ORIGIN: "http://localhost:3000", APP_BASE_URL: "http://localhost:3000",
    },
  },
});
