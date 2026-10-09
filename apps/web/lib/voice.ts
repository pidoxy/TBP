/** Browser recording helpers (FR-VOI-01/04). Pure so they can be unit-tested without a microphone. */
export const MAX_SECONDS = 120;
export const MAX_BYTES = 10 * 1024 * 1024;

const CANDIDATES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/ogg'] as const;

/** First container the browser can record: Chrome/Android → webm/opus, Safari/iOS → mp4/AAC. */
export function pickMime(isSupported: (m: string) => boolean): string | undefined {
  return CANDIDATES.find((m) => { try { return isSupported(m); } catch { return false; } });
}

export function extFor(mime: string): string {
  if (mime.includes('webm')) return 'webm';
  if (mime.includes('mp4') || mime.includes('aac') || mime.includes('m4a')) return 'm4a';
  if (mime.includes('ogg')) return 'ogg';
  if (mime.includes('wav')) return 'wav';
  if (mime.includes('mpeg') || mime.includes('mp3')) return 'mp3';
  return 'webm';
}

export const formatClock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export type VoiceError = 'UNSUPPORTED' | 'DENIED' | 'NO_MIC' | 'TOO_LARGE' | 'EMPTY';
export function mapMediaError(e: unknown): VoiceError {
  const n = (e as { name?: string })?.name;
  if (n === 'NotAllowedError' || n === 'SecurityError') return 'DENIED';
  if (n === 'NotFoundError' || n === 'OverconstrainedError') return 'NO_MIC';
  return 'UNSUPPORTED';
}
