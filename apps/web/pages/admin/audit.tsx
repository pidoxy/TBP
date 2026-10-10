import { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, Search } from 'lucide-react';
import { AppShell, Splash } from '@/components/core/AppShell';
import { Button, Card, ErrorAlert, Input, Skeleton, cx } from '@/components/core/ui';
import { api } from '@/lib/api';
import { AUDIT_GROUPS, auditSentence } from '@/lib/audit';
import { useRequireAuth } from '@/lib/auth';
import { useT } from '@/lib/lang';
import type { Page } from '@/lib/types';
import { useAsync } from '@/lib/useAsync';

interface Row { id: string; action: string; actorId: string | null; actorName?: string | null; entityType: string | null; entityId?: string | null; metadata: unknown; createdAt: string }
const when = (iso: string) => { const d = new Date(iso); return `${d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} · ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`; };

export default function Audit() {
  const t = useT(); const { me, loading } = useRequireAuth(['ORG_ADMIN']);
  const [group, setGroup] = useState('all'); const [search, setSearch] = useState(''); const [open, setOpen] = useState<string | null>(null);
  const [extra, setExtra] = useState<Row[]>([]); const [cursor, setCursor] = useState<string | null>(null);
  const prefix = AUDIT_GROUPS.find((g) => g.key === group)?.prefix ?? '';
  const q = useAsync(async (s) => { const r = await api.get<Page<Row>>(`/admin/audit?limit=50${prefix ? `&action=${encodeURIComponent(prefix)}` : ''}`, s); setExtra([]); setCursor(r.nextCursor); return r; }, [prefix, !!me]);
  useEffect(() => { setOpen(null); }, [group]);
  if (loading || !me) return <Splash />;
  async function more() { if (!cursor) return; const r = await api.get<Page<Row>>(`/admin/audit?limit=50&cursor=${cursor}${prefix ? `&action=${encodeURIComponent(prefix)}` : ''}`); setExtra((e) => [...e, ...r.items]); setCursor(r.nextCursor); }
  const needle = search.trim().toLowerCase();
  const rows = [...(q.data?.items ?? []), ...extra].filter((r) => !needle || `${r.actorName ?? ''} ${r.action} ${auditSentence(r.action)}`.toLowerCase().includes(needle));
  return (
    <AppShell title={t('audit.title')} wide>
      <h1 className="text-2xl font-bold">{t('audit.title')}</h1>
      <p className="mb-4 text-[15px] text-muted">{t('audit.append')}</p>
      <div className="relative mb-3 max-w-md">
        <Search size={20} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
        <Input aria-label={t('audit.search')} placeholder={t('audit.search')} value={search} onChange={(e) => setSearch(e.target.value)} className="pl-11" />
      </div>
      <div role="tablist" aria-label={t('audit.title')} className="mb-4 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {AUDIT_GROUPS.map((g) => <button key={g.key} role="tab" aria-selected={group === g.key} onClick={() => setGroup(g.key)} className={cx('min-h-11 shrink-0 rounded-full border-[1.5px] px-4 text-[15px] font-semibold', group === g.key ? 'border-brand-800 bg-brand-800 text-white' : 'border-line-strong bg-surface text-ink')}>{g.label}</button>)}
      </div>
      <ErrorAlert error={q.error} />
      {q.loading && !q.data ? <div aria-busy="true" className="flex flex-col gap-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-16" />)}</div> : (
        <Card className="overflow-hidden p-0">
          <ul className="divide-y divide-line">
            {rows.map((r) => (
              <li key={r.id} className="px-4 py-3">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="min-w-[8.5rem] font-mono text-[13px] text-muted">{when(r.createdAt)}</span>
                  <span className="text-base"><b>{r.actorName ?? '—'}</b> {auditSentence(r.action).charAt(0).toLowerCase() + auditSentence(r.action).slice(1)}</span>
                  <span className="font-mono text-[13px] text-muted">{r.action}</span>
                  <button type="button" aria-expanded={open === r.id} onClick={() => setOpen(open === r.id ? null : r.id)} className="ml-auto inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-accent underline">{open === r.id ? <>{t('audit.hide')}<ChevronUp size={16} aria-hidden="true" /></> : <>{t('audit.show')}<ChevronDown size={16} aria-hidden="true" /></>}</button>
                </div>
                {open === r.id && <div className="mt-1 rounded-md bg-canvas p-3"><div className="text-sm font-semibold text-muted">{t('audit.raw')}</div><pre className="mt-1 overflow-x-auto whitespace-pre-wrap font-mono text-[13px]">{JSON.stringify({ action: r.action, entity: r.entityType, entityId: r.entityId ?? undefined, metadata: r.metadata ?? undefined }, null, 2)}</pre></div>}
              </li>))}
            {rows.length === 0 && <li className="px-4 py-8 text-center text-muted">{t('common.none')}</li>}
          </ul>
        </Card>)}
      {cursor && <div className="mt-4 text-center"><Button variant="secondary" onClick={() => void more()}>{t('common.more')}</Button></div>}
    </AppShell>
  );
}
