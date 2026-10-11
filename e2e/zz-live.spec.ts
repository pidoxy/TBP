/* LIVE end-to-end run against REAL providers (OpenAI LLM / ASR / TTS). Not part of CI: costs a few cents per run.
   Run:  LIVE=1 LIVE_DIR=<dir> npx playwright test -c e2e/playwright.config.ts e2e/zz-live.spec.ts --project=desktop  (stack started with PROVIDER_MODE=real) */
import { expect, test, type Page } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";

const API = "http://localhost:4000/api/v1";
const DIR = process.env.LIVE_DIR!;
const out: Record<string, unknown> = {};
const rec = (k: string, v: unknown) => { out[k] = v; writeFileSync(`${DIR}/live-report.json`, JSON.stringify(out, null, 1)); };
test.setTimeout(240_000);

async function call<T = any>(page: Page, method: string, path: string, body?: unknown): Promise<{ status: number; json: T }> {
  return page.evaluate(async ([m, p, b, base]) => {
    const csrf = document.cookie.split("; ").find((c) => c.startsWith("aid_csrf="))?.split("=")[1];
    const r = await fetch(base + p, { method: m as string, credentials: "include", headers: { "content-type": "application/json", "x-csrf-token": csrf ?? "" }, body: b ? JSON.stringify(b) : undefined });
    const t = await r.text(); let j: unknown = t; try { j = JSON.parse(t); } catch { /* not json */ }
    return { status: r.status, json: j as T };
  }, [method, path, body, API] as const);
}
async function upload(page: Page, path: string, field: string, file: string, mime: string, name: string) {
  const b64 = readFileSync(file).toString("base64");
  return page.evaluate(async ([p, f, data, type, n, base]) => {
    const csrf = document.cookie.split("; ").find((c) => c.startsWith("aid_csrf="))?.split("=")[1];
    const bin = Uint8Array.from(atob(data as string), (c) => c.charCodeAt(0));
    const fd = new FormData(); fd.set(f as string, new Blob([bin], { type: type as string }), n as string);
    const r = await fetch(base + (p as string), { method: "POST", credentials: "include", headers: { "x-csrf-token": csrf ?? "" }, body: fd });
    return { status: r.status, json: await r.json().catch(() => null) };
  }, [path, field, b64, mime, name, API] as const);
}
const summary = (r: any) => {
  const res = r?.response?.triageData?.result ?? r?.response?.triageData;
  const rec2 = res?.triage_recommendation;
  return { status: r?.response?.triageData?.status, urgency: rec2?.urgency_level, source: rec2?.urgency_source, lang: res?.language,
    red: (res?.red_flags ?? []).filter((f: any) => !f.negated).map((f: any) => f.id), refs: rec2?.key_guideline_references,
    question: r?.response?.triageData?.next_question, summary: rec2?.summary_of_findings?.slice(0, 160), emergency: rec2?.emergency_instruction?.slice(0, 120),
    referral: rec2?.referral_level, meta: res?.meta && { llm: res.meta.models, lat: res.meta.latencyMs?.total, mismatch: res.meta.languageMismatch, repaired: res.meta.llmRepaired } };
};

test.describe("live: health worker", () => {
  test.use({ storageState: "e2e/.auth/chw.json" });
  test("triage in English, Hausa, Pidgin, mixed; voice; report; read-aloud; consent", async ({ page }) => {
    await page.goto("/app");
    const pat = (await call(page, "POST", "/patients", { firstName: "Live", lastName: `Test${Date.now() % 1000}`, dateOfBirth: "2024-06-01", gender: "FEMALE", allergies: "penicillin" })).json;
    const adult = (await call(page, "POST", "/patients", { firstName: "Ada", lastName: `Live${Date.now() % 1000}`, dateOfBirth: "1999-03-02", gender: "FEMALE" })).json;
    rec("consent", (await call(page, "PUT", `/patients/${adult.id}/consent`, { dataUse: true })).json?.consentRecordedByName);

    const cases: [string, string, string, string][] = [
      ["en_guided", "EN", pat.id, "my child has a cough"],
      ["en_emergency_child", "EN", pat.id, "my 2 year old has fever for three days and now breathes very fast with chest indrawing"],
      ["ha_emergency", "HA", adult.id, "tana da ciwon kirji mai tsanani kuma ba ta iya numfashi sosai"],
      ["pcm_routine", "PCM", adult.id, "my head dey pain me small since yesterday, I no get fever, I dey eat well"],
      ["mixed_pregnancy", "HA", adult.id, "ina da ciki 30 weeks, severe headache since morning, eye dey blur, BP 168/112"],
      ["yo_dehydration", "YO", pat.id, "omo mi n gbuuru omi lati ana, oju re ti wo inu, ko le mu omi daradara, o n sun ju"],
    ];
    for (const [key, lang, pid, text] of cases) {
      const c = (await call(page, "POST", "/consultations", { patientId: pid, mode: "TRIAGE", languageSetting: lang })).json;
      const t0 = Date.now();
      let r = await call(page, "POST", `/consultations/${c.id}/turns`, { clientMsgId: `live-${key}-1`, text, inputType: "TEXT" });
      const first = summary(r.json);
      let answered = 0;
      while (r.json?.response?.triageData?.status === "ASKING" && answered < 3) {   // answer the guided questions like a worker would
        answered++;
        r = await call(page, "POST", `/consultations/${c.id}/turns`, { clientMsgId: `live-${key}-${answered + 1}`, text: answered === 1 ? "for 3 days" : "it is getting worse", inputType: "TEXT" });
      }
      rec(key, { http: r.status, ms: Date.now() - t0, first: first.status === "ASKING" ? { asked: first.question } : undefined, answered, ...summary(r.json), consultationId: c.id });
      if (key === "en_emergency_child") {
        const note = await page.evaluate(async ([id, base]) => (await fetch(`${base}/consultations/${id}/referral-note`, { credentials: "include" })).text(), [c.id, API] as const);
        const pdf = await page.evaluate(async ([id, base]) => { const r = await fetch(`${base}/consultations/${id}/report.pdf`, { credentials: "include" }); return { status: r.status, bytes: (await r.arrayBuffer()).byteLength }; }, [c.id, API] as const);
        const sys = r.json?.response?.id;
        const speech = await page.evaluate(async ([id, base]) => {
          const csrf = document.cookie.split("; ").find((x) => x.startsWith("aid_csrf="))?.split("=")[1];
          const res = await fetch(`${base}/messages/${id}/speech`, { method: "POST", credentials: "include", headers: { "x-csrf-token": csrf ?? "" } });
          return { status: res.status, type: res.headers.get("content-type"), bytes: (await res.arrayBuffer()).byteLength };
        }, [sys, API] as const);
        rec("reports", { referralNoteChars: note.length, referralNoteStart: note.slice(0, 160), pdf, speech });
      }
    }

    // Voice: real speech clips -> transcription -> triage
    for (const k of ["en", "pcm", "mixed"]) {
      const c = (await call(page, "POST", "/consultations", { patientId: pat.id, mode: "TRIAGE", languageSetting: k === "en" ? "EN" : k === "pcm" ? "PCM" : "HA" })).json;
      const t0 = Date.now();
      const asr = await upload(page, `/consultations/${c.id}/audio`, "audio", `${DIR}/clip-${k}.wav`, "audio/wav", `clip-${k}.wav`);
      const asrMs = Date.now() - t0;
      const r = asr.status === 200 ? await call(page, "POST", `/consultations/${c.id}/turns`, { clientMsgId: `live-voice-${k}`, text: asr.json.transcript, inputType: "VOICE", asrMeta: asr.json.asr }) : null;
      rec(`voice_${k}`, { asrHttp: asr.status, asrMs, transcript: asr.json?.transcript, provider: asr.json?.asr?.provider, fallback: asr.json?.asr?.fallbackUsed, triage: r && summary(r.json) });
    }
    expect(Object.keys(out).length).toBeGreaterThan(5);
  });
});

