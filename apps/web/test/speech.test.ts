import { describe, expect, it } from 'vitest';
import { SpeechController, type AudioLike } from '../lib/speech';

function harness(fetchImpl?: (id: string) => Promise<Blob>) {
  const audios: (AudioLike & { paused: boolean; plays: number })[] = []; const revoked: string[] = []; let n = 0;
  const c = new SpeechController(
    fetchImpl ?? (async () => new Blob(['x'])),
    (url) => { const a = { src: url, paused: false, plays: 0, onended: null, onerror: null, async play() { a.plays++; }, pause() { a.paused = true; } } as AudioLike & { paused: boolean; plays: number }; audios.push(a); return a; },
    { create: () => `blob:${++n}`, revoke: (u) => { revoked.push(u); } },
  );
  return { c, audios, revoked };
}

describe('SpeechController', () => {
  it('plays once, never autoplays or loops, and revokes the URL when it ends', async () => {
    const { c, audios, revoked } = harness();
    expect(c.state.status).toBe('idle');
    await c.play('a');
    expect(c.state).toEqual({ id: 'a', status: 'playing' }); expect(audios).toHaveLength(1); expect(audios[0]!.plays).toBe(1);
    audios[0]!.onended!();
    expect(c.state.status).toBe('idle'); expect(revoked).toEqual(['blob:1']);
  });
  it('starting another reply stops the previous one first (no overlap)', async () => {
    const { c, audios } = harness();
    await c.play('a'); await c.play('b');
    expect(audios[0]!.paused).toBe(true); expect(audios[1]!.paused).toBe(false); expect(c.state.id).toBe('b');
  });
  it('stop() halts playback and releases resources', async () => {
    const { c, audios, revoked } = harness();
    await c.play('a'); c.stop();
    expect(audios[0]!.paused).toBe(true); expect(revoked).toHaveLength(1); expect(c.state).toEqual({ id: null, status: 'idle' });
  });
  it('a reply that finishes loading after stop() or a newer play() never plays', async () => {
    let release!: (b: Blob) => void;
    const { c, audios } = harness((id) => (id === 'slow' ? new Promise<Blob>((r) => { release = r; }) : Promise.resolve(new Blob(['x']))));
    const p = c.play('slow'); c.stop(); release(new Blob(['late'])); await p;
    expect(audios).toHaveLength(0);
    const p2 = c.play('slow'); await c.play('fast'); release(new Blob(['late'])); await p2;
    expect(audios).toHaveLength(1); expect(c.state.id).toBe('fast');
  });
  it('fetch failure and playback failure surface an error and release', async () => {
    const bad = harness(async () => { throw new Error('boom'); });
    await bad.c.play('a'); expect(bad.c.state).toMatchObject({ id: 'a', status: 'error', error: 'boom' });
    const ok = harness(); await ok.c.play('a'); ok.audios[0]!.onerror!();
    expect(ok.c.state.status).toBe('error'); expect(ok.revoked).toHaveLength(1);
  });
  it('notifies subscribers and supports unsubscribe', async () => {
    const { c } = harness(); const seen: string[] = []; const off = c.subscribe((s) => seen.push(s.status));
    await c.play('a'); off(); c.stop();
    expect(seen).toEqual(['loading', 'playing']);
  });
});
