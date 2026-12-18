import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Mic, Square } from 'lucide-react';
import { Section } from '@/components/core/chat';
import { capsCls, choiceCls, FocusPage } from '@/components/core/FocusPage';
import { Alert, Spinner, Textarea } from '@/components/core/ui';
import { useAudioRecorder } from '@/components/core/VoiceInput';
import { ApiError } from '@/lib/api';
import { useLang } from '@/lib/lang';
import { MIXED_ENABLED } from '@/lib/languages';
import { UI_LANGS, type UiLang } from '@/lib/i18n';
import { HumanCheckRequired, publicAsr, publicTriage, PUBLIC_AUDIO_MAX_BYTES, readAck, shareText, writeAck, type PubLang, type PubReply, type PubTurn } from '@/lib/publicTriage';
import { extFor, formatClock, MAX_SECONDS } from '@/lib/voice';
import { HumanGate } from '@/components/public/HumanGate';

type Step = 'disclaimer' | 'language' | 'ask' | 'answer' | 'result';
const toPub = (l: UiLang): PubLang => l.toUpperCase() as PubLang;
const MAX = 1000;

/** Public, no-account triage (FR-PUB-01/02/04/06): one decision per screen, three levels, a call button, steps from static reviewed text. */
export default function PublicTriage() {
  const { lang, setLang, t } = useLang();
  const [step, setStep] = useState<Step>('disclaimer'); const [mixed, setMixed] = useState(false);
  const [text, setText] = useState(''); const [history, setHistory] = useState<PubTurn[]>([]); const [question, setQuestion] = useState('');
  const [reply, setReply] = useState<Extract<PubReply, { status: 'COMPLETE' }> | null>(null);
  const [busy, setBusy] = useState(false); const [failed, setFailed] = useState(false); const [shared, setShared] = useState(false);
  const [pending, setPending] = useState<{ msg: string; past: PubTurn[] } | null>(null);   // a turn waiting for the bot check
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (readAck()) setStep('language'); }, []);
  useEffect(() => { head.current?.focus(); }, [step]);

  // Voice (FR-PUB-03): speak in the chosen language → editable transcript in the box below. Nothing is sent until "Continue", and the clip is
  // never stored. The mic only shows where the browser can record (decided after mount so the server and client render the same page).
  const [canRecord, setCanRecord] = useState(false); const [heard, setHeard] = useState(false); const [needGate, setNeedGate] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { setCanRecord(typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia); }, []);
  const v = useAudioRecorder(async (blob, mime) => {
    try {
      const r = await publicAsr(blob, extFor(mime), mixed ? 'MIXED' : toPub(lang));
      return { transcript: r.transcript, asr: { provider: r.provider, fallbackUsed: r.fallbackUsed } };
    } catch (e) {
      if (e instanceof HumanCheckRequired) { setNeedGate(true); throw new ApiError(403, { code: 'FORBIDDEN', message: t('pub.voice.human') }); }
      throw e;
    }
  }, (r) => { setText((x) => (x.trim() ? `${x.trim()} ${r.transcript}` : r.transcript).slice(0, MAX)); setHeard(true); setTimeout(() => area.current?.focus(), 0); }, PUBLIC_AUDIO_MAX_BYTES);

  async function send(msg: string, past: PubTurn[]) {
    setBusy(true); setFailed(false);
    try {
      const r = await publicTriage({ text: msg.slice(0, MAX), language: mixed ? 'MIXED' : toPub(lang), history: past });
      const h: PubTurn[] = [...past, { role: 'user', text: msg }];
      if (r.status === 'ASKING') { setHistory([...h, { role: 'assistant', text: r.nextQuestion }]); setQuestion(r.nextQuestion); setText(''); setStep('answer'); }
      else { setReply(r); setHistory(h); setStep('result'); }
      setHeard(false);
    } catch (e) { if (e instanceof HumanCheckRequired) setPending({ msg, past }); else setFailed(true); } finally { setBusy(false); }
  }
  function restart() { v.cancel(); setText(''); setHistory([]); setQuestion(''); setReply(null); setFailed(false); setHeard(false); setNeedGate(false); setStep('language'); }
  async function share() {
    if (!reply) return; const body = shareText(t(`pub.level.${reply.level}` as never), reply.instruction, reply.steps);
    try { if (navigator.share) await navigator.share({ text: body }); else { await navigator.clipboard.writeText(body); setShared(true); } } catch { /* cancelled */ }
  }

  const level = reply?.level; const urgent = level === 'EMERGENCY' || level === 'URGENT';
  const call = <>{t('pub.isEmergency')} <a href="tel:112">{t('pub.call')}</a></>;
  const page = { head: t('pub.title'), noindex: true, titleRef: head, footer: <>{t('pub.footer')} · <Link href="/emergency" className="text-ink underline">{lang === 'en' ? t('pub.guidance') : 'Emergency · Gaggawa · Pàjáwìrì'}</Link></> } as const;

  if (step === 'disclaimer') return (
    <FocusPage {...page} mark="orb" title={t('pub.disclaimer.title')} text={t('pub.disclaimer.body')} small={call}>
      <button type="button" className={capsCls} onClick={() => { writeAck(); setStep('language'); }}>{t('pub.disclaimer.ok')}</button>
    </FocusPage>);
  if (step === 'language') return (
    <FocusPage {...page} title={t('pub.lang.title')} text={t('pub.ask.hint')} small={call}>
      <div className="flex flex-col gap-3" role="group" aria-label={t('pub.lang.title')}>
        {UI_LANGS.map((l) => <button key={l.code} type="button" className={choiceCls} onClick={() => { setLang(l.code); setMixed(false); setStep('ask'); }}>{l.label}</button>)}
        {MIXED_ENABLED && <button type="button" className={choiceCls} onClick={() => { setMixed(true); setStep('ask'); }}>{t('pub.lang.mixed')}</button>}
      </div>
    </FocusPage>);
  if (step === 'result' && reply && level) return (
    <FocusPage {...page} testId="pub-result" mark="orb" onBack={restart} title={t(`pub.level.${level}` as never)} text={<p className="whitespace-pre-line">{reply.instruction}</p>}
      small={<div className="flex flex-col gap-3"><p>{t('pub.somethingElse')} <button type="button" onClick={restart}>{t('pub.again')}</button></p><p><button type="button" onClick={() => void share()}>{shared ? '✓' : t('pub.share')}</button></p>{!urgent && <p>{call}</p>}</div>}>
      <Section title={t('pub.steps')}><ol className="list-decimal space-y-3 pl-[26px] text-base leading-5">{reply.steps.slice(0, 3).map((s, i) => <li key={i}>{s}</li>)}</ol></Section>
      {urgent && <a href="tel:112" className={capsCls}>{t('pub.call')}</a>}
    </FocusPage>);
  const label = step === 'ask' ? t('pub.ask.title') : question;
  return (
    <FocusPage {...page} busy={busy} onBack={restart} title={step === 'ask' ? t('pub.ask.title') : t('pub.answer.title')} text={step === 'answer' ? <p className="text-ink">{question}</p> : <>{t('pub.ask.hint')} {t('pub.privacy')}</>} small={call}>
      {canRecord && (
        v.phase === 'recording' ? (
          <div role="group" aria-label={t('voice.recording')} data-testid="pub-recording" className="flex flex-col items-center gap-3 rounded-[12px] border border-line bg-surface p-5">
            <p role="status" className="flex items-center gap-2 text-base text-ink"><span className="size-2.5 rounded-full bg-emergency motion-safe:animate-pulse" aria-hidden="true" />{t('voice.recording')} <span className="tabular-nums text-muted">{formatClock(v.secs)} / {formatClock(MAX_SECONDS)}</span></p>
            <div className="flex gap-3">
              <button type="button" onClick={v.stop} autoFocus className="inline-flex min-h-11 items-center gap-2 rounded-full bg-brand-800 px-5 text-base font-medium text-white hover:opacity-90"><Square size={12} fill="currentColor" aria-hidden="true" />{t('voice.stop')}</button>
              <button type="button" onClick={v.cancel} className="inline-flex min-h-11 items-center rounded-full border border-line px-5 text-base text-ink hover:bg-surface">{t('common.cancel')}</button>
            </div>
          </div>
        ) : v.phase === 'uploading' ? (
          <div role="status" aria-busy="true" className="flex items-center justify-center gap-3 py-3 text-base text-ink"><Spinner />{t('voice.transcribing')}</div>
        ) : (
          <div className="flex flex-col items-center gap-2">
            <button type="button" data-testid="pub-speak" disabled={busy} onClick={() => void v.start()} className="inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-[32px] border border-brand-800 px-6 text-base font-medium text-brand-800 hover:bg-brand-50 disabled:opacity-50"><Mic size={20} aria-hidden="true" />{t('voice.start')}</button>
            <p className="text-center text-sm text-muted">{t('pub.voice.privacy')}</p>
          </div>)
      )}
      {v.err && (
        <div role="alert" data-testid="pub-voice-error" className="flex flex-col items-center gap-2 text-center text-base text-ink">
          <p className="text-error">{v.err}</p>
          {v.blocked && <p className="text-sm">{t('voice.blockedHelp')}</p>}
          <button type="button" onClick={() => { v.clearError(); area.current?.focus(); }} className="min-h-11 text-ink underline">{t('voice.typeInstead')}</button>
        </div>)}
      {needGate && step === 'answer' && <HumanGate onPass={() => { setNeedGate(false); v.clearError(); }} onError={() => setNeedGate(false)} />}
      {heard && !v.err && <p role="status" className="text-center text-base text-ink">{t('voice.review')}</p>}
      <Textarea ref={area} code aria-label={label} value={text} maxLength={MAX} onChange={(e) => setText(e.target.value)} autoFocus />
      {failed && <div data-testid="pub-error"><Alert>{t('pub.error')}</Alert></div>}
      {step === 'ask' && !pending && <HumanGate onPass={() => undefined} />}
      {pending && <HumanGate onPass={() => { const p = pending; setPending(null); void send(p.msg, p.past); }} onError={() => { setPending(null); setFailed(true); }} />}
      <button type="button" className={capsCls} aria-busy={busy || undefined} disabled={busy || !text.trim()} onClick={() => void send(text.trim(), step === 'ask' ? [] : history)}>{busy && <Spinner small />}{t('pub.continue')}</button>
    </FocusPage>
  );
}
