import { capsCls, FocusPage } from '@/components/core/FocusPage';
import { bullets, Section } from '@/components/core/chat';
import { GUIDE, type GuideLang } from '@/lib/emergencyGuidance';

const ORDER: GuideLang[] = ['en', 'pcm', 'ha', 'yo', 'ig'];

/** Offline emergency guidance (FR-OFF-03): fully static HTML, every language on one page, no JavaScript needed to read it.
 *  The service worker (public/sw.js) keeps this page available with no connection. */
export default function Emergency() {
  return (
    <FocusPage title="Emergency guidance" noindex text="Guidance only, not a diagnosis.">
      <a href="tel:112" className={capsCls}>Call 112</a>
      <nav aria-label="Language" className="flex flex-wrap justify-center gap-x-4 text-sm">
        {ORDER.map((l) => <a key={l} href={`#${l}`} className="inline-flex min-h-11 items-center text-ink underline">{GUIDE[l].name}</a>)}
      </nav>
      {ORDER.map((l) => { const g = GUIDE[l]; return (
        <section key={l} id={l} lang={l === 'pcm' ? 'en' : l} className="flex scroll-mt-4 flex-col gap-10 pt-6">
          <h2 className="text-center text-2xl font-medium leading-8 text-title">{l === 'en' ? g.name : g.title}</h2>
          <Section as="h3" title={g.signsTitle}><ul className={bullets}>{g.signs.map((s) => <li key={s}>{s}</li>)}</ul></Section>
          <Section as="h3" title={g.doTitle}><ol className="list-decimal space-y-3 pl-[26px] text-base leading-5">{g.steps.map((s) => <li key={s}>{s}</li>)}</ol></Section>
          <a href="tel:112" className={capsCls}>{g.call}</a>
          <p className="-mt-4 text-center text-sm text-muted">{g.note}{l !== 'en' ? ' · Draft translation, being checked by native speakers.' : ''}</p>
        </section>); })}
    </FocusPage>
  );
}
