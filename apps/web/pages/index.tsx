import Head from 'next/head';
import Link from 'next/link';
import {
  Activity, ArrowRight, BookOpenCheck, Building2, CheckCircle2, CircleCheck, ClipboardCheck,
  ClipboardList, FileText, Gamepad2, HeartPulse, Hospital, Languages, ListChecks, LockKeyhole,
  Mic, PhoneCall, ShieldCheck, Sparkles, Stethoscope, TriangleAlert, UserRound, UsersRound,
} from 'lucide-react';
import { Logo } from '@/components/core/AppShell';
import { useAuth } from '@/lib/auth';
import { cx } from '@/components/core/ui';

const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://aidcare.pidoxy.com';

const FAQ = [
  ['Who is AidCare for?', 'AidCare Core is for community health workers, CHEWs, CHOs, clinicians who supervise cases, and clinic teams that need safer triage and clearer referrals.'],
  ['Is it a diagnosis?', 'No. AidCare is decision support. It estimates urgency, suggests where to send the patient, and cites guidance. A trained health worker remains responsible for care.'],
  ['What are the two modes?', 'Triage mode supports CHWs with urgent next-step decisions. Clinical support mode helps clinicians review escalated cases, alerts, investigations to consider, and source-backed notes.'],
  ['Does it work in Nigerian languages?', 'The interface and triage flow support English, Hausa, Yoruba, Igbo, and Nigerian Pidgin. Non-English copy is visibly marked as draft until reviewed by native speakers.'],
  ['What is the Lagos Life version?', 'The Lagos Life Community Health Centre is a fictional training mini game. It teaches danger signs and referral thinking, but it is not the clinical app and not medical care.'],
  ['Does it work offline?', 'AI triage needs a connection. Emergency guidance in all five languages is saved on your phone after your first visit and works with no signal. You can also register patients with no signal; they are sent when you are back online.'],
] as const;

const MODES = [
  {
    icon: ClipboardList,
    title: 'CHW triage mode',
    tag: 'Community health worker',
    body: 'One question at a time, in the patient’s language. AidCare highlights red flags, urgency, where to go, and a referral note.',
    points: ['Built around Nigeria’s National Standing Orders', 'Voice or text input', 'Urgency can be raised by safety rules'],
  },
  {
    icon: Stethoscope,
    title: 'Clinical support mode',
    tag: 'Clinician',
    body: 'Clinicians can review escalated cases, see source-backed alerts, suggested investigations, and medication considerations marked as information only.',
    points: ['Accept, dismiss, or flag AI draft output', 'See patient history and documents', 'Generate reports and referral notes'],
  },
] as const;

const WORKFLOW = [
  [Mic, 'Capture the story', 'Speak or type symptoms in English, Hausa, Yoruba, Igbo, Pidgin, or mixed language. Review the transcript before sending.'],
  [ListChecks, 'Ask only what matters', 'The consultation advances with guided follow-up questions and large answer controls for low-literacy, mobile-first use.'],
  [Hospital, 'Choose the safe next step', 'AidCare returns urgency, warning signs, where to go, actions, and a source line. Emergency text is fixed and conservative.'],
  [FileText, 'Hand off clearly', 'Create a PDF report or WhatsApp-ready referral note so the receiving clinician gets the patient story quickly.'],
] as const;

const TRUST = [
  [BookOpenCheck, 'Standing Orders grounded', 'Triage is designed around Nigerian community health practice and the National Standing Orders workflow.'],
  [ShieldCheck, 'Safety-first output', 'Rules can raise urgency and emergency guidance is not left to free-form generation.'],
  [LockKeyhole, 'Privacy-conscious by design', 'No tokens in URLs, cookie sessions, audit logs, and audio deletion after transcription unless consent is recorded.'],
  [Languages, 'Language transparency', 'Draft translations are marked. English remains available for review and clinical handoff.'],
] as const;

const METRICS = [
  ['2', 'clinical modes'],
  ['5', 'languages'],
  ['NSO', 'grounded workflow'],
  ['0', 'diagnosis claims'],
] as const;

function Section({ id, eyebrow, title, children, tint = false }: { id?: string; eyebrow: string; title: string; children: React.ReactNode; tint?: boolean }) {
  return (
    <section id={id} className={cx('scroll-mt-16 border-b border-line px-5 py-12 md:px-8 md:py-16', tint ? 'bg-subtle' : 'bg-surface')}>
      <div className="mx-auto max-w-[1440px]">
        <p className="text-sm font-semibold uppercase tracking-wider text-accent">{eyebrow}</p>
        <h2 className="mt-2 max-w-3xl text-3xl font-semibold leading-tight text-ink sm:text-[32px]">{title}</h2>
        <div className="mt-8">{children}</div>
      </div>
    </section>
  );
}

