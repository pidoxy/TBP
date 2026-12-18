import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CloudOff, Menu, RefreshCw, X } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { UI_LANGS, isDraft } from '@/lib/i18n';
import { ALL_LANGUAGES } from '@/lib/languages';
import { useLang, useT } from '@/lib/lang';
import { useOfflineQueue } from '@/lib/offline/useOfflineQueue';
import { Logo } from './brand';
import { EditIcon } from './icons';
import { Sidebar } from './Sidebar';
import { cx, Spinner } from './ui';

export { Logo } from './brand';

export function Splash() { return <div className="flex min-h-screen items-center justify-center text-brand-800"><Spinner /></div>; }

/** Sync status (FR-OFF-01/02): hidden while online with nothing waiting; otherwise a plain link to the Sync page.
 *  Mounting it also replays the offline queue when the app opens and whenever the device comes back online. */
function SyncStatus() {
  const t = useT(); const { online, pending, failed } = useOfflineQueue();
  const waiting = pending.length + failed.length;
  if (online && waiting === 0) return null;
  const Icon = online ? RefreshCw : CloudOff;
  return (
    <Link href="/app/sync" className="flex min-h-11 shrink-0 items-center justify-center gap-2 bg-brand-50 px-4 text-sm text-ink">
      <Icon size={16} aria-hidden="true" /><span>{online ? t('sync.pendingBanner', { n: waiting }) : waiting ? `${t('sync.offlineShort')} · ${waiting}` : t('sync.offlineShort')}</span>
    </Link>
  );
}

export function DraftBanner() {
  const { lang, setLang, t } = useLang();
  if (!isDraft(lang)) return null;
  return (
    <div role="note" className="flex shrink-0 flex-wrap items-center justify-center gap-x-3 gap-y-1 px-4 py-1 text-sm text-muted">
      <span>{t('draft.banner')}</span>
      <button type="button" onClick={() => setLang('en')} className="min-h-9 text-ink underline">{t('draft.showEnglish')}</button>
    </div>
  );
}

/** Phones: the same sidebar as a drawer. Focus moves in, Escape or the dimmed area closes it, and focus returns to the menu button. */
function Drawer({ onClose }: { onClose(): void }) {
  const t = useT(); const close = useRef<HTMLButtonElement>(null); const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null; close.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key !== 'Tab' || !box.current) return;
      const f = [...box.current.querySelectorAll<HTMLElement>('a[href],button,input')]; const first = f[0]; const last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
    };
    document.addEventListener('keydown', onKey); document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; back?.focus(); };
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 bg-ink/40 lg:hidden" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} role="dialog" aria-modal="true" aria-label={t('side.menu')} className="relative h-full w-[282px]">
        <button ref={close} type="button" onClick={onClose} aria-label={t('common.close')} className="sr-only focus-visible:not-sr-only focus-visible:absolute focus-visible:right-2 focus-visible:top-6 focus-visible:z-10 focus-visible:grid focus-visible:h-11 focus-visible:w-11 focus-visible:place-items-center"><X size={22} aria-hidden="true" /></button>
        <Sidebar onNavigate={onClose} idPrefix="drawer" />
      </div>
    </div>
  );
}

/** Frame for every signed-in page: the sidebar from 1024 px up; below that a bar with the menu, the wordmark and the new-record pen. The page
 *  fills the height itself (see ChatPage). */
export function AppShell({ title, children }: { title: string; children: ReactNode }) {
  const { t } = useLang(); const { me, can } = useAuth(); const router = useRouter(); const [drawer, setDrawer] = useState(false);
  useEffect(() => { setDrawer(false); }, [router.asPath]);
  return (
    <div className="flex h-dvh bg-canvas text-ink">
      <Head><title>{`${title} · ${t('app.name')}`}</title><meta name="viewport" content="width=device-width, initial-scale=1" /></Head>
      <aside className="hidden h-dvh w-[282px] shrink-0 border-r border-line lg:block"><Sidebar /></aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="z-30 flex h-16 shrink-0 items-center justify-between border-b border-line bg-surface px-2 lg:hidden">
          <button type="button" onClick={() => setDrawer(true)} aria-label={t('side.menu')} aria-haspopup="dialog" aria-expanded={drawer} className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-ink"><Menu size={24} strokeWidth={1.75} aria-hidden="true" /></button>
          <Link href="/app" aria-label={t('app.name')}><Logo /></Link>
          {can('patients.create') ? <Link href="/app?new=1" aria-label={t('patients.new')} className="grid h-11 w-11 place-items-center text-black"><EditIcon /></Link> : <span className="w-11" />}
        </header>
        {me && <SyncStatus />}
        <DraftBanner />
        <main className="relative flex min-h-0 flex-1 flex-col">{children}</main>
      </div>
      {drawer && <Drawer onClose={() => setDrawer(false)} />}
    </div>
  );
}

function LanguagePicker() {
  const { lang, setLang, t } = useLang();
  if (!ALL_LANGUAGES) return null;   // English-only for now
  return (
    <label className="flex min-w-0 items-center gap-2 text-sm text-muted"><span>{t('menu.language')}</span>
      <select value={lang} onChange={(e) => setLang(e.target.value as typeof lang)} className="min-h-11 min-w-0 rounded-md border border-line-strong bg-surface px-3 text-sm text-ink-2">
        {UI_LANGS.map((l) => <option key={l.code} value={l.code}>{l.label}{isDraft(l.code) ? ' (draft)' : ''}</option>)}
      </select>
    </label>
  );
}

/** Account pages from the file. `split` is create-an-account, with the title at the left and the picture on the right; otherwise it is the log-in
 *  column. The password pages use FocusPage. */
export function AuthLayout({ title, children, footer, sub, split }: { title: string; children: ReactNode; footer?: ReactNode; sub?: ReactNode; split?: boolean }) {
  const t = useT();
  return (
    <div className={cx('min-h-screen bg-canvas text-ink', split && 'lg:grid lg:grid-cols-[843fr_597fr]')}>
      <Head><title>{`${title} · ${t('app.name')}`}</title><meta name="viewport" content="width=device-width, initial-scale=1" /></Head>
      <div className="flex min-h-screen min-w-0 flex-col">
        <DraftBanner />
        <main className={cx('flex w-full flex-1 flex-col justify-center px-4 py-12', split ? 'mx-auto max-w-[729px] sm:px-8 lg:mx-0 lg:max-w-[785px] lg:pl-[88px]' : 'mx-auto max-w-[612px]')}>
          <h1 className="text-[28px] font-medium leading-tight text-brand-800 sm:text-[32px]">{title}</h1>
          {sub && <div className="mt-1.5 text-base leading-5 text-ink-2 [&_a]:text-ink [&_a]:underline">{sub}</div>}
          <div className="mt-8">{children}</div>
          {footer && <div className={cx('mt-5 text-base [&_a]:text-ink [&_a]:underline', split ? 'text-ink-2' : 'text-center text-muted [&_a]:font-medium')}>{footer}</div>}
          <div className={cx('mt-10 flex flex-col gap-3 text-sm text-muted', !split && 'items-center text-center')}><p>{t('disclaimer.footer')}</p><LanguagePicker /></div>
        </main>
      </div>
      {split && <div aria-hidden="true" className="sticky top-0 hidden h-dvh bg-cover bg-center lg:block" style={{ backgroundImage: 'url(/design/auth.webp)' }} />}
    </div>
  );
}
