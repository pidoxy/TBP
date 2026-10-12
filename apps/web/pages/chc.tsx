import Head from 'next/head';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Award, ChevronLeft, MessageCircle, Stethoscope, Timer, Trophy, type LucideIcon } from 'lucide-react';
import { CASES, LANGS, OUTCOMES, ORDER, cite, phrase, score, shift, type Case, type Lang, type Outcome } from '@/lib/chc/cases';
import { answer } from '@/lib/chc/talk';
import { connect, type Board, type Game } from '@/lib/chc/vatar';

/* AidCare Community Health Centre, played inside Lagos Life (Vatar Games SDK) — or on its own as a demo.
   Every patient is fictional and every answer is scored against one row of the CHEW National Standing Orders (2024).
   Phone first (375×812, portrait, touch). No accounts, no cookies, no personal data; text only (the game frame has no microphone). */

const COURSE = 'health_officer_course';
const SHIFT_SECONDS = 25, SENIOR_SECONDS = 15;
const TONE: Record<Outcome, { bg: string; fg: string; ring: string; chip: string }> = {
  ACT_NOW: { bg: 'bg-act', fg: 'text-white', ring: 'ring-act', chip: 'bg-act-tint text-act-fg' },
  HEALTH_CENTRE: { bg: 'bg-refer', fg: 'text-refer-on', ring: 'ring-refer', chip: 'bg-refer-tint text-refer-fg' },
  HOME_CARE: { bg: 'bg-ok-line', fg: 'text-white', ring: 'ring-ok-line', chip: 'bg-ok-tint text-ok-fg' },
};
type Screen = 'home' | 'talk' | 'avatar' | 'visit' | 'shift' | 'course' | 'board';
type Event = { caseId: string; lang: Lang; desk: 'avatar' | 'shift'; correct?: boolean; sounds?: 'ok' | 'off' };

/* The look follows the AidCare Figma: Poppins, indigo and green cards, blue pill tabs, large rounded surfaces.
   The palette is scoped to this page by overriding the shared colour tokens on the wrapper. */
const THEME = {
  fontFamily: 'Poppins, "Noto Sans", system-ui, sans-serif',
  '--color-brand-800': '#4f46e5', '--color-brand-700': '#6366f1', '--color-brand-600': '#5b52ee', '--color-brand-200': '#dcd9ff', '--color-brand-50': '#eef0ff',
  '--color-canvas': '#f5f6ff', '--color-line': '#e6e7f5', '--color-line-strong': '#b9bbd9', '--color-ink': '#1b1a33', '--color-ink-2': '#47476a', '--color-muted': '#5f6085',
  '--color-ok-line': '#0f9d6b', '--color-ok-tint': '#dff5ec', '--color-ok-fg': '#0b6b49',
} as React.CSSProperties;
const INDIGO = 'bg-gradient-to-br from-[#5b52ee] to-[#4338ca] text-white shadow-[0_10px_24px_rgba(79,70,229,.28)]';
const GREEN = 'bg-gradient-to-br from-[#12a874] to-[#0b8a5e] text-white shadow-[0_10px_24px_rgba(15,157,107,.25)]';
const PRIMARY = 'min-h-12 rounded-2xl bg-brand-800 font-semibold text-white shadow-[0_8px_18px_rgba(79,70,229,.3)]';

const store = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } } };

