import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, Menu, MessagesSquare, ScrollText, ShieldCheck, Users, UsersRound } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { UI_LANGS, isDraft, type UiLang } from '@/lib/i18n';
import { useLang, useT } from '@/lib/lang';
import { cx, Spinner } from './ui';

export function Splash() { return <div className="flex min-h-screen items-center justify-center text-brand-800"><Spinner /></div>; }

export const initials = (first?: string, last?: string) => `${(first ?? '').trim().charAt(0)}${(last ?? '').trim().charAt(0)}`.toUpperCase() || '?';

export function Logo({ className }: { className?: string }) {
  const t = useT();
  return (
    <span className={cx('inline-flex items-center gap-2 font-extrabold text-brand-800', className)}>
      <span aria-hidden="true" className="grid h-8 w-8 place-items-center rounded-md bg-brand-800 text-lg text-white">A</span>
      <span className="text-lg">{t('app.name')}</span>
    </span>
  );
}

/** Avatar menu: language, who you are, sign out, and the standing disclaimer (moved out of a permanent footer). */
function AvatarMenu() {
  const { t, lang, setLang } = useLang(); const { me, signOut } = useAuth(); const router = useRouter();
  const [open, setOpen] = useState(false); const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDoc); document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onKey); };
  }, [open]);
  const ini = initials(me?.user.firstName, me?.user.lastName);
  return (
    <div ref={ref} className="relative flex items-center gap-2">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open} className="inline-flex h-11 items-center rounded-md border-[1.5px] border-line-strong bg-surface px-3 text-sm font-bold text-ink">{lang.toUpperCase()}</button>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-label={t('menu.account')} aria-haspopup="menu" aria-expanded={open} className="grid h-11 w-11 place-items-center rounded-full bg-brand-800 text-sm font-bold text-white">{ini}</button>
      {open && (
        <div role="menu" className="absolute right-0 top-[calc(100%+8px)] z-50 w-72 rounded-lg border border-line bg-surface p-3 shadow-[0_8px_30px_rgba(35,33,54,.18)]">
          <div className="border-b border-line px-1 pb-3">
            <div className="font-bold text-ink">{me?.user.firstName} {me?.user.lastName}</div>
            <div className="text-sm text-muted">{me?.organization?.name} · {t(`role.${me?.user.role ?? 'CHW'}` as never)}</div>
          </div>
          <div className="py-2">
            <div className="px-1 pb-1 text-sm font-semibold text-muted">{t('menu.language')}</div>
            {UI_LANGS.map((l) => (
              <button key={l.code} role="menuitemradio" aria-checked={lang === l.code} type="button" onClick={() => { setLang(l.code as UiLang); setOpen(false); }}
                className={cx('flex min-h-11 w-full items-center justify-between rounded-md px-2 text-left text-base', lang === l.code ? 'bg-brand-50 font-bold text-brand-800' : 'text-ink hover:bg-canvas')}>
                <span>{l.label}{isDraft(l.code) && <span className="ml-2 rounded-full bg-draft-bg px-2 py-0.5 text-xs font-semibold text-draft-fg">draft</span>}</span>
                {lang === l.code && <Check size={18} aria-hidden="true" />}
              </button>
            ))}
          </div>
          <button type="button" role="menuitem" onClick={async () => { await signOut(); await router.replace('/login'); }} className="mt-1 flex min-h-11 w-full items-center rounded-md px-2 text-left font-semibold text-act-fg hover:bg-act-tint">{t('nav.signout')}</button>
          <p className="mt-2 border-t border-line px-1 pt-2 text-sm leading-snug text-muted">{t('disclaimer.footer')}</p>
        </div>
      )}
    </div>
  );
}

export function DraftBanner() {
  const { lang, setLang, t } = useLang();
  if (!isDraft(lang)) return null;
  return (
    <div role="note" className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-draft-bg px-4 py-2 text-sm text-draft-fg">
      <span>{t('draft.banner')}</span>
      <button type="button" onClick={() => setLang('en')} className="min-h-9 font-bold underline">{t('draft.showEnglish')}</button>
    </div>
  );
}

