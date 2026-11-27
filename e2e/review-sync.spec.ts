import { expect, test } from "@playwright/test";
import { api, as, emergencyConsultation } from "./helpers";

/** Review queue (FR-ADM-04): a health worker reports an AI answer; a clinician sees it without patient names and decides it. */
test.describe("review queue", () => {
  test.use(as("clinician"));

  test("a reported answer reaches the clinician, who resolves it with a note", async ({ page, browser }) => {
    const note = `e2e report ${Date.now()}`;
    const chw = await browser.newContext({ ...as("chw"), baseURL: test.info().project.use.baseURL });
    const cp = await chw.newPage(); await cp.goto("/app");
    const cid = await emergencyConsultation(cp);
    const msgs = await api(cp, "GET", `/consultations/${cid}/messages`);
    await api(cp, "POST", `/messages/${msgs.items.at(-1).id}/flag`, { reason: "UNSAFE", note });
    await chw.close();

    await page.goto("/app/review");
    await expect(page.getByRole("heading", { name: "Review queue", level: 1 })).toBeVisible();
    await page.getByRole("button").filter({ hasText: note }).click();
    await expect(page.getByRole("heading", { name: "Could be unsafe", level: 2 })).toBeVisible();
    await expect(page.getByText("What AidCare answered")).toBeVisible();
    const save = page.getByRole("button", { name: "Save review" });
    await expect(save).toBeDisabled();
    await page.getByLabel("There was a problem and I dealt with it").check();
    await page.getByLabel("What you did or found").fill("Called the CHW; child referred to the general hospital.");
    await save.click();
    await expect(page.getByText("Review saved.")).toBeVisible();
    await expect(page.getByRole("button").filter({ hasText: note })).toHaveCount(0);

    await page.getByRole("tab", { name: "Resolved" }).click();
    await page.getByRole("button").filter({ hasText: note }).click();
    await expect(page.getByText("Called the CHW; child referred to the general hospital.")).toBeVisible();
  });

  test("health workers do not see the review queue", async ({ browser }) => {
    const chw = await browser.newContext({ ...as("chw"), baseURL: test.info().project.use.baseURL });
    const p = await chw.newPage(); await p.goto("/app");
    await expect(p.getByRole("link", { name: "Review" })).toHaveCount(0);
    await p.goto("/app/review"); await p.waitForURL(/\/app$/);
    await chw.close();
  });
});

/** Offline (FR-OFF-01/02): a patient registered without signal waits on the phone, then sends by itself when signal returns. */
test("a patient registered offline is queued and sent when back online", async ({ page, context }) => {
  const name = `Offline${Date.now().toString(36)}`;
  await page.goto("/app");
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

  await context.setOffline(true);
  await page.getByRole("button", { name: "New patient" }).first().click();
  await page.getByLabel("First name").fill(name);
  await page.getByLabel("Last name").fill("Test");
  await page.getByLabel("Date of birth").fill("2020-03-01");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Save" }).click();

  await page.waitForURL(/\/app\/sync/);
  await expect(page.getByText("Saved on this phone. It will be sent when you have signal.")).toBeVisible();
  await expect(page.getByText(`New patient · ${name} Test`)).toBeVisible();
  await expect(page.getByText("You are offline", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: /Offline · 1/ })).toBeVisible();

  await context.setOffline(false);
  await expect(page.getByText("Everything is sent.")).toBeVisible();
  const found = await api(page, "GET", `/patients?q=${name}`);
  expect(found.items).toHaveLength(1);
});
