import { API_URL } from './api';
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

export const DISCLAIMER_KEY = 'aid_pub_ack_v1';
export const readAck = () => { try { return localStorage.getItem(DISCLAIMER_KEY) === '1'; } catch { return false; } };
export const writeAck = () => { try { localStorage.setItem(DISCLAIMER_KEY, '1'); } catch { /* private mode: asks again next visit */ } };

/** Plain-text version for sharing/printing (FR-PUB-05). */
export const shareText = (level: string, instruction: string, steps: string[]) => [`AidCare — ${level}`, instruction, ...steps.map((s, i) => `${i + 1}. ${s}`), 'Guidance only, not a diagnosis. Emergency: call 112.'].join('\n');
