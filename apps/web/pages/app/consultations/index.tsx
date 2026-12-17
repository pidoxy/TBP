import Link from 'next/link';
import { useState } from 'react';
import { AppShell, Splash } from '@/components/core/AppShell';
import { ChatPage, Group, linkCls, Panel, PersonCard, TextBar } from '@/components/core/chat';
import { UrgencyWord } from '@/components/core/UrgencyBadge';
import { EmptyState, ErrorAlert, pillCls, Skeleton } from '@/components/core/ui';
import { api } from '@/lib/api';
import { useRequireAuth } from '@/lib/auth';
import { minutesAgo } from '@/lib/format';
import { useT } from '@/lib/lang';
import type { Consultation, Page } from '@/lib/types';
import { useAsync } from '@/lib/useAsync';

const level = (c: Consultation) => (!c.lastUrgency ? null : c.lastUrgency === 'URGENT' || c.lastUrgency === 'EMERGENCY' ? 'ACT' : c.lastUrgency === 'REFER' ? 'REFER' : 'LOW');

/** Every consultation in one list, most urgent group first. Ended ones are last. */
export default function Consultations() {
  const t = useT(); const { me, loading } = useRequireAuth(['CLINICIAN', 'CHW']);
  const isClin = me?.user.role === 'CLINICIAN'; const [q, setQ] = useState('');
  const list = useAsync(async (s) => {
    const [esc, act, done] = await Promise.all((['ESCALATED', 'ACTIVE', 'COMPLETED'] as const).map((x) => api.get<Page<Consultation>>(`/consultations?limit=50&status=${x}`, s)));
    return { esc: esc!.items, act: act!.items, done: done!.items };
  }, [!!me]);
  if (loading || !me) return <Splash />;
  const needle = q.trim().toLowerCase();
  const f = (c: Consultation) => !needle || `${c.patient?.firstName} ${c.patient?.lastName} ${c.preview ?? ''}`.toLowerCase().includes(needle);
  const d = list.data; const act = d?.act.filter(f) ?? [];
  const groups = d ? [
    { title: t(isClin ? 'queue.waitingClinician' : 'queue.escalated'), items: d.esc.filter(f), show: true },
    { title: t('result.actNow'), items: act.filter((c) => level(c) === 'ACT'), show: false },
    { title: t('result.refer'), items: act.filter((c) => level(c) === 'REFER'), show: false },
    { title: t('result.lowerSub'), items: act.filter((c) => level(c) === 'LOW'), show: false },
    { title: t('queue.awaiting'), items: act.filter((c) => !level(c)), show: false },
    { title: t('consult.status.COMPLETED'), items: d.done.filter(f), show: true },
  ].filter((g) => g.items.length) : [];
  const top = groups[0] && groups[0].title !== t('consult.status.COMPLETED') ? groups[0].items[0] : undefined;
  return (
    <AppShell title={t('nav.consultations')}>
      <ChatPage title={t('nav.consultations')}
        pills={<Link href="/app" title={t('consult.pick')} className={pillCls(true)}>{t('consult.new')}</Link>}
        bar={<TextBar label={t('common.search')} value={q} onChange={setQ} />}
        panel={<Panel title={t('panel.title')}>
          {top ? <><p>{top.patient?.firstName} {top.patient?.lastName}.{top.lastUrgency && <> <UrgencyWord urgency={top.lastUrgency} />.</>} {top.preview}</p><Link href={`/app/consultations/${top.id}`} className={linkCls}>{t('patients.continue')}</Link></> : <p>{t('consult.emptyPanel')}</p>}
        </Panel>}>
        <ErrorAlert error={list.error} />
        {list.loading && !d ? <div aria-busy="true" className="flex flex-col gap-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-[58px]" />)}</div>
          : d && groups.length === 0 ? <EmptyState title={t('queue.empty')} />
            : groups.map((g) => (
              <Group key={g.title} title={g.title}>
                {g.items.map((c) => (
                  <li key={c.id}><PersonCard href={`/app/consultations/${c.id}`} right={minutesAgo(c.updatedAt)}>
                    {c.patient?.firstName} {c.patient?.lastName}{c.lastUrgency && <span className={g.show ? '' : 'sr-only'}>. <UrgencyWord urgency={c.lastUrgency} /></span>}{c.preview && <>: {c.preview}</>}
                  </PersonCard></li>))}
              </Group>))}
      </ChatPage>
    </AppShell>
  );
}
