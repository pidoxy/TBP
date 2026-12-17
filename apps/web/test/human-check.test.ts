import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { exchangeToken, storedPass } from '../lib/humanCheck';
import { HumanCheckRequired, publicTriage } from '../lib/publicTriage';

/** Bot protection on public triage (FR-PUB-04), browser side. */
const mem = new Map<string, string>();
beforeEach(() => {
  mem.clear();
  vi.stubGlobal('window', {});
  vi.stubGlobal('sessionStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) });
});
afterEach(() => { vi.unstubAllGlobals(); });
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const body = { text: 'mild headache', language: 'EN' as const, history: [] };

describe('human pass', () => {
  it('keeps the pass until a minute before it expires', async () => {
    const exp = Date.now() + 30 * 60_000;
    const pass = await exchangeToken('tok', vi.fn(async () => json(200, { pass: 'p1', expiresAt: new Date(exp).toISOString() })) as never);
    expect(pass).toBe('p1');
    expect(storedPass()).toBe('p1');
    expect(storedPass(exp - 30_000)).toBeNull();
  });

  it('sends the pass with each triage turn', async () => {
    await exchangeToken('tok', (async () => json(200, { pass: 'p2', expiresAt: new Date(Date.now() + 600_000).toISOString() })) as never);
    const f = vi.fn(async (_u: string, _i: RequestInit) => json(200, { status: 'ASKING', nextQuestion: 'How long?', language: 'en' }));
    await publicTriage(body, f as never);
    expect((f.mock.calls[0]![1].headers as Record<string, string>)['x-human-pass']).toBe('p2');
  });

  it('a 403 asking for the pass becomes HumanCheckRequired and drops the old pass; other errors stay plain', async () => {
    mem.set('aid_pub_pass', JSON.stringify({ pass: 'old', exp: Date.now() + 600_000 }));
    const need = async () => json(403, { error: { code: 'FORBIDDEN', details: [{ path: 'x-human-pass', issue: 'required' }] } });
    await expect(publicTriage(body, need as never)).rejects.toBeInstanceOf(HumanCheckRequired);
    expect(storedPass()).toBeNull();
    await expect(publicTriage(body, (async () => json(503, {})) as never)).rejects.not.toBeInstanceOf(HumanCheckRequired);
  });
});
