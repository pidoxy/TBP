import Head from 'next/head';
import Link from 'next/link';
import { Phone } from 'lucide-react';
import { GUIDE, type GuideLang } from '@/lib/emergencyGuidance';

const ORDER: GuideLang[] = ['en', 'pcm', 'ha', 'yo', 'ig'];

/** Offline emergency guidance (FR-OFF-03): fully static HTML, every language on one page, no JavaScript needed to read it.
 *  The service worker (public/sw.js) keeps this page available with no connection. */
export default function Emergency() {
  return (
    <div className="min-h-screen bg-canvas px-4 pb-10 pt-4 text-ink">
      <Head><title>Emergency guidance · AidCare</title><meta name="viewport" content="width=device-width, initial-scale=1" /><meta name="robots" content="noindex" /></Head>
      <div className="mx-auto flex max-w-xl flex-col gap-5">
        <header className="flex items-center justify-between"><Link href="/" className="font-semibold text-brand-800">AidCare</Link>
          <a href="tel:112" className="inline-flex min-h-12 items-center gap-2 rounded-md bg-act px-4 text-lg font-semibold text-white"><Phone size={20} aria-hidden="true" />112</a></header>
        <h1 className="text-3xl font-semibold">Emergency guidance</h1>
        <nav aria-label="Language" className="flex flex-wrap gap-2">
          {ORDER.map((l) => <a key={l} href={`#${l}`} className="inline-flex min-h-11 items-center rounded-full border border-line-strong bg-surface px-4 font-semibold text-brand-800">{GUIDE[l].name}</a>)}
        </nav>
        {ORDER.map((l) => { const g = GUIDE[l]; return (
          <section key={l} id={l} lang={l === 'pcm' ? 'en' : l} className="flex scroll-mt-4 flex-col gap-3 rounded-lg border border-line bg-surface p-5">
            <h2 className="text-2xl font-semibold">{g.title} <span className="text-base font-semibold text-muted">· {g.name}</span></h2>
            <h3 className="text-lg font-semibold">{g.signsTitle}</h3>
            <ul className="list-disc space-y-1.5 pl-5 text-lg leading-snug">{g.signs.map((s) => <li key={s}>{s}</li>)}</ul>
            <h3 className="text-lg font-semibold">{g.doTitle}</h3>
            <ol className="list-decimal space-y-1.5 pl-5 text-lg leading-snug">{g.steps.map((s) => <li key={s}>{s}</li>)}</ol>
            <a href="tel:112" className="inline-flex min-h-14 items-center justify-center gap-2 rounded-md bg-act text-lg font-semibold text-white"><Phone size={22} aria-hidden="true" />{g.call}</a>
            <p className="text-sm text-muted">{g.note}{l !== 'en' ? ' · Draft translation, being checked by native speakers.' : ''}</p>
          </section>); })}
      </div>
    </div>
  );
}
