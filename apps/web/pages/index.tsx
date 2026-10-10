import Head from 'next/head';
import Link from 'next/link';
import { ArrowRight, Building2, CircleCheck, Hospital, Mic, OctagonAlert, ShieldCheck, Stethoscope, TriangleAlert, UserRound, UsersRound, Languages, ListChecks, Share2 } from 'lucide-react';
import { Logo } from '@/components/core/AppShell';
import { useAuth } from '@/lib/auth';
import { cx } from '@/components/core/ui';

const FAQ = [
  ['Who is AidCare for?', 'Community health workers (CHW, CHEW, CHO), the clinicians who support them, and clinic admins. A no-account public version is planned.'],
  ['Does it work offline?', 'AI triage needs a connection. Emergency guidance in all five languages is saved on your phone after your first visit and works with no signal (open /emergency). Saving visits on the phone while offline is planned and is not available yet.'],
  ['Is it a diagnosis?', 'No. It shows how urgent a case looks and where to send the patient, based on the National Standing Orders. It never names a diagnosis or a dose.'],
  ['Are the translations checked?', 'Not yet. Non-English screens are marked “Draft translation” until a native speaker reviews them. Emergency text always shows English too.'],
] as const;

const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://aidcare.pidoxy.com';

function Section({ id, eyebrow, title, children, tint }: { id?: string; eyebrow: string; title: string; children: React.ReactNode; tint?: boolean }) {
  return (
    <section id={id} className={cx('scroll-mt-16 px-4 py-14 sm:py-20', tint ? 'bg-surface' : 'bg-canvas')}>
      <div className="mx-auto max-w-6xl">
        <p className="font-mono text-xs font-semibold uppercase tracking-wider text-accent">{eyebrow}</p>
        <h2 className="mt-2 max-w-2xl text-3xl font-extrabold leading-tight text-ink sm:text-4xl">{title}</h2>
        <div className="mt-8">{children}</div>
      </div>
    </section>
  );
}

