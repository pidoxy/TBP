import Link from 'next/link';
import { useEffect, useState } from 'react';
import { AppShell, Splash } from '@/components/core/AppShell';
import { barCls, BtnRow, bullets, ChatPage, Group, linkCls, Panel, PersonCard, RightText, Section, smallBtn } from '@/components/core/chat';
import { UrgencyWord } from '@/components/core/UrgencyBadge';
import { Alert, Button, EmptyState, ErrorAlert, Skeleton, pillCls } from '@/components/core/ui';
import { api, type ApiError } from '@/lib/api';
import { useRequireAuth } from '@/lib/auth';
import { minutesAgo } from '@/lib/format';
import { useT } from '@/lib/lang';
import type { Urgency } from '@/lib/types';
import { useAsync } from '@/lib/useAsync';

/** Review queue (FR-ADM-04, Figma 07 "Governance · safety review queue" + "review a flagged output"), scoped to the clinician's
 *  organisation. Excerpts are clinical content, so the page is for clinicians only; patient names are never shown here. */
type Status = 'OPEN' | 'RESOLVED' | 'DISMISSED';
const REASONS = ['MISSED_RED_FLAG', 'UNSAFE', 'INCORRECT', 'BAD_TRANSLATION', 'BAD_TRANSCRIPT', 'OTHER'] as const;
interface Flag {
  id: string; reason: (typeof REASONS)[number]; note: string | null; status: Status; createdAt: string; resolution: string | null; resolvedAt: string | null;
  raisedBy: { id: string; name: string | null } | null; resolvedBy: { id: string; name: string | null } | null;
  message: { id: string; consultationId: string; urgencyLevel: Urgency | null; urgencySource: string | null; createdAt: string; excerpt: string | null };
}
interface QueuePage { openCount: number; items: Flag[]; nextCursor: string | null }

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export default function ReviewQueue() {
  const t = useT(); const { me, loading } = useRequireAuth(['CLINICIAN']);
  const [status, setStatus] = useState<Status>('OPEN'); 
  const [extra, setExtra] = useState<Flag[]>([]); const [cursor, setCursor] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null); const [done, setDone] = useState<string | null>(null);
  const qs = `status=${status}`;
  const q = useAsync(async (s) => { const r = await api.get<QueuePage>(`/admin/review-queue?limit=25&${qs}`, s); setExtra([]); setCursor(r.nextCursor); return r; }, [qs, !!me]);
  useEffect(() => { setSelected(null); }, [qs]);
  if (loading || !me) return <Splash />;

  async function more() { if (!cursor) return; const r = await api.get<QueuePage>(`/admin/review-queue?limit=25&${qs}&cursor=${cursor}`); setExtra((e) => [...e, ...r.items]); setCursor(r.nextCursor); }
  const rows = [...(q.data?.items ?? []), ...extra];
  const current = rows.find((r) => r.id === selected) ?? null;
  const onSaved = (id: string) => { setDone(t('review.saved')); setSelected(null); setExtra((e) => e.filter((r) => r.id !== id)); void q.reload(); };

  if (current) return <AppShell title={t(`flag.reason.${current.reason}`)}><FlagDetail key={current.id} flag={current} onBack={() => setSelected(null)} onSaved={onSaved} /></AppShell>;
  return (
    <AppShell title={t('review.title')}>
      <ChatPage title={t('review.title')}
        right={<RightText label={t('review.waiting')}>{q.data?.openCount ?? '—'}</RightText>}
        pills={<div role="tablist" aria-label={t('review.title')} className="flex flex-wrap gap-y-3">{(['OPEN', 'RESOLVED', 'DISMISSED'] as const).map((s) => <button key={s} type="button" role="tab" aria-selected={status === s} onClick={() => { setStatus(s); setDone(null); }} className={pillCls(status === s)}>{t(`review.status.${s}`)}</button>)}</div>}
        panel={<Panel title={t('panel.title')}><p>{t('review.sub')}</p></Panel>}>
        {done && <div className="mb-4"><Alert kind="success">{done}</Alert></div>}
        <ErrorAlert error={q.error} />
        {q.loading && !q.data ? <div aria-busy="true" className="flex flex-col gap-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-[58px]" />)}</div>
          : rows.length === 0 ? <EmptyState title={status === 'OPEN' ? t('review.empty') : t('review.emptyDone')} />
            : REASONS.map((r) => { const g = rows.filter((f) => f.reason === r); return g.length > 0 && (
              <Group key={r} title={t(`flag.reason.${r}`)}>
                {g.map((f) => (
                  <li key={f.id}><PersonCard onClick={() => { setSelected(f.id); setDone(null); }} right={minutesAgo(status === 'OPEN' ? f.createdAt : f.resolvedAt ?? f.createdAt)}>
                    {f.raisedBy ? f.raisedBy.name ?? '—' : t('review.rules')}{(f.note || f.message.excerpt) && `: ${(f.note ?? f.message.excerpt ?? '').slice(0, 140)}`}{f.message.urgencyLevel && <>. {t('review.aiSaid')}: <UrgencyWord urgency={f.message.urgencyLevel} /></>}
                  </PersonCard></li>))}
              </Group>); })}
        {cursor && <div className="text-center"><Button variant="secondary" onClick={() => void more()}>{t('common.more')}</Button></div>}
      </ChatPage>
    </AppShell>
  );
}

