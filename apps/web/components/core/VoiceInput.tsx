import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { useT } from '@/lib/lang';
import { MAX_BYTES, MAX_SECONDS, extFor, mapMediaError, pickMime, type VoiceError } from '@/lib/voice';

export interface VoiceResult { transcript: string; asr: { provider?: string; model?: string; latencyMs?: number; fallbackUsed?: boolean } }
export type VoicePhase = 'idle' | 'recording' | 'uploading';

/** Sends one recorded clip somewhere and returns its transcript. Throw an ApiError (or anything) to show an error; `code` 'ASR_EMPTY' = nothing heard. */
export type UploadClip = (blob: Blob, mime: string) => Promise<VoiceResult>;

/** Record → stop → upload → transcript (FR-VOI-01/03/04). The composer shows the transcript for editing before anything is sent. */
export function useVoiceRecorder(consultationId: string, onTranscript: (r: VoiceResult) => void) {
  const uploadClip: UploadClip = async (blob, mime) => {
    const form = new FormData(); form.set('audio', blob, `recording.${extFor(mime)}`);
    const r = await api.upload<{ transcript: string; asr: VoiceResult['asr'] }>(`/consultations/${consultationId}/audio`, form);
    return { transcript: r.transcript, asr: r.asr };
  };
  return useAudioRecorder(uploadClip, onTranscript);
}

/** The recorder itself, independent of where the clip goes: the signed-in consultation and the anonymous public triage both use it.
 *  `maxBytes` lets a caller with a smaller server limit (public voice: 4 MB) refuse early with the same "too long" message. */
export function useAudioRecorder(uploadClip: UploadClip, onTranscript: (r: VoiceResult) => void, maxBytes: number = MAX_BYTES) {
  const t = useT(); const [phase, setPhase] = useState<VoicePhase>('idle'); const [secs, setSecs] = useState(0);
  const [err, setErr] = useState<string | null>(null); const [blocked, setBlocked] = useState(false);
  const rec = useRef<MediaRecorder | null>(null); const stream = useRef<MediaStream | null>(null); const parts = useRef<Blob[]>([]);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null); const cancelled = useRef(false);

  const cleanup = useCallback(() => {
    if (timer.current) clearInterval(timer.current); timer.current = null;
    stream.current?.getTracks().forEach((x) => x.stop()); stream.current = null;
  }, []);
  useEffect(() => cleanup, [cleanup]);
  const message = (k: VoiceError) => t(`voice.err.${k}` as never);

  async function upload(blob: Blob, mime: string) {
    setPhase('uploading');
    try {
      onTranscript(await uploadClip(blob, mime));
    } catch (e) { setErr(e instanceof ApiError ? (e.code === 'ASR_EMPTY' ? message('EMPTY') : e.message) : t('voice.err.UNSUPPORTED')); }
    finally { setPhase('idle'); }
  }

  function stop() { if (rec.current && rec.current.state !== 'inactive') rec.current.stop(); }
  function cancel() { cancelled.current = true; stop(); }

  async function start() {
    setErr(null); setBlocked(false);
    if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) { setErr(message('UNSUPPORTED')); return; }
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = pickMime((m) => MediaRecorder.isTypeSupported(m));
      const mr = new MediaRecorder(stream.current, mime ? { mimeType: mime } : undefined);
      parts.current = []; cancelled.current = false;
      mr.ondataavailable = (e) => { if (e.data.size) parts.current.push(e.data); };
      mr.onstop = () => {
        cleanup();
        if (cancelled.current) { setPhase('idle'); return; }
        const type = mr.mimeType || mime || 'audio/webm'; const blob = new Blob(parts.current, { type });
        if (blob.size === 0) { setErr(message('EMPTY')); setPhase('idle'); return; }
        if (blob.size > maxBytes) { setErr(message('TOO_LARGE')); setPhase('idle'); return; }
        void upload(blob, type);
      };
      rec.current = mr; mr.start(); setSecs(0); setPhase('recording');
      timer.current = setInterval(() => setSecs((s) => { if (s + 1 >= MAX_SECONDS) stop(); return s + 1; }), 1000);
    } catch (e) { cleanup(); const k = mapMediaError(e); setBlocked(k === 'DENIED'); setErr(message(k)); setPhase('idle'); }
  }
  return { phase, secs, err, blocked, start, stop, cancel, clearError: () => { setErr(null); setBlocked(false); } };
}
