import { describe, expect, it } from 'vitest';
import { extFor, formatClock, mapMediaError, pickMime } from '../lib/voice';

describe('voice helpers', () => {
  it('prefers webm/opus (Chrome/Android) and falls back to mp4/AAC (Safari/iOS)', () => {
    expect(pickMime(() => true)).toBe('audio/webm;codecs=opus');
    expect(pickMime((m) => m.startsWith('audio/mp4'))).toBe('audio/mp4;codecs=mp4a.40.2');
    expect(pickMime((m) => m === 'audio/mp4')).toBe('audio/mp4');
    expect(pickMime(() => false)).toBeUndefined();
    expect(pickMime(() => { throw new Error('x'); })).toBeUndefined();
  });
  it('maps containers to extensions the API accepts', () => {
    expect(extFor('audio/webm;codecs=opus')).toBe('webm'); expect(extFor('audio/mp4')).toBe('m4a'); expect(extFor('audio/ogg')).toBe('ogg'); expect(extFor('audio/wav')).toBe('wav'); expect(extFor('audio/mpeg')).toBe('mp3');
  });
  it('formats the clock', () => { expect(formatClock(0)).toBe('0:00'); expect(formatClock(75)).toBe('1:15'); expect(formatClock(120)).toBe('2:00'); });
  it('maps browser media errors to friendly codes', () => {
    expect(mapMediaError({ name: 'NotAllowedError' })).toBe('DENIED'); expect(mapMediaError({ name: 'NotFoundError' })).toBe('NO_MIC'); expect(mapMediaError(new Error('x'))).toBe('UNSUPPORTED');
  });
});
