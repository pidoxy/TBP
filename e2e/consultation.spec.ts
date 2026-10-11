import { expect, test } from "@playwright/test";
import { api, emergencyConsultation, firstPatientId } from "./helpers";

test.describe("consultation (health worker)", () => {
  test.beforeEach(async ({ page }) => { await page.goto("/app"); });

  test("guided English triage ends in a labelled result, with Listen, report and referral note", async ({ page }) => {
    await page.locator('a[href^="/app/patients/"]', { hasText: "Amina Bello" }).first().click();
    await page.getByRole("button", { name: "Start triage" }).click();
    await page.getByRole("button", { name: "Create" }).click();
    await expect(page).toHaveURL(/\/app\/consultations\//);

    await expect(page.getByRole("heading", { name: "What is wrong today?" })).toBeVisible();
    await page.getByRole("button", { name: "Type" }).click();
    await page.getByPlaceholder("Describe the symptoms…").fill("cough");
    await page.getByRole("button", { name: "Send" }).click();

    await expect(page.getByText("How long have you had these symptoms?").last()).toBeVisible();
    await page.getByRole("radio", { name: "3–6 days" }).click();

    const result = page.getByRole("region", { name: /^Urgency:/ });
    await expect(result).toBeVisible();
    await expect(result.getByText("AI draft — not yet reviewed")).toBeVisible();
    await expect(result.getByRole("button", { name: "Listen to this result" })).toBeVisible();

    await page.getByRole("button", { name: "More options" }).click();
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download report (PDF)" }).click()]);
    expect(download.suggestedFilename()).toMatch(/^aidcare-report-.*\.pdf$/);
    await page.getByRole("button", { name: "Copy referral note" }).click();
    await expect(page.getByText("Referral note copied.")).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/^(🔴|🟡|🟢) \*/);
  });

  test("a code-switched emergency (Pidgin setting, Hausa words) is Act now, with official guidance and a destination", async ({ page }) => {
    await page.locator('a[href^="/app/patients/"]', { hasText: "Amina Bello" }).first().click();
    await page.getByRole("button", { name: "Start triage" }).click();
    await page.getByLabel("Language", { exact: true }).selectOption("PCM");
    await page.getByRole("button", { name: "Create" }).click();
    await page.getByRole("button", { name: "Type" }).click();
    await page.getByPlaceholder("Describe the symptoms…").fill("abeg my pikin no fit breathe well, ya yi zazzabi kuma chest dey pull in since morning");
    await page.getByRole("button", { name: "Send" }).click();

    const result = page.getByRole("region", { name: /Urgency: Act now/ });
    await expect(result).toBeVisible();
    await expect(result.getByRole("note", { name: "Official guidance" })).toContainText("Go to the nearest health facility now");
    await expect(result.getByText("General or district hospital")).toBeVisible();
    await expect(result.getByText("Urgency raised by safety rules")).toBeVisible();
  });

  test("the new result is never hidden under the composer", async ({ page }) => {
    const id = await emergencyConsultation(page);
    await page.goto(`/app/consultations/${id}`);
    const result = page.getByRole("region", { name: /Urgency: Act now/ });
    await expect(result).toBeVisible();
    const r = await result.boundingBox(); const f = await page.locator("footer").boundingBox();
    expect(r!.y).toBeGreaterThanOrEqual(0); expect(r!.y).toBeLessThan(f!.y);       // its top edge is on screen and above the composer
    await expect(result.getByText("Go to", { exact: true })).toBeInViewport();
  });

  test("microphone blocked shows a way forward, not a dead end", async ({ page, context }) => {
    await context.clearPermissions();
    const id = await emergencyConsultation(page);
    await page.goto(`/app/consultations/${id}`);
    await page.addInitScript(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(Object.assign(new Error("denied"), { name: "NotAllowedError" })); });
    await page.reload();
    await page.getByRole("button", { name: "Speak" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Microphone access was blocked" })).toBeVisible();
    await page.getByRole("button", { name: "Type instead" }).click();
    await expect(page.getByPlaceholder("Describe the symptoms…")).toBeVisible();
  });

  test("voice: the transcript is editable before it is sent, and the message says it was spoken", async ({ page }) => {
    const pid = await firstPatientId(page);
    const c = await api(page, "POST", "/consultations", { patientId: pid, mode: "TRIAGE", languageSetting: "PCM" });
    await page.route("**/consultations/*/audio", (route) => route.fulfill({ json: { transcript: "mama no dey well, ta yi zazzabi", asr: { provider: "sahara", model: "m", latencyMs: 1800, fallbackUsed: false } } }));
    await page.goto(`/app/consultations/${c.id}`);
    await page.getByRole("button", { name: "Speak" }).click();
    await expect(page.getByRole("group", { name: "Recording" })).toBeVisible();
    await page.waitForTimeout(1200);
    await page.getByRole("button", { name: "Stop" }).click();
    const box = page.getByRole("textbox");
    await expect(box).toHaveValue("mama no dey well, ta yi zazzabi");
    await expect(page.getByText("Check the text and fix mistakes before sending")).toBeVisible();
    await box.fill("mama no dey well, ta yi zazzabi tun jiya and she is weak");
    await page.getByRole("button", { name: "Send" }).click();
    await expect(page.getByText(/Spoken, transcribed by sahara/)).toBeVisible();
  });
});

test.describe("optional read-aloud (FR-LANG-04)", () => {
  test("off by default; when on, a new result is spoken exactly once and earlier results are not replayed", async ({ page }) => {
    await page.goto("/app");
    const id = await emergencyConsultation(page);                      // a result that already exists when the page opens
    const spoke: string[] = [];
    page.on("request", (r) => { if (/\/messages\/[^/]+\/speech$/.test(r.url()) && r.method() === "POST") spoke.push(r.url()); });
    await page.goto(`/app/consultations/${id}`);
    await expect(page.getByRole("region", { name: /^Urgency:/ })).toBeVisible();
    await page.waitForTimeout(800);
    expect(spoke).toHaveLength(0);                                      // default off, and history is never replayed

    await page.getByRole("button", { name: "More options" }).click();
    await page.getByLabel("Read new results aloud automatically").check();
    await page.keyboard.press("Escape");
    await page.reload();
    await expect(page.getByRole("region", { name: /^Urgency:/ })).toBeVisible();
    await page.waitForTimeout(800);
    expect(spoke).toHaveLength(0);                                      // switched on, but nothing new has arrived

    await api(page, "POST", `/consultations/${id}/turns`, { clientMsgId: `e2e-ap-${Date.now()}`, text: "he also has chest pain and cannot breathe", inputType: "TEXT" });
    await expect.poll(() => spoke.length, { timeout: 15000 }).toBe(1);
    await page.waitForTimeout(1500);
    expect(spoke).toHaveLength(1);                                      // plays once
    await page.evaluate(() => localStorage.removeItem("aid_autoplay"));
  });
});