export default function CommunityHealthCentre() {
  const [game, setGame] = useState<Game | null>(null);
  const [lang, setLang] = useState<Lang>('pcm');
  const [screen, setScreen] = useState<Screen>('home');
  const [visit, setVisit] = useState<Case | null>(null);
  const [owned, setOwned] = useState<string[]>([]);
  const [senior, setSenior] = useState(false);
  const [paused, setPaused] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const queue = useRef<Event[]>([]);

  useEffect(() => { const l = store.get('chc_lang'); if (l && LANGS.some((x) => x.code === l)) setLang(l as Lang); }, []);
  useEffect(() => { store.set('chc_lang', lang); }, [lang]);

  // Anonymous testing counts (fictional cases only). Not sent in demo mode, so pitches do not skew the numbers.
  const flush = useCallback(() => {
    if (!game || game.mode === 'demo' || !queue.current.length) return;
    const events = queue.current.splice(0, 30);
    fetch(`/api/chc/events`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ events }) }).catch(() => {});
  }, [game]);
  const track = useCallback((e: Event) => { queue.current.push(e); if (queue.current.length >= 10) flush(); }, [flush]);
  useEffect(() => { const t = setInterval(flush, 15_000); return () => clearInterval(t); }, [flush]);

  const claim = useCallback(async (g: Game, purchaseId: string) => {
    const session = await g.session();
    if (!session) return;
    const r = await fetch(`/api/chc/claim`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ session, purchaseId }) });
    if (r.ok) setOwned((await r.json()).owned as string[]);
    else setNote('We could not confirm that purchase yet. It will appear when Lagos Life confirms it.');
  }, []);

  useEffect(() => {
    let live = true;
    connect().then(async (g) => {
      if (!live) return;
      setGame(g);
      g.onPause(() => setPaused(true)); g.onResume(() => setPaused(false));
      g.onPurchase((p) => { void claim(g, p.purchaseId); });                  // paid while the game was away
      if (g.mode === 'demo') { if (store.get('chc_demo_course') === '1') setOwned([COURSE]); return; }
      const session = await g.session();
      if (session) {
        const r = await fetch(`/api/chc/session`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ session }) }).catch(() => null);
        if (r?.ok) setOwned((await r.json()).owned as string[]);
      }
      for (const p of await g.purchases().catch(() => [])) await claim(g, p.purchaseId);   // paid earlier, not yet delivered
    });
    return () => { live = false; };
  }, [claim]);

  const buyCourse = async () => {
    if (!game) return;
    setNote(null);
    try {
      const p = await game.purchase(COURSE);
      if (game.mode === 'demo') { store.set('chc_demo_course', '1'); setOwned([COURSE]); return; }
      await claim(game, p.purchaseId);
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code !== 'cancelled') setNote(code === 'owned' ? 'You already have the course.' : 'The payment did not go through. You have not been charged.');
    }
  };

  if (!game) return <Shell><p className="py-24 text-center text-muted">Opening the health centre…</p></Shell>;
  const hasCourse = owned.includes(COURSE);

  return (
    <Shell mode={game.mode} paused={paused}>
      {screen === 'home' && (
        <Home name={game.player.name} lang={lang} setLang={setLang} hasCourse={hasCourse} note={note}
          go={(s, opts) => { if (opts?.senior !== undefined) setSenior(opts.senior); setScreen(s); }} />)}
      {screen === 'talk' && <TalkDesk back={() => setScreen('home')} open={(c) => { setVisit(c); setScreen('visit'); }} />}
      {screen === 'avatar' && <AvatarDesk lang={lang} back={() => setScreen('home')} open={(c) => { setVisit(c); setScreen('visit'); }} />}
      {screen === 'visit' && visit && <Visit c={visit} lang={lang} track={track} back={() => { flush(); setScreen('avatar'); }} />}
      {screen === 'shift' && <Shift lang={lang} senior={senior && hasCourse} paused={paused} game={game} track={track} done={() => { flush(); setScreen('board'); }} back={() => { flush(); setScreen('home'); }} />}
      {screen === 'course' && <Course hasCourse={hasCourse} buy={buyCourse} demo={game.mode === 'demo'} note={note} back={() => setScreen('home')} startSenior={() => { setSenior(true); setScreen('shift'); }} />}
      {screen === 'board' && <Leaderboard game={game} back={() => setScreen('home')} />}
    </Shell>
  );
}

