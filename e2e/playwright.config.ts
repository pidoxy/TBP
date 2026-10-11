import { defineConfig, devices } from "@playwright/test";

/** Browser tests (WP-31). Prerequisites: the stack (`npm run dev:stack`), the demo seed (`npm run dev:seed -w services/api`) and the web app on :3000.
 *  Uses the installed Google Chrome (no browser download). Set E2E_CHANNEL=chromium to use Playwright's own build instead. */
const channel = process.env.E2E_CHANNEL === "chromium" ? undefined : "chrome";
const launchOptions = { channel, args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] };

export default defineConfig({
  globalSetup: "./global-setup.ts",
  testDir: ".", testMatch: "*.spec.ts",
  // zz-*.spec.ts call REAL providers (OpenAI/Sahara; a few cents per run): opt in with LIVE=1 and a stack started with PROVIDER_MODE=real.
  testIgnore: process.env.LIVE === "1" ? [] : ["zz-*.spec.ts"], timeout: 60_000, expect: { timeout: 15_000 }, retries: process.env.CI ? 1 : 0, workers: 1,
  reporter: process.env.CI ? [["list"], ["html", { open: "never", outputFolder: "../playwright-report" }]] : "list",
  outputDir: "../test-results",
  use: { baseURL: process.env.WEB_URL ?? "http://localhost:3000", trace: "retain-on-failure", screenshot: "only-on-failure", launchOptions },
  projects: [
    { name: "phone", use: { ...devices["Pixel 7"], channel, launchOptions, storageState: "e2e/.auth/chw.json", permissions: ["clipboard-read", "clipboard-write", "microphone"] } },
    { name: "desktop", use: { viewport: { width: 1280, height: 800 }, storageState: "e2e/.auth/chw.json", permissions: ["clipboard-read", "clipboard-write", "microphone"] } },
  ],
});
