import Link from 'next/link';
import { useRouter } from 'next/router';
import { useEffect, useRef, useState } from 'react';
import { AppShell, Splash } from '@/components/core/AppShell';
import { ChatPage, Group, linkCls, Panel, PersonCard, TextBar } from '@/components/core/chat';
import { PatientForm } from '@/components/core/PatientForm';
import { UrgencyWord } from '@/components/core/UrgencyBadge';
import { Button, EmptyState, ErrorAlert, pillCls, Skeleton } from '@/components/core/ui';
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
  return (
    <AppShell title={t('patients.title')}>
      <ChatPage
        pills={mayCreate && <button type="button" onClick={() => setCreating(true)} className={pillCls(true)}>{t('patients.new')}</button>}
        bar={<TextBar label={t('patients.search')} value={q} onChange={onSearch} onSubmit={() => apply(q)} />}
        panel={<Panel title={t('panel.title')}>
          {items && <p>{t('patients.count', { n: items.length === 50 ? '50+' : items.length })}.</p>}
          {unfinished && <><p>{t('patients.unfinished')}: {unfinished.patient?.firstName} {unfinished.patient?.lastName}{unfinished.lastUrgency && <>. <UrgencyWord urgency={unfinished.lastUrgency} /></>}.{unfinished.preview && ` ${unfinished.preview}`}</p>
            <Link href={`/app/consultations/${unfinished.id}`} className={linkCls}>{t('patients.continue')}</Link></>}
        </Panel>}>
        <ErrorAlert error={list.error} />
        {list.loading && !items ? <div aria-busy="true" className="flex flex-col gap-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-[58px]" />)}</div>
          : items?.length === 0 ? (dq ? <p className="py-10 text-center text-muted">{t('patients.noMatch')}</p>
            : <EmptyState title={t('patients.emptyTitle')} body={t('patients.emptyBody')} action={mayCreate ? <Button onClick={() => setCreating(true)}>{t('patients.new')}</Button> : undefined} />)
            : items && (
              <Group as="h1" title={t('patients.title')}>
                {items.map((p) => { const u = p.lastConsultation?.urgencyLevel; return (
                  <li key={p.id}><PersonCard href={`/app/patients/${p.id}`} right={p.lastConsultation ? when(p.lastConsultation.at) : undefined}>
                    {p.firstName} {p.lastName}, {ageYears(p.dateOfBirth)} y, {t(`patient.gender.${p.gender}` as never).toLowerCase()}{u && u !== 'ROUTINE' && u !== 'MONITOR' && <>. <UrgencyWord urgency={u} /></>}
                  </PersonCard></li>); })}
              </Group>)}
      </ChatPage>
    </AppShell>
  );
}
