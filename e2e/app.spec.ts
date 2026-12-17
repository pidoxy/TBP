import { expect, test } from "@playwright/test";
import { as, emergencyConsultation } from "./helpers";

test.describe("signed out", () => {
  test.use({ storageState: { cookies: [], origins: [] } });   // signed in, the main button says "Open AidCare" instead
  test("landing page: honest, with a way in", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Know how urgent it is");
    await expect(page.getByRole("link", { name: "Sign up your clinic" }).first()).toHaveAttribute("href", "/signup");
    await expect(page.getByText("It supports decisions. It does not diagnose.")).toBeVisible();
    await expect(page.getByRole("link", { name: "emergency guidance" })).toHaveAttribute("href", "/emergency");
  });
});

test("unknown pages say what is safe and offer one next step", async ({ page }) => {
  await page.goto("/definitely-not-a-page");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Go to patients" })).toBeVisible();
});

test.describe("health worker app", () => {
  test.beforeEach(async ({ page }) => { await page.goto("/app"); });

  test("the queue shows urgency, the complaint and what is waiting", async ({ page }) => {
    await emergencyConsultation(page);
    await page.goto("/app/consultations");
    const first = page.getByRole("link").filter({ hasText: "Act now" }).first();
    await expect(first).toContainText("no fit breathe");
  });

  test("switching language marks it as a draft translation, and Show English undoes it", async ({ page }) => {
    await expect(page.getByRole("heading", { name: "Patients", exact: true })).toBeVisible();
    const menu = page.getByRole("button", { name: "Menu", exact: true }); if (await menu.isVisible()) await menu.click();
    await page.getByRole("button", { name: "Account and language" }).click();
    await page.getByRole("menuitemradio", { name: /Hausa/ }).click();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("note")).toContainText("Fassara ba a duba ta ba tukuna");
    await page.getByRole("button", { name: "Nuna Turanci" }).click();
    await expect(page.getByRole("note")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Patients", exact: true })).toBeVisible();
  });

  test("a health worker cannot open admin pages", async ({ page }) => {
    await page.goto("/admin/users");
    await expect(page).not.toHaveURL(/\/admin\/users/);
  });
});

test.describe("admin", () => {
  test.use(as("admin"));
  test("sees the team with roles explained, and an audit log in plain sentences", async ({ page }) => {
    await page.goto("/admin/users");
    await expect(page.getByText("Adds patients and runs triage.")).toBeVisible();
    await page.goto("/admin/audit");
    await page.getByRole("tab", { name: "Sign-in" }).click();
    await expect(page.getByText(/signed in/).first()).toBeVisible();
    await page.getByRole("button", { name: "Show details" }).first().click();
    await expect(page.getByText("Raw record")).toBeVisible();
  });
});
