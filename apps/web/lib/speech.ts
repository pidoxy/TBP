/** Play-once speech (WP-37). One controller for the whole page: starting a new reply stops the previous one, nothing autoplays,
 *  nothing loops, and every object URL is revoked — the failure class behind the Feb 2026 overlapping-audio bug. */
export interface AudioLike { play(): Promise<void>; pause(): void; onended: (() => void) | null; onerror: (() => void) | null; src: string }
export type SpeechState = { id: string | null; status: 'idle' | 'loading' | 'playing' | 'error'; error?: string };

export class SpeechController {
  private audio: AudioLike | null = null; private url: string | null = null; private token = 0;
  state: SpeechState = { id: null, status: 'idle' };
  private listeners = new Set<(s: SpeechState) => void>();
  constructor(private fetchAudio: (id: string) => Promise<Blob>, private makeAudio: (url: string) => AudioLike, private objectUrl = { create: (b: Blob) => URL.createObjectURL(b), revoke: (u: string) => URL.revokeObjectURL(u) }) {}

  subscribe(fn: (s: SpeechState) => void): () => void { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; }
  private set(s: SpeechState) { this.state = s; this.listeners.forEach((l) => l(s)); }
  private release() { if (this.audio) { this.audio.onended = null; this.audio.onerror = null; try { this.audio.pause(); } catch { /* already stopped */ } this.audio = null; } if (this.url) { this.objectUrl.revoke(this.url); this.url = null; } }

  stop() { this.token++; this.release(); this.set({ id: null, status: 'idle' }); }

  async play(id: string, errorText = 'Could not play the audio.') {
    const my = ++this.token; this.release(); this.set({ id, status: 'loading' });
    try {
      const blob = await this.fetchAudio(id);
      if (my !== this.token) return;                     // superseded or stopped while loading
      this.url = this.objectUrl.create(blob); const a = this.makeAudio(this.url); this.audio = a;
      a.onended = () => { if (my === this.token) this.stop(); };
      a.onerror = () => { if (my === this.token) { this.release(); this.set({ id, status: 'error', error: errorText }); } };
      this.set({ id, status: 'playing' });
      await a.play();
    } catch (e) {
      if (my !== this.token) return;
      this.release(); this.set({ id, status: 'error', error: (e as { message?: string })?.message || errorText });
    }
  }
}
