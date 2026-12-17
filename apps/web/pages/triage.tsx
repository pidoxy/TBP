import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Section } from '@/components/core/chat';
import { capsCls, choiceCls, FocusPage } from '@/components/core/FocusPage';
import { Alert, Spinner, Textarea } from '@/components/core/ui';
import { useLang } from '@/lib/lang';
import { MIXED_ENABLED } from '@/lib/languages';
import { UI_LANGS, type UiLang } from '@/lib/i18n';
import { HumanCheckRequired, publicTriage, readAck, shareText, writeAck, type PubLang, type PubReply, type PubTurn } from '@/lib/publicTriage';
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

  async function send(msg: string, past: PubTurn[]) {
    setBusy(true); setFailed(false);
    try {
      const r = await publicTriage({ text: msg.slice(0, MAX), language: mixed ? 'MIXED' : toPub(lang), history: past });
      const h: PubTurn[] = [...past, { role: 'user', text: msg }];
      if (r.status === 'ASKING') { setHistory([...h, { role: 'assistant', text: r.nextQuestion }]); setQuestion(r.nextQuestion); setText(''); setStep('answer'); }
      else { setReply(r); setHistory(h); setStep('result'); }
    } catch (e) { if (e instanceof HumanCheckRequired) setPending({ msg, past }); else setFailed(true); } finally { setBusy(false); }
  }
  function restart() { setText(''); setHistory([]); setQuestion(''); setReply(null); setFailed(false); setStep('language'); }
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
      <Textarea code aria-label={label} value={text} maxLength={MAX} onChange={(e) => setText(e.target.value)} autoFocus />
      {failed && <div data-testid="pub-error"><Alert>{t('pub.error')}</Alert></div>}
      {step === 'ask' && !pending && <HumanGate onPass={() => undefined} />}
      {pending && <HumanGate onPass={() => { const p = pending; setPending(null); void send(p.msg, p.past); }} onError={() => { setPending(null); setFailed(true); }} />}
      <button type="button" className={capsCls} aria-busy={busy || undefined} disabled={busy || !text.trim()} onClick={() => void send(text.trim(), step === 'ask' ? [] : history)}>{busy && <Spinner small />}{t('pub.continue')}</button>
    </FocusPage>
  );
}
