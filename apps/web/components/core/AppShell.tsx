import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import type { ReactNode } from 'react';
import { useAuth } from '@/lib/auth';
import { useLang, useT } from '@/lib/lang';
import { isDraft } from '@/lib/i18n';
import { LanguageSwitcher } from './LanguageSwitcher';
import { Button, Spinner } from './ui';

export function Splash() { return <div className="flex min-h-screen items-center justify-center text-emerald-800"><Spinner /></div>; }

export function AppShell({ title, children, wide }: { title: string; children: ReactNode; wide?: boolean }) {
  const { t, lang } = useLang();
  const { me, signOut } = useAuth();
  const router = useRouter();
  const nav = [
    { href: '/app', label: t('nav.patients'), show: true },
    { href: '/app/consultations', label: t('nav.consultations'), show: !!me && me.user.role !== 'ORG_ADMIN' },
    { href: '/admin/users', label: t('nav.team'), show: me?.user.role === 'ORG_ADMIN' },
    { href: '/admin/audit', label: t('nav.audit'), show: me?.user.role === 'ORG_ADMIN' },
  ].filter((n) => n.show);
  const active = (h: string) => (h === '/app' ? router.pathname === '/app' || router.pathname.startsWith('/app/patients') : router.pathname.startsWith(h));
  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <Head><title>{`${title} · ${t('app.name')}`}</title><meta name="viewport" content="width=device-width, initial-scale=1" /></Head>
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2">
          <Link href="/app" className="mr-auto text-lg font-bold text-emerald-900 sm:mr-0">{t('app.name')}</Link>
          <nav aria-label="Main" className="order-last flex w-full gap-1 overflow-x-auto pb-1 [scrollbar-width:none] sm:order-none sm:w-auto sm:flex-1 sm:pb-0 [&::-webkit-scrollbar]:hidden">
            {nav.map((n) => (
              <Link key={n.href} href={n.href} aria-current={active(n.href) ? 'page' : undefined}
                className={`whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium ${active(n.href) ? 'bg-emerald-100 text-emerald-900' : 'text-slate-700 hover:bg-slate-100'}`}>{n.label}</Link>
            ))}
          </nav>
          <div className="hidden text-right text-xs leading-tight text-slate-600 sm:block">
            <div className="font-medium text-slate-800">{me?.user.firstName} {me?.user.lastName}</div>
            <div>{me?.organization?.name} · {t(`role.${me?.user.role ?? 'CHW'}` as never)}</div>
          </div>
          <LanguageSwitcher />
          <Button variant="ghost" className="min-h-9 px-3 text-sm" onClick={async () => { await signOut(); await router.replace('/login'); }}>{t('nav.signout')}</Button>
        </div>
      </header>
      {isDraft(lang) && <div role="note" className="bg-amber-50 px-4 py-1 text-center text-xs text-amber-900">Draft translation — not yet checked by a native speaker.</div>}
      <main className={`mx-auto w-full flex-1 px-4 py-6 ${wide ? 'max-w-6xl' : 'max-w-4xl'}`}>{children}</main>
      <footer className="border-t border-slate-200 bg-white px-4 py-3 text-center text-xs text-slate-500">{t('disclaimer.footer')}</footer>
    </div>
  );
}

export function AuthLayout({ title, children, footer }: { title: string; children: ReactNode; footer?: ReactNode }) {
  const t = useT();
  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center bg-gradient-to-b from-emerald-50 to-white px-4 py-10">
      <LanguageSwitcher className="absolute right-4 top-4" />
      <Head><title>{`${title} · ${t('app.name')}`}</title><meta name="viewport" content="width=device-width, initial-scale=1" /></Head>
      <Link href="/" className="mb-6 text-2xl font-bold text-emerald-900">{t('app.name')}</Link>
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="mb-5 text-xl font-semibold text-slate-900">{title}</h1>
        {children}
      </div>
      {footer && <div className="mt-4 text-sm text-slate-600">{footer}</div>}
      <p className="mt-8 max-w-md text-center text-xs text-slate-500">{t('disclaimer.footer')}</p>
    </div>
  );
}
