import { useEffect, useState } from 'react';
import { AppShell, Splash } from '@/components/core/AppShell';
import { Button, Card, ErrorAlert, Input, Spinner } from '@/components/core/ui';
import { api } from '@/lib/api';
import { useRequireAuth } from '@/lib/auth';
import { useT } from '@/lib/lang';
import type { Page } from '@/lib/types';
import { useAsync } from '@/lib/useAsync';

interface Row { id: string; action: string; actorId: string | null; entityType: string | null; metadata: unknown; createdAt: string }

export default function Audit() {
  const t = useT(); const { me, loading } = useRequireAuth(['ORG_ADMIN']);
  const [filter, setFilter] = useState(''); const [dq, setDq] = useState(''); const [extra, setExtra] = useState<Row[]>([]); const [cursor, setCursor] = useState<string | null>(null);
  useEffect(() => { const i = setTimeout(() => setDq(filter.trim()), 300); return () => clearTimeout(i); }, [filter]);
  const q = useAsync(async (s) => { const r = await api.get<Page<Row>>(`/admin/audit?limit=50${dq ? `&action=${encodeURIComponent(dq)}` : ''}`, s); setExtra([]); setCursor(r.nextCursor); return r; }, [dq, !!me]);
  if (loading || !me) return <Splash />;
  async function more() { if (!cursor) return; const r = await api.get<Page<Row>>(`/admin/audit?limit=50&cursor=${cursor}${dq ? `&action=${encodeURIComponent(dq)}` : ''}`); setExtra((e) => [...e, ...r.items]); setCursor(r.nextCursor); }
  const rows = [...(q.data?.items ?? []), ...extra];
  return (
    <AppShell title={t('audit.title')} wide>
      <h1 className="mb-3 text-2xl font-semibold">{t('audit.title')}</h1>
      <Input aria-label={t('audit.filter')} placeholder={t('audit.filter')} value={filter} onChange={(e) => setFilter(e.target.value)} className="mb-4 max-w-md" />
      <ErrorAlert error={q.error} />
      {q.loading && !q.data ? <div className="flex justify-center py-10 text-emerald-800"><Spinner /></div> : (
        <Card className="overflow-x-auto p-0"><table className="w-full text-left text-sm"><thead className="bg-slate-50 text-slate-600"><tr><th className="px-4 py-2">{t('audit.when')}</th><th className="px-4 py-2">{t('audit.action')}</th><th className="px-4 py-2">Details</th></tr></thead>
          <tbody className="divide-y divide-slate-100">{rows.map((r) => <tr key={r.id}><td className="whitespace-nowrap px-4 py-2 text-slate-600">{new Date(r.createdAt).toLocaleString()}</td><td className="px-4 py-2 font-mono text-xs">{r.action}</td><td className="px-4 py-2 font-mono text-xs text-slate-500">{r.entityType ?? ''} {r.metadata ? JSON.stringify(r.metadata) : ''}</td></tr>)}</tbody></table></Card>)}
      {cursor && <div className="mt-4 text-center"><Button variant="secondary" onClick={() => void more()}>{t('common.more')}</Button></div>}
    </AppShell>
  );
}
