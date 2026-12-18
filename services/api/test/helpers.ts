import { createServer, type Server as HttpServer } from "node:http";
import type { AddressInfo } from "node:net";
import { io as ioc, type Socket } from "socket.io-client";
import type { ASRResponse, ClinicalSupportResponseV1, TriageTurnResponse } from "@aidcare/contracts";
import { createApp } from "../src/app";
import { buildDeps } from "../src/bootstrap";
import { loadConfig } from "../src/config";
import type { Deps } from "../src/deps";
import { AppError } from "../src/lib/errors";
import type { EngineClient, OcrResult, SafetyCheckResult, TurnRequest } from "../src/engine/client";
import { attachRealtime } from "../src/realtime/ws";
import { makeMailer } from "../src/lib/mailer";
import type { Config } from "../src/config";
import { makeLogger } from "../src/lib/logger";

export const PASSWORD = "Correct-Horse-9!";

/** Programmable in-memory engine. Records every request so tests can assert on what the API sends. */
export class FakeEngine implements EngineClient {
  calls: { fn: string; req: unknown; age?: unknown }[] = [];
  triage: (r: TurnRequest) => TriageTurnResponse | Promise<TriageTurnResponse> = (r) => completeResult(r.text, "ROUTINE");
  clinical: (r: TurnRequest) => ClinicalSupportResponseV1 = (r) => clinicalResult(r.text);
  safety: (text: string) => SafetyCheckResult = (t) => (/chest pain|can'?t breathe/i.test(t)
    ? { red_flags: [{ id: "RF-CHEST-PAIN", matched: "chest pain", lang: "en", severity: "URGENT" }], max_severity: "URGENT", floor: "URGENT", emergency_instruction: { en: "Go to the nearest health facility now." } }
    : { red_flags: [], max_severity: null, floor: null, emergency_instruction: { en: "Go to the nearest health facility now." } });
  asrImpl: () => ASRResponse = () => ({ text: "child has fever", provider: "fake", model: "fake-1", latency_ms: 10, fallback_used: false, attempts: [{ provider: "fake", ok: true }], language_hint: "auto" });
  ocrImpl: () => OcrResult = () => ({ text: "Hb 9.1 g/dL (low)", status: "COMPLETED", provider: "fake-ocr" });
  down = false;     // whole engine unreachable
  llmDown = false;  // engine up, generation failing (safety rules still work)
  private guard(fn: string, req: unknown) { this.calls.push({ fn, req }); if (this.down || (this.llmDown && (fn === "triage" || fn === "clinical"))) throw new AppError("ENGINE_UNAVAILABLE", "down"); }
  async triageTurn(r: TurnRequest) { this.guard("triage", r); return this.triage(r); }
  async clinicalTurn(r: TurnRequest) { this.guard("clinical", r); return this.clinical(r); }
  async asr(audio?: Buffer, filename?: string, mime?: string, language?: string) { this.guard("asr", { language, mime, filename, bytes: audio?.length }); return this.asrImpl(); }
  async safetyCheck(text: string, _l?: unknown, _id?: string, age?: unknown) { this.calls.push({ fn: "safety", req: text, age }); if (this.down) throw new AppError("ENGINE_UNAVAILABLE", "down"); return this.safety(text); }
  async ocr() { this.guard("ocr", null); return this.ocrImpl(); }
  async tts(text: string, language: string) { this.guard("tts", { text, language }); return { audio: Buffer.from("RIFF-fake-wav"), mime: "audio/wav", provider: "fake" }; }
  async ready() { return { ok: !this.down }; }
  of(fn: string) { return this.calls.filter((c) => c.fn === fn); }
}

export function completeResult(text: string, urgency: "ROUTINE" | "MONITOR" | "REFER" | "URGENT" | "EMERGENCY"): TriageTurnResponse {
  const tl = urgency === "ROUTINE" || urgency === "MONITOR" ? "GREEN" : urgency === "REFER" ? "AMBER" : "RED";
  return {
    status: "COMPLETE",
    result: {
      schemaVersion: 1, mode: "chw_triage", input_transcript: text, language: "en", extracted_symptoms: ["fever"], red_flags: [],
      retrieved_guidelines_summary: [{ source: "CHEW Guidelines", code: "2.3", case: "Child with fever", score: 0.5 }],
      triage_recommendation: {
        summary_of_findings: "Fever; assess for danger signs.", recommended_actions_for_chw: ["1. Measure temperature."],
        key_guideline_references: ["CHEW Guidelines - Code: 2.3"], urgency_level: urgency, urgency_label: urgency, traffic_light: tl, urgency_source: "LLM",
      },
      care_note_en: "Fever.", meta: { models: { recommend: "fake-llm" }, promptVersion: "triage-test", kbVersion: "kb-test" },
    },
  };
}