test.describe("live: clinician", () => {
  test.use({ storageState: "e2e/.auth/clinician.json" });
  test("clinical support with an uploaded lab report", async ({ page }) => {
    await page.goto("/app");
    const p = (await call(page, "POST", "/patients", { firstName: "Halima", lastName: `Clin${Date.now() % 1000}`, dateOfBirth: "1999-03-02", gender: "FEMALE", allergies: "sulfa drugs", medicalHistory: "G2P1, 30 weeks pregnant" })).json;
    const up = await upload(page, `/patients/${p.id}/documents`, "file", `${DIR}/lab-report.pdf`, "application/pdf", "lab-report.pdf");
    let doc: any = null;
    for (let i = 0; i < 30; i++) { doc = (await call(page, "GET", `/patients/${p.id}/documents`)).json.items[0]; if (doc?.status === "COMPLETED" || doc?.status === "FAILED") break; await page.waitForTimeout(1000); }
    const c = (await call(page, "POST", "/consultations", { patientId: p.id, mode: "CLINICAL", languageSetting: "EN" })).json;
    const t0 = Date.now();
    const r = await call(page, "POST", `/consultations/${c.id}/turns`, { clientMsgId: "live-clin-1", text: "30 weeks pregnant, headache for two days, swollen feet and face, feels tired and pale. BP 150/96 today.", inputType: "TEXT" });
    const d = r.json?.response?.clinicalData;
    rec("clinical", { uploadHttp: up.status, docStatus: doc?.status, http: r.status, ms: Date.now() - t0,
      conditions: d?.clinical_support_details?.potential_conditions?.map((x: any) => x.name), investigations: d?.clinical_support_details?.suggested_investigations?.map((x: any) => x.test),
      meds: d?.clinical_support_details?.medication_considerations_info?.map((x: any) => x.drug_class_or_info), ruleAlerts: d?.rule_alerts, aiNotes: d?.clinical_support_details?.alerts_and_flags,
      neml: d?.medicine_availability?.map((m: any) => `${m.medicine}: ${m.lists.join("/")}`), docsUsed: d?.documents_used?.map((x: any) => x.filename),
      sources: [...new Set((d?.clinical_support_details?.potential_conditions ?? []).flatMap((x: any) => x.source_ref))].slice(0, 6) });
    await page.goto(`/app/consultations/${c.id}`);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${DIR}/live-clinical.png`, fullPage: true });
  });
});

test.describe("live: public", () => {
  test.use({ storageState: { cookies: [], origins: [] } });
  test("public triage in Hausa and Pidgin", async ({ page }) => {
    await page.goto("/triage");
    for (const [k, lang, text] of [["pub_ha", "HA", "ina da zazzabi da ciwon kai tun jiya"], ["pub_pcm_emergency", "PCM", "my papa fall down, e no dey wake, e no fit talk"]] as const) {
      const t0 = Date.now();
      const r = await page.evaluate(async ([l, t, base]) => { const x = await fetch(`${base}/public/triage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: t, language: l, history: [] }) }); return { status: x.status, json: await x.json() }; }, [lang, text, API] as const);
      rec(k, { http: r.status, ms: Date.now() - t0, ...r.json });
    }
  });
});
