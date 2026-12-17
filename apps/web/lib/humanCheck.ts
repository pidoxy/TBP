import { API_URL } from './api';

/** Public-triage bot protection (FR-PUB-04), browser side. The API says in GET /config whether it is on. When it is, the page shows
 *  one Cloudflare Turnstile check, swaps the token for a short-lived pass (POST /public/human) and sends that pass with every turn.
 *  The pass lives in sessionStorage only for its lifetime; it identifies no one. */
const PASS_KEY = 'aid_pub_pass';
export interface HumanConfig { provider: 'turnstile'; siteKey: string }

let cfg: Promise<HumanConfig | null> | null = null;
export const humanConfig = (fetchImpl: typeof fetch = fetch) => (cfg ??= fetchImpl(`${API_URL}/api/v1/config`, { credentials: 'omit' })
  .then((r) => (r.ok ? r.json() : null)).then((j) => (j?.humanCheck ?? null) as HumanConfig | null).catch(() => null));

export function storedPass(now = Date.now()): string | null {
  try {
    const v = sessionStorage.getItem(PASS_KEY); if (!v) return null;
    const { pass, exp } = JSON.parse(v) as { pass: string; exp: number };
    return exp - 60_000 > now ? pass : null;                               // a minute of slack so a turn never races the expiry
  } catch { return null; }
}

export async function exchangeToken(token: string, fetchImpl: typeof fetch = fetch): Promise<string> {
  const r = await fetchImpl(`${API_URL}/api/v1/public/human`, { method: 'POST', credentials: 'omit', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token }) });
  if (!r.ok) throw new Error(String(r.status));
  const { pass, expiresAt } = (await r.json()) as { pass: string; expiresAt: string };
  try { sessionStorage.setItem(PASS_KEY, JSON.stringify({ pass, exp: Date.parse(expiresAt) })); } catch { /* private mode: kept for this call only */ }
  return pass;
}

export const clearPass = () => { try { sessionStorage.removeItem(PASS_KEY); } catch { /* ignore */ } };

type Turnstile = { render(el: HTMLElement, o: Record<string, unknown>): string; remove(id: string): void };
let script: Promise<Turnstile> | null = null;
/** Loads Cloudflare's script once, only on pages that need it (never part of the page bundle). */
export function loadTurnstile(): Promise<Turnstile> {
  return (script ??= new Promise((resolve, reject) => {
    const w = window as unknown as { turnstile?: Turnstile };
    if (w.turnstile) return resolve(w.turnstile);
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'; s.async = true;
    s.onload = () => (w.turnstile ? resolve(w.turnstile) : reject(new Error('turnstile missing')));
    s.onerror = () => { script = null; reject(new Error('turnstile blocked')); };
    document.head.appendChild(s);
  }));
}
