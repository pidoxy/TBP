import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { completeResult, inviteAndAccept, patientBody, resetDb, signupAndLogin, startHarness, type Client, type Harness } from "./helpers";
import { AppError } from "../src/lib/errors";
import type { TriageTurnResponse } from "@aidcare/contracts";

let h: Harness;
let admin: Client, chw: Client, clin: Client, patientId: string;
beforeAll(async () => { h = await startHarness(); });
afterAll(async () => { await h.close(); });
beforeEach(async () => {
  await resetDb(h); h.engine.calls.length = 0; h.engine.down = false; h.engine.llmDown = false;
  h.engine.triage = (r) => completeResult(r.text, "ROUTINE");
  admin = (await signupAndLogin(h)).client;
  chw = (await inviteAndAccept(h, admin, "CHW")).client;
  clin = (await inviteAndAccept(h, admin, "CLINICIAN")).client;
  patientId = (await chw.post("/patients", patientBody())).json.id;
});

const start = async (c: Client, mode = "TRIAGE", languageSetting = "EN") => (await c.post("/consultations", { patientId, mode, languageSetting })).json;
const turn = (c: Client, id: string, text: string, clientMsgId = `m-${Math.random().toString(36).slice(2, 12)}`, extra: object = {}) => c.post(`/consultations/${id}/turns`, { clientMsgId, text, ...extra });

describe("mode is decided by the server (TC-CON-01, TC-SEC-06)", () => {
  it("CHW can start TRIAGE but not CLINICAL; clinician both; admin neither", async () => {
    expect((await chw.post("/consultations", { patientId, mode: "TRIAGE" })).status).toBe(201);
    expect((await chw.post("/consultations", { patientId, mode: "CLINICAL" })).status).toBe(403);
    expect((await clin.post("/consultations", { patientId, mode: "CLINICAL" })).status).toBe(201);
    expect((await admin.post("/consultations", { patientId, mode: "TRIAGE" })).status).toBe(403);
  });
  it("ignores a client-supplied 'triage' flag; the consultation's own mode drives the engine path", async () => {
    const c = await start(clin, "CLINICAL");
    await turn(clin, c.id, "fatigue", undefined, { triage: true });
    expect(h.engine.of("clinical")).toHaveLength(1); expect(h.engine.of("triage")).toHaveLength(0);
  });
});

describe("triage turn (TC-TRI-02/03, TC-CON-04/05/06)", () => {
  it("persists a USER and a DRAFT SYSTEM message with denormalised urgency and metadata", async () => {
    const c = await start(chw);
    const r = await turn(chw, c.id, "child has fever");
    expect(r.status).toBe(201);
    expect(r.json.message.sender).toBe("USER");
    expect(r.json.response).toMatchObject({ sender: "SYSTEM", reviewState: "DRAFT", urgencyLevel: "ROUTINE", trafficLight: "GREEN", urgencySource: "LLM", llmModel: "fake-llm", kbVersion: "kb-test" });
    expect(r.json.response.triageData.result.triage_recommendation.urgency_level).toBe("ROUTINE");
    const msgs = (await chw.get(`/consultations/${c.id}/messages`)).json.items;
    expect(msgs.map((m: any) => m.sender)).toEqual(["USER", "SYSTEM"]);
  });

  it("manual context reaches the engine and is stored (BD-01 regression)", async () => {
    const c = await start(chw);
    await turn(chw, c.id, "headache", undefined, { manualContext: "pregnant, 8 months" });
    expect((h.engine.of("triage")[0]!.req as any).manual_context).toBe("pregnant, 8 months");
    expect((await chw.get(`/consultations/${c.id}/messages`)).json.items[0].manualContext).toBe("pregnant, 8 months");
  });

  it("is idempotent on clientMsgId (TC-CON-02)", async () => {
    const c = await start(chw);
    const a = await turn(chw, c.id, "fever", "client-msg-0001");
    const b = await turn(chw, c.id, "fever", "client-msg-0001");
    expect(a.status).toBe(201); expect(b.status).toBe(200); expect(b.json.replay).toBe(true);
    expect(b.json.response.id).toBe(a.json.response.id);
    expect(h.engine.of("triage")).toHaveLength(1);
    expect((await chw.get(`/consultations/${c.id}/messages`)).json.items).toHaveLength(2);
  });

  it("parallel duplicates still produce one pair", async () => {
    const c = await start(chw);
    await Promise.all([1, 2, 3].map(() => turn(chw, c.id, "fever", "client-msg-0002")));
    expect(await h.deps.unscopedDb.chat.count({ where: { consultationId: c.id } })).toBe(2);
  });

  it("sends history, patient context without identifiers, and language setting", async () => {
    const c = await start(chw, "TRIAGE", "HA");
    await turn(chw, c.id, "first"); await turn(chw, c.id, "second");
    const req = h.engine.of("triage")[1]!.req as any;
    expect(req.language_setting).toBe("ha");
    expect(req.history.map((x: any) => x.text)).toContain("first");
    expect(req.patient_context).toMatchObject({ gender: "FEMALE", allergies: "penicillin" });
    expect(typeof req.patient_context.age_years).toBe("number");
    expect(JSON.stringify(req)).not.toMatch(/Amina|Bello/);
  });

  it("multi-turn: an ASKING response is stored and is not a result", async () => {
    h.engine.triage = () => ({ status: "ASKING", next_question: "How long has the fever lasted?", language: "en", red_flags: [] }) as TriageTurnResponse;
    const c = await start(chw);
    const r = await turn(chw, c.id, "fever");
    expect(r.json.response.urgencyLevel).toBeNull();
    expect(r.json.response.triageData.next_question).toMatch(/How long/);
  });
});

