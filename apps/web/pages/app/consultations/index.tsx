import Link from 'next/link';
import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { AppShell, Splash } from '@/components/core/AppShell';
import { UrgencyBadge } from '@/components/core/UrgencyBadge';
import { EmptyState, ErrorAlert, Skeleton, cx } from '@/components/core/ui';
import { api } from '@/lib/api';
import { useRequireAuth } from '@/lib/auth';
import { minutesAgo } from '@/lib/format';
import { useT } from '@/lib/lang';
import type { Consultation, Page } from '@/lib/types';
import { useAsync } from '@/lib/useAsync';

const TABS = ['ESCALATED', 'ACTIVE', 'COMPLETED', ''] as const;

export default function Consultations() {
  const t = useT(); const { me, loading } = useRequireAuth(['CLINICIAN', 'CHW']);
  const isClin = me?.user.role === 'CLINICIAN';
  const [tab, setTab] = useState<(typeof TABS)[number]>(isClin ? 'ESCALATED' : 'ACTIVE');
  const list = useAsync((s) => api.get<Page<Consultation>>(`/consultations?limit=50${tab ? `&status=${tab}` : ''}`, s), [tab, !!me]);
  if (loading || !me) return <Splash />;
  const label = (s: (typeof TABS)[number]) => (s === 'ESCALATED' ? t(isClin ? 'queue.waiting' : 'queue.escalated') : s ? t(`consult.status.${s}` as never) : t('common.all'));
  return (
    <AppShell title={t('nav.consultations')}>
      <h1 className="mb-3 text-2xl font-semibold">{t('nav.consultations')}</h1>
      <div role="tablist" aria-label={t('nav.consultations')} className="mb-4 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {TABS.map((s) => (
          <button key={s || 'all'} role="tab" aria-selected={tab === s} onClick={() => setTab(s)}
            className={cx('min-h-11 shrink-0 rounded-md border px-4 text-[15px] font-semibold', tab === s ? 'border-brand-800 bg-brand-800 text-white' : 'border-line-strong bg-surface text-ink')}>{label(s)}</button>))}
      </div>
      <ErrorAlert error={list.error} />
      {list.loading && !list.data ? <div aria-busy="true" className="flex flex-col gap-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-24" />)}</div>
        : list.data && list.data.items.length === 0 ? <EmptyState title={t('queue.empty')} />
        : (
          <ul className="flex flex-col gap-3">
            {list.data?.items.map((c) => {
              const u = c.lastUrgency;
              const tone = u === 'EMERGENCY' ? 'border-l-act' : u === 'URGENT' ? 'border-l-[#9B3C00]' : u === 'REFER' ? 'border-l-refer' : u === 'MONITOR' ? 'border-l-[#745C00]' : u ? 'border-l-[#285B46]' : 'border-l-line-strong';
              return (
                <li key={c.id}>
                  <Link href={`/app/consultations/${c.id}`} className={cx('block border-b border-l-2 border-line bg-surface p-4 hover:bg-subtle', tone)}>
                    <div className="flex items-center gap-2">
                      <span className="min-w-0 flex-1 truncate text-[17px] font-semibold">{c.patient?.firstName} {c.patient?.lastName}</span>
                      <span className="shrink-0 text-sm text-muted">{minutesAgo(c.updatedAt)}</span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-ink-2">
                      {u ? <UrgencyBadge urgency={u} /> : <span className="text-muted">{t('queue.noResult')}</span>}
                      <span>{t(`consult.mode.${c.mode}` as never)} · {t(`lang.${c.languageSetting}` as never)}</span>
                      {c.status === 'ESCALATED' && <span className="font-semibold text-act-fg">{t('queue.escalated')}</span>}
                    </div>
                    {c.preview && <p className="mt-1.5 truncate text-[15px] italic text-ink-2">“{c.preview}”</p>}
                    <div className="mt-1.5 flex items-center justify-between text-sm font-semibold text-ink-2">
                      <span>{c.status === 'ESCALATED' ? (isClin ? t('queue.waitingClinician') : t('queue.escalated')) : c.awaitingAnswer ? t('queue.awaiting') : t(`consult.status.${c.status}` as never)}</span>
                      <ChevronRight size={18} aria-hidden="true" />
                    </div>
                  </Link>
                </li>);
            })}
          </ul>)}
    </AppShell>
  );
}