export function AppShell({ title, children, wide }: { title: string; children: ReactNode; wide?: boolean }) {
  const { t } = useLang(); const { me } = useAuth(); const router = useRouter();
  const isAdmin = me?.user.role === 'ORG_ADMIN';
  const nav = [
    { href: '/app', label: t('nav.patients'), icon: Users, show: true },
    { href: '/app/consultations', label: t('nav.consultations'), icon: MessagesSquare, show: !!me && !isAdmin },
    { href: '/admin/users', label: t('nav.team'), icon: UsersRound, show: isAdmin },
    { href: '/admin/audit', label: t('nav.audit'), icon: ScrollText, show: isAdmin },
  ].filter((n) => n.show);
  const active = (h: string) => (h === '/app' ? router.pathname === '/app' || router.pathname.startsWith('/app/patients') : router.pathname.startsWith(h));
  return (
    <div className="flex min-h-screen flex-col bg-canvas text-ink">
      <Head><title>{`${title} · ${t('app.name')}`}</title><meta name="viewport" content="width=device-width, initial-scale=1" /></Head>
      <header className="sticky top-0 z-30 border-b border-line bg-surface">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-4">
          <Link href="/app" aria-label={t('app.name')}><Logo /></Link>
          <nav aria-label="Main" className="ml-4 hidden flex-1 gap-1 sm:flex">
            {nav.map((n) => (
              <Link key={n.href} href={n.href} aria-current={active(n.href) ? 'page' : undefined}
                className={cx('inline-flex min-h-11 items-center rounded-md px-3 text-[15px] font-semibold', active(n.href) ? 'bg-brand-50 text-brand-800' : 'text-ink-2 hover:bg-canvas')}>{n.label}</Link>
            ))}
          </nav>
          <div className="ml-auto sm:ml-0"><AvatarMenu /></div>
        </div>
      </header>
      <DraftBanner />
      <main className={cx('mx-auto w-full flex-1 px-4 py-6 pb-24 sm:pb-8', wide ? 'max-w-6xl' : 'max-w-4xl')}>{children}</main>
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 grid border-t border-line bg-surface sm:hidden" style={{ gridTemplateColumns: `repeat(${nav.length + 1}, minmax(0, 1fr))` }}>
        {nav.map((n) => {
          const I = n.icon;
          return (
            <Link key={n.href} href={n.href} aria-current={active(n.href) ? 'page' : undefined} className={cx('flex min-h-16 flex-col items-center justify-center gap-0.5 text-[13px] font-semibold', active(n.href) ? 'text-brand-800' : 'text-ink-2')}>
              <span className={cx('grid h-8 w-14 place-items-center rounded-full', active(n.href) && 'bg-brand-50')}><I size={22} aria-hidden="true" /></span>{n.label}
            </Link>
          );
        })}
        <button type="button" onClick={() => document.querySelector<HTMLButtonElement>('button[aria-label][aria-haspopup="menu"]')?.click()} className="flex min-h-16 flex-col items-center justify-center gap-0.5 text-[13px] font-semibold text-ink-2">
          <span className="grid h-8 w-14 place-items-center rounded-full"><Menu size={22} aria-hidden="true" /></span>{t('nav.more')}
        </button>
      </nav>
    </div>
  );
}

function LanguageChips() {
  const { lang, setLang } = useLang();
  return (
    <div role="radiogroup" aria-label="Language" className="flex gap-2 overflow-x-auto px-1 py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {UI_LANGS.map((l) => (
        <button key={l.code} type="button" role="radio" aria-checked={lang === l.code} onClick={() => setLang(l.code)}
          className={cx('min-h-11 shrink-0 rounded-full border-[1.5px] px-4 text-[15px] font-semibold', lang === l.code ? 'border-brand-800 bg-brand-800 text-white' : 'border-line-strong bg-surface text-ink')}>
          {l.label.replace('Nigerian ', '')}{isDraft(l.code) && lang !== l.code && <span className="ml-1 text-xs font-medium text-muted">draft</span>}
        </button>
      ))}
    </div>
  );
}

export function AuthLayout({ title, children, footer }: { title: string; children: ReactNode; footer?: ReactNode }) {
  const t = useT();
  return (
    <div className="grid min-h-screen grid-cols-[minmax(0,1fr)] bg-canvas text-ink lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <Head><title>{`${title} · ${t('app.name')}`}</title><meta name="viewport" content="width=device-width, initial-scale=1" /></Head>
      <aside className="relative hidden flex-col justify-between bg-brand-800 p-12 text-white lg:flex">
        <Link href="/" className="inline-flex items-center gap-2 text-2xl font-extrabold"><span aria-hidden="true" className="grid h-10 w-10 place-items-center rounded-md bg-white text-xl text-brand-800">A</span>{t('app.name')}</Link>
        <div className="max-w-md">
          <p className="text-4xl font-extrabold leading-tight text-white">{t('auth.hero')}</p>
          <p className="mt-4 flex items-center gap-2 text-lg text-brand-200"><ShieldCheck size={22} aria-hidden="true" />{t('auth.heroSub')}</p>
        </div>
        <p className="max-w-md text-sm text-brand-200">{t('disclaimer.footer')}</p>
      </aside>
      <div className="flex min-w-0 flex-col px-4 py-6 sm:px-10">
        <LanguageChips />
        <DraftBanner />
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-8">
          <Link href="/" className="mb-6 lg:hidden"><Logo className="text-2xl" /></Link>
          <p className="mb-6 text-base text-ink-2 lg:hidden">{t('auth.tagline')}</p>
          <div className="rounded-lg border border-line bg-surface p-6 shadow-[0_1px_2px_rgba(35,33,54,.06)]">
            <h1 className="mb-5 text-2xl font-bold text-ink">{title}</h1>
            {children}
          </div>
          {footer && <div className="mt-4 text-center text-[15px] text-ink-2 [&_a]:font-semibold [&_a]:text-brand-800 [&_a]:underline">{footer}</div>}
          <p className="mt-8 text-center text-sm text-muted lg:hidden">{t('disclaimer.footer')}</p>
        </div>
      </div>
    </div>
  );
}
