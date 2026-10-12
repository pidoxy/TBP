import { createHmac } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { VatarError, claim, events, memoryStore, session, stats, webhook, type Deps, type Vatar, type VatarPurchase } from '../lib/chc/server';

// A fake Vatar Games API: sessions "s-<playerId>", purchases set per test.
const purchases = new Map<string, VatarPurchase>();
const delivered: string[] = [];
const vatar: Vatar = {
  async verifySession(s) { if (!s.startsWith('s-')) throw new VatarError(401, 'invalid_token'); return { playerId: s.slice(2), name: 'Tolu', gameId: 'g', exp: Date.now() + 60_000, mode: 'test' }; },
  async getPurchase(id) { const p = purchases.get(id); if (!p) throw new VatarError(404, 'not_found'); return p; },
  async deliver(id) { delivered.push(id); const p = purchases.get(id); if (p) p.status = 'delivered'; },
};
const buy = (id: string, playerId: string, extra: Partial<VatarPurchase> = {}) =>
  purchases.set(id, { id, productId: 'health_officer_course', playerId, amount: 200, currency: 'NGN', status: 'paid', mode: 'test', ...extra });
const WHSEC = 'vtr_whsec_test_unit'; // gitleaks:allow — test-only signing secret
let d: Deps;
beforeEach(() => { purchases.clear(); delivered.length = 0; d = { store: memoryStore(), vatar, webhookSecret: WHSEC }; });
const ip = '203.0.113.7';

describe('community health centre server (Vercel functions)', () => {
  it('knows the player only by Vatar\'s pseudonym; a bad session is refused', async () => {
    expect(await session(d, { session: 's-t_abc123' }, ip)).toEqual({ status: 200, json: { player: { name: 'Tolu' }, mode: 'test', owned: [] } });
    expect((await session(d, { session: 'forged-token' }, ip)).status).toBe(401);
    expect((await session(d, { session: 's-t_abc123', playerId: 'x' }, ip)).status).toBe(422);
  });

  it('unlocks a purchase only after Vatar confirms it, once, for the right player, then marks it delivered', async () => {
    buy('pur_1', 't_abc123');
    const r = await claim(d, { session: 's-t_abc123', purchaseId: 'pur_1' }, ip);
    expect(r).toEqual({ status: 200, json: { owned: ['health_officer_course'] } }); expect(delivered).toEqual(['pur_1']);
    expect((await claim(d, { session: 's-t_abc123', purchaseId: 'pur_1' }, ip)).status).toBe(200);                 // safe to repeat
    expect(delivered).toEqual(['pur_1']);                                                                            // delivered once
    expect((await session(d, { session: 's-t_abc123' }, ip)).json).toMatchObject({ owned: ['health_officer_course'] });
    expect((await claim(d, { session: 's-t_someoneelse', purchaseId: 'pur_1' }, ip)).status).toBe(403);           // not yours
    expect((await claim(d, { session: 's-t_abc123', purchaseId: 'pur_unknown' }, ip)).status).toBe(404);         // the game's "paid" is not proof
    buy('pur_2', 't_abc123', { status: 'refunded' });
    expect((await claim(d, { session: 's-t_abc123', purchaseId: 'pur_2' }, ip)).status).toBe(409);
    buy('pur_3', 't_abc123', { productId: 'something_else' });
    expect((await claim(d, { session: 's-t_abc123', purchaseId: 'pur_3' }, ip)).status).toBe(404);
  });

  it('the purchase.paid webhook is checked by signature and re-checked with the API before delivery', async () => {
    buy('pur_9', 't_xyz789');
    const body = Buffer.from(JSON.stringify({ id: 'evt_1', type: 'purchase.paid', mode: 'test', data: { purchaseId: 'pur_9' } }));
    expect((await webhook(d, body, 'sha256=' + '0'.repeat(64))).status).toBe(401);
    expect((await webhook(d, body, 'sha256=' + createHmac('sha256', WHSEC).update(body).digest('hex'))).status).toBe(200);
    expect(delivered).toEqual(['pur_9']);
    expect((await session(d, { session: 's-t_xyz789' }, ip)).json).toMatchObject({ owned: ['health_officer_course'] });
  });

  it('answers 200 to a signed webhook for a purchase Vatar does not know (its test webhook), and 503 for other failures', async () => {
    const sign = (b: Buffer) => 'sha256=' + createHmac('sha256', WHSEC).update(b).digest('hex');
    const body = Buffer.from(JSON.stringify({ type: 'purchase.paid', data: { purchaseId: 'pur_nope' } }));
    expect((await webhook(d, body, sign(body))).status).toBe(200);
    const broken = { ...vatar, getPurchase: async () => { throw new VatarError(500, 'boom'); } };
    expect((await webhook({ ...d, vatar: broken }, body, sign(body))).status).toBe(503);
  });

  it('keeps anonymous counts per case and language, and accepts nothing that identifies a player', async () => {
    expect((await events(d, { events: [
      { caseId: 'chest-pain-arm', lang: 'ha', desk: 'shift', correct: true },
      { caseId: 'chest-pain-arm', lang: 'ha', desk: 'shift', correct: false, sounds: 'off' },
      { caseId: 'chest-pain-arm', lang: 'ha', desk: 'shift', sounds: 'ok' },
    ] }, ip)).status).toBe(204);
    expect((await events(d, { events: [{ caseId: 'x', lang: 'fr', desk: 'shift' }] }, ip)).status).toBe(422);
    expect((await events(d, { events: [{ caseId: 'chest-pain-arm', lang: 'ha', desk: 'shift', playerId: 't_abc' }] }, ip)).status).toBe(422);
    const s = (await stats(d, ip)).json as { total: unknown; rows: Record<string, unknown>[] };
    expect(s.total).toEqual({ plays: 2, correct: 1, soundsOk: 1, soundsOff: 1 });
    expect(Object.keys(s.rows[0]).sort()).toEqual(['caseId', 'correct', 'desk', 'lang', 'plays', 'soundsOff', 'soundsOk']);
  });

  it('rate-limits per address; Lagos Life not connected yet is a clear 503', async () => {
    for (let i = 0; i < 60; i++) await claim(d, { session: 'bad' }, ip);
    expect((await claim(d, { session: 's-t_abc123', purchaseId: 'pur_x' }, ip)).status).toBe(429);
    const off: Deps = { store: memoryStore(), vatar: { ...vatar, verifySession: async () => { throw new VatarError(503, 'not_configured'); } } };
    expect((await session(off, { session: 's-t_abc123' }, ip)).status).toBe(503);
  });
});