function Shell({ children, mode, paused }: { children: React.ReactNode; mode?: string; paused?: boolean }) {
  return (
    <>
      <Head><title>AidCare Community Health Centre</title><meta name="viewport" content="width=device-width,initial-scale=1" /><meta name="robots" content="noindex" />
        <link rel="preconnect" href="https://fonts.googleapis.com" /><link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700&display=swap" /></Head>
      <div className="min-h-dvh bg-canvas text-ink" style={THEME}>
        <div className="mx-auto flex min-h-dvh max-w-[480px] flex-col px-4 pb-6 pt-4">
          {mode && mode !== 'live' && (
            <p className="mb-2 self-start rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-800">{mode === 'demo' ? 'Demo · no money, nothing saved' : 'Test mode · no money'}</p>)}
          {paused && <p className="mb-2 rounded-md bg-info-bg px-3 py-2 text-sm text-info-fg">Paused</p>}
          <main className="flex flex-1 flex-col">{children}</main>
          <footer className="mt-6 text-center text-xs leading-relaxed text-muted">
            Fictional patients, for learning. Guidance follows Nigeria&apos;s National Standing Orders.<br />
            Feeling unwell yourself? Visit <span className="font-semibold text-ink-2">aidcare.pidoxy.com</span> · Emergency: <span className="font-semibold text-act-fg">112</span>
          </footer>
        </div>
      </div>
    </>
  );
}

function Home({ name, lang, setLang, hasCourse, note, go }: { name: string; lang: Lang; setLang: (l: Lang) => void; hasCourse: boolean; note: string | null; go: (s: Screen, o?: { senior?: boolean }) => void }) {
  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-col items-center gap-1 pt-1 text-center">
        <img src="/AidCare.svg" alt="AidCare" width={118} height={25} style={{ width: 118, height: 25, maxWidth: 'none' }} />
        <h1 className="mt-2 text-[22px] font-bold leading-tight">Community Health Centre</h1>
        <p className="text-sm text-muted">Welcome, {name}{hasCourse ? ' · Health Officer' : ''}</p>
      </header>
      <fieldset>
        <legend className="sr-only">Language</legend>
        <div className="grid grid-cols-5 gap-1 rounded-full bg-[#d6e8ff] p-1">
          {LANGS.map((l) => (
            <button key={l.code} type="button" onClick={() => setLang(l.code)} aria-pressed={lang === l.code}
              className={`min-h-11 rounded-full px-1 text-[13px] font-semibold ${lang === l.code ? 'bg-[#0a7cff] text-white shadow-[0_4px_12px_rgba(10,124,255,.4)]' : 'text-[#2f6fd6]'}`}>{l.label}</button>))}
        </div>
      </fieldset>
      <h2 className="mt-1 text-lg font-bold text-[#0b8a5e]">Start here:</h2>
      <Tile tone="indigo" icon={MessageCircle} title="Ask the health worker" body="Type a symptom to find the closest training case. Practice only: for a real person, use real triage or call 112." onClick={() => go('talk')} />
      <Tile tone="indigo" icon={Stethoscope} title="Someone is sick" body="Your avatar, or someone you know in Lagos. Tell the health worker what is wrong: home care, the health centre, or the hospital now?" onClick={() => go('avatar')} />
      <Tile tone="green" icon={Timer} title="Work a shift" body={`Be the health officer: ${SHIFT_SECONDS} seconds a patient, scored on the Standing Orders.`} onClick={() => go('shift', { senior: false })} />
      <Tile tone="plain" icon={Award} title={hasCourse ? 'Senior shift' : 'Health Officer course · ₦200'} body={hasCourse ? `${SENIOR_SECONDS} seconds a patient, double points, every case.` : 'Unlock the senior shift and your Health Officer badge.'} onClick={() => go(hasCourse ? 'shift' : 'course', hasCourse ? { senior: true } : undefined)} />
      <button type="button" onClick={() => go('board')} className="flex min-h-12 items-center justify-center gap-2 rounded-full border-[1.5px] border-brand-800 bg-surface font-semibold text-brand-800"><Trophy size={18} aria-hidden="true" />Leaderboard</button>
      {note && <p role="status" className="rounded-2xl bg-info-bg px-3 py-2 text-sm text-info-fg">{note}</p>}
    </div>
  );
}

