import { expect, test } from "@playwright/test";
import { emergencyConsultation } from "./helpers";

/** Production builds ship a strict Content-Security-Policy. This visits every screen and fails on any blocked resource. */
test("no screen violates the Content-Security-Policy (production build)", async ({ page, request }) => {
  const head = (await request.get("/login")).headers();
  test.skip(!head["content-security-policy"], "CSP is only sent by production builds (next start), not the dev server");
  expect(head["x-frame-options"]).toBe("DENY"); expect(head["x-content-type-options"]).toBe("nosniff"); expect(head["strict-transport-security"]).toContain("max-age=");
  expect(head["permissions-policy"]).toContain("microphone=(self)");

  const violations: string[] = [];
  page.on("console", (m) => { if (/Content Security Policy|Refused to/i.test(m.text())) violations.push(m.text()); });
  page.on("pageerror", (e) => { if (/Content Security Policy/i.test(e.message)) violations.push(e.message); });
  await page.goto("/app");
  const id = await emergencyConsultation(page);
  for (const path of ["/", "/triage", "/login", "/app", "/app/consultations", `/app/consultations/${id}`]) { await page.goto(path); await page.waitForLoadState("networkidle"); }
  await page.getByRole("button", { name: "Listen to this result" }).click();   // blob: audio must be allowed by media-src
  await page.waitForTimeout(1500);
  expect(violations).toEqual([]);
});
