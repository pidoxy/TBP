import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Client, completeResult, inviteAndAccept, patientBody, resetDb, signupAndLogin, startHarness, type Harness } from "./helpers";

// "Mixed (auto)" is switched off for now (owner, 2026-10-11): nobody can choose it, but a consultation already set to MIXED keeps working.
let h: Harness;
beforeAll(async () => { h = await startHarness({ ENABLE_MIXED_LANGUAGE: "false" }); });
afterAll(async () => { await h.close(); });
beforeEach(async () => { await resetDb(h); h.engine.triage = (r) => completeResult(r.text, "ROUTINE"); });

describe("mixed language switched off", () => {
  it("cannot be chosen for a consultation, on the public page, or advertised; existing MIXED consultations still work", async () => {
    const admin = (await signupAndLogin(h)).client;
    const chw = (await inviteAndAccept(h, admin, "CHW")).client;
    const patientId = (await chw.post("/patients", patientBody())).json.id;

    expect((await chw.post("/consultations", { patientId, mode: "TRIAGE", languageSetting: "MIXED" })).status).toBe(422);
    const c = (await chw.post("/consultations", { patientId, mode: "TRIAGE", languageSetting: "HA" })).json;
    expect((await chw.patch(`/consultations/${c.id}`, { languageSetting: "MIXED" })).status).toBe(422);
    expect((await chw.patch(`/consultations/${c.id}`, { languageSetting: "YO" })).status).toBe(200);

    const pub = new Client(h.url);
    expect((await pub.post("/public/triage", { text: "ina da zazzabi", language: "MIXED" }, { csrf: false })).status).toBe(422);
    const cfg = (await pub.get("/config")).json;
    expect(cfg.languages).not.toContain("MIXED"); expect(cfg.mixedLanguage).toBe(false);

    // A consultation created as MIXED before the switch-off keeps its setting and its turns still run.
    await h.deps.unscopedDb.consultation.update({ where: { id: c.id }, data: { languageSetting: "MIXED" } });
    expect((await chw.patch(`/consultations/${c.id}`, { languageSetting: "MIXED", title: "kept" })).status).toBe(200);
    expect((await chw.post(`/consultations/${c.id}/turns`, { clientMsgId: "mixed-old-1", text: "fever since yesterday" })).status).toBe(201);
  });
});