function Tile({ title, body, onClick, tone, icon: Icon }: { title: string; body: string; onClick: () => void; tone: 'indigo' | 'green' | 'plain'; icon: LucideIcon }) {
  const skin = tone === 'indigo' ? INDIGO : tone === 'green' ? GREEN : 'border border-line bg-surface text-ink shadow-[0_6px_18px_rgba(27,26,51,.06)]';
  return (
    <button type="button" onClick={onClick} className={`relative overflow-hidden rounded-[22px] p-4 pr-20 text-left ${skin}`}>
      <span className="block text-[17px] font-semibold">{title}</span>
      <span className={`mt-1 block text-[13px] leading-snug ${tone === 'plain' ? 'text-muted' : 'text-white/85'}`}>{body}</span>
      <span aria-hidden="true" className={`absolute right-3 top-1/2 grid h-14 w-14 -translate-y-1/2 place-items-center rounded-2xl ${tone === 'plain' ? 'bg-brand-50 text-brand-800' : 'bg-white/20 text-white'}`}><Icon size={28} strokeWidth={1.8} /></span>
    </button>
  );
}

function Back({ onClick, label = 'Back' }: { onClick: () => void; label?: string }) {
  return <button type="button" onClick={onClick} className="mb-3 inline-flex min-h-11 items-center gap-1 self-start rounded-full bg-surface py-1 pl-2 pr-4 text-sm font-semibold text-brand-800 shadow-[0_4px_14px_rgba(27,26,51,.1)]"><ChevronLeft size={20} aria-hidden="true" />{label}</button>;
}

/** Practice desk: the typed text never leaves the page and never gets an outcome. It shows an emergency notice when the text holds a
 *  danger sign (lib/chc/talk.ts, same lexicon as the real safety layer) and the closest FICTIONAL training case to practise. */
function TalkDesk({ back, open }: { back: () => void; open: (c: Case) => void }) {
  const [text, setText] = useState('');
  const [asked, setAsked] = useState('');
  const res = useMemo(() => (asked ? answer(asked) : null), [asked]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const clean = text.trim().slice(0, 240);
    if (!clean) return;
    setAsked(clean); setText('');
  };
  return (
    <div className="flex flex-col gap-3">
      <Back onClick={back} />
      <h2 className="text-xl font-bold">Ask the health worker</h2>
      <Bubble>This is a <span className="font-semibold">practice desk</span>. Tell me what is wrong in a few words and I will show you the closest <span className="font-semibold">training case</span>. I cannot check a real person.</Bubble>
      <form onSubmit={submit} className="flex flex-col gap-2">
        <label className="text-sm font-semibold text-ink-2" htmlFor="chc-talk">What is happening?</label>
        <textarea id="chc-talk" value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={240}
          placeholder="e.g. my child has fever and vomits everything"
          className="min-h-24 resize-none rounded-[20px] border-[1.5px] border-line-strong bg-surface px-4 py-3 text-base leading-snug shadow-[0_6px_18px_rgba(27,26,51,.06)] outline-none focus:border-brand-800" />
        <button type="submit" className={PRIMARY}>Show the closest training case</button>
      </form>
      {res && (
        <>
          <Bubble me>{asked}</Bubble>
          {res.emergency && (
            <section role="alert" className="rounded-[22px] border-2 border-act bg-act-tint p-4 text-act-fg">
              <p className="font-bold">This may be an emergency.</p>
              <p className="mt-1 text-sm">If this is real and happening now, call <span className="font-bold">112</span> or go to the nearest hospital now. Do not wait inside the game.</p>
            </section>)}
          {res.match ? (
            <section aria-label="Closest training case" className="flex flex-col gap-2 rounded-[22px] border border-line bg-surface p-4 text-[15px] shadow-[0_6px_18px_rgba(27,26,51,.06)]">
              <p className="text-sm font-semibold text-muted">Closest training case</p>
              <p className="font-bold">{res.match.title}</p>
              <p className="rounded-md bg-info-bg px-3 py-2 text-sm text-info-fg">{res.match.learn}</p>
              <p className="text-xs text-muted">Source: {cite(res.match)}.</p>
              <button type="button" onClick={() => open(res.match!)} className={PRIMARY}>Practise this case</button>
            </section>
          ) : (
            <Bubble>I do not have a close training case for that. Try other words, or pick a case under “Someone is sick”.</Bubble>
          )}
          <section aria-label="Real life" className="grid gap-1 rounded-[22px] border border-line bg-surface p-4 text-sm">
            <p className="font-semibold">Is this about a real person?</p>
            <p className="text-ink-2">Leave Lagos Life and use the real symptom check at <span className="font-bold">aidcare.pidoxy.com/triage</span>. For danger signs, call <span className="font-bold">112</span> or go to the nearest hospital.</p>
          </section>
        </>)}
      <p className="text-xs leading-relaxed text-muted">What you type here stays on this page. It is not saved or sent anywhere, and it creates no medical record.</p>
    </div>
  );
}