export function clinicalResult(text: string): ClinicalSupportResponseV1 {
  return {
    schemaVersion: 1, mode: "clinical_support", transcript: text,
    extracted_clinical_info: { presenting_symptoms: ["fatigue"], symptom_details: {}, relevant_medical_history: [], relevant_family_history: [], social_history_highlights: [], current_medications_mentioned: [], key_examination_findings_verbalized: [], allergies_mentioned: [] },
    manual_context_provided: null, retrieved_documents_summary: [],
    clinical_support_details: { potential_conditions: [{ name: "Anaemia", reasoning: "r", source_ref: ["s"] }], suggested_investigations: [], medication_considerations_info: [], alerts_and_flags: [], differential_summary_for_doctor: "d" },
    meta: { models: { support: "fake-llm" } },
  };
}

export interface Harness { deps: Deps; engine: FakeEngine; server: HttpServer; url: string; close(): Promise<void>; outbox: () => { to: string; subject: string; text: string }[]; cfg: Config }

export async function startHarness(over: Partial<NodeJS.ProcessEnv> = {}, realEngine = false): Promise<Harness> {
  const cfg = loadConfig({ ...process.env, ...over });
  const engine = new FakeEngine();
  const log = makeLogger("silent");
  const mailer = makeMailer({ ...cfg, EMAIL_DRIVER: "memory" } as Config, log);
  const deps = buildDeps(cfg, realEngine ? { mailer } : { engine, mailer });
  const server = createServer(createApp(deps));
  attachRealtime(server, deps);
  await new Promise<void>((r) => server.listen(0, r));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return {
    deps, engine, server, url, cfg, outbox: () => mailer.outbox ?? [],
    async close() { await deps.jobs.drain(); server.closeAllConnections?.(); await new Promise<void>((r) => server.close(() => r())); await deps.unscopedDb.$disconnect(); },
  };
}

export async function resetDb(h: Harness) {
  await h.deps.unscopedDb.$executeRawUnsafe(`TRUNCATE "review_flags","chats","patient_documents","consultations","patients","invites","email_tokens","sessions","audit_logs","users","organizations","public_triage_sessions","rate_counters","chc_entitlements","chc_case_stats","jobs","idempotency_keys" RESTART IDENTITY CASCADE`);
  if (h.deps.mailer.outbox) h.deps.mailer.outbox.length = 0;
}

/** Tiny cookie-aware HTTP client that mimics the web app (echoes the CSRF cookie in X-CSRF-Token). */
export class Client {
  jar = new Map<string, string>();
  constructor(public base: string, public origin = "http://localhost:3000") {}
  get cookieHeader() { return [...this.jar].map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("; "); }
  csrfName() { return [...this.jar.keys()].find((k) => k.endsWith("aid_csrf")); }
  async req(method: string, path: string, body?: unknown, opts: { csrf?: boolean; headers?: Record<string, string>; raw?: BodyInit; bearer?: string } = {}) {
    const headers: Record<string, string> = { origin: this.origin, ...(opts.headers ?? {}) };
    if (this.jar.size) headers.cookie = this.cookieHeader;
    const cn = this.csrfName();
    if (opts.csrf !== false && cn && method !== "GET") headers["x-csrf-token"] = this.jar.get(cn)!;
    if (opts.bearer) headers.authorization = `Bearer ${opts.bearer}`;
    let payload: BodyInit | undefined = opts.raw;
    if (body !== undefined) { headers["content-type"] = "application/json"; payload = JSON.stringify(body); }
    const res = await fetch(`${this.base}${path}`, { method, headers, body: payload });
    for (const sc of res.headers.getSetCookie?.() ?? []) {
      const [pair, ...attrs] = sc.split(";"); const i = pair!.indexOf("="); const k = pair!.slice(0, i).trim(); const v = decodeURIComponent(pair!.slice(i + 1));
      if (/max-age=0|expires=thu, 01 jan 1970/i.test(attrs.join(";")) || v === "") this.jar.delete(k); else this.jar.set(k, v);
    }
    const text = await res.text();
    let json: any = undefined; try { json = text ? JSON.parse(text) : undefined; } catch { /* non-JSON */ }
    return { status: res.status, json, headers: res.headers, text };
  }
  get = (p: string, o?: Parameters<Client["req"]>[3]) => this.req("GET", `/api/v1${p}`, undefined, o);
  post = (p: string, b?: unknown, o?: Parameters<Client["req"]>[3]) => this.req("POST", `/api/v1${p}`, b ?? {}, o);
  patch = (p: string, b?: unknown) => this.req("PATCH", `/api/v1${p}`, b ?? {});
  put = (p: string, b?: unknown) => this.req("PUT", `/api/v1${p}`, b ?? {});
  del = (p: string) => this.req("DELETE", `/api/v1${p}`);
  async upload(p: string, field: string, data: Buffer, filename: string, type: string, extra: Record<string, string> = {}) {
    const fd = new FormData(); fd.set(field, new Blob([new Uint8Array(data)], { type }), filename); for (const [k, v] of Object.entries(extra)) fd.set(k, v);
    const headers: Record<string, string> = { origin: this.origin, cookie: this.cookieHeader };
    const cn = this.csrfName(); if (cn) headers["x-csrf-token"] = this.jar.get(cn)!;
    const res = await fetch(`${this.base}/api/v1${p}`, { method: "POST", headers, body: fd });
    const text = await res.text(); let json: any; try { json = JSON.parse(text); } catch { /* */ }
    return { status: res.status, json };
  }
  cookie(name: string) { return [...this.jar].find(([k]) => k.endsWith(name))?.[1]; }
}