describe("organisation daily AI cap", () => {
  it("over the cap the model is not called; red-flag triage still gets the rule-only answer", async () => {
    const capped = await startHarness({ ORG_DAILY_AI_TURNS: "1" });
    try {
      await resetDb(capped);
      const a = (await signupAndLogin(capped)).client; const w = (await inviteAndAccept(capped, a, "CHW")).client;
      const pid = (await w.post("/patients", patientBody())).json.id;
      const c = (await w.post("/consultations", { patientId: pid, mode: "TRIAGE", languageSetting: "EN" })).json;
      const t = (text: string) => w.post(`/consultations/${c.id}/turns`, { clientMsgId: `m-${Math.random().toString(36).slice(2, 12)}`, text });
      expect((await t("mild cough")).status).toBe(201);
      capped.engine.calls.length = 0;
      const over = await t("mild cough again");
      expect(over.status).toBe(429); expect(capped.engine.of("triage")).toHaveLength(0);
      const em = await t("he has chest pain now");
      expect(em.status).toBe(201); expect(em.json.response).toMatchObject({ urgencySource: "RULE", trafficLight: "RED" });
      expect(capped.engine.of("triage")).toHaveLength(0);
    } finally { await capped.close(); }
  });
});

describe("safety floor (TC-SAF-03/04/05, HZ-01)", () => {
  it("API second check upgrades an under-triaged LLM answer and records RULE", async () => {
    h.engine.triage = (r) => completeResult(r.text, "ROUTINE"); // the 'LLM' says routine…
    const c = await start(chw);
    const r = await turn(chw, c.id, "he has chest pain since morning"); // …but a red flag is present
    expect(r.json.response).toMatchObject({ urgencyLevel: "URGENT", trafficLight: "RED", urgencySource: "RULE" });
    expect(r.json.response.triageData.result.red_flags[0].id).toBe("RF-CHEST-PAIN");
    expect(r.json.response.triageData.result.triage_recommendation.emergency_instruction).toBeTruthy();
  });

  it("passes the patient's age in months to the second check (infant rules need months, not whole years)", async () => {
    const dob = new Date(Date.now() - 40 * 86400_000).toISOString().slice(0, 10);       // about 1 month old
    const baby = (await chw.post("/patients", patientBody({ dateOfBirth: dob }))).json.id;
    const c = (await chw.post("/consultations", { patientId: baby, mode: "TRIAGE", languageSetting: "EN" })).json;
    h.engine.calls.length = 0;
    await turn(chw, c.id, "baby has fever");
    const safety = h.engine.calls.find((x) => x.fn === "safety") as { age?: { age_years: number; age_months: number } } | undefined;
    expect(safety?.age).toEqual({ age_years: 0, age_months: 1 });
  });

  it("never lowers an LLM answer that is already higher", async () => {
    h.engine.triage = (r) => completeResult(r.text, "EMERGENCY");
    const c = await start(chw);
    const r = await turn(chw, c.id, "chest pain");
    expect(r.json.response.urgencyLevel).toBe("EMERGENCY");
  });

  it("manual context and earlier turns are checked too", async () => {
    const c = await start(chw);
    const r = await turn(chw, c.id, "feels unwell", undefined, { manualContext: "mother says chest pain at night" });
    expect(r.json.response.urgencyLevel).toBe("URGENT");
  });

  it("LLM down but red flag present ⇒ rule-only RED result is still returned", async () => {
    h.engine.llmDown = true;
    const c = await start(chw);
    const r = await turn(chw, c.id, "I can't breathe");
    expect(r.status).toBe(201);
    expect(r.json.response).toMatchObject({ urgencyLevel: "URGENT", trafficLight: "RED", urgencySource: "RULE" });
    expect(r.json.response.triageData.result.meta.degraded).toBe(true);
  });

  it("LLM down and no red flag ⇒ retryable error, no result created, never ROUTINE", async () => {
    h.engine.llmDown = true;
    const c = await start(chw);
    const r = await turn(chw, c.id, "mild cough");
    expect(r.status).toBe(503); expect(r.json.error).toMatchObject({ code: "ENGINE_UNAVAILABLE", retryable: true });
    const msgs = await h.deps.unscopedDb.chat.findMany({ where: { consultationId: c.id } });
    expect(msgs.filter((m) => m.sender === "SYSTEM")).toHaveLength(0);
    // …and a retry with the same clientMsgId works once the engine is back:
    h.engine.llmDown = false;
    const retry = await turn(chw, c.id, "mild cough", msgs[0]!.clientMsgId!);
    expect(retry.status).toBe(201);
    expect(await h.deps.unscopedDb.chat.count({ where: { consultationId: c.id, sender: "USER" } })).toBe(1);
  });
});

