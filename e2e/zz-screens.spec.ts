/* LIVE screens on REAL providers (opt-in: LIVE=1 LIVE_DIR=<dir>). Saves screenshots for a visual check. */
import { expect, test } from "@playwright/test";
const OUT = process.env.LIVE_DIR!;
test.setTimeout(180_000);
test.describe("screens (real providers)", () => {
  test.use({ storageState: "e2e/.auth/chw.json", viewport: { width: 412, height: 915 } });
  test("health worker: Hausa emergency result", async ({ page }) => {
    await page.goto("/app");
    await page.locator('a[href^="/app/patients/"]', { hasText: "Amina Bello" }).first().click();
    await page.getByRole("button", { name: "Start triage" }).click();
    await page.getByLabel("Language", { exact: true }).selectOption("HA");
    await page.getByRole("button", { name: "Create" }).click();
    await page.getByRole("button", { name: "Type" }).click();
    await page.getByPlaceholder(/symptoms|alamomin/i).fill("yarinyar tana da zazzabi kuma ba ta iya numfashi, kirjinta yana shiga ciki");
    await page.getByRole("button", { name: /Send|Aika/ }).click();
    await expect(page.getByRole("region", { name: /Urgency/i })).toBeVisible({ timeout: 60_000 });
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${OUT}/screen-ha-emergency.png`, fullPage: true });
  });
});
test.describe("public", () => {
  test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 390, height: 844 } });
  test("public triage in Pidgin", async ({ page }) => {
    await page.goto("/triage");
    await page.getByRole("button", { name: "I understand" }).click();
    await page.getByRole("button", { name: "Nigerian Pidgin" }).click();
    await page.getByRole("textbox").fill("my papa fall down for ground, e no dey wake, e no fit talk");
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByTestId("pub-result")).toBeVisible({ timeout: 60_000 });
    await page.screenshot({ path: `${OUT}/screen-public-pcm.png`, fullPage: true });
  });
});
