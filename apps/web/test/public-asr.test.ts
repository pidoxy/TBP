import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../lib/api';
import { exchangeToken, storedPass } from '../lib/humanCheck';
import { HumanCheckRequired, publicAsr, PUBLIC_AUDIO_MAX_BYTES } from '../lib/publicTriage';

/** Public voice input (FR-PUB-03), browser side: one anonymous clip → transcript, in the language the person chose. */
const mem = new Map<string, string>();
beforeEach(() => {
  mem.clear();
  vi.stubGlobal('window', {});
  vi.stubGlobal('sessionStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) });
});
afterEach(() => { vi.unstubAllGlobals(); });
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const clip = new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/webm' });
type Call = [string, RequestInit];

describe('publicAsr', () => {
  it('posts the clip anonymously with the chosen language, and returns the transcript', async () => {
    const f = vi.fn(async (..._a: Call) => json(200, { transcript: 'Yaro na da zazzabi', provider: 'fake-asr', fallbackUsed: false }));
    const r = await publicAsr(clip, 'webm', 'HA', f as never);
    expect(r.transcript).toBe('Yaro na da zazzabi');
    const [url, init] = f.mock.calls[0]!;
    expect(url).toMatch(/\/api\/v1\/public\/asr$/);
    expect(init.method).toBe('POST');
    expect(init.credentials).toBe('omit');                                  // anonymous: no cookies, no CSRF
    const fd = init.body as FormData;
    expect(fd.get('language')).toBe('HA');                                  // so Hausa is heard as Hausa
    expect((fd.get('audio') as File).name).toBe('recording.webm');
  });

  it('sends the human pass when one is held, and none when bot protection is off', async () => {
    const f = vi.fn(async (..._a: Call) => json(200, { transcript: 'x' }));
    await publicAsr(clip, 'webm', 'EN', f as never);
    expect((f.mock.calls[0]![1].headers as Record<string, string>)['x-human-pass']).toBeUndefined();
    await exchangeToken('tok', (async () => json(200, { pass: 'p9', expiresAt: new Date(Date.now() + 600_000).toISOString() })) as never);
    await publicAsr(clip, 'webm', 'EN', f as never);
    expect((f.mock.calls[1]![1].headers as Record<string, string>)['x-human-pass']).toBe('p9');
  });

  it('a 403 asking for the pass becomes HumanCheckRequired and drops the stale pass', async () => {
    mem.set('aid_pub_pass', JSON.stringify({ pass: 'old', exp: Date.now() + 600_000 }));
    const need = async () => json(403, { error: { code: 'FORBIDDEN', message: 'confirm', details: [{ path: 'x-human-pass', issue: 'required' }] } });
    await expect(publicAsr(clip, 'webm', 'EN', need as never)).rejects.toBeInstanceOf(HumanCheckRequired);
    expect(storedPass()).toBeNull();
  });

  it("other failures keep the API's own code and message so the recorder can show them (nothing heard, busy, rate limited)", async () => {
    const empty = await publicAsr(clip, 'webm', 'EN', (async () => json(422, { error: { code: 'ASR_EMPTY', message: 'We could not hear any words.' } })) as never).catch((e) => e);
    expect(empty).toBeInstanceOf(ApiError);
    expect((empty as ApiError).code).toBe('ASR_EMPTY');
    const limited = await publicAsr(clip, 'webm', 'YO', (async () => json(429, { error: { code: 'RATE_LIMITED', message: 'Too many recordings.', retryable: true } })) as never).catch((e) => e);
    expect((limited as ApiError).status).toBe(429);
    expect((limited as ApiError).message).toBe('Too many recordings.');
    const bare = await publicAsr(clip, 'webm', 'EN', (async () => new Response('bad gateway', { status: 502 })) as never).catch((e) => e);   // not JSON
    expect(bare).toBeInstanceOf(ApiError);
    expect((bare as ApiError).status).toBe(502);
  });

  it("the client's clip limit matches the API's 4 MB public limit", () => { expect(PUBLIC_AUDIO_MAX_BYTES).toBe(4 * 1024 * 1024); });
});
