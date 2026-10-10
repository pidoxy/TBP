import { chromium, type FullConfig } from "@playwright/test";
import { ACCOUNTS, PASSWORD } from "./helpers";

/** Sign in once per role and keep the session, so the suite does not trip the login rate limit (and runs faster). */
export default async function globalSetup(config: FullConfig) {
  const baseURL = config.projects[0]!.use.baseURL ?? "http://localhost:3000";
  const channel = process.env.E2E_CHANNEL === "chromium" ? undefined : "chrome";
  const browser = await chromium.launch({ channel });
  for (const [role, email] of Object.entries(ACCOUNTS)) {
    const ctx = await browser.newContext({ baseURL }); const page = await ctx.newPage();
    await page.goto("/login"); await page.getByLabel("Email").fill(email); await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click(); await page.waitForURL(/\/(app|admin)/, { timeout: 30_000 });
    await ctx.storageState({ path: `e2e/.auth/${role}.json` }); await ctx.close();
  }
  await browser.close();
}
