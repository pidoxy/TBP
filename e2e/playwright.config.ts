import { defineConfig } from "@playwright/test";

/** Baseline browser flow (WP-31). Needs `npm run dev:stack`, the seed (`npm run dev:seed -w services/api`) and `next dev` on :3000. */
export default defineConfig({
  testDir: ".", testMatch: "*.spec.ts", timeout: 60_000, retries: 0,
  use: { baseURL: process.env.WEB_URL ?? "http://localhost:3000", trace: "retain-on-failure", permissions: ["clipboard-read", "clipboard-write", "microphone"] },
});
