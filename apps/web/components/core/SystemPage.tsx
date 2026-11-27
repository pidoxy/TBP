import Head from 'next/head';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Logo } from './AppShell';

/** Every system page says what happened, what is safe, and gives one next action, with the emergency line (design: "System pages"). */
export function SystemPage({ title, what, safe, action, children }: { title: string; what: string; safe?: string; action: { href: string; label: string }; children?: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-canvas px-4 py-10 text-ink">
      <Head><title>{`${title} · AidCare`}</title><meta name="viewport" content="width=device-width, initial-scale=1" /></Head>
      <Link href="/" aria-label="AidCare" className="mb-8"><Logo className="text-2xl" /></Link>
      <main className="w-full max-w-md rounded-lg border border-line bg-surface p-6 text-center">
        <h1 className="text-2xl font-semibold">{title}</h1>
        <p className="mt-2 text-lg text-ink-2">{what}</p>
        {safe && <p className="mt-1 text-base text-muted">{safe}</p>}
        {children}
        <Link href={action.href} className="mt-6 inline-flex min-h-14 w-full items-center justify-center rounded-md bg-brand-800 px-5 text-lg font-semibold text-white hover:bg-brand-700">{action.label}</Link>
      </main>
      <p className="mt-6 max-w-md text-center text-sm text-muted">Decision support only, not a diagnosis. In an emergency, go to the nearest health facility.</p>
    </div>
  );
}