/** One reported answer. Writing what was done is required before either decision can be pressed. */
function FlagDetail({ flag, onBack, onSaved }: { flag: Flag; onBack(): void; onSaved(id: string): void }) {
  const t = useT();
  const [resolution, setResolution] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState<ApiError | null>(null);
  const open = flag.status === 'OPEN'; const by = flag.raisedBy ? flag.raisedBy.name ?? '—' : t('review.rules');
  async function save(decision: 'RESOLVED' | 'DISMISSED') {
    setBusy(true); setErr(null);
    try { await api.patch(`/admin/review-queue/${flag.id}`, { status: decision, resolution: resolution.trim() }); onSaved(flag.id); }
    catch (x) { setErr(x as ApiError); } finally { setBusy(false); }
  }
  const ready = !busy && resolution.trim().length >= 3;
  return (
    <ChatPage title={t('review.title')}
      pills={<button type="button" onClick={onBack} className={pillCls(true)}>{t('common.back')}</button>}
      right={flag.message.urgencyLevel ? <RightText label={t('consult.urgency')}><UrgencyWord urgency={flag.message.urgencyLevel} /></RightText> : undefined}
      top={<PersonCard>{flag.note || t(`flag.reason.${flag.reason}`)}</PersonCard>}
      panel={<Panel title={t('panel.title')}><p>{by}. {t('review.raisedAgo', { ago: when(flag.createdAt) })}.</p>{open && <p>{t('review.resolutionHint')}</p>}</Panel>}
      bar={open ? <div className={barCls}><input aria-label={t('review.resolution')} placeholder={t('review.resolution')} value={resolution} onChange={(e) => setResolution(e.target.value)} maxLength={2000} className="h-11 min-w-0 flex-1 bg-transparent px-3 text-base text-ink placeholder:text-hint focus:outline-none" /></div> : undefined}>
      <div className="flex flex-col gap-10 xl:pl-12">
        <Section title={t(`flag.reason.${flag.reason}`)}><ul className={bullets}><li>{by}, {when(flag.createdAt)}</li></ul></Section>
        <Section title={t('review.aiSaid')}>
          <ul className={bullets}>{flag.message.urgencyLevel && <li><UrgencyWord urgency={flag.message.urgencyLevel} /></li>}<li className="whitespace-pre-line">{flag.message.excerpt ?? t('review.noExcerpt')}</li></ul>
          <Link href={`/app/consultations/${flag.message.consultationId}`} className={linkCls}>{t('review.openConsultation')}</Link>
        </Section>
        {!open && <Section title={t(`review.status.${flag.status}`)}><ul className={bullets}>{flag.resolution && <li className="whitespace-pre-line">{flag.resolution}</li>}{flag.resolvedBy && flag.resolvedAt && <li>{t('review.decidedBy', { name: flag.resolvedBy.name ?? '—', when: when(flag.resolvedAt) })}</li>}</ul></Section>}
        {err && <Alert>{err.fieldError('resolution') ?? err.message}</Alert>}
        {open && <BtnRow><button type="button" className={smallBtn} disabled={!ready} onClick={() => void save('RESOLVED')}>{t('review.decide.RESOLVED')}</button><button type="button" className={smallBtn} disabled={!ready} onClick={() => void save('DISMISSED')}>{t('review.decide.DISMISSED')}</button></BtnRow>}
      </div>
    </ChatPage>
  );
}
