import Head from 'next/head';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { OctagonAlert, Phone, RotateCcw, Share2, TriangleAlert, CircleCheck } from 'lucide-react';
import { Logo } from '@/components/core/AppShell';
import { Alert, Button, Spinner, Textarea, cx } from '@/components/core/ui';
import { useLang } from '@/lib/lang';
import { MIXED_ENABLED } from '@/lib/languages';
import { UI_LANGS, type UiLang } from '@/lib/i18n';
import { publicTriage, readAck, shareText, writeAck, type PubLang, type PubReply, type PubTurn } from '@/lib/publicTriage';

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
    } catch { setFailed(true); } finally { setBusy(false); }
  }
  function restart() { setText(''); setHistory([]); setQuestion(''); setReply(null); setFailed(false); setStep('language'); }
  async function share() {
    if (!reply) return; const body = shareText(t(`pub.level.${reply.level}` as never), reply.instruction, reply.steps);
    try { if (navigator.share) await navigator.share({ text: body }); else { await navigator.clipboard.writeText(body); setShared(true); } } catch { /* cancelled */ }
  }

  const level = reply?.level; const urgent = level === 'EMERGENCY' || level === 'URGENT';
  return (
    <div className="flex min-h-screen flex-col bg-canvas text-ink">
      <Head><title>{`${t('pub.title')} · AidCare`}</title><meta name="viewport" content="width=device-width, initial-scale=1" /><meta name="robots" content="noindex" /></Head>
      <header className="flex items-center justify-between border-b border-line px-5 py-3"><Link href="/" aria-label="AidCare"><Logo className="text-xl" /></Link>
        <a href="tel:112" className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-act px-3 font-semibold text-act-fg"><Phone size={18} aria-hidden="true" />{t('pub.call')}</a></header>
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 px-5 pb-8 pt-6">
        {step === 'disclaimer' && (<>
          <h1 ref={head} tabIndex={-1} className="text-2xl font-semibold outline-none">{t('pub.disclaimer.title')}</h1>
          <p className="text-lg leading-relaxed text-ink-2">{t('pub.disclaimer.body')}</p>
          <Button size="cta" onClick={() => { writeAck(); setStep('language'); }}>{t('pub.disclaimer.ok')}</Button>
        </>)}

        {step === 'language' && (<>
          <h1 ref={head} tabIndex={-1} className="text-2xl font-semibold outline-none">{t('pub.lang.title')}</h1>
          <div className="flex flex-col gap-2.5" role="group" aria-label={t('pub.lang.title')}>
            {UI_LANGS.map((l) => <Button key={l.code} size="cta" variant="secondary" onClick={() => { setLang(l.code); setMixed(false); setStep('ask'); }}>{l.label}</Button>)}
            {MIXED_ENABLED && <Button size="cta" variant="secondary" onClick={() => { setMixed(true); setStep('ask'); }}>{t('pub.lang.mixed')}</Button>}
          </div>
        </>)}

        {(step === 'ask' || step === 'answer') && (<>
          <h1 ref={head} tabIndex={-1} className="text-2xl font-semibold outline-none">{step === 'ask' ? t('pub.ask.title') : t('pub.answer.title')}</h1>
          {step === 'answer' ? <p className="text-xl font-semibold leading-snug">{question}</p> : <p className="text-base text-ink-2">{t('pub.ask.hint')}</p>}
          <Textarea aria-label={step === 'ask' ? t('pub.ask.title') : question} value={text} maxLength={MAX} onChange={(e) => setText(e.target.value)} autoFocus className="min-h-32 text-lg" />
          {failed && <div data-testid="pub-error"><Alert>{t('pub.error')}</Alert></div>}
          <Button size="cta" loading={busy} disabled={!text.trim()} onClick={() => void send(text.trim(), step === 'ask' ? [] : history)}>{t('pub.continue')}</Button>
          <p className="text-sm text-muted">{t('pub.privacy')}</p>
        </>)}

        {step === 'result' && reply && level && (<>
          <div data-testid="pub-result" className={cx('flex flex-col gap-3 rounded-lg border-2 p-5', level === 'EMERGENCY' ? 'border-act bg-act-tint' : level === 'URGENT' ? 'border-urgent bg-subtle' : 'border-monitor bg-subtle')}>
            <h1 ref={head} tabIndex={-1} className="flex items-center gap-2 text-2xl font-semibold outline-none">
              {level === 'EMERGENCY' ? <OctagonAlert size={30} aria-hidden="true" /> : level === 'URGENT' ? <TriangleAlert size={30} aria-hidden="true" /> : <CircleCheck size={30} aria-hidden="true" />}
              {t(`pub.level.${level}` as never)}
            </h1>
            <p className="whitespace-pre-line text-xl font-semibold leading-snug">{reply.instruction}</p>
            <ol className="flex flex-col gap-2">{reply.steps.slice(0, 3).map((s, i) => <li key={i} className="flex gap-3"><span aria-hidden="true" className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-ink text-sm font-semibold text-white">{i + 1}</span><span className="pt-0.5 text-lg leading-snug">{s}</span></li>)}</ol>
          </div>
          {urgent && <a href="tel:112" className="inline-flex min-h-14 items-center justify-center gap-2 rounded-md bg-act text-lg font-semibold text-white hover:bg-act-fg"><Phone size={22} aria-hidden="true" />{t('pub.call')}</a>}
          <div className="flex gap-2.5">
            <Button variant="secondary" className="flex-1" onClick={() => void share()}><Share2 size={18} aria-hidden="true" />{shared ? '✓' : t('pub.share')}</Button>
            <Button variant="secondary" className="flex-1" onClick={restart}><RotateCcw size={18} aria-hidden="true" />{t('pub.again')}</Button>
          </div>
        </>)}
        {busy && <div className="flex justify-center"><Spinner /></div>}
      </main>
      <footer className="px-4 pb-6 text-center text-sm text-muted">{t('pub.footer')} · <Link href="/emergency" className="font-semibold text-brand-800 underline">{lang === 'en' ? 'Emergency guidance' : 'Emergency · Gaggawa · Pàjáwìrì'}</Link></footer>
    </div>
  );
}