describe("clinical turn and review (TC-CLN-06, TC-CON-06)", () => {
  it("clinician gets clinicalData as DRAFT and can review; CHW cannot review", async () => {
    const c = await start(clin, "CLINICAL");
    const r = await turn(clin, c.id, "fatigue and pallor");
    expect(r.json.response.clinicalData.clinical_support_details.potential_conditions[0].name).toBe("Anaemia");
    expect(r.json.response.reviewState).toBe("DRAFT");
    const ct = await start(chw);
    const tr = await turn(chw, ct.id, "fever");
    expect((await chw.post(`/messages/${tr.json.response.id}/review`, { action: "ACCEPT" })).status).toBe(403);
    // A clinician reviewing a CHW's case is allowed (clinician sees all in org):
    const rv = await clin.post(`/messages/${tr.json.response.id}/review`, { action: "ACCEPT", note: "agree" });
    expect(rv.status).toBe(200); expect(rv.json).toMatchObject({ reviewState: "REVIEWED", reviewedById: expect.any(String) });
  });

  it("clinician can keep, dismiss and annotate individual items; stored with the review (FR-CLN-05)", async () => {
    const c = await start(clin, "CLINICAL");
    const id = (await turn(clin, c.id, "fatigue and pallor")).json.response.id;
    const items = [{ key: "conditions:0", decision: "KEEP", note: "fits the pallor" }, { key: "investigations:0", decision: "DISMISS" }];
    expect((await clin.post(`/messages/${id}/review`, { action: "ACCEPT", items: [{ key: "bogus:1", decision: "KEEP" }] })).status).toBe(422);   // keys are validated
    expect((await clin.post(`/messages/${id}/review`, { action: "ACCEPT", items: [{ key: "conditions:0", decision: "MAYBE" }] })).status).toBe(422);
    const rv = await clin.post(`/messages/${id}/review`, { action: "ACCEPT", items });
    expect(rv.status).toBe(200);
    expect(JSON.parse(rv.json.reviewNote).items).toEqual(items);
    const audit = await h.deps.unscopedDb.auditLog.findFirst({ where: { action: "message.review" }, orderBy: { createdAt: "desc" } });
    expect(JSON.stringify(audit?.metadata)).not.toContain("fits the pallor");        // notes are clinical text: never copied into the audit log
  });

  it("anyone with access can flag; the flag is stored", async () => {
    const c = await start(chw);
    const t = await turn(chw, c.id, "fever");
    const f = await chw.post(`/messages/${t.json.response.id}/flag`, { reason: "INCORRECT", note: "wrong" });
    expect(f.status).toBe(201);
    expect(await h.deps.unscopedDb.reviewFlag.count()).toBe(1);
  });
});

