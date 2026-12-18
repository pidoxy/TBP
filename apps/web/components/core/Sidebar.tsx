import Link from 'next/link';
import { useRouter } from 'next/router';
import { useEffect, useRef, useState } from 'react';
import { Check, ChevronsUpDown, ClipboardCheck, HelpCircle, LogOut, Plus, ScrollText, Settings, Trash2, Users, UsersRound, MessagesSquare, type LucideIcon } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { UI_LANGS, isDraft } from '@/lib/i18n';
import { ALL_LANGUAGES } from '@/lib/languages';
import { useLang } from '@/lib/lang';
import { cx } from './ui';

/** "Clear consultations" empties the recent list on this device only. Clinical records are never deleted. */
const CLEAR = 'aid_side_cleared';
const clear = (uid: string) => { try { localStorage.setItem(CLEAR, JSON.stringify({ u: uid, at: new Date().toISOString() })); } catch { /* private mode */ } };

type NavItem = { href: string; label: string; icon: LucideIcon; show: boolean };
type NavGroup = { label: string; items: NavItem[] };

/** Editorial sidebar (252px): brand, grouped nav (Workspace / Clinical / Admin), and a user chip that opens account actions. */
export function Sidebar({ onNavigate }: { onNavigate?(): void; idPrefix?: string }) {
  const { t } = useLang(); const { me, can } = useAuth(); const router = useRouter();
  const isAdmin = me?.user.role === 'ORG_ADMIN';
  const path = router.pathname;
  const active = (h: string) => (h === '/app' ? path === '/app' || path.startsWith('/app/patients') : h === '/app/consultations' ? path === h || path.startsWith('/app/consultations') : path.startsWith(h));

  const groups: NavGroup[] = [
    { label: t('side.group.workspace'), items: [
      { href: '/app', label: t('nav.patients'), icon: Users, show: true },
      { href: '/app/consultations', label: t('nav.consultations'), icon: MessagesSquare, show: !!me && !isAdmin },
    ] },
    { label: t('side.group.clinical'), items: [
      { href: '/app/review', label: t('nav.review'), icon: ClipboardCheck, show: can('review.queue.read') },
    ] },
    { label: t('side.group.admin'), items: [
      { href: '/admin/users', label: t('nav.team'), icon: UsersRound, show: !!isAdmin },
      { href: '/admin/audit', label: t('nav.audit'), icon: ScrollText, show: !!isAdmin },
    ] },
  ].map((g) => ({ ...g, items: g.items.filter((i) => i.show) })).filter((g) => g.items.length > 0);

  return (
    <div className="flex h-full w-full flex-col gap-1.5 bg-surface px-4 pb-5 pt-6">
      <Link href="/app" onClick={onNavigate} aria-label={t('app.name')} className="flex items-center gap-2.5 pb-2.5 pl-2">
        <span className="grid size-[26px] place-items-center rounded-[7px] bg-ink text-white" aria-hidden="true"><Plus size={16} strokeWidth={2.5} /></span>
        <span className="text-[19px] font-semibold leading-tight text-ink">{t('app.name')}</span>
      </Link>

      <nav aria-label="Main" className="flex flex-1 flex-col gap-1.5 overflow-y-auto">
        {groups.map((g) => (
          <div key={g.label} className="flex flex-col gap-1.5">
            <p className="px-2.5 pb-1 pt-3.5 font-mono text-[11px] uppercase tracking-[0.2em] text-muted">{g.label}</p>
            {g.items.map((n) => { const I = n.icon; const on = active(n.href); return (
              <Link key={n.href} href={n.href} onClick={onNavigate} aria-current={on ? 'page' : undefined}
                className={cx('flex items-center gap-2.5 rounded-[12px] p-2.5 text-[15px] font-medium', on ? 'border border-line bg-white text-ink' : 'border border-transparent text-ink-2 hover:bg-white/60')}>
                <I size={20} strokeWidth={1.75} aria-hidden="true" className="shrink-0" />
                <span className="flex-1 truncate">{n.label}</span>
                {on && <span className="size-[7px] shrink-0 rounded-full bg-accent" aria-hidden="true" />}
              </Link>); })}
          </div>
        ))}
        <div className="flex-1" />
      </nav>

      <UserChip onNavigate={onNavigate} onClear={() => me && clear(me.user.id)} />
    </div>
  );
}

