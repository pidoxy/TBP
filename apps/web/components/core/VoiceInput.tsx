import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { MAX_BYTES, MAX_SECONDS, extFor, formatClock, mapMediaError, pickMime, type VoiceError } from '@/lib/voice';
import { Button, Spinner } from './ui';

export interface VoiceResult { transcript: string; asr: { provider?: string; model?: string; latencyMs?: number; fallbackUsed?: boolean } }
type Phase = 'idle' | 'recording' | 'uploading';

/** Record → stop → upload → editable transcript (parent shows it in the composer before anything is sent; FR-VOI-03). */
export function VoiceInput({ consultationId, disabled, onTranscript }: { consultationId: string; disabled?: boolean; onTranscript: (r: VoiceResult) => void }) {
  const t = useT(); const [phase, setPhase] = useState<Phase>('idle'); const [secs, setSecs] = useState(0); const [err, setErr] = useState<string | null>(null);
  const rec = useRef<MediaRecorder | null>(null); const stream = useRef<MediaStream | null>(null); const parts = useRef<Blob[]>([]); const timer = useRef<ReturnType<typeof setInterval> | null>(null); const cancelled = useRef(false);

  const cleanup = useCallback(() => {
    if (timer.current) clearInterval(timer.current); timer.current = null;
    stream.current?.getTracks().forEach((x) => x.stop()); stream.current = null;
  }, []);
  useEffect(() => cleanup, [cleanup]);

  const message = (k: VoiceError) => t(`voice.err.${k}` as never);

  async function upload(blob: Blob, mime: string) {
    setPhase('uploading');
    try {
      const form = new FormData(); form.set('audio', blob, `recording.${extFor(mime)}`);
      const r = await api.upload<{ transcript: string; asr: VoiceResult['asr'] }>(`/consultations/${consultationId}/audio`, form);
      onTranscript({ transcript: r.transcript, asr: r.asr });
    } catch (e) { setErr(e instanceof ApiError ? (e.code === 'ASR_EMPTY' ? message('EMPTY') : e.message) : t('voice.err.UNSUPPORTED')); }
    finally { setPhase('idle'); }
  }

  async function start() {
    setErr(null);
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
        if (blob.size > MAX_BYTES) { setErr(message('TOO_LARGE')); setPhase('idle'); return; }
        void upload(blob, type);
      };
      rec.current = mr; mr.start(); setSecs(0); setPhase('recording');
      timer.current = setInterval(() => setSecs((s) => { if (s + 1 >= MAX_SECONDS) stop(); return s + 1; }), 1000);
    } catch (e) { cleanup(); setErr(message(mapMediaError(e))); setPhase('idle'); }
  }
  function stop() { if (rec.current && rec.current.state !== 'inactive') rec.current.stop(); }
  function cancel() { cancelled.current = true; stop(); }

  return (
    <div className="flex flex-col gap-1">
      {phase === 'idle' && <Button variant="secondary" type="button" onClick={() => void start()} disabled={disabled} aria-label={t('voice.start')}>🎤 {t('voice.start')}</Button>}
      {phase === 'recording' && (
        <div className="flex items-center gap-2" role="status">
          <span className="inline-flex items-center gap-1 font-semibold text-red-700"><span aria-hidden="true" className="h-2.5 w-2.5 animate-pulse rounded-full bg-red-600" /> {t('voice.recording')} {formatClock(secs)} / {formatClock(MAX_SECONDS)}</span>
          <Button type="button" onClick={stop}>{t('voice.stop')}</Button><Button variant="ghost" type="button" onClick={cancel}>{t('common.cancel')}</Button>
        </div>)}
      {phase === 'uploading' && <div className="flex items-center gap-2 text-slate-700" role="status"><Spinner small /> {t('voice.transcribing')}</div>}
      {err && <p className="text-sm text-red-800" role="alert">{err}</p>}
    </div>
  );
}