describe("visibility and lifecycle", () => {
  it("a CHW only sees their own consultations; clinicians see all; admins see metadata but never messages", async () => {
    const other = (await inviteAndAccept(h, admin, "CHW")).client;
    const c = await start(chw);
    await turn(chw, c.id, "fever");
    expect((await other.get(`/consultations/${c.id}`)).status).toBe(404);
    expect((await other.get(`/consultations/${c.id}/messages`)).status).toBe(404);
    expect((await clin.get(`/consultations/${c.id}/messages`)).status).toBe(200);
    expect((await admin.get(`/consultations/${c.id}`)).status).toBe(200);
    expect((await admin.get(`/consultations/${c.id}/messages`)).status).toBe(403);
    expect((await chw.get("/consultations")).json.items).toHaveLength(1);
    expect((await other.get("/consultations")).json.items).toHaveLength(0);
  });

  it("escalate surfaces in the clinician queue; completed consultations reject turns", async () => {
    const c = await start(chw);
    await chw.post(`/consultations/${c.id}/escalate`);
    const q = (await clin.get("/consultations?status=ESCALATED")).json.items;
    expect(q.map((x: any) => x.id)).toContain(c.id);
    await chw.post(`/consultations/${c.id}/complete`);
    expect((await turn(chw, c.id, "more")).status).toBe(409);
  });

  it("language can be changed mid-consultation and applies to the next turn", async () => {
    const c = await start(chw, "TRIAGE", "EN");
    await turn(chw, c.id, "one");
    await chw.patch(`/consultations/${c.id}`, { languageSetting: "MIXED" });
    await turn(chw, c.id, "two");
    expect((h.engine.of("triage")[1]!.req as any).language_setting).toBe("mixed");
  });

  it("voice: audio is transcribed and not stored; empty speech is a typed error", async () => {
    const c = await start(chw, "TRIAGE", "MIXED");
    const ok = await chw.upload(`/consultations/${c.id}/audio`, "audio", Buffer.alloc(500, 1), "a.webm", "audio/webm");
    expect(ok.status).toBe(200); expect(ok.json).toMatchObject({ transcript: "child has fever", asr: { provider: "fake", fallbackUsed: false } });
    h.engine.asrImpl = () => ({ text: "  ", provider: "fake", model: "m", latency_ms: 1, fallback_used: false, attempts: [], language_hint: "auto" });
    const empty = await chw.upload(`/consultations/${c.id}/audio`, "audio", Buffer.alloc(500, 1), "a.webm", "audio/webm");
    expect(empty.status).toBe(422); expect(empty.json.error.code).toBe("ASR_EMPTY");
  });

  it("mixed voice fail-safe (FR-MIX-05/07): ASR failure creates nothing; a typed emergency still raises the floor; ASR meta is stored per message", async () => {
    const c = await start(chw, "TRIAGE", "MIXED");
    h.engine.asrImpl = () => { throw new AppError("ASR_FAILED", "all providers failed"); };
    const fail = await chw.upload(`/consultations/${c.id}/audio`, "audio", Buffer.alloc(500, 1), "a.webm", "audio/webm");
    expect(fail.status).toBe(502); expect(fail.json.error.code).toBe("ASR_FAILED"); expect(fail.json.error.retryable).toBe(true);
    expect((await chw.get(`/consultations/${c.id}/messages`)).json.items).toHaveLength(0);          // nothing was stored, urgency untouched
    h.engine.triage = (r) => completeResult(r.text, "ROUTINE");                                      // a lenient model…
    const r = await turn(chw, c.id, "my pikin get chest pain and e dey gasp", undefined, { inputType: "VOICE", asrMeta: { provider: "sahara", model: "m1", latencyMs: 812.4, fallbackUsed: true } });
    expect(r.json.response.urgencyLevel).not.toBe("ROUTINE");                                        // …is still floored by the API's own red-flag check
    expect(r.json.message).toMatchObject({ inputType: "VOICE", asrProvider: "sahara", asrModel: "m1", asrLatencyMs: 812, asrFallbackUsed: true });
  });

  it("stats are aggregates only (TC-ADM-03)", async () => {
    const c = await start(chw); await turn(chw, c.id, "fever");
    const s = (await admin.get("/admin/stats")).json;
    expect(s).toMatchObject({ patients: 1, consultationsByStatus: { ACTIVE: 1 }, urgencyMix: { ROUTINE: 1 }, languageMix: { EN: 1 } });
    expect(JSON.stringify(s)).not.toMatch(/Amina|id"/);
  });
});

describe("queue hints", () => {
  it("list carries urgency + preview for message readers, but never for org admins", async () => {
    const c = await start(chw); await turn(chw, c.id, "child has a very long fever and cough since monday and now breathing fast");
    const own = (await chw.get("/consultations")).json.items.find((x: any) => x.id === c.id);
    expect(own.lastUrgency).toBe("ROUTINE"); expect(own.preview).toMatch(/^child has a very long fever/); expect(own.awaitingAnswer).toBe(false);
    const asAdmin = (await admin.get("/consultations")).json.items.find((x: any) => x.id === c.id);
    expect(asAdmin).toBeDefined(); expect(asAdmin.preview).toBeUndefined(); expect(asAdmin.lastUrgency).toBeUndefined(); expect(JSON.stringify(asAdmin)).not.toMatch(/long fever/);
  });
});
