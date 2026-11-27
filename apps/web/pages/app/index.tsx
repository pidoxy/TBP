import Link from 'next/link';
import { useRouter } from 'next/router';
import { useEffect, useState } from 'react';
import { ChevronRight, Plus, Search } from 'lucide-react';
import { AppShell, Splash } from '@/components/core/AppShell';
import { PatientForm } from '@/components/core/PatientForm';
import { UrgencyBadge } from '@/components/core/UrgencyBadge';
import { Button, EmptyState, ErrorAlert, Input, Modal, Skeleton } from '@/components/core/ui';
import { api } from '@/lib/api';
import { useRequireAuth } from '@/lib/auth';
import { ageYears, relativeDay, sexLetter } from '@/lib/format';
import { useT } from '@/lib/lang';
import type { Consultation, Page, Patient } from '@/lib/types';
import { useAsync } from '@/lib/useAsync';

export default function Patients() {
  const t = useT(); const router = useRouter(); const { me, loading: authLoading, can } = useRequireAuth();
  useEffect(() => { void router.prefetch('/app/sync'); }, [router]);   // a patient saved offline goes there next
  const [q, setQ] = useState(''); const [dq, setDq] = useState(''); const [creating, setCreating] = useState(false);
  useEffect(() => { const id = setTimeout(() => setDq(q.trim()), 250); return () => clearTimeout(id); }, [q]);
  const list = useAsync((s) => api.get<Page<Patient>>(`/patients?limit=50${dq ? `&q=${encodeURIComponent(dq)}` : ''}`, s), [dq, !!me]);
  const isChw = me?.user.role === 'CHW';
  const open = useAsync((s) => (isChw && !dq ? api.get<Page<Consultation>>('/consultations?status=ACTIVE&limit=1', s) : Promise.resolve({ items: [], nextCursor: null } as Page<Consultation>)), [isChw, dq, !!me]);
  if (authLoading || !me) return <Splash />;
  const unfinished = open.data?.items[0];
  const when = (at: string) => { const r = relativeDay(at); return t(`time.${r.key}` as never, { n: r.n }); };
  return (
    <AppShell title={t('patients.title')}>
      <div className="mb-4 flex items-center gap-3">
        <h1 className="flex-1 text-2xl font-semibold">{t('patients.title')}</h1>
        {can('patients.create') && <Button onClick={() => setCreating(true)}><Plus size={20} aria-hidden="true" />{t('patients.new')}</Button>}
      </div>
      <div className="relative mb-4">
        <Search size={20} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
        <Input aria-label={t('patients.search')} placeholder={t('patients.search')} value={q} onChange={(e) => setQ(e.target.value)} className="pl-11" />
      </div>
      <ErrorAlert error={list.error} />

      {unfinished && (
        <section aria-label={t('patients.unfinished')} className="mb-5">
          <Link href={`/app/consultations/${unfinished.id}`} className="flex items-center gap-3 rounded-lg border-2 border-ink bg-surface p-3.5">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 text-sm font-semibold text-muted">{t('patients.unfinished')}{unfinished.lastUrgency && <UrgencyBadge urgency={unfinished.lastUrgency} />}</div>
              <div className="truncate text-lg font-semibold">{unfinished.patient?.firstName} {unfinished.patient?.lastName}</div>
            </div>
            <span className="inline-flex min-h-11 items-center gap-1 rounded-md bg-brand-800 px-4 font-semibold text-white">{t('patients.continue')}<ChevronRight size={18} aria-hidden="true" /></span>
          </Link>
        </section>)}

      {list.loading && !list.data ? (
        <div aria-busy="true" className="flex flex-col gap-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-[72px]" />)}</div>
      ) : list.data && list.data.items.length === 0 ? (
        dq ? <p className="py-10 text-center text-muted">{t('patients.noMatch')}</p>
          : <EmptyState title={t('patients.emptyTitle')} body={t('patients.emptyBody')} action={can('patients.create') ? <Button onClick={() => setCreating(true)}><Plus size={20} aria-hidden="true" />{t('patients.new')}</Button> : undefined} />
      ) : (
        <section aria-label={t('patients.all')}>
          <h2 className="mb-2 text-sm font-semibold text-muted">{t('patients.all')} · {list.data?.items.length ?? 0}</h2>
          <ul className="flex flex-col border-t border-line bg-surface">
            {list.data?.items.map((p) => (
              <li key={p.id} className="border-b border-line last:border-b-0">
                <Link href={`/app/patients/${p.id}`} className="flex min-h-[72px] items-center gap-3 px-0 py-4 hover:bg-subtle">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-base font-semibold">{p.firstName} {p.lastName}</div>
                    <div className="truncate text-sm text-muted">{ageYears(p.dateOfBirth)} y · {sexLetter(p.gender)} · {p.lastConsultation ? when(p.lastConsultation.at) : t('patients.noVisitsShort')}</div>
                  </div>
                  {p.lastConsultation?.urgencyLevel && <UrgencyBadge urgency={p.lastConsultation.urgencyLevel} />}
                  <ChevronRight size={18} aria-hidden="true" className="shrink-0 text-muted" />
                </Link>
              </li>))}
          </ul>
        </section>)}
      {creating && <Modal title={t('patients.new')} onClose={() => setCreating(false)}><PatientForm onCancel={() => setCreating(false)} onSaved={(p) => { setCreating(false); void router.push(`/app/patients/${p.id}`); }} onQueued={() => { setCreating(false); void router.push('/app/sync?queued=1'); }} /></Modal>}
    </AppShell>
  );
}