export default function Landing() {
  const { me } = useAuth();
  return (
    <div className="bg-canvas text-ink">
      <Head>
        <title>AidCare — know how urgent it is, and where to go</title>
        <meta name="description" content="AidCare helps community health workers in Nigeria triage patients with the National Standing Orders. Speak or type in your own language and get a clear next step. Decision support, not a diagnosis." />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="canonical" href={SITE} />
        <meta property="og:type" content="website" /><meta property="og:title" content="AidCare — know how urgent it is, and where to go" />
        <meta property="og:description" content="Voice triage in English, Hausa, Yorùbá, Igbo and Pidgin, grounded in the National Standing Orders." /><meta property="og:url" content={SITE} /><meta property="og:image" content="/logo.svg" />
        <meta name="twitter:card" content="summary" />
      </Head>

      <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-4">
          <Link href="/" aria-label="AidCare"><Logo /></Link>
          <nav aria-label="Sections" className="ml-4 hidden gap-1 md:flex">
            {[['#how', 'How it works'], ['#safety', 'Safety'], ['#who', 'Who it’s for'], ['#faq', 'FAQ']].map(([h, l]) => <a key={h} href={h} className="inline-flex min-h-11 items-center rounded-md px-3 text-[15px] font-semibold text-ink-2 hover:bg-canvas">{l}</a>)}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            {me ? <Link href="/app" className="inline-flex min-h-11 items-center rounded-md bg-brand-800 px-4 text-[15px] font-bold text-white hover:bg-brand-700">Open AidCare</Link> : (
              <>
                <Link href="/login" className="inline-flex min-h-11 items-center rounded-md px-3 text-[15px] font-semibold text-ink hover:bg-canvas">Log in</Link>
                <Link href="/signup" className="hidden min-h-11 items-center rounded-md bg-brand-800 px-4 text-[15px] font-bold text-white hover:bg-brand-700 sm:inline-flex">Sign up your clinic</Link>
              </>)}
          </div>
        </div>
      </header>

      <main>
        <section className="px-4 pb-14 pt-12 sm:pb-20 sm:pt-16">
          <div className="mx-auto grid max-w-6xl items-center gap-10 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,.9fr)]">
            <div>
              <p className="inline-flex items-center gap-2 rounded-full bg-accent-tint px-3 py-1 font-mono text-xs font-semibold text-accent"><Languages size={14} aria-hidden="true" />English · Hausa · Yorùbá · Igbo · Pidgin</p>
              <h1 className="mt-4 text-4xl font-extrabold leading-[1.1] text-ink sm:text-5xl">Know how urgent it is, and where to go</h1>
              <p className="mt-5 max-w-xl text-lg leading-relaxed text-ink-2">AidCare helps community health workers in Nigeria triage patients with the National Standing Orders. Speak or type in your own language, answer a few questions, and get a clear next step. Clinicians review and confirm.</p>
              <div className="mt-7 flex flex-col gap-3 sm:flex-row">
                <Link href="/signup" className="inline-flex min-h-14 items-center justify-center gap-2 rounded-md bg-brand-800 px-6 text-lg font-bold text-white hover:bg-brand-700">Sign up your clinic<ArrowRight size={20} aria-hidden="true" /></Link>
                <Link href="/triage" className="inline-flex min-h-14 items-center justify-center rounded-md border-[1.5px] border-line-strong bg-surface px-6 text-lg font-bold text-brand-800 hover:bg-brand-50">Try triage in your language</Link>
              </div>
              <p className="mt-4 text-sm text-muted">Decision support, not a diagnosis. In an emergency, go to the nearest health facility.</p>
            </div>

            <div aria-hidden="true" className="mx-auto w-full max-w-sm">
              <div className="overflow-hidden rounded-[20px] border-2 border-act bg-surface shadow-[0_8px_30px_rgba(35,33,54,.12)]">
                <div className="flex items-center gap-2.5 bg-act px-3 py-2.5 text-white"><OctagonAlert size={30} /><div><div className="text-[22px] font-extrabold leading-tight">Act now</div><div className="text-sm font-semibold">Urgent</div></div></div>
                <div className="flex flex-col gap-2.5 p-3">
                  <div className="rounded bg-[#fffdf8] shadow-[3px_3px_0_#232136] outline outline-[1.5px] outline-ink"><div className="flex items-center gap-2 bg-ink px-3 py-1.5 text-[13px] font-bold text-white"><ShieldCheck size={15} />Official guidance</div><p className="px-3 py-2 text-[17px] font-bold leading-snug">This may be an emergency. Go to the nearest health facility now. Do not wait.</p></div>
                  <div className="flex items-center gap-3 rounded-[14px] border-2 border-ink px-3 py-2"><Hospital size={34} /><div className="flex-1"><div className="text-sm font-semibold text-muted">Go to</div><div className="text-lg font-extrabold leading-tight">General or district hospital</div></div><ArrowRight size={22} /></div>
                  <div className="flex gap-3"><span className="grid h-[30px] w-[30px] shrink-0 place-items-center rounded-full bg-ink text-[15px] font-bold text-white">1</span><span className="pt-[3px] text-base font-medium">Check temperature and breathing.</span></div>
                </div>
              </div>
              <p className="mt-2 text-center text-xs text-muted">Example result. Not a real patient.</p>
            </div>
          </div>
        </section>

        <Section eyebrow="The problem" title="The hardest call is often made far from a doctor" tint>
          <div className="grid gap-5 md:grid-cols-3">
            {[[UserRound, 'Health workers decide alone', 'CHWs see patients in homes and small clinics, often with no one to ask. The Standing Orders are long and hard to search in the moment.'],
              [Languages, 'Tools speak only English', 'Patients describe symptoms in Hausa, Yorùbá, Igbo, Pidgin, or a mix. Most digital tools expect typed English.'],
              [Building2, 'Referrals arrive late or unclear', 'Facilities receive patients with little written history, and urgent cases are not always sent to the right level of care.']].map(([I, h, b]) => {
              const Icon = I as typeof UserRound;
              return <article key={h as string} className="rounded-lg border border-line bg-canvas p-6"><span className="grid h-12 w-12 place-items-center rounded-md bg-brand-50 text-brand-800"><Icon size={26} aria-hidden="true" /></span><h3 className="mt-4 text-xl font-bold">{h as string}</h3><p className="mt-2 text-base leading-relaxed text-ink-2">{b as string}</p></article>;
            })}
          </div>
        </Section>

        <Section id="how" eyebrow="How it works" title="Three steps, about a minute">
          <ol className="grid gap-5 md:grid-cols-3">
            {[[Mic, 'Speak or type', 'Describe what’s wrong in any language, or a mix. Check the transcript and fix mistakes before sending.'],
              [ListChecks, 'Answer one question at a time', 'Big Yes / No, how-long and how-bad buttons. No long forms.'],
              [Share2, 'See urgency and where to go', 'Listen to it read aloud, then share a referral note on WhatsApp or download the PDF.']].map(([I, h, b], i) => {
              const Icon = I as typeof Mic;
              return <li key={h as string} className="rounded-lg border border-line bg-surface p-6"><div className="flex items-center gap-3"><span className="grid h-9 w-9 place-items-center rounded-full bg-ink text-base font-bold text-white">{i + 1}</span><Icon size={24} aria-hidden="true" className="text-brand-800" /></div><h3 className="mt-4 text-xl font-bold">{h as string}</h3><p className="mt-2 text-base leading-relaxed text-ink-2">{b as string}</p></li>;
            })}
          </ol>
          <ul className="mt-6 flex flex-wrap gap-3" aria-label="Urgency levels">
            <li className="inline-flex items-center gap-2 rounded-full border-[1.5px] border-ok-line bg-ok-tint px-4 py-2 text-sm font-bold text-ok-fg"><CircleCheck size={18} aria-hidden="true" />Monitor <span className="font-medium">· lower urgency, care at home</span></li>
            <li className="inline-flex items-center gap-2 rounded-full bg-refer px-4 py-2 text-sm font-bold text-refer-on"><TriangleAlert size={18} aria-hidden="true" />Refer <span className="font-medium">· see a health worker soon</span></li>
            <li className="inline-flex items-center gap-2 rounded-full bg-act px-4 py-2 text-sm font-bold text-white"><OctagonAlert size={18} aria-hidden="true" />Act now <span className="font-medium">· go to a facility now</span></li>
          </ul>
        </Section>

        <Section id="who" eyebrow="For every role" title="What you can do with AidCare" tint>
          <div className="grid gap-5 md:grid-cols-3">
            {[[Stethoscope, 'Health workers', 'Voice triage in your language, a clear urgency level and destination, and a referral note to send ahead.'],
              [ShieldCheck, 'Clinicians', 'See escalated cases first. Review conditions to consider, investigations and alerts, each with its source, and accept or dismiss in one tap.'],
              [UsersRound, 'Admins', 'Invite your team with roles explained in plain words, and see an audit log that cannot be edited.']].map(([I, h, b]) => {
              const Icon = I as typeof Stethoscope;
              return <article key={h as string} className="rounded-lg border border-line bg-canvas p-6"><Icon size={28} aria-hidden="true" className="text-brand-800" /><h3 className="mt-3 text-xl font-bold">{h as string}</h3><p className="mt-2 text-base leading-relaxed text-ink-2">{b as string}</p></article>;
            })}
          </div>
        </Section>

        <Section id="safety" eyebrow="What keeps it safe" title="Honest about what it is">
          <div className="grid items-start gap-8 lg:grid-cols-2">
            <p className="text-lg leading-relaxed text-ink-2">AidCare is decision support. It does not diagnose and it never shows doses. A trained health worker always makes the call.</p>
            <ul className="flex flex-col gap-4">
              {['Safety rules from the Standing Orders check every answer and can only raise urgency, never lower it.',
                'Emergency instructions are fixed text, not AI-generated. The wording is awaiting review by clinicians and native speakers before any pilot.',
                'Every result is marked “AI draft — not yet reviewed” until a clinician accepts it.',
                'Audio is deleted after transcription unless the patient consents.'].map((x) => (
                <li key={x} className="flex gap-3 text-base leading-relaxed"><CircleCheck size={22} aria-hidden="true" className="mt-0.5 shrink-0 text-ok-line" />{x}</li>))}
            </ul>
          </div>
        </Section>

        <Section id="faq" eyebrow="FAQ" title="Questions people ask" tint>
          <div className="grid gap-4 md:grid-cols-2">
            {FAQ.map(([q, a]) => (
              <details key={q} className="group rounded-lg border border-line bg-canvas p-5"><summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 text-lg font-bold">{q}<span aria-hidden="true" className="text-brand-800 group-open:rotate-45">+</span></summary><p className="mt-2 text-base leading-relaxed text-ink-2">{a}</p></details>))}
          </div>
        </Section>

        <section className="px-4 py-16 sm:py-20">
          <div className="mx-auto flex max-w-4xl flex-col items-start gap-6 rounded-[20px] bg-brand-800 p-8 text-white sm:flex-row sm:items-center sm:justify-between sm:p-10">
            <div><h2 className="text-3xl font-extrabold text-white">Bring AidCare to your clinic</h2><p className="mt-2 max-w-md text-lg text-brand-200">Set up your organisation, invite your team and run your first triage in about five minutes.</p></div>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Link href="/signup" className="inline-flex min-h-14 items-center justify-center rounded-md bg-white px-6 text-lg font-bold text-brand-800 hover:bg-brand-50">Sign up your clinic</Link>
              <Link href="/login" className="inline-flex min-h-14 items-center justify-center rounded-md border-[1.5px] border-white/60 px-6 text-lg font-bold text-white hover:bg-white/10">Log in</Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line bg-surface px-4 py-8 text-center text-sm text-muted">© 2026 AidCare. Decision support only, not a diagnosis.</footer>
    </div>
  );
}
