import { useEffect, useState } from 'react';
import { AppShell, Splash } from '@/components/core/AppShell';
import { ChatPage, Group, Panel, PersonCard, TextBar } from '@/components/core/chat';
import { Button, EmptyState, ErrorAlert, Skeleton, pillCls } from '@/components/core/ui';
import { api } from '@/lib/api';
import { AUDIT_GROUPS, auditSentence } from '@/lib/audit';
import { useRequireAuth } from '@/lib/auth';
import { useT } from '@/lib/lang';
import type { Page } from '@/lib/types';
import { useAsync } from '@/lib/useAsync';

interface Row { id: string; action: string; actorId: string | null; actorName?: string | null; entityType: string | null; entityId?: string | null; metadata: unknown; createdAt: string }
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'long' });
const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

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
  const days = [...new Set(rows.map((r) => day(r.createdAt)))];
  return (
    <AppShell title={t('audit.title')}>
      <ChatPage title={t('audit.title')}
        pills={<div role="tablist" aria-label={t('audit.title')} className="flex flex-wrap gap-y-3">{AUDIT_GROUPS.map((g) => <button key={g.key} role="tab" aria-selected={group === g.key} onClick={() => setGroup(g.key)} className={pillCls(group === g.key)}>{g.label}</button>)}</div>}
        bar={<TextBar label={t('audit.search')} value={search} onChange={setSearch} />}
        panel={<Panel title={t('panel.title')}><p>{t('audit.append')}</p></Panel>}>
        <ErrorAlert error={q.error} />
        {q.loading && !q.data ? <div aria-busy="true" className="flex flex-col gap-3">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[58px]" />)}</div>
          : rows.length === 0 ? <EmptyState title={t('common.none')} />
            : days.map((d) => (
              <Group key={d} title={d}>
                {rows.filter((r) => day(r.createdAt) === d).map((r) => { const s = auditSentence(r.action); return (
                  <li key={r.id}>
                    <PersonCard expanded={open === r.id} onClick={() => setOpen(open === r.id ? null : r.id)} right={time(r.createdAt)}>{r.actorName ?? '—'} {s.charAt(0).toLowerCase() + s.slice(1)}<span className="sr-only">. {t(open === r.id ? 'audit.hide' : 'audit.show')}</span></PersonCard>
                    {open === r.id && <div className="ml-14 mt-3 px-5 xl:ml-16"><p className="text-sm">{t('audit.raw')}</p><pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-words font-mono text-sm leading-5 text-muted">{JSON.stringify({ action: r.action, entity: r.entityType, entityId: r.entityId ?? undefined, metadata: r.metadata ?? undefined, at: r.createdAt }, null, 2)}</pre></div>}
                  </li>); })}
              </Group>))}
        {cursor && <div className="text-center"><Button variant="secondary" onClick={() => void more()}>{t('common.more')}</Button></div>}
      </ChatPage>
    </AppShell>
  );
}
