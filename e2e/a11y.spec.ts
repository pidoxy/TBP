import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { api, as, emergencyConsultation, firstPatientId } from "./helpers";

/** Automated accessibility check (NFR-06): axe-core with the WCAG 2.1 A/AA rules on every main screen, on phone and desktop.
 *  Fails on serious or critical issues. axe catches roughly a third of real problems; a screen-reader pass is still manual. */
/** Two colour pairs come straight from the owner's Figma file and sit below AA: indigo headings on the cyan panel and the pale hint text.
 *  They carry data-design-colour and are excused from the contrast rule only (docs/13-decision-log.md, 2026-12-16). Everything else must pass. */
async function check(page: Page, path: string) {
  await page.goto(path); await page.waitForLoadState("networkidle");
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  for (const v of r.violations) if (v.id === "color-contrast") v.nodes = v.nodes.filter((n) => !n.html.slice(0, n.html.indexOf(">")).includes("data-design-colour"));
  return r.violations.filter((v) => v.nodes.length > 0).filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => `${path} · ${v.id} (${v.impact}): ${v.help} → ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
}

test.describe("signed out", () => {
  test.use({ storageState: { cookies: [], origins: [] } });
  test("public screens have no serious accessibility issues", async ({ page }) => {
    const found: string[] = [];
    for (const p of ["/", "/triage", "/emergency", "/login", "/signup", "/forgot-password"]) found.push(...(await check(page, p)));
    expect(found).toEqual([]);
  });
});

test("health worker screens have no serious accessibility issues", async ({ page }) => {
  await page.goto("/app");
  const id = await emergencyConsultation(page); const pid = await firstPatientId(page);
  const found: string[] = [];
  for (const p of ["/app", "/app/consultations", `/app/consultations/${id}`, `/app/patients/${pid}`, "/app/sync"]) found.push(...(await check(page, p)));
  expect(found).toEqual([]);
});

test.describe("clinician", () => {
  test.use(as("clinician"));
  test("review queue has no serious accessibility issues", async ({ page }) => {
    await page.goto("/app");
    const id = await emergencyConsultation(page);
    const m = await api(page, "GET", `/consultations/${id}/messages`);
    await api(page, "POST", `/messages/${m.items.at(-1).id}/flag`, { reason: "OTHER", note: "a11y check" });
    const found = await check(page, "/app/review");
    await page.getByRole("button").filter({ hasText: "a11y check" }).first().click();
    const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    found.push(...r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `/app/review (detail) · ${v.id}: ${v.help}`));
    expect(found).toEqual([]);
  });
});

test.describe("admin", () => {
  test.use(as("admin"));
  test("admin screens have no serious accessibility issues", async ({ page }) => {
    const found: string[] = [];
    for (const p of ["/admin/users", "/admin/audit"]) found.push(...(await check(page, p)));
    expect(found).toEqual([]);
  });
});
