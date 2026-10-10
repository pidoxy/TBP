import { expect, test } from "@playwright/test";

test.use({ storageState: { cookies: [], origins: [] } });       // anonymous: no session at all

test("public triage: disclaimer once, language, three-level result with a call button, no account, nothing stored", async ({ page, context }) => {
  await page.goto("/triage");
  await expect(page.getByRole("heading", { name: "Before you start" })).toBeVisible();
  await page.getByRole("button", { name: "I understand" }).click();
  await page.getByRole("button", { name: "English", exact: true }).click();
  await page.getByLabel("What is wrong?").fill("he cannot breathe and has chest pain");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByTestId("pub-result")).toContainText(/Emergency|Urgent/);
  await expect(page.getByRole("link", { name: "Call 112" }).last()).toHaveAttribute("href", "tel:112");
  expect((await context.cookies()).filter((c) => /aid_|session/i.test(c.name))).toEqual([]);

  await page.reload();                                             // the disclaimer is remembered per device
  await expect(page.getByRole("heading", { name: "Choose your language" })).toBeVisible();
});

test("public triage works in Hausa and reports a friendly error when the service is unreachable", async ({ page }) => {
  await page.goto("/triage");
  await page.evaluate(() => localStorage.setItem("aid_pub_ack_v1", "1"));
  await page.reload();
  await page.getByRole("button", { name: "Hausa" }).click();
  await expect(page.getByRole("heading", { name: "Me ke damun ka?" })).toBeVisible();
  await page.route("**/api/v1/public/triage", (r) => r.abort());
  await page.getByLabel("Me ke damun ka?").fill("ina da ciwon kai");
  await page.getByRole("button", { name: "Ci gaba" }).click();
  await expect(page.getByTestId("pub-error")).toContainText("112");
});

test("offline: the emergency guidance (all five languages) and a fallback for every other page work with no connection", async ({ page, context, request }) => {
  const head = (await request.get("/emergency")).headers();
  test.skip(!head["content-security-policy"], "the service worker is only registered by production builds");
  await page.goto("/emergency");
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();                                               // now controlled by the worker
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  await page.goto("/emergency");
  await expect(page.getByRole("heading", { name: "Emergency guidance", level: 1 })).toBeVisible();
  for (const l of ["Hausa", "Yorùbá", "Igbo", "Nigerian Pidgin"]) await expect(page.getByRole("link", { name: l, exact: true })).toBeVisible();
  await expect(page.getByText("Jagorar gaggawa")).toBeVisible();
  await page.goto("/login");                                          // any other page falls back to the guidance, not a browser error page
  await expect(page.getByRole("heading", { name: "Emergency guidance", level: 1 })).toBeVisible();
  await context.setOffline(false);
});
