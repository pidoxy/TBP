/* Server side of the Lagos Life community health centre, run as Vercel functions (pages/api/chc/*).
   It does what Vatar requires of a game's server, plus anonymous counts for testing:
   - who is playing: the player's short-lived session is checked with Vatar (we only ever see a per-game pseudonym and a name);
   - purchases: checked with Vatar before anything is unlocked, recorded once per purchase, then marked delivered;
   - testing: anonymous per-case counts (plays, correct answers, "does this sound right?") with no player ids.
   No accounts, no cookies, no health data about real people: every patient in the game is fictional.
   Framework-free on purpose: the handlers take a store and a Vatar client, so tests use in-memory fakes. */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

export const PRODUCTS = new Set(['health_officer_course']);
const LANGS = ['en', 'pcm', 'ha', 'yo', 'ig'] as const;
const DESKS = ['avatar', 'shift'] as const;

// ── Vatar Games API (https://lagoslife.app/developers/docs) ─────────────────────────────────────────────────────────────
export interface VatarSession { playerId: string; name: string; gameId: string; exp: number; mode: 'live' | 'test' }
export interface VatarPurchase { id: string; productId: string; playerId: string; amount: number; currency: string; status: 'paid' | 'delivered' | 'refunded'; mode: 'live' | 'test' }
export class VatarError extends Error { constructor(readonly status: number, readonly code: string) { super(`vatar ${status} ${code}`); } }
export interface Vatar {
  verifySession(session: string): Promise<VatarSession>;
  getPurchase(id: string): Promise<VatarPurchase>;
  deliver(id: string): Promise<void>;
}

export function makeVatar(base: string, secret: string | undefined, fetchImpl: typeof fetch = fetch): Vatar {
  const root = base.replace(/\/$/, '');
  async function call<T>(path: string, body?: unknown): Promise<T> {
    if (!secret) throw new VatarError(503, 'not_configured');
    const r = await fetchImpl(root + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
    const j = (await r.json().catch(() => ({}))) as { error?: string } & T;
    if (!r.ok) throw new VatarError(r.status, j.error ?? 'error');
    return j;
  }
  return {
    verifySession: (session) => call<VatarSession>('/session/verify', { session }),
    getPurchase: (id) => call<VatarPurchase>(`/purchases/${encodeURIComponent(id)}`),
    deliver: async (id) => { await call(`/purchases/${encodeURIComponent(id)}/deliver`, {}); },
  };
}

/** X-Vatar-Signature: "sha256=" + hex HMAC-SHA256 of the raw body with the webhook signing secret, compared in constant time. */
export function webhookSignatureOk(raw: Buffer, header: string | undefined, secret: string | undefined): boolean {
  if (!secret || !header) return false;
  const want = Buffer.from('sha256=' + createHmac('sha256', secret).update(raw).digest('hex'));
  const got = Buffer.from(header);
  return want.length === got.length && timingSafeEqual(want, got);
}

// ── Storage (Postgres in production, memory in tests) ──────────────────────────────────────────────────────────────────
export interface Grant { purchaseId: string; playerId: string; productId: string; mode: string }
export interface CaseEvent { caseId: string; lang: (typeof LANGS)[number]; desk: (typeof DESKS)[number]; correct?: boolean; sounds?: 'ok' | 'off' }
export interface StatRow { caseId: string; lang: string; desk: string; plays: number; correct: number; soundsOk: number; soundsOff: number }
export interface Store {
  owned(playerId: string): Promise<string[]>;
  grant(g: Grant): Promise<void>;           // idempotent per purchaseId
  record(events: CaseEvent[]): Promise<void>;
  stats(): Promise<StatRow[]>;
  hit(key: string, windowMs: number): Promise<number>;   // fixed-window rate counter shared by every function instance
}

export function memoryStore(): Store {
  const grants = new Map<string, Grant>(); const rows = new Map<string, StatRow>(); const counters = new Map<string, { at: number; n: number }>();
  return {
    async owned(p) { return [...new Set([...grants.values()].filter((g) => g.playerId === p).map((g) => g.productId))]; },
    async grant(g) { if (!grants.has(g.purchaseId)) grants.set(g.purchaseId, g); },
    async record(events) {
      for (const e of events) {
        const k = `${e.caseId}|${e.lang}|${e.desk}`;
        const r = rows.get(k) ?? { caseId: e.caseId, lang: e.lang, desk: e.desk, plays: 0, correct: 0, soundsOk: 0, soundsOff: 0 };
        if (e.correct !== undefined) { r.plays++; if (e.correct) r.correct++; }
        if (e.sounds === 'ok') r.soundsOk++; if (e.sounds === 'off') r.soundsOff++;
        rows.set(k, r);
      }
    },
    async stats() { return [...rows.values()].sort((a, b) => `${a.caseId}${a.lang}`.localeCompare(`${b.caseId}${b.lang}`)); },
    async hit(key, windowMs) { const c = counters.get(key); const now = Date.now(); if (!c || now - c.at > windowMs) { counters.set(key, { at: now, n: 1 }); return 1; } c.n++; return c.n; },
  };
}

// ── Handlers ────────────────────────────────────────────────────────────────────────────────────────────────────────────
export interface Deps { store: Store; vatar: Vatar; webhookSecret?: string; rateLimit?: boolean; log?: (msg: string) => void }
export interface Reply { status: number; json?: unknown }
const err = (status: number, code: string, message: string): Reply => ({ status, json: { error: { code, message } } });

const SessionBody = z.object({ session: z.string().min(10).max(4096) }).strict();
const ClaimBody = z.object({ session: z.string().min(10).max(4096), purchaseId: z.string().min(4).max(128) }).strict();
const EventsBody = z.object({
  events: z.array(z.object({
    caseId: z.string().regex(/^[a-z0-9-]{3,48}$/), lang: z.enum(LANGS), desk: z.enum(DESKS),
    correct: z.boolean().optional(), sounds: z.enum(['ok', 'off']).optional(),
  }).strict()).min(1).max(30),
}).strict();

function fromVatar(e: unknown): Reply {
  if (e instanceof VatarError) {
    if (e.code === 'not_configured') return err(503, 'SERVICE_UNAVAILABLE', 'Lagos Life is not connected yet');
    if (e.status === 401 || e.status === 403) return err(401, 'AUTH_REQUIRED', 'Your Lagos Life session has expired. Close and reopen the game.');
    if (e.status === 404) return err(404, 'NOT_FOUND', 'Purchase not found');
    if (e.status === 429) return err(429, 'RATE_LIMITED', 'Too many requests. Try again shortly.');
    return err(502, 'UPSTREAM_FAILED', 'Lagos Life did not answer. Try again.');
  }
  throw e;
}

async function limited(d: Deps, route: string, ip: string, limit: number): Promise<boolean> {
  if (d.rateLimit === false) return false;
  return (await d.store.hit(`chc:${route}:${ip}`, 10 * 60_000)) > limit;
}
const tooMany = err(429, 'RATE_LIMITED', 'Too many requests. Wait a few minutes.');
const invalid = (e: z.ZodError) => err(422, 'VALIDATION_FAILED', e.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));