/** Bottom user chip: identity, opening a popover with the app language, the disclaimer, and sign out. */
function UserChip({ onNavigate, onClear }: { onNavigate?(): void; onClear(): void }) {
  const { t, lang, setLang } = useLang(); const { me, signOut } = useAuth(); const router = useRouter();
  const [open, setOpen] = useState(false); const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDoc); document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onKey); };
  }, [open]);
  const first = me?.user.firstName ?? ''; const name = `${first} ${me?.user.lastName ?? ''}`.trim();
  const initials = `${first[0] ?? ''}${me?.user.lastName?.[0] ?? ''}`.toUpperCase();
  const roleLine = `${t(`role.${me?.user.role ?? 'CHW'}` as never)} · ${me?.organization?.name ?? ''}`;

  return (
    <div ref={ref} className="relative shrink-0">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open}
        className="flex w-full items-center gap-2.5 rounded-[12px] border border-line bg-white px-2.5 py-3 text-left hover:bg-surface">
        <span className="grid size-[34px] shrink-0 place-items-center rounded-full border border-line bg-surface text-[13px] font-medium text-ink" aria-hidden="true">{initials}</span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-[15px] font-medium leading-tight text-ink">{name}</span>
          <span className="truncate font-mono text-[11px] uppercase tracking-[0.12em] text-muted">{roleLine}</span>
        </span>
        <ChevronsUpDown size={14} aria-hidden="true" className="shrink-0 text-muted" />
      </button>
      {open && (
        <div role="menu" className="absolute bottom-full left-0 z-50 mb-2 w-full rounded-[12px] border border-line bg-raised p-3 shadow-float">
          {ALL_LANGUAGES && (
            <div className="pb-2">
              <p className="px-2 pb-1 font-mono text-[11px] uppercase tracking-[0.15em] text-muted">{t('menu.language')}</p>
              {UI_LANGS.map((l) => (
                <button key={l.code} role="menuitemradio" aria-checked={lang === l.code} type="button" onClick={() => { setLang(l.code); setOpen(false); }}
                  className={cx('flex min-h-10 w-full items-center justify-between rounded-md px-2 text-left text-[15px] text-ink hover:bg-surface', lang === l.code && 'bg-surface')}>
                  <span>{l.label}{isDraft(l.code) && <span className="ml-2 text-xs text-muted">draft</span>}</span>
                  {lang === l.code && <Check size={16} aria-hidden="true" />}
                </button>))}
            </div>
          )}
          <Link href="/app" onClick={() => { onClear(); setOpen(false); onNavigate?.(); router.replace(router.asPath); }} role="menuitem" className="flex min-h-10 w-full items-center gap-2.5 rounded-md px-2 text-left text-[15px] text-ink-2 hover:bg-surface"><Trash2 size={16} aria-hidden="true" />{t('side.clear')}</Link>
          <button type="button" role="menuitem" onClick={async () => { await signOut(); await router.replace('/login'); }} className="flex min-h-10 w-full items-center gap-2.5 rounded-md px-2 text-left text-[15px] text-ink-2 hover:bg-surface"><LogOut size={16} aria-hidden="true" />{t('nav.signout')}</button>
          <p className="mt-1 border-t border-line px-2 pt-3 text-[13px] leading-snug text-muted">{t('disclaimer.footer')}</p>
        </div>)}
    </div>
  );
}

/** Settings / Help placeholders referenced by the design's Account group — not yet routed, kept out of nav until built. */
export const ACCOUNT_LINKS = [{ icon: Settings, key: 'settings' }, { icon: HelpCircle, key: 'help' }] as const;
