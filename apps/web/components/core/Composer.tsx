import { useEffect, useRef, useState } from 'react';
import { Keyboard, Mic, RotateCcw, Send, Square } from 'lucide-react';
import { useT } from '@/lib/lang';
import { formatClock, MAX_SECONDS } from '@/lib/voice';
import { useVoiceRecorder, type VoiceResult } from './VoiceInput';
import { Button, Spinner, Textarea, cx } from './ui';

type Mode = 'idle' | 'typing' | 'review';

/** One-row composer (design system v1): Speak is primary, Type opens the text box on demand. Voice always goes through an editable transcript. */
export function Composer({ consultationId, disabled, notes, onNotes, onSend }: {
  consultationId: string; disabled?: boolean; notes: string; onNotes: (s: string) => void; onSend: (text: string, voice?: VoiceResult['asr']) => void;
}) {
  const t = useT(); const [mode, setMode] = useState<Mode>('idle'); const [text, setText] = useState(''); const [voice, setVoice] = useState<VoiceResult['asr'] | null>(null); const [showNotes, setShowNotes] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const v = useVoiceRecorder(consultationId, (r) => { setText((x) => (mode === 'typing' && x.trim() ? `${x.trim()} ${r.transcript}` : r.transcript)); setVoice(r.asr); setMode('review'); });
  useEffect(() => { if (mode !== 'idle') area.current?.focus(); }, [mode]);

  const send = () => { const s = text.trim(); if (!s || disabled) return; onSend(s, voice ?? undefined); setText(''); setVoice(null); setMode('idle'); setShowNotes(false); };
  const onKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } };

  if (v.phase === 'recording') return (
    <div role="group" aria-label={t('voice.recording')} className="flex items-center gap-3 p-3">
      <span aria-hidden="true" className="h-4 w-4 shrink-0 rounded-full bg-act motion-safe:animate-[acpulse_1.4s_ease-in-out_infinite]" />
      <div className="min-w-0 flex-1"><div className="text-base font-semibold text-act-fg">{t('voice.recording')}</div><div aria-hidden="true" className="font-mono text-sm text-muted">{formatClock(v.secs)} / {formatClock(MAX_SECONDS)}</div></div>
      <Button variant="ghost" onClick={v.cancel}>{t('common.cancel')}</Button>
      <Button size="cta" onClick={v.stop} autoFocus className="bg-act hover:bg-act-fg"><Square size={18} fill="currentColor" aria-hidden="true" />{t('voice.stop')}</Button>
    </div>);

  if (v.phase === 'uploading') return <div role="status" aria-busy="true" className="flex items-center gap-3 p-4 text-base font-semibold text-ink"><Spinner />{t('voice.transcribing')}</div>;

  const showError = v.err && (
    <div role="alert" className="mx-3 mt-3 rounded-md border border-act/40 bg-act-tint p-3 text-[15px] text-act-fg">
      <p className="font-semibold">{v.err}</p>
      {v.blocked && <p className="mt-1 text-sm">{t('voice.blockedHelp')}</p>}
      <div className="mt-2 flex gap-2"><Button size="sm" variant="secondary" onClick={() => { v.clearError(); setMode('typing'); }}>{t('voice.typeInstead')}</Button></div>
    </div>);

  if (mode === 'idle') return (
    <div>
      {showError}
      <div className="flex gap-2 p-3">
        <Button size="cta" className="flex-1" disabled={disabled} onClick={() => void v.start()}><Mic size={22} aria-hidden="true" />{t('consult.speak')}</Button>
        <Button size="cta" variant="secondary" disabled={disabled} onClick={() => setMode('typing')} aria-label={t('consult.type')}><Keyboard size={22} aria-hidden="true" /><span className="hidden min-[380px]:inline">{t('consult.type')}</span></Button>
      </div>
    </div>);

  return (
    <div className="flex flex-col gap-2 p-3">
      {showError}
      {mode === 'review' && <p role="status" className="text-[15px] font-semibold text-ink">{t('consult.checkText')}</p>}
      <Textarea ref={area} aria-label={t('consult.typeHere')} placeholder={t('consult.typeHere')} rows={mode === 'review' ? 4 : 3} className={cx('text-lg', mode === 'review' && 'border-brand-800')} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={onKey} />
      {mode === 'review' && voice && <p className="text-sm text-muted">{t('voice.via')} {voice.provider ?? ''}{voice.latencyMs ? ` · ${(voice.latencyMs / 1000).toFixed(1)} s` : ''}</p>}
      {showNotes && <Textarea aria-label={t('consult.notes')} placeholder={t('consult.notesHint')} rows={2} value={notes} onChange={(e) => onNotes(e.target.value)} />}
      <div className="flex items-center gap-2">
        <Button variant="secondary" onClick={() => (mode === 'review' ? void v.start() : (setMode('idle'), setText('')))} disabled={disabled}>
          {mode === 'review' ? <><RotateCcw size={18} aria-hidden="true" />{t('consult.again')}</> : t('common.cancel')}
        </Button>
        {mode === 'typing' && <Button variant="ghost" onClick={() => void v.start()} disabled={disabled} aria-label={t('consult.speak')}><Mic size={20} aria-hidden="true" /></Button>}
        <Button size="cta" className="ml-auto flex-1" onClick={send} disabled={!text.trim() || disabled}><Send size={20} aria-hidden="true" />{t('common.send')}</Button>
      </div>
      <button type="button" onClick={() => setShowNotes((s) => !s)} className="min-h-11 self-start text-sm font-semibold text-ink-2 underline">{t('consult.notes')}</button>
    </div>);
}