function AvatarDesk({ lang, back, open }: { lang: Lang; back: () => void; open: (c: Case) => void }) {
  const list = useMemo(() => CASES.filter((c) => c.desks.includes('avatar')), []);
  return (
    <div className="flex flex-col">
      <Back onClick={back} />
      <h2 className="text-xl font-bold">Who is sick, and how?</h2>
      <p className="mb-3 text-sm text-muted">Pick what sounds closest. The health worker will listen and check the patient.</p>
      <ul className="flex flex-col gap-2">
        {list.map((c) => (
          <li key={c.id}><button type="button" onClick={() => open(c)} className="w-full rounded-[20px] border border-line bg-surface p-4 text-left shadow-[0_6px_18px_rgba(27,26,51,.05)]">
            <span className="block font-semibold">{c.title}</span>
            <span lang={lang} className="mt-0.5 block text-sm text-ink-2">“{c.statement[lang]}”</span>
          </button></li>))}
      </ul>
    </div>
  );
}

/** Desk 1: the player brings in someone who is sick (their avatar or someone they know), guesses where to go, and the community
 *  health worker answers. */
function Visit({ c, lang, track, back }: { c: Case; lang: Lang; track: (e: Event) => void; back: () => void }) {
  const [step, setStep] = useState<'checking' | 'guess' | 'result'>('checking');
  const [guess, setGuess] = useState<Outcome | null>(null);
  const [rated, setRated] = useState(false);
  useEffect(() => { const t = setTimeout(() => setStep('guess'), 1400); return () => clearTimeout(t); }, []);
  const choose = (o: Outcome) => { setGuess(o); setStep('result'); track({ caseId: c.id, lang, desk: 'avatar', correct: o === c.outcome }); };
  return (
    <div className="flex flex-col gap-3">
      <Back onClick={back} label="Other symptoms" />
      <Bubble me><span lang={lang}>{c.statement[lang]}</span>{lang !== 'en' && <span className="mt-1 block text-xs opacity-80">{c.statement.en}</span>}</Bubble>
      <Bubble><span className="font-semibold">Health worker:</span> {step === 'checking' ? 'Let me check the patient…' : <>I checked: {c.checks.join(' · ')}.</>}</Bubble>
      {step === 'guess' && (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-semibold">Before I tell you, what do you think?</p>
          {ORDER.map((o) => <button key={o} type="button" onClick={() => choose(o)} className="min-h-12 rounded-2xl border-[1.5px] border-line-strong bg-surface px-4 text-left font-semibold">{OUTCOMES[o].label}</button>)}
        </div>)}
      {step === 'result' && (
        <>
          <Result c={c} lang={lang} />
          <p className={`text-sm font-semibold ${guess === c.outcome ? 'text-ok-fg' : 'text-act-fg'}`}>{guess === c.outcome ? 'You were right.' : `You said “${OUTCOMES[guess!].label}”. Remember the danger signs below.`}</p>
          {lang !== 'en' && !rated && (
            <div className="flex items-center gap-2 text-sm">
              <span className="text-ink-2">Does the {LANGS.find((l) => l.code === lang)!.label} sound right?</span>
              <button type="button" className="min-h-10 rounded-full border border-line-strong px-3" onClick={() => { track({ caseId: c.id, lang, desk: 'avatar', sounds: 'ok' }); setRated(true); }}>Yes</button>
              <button type="button" className="min-h-10 rounded-full border border-line-strong px-3" onClick={() => { track({ caseId: c.id, lang, desk: 'avatar', sounds: 'off' }); setRated(true); }}>Not quite</button>
            </div>)}
          {rated && <p className="text-sm text-muted">Thank you. Native speakers review every rating.</p>}
          <button type="button" onClick={back} className={`mt-1 ${PRIMARY}`}>Done</button>
        </>)}
    </div>
  );
}

