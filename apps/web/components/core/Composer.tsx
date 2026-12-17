import { useEffect, useRef } from 'react';
import { RotateCcw, Square } from 'lucide-react';
import { useT } from '@/lib/lang';
import { formatClock, MAX_SECONDS } from '@/lib/voice';
import { FileIcon, MicIcon, Orb, SendIcon } from './icons';
import type { useVoiceRecorder, VoiceResult } from './VoiceInput';
import { Button, Spinner, cx } from './ui';

export type Recorder = ReturnType<typeof useVoiceRecorder>;

/** The Figma chat bar: speak, add a file, type, send, in one grey row. The page owns the recorder so it can show the listening screen.
 *  Voice always comes back as an editable transcript; nothing is sent until the health worker presses Send. */
export function Composer({ v, text, setText, voice, clearVoice, disabled, onSend, onFile, uploading, float }: {
  v: Recorder; text: string; setText(s: string): void; voice: VoiceResult['asr'] | null; clearVoice(): void; disabled?: boolean;
  float?: boolean; onSend(text: string, voice?: VoiceResult['asr']): void; onFile?(f: File): void; uploading?: boolean;
}) {
  const t = useT();
  const area = useRef<HTMLTextAreaElement>(null); const file = useRef<HTMLInputElement>(null);
  useEffect(() => { if (voice) area.current?.focus(); }, [voice]);
  useEffect(() => { const el = area.current; if (!el) return; el.style.height = 'auto'; if (text) el.style.height = `${Math.min(el.scrollHeight, 168)}px`; }, [text, v.phase]);

  const send = () => { const s = text.trim(); if (!s || disabled) return; onSend(s, voice ?? undefined); };
  const onKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } };

  if (v.phase === 'recording') return (
    <div role="group" aria-label={t('voice.recording')} className="flex items-center justify-center gap-3 py-3">
      <Button size="sm" onClick={v.stop} autoFocus><Square size={12} fill="currentColor" aria-hidden="true" />{t('voice.stop')}</Button>
      <Button size="sm" variant="secondary" onClick={v.cancel}>{t('common.cancel')}</Button>
    </div>);

  if (v.phase === 'uploading') return <div role="status" aria-busy="true" className="flex items-center justify-center gap-3 py-5 text-base text-ink"><Spinner />{t('voice.transcribing')}</div>;

  const icon = 'inline-flex h-11 shrink-0 items-center justify-center rounded-md text-ink hover:bg-brand-50 disabled:opacity-50';
  return (
    <div className="flex w-full flex-col gap-2">
      {v.err && (
        <div role="alert" className="text-base leading-6 text-ink">
          <p className="text-error">{v.err}</p>
          {v.blocked && <p className="mt-1 text-sm">{t('voice.blockedHelp')}</p>}
          <Button size="sm" variant="secondary" className="mt-1" onClick={() => { v.clearError(); area.current?.focus(); }}>{t('voice.typeInstead')}</Button>
        </div>)}
      {voice && (
        <div className="flex flex-wrap items-center justify-between gap-x-3">
          <p role="status" className="text-base text-ink">{t('consult.checkText')}</p>
          <Button size="sm" variant="ghost" onClick={() => { clearVoice(); void v.start(); }} disabled={disabled}><RotateCcw size={16} aria-hidden="true" />{t('consult.again')}</Button>
        </div>)}
      <div className={cx('flex items-end gap-1 px-2 focus-within:outline-2 focus-within:outline-brand-800', float ? 'rounded-lg border border-line-strong bg-surface py-0.5 shadow-float' : 'rounded-2xl bg-subtle py-1.5', voice && 'outline-2 outline-brand-800')}>
        {!float && <button type="button" disabled={disabled} aria-label={t('consult.speak')} title={t('consult.speak')} onClick={() => void v.start()} className={cx(icon, 'w-11')}><MicIcon /></button>}
        {onFile && !float && (
          <>
            <input ref={file} type="file" accept="application/pdf,image/jpeg,image/png" className="hidden" tabIndex={-1} aria-hidden="true" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f); }} />
            <button type="button" disabled={disabled || uploading} aria-label={t('start.upload')} title={t('start.upload')} onClick={() => file.current?.click()} className={cx(icon, 'w-10')}>{uploading ? <Spinner small /> : <FileIcon />}</button>
          </>)}
        <textarea ref={area} rows={1} aria-label={t('consult.placeholder')} placeholder={t(float ? 'consult.typeStart' : 'consult.typeHere')} value={text} onChange={(e) => { setText(e.target.value); }} onKeyDown={onKey}
          className="max-h-[168px] min-h-11 min-w-0 flex-1 resize-none bg-transparent px-2 py-2.5 text-base leading-6 text-ink placeholder:text-hint focus:outline-none" />
        <button type="button" aria-label={t('common.send')} title={t('common.send')} onClick={send} disabled={!text.trim() || disabled} className={cx(icon, 'w-11', !text.trim() && 'max-sm:hidden')}><SendIcon size={22} /></button>
      </div>
      {voice && <p className="text-sm text-muted">{t('voice.via')} {voice.provider ?? ''}{voice.latencyMs ? ` · ${(voice.latencyMs / 1000).toFixed(1)} s` : ''}</p>}
    </div>);
}

/** Full-height listening screen: the orb, one sentence and the clock. */
export function Listening({ secs }: { secs: number }) {
  const t = useT();
  return (
    <div className="flex h-full flex-col items-center justify-center gap-6 px-6 text-center">
      <Orb size={200} className="motion-safe:animate-[acorb_2.4s_ease-in-out_infinite]" />
      <p role="status" className="text-2xl font-medium text-black sm:text-[32px] sm:leading-10">{t('start.listening')}</p>
      <p aria-hidden="true" className="font-ui text-base tabular-nums text-muted">{formatClock(secs)} / {formatClock(MAX_SECONDS)}</p>
    </div>
  );
}

const CardText = ({ a, b }: { a: string; b: string }) => <span className="min-w-0 font-card text-sm leading-5 text-ink"><span className="block font-semibold">{a}</span><span className="block">{b}</span></span>;
const card = 'flex min-h-[70px] w-full items-center gap-5 rounded-lg border border-line-strong bg-surface px-6 py-3 text-left shadow-float hover:border-brand-800 sm:w-[286px]';

/** The two start cards from the empty chat. */
export function StartCards({ onSpeak, onFile, disabled }: { onSpeak(): void; onFile?(f: File): void; disabled?: boolean }) {
  const t = useT(); const file = useRef<HTMLInputElement>(null);
  return (
    <div className="flex w-full flex-col items-center justify-center gap-4 sm:flex-row sm:gap-12">
      <button type="button" disabled={disabled} onClick={onSpeak} className={card}><MicIcon size={34} className="shrink-0" /><CardText a={t('start.audio')} b={t('start.audioSub')} /></button>
      {onFile && (
        <>
          <input ref={file} type="file" accept="application/pdf,image/jpeg,image/png" className="hidden" tabIndex={-1} aria-hidden="true" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f); }} />
          <button type="button" disabled={disabled} onClick={() => file.current?.click()} className={card}><CardText a={t('start.upload')} b={t('start.uploadSub')} /></button>
        </>)}
    </div>
  );
}
