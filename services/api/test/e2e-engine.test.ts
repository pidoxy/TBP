import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { inviteAndAccept, patientBody, resetDb, signupAndLogin, startHarness, type Client, type Harness } from "./helpers";

/** Real TypeScript API ↔ real Python engine (fake providers) over HTTP: proves HMAC signing, the wire contracts and the
 *  cross-runtime safety floor. Skipped when the engine venv is absent; CI creates it (ENGINE_PYTHON). */
const ENGINE_DIR = path.resolve(__dirname, "../../engine");
const PY = process.env.ENGINE_PYTHON ?? path.join(ENGINE_DIR, ".venv-core/bin/python");
const KEY = "test-internal-key-0123456789";
const run = existsSync(PY) ? describe : describe.skip;

let proc: ChildProcess; let h: Harness; let chw: Client, clin: Client, admin: Client, patientId: string;
const PORT = 20000 + Math.floor(Math.random() * 15000);

async function waitFor(url: string, ms = 20000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { try { if ((await fetch(url)).ok) return; } catch { /* retry */ } await new Promise((r) => setTimeout(r, 200)); }
  throw new Error(`engine did not start: ${url}`);
}

run("API ↔ Engine v1 end-to-end (fake providers)", () => {
  beforeAll(async () => {
    proc = spawn(PY, ["-m", "uvicorn", "aidcare_pipeline.v1.app:create_app", "--factory", "--port", String(PORT), "--log-level", "warning"], {
      cwd: ENGINE_DIR, env: { ...process.env, PROVIDER_MODE: "fake", ENGINE_INTERNAL_KEY: KEY, ENV: "test" }, stdio: "ignore",
    });
    await waitFor(`http://127.0.0.1:${PORT}/health`);
    h = await startHarness({ ENGINE_URL: `http://127.0.0.1:${PORT}`, ENGINE_INTERNAL_KEY: KEY }, true);
    await resetDb(h);
    admin = (await signupAndLogin(h)).client;
    chw = (await inviteAndAccept(h, admin, "CHW")).client; clin = (await inviteAndAccept(h, admin, "CLINICIAN")).client;
    patientId = (await chw.post("/patients", patientBody())).json.id;
  }, 60_000);
  afterAll(async () => { await h?.close(); proc?.kill("SIGTERM"); });

  const start = async (c: Client, mode = "TRIAGE", languageSetting = "EN") => (await c.post("/consultations", { patientId, mode, languageSetting })).json;
  const turn = (c: Client, id: string, text: string, extra: object = {}) => c.post(`/consultations/${id}/turns`, { clientMsgId: `e2e-${Math.random().toString(36).slice(2, 12)}`, text, ...extra });

  it("readiness reflects the real engine", async () => {
    const r = await fetch(`${h.url}/ready`); expect(r.status).toBe(200);
  });

  it("short message → follow-up question; reply → cited, schema-valid result", async () => {
    const c = await start(chw);
    const a = await turn(chw, c.id, "fever");
    expect(a.json.response.triageData.status).toBe("ASKING");
    const b = await turn(chw, c.id, "three days now, with a cough");
    const res = b.json.response.triageData;
    expect(res.status).toBe("COMPLETE");
    expect(res.result.triage_recommendation.key_guideline_references[0]).toMatch(/^CHEW Guidelines/);
    expect(b.json.response).toMatchObject({ urgencyLevel: expect.stringMatching(/REFER|MONITOR/), kbVersion: expect.any(String), reviewState: "DRAFT" });
  });

  it("red flag ⇒ RED with a static emergency instruction, determined by rules, across the wire", async () => {
    const c = await start(chw);
    const r = await turn(chw, c.id, "He has chest pain since morning");
    expect(r.json.response).toMatchObject({ urgencyLevel: "URGENT", trafficLight: "RED" });
    expect(["RULE", "BOTH"]).toContain(r.json.response.urgencySource);
    expect(r.json.response.triageData.result.triage_recommendation.emergency_instruction).toMatch(/emergency/i);
  });

  it("mixed language: verbatim text kept, English care note, RED", async () => {
    const c = await start(chw, "TRIAGE", "MIXED");
    const text = "Chest dey pain me since Monday, ina jin kamar BP ya hau";
    const r = await turn(chw, c.id, text, { inputType: "VOICE", asrMeta: { provider: "fake", model: "fake-asr-1", latencyMs: 5, fallbackUsed: false } });
    expect(r.json.message.userMessage).toBe(text);
    expect(r.json.message).toMatchObject({ inputType: "VOICE", asrProvider: "fake" });
    expect(r.json.response.triageData.result.care_note_en).toContain(text);
    expect(r.json.response.trafficLight).toBe("RED");
    expect(["pcm", "ha"]).toContain(r.json.response.triageData.result.language);
  });

  it("voice: audio transcribed by the engine and returned editable", async () => {
    const c = await start(chw, "TRIAGE", "MIXED");
    const up = await chw.upload(`/consultations/${c.id}/audio`, "audio", Buffer.from("FAKE:my head dey pain me since yesterday"), "a.webm", "audio/webm");
    expect(up.status).toBe(200); expect(up.json.transcript).toBe("my head dey pain me since yesterday"); expect(up.json.asr.provider).toBe("fake");
    const empty = await chw.upload(`/consultations/${c.id}/audio`, "audio", Buffer.from("FAKE:"), "a.webm", "audio/webm");
    expect(empty.status).toBe(422); expect(empty.json.error.code).toBe("ASR_EMPTY");
  });

  it("clinical mode: every item is cited; allergy cross-check surfaces as a rule alert", async () => {
    await chw.patch(`/patients/${patientId}`, { allergies: "iron" });
    const c = await start(clin, "CLINICAL");
    const r = await turn(clin, c.id, "fatigue and pallor for two weeks");
    const d = r.json.response.clinicalData;
    expect(d.clinical_support_details.potential_conditions[0].source_ref.length).toBeGreaterThan(0);
    expect(d.rule_alerts[0]).toMatch(/allergy/i);
  });

  it("document OCR goes through the engine and is used as context", async () => {
    const PDF = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(100, 1)]);
    await chw.upload(`/patients/${patientId}/documents`, "file", PDF, "lab.pdf", "application/pdf");
    await h.deps.jobs.drain();
    const docs = (await chw.get(`/patients/${patientId}/documents`)).json.items;
    expect(docs[0]).toMatchObject({ status: "COMPLETED", ocrProvider: "fake-ocr" });
    const c = await start(chw);
    const r = await turn(chw, c.id, "I have been tired and weak for about two weeks now and I also feel dizzy when I stand up");
    expect(r.json.response.triageData.result.documents_used[0].filename).toBe("lab.pdf");
    expect(r.json.response.triageData.result.patient_context_used.historical_documents_count).toBe(1);
  });

  it("a wrong internal key is rejected by the engine and surfaced as a non-retryable config error", async () => {
    const bad = await startHarness({ ENGINE_URL: `http://127.0.0.1:${PORT}`, ENGINE_INTERNAL_KEY: "another-internal-key-99999" }, true);
    try {
      const ready = await fetch(`${bad.url}/ready`); expect(ready.status).toBe(200);          // /ready is open on the engine
      const e = await bad.deps.engine.safetyCheck("x", "en").catch((x) => x);
      expect(e).toMatchObject({ code: "ENGINE_UNAVAILABLE", retryable: false });
    } finally { await bad.close(); }
  });
});