function Bubble({ me, children }: { me?: boolean; children: React.ReactNode }) {
  return <div className={`max-w-[88%] px-4 py-3 text-[15px] leading-snug ${me ? 'self-end rounded-[20px_20px_4px_20px] bg-brand-800 text-white' : 'self-start rounded-[20px_20px_20px_4px] border border-line bg-surface shadow-[0_4px_14px_rgba(27,26,51,.05)]'}`}>{children}</div>;
}

function Result({ c, lang }: { c: Case; lang: Lang }) {
  const o = OUTCOMES[c.outcome]; const t = TONE[c.outcome];
  return (
    <section aria-label={`Result: ${o.label}`} className={`overflow-hidden rounded-[22px] border-2 border-transparent bg-surface shadow-[0_10px_24px_rgba(27,26,51,.1)] ring-2 ${t.ring}`}>
      <div className={`${t.bg} ${t.fg} px-4 py-2 text-lg font-bold`}>{o.label}</div>
      <div className="flex flex-col gap-2 p-4 text-[15px]">
        <p lang={lang} className="font-semibold">{phrase(o.phrase, lang)}</p>
        {lang !== 'en' && <p className="text-sm text-ink-2">{phrase(o.phrase, 'en')}</p>}
        <p><span className="text-sm text-muted">Go to: </span><span className="font-semibold">{c.goto ?? o.place}</span></p>
        <p className="text-sm"><span className="font-semibold">Health worker does:</span> {c.does}</p>
        <p className={`rounded-2xl px-3 py-2.5 text-sm ${t.chip}`}>{c.learn}</p>
        <p className="text-xs text-muted">Source: {cite(c)}. Finding: “{c.nso.finding}” → {c.nso.judgement}.</p>
      </div>
    </section>
  );
}

