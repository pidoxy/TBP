import Link from 'next/link';
import { Fragment } from 'react';
import { useRouter } from 'next/router';
import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { AppShell, Splash } from '@/components/core/AppShell';
import { EButton, ECard, ECardHeader, ListRow, MonoLabel, PageBody, PageHeader, RowDivider, UrgencyLabel, urgencyColor } from '@/components/core/editorial';
import { PatientForm } from '@/components/core/PatientForm';
import { Button, EmptyState, ErrorAlert, Skeleton } from '@/components/core/ui';
import { api } from '@/lib/api';
import { useRequireAuth } from '@/lib/auth';
import { ageYears, relativeDay } from '@/lib/format';
import { useT } from '@/lib/lang';
import type { Consultation, Page, Patient } from '@/lib/types';
import { useAsync } from '@/lib/useAsync';

export default function Patients() {
  const t = useT(); const router = useRouter(); const { me, loading: authLoading, can } = useRequireAuth();
  useEffect(() => { void router.prefetch('/app/sync'); }, [router]);   // a patient saved offline goes there next
  // The search lives in the URL so the sidebar's search and the one in the message bar are the same.
  const dq = typeof router.query.q === 'string' ? router.query.q : ''; const [q, setQ] = useState(''); const [creating, setCreating] = useState(false);
  useEffect(() => { setQ((x) => (x.trim() === dq ? x : dq)); }, [dq]);
  const search = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const apply = (s: string) => void router.replace({ pathname: '/app', query: s.trim() ? { q: s.trim() } : {} }, undefined, { shallow: true });
  const onSearch = (s: string) => { setQ(s); clearTimeout(search.current); search.current = setTimeout(() => apply(s), 250); };
  const mayCreate = can('patients.create');
  useEffect(() => { if (router.query.new && mayCreate) { setCreating(true); void router.replace('/app', undefined, { shallow: true }); } }, [router, mayCreate]);
  const list = useAsync((s) => api.get<Page<Patient>>(`/patients?limit=50${dq ? `&q=${encodeURIComponent(dq)}` : ''}`, s), [dq, !!me]);
  const isChw = me?.user.role === 'CHW';
  const open = useAsync((s) => (isChw && !dq ? api.get<Page<Consultation>>('/consultations?status=ACTIVE&limit=1', s) : Promise.resolve({ items: [], nextCursor: null } as Page<Consultation>)), [isChw, dq, !!me]);
  if (authLoading || !me) return <Splash />;
  if (creating) return (
    <AppShell title={t('patients.new')}>
      <PatientForm onCancel={() => setCreating(false)} onSaved={(p) => void router.push(`/app/patients/${p.id}`)} onQueued={() => { setCreating(false); void router.push('/app/sync?queued=1'); }} />
    </AppShell>);

  const unfinished = open.data?.items[0]; const items = list.data?.items;
  const when = (at: string) => { const r = relativeDay(at); const s = t(`time.${r.key}` as never, { n: r.n }); return s.charAt(0).toUpperCase() + s.slice(1); };
  const notable = (u?: string | null) => !!u && u !== 'ROUTINE' && u !== 'MONITOR';
  return (
    <AppShell title={t('patients.title')}>
      <PageHeader
        title={t('patients.title')}
        subtitle={items ? `${t('patients.count', { n: items.length === 50 ? '50+' : items.length })}.` : undefined}
        search={{ value: q, onChange: onSearch, onSubmit: () => apply(q), placeholder: t('patients.search'), label: t('patients.search') }}
        action={mayCreate ? <EButton onClick={() => setCreating(true)} arrow>{t('patients.new')}</EButton> : undefined}
      />
      <PageBody>
        <div className="mx-auto flex max-w-[1120px] flex-col gap-6">
          <ErrorAlert error={list.error} />
          {unfinished && (
            <ECard className="bg-white">
              <Link href={`/app/consultations/${unfinished.id}`} className="flex items-center justify-between gap-4 px-6 py-5 hover:bg-surface">
                <span className="flex min-w-0 flex-col gap-0.5">
                  <MonoLabel tone="accent">{t('patients.unfinished')}</MonoLabel>
                  <span className="truncate text-[19px] font-semibold text-ink">{unfinished.patient?.firstName} {unfinished.patient?.lastName}
                    {unfinished.lastUrgency && <span className={`ml-2 font-mono text-[11.5px] uppercase tracking-[0.18em] ${urgencyColor(unfinished.lastUrgency)}`}>{unfinished.lastUrgency}</span>}</span>
                  {unfinished.preview && <span className="truncate text-[13px] text-ink-2">{unfinished.preview}</span>}
                </span>
                <span className="flex shrink-0 items-center gap-1.5 text-[15px] font-medium text-ink">{t('patients.continue')}<ArrowUpRight size={16} aria-hidden="true" /></span>
              </Link>
            </ECard>
          )}
          {list.loading && !items ? <div aria-busy="true" className="flex flex-col gap-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-[76px] rounded-[20px]" />)}</div>
            : items?.length === 0 ? (dq ? <p className="py-10 text-center text-muted">{t('patients.noMatch')}</p>
              : <EmptyState title={t('patients.emptyTitle')} body={t('patients.emptyBody')} action={mayCreate ? <Button onClick={() => setCreating(true)}>{t('patients.new')}</Button> : undefined} />)
              : items && (
                <ECard>
                  <ECardHeader title={t('patients.title')} action={<MonoLabel>{t('patients.count', { n: items.length === 50 ? '50+' : items.length })}</MonoLabel>} />
                  <div>
                    {items.map((p, i) => { const u = p.lastConsultation?.urgencyLevel; const gender = t(`patient.gender.${p.gender}` as never).toLowerCase();
                      return (
                        <Fragment key={p.id}>
                          {i > 0 && <RowDivider />}
                          <ListRow href={`/app/patients/${p.id}`}
                            monogram={`${p.firstName[0] ?? ''}${p.lastName[0] ?? ''}`.toUpperCase()}
                            title={`${p.firstName} ${p.lastName}`}
                            meta={`${gender} · ${ageYears(p.dateOfBirth)} y${p.lastConsultation ? ` · ${when(p.lastConsultation.at)}` : ''}`}
                            right={notable(u) ? <UrgencyLabel level={u} /> : undefined}
                          />
                        </Fragment>); })}
                  </div>
                </ECard>)}
        </div>
      </PageBody>
    </AppShell>
  );
}