/** Signs up an org, verifies the email (token read from the memory outbox) and logs the admin in. */
export async function signupAndLogin(h: Harness, name = "Org", email = `admin-${Math.random().toString(36).slice(2)}@example.test`) {
  const c = new Client(h.url);
  const s = await c.post("/auth/signup-org", { orgName: name, adminFirstName: "Ada", adminLastName: "Admin", email, password: PASSWORD });
  if (s.status !== 201) throw new Error(`signup failed ${s.status} ${s.text}`);
  const mail = h.outbox().filter((m) => m.to === email).pop()!;
  const token = new URL(/https?:\S+/.exec(mail.text)![0]).searchParams.get("token")!;
  const v = await c.post("/auth/verify-email", { token });
  if (v.status !== 204) throw new Error(`verify failed ${v.status} ${v.text}`);
  const l = await c.post("/auth/login", { email, password: PASSWORD });
  if (l.status !== 200) throw new Error(`login failed ${l.status} ${l.text}`);
  return { client: c, email, user: l.json.user as { id: string; organizationId: string } };
}

/** Invites a user into the admin's org and accepts the invite from a fresh client. */
export async function inviteAndAccept(h: Harness, admin: Client, role: "CLINICIAN" | "CHW" | "ORG_ADMIN", email = `${role.toLowerCase()}-${Math.random().toString(36).slice(2)}@example.test`) {
  const inv = await admin.post("/users/invite", { email, role });
  if (inv.status !== 201) throw new Error(`invite failed ${inv.status} ${inv.text}`);
  const mail = h.outbox().filter((m) => m.to === email).pop()!;
  const token = new URL(/https?:\S+/.exec(mail.text)![0]).searchParams.get("token")!;
  const c = new Client(h.url);
  const a = await c.post("/auth/accept-invite", { token, firstName: "Test", lastName: role, password: PASSWORD });
  if (a.status !== 201) throw new Error(`accept failed ${a.status} ${a.text}`);
  return { client: c, email, user: a.json.user as { id: string; organizationId: string } };
}

export const patientBody = (over: Record<string, unknown> = {}) => ({ firstName: "Amina", lastName: "Bello", dateOfBirth: "2021-03-04", gender: "FEMALE", allergies: "penicillin", ...over });

export function socketFor(h: Harness, c: Pick<Client, "cookieHeader">, opts: { bearer?: string; query?: Record<string, string> } = {}): Socket {
  return ioc(`${h.url}/ws`, {
    path: "/socket.io/", transports: ["websocket"], forceNew: true, reconnection: false, query: opts.query,
    extraHeaders: { cookie: c.cookieHeader, origin: "http://localhost:3000" }, auth: opts.bearer ? { token: opts.bearer } : undefined,
  });
}
export const once = <T = any>(s: Socket, ev: string, ms = 5000) => new Promise<T>((res, rej) => { const t = setTimeout(() => rej(new Error(`timeout waiting ${ev}`)), ms); s.once(ev, (p: T) => { clearTimeout(t); res(p); }); });
