import Link from 'next/link';
import { useRouter } from 'next/router';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Check, ClipboardCheck, Globe, Trash2, ScrollText, Search, Users, UsersRound, MessagesSquare, type LucideIcon } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { UI_LANGS, isDraft } from '@/lib/i18n';
import { useLang } from '@/lib/lang';
import type { Consultation, Page } from '@/lib/types';
import { Logo } from './brand';
import { ChatIcon, EditIcon, LogoutIcon } from './icons';
import { cx } from './ui';

/** Recent consultations stay in memory while moving between pages so the list does not flicker. Keyed by user: never shown to the next
 *  person who signs in on the same device. */
let recentCache: { user: string; items: Consultation[] } | null = null;

const row = 'flex min-h-[52px] w-full items-center gap-3 rounded-sm px-3 text-left font-ui text-sm text-ink hover:bg-brand-50';

/** "Clear consultations" empties this list on this device only: it hides everything last touched before now. Clinical records are never deleted. */
const CLEAR = 'aid_side_cleared'; const clearedAt = (uid: string) => { try { const v = JSON.parse(localStorage.getItem(CLEAR) ?? 'null') as { u: string; at: string } | null; return v?.u === uid ? v.at : ''; } catch { return ''; } };

/** The Figma sidebar (282 px): wordmark, search with the new-record pen, the chats, and everything else as rows at the foot. */
export function Sidebar({ onNavigate, idPrefix = 'side' }: { onNavigate?(): void; idPrefix?: string }) {
  const { t } = useLang(); const { me, can, signOut } = useAuth(); const router = useRouter();
  const isAdmin = me?.user.role === 'ORG_ADMIN'; const uid = me?.user.id ?? '';
  const [recent, setRecent] = useState<Consultation[]>(recentCache?.user === uid ? recentCache.items : []);
  const [q, setQ] = useState(''); const [cleared, setCleared] = useState(''); const [note, setNote] = useState(false);
  useEffect(() => { setCleared(clearedAt(uid)); }, [uid]);
  const shown = recent.filter((c) => c.updatedAt > cleared);
  const clear = () => { const at = new Date().toISOString(); try { localStorage.setItem(CLEAR, JSON.stringify({ u: uid, at })); } catch { /* private mode */ } setCleared(at); setNote(true); };
  const onList = router.pathname === '/app'; const urlQ = typeof router.query.q === 'string' ? router.query.q : '';
  useEffect(() => { if (onList) setQ((x) => (x.trim() === urlQ ? x : urlQ)); }, [onList, urlQ]);
  useEffect(() => {   // on the patient list the search filters as you type; elsewhere Enter opens the list with the search applied
    if (!onList || q.trim() === urlQ) return;
    const h = setTimeout(() => void router.replace({ pathname: '/app', query: q.trim() ? { q: q.trim() } : {} }, undefined, { shallow: true }), 250);
    return () => clearTimeout(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);
  useEffect(() => {
    if (!uid || isAdmin) return;
    const c = new AbortController();
    api.get<Page<Consultation>>('/consultations?limit=8', c.signal).then((r) => { recentCache = { user: uid, items: r.items }; setRecent(r.items); }, () => undefined);   // offline: keep what is shown
    return () => c.abort();
  }, [uid, isAdmin, router.asPath]);

  const nav: { href: string; label: string; icon: LucideIcon; show: boolean }[] = [
    { href: '/app', label: t('nav.patients'), icon: Users, show: true },
    { href: '/app/consultations', label: t('nav.consultations'), icon: MessagesSquare, show: !!me && !isAdmin },
    { href: '/app/review', label: t('nav.review'), icon: ClipboardCheck, show: can('review.queue.read') },
    { href: '/admin/users', label: t('nav.team'), icon: UsersRound, show: isAdmin },
    { href: '/admin/audit', label: t('nav.audit'), icon: ScrollText, show: isAdmin },
  ];
  const path = router.pathname; const openId = path === '/app/consultations/[id]' ? router.query.id : undefined;
  const active = (h: string) => (h === '/app' ? path === '/app' || path.startsWith('/app/patients') : h === '/app/consultations' ? path === h : path.startsWith(h));
  const go = (value: string) => router.push({ pathname: '/app', query: value.trim() ? { q: value.trim() } : {} });
  const search = (e: FormEvent) => { e.preventDefault(); void go(q); onNavigate?.(); };

  return (
    <div className="flex h-full w-full flex-col bg-surface">
      <div className="flex h-[97px] shrink-0 items-center justify-center border-b border-line"><Link href="/app" onClick={onNavigate} aria-label={t('app.name')}><Logo /></Link></div>
      <div className="flex shrink-0 items-center gap-2 px-4 pt-4">
        <form role="search" onSubmit={search} className="relative min-w-0 flex-1">
          <Search size={14} strokeWidth={2.4} aria-hidden="true" className="pointer-events-none absolute left-5 top-1/2 -translate-y-1/2 text-muted" />
          <input id={`${idPrefix}-search`} type="search" aria-label={t('patients.search')} placeholder={t('patients.searchIcon')} value={q} onChange={(e) => setQ(e.target.value)}
            className="h-11 w-full rounded-full bg-brand-50 pl-11 pr-3 text-sm text-ink placeholder:text-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand-800" />
        </form>
        {can('patients.create') && <Link href="/app?new=1" onClick={onNavigate} aria-label={t('patients.new')} title={t('patients.new')} className="grid h-11 w-11 shrink-0 place-items-center rounded-md text-black hover:bg-brand-50"><EditIcon /></Link>}
      </div>
      <section aria-label={t('side.recent')} className="min-h-0 flex-1 overflow-y-auto px-5 py-3">
        {shown.length > 0 && <ul>{shown.map((c) => (
          <li key={c.id}><Link href={`/app/consultations/${c.id}`} onClick={onNavigate} aria-current={openId === c.id ? 'page' : undefined} className={cx(row, openId === c.id && 'font-sans font-semibold')}><ChatIcon className="shrink-0" /><span className="min-w-0 flex-1 truncate">{c.patient?.firstName} {c.patient?.lastName}</span></Link></li>))}</ul>}
        {note && shown.length === 0 && <p role="status" className="px-3 py-2 font-ui text-sm text-muted">{t('side.cleared')}</p>}
      </section>
      <div className="shrink-0 border-t border-line px-5 py-3">
        <nav aria-label="Main">
          {nav.filter((n) => n.show).map((n) => { const I = n.icon; const on = active(n.href); return (
            <Link key={n.href} href={n.href} onClick={onNavigate} aria-current={on ? 'page' : undefined} className={cx(row, on && 'font-sans font-semibold')}><I size={24} strokeWidth={1.5} aria-hidden="true" className="shrink-0" />{n.label}</Link>); })}
        </nav>
        <AccountMenu />
        {shown.length > 0 && <button type="button" className={row} onClick={clear}><Trash2 size={24} strokeWidth={1.5} aria-hidden="true" className="shrink-0" />{t('side.clear')}</button>}
        <button type="button" className={row} onClick={async () => { recentCache = null; await signOut(); await router.replace('/login'); }}><LogoutIcon className="shrink-0" />{t('nav.signout')}</button>
      </div>
    </div>
  );
}

/** Who you are, the app language and the standing disclaimer, opened from a sidebar row. */
export function AccountMenu() {
  const { t, lang, setLang } = useLang(); const { me } = useAuth();
  const [open, setOpen] = useState(false); const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDoc); document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onKey); };
  }, [open]);
  const name = `${me?.user.firstName ?? ''} ${me?.user.lastName ?? ''}`.trim();
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open} className={row}><Globe size={24} strokeWidth={1.5} aria-hidden="true" className="shrink-0" />{t('menu.account')}</button>
      {open && (
        <div role="menu" className={"absolute bottom-full left-0 z-50 mb-2 w-full rounded-lg border border-line bg-surface p-3 shadow-float"}>
          <div className="border-b border-line px-2 pb-3"><div className="font-medium text-ink">{name}</div><div className="text-sm text-muted">{me?.organization?.name} · {t(`role.${me?.user.role ?? 'CHW'}` as never)}</div></div>
          <div className="py-2">
            <div className="px-2 pb-1 text-sm text-muted">{t('menu.language')}</div>
            {UI_LANGS.map((l) => (
              <button key={l.code} role="menuitemradio" aria-checked={lang === l.code} type="button" onClick={() => { setLang(l.code); setOpen(false); }}
                className={cx('flex min-h-11 w-full items-center justify-between rounded-sm px-2 text-left text-base text-ink hover:bg-brand-50', lang === l.code && 'bg-brand-50')}>
                <span>{l.label}{isDraft(l.code) && <span className="ml-2 text-xs text-muted">draft</span>}</span>
                {lang === l.code && <Check size={18} aria-hidden="true" />}
              </button>))}
          </div>
          <p className="border-t border-line px-2 pt-3 text-sm leading-snug text-muted">{t('disclaimer.footer')}</p>
        </div>)}
    </div>
  );
}
