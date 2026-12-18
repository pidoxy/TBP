import { API_URL, ApiError, type ApiErrorBody } from './api';
import { clearPass, storedPass } from './humanCheck';

export type PubLang = 'EN' | 'HA' | 'YO' | 'IG' | 'PCM' | 'MIXED';
export type PubLevel = 'EMERGENCY' | 'URGENT' | 'MONITOR';
export interface PubTurn { role: 'user' | 'assistant'; text: string }
export type PubReply =
  | { status: 'ASKING'; nextQuestion: string; language: string }
  | { status: 'COMPLETE'; level: PubLevel; instruction: string; steps: string[]; language: string; callNumber: string; degraded?: boolean };

/** The API wants the bot check first (FR-PUB-04). A red flag never raises this: the API answers those without a pass. */
export class HumanCheckRequired extends Error { constructor() { super('human check required'); } }

/** Anonymous call: no cookies, no CSRF. Stored on the device: the one-time disclaimer flag and, when bot protection is on, the
 *  short-lived pass (sessionStorage). */
export async function publicTriage(body: { text: string; language: PubLang; history: PubTurn[] }, fetchImpl: typeof fetch = fetch): Promise<PubReply> {
  const pass = typeof window === 'undefined' ? null : storedPass();
  const res = await fetchImpl(`${API_URL}/api/v1/public/triage`, { method: 'POST', credentials: 'omit', headers: { 'content-type': 'application/json', ...(pass ? { 'x-human-pass': pass } : {}) }, body: JSON.stringify(body) });
  if (res.status === 403) {
    const j = await res.json().catch(() => null) as { error?: { details?: { path: string }[] } } | null;
    if (j?.error?.details?.some((d) => d.path === 'x-human-pass')) { clearPass(); throw new HumanCheckRequired(); }
  }
  if (!res.ok) throw new Error(String(res.status));
  return (await res.json()) as PubReply;
}

/** Public voice input (FR-PUB-03): one short clip → transcript. Anonymous like the triage call: no cookies, nothing stored on either side,
 *  the language the person chose goes to the speech engine so Hausa/Yorùbá/Igbo/Pidgin are heard as such. The caller edits the transcript
 *  before it is sent as text. Same human pass as triage; without one the API refuses (there is no red-flag shortcut for audio, the
 *  person can still type). Failures come back as ApiError so the shared recorder can show the API's own message. */
export const PUBLIC_AUDIO_MAX_BYTES = 4 * 1024 * 1024;   // the API's public clip limit
export async function publicAsr(blob: Blob, ext: string, language: PubLang, fetchImpl: typeof fetch = fetch): Promise<{ transcript: string; provider?: string; fallbackUsed?: boolean }> {
  const pass = typeof window === 'undefined' ? null : storedPass();
  const form = new FormData(); form.set('language', language); form.set('audio', blob, `recording.${ext}`);
  const res = await fetchImpl(`${API_URL}/api/v1/public/asr`, { method: 'POST', credentials: 'omit', headers: pass ? { 'x-human-pass': pass } : {}, body: form });
  if (res.ok) return (await res.json()) as { transcript: string; provider?: string; fallbackUsed?: boolean };
  const j = await res.json().catch(() => null) as { error?: ApiErrorBody } | null;
  if (res.status === 403 && j?.error?.details?.some((d) => d.path === 'x-human-pass')) { clearPass(); throw new HumanCheckRequired(); }
  throw new ApiError(res.status, j?.error ?? { code: 'INTERNAL', message: String(res.status) });
}

export const DISCLAIMER_KEY = 'aid_pub_ack_v1';
export const readAck = () => { try { return localStorage.getItem(DISCLAIMER_KEY) === '1'; } catch { return false; } };
export const writeAck = () => { try { localStorage.setItem(DISCLAIMER_KEY, '1'); } catch { /* private mode: asks again next visit */ } };

/** Plain-text version for sharing/printing (FR-PUB-05). */
export const shareText = (level: string, instruction: string, steps: string[]) => [`ComCare — ${level}`, instruction, ...steps.map((s, i) => `${i + 1}. ${s}`), 'Guidance only, not a diagnosis. Emergency: call 112.'].join('\n');
