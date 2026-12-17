import { createHmac, createHash } from "node:crypto";
import {
  ASRResponse, ClinicalSupportResponseV1, TriageTurnResponse,
  type Cadre, type LanguageSetting, type RedFlag,
} from "@aidcare/contracts";
import { AppError } from "../lib/errors";

export interface AgeInfo { age_years?: number; age_months?: number }
export interface PatientContext { age_years: number | null; age_months?: number | null; gender: string | null; medical_history: string | null; allergies: string | null; current_medications: string | null }
export interface TurnRequest {
  text: string;
  language_setting: LanguageSetting;
  history: { role: "user" | "assistant"; text: string }[];
  patient_context: PatientContext | null;
  document_snippets: { document_id: string; filename: string; text: string }[];
  manual_context: string | null;
  public?: boolean;
  cadre?: Cadre | null;          // worker cadre → engine scope-of-practice gate (FR-SCOPE-01)
}
export interface SafetyCheckResult { red_flags: RedFlag[]; max_severity: "WATCH" | "URGENT" | "EMERGENCY" | null; floor: string | null; emergency_instruction: Record<string, string> }
export interface OcrResult { text: string; status: "COMPLETED" | "COMPLETED_EMPTY" | "FAILED"; provider: string; error?: string }

export interface EngineClient {
  triageTurn(r: TurnRequest, requestId?: string): Promise<TriageTurnResponse>;
  clinicalTurn(r: TurnRequest, requestId?: string): Promise<ClinicalSupportResponseV1>;
  asr(audio: Buffer, filename: string, mime: string, language: string, requestId?: string): Promise<ASRResponse>;
  safetyCheck(text: string, languageSetting: LanguageSetting, requestId?: string, age?: AgeInfo): Promise<SafetyCheckResult>;
  ocr(data: Buffer, filename: string, mime: string, requestId?: string): Promise<OcrResult>;
  tts(text: string, language: string, requestId?: string): Promise<{ audio: Buffer; mime: string; provider: string }>;
  ready(): Promise<{ ok: boolean; detail?: unknown }>;
}

interface Opts { baseUrl: string; internalKey: string; timeoutMs: number; fetchImpl?: typeof fetch }

/** Typed engine client: HMAC-signed internal calls, timeouts, one retry on transient failure, circuit breaker,
 *  and strict response validation against @aidcare/contracts (invalid ⇒ LLM_FAILED, never trusted). */
export class HttpEngineClient implements EngineClient {
  private failures = 0;
  private openUntil = 0;
  private readonly f: typeof fetch;
  constructor(private readonly o: Opts) { this.f = o.fetchImpl ?? fetch; }

  private sign(path: string): Record<string, string> {
    const ts = String(Math.floor(Date.now() / 1000));
    const sig = createHmac("sha256", this.o.internalKey).update(`${ts}.${path}`).digest("hex");
    return { "x-internal-timestamp": ts, "x-internal-signature": sig };
  }

  private async call(path: string, init: { method?: string; json?: unknown; form?: FormData; binary?: boolean }, requestId?: string, retry = true): Promise<unknown> {
    if (Date.now() < this.openUntil) throw new AppError("ENGINE_UNAVAILABLE", "AI service temporarily unavailable");
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), this.o.timeoutMs);
    try {
      const headers: Record<string, string> = { ...this.sign(path), ...(requestId ? { "x-request-id": requestId } : {}) };
      if (init.json !== undefined) headers["content-type"] = "application/json";
      const res = await this.f(`${this.o.baseUrl}${path}`, {
        method: init.method ?? "POST", headers, signal: ctl.signal,
        body: init.form ?? (init.json !== undefined ? JSON.stringify(init.json) : undefined),
      });
      if (res.status >= 500 && retry) { this.failures++; this.trip(); return this.call(path, init, requestId, false); }
      if (!res.ok) {
        this.failures += res.status >= 500 ? 1 : 0;
        this.trip();
        const body = await res.text().catch(() => "");
        if (res.status === 401 || res.status === 403) throw new AppError("ENGINE_UNAVAILABLE", "AI service rejected the internal credentials", undefined, false);
        const code = res.status === 422 ? "ASR_EMPTY" : path.startsWith("/v1/asr") ? "ASR_FAILED" : path.startsWith("/v1/tts") ? "TTS_FAILED" : res.status === 503 ? "KB_UNAVAILABLE" : "LLM_FAILED";
        throw new AppError(code, `Engine error ${res.status}`, undefined, res.status >= 500);
      }
      this.failures = 0;
      if (init.binary) return { audio: Buffer.from(await res.arrayBuffer()), mime: res.headers.get("content-type") ?? "application/octet-stream", provider: res.headers.get("x-tts-provider") ?? "unknown" };
      return await res.json();
    } catch (e) {
      if (e instanceof AppError) throw e;
      this.failures++; this.trip();
      if ((e as Error).name === "AbortError") throw new AppError("ENGINE_TIMEOUT", "AI service timed out");
      throw new AppError("ENGINE_UNAVAILABLE", "AI service unreachable");
    } finally { clearTimeout(timer); }
  }

  private trip(): void { if (this.failures >= 5) { this.openUntil = Date.now() + 30_000; this.failures = 0; } }

  private parse<T>(schema: { safeParse(v: unknown): { success: boolean; data?: T } }, v: unknown, what: string): T {
    const r = schema.safeParse(v);
    if (!r.success) throw new AppError("LLM_FAILED", `Engine returned an invalid ${what}`);
    return r.data as T;
  }

  async triageTurn(r: TurnRequest, id?: string) { return this.parse<TriageTurnResponse>(TriageTurnResponse, await this.call("/v1/triage/turn", { json: r }, id), "triage response"); }
  async clinicalTurn(r: TurnRequest, id?: string) { return this.parse<ClinicalSupportResponseV1>(ClinicalSupportResponseV1, await this.call("/v1/clinical/turn", { json: r }, id), "clinical response"); }

  async asr(audio: Buffer, filename: string, mime: string, language: string, id?: string) {
    const form = new FormData();
    form.set("audio", new Blob([new Uint8Array(audio)], { type: mime }), filename);
    form.set("language", language); form.set("fallback", "true");
    return this.parse<ASRResponse>(ASRResponse, await this.call("/v1/asr", { form }, id), "ASR response");
  }

  async tts(text: string, language: string, id?: string) {
    return (await this.call("/v1/tts", { json: { text, language }, binary: true }, id)) as { audio: Buffer; mime: string; provider: string };
  }

  async safetyCheck(text: string, languageSetting: LanguageSetting, id?: string, age?: AgeInfo) {
    return (await this.call("/v1/safety/check", { json: { text, language_setting: languageSetting, ...age } }, id)) as SafetyCheckResult;
  }

  async ocr(data: Buffer, filename: string, mime: string, id?: string) {
    const form = new FormData();
    form.set("file", new Blob([new Uint8Array(data)], { type: mime }), filename);
    return (await this.call("/v1/docs/ocr", { form }, id)) as OcrResult;
  }

  async ready() {
    try {
      const res = await this.f(`${this.o.baseUrl}/ready`, { headers: this.sign("/ready") });
      return { ok: res.ok, detail: await res.json().catch(() => undefined) };
    } catch { return { ok: false }; }
  }
}
export const bodyHash = (b: string) => createHash("sha256").update(b).digest("hex");