/** Who is playing, and what they already own (a reinstall or a new phone keeps the course). */
export async function session(d: Deps, body: unknown, ip: string): Promise<Reply> {
  if (await limited(d, 'session', ip, 120)) return tooMany;
  const b = SessionBody.safeParse(body); if (!b.success) return invalid(b.error);
  try {
    const s = await d.vatar.verifySession(b.data.session);
    return { status: 200, json: { player: { name: s.name }, mode: s.mode, owned: await d.store.owned(s.playerId) } };
  } catch (e) { return fromVatar(e); }
}

/** A purchase the game reports: real only when Vatar says it is paid, for this player, for a product we sell. */
export async function claim(d: Deps, body: unknown, ip: string): Promise<Reply> {
  if (await limited(d, 'claim', ip, 60)) return tooMany;
  const b = ClaimBody.safeParse(body); if (!b.success) return invalid(b.error);
  try {
    const s = await d.vatar.verifySession(b.data.session);
    const p = await d.vatar.getPurchase(b.data.purchaseId);
    if (p.playerId !== s.playerId) return err(403, 'FORBIDDEN', 'That purchase belongs to someone else');
    if (p.status === 'refunded') return err(409, 'CONFLICT', 'That purchase was refunded');
    if (!PRODUCTS.has(p.productId)) return err(404, 'NOT_FOUND', 'Unknown product');
    await d.store.grant({ purchaseId: p.id, playerId: p.playerId, productId: p.productId, mode: p.mode });
    if (p.status === 'paid') await d.vatar.deliver(p.id);
    d.log?.(`chc purchase delivered: ${p.productId} (${p.mode})`);
    return { status: 200, json: { owned: await d.store.owned(s.playerId) } };
  } catch (e) { return fromVatar(e); }
}

/** Anonymous testing counts. Fictional cases only; nothing identifies the player. */
export async function events(d: Deps, body: unknown, ip: string): Promise<Reply> {
  if (await limited(d, 'events', ip, 300)) return tooMany;
  const b = EventsBody.safeParse(body); if (!b.success) return invalid(b.error);
  await d.store.record(b.data.events as CaseEvent[]);   // validated above
  return { status: 204 };
}

/** Aggregates for the testing dashboard (counts only). */
export async function stats(d: Deps, ip: string): Promise<Reply> {
  if (await limited(d, 'stats', ip, 120)) return tooMany;
  const rows = await d.store.stats();
  const total = rows.reduce((a, x) => ({ plays: a.plays + x.plays, correct: a.correct + x.correct, soundsOk: a.soundsOk + x.soundsOk, soundsOff: a.soundsOff + x.soundsOff }), { plays: 0, correct: 0, soundsOk: 0, soundsOff: 0 });
  return { status: 200, json: { total, rows } };
}

/** Vatar's purchase.paid webhook: signature over the raw body, then the purchase is re-checked with the API before delivery
 *  (the webhook is a nudge, not proof). A non-2xx answer makes Vatar retry. */
export async function webhook(d: Deps, raw: Buffer, signature: string | undefined): Promise<Reply> {
  if (!webhookSignatureOk(raw, signature, d.webhookSecret)) return { status: 401 };
  let evt: { type?: string; data?: { purchaseId?: string } };
  try { evt = JSON.parse(raw.toString('utf8')); } catch { return { status: 400 }; }
  if (evt.type !== 'purchase.paid' || !evt.data?.purchaseId) return { status: 200 };
  try {
    const p = await d.vatar.getPurchase(evt.data.purchaseId);
    if (p.status === 'paid' && PRODUCTS.has(p.productId)) {
      await d.store.grant({ purchaseId: p.id, playerId: p.playerId, productId: p.productId, mode: p.mode });
      await d.vatar.deliver(p.id);
    }
    return { status: 200 };
  } catch (e) {
    if (e instanceof VatarError && e.status === 404) return { status: 200 };   // no such purchase (e.g. Vatar's test webhook): nothing to deliver, a retry cannot help
    d.log?.(`chc webhook: purchase check failed (${(e as Error).message}); Vatar will retry`);
    return { status: 503 };
  }
}
