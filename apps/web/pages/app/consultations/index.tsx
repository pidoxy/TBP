import Link from 'next/link';
import { useState } from 'react';
import { AppShell, Splash } from '@/components/core/AppShell';
import { Badge, Card, ErrorAlert, Spinner } from '@/components/core/ui';
import { api } from '@/lib/api';
import { useRequireAuth } from '@/lib/auth';
import { useT } from '@/lib/lang';
import type { Consultation, Page } from '@/lib/types';
import { useAsync } from '@/lib/useAsync';

const TABS = ['ESCALATED', 'ACTIVE', 'COMPLETED', ''] as const;

export default function Consultations() {
  const t = useT(); const { me, loading } = useRequireAuth(['CLINICIAN', 'CHW']);
  const [tab, setTab] = useState<(typeof TABS)[number]>(me?.user.role === 'CLINICIAN' ? 'ESCALATED' : 'ACTIVE');
  const list = useAsync((s) => api.get<Page<Consultation>>(`/consultations?limit=50${tab ? `&status=${tab}` : ''}`, s), [tab, !!me]);
  if (loading || !me) return <Splash />;
  return (
    <AppShell title={t('nav.consultations')}>
      <h1 className="mb-3 text-2xl font-semibold">{t('nav.consultations')}</h1>
      <div role="tablist" className="mb-4 flex gap-2 overflow-x-auto">
        {TABS.map((s) => <button key={s || 'all'} role="tab" aria-selected={tab === s} onClick={() => setTab(s)} className={`whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium ${tab === s ? 'bg-emerald-800 text-white' : 'bg-white text-slate-700 ring-1 ring-slate-200'}`}>{s ? t(`consult.status.${s}` as never) : t('common.all')}</button>)}
      </div>
      <ErrorAlert error={list.error} />
      {list.loading && !list.data ? <div className="flex justify-center py-10 text-emerald-800"><Spinner /></div> : (
        <ul className="flex flex-col gap-3">
          {list.data?.items.map((c) => <li key={c.id}><Link href={`/app/consultations/${c.id}`}><Card className="flex items-center justify-between gap-3 hover:border-emerald-600">
            <div><div className="font-medium">{c.patient?.firstName} {c.patient?.lastName}</div><div className="text-sm text-slate-500">{t(`consult.mode.${c.mode}` as never)} · {t(`lang.${c.languageSetting}` as never)} · {new Date(c.updatedAt).toLocaleString()}</div></div>
            <Badge tone={c.status === 'ESCALATED' ? 'red' : c.status === 'COMPLETED' ? 'slate' : 'green'}>{t(`consult.status.${c.status}` as never)}</Badge></Card></Link></li>)}
          {list.data?.items.length === 0 && <p className="py-10 text-center text-slate-500">{t('common.none')}</p>}
        </ul>)}
    </AppShell>
  );
}
