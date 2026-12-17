import Head from 'next/head';
import Link from 'next/link';
import { bullets, Section } from '@/components/core/chat';
import { buttonCls, cx } from '@/components/core/ui';
import { useAuth } from '@/lib/auth';

const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://aidcare.pidoxy.com';
const HOW = ['Say or type what is wrong, in any language', 'Answer a few questions, one at a time', 'See how urgent it is and where to go'];
const SAFETY = ['Danger signs are caught by fixed rules', 'Audio is deleted unless the patient agrees to keep it', 'Emergency guidance works with no signal after your first visit'];

/** The front door, on the create-an-account layout from the file: words at the left, the picture at the right. */
export default function Landing() {
  const { me } = useAuth();
  return (
    <div className="min-h-screen bg-canvas text-ink lg:grid lg:grid-cols-[843fr_597fr]">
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
      <main className="mx-auto flex min-h-screen w-full max-w-[729px] flex-col justify-center px-4 py-12 sm:px-8 lg:mx-0 lg:max-w-[785px] lg:pl-[88px]">
        <h1 className="text-[28px] font-medium leading-tight text-brand-800 sm:text-[32px]">Know how urgent it is, and where to go</h1>
        {!me && <p className="mt-1.5 text-base leading-5 text-ink-2">Already have an account? <Link href="/login" className="text-ink underline">Log in</Link></p>}
        <p className="mt-8 text-base leading-5 text-ink-2">AidCare helps Nigerian community health workers triage safely and refer clearly, in English, Hausa, Yoruba, Igbo and Pidgin. It supports decisions. It does not diagnose.</p>
        <div className="mt-8 flex flex-col gap-10">
          <Section title="How it works"><ul className={bullets}>{HOW.map((s) => <li key={s}>{s}</li>)}</ul></Section>
          <Section title="Safety"><ul className={bullets}>{SAFETY.map((s) => <li key={s}>{s}</li>)}</ul></Section>
        </div>
        <Link href={me ? '/app' : '/signup'} className={cx(buttonCls('primary', 'xl'), 'mt-8 self-start')}>{me ? 'Open AidCare' : 'Sign up your clinic'}</Link>
        <p className="mt-5 text-base leading-7 text-ink-2 [&_a]:text-ink [&_a]:underline">Need help now? <Link href="/triage">Try public triage</Link><br />Is this an emergency? <a href="tel:112">Call 112</a> or read the <Link href="/emergency">emergency guidance</Link><br />Want to practise? <Link href="/chc">Open the training centre</Link></p>
      </main>
      <div aria-hidden="true" className="sticky top-0 hidden h-dvh bg-cover bg-center lg:block" style={{ backgroundImage: 'url(/design/auth.webp)' }} />
    </div>
  );
}
