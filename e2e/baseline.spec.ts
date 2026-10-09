import { expect, test } from "@playwright/test";

const EMAIL = process.env.E2E_EMAIL ?? "chw@demo.aidcare.test";
const PASSWORD = process.env.E2E_PASSWORD ?? process.env.DEV_SEED_PASSWORD ?? "Dev-Seed-Passw0rd!";

test("CHW baseline: sign in → patient → triage → result with referral → reports", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill(EMAIL);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/app/);

  await page.getByText("Amina Bello").first().click();
  await page.getByRole("button", { name: "Start triage" }).click();
  await page.getByRole("button", { name: "Create" }).click();
  await expect(page).toHaveURL(/\/app\/consultations\//);

  await page.getByPlaceholder("Describe the symptoms…").fill("My three year old has had fever and cough for two days and now she is breathing fast with her chest pulling in");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText("Go to:")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("AI draft — not yet reviewed")).toBeVisible();
  await expect(page.getByText(/Based on:/)).toBeVisible();

  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download report (PDF)" }).click()]);
  expect(download.suggestedFilename()).toMatch(/^aidcare-report-.*\.pdf$/);
  await page.getByRole("button", { name: "Copy referral note" }).click();
  await expect(page.getByText("Referral note copied.")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("REFERRAL NOTE");

  await expect(page.getByRole("button", { name: /Speak/ })).toBeVisible();
});