function ProductPreview() {
  return <div className="mx-auto w-full max-w-[390px] border border-line bg-surface" aria-label="Example consultation dashboard">
    <div className="flex items-center justify-between border-b border-line px-5 py-3"><span className="text-[22px] font-bold leading-8 text-brand-800">AidCare</span><span className="text-sm text-muted">Example screen</span></div>
    <div className="flex flex-col gap-4 px-5 py-6">
      <h2 className="text-2xl font-semibold leading-8">Good morning, Grace</h2>
      <p className="text-sm text-muted">Community health worker · Demo PHC</p>
      <div className="flex min-h-12 items-center justify-center rounded-md border border-brand-800 bg-brand-800 px-4 py-3 font-semibold text-white">Start consultation</div>
      <div className="flex flex-col gap-2 border-b border-line py-4"><h3 className="font-semibold">Awaiting attention · 2</h3><p>One case is waiting for clinician review. One visit is saved on this device.</p></div>
      <div className="flex flex-col gap-2 border-b border-line py-4"><h3 className="font-semibold">Amina Yusuf</h3><p>AC-0142 · Today, 09:24<br />Consultation active · DRAFT</p></div>
      <div className="flex min-h-12 items-center justify-center rounded-md border border-line px-4 py-3 font-semibold text-brand-800">Resume consultation</div>
      <div className="flex flex-col gap-2 border-b border-line py-4"><h3 className="font-semibold">Recent work</h3><p>No completed consultations today.</p></div>
    </div>
    <p className="bg-subtle px-5 py-4 text-sm text-muted">Synthetic example · Not a real patient</p>
  </div>;
}

function SurfaceCard({ icon: Icon, title, body, tone }: { icon: typeof Building2; title: string; body: string; tone: 'core' | 'public' | 'game' }) {
  const tones = {
    core: 'bg-brand-50 text-brand-800',
    public: 'bg-info-bg text-info-fg',
    game: 'bg-refer-tint text-refer-fg',
  }[tone];
  return (
    <article className="border-t border-line py-6   ">
      <span className={cx('grid h-12 w-12 place-items-center rounded-md', tones)}><Icon size={26} aria-hidden="true" /></span>
      <h3 className="mt-4 text-xl font-semibold">{title}</h3>
      <p className="mt-2 text-base leading-relaxed text-ink-2">{body}</p>
    </article>
  );
}

function ModeCard({ icon: Icon, title, tag, body, points, index }: typeof MODES[number] & { index: number }) {
  return (
    <article className="relative border-t border-line py-6 ">

      <div className="relative flex items-start gap-4">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-md bg-brand-800 text-white"><Icon size={25} aria-hidden="true" /></span>
        <div><p className="text-sm font-semibold uppercase tracking-wide text-accent">{tag}</p><h3 className="text-2xl font-semibold">{title}</h3></div>
      </div>
      <p className="relative mt-4 text-base leading-relaxed text-ink-2">{body}</p>
      <ul className="relative mt-4 flex flex-col gap-2">
        {points.map((p) => <li key={p} className="flex gap-2 text-[15px] text-ink-2"><CircleCheck size={18} className="mt-0.5 shrink-0 text-ok-line" aria-hidden="true" />{p}</li>)}
      </ul>
    </article>
  );
}

function MetricRail() {
  return (
    <div className="mt-7 grid max-w-xl grid-cols-2 gap-4 sm:grid-cols-4">
      {METRICS.map(([value, label]) => (
        <div key={label} className="border-t border-line bg-surface py-3">
          <p className="text-xl font-semibold text-brand-800">{value}</p>
          <p className="mt-1 text-sm font-semibold uppercase tracking-wide text-muted">{label}</p>
        </div>
      ))}
    </div>
  );
}

