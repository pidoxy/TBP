import { expect, test } from "@playwright/test";

/** The Lagos Life community health centre (/chc), opened directly: demo mode, no account, phone size. */
test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 375, height: 812 } });

test("someone is sick: describe it, guess, and get the Standing Orders answer in the chosen language", async ({ page }) => {
  await page.goto("/chc");
  await expect(page.getByText("Demo · no money, nothing saved")).toBeVisible();
  await page.getByRole("button", { name: "Change" }).click();
  await page.getByRole("button", { name: "Hausa" }).click();
  await page.getByRole("button", { name: /Someone is sick/ }).click();
  await page.getByRole("button", { name: /Snake bite on the farm/ }).click();
  await expect(page.getByText("Maciji ya sare mahaifina")).toBeVisible();
  await page.getByRole("button", { name: "Home care" }).click();
  const result = page.getByRole("region", { name: "Result: Act now" });
  await expect(result).toContainText("Wannan na iya zama gaggawa");                // the reviewed phrase-bank sentence, in Hausa
  await expect(result).toContainText("§5.16");                                      // and the Standing Orders row it comes from
  await expect(page.getByText(/You said “Home care”/)).toBeVisible();
});

test("ask the health worker (practice desk): training case, emergency notice, real-life pointer, no outcome for typed text", async ({ page }) => {
  await page.goto("/chc");
  await page.getByRole("button", { name: /Ask the health worker/ }).click();
  await page.getByLabel("What is happening?").fill("my child has fever and vomits everything");
  await page.getByRole("button", { name: "Show the closest training case" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "emergency" })).toContainText("This may be an emergency");          // the closest training case is an act-now case
  const tc = page.getByRole("region", { name: "Closest training case" });
  await expect(tc).toContainText("CHEW National Standing Orders (2024)");
  await expect(page.getByRole("region", { name: "Real life" })).toContainText("aidcare.pidoxy.com/triage");
  await expect(page.getByText("is not saved or sent anywhere")).toBeVisible();
  await expect(page.getByRole("region", { name: /^Result:/ })).toHaveCount(0);               // never an outcome card for typed text
});

test("ask the health worker: a Hausa danger sign raises the emergency notice; a mild complaint does not", async ({ page }) => {
  await page.goto("/chc");
  await page.getByRole("button", { name: /Ask the health worker/ }).click();
  await page.getByLabel("What is happening?").fill("yana farfadiya");
  await page.getByRole("button", { name: "Show the closest training case" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "emergency" })).toContainText("call 112");
  await page.getByLabel("What is happening?").fill("catarrh and sneezing for two days");
  await page.getByRole("button", { name: "Show the closest training case" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "emergency" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Closest training case" })).toBeVisible();
});

test("a shift: three choices per patient, feedback with the citation, a running score", async ({ page }) => {
  await page.goto("/chc");
  await page.getByRole("button", { name: /Work a shift/ }).click();
  await expect(page.getByText("Patient 1/8")).toBeVisible();
  await page.getByRole("button", { name: "Act now" }).click();
  await expect(page.getByRole("status")).toContainText(/Correct|Not this time/);
  await expect(page.getByRole("region", { name: /^Result:/ })).toContainText("CHEW National Standing Orders (2024)");
  await page.getByRole("button", { name: "Next patient" }).click();
  await expect(page.getByText("Patient 2/8")).toBeVisible();
});

test("only Lagos Life may frame the game; every other page stays unframable", async ({ request }) => {
  const chc = (await request.get("/chc")).headers();
  test.skip(!chc["content-security-policy"], "CSP is only sent by production builds (next start)");
  expect(chc["content-security-policy"]).toContain("frame-ancestors https://lagoslife.app https://www.lagoslife.app https://naijalife.app");
  expect(chc["content-security-policy"]).toContain("script-src 'self' 'unsafe-inline' https://lagoslife.app");
  expect(chc["x-frame-options"]).toBeUndefined();
  expect(chc["permissions-policy"]).toContain("microphone=()");
  const triage = (await request.get("/triage")).headers();
  expect(triage["x-frame-options"]).toBe("DENY");
  expect(triage["content-security-policy"]).toContain("frame-ancestors 'none'");
});