/** The health officer shift: fictional patients, three choices, a timer, scored against the Standing Orders. */
function Shift({ lang, senior, paused, game, track, done, back }: { lang: Lang; senior: boolean; paused: boolean; game: Game; track: (e: Event) => void; done: () => void; back: () => void }) {
  const cases = useMemo(() => shift(senior ? 12 : 8), [senior]);
  const limit = senior ? SENIOR_SECONDS : SHIFT_SECONDS;
  const [i, setI] = useState(0);
  const [left, setLeft] = useState(limit);
  const [answer, setAnswer] = useState<Outcome | 'timeout' | null>(null);
  const [total, setTotal] = useState(0);
  const [streak, setStreak] = useState(0);
  const [right, setRight] = useState(0);
  const [english, setEnglish] = useState(false);
  const c = cases[i];

  const decide = useCallback((o: Outcome | 'timeout') => {
    if (answer) return;
    const ok = o === c.outcome;
    const s = ok ? streak + 1 : 0;
    setAnswer(o); setStreak(s);
    if (ok) setRight((n) => n + 1);
    setTotal((t) => t + score(ok, left, s, senior ? 2 : 1));
    track({ caseId: c.id, lang, desk: 'shift', correct: ok });
  }, [answer, c, streak, left, senior, track, lang]);

  useEffect(() => {
    if (answer || paused) return;
    if (left <= 0) { decide('timeout'); return; }
    const t = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [left, answer, paused, decide]);

  const next = () => {
    if (i + 1 >= cases.length) { void game.submitScore(total); done(); return; }
    setI(i + 1); setLeft(limit); setAnswer(null); setEnglish(false);
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <Back onClick={back} label="Leave shift" />
        <p className="mb-3 text-sm font-semibold tabular-nums">Patient {i + 1}/{cases.length} · {total} pts{streak >= 2 ? ` · streak ${streak}` : ''}</p>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-line" aria-hidden="true"><div className="h-full rounded-full bg-brand-700 transition-[width] duration-1000 ease-linear" style={{ width: `${(left / limit) * 100}%` }} /></div>
      <section className="rounded-[22px] border border-line bg-surface p-4 shadow-[0_6px_18px_rgba(27,26,51,.06)]">
        <p className="text-sm font-semibold text-muted">{c.patient.label}</p>
        <p lang={english ? 'en' : lang} className="mt-1 text-[17px] leading-snug">“{english ? c.statement.en : c.statement[lang]}”</p>
        {lang !== 'en' && <button type="button" onClick={() => setEnglish(!english)} className="mt-1 text-xs font-semibold text-brand-800 underline">{english ? 'Show original' : 'Show English'}</button>}
        <ul className="mt-3 flex flex-col gap-1 text-sm text-ink-2">{c.checks.map((x) => <li key={x}>• {x}</li>)}</ul>
      </section>
      {!answer ? (
        <div className="grid gap-2">
          {ORDER.map((o) => <button key={o} type="button" onClick={() => decide(o)} className={`min-h-14 rounded-2xl text-lg font-bold ${TONE[o].bg} ${TONE[o].fg}`}>{OUTCOMES[o].label}</button>)}
        </div>
      ) : (
        <>
          <p role="status" className={`text-base font-bold ${answer === c.outcome ? 'text-ok-fg' : 'text-act-fg'}`}>
            {answer === c.outcome ? 'Correct' : answer === 'timeout' ? 'Time up' : 'Not this time'} · {OUTCOMES[c.outcome].label}
          </p>
          <Result c={c} lang={lang} />
          <button type="button" onClick={next} className={PRIMARY}>{i + 1 >= cases.length ? `Finish shift · ${right}/${cases.length} right` : 'Next patient'}</button>
        </>
      )}
    </div>
  );
}

function Course({ hasCourse, buy, demo, note, back, startSenior }: { hasCourse: boolean; buy: () => void; demo: boolean; note: string | null; back: () => void; startSenior: () => void }) {
  return (
    <div className="flex flex-col gap-3">
      <Back onClick={back} />
      <h2 className="text-xl font-bold">Health Officer course</h2>
      <ul className="flex list-disc flex-col gap-1 pl-5 text-[15px] text-ink-2">
        <li>The senior shift: {SENIOR_SECONDS} seconds a patient, double points, all {CASES.length} cases including pregnancy and child emergencies.</li>
        <li>Your Health Officer badge in the centre.</li>
        <li>Every patient&apos;s guidance stays free for everyone; the course is the harder game.</li>
      </ul>
      {hasCourse ? (
        <button type="button" onClick={startSenior} className={PRIMARY}>Start the senior shift</button>
      ) : (
        <button type="button" onClick={buy} className={PRIMARY}>Get the course · ₦200{demo ? ' (demo, free)' : ''}</button>
      )}
      {note && <p role="status" className="rounded-md bg-info-bg px-3 py-2 text-sm text-info-fg">{note}</p>}
      <p className="text-xs text-muted">Paid through Lagos Life. No card details are ever entered here.</p>
    </div>
  );
}

function Leaderboard({ game, back }: { game: Game; back: () => void }) {
  const [b, setB] = useState<Board | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => { game.leaderboard().then(setB).catch(() => setErr(true)); }, [game]);
  return (
    <div className="flex flex-col gap-3">
      <Back onClick={back} />
      <h2 className="text-xl font-bold">Best health officers</h2>
      {err && <p className="text-sm text-muted">The leaderboard is not available right now.</p>}
      {!b && !err && <p className="text-sm text-muted">Loading…</p>}
      {b && (
        <ol className="flex flex-col divide-y divide-line overflow-hidden rounded-[22px] border border-line bg-surface">
          {b.top.slice(0, 10).map((r) => <li key={r.rank} className="flex justify-between px-4 py-3 tabular-nums"><span>#{r.rank} {r.name}</span><span className="font-semibold">{r.score}</span></li>)}
        </ol>)}
      {b?.me && <p className="text-sm font-semibold">You: {b.me.label} · {b.me.score} pts</p>}
    </div>
  );
}