export default function Landing() {
  const { me } = useAuth();
  const primaryHref = me ? '/app' : '/signup';
  const primaryLabel = me ? 'Open AidCare' : 'Sign up your clinic';
  return (
    <div className="bg-canvas text-ink">
      <Head>
        <title>AidCare — know how urgent it is, and where to go</title>
        <meta name="description" content="AidCare is a clinical decision-support app for Nigerian community health workers and clinicians, grounded in National Standing Orders. Triage, referral notes, public triage, and Lagos Life training." />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="canonical" href={SITE} />
        <meta property="og:type" content="website" />
        <meta property="og:title" content="AidCare — clinical triage support for Nigerian health workers" />
        <meta property="og:description" content="CHW triage and clinician support based on Nigeria’s National Standing Orders. Decision support only, not a diagnosis." />
        <meta property="og:url" content={SITE} />
        <meta property="og:image" content="/logo.svg" />
        <meta name="twitter:card" content="summary" />
      </Head>

      <header className="sticky top-0 z-30 border-b border-line bg-surface">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center gap-3 px-5 md:px-8">
          <Link href="/" aria-label="AidCare"><Logo /></Link>
          <nav aria-label="Sections" className="ml-3 hidden gap-1 md:flex">
            {[['#product', 'Product'], ['#modes', 'Modes'], ['#safety', 'Safety'], ['#training', 'Lagos Life'], ['#faq', 'FAQ']].map(([h, l]) => (
              <a key={h} href={h} className="inline-flex min-h-11 items-center rounded-md px-3 text-[15px] font-semibold text-ink-2 hover:bg-canvas">{l}</a>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            {!me && <Link href="/login" className="inline-flex min-h-11 items-center rounded-md px-3 text-[15px] font-semibold text-ink hover:bg-canvas">Log in</Link>}
            <Link href={primaryHref} className="inline-flex min-h-11 items-center rounded-md bg-brand-800 px-4 text-[15px] font-semibold text-white hover:bg-brand-700">{primaryLabel}</Link>
          </div>
        </div>
      </header>

      <main>
        <section className="relative overflow-hidden border-b border-line bg-surface px-5 py-12 md:px-8 md:py-16">
          <div className="mx-auto grid max-w-[1440px] items-center gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,460px)]">
            <div>
              <p className="inline-flex items-center gap-2 rounded-md border border-line bg-surface px-3 py-1.5 text-sm font-semibold text-accent"><Languages size={14} aria-hidden="true" />English · Hausa · Yoruba · Igbo · Pidgin</p>
              <h1 className="mt-5 max-w-3xl text-[32px] font-semibold leading-10 text-ink">
                Know how urgent it is, and where to go
              </h1>
              <p className="mt-5 max-w-2xl text-lg leading-relaxed text-ink-2">AidCare supports Nigerian community health workers with safer triage, clearer referrals, and clinician review. It is decision support, not diagnosis.</p>
              <div className="mt-7 flex flex-col gap-3 sm:flex-row">
                <Link href={primaryHref} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-md bg-brand-800 px-6 text-lg font-semibold text-white hover:bg-brand-700">{primaryLabel}<ArrowRight size={20} aria-hidden="true" /></Link>
                <Link href="/triage" className="inline-flex min-h-12 items-center justify-center rounded-md border border-line-strong bg-surface px-6 text-lg font-semibold text-brand-800 hover:bg-brand-50">Try public triage</Link>
              </div>
              <div className="mt-5 flex flex-wrap gap-3 text-sm font-semibold text-ink-2">
                {['CHW triage mode', 'Clinical support mode', 'Public triage + training'].map((x) => <div key={x} className="flex items-center gap-2"><CircleCheck size={18} className="text-ok-line" aria-hidden="true" />{x}</div>)}
              </div>
              <MetricRail />
            </div>
            <div>
              <ProductPreview />
            </div>
          </div>
        </section>

        <Section id="product" eyebrow="What AidCare is" title="One product, multiple safe surfaces" tint>
          <div className="grid gap-5 md:grid-cols-3">
            <SurfaceCard icon={Building2} tone="core" title="AidCare Core" body="The authenticated clinical app for clinics and organisations: patients, documents, consultations, reports, team roles, and audit log." />
            <SurfaceCard icon={PhoneCall} tone="public" title="Public triage" body="A no-account safety entry point for people who need plain-language urgency guidance and emergency direction." />
            <SurfaceCard icon={Gamepad2} tone="game" title="Lagos Life training" body="A fictional Community Health Centre mini game that teaches danger signs and referral thinking without collecting real health data." />
          </div>
        </Section>

        <Section id="modes" eyebrow="Core modes" title="Built around the original two-mode clinical setup">
          <div className="grid gap-5 lg:grid-cols-2">
            {MODES.map((mode, index) => <ModeCard key={mode.title} {...mode} index={index} />)}
          </div>
        </Section>

        <Section eyebrow="Workflow" title="From symptom story to safe referral in a few guided steps" tint>
          <ol className="grid gap-5 md:grid-cols-2 lg:grid-cols-4">
            {WORKFLOW.map(([I, h, b], i) => {
              const Icon = I as typeof Mic;
              return <li key={h as string} className="border-t border-line py-5"><div className="flex items-center gap-3"><span className="grid h-9 w-9 place-items-center rounded-md bg-ink text-base font-semibold text-white">{i + 1}</span><Icon size={24} aria-hidden="true" className="text-brand-800" /></div><h3 className="mt-4 text-lg font-semibold">{h as string}</h3><p className="mt-2 text-[15px] leading-relaxed text-ink-2">{b as string}</p></li>;
            })}
          </ol>
        </Section>

        <Section id="safety" eyebrow="Safety model" title="Conservative by design, transparent by default">
          <div className="grid gap-5 md:grid-cols-2">
            {TRUST.map(([I, h, b]) => {
              const Icon = I as typeof BookOpenCheck;
              return <article key={h as string} className="flex gap-4 border-t border-line py-5"><span className="grid h-11 w-11 shrink-0 place-items-center rounded-md bg-ok-tint text-ok-fg"><Icon size={23} aria-hidden="true" /></span><div><h3 className="text-lg font-semibold">{h as string}</h3><p className="mt-1 text-base leading-relaxed text-ink-2">{b as string}</p></div></article>;
            })}
          </div>
          <div className="mt-6 rounded-lg border border-act/30 bg-act-tint p-5 text-act-fg">
            <h3 className="flex items-center gap-2 text-lg font-semibold"><TriangleAlert size={22} aria-hidden="true" />What AidCare does not do</h3>
            <p className="mt-2 text-base leading-relaxed">AidCare does not diagnose, prescribe, replace clinical judgement, or claim official endorsement. It helps trained teams apply triage guidance more consistently and document handoff clearly.</p>
          </div>
        </Section>

        <Section id="training" eyebrow="Traction surface" title="Lagos Life turns triage literacy into a lightweight training loop" tint>
          <div className="grid items-center gap-8 lg:grid-cols-[minmax(0,.85fr)_minmax(0,1.15fr)]">
            <div className="rounded-lg border border-line bg-canvas p-6 ">
              <Gamepad2 size={34} className="text-accent" aria-hidden="true" />
              <h3 className="mt-4 text-2xl font-semibold">AidCare Community Health Centre</h3>
              <p className="mt-3 text-base leading-relaxed text-ink-2">Inside Lagos Life, players practice with fictional cases: home care, health centre visit, or urgent referral. It teaches danger signs and points real symptoms back to public triage or emergency care.</p>
              <Link href="/chc" className="mt-5 inline-flex min-h-12 items-center justify-center rounded-md border border-line-strong bg-surface px-4 font-semibold text-brand-800 hover:bg-brand-50">Preview training game</Link>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              {['Fictional cases only', 'No real health data', 'Links back to real triage'].map((x) => <div key={x} className="border-t border-line py-5 text-center text-base font-semibold text-ink">{x}</div>)}
            </div>
          </div>
        </Section>

        <Section id="who" eyebrow="Teams" title="For pilots, clinics, programmes, and reviewers">
          <div className="grid gap-5 md:grid-cols-3">
            {[
              [UserRound, 'Health workers', 'Use the app at the point of care and produce a clear referral note.'],
              [UsersRound, 'Programme leads', 'Track aggregate language, urgency, and usage patterns without exposing patient-level details.'],
              [Sparkles, 'Reviewers', 'Flag outputs, review translations, and turn corrections into evaluation cases.'],
            ].map(([I, h, b]) => {
              const Icon = I as typeof UserRound;
              return <article key={h as string} className="border-t border-line py-6"><Icon size={28} aria-hidden="true" className="text-brand-800" /><h3 className="mt-3 text-xl font-semibold">{h as string}</h3><p className="mt-2 text-base leading-relaxed text-ink-2">{b as string}</p></article>;
            })}
          </div>
        </Section>

        <Section id="faq" eyebrow="FAQ" title="Questions people ask" tint>
          <div className="grid gap-4 md:grid-cols-2">
            {FAQ.map(([q, a]) => (
              <details key={q} className="group border-t border-line py-5"><summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 text-lg font-semibold">{q}<span aria-hidden="true" className="text-brand-800 group-open:rotate-45">+</span></summary><p className="mt-2 text-base leading-relaxed text-ink-2">{a}</p></details>
            ))}
          </div>
        </Section>

        <section className="px-4 py-16 sm:py-20">
          <div className="mx-auto flex max-w-4xl flex-col items-start gap-6 border-t border-line bg-surface py-8 text-ink sm:flex-row sm:items-center sm:justify-between sm:p-10">
            <div><h2 className="text-[32px] font-semibold text-ink">Set up the core app properly</h2><p className="mt-2 max-w-md text-lg text-muted">Create an organisation, invite your team, add a patient, and run the two-mode workflow.</p></div>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Link href={primaryHref} className="inline-flex min-h-12 items-center justify-center rounded-md bg-brand-800 px-6 text-base font-semibold text-white hover:bg-brand-700">{primaryLabel}</Link>
              <Link href="/triage" className="inline-flex min-h-12 items-center justify-center rounded-md border border-line px-6 text-base font-semibold text-brand-800 hover:bg-subtle">Try public triage</Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line bg-surface px-4 py-8 text-center text-sm text-muted">© 2026 AidCare. Decision support only, not a diagnosis.</footer>
    </div>
  );
}
