import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, ChevronRight } from 'lucide-react';
import { AppShell, Splash } from '@/components/core/AppShell';
import { UrgencyBadge } from '@/components/core/UrgencyBadge';
import { Alert, Button, EmptyState, ErrorAlert, Field, Select, Skeleton, Textarea, cx } from '@/components/core/ui';
import { api, type ApiError } from '@/lib/api';
import { useRequireAuth } from '@/lib/auth';
import { minutesAgo } from '@/lib/format';
import { useT } from '@/lib/lang';
import type { StringKey } from '@/lib/strings.en';
import type { Urgency } from '@/lib/types';
import { useAsync } from '@/lib/useAsync';

/** Review queue (FR-ADM-04, Figma 07 "Governance · safety review queue" + "review a flagged output"), scoped to the clinician's
 *  organisation. Excerpts are clinical content, so the page is for clinicians only; patient names are never shown here. */
type Status = 'OPEN' | 'RESOLVED' | 'DISMISSED';
const REASONS = ['UNSAFE', 'MISSED_RED_FLAG', 'INCORRECT', 'BAD_TRANSLATION', 'BAD_TRANSCRIPT', 'OTHER'] as const;
interface Flag {
  id: string; reason: (typeof REASONS)[number]; note: string | null; status: Status; createdAt: string; resolution: string | null; resolvedAt: string | null;
  raisedBy: { id: string; name: string | null } | null; resolvedBy: { id: string; name: string | null } | null;
  message: { id: string; consultationId: string; urgencyLevel: Urgency | null; urgencySource: string | null; createdAt: string; excerpt: string | null };
}
interface QueuePage { openCount: number; items: Flag[]; nextCursor: string | null }

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export default function ReviewQueue() {
  const t = useT(); const { me, loading } = useRequireAuth(['CLINICIAN']);
  const [status, setStatus] = useState<Status>('OPEN'); const [reason, setReason] = useState('');
  const [extra, setExtra] = useState<Flag[]>([]); const [cursor, setCursor] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null); const [done, setDone] = useState<string | null>(null);
  const qs = `status=${status}${reason ? `&reason=${reason}` : ''}`;
  const q = useAsync(async (s) => { const r = await api.get<QueuePage>(`/admin/review-queue?limit=25&${qs}`, s); setExtra([]); setCursor(r.nextCursor); return r; }, [qs, !!me]);
  useEffect(() => { setSelected(null); }, [qs]);
  if (loading || !me) return <Splash />;

  async function more() { if (!cursor) return; const r = await api.get<QueuePage>(`/admin/review-queue?limit=25&${qs}&cursor=${cursor}`); setExtra((e) => [...e, ...r.items]); setCursor(r.nextCursor); }
  const rows = [...(q.data?.items ?? []), ...extra];
  const current = rows.find((r) => r.id === selected) ?? null;
  const onSaved = (id: string) => { setDone(t('review.saved')); setSelected(null); setExtra((e) => e.filter((r) => r.id !== id)); void q.reload(); };

  return (
    <AppShell title={t('review.title')} wide>
      <div className={cx(current && 'hidden lg:block')}>
        <h1 className="text-2xl font-semibold">{t('review.title')}</h1>
        <p className="mb-5 max-w-2xl text-[15px] text-muted">{t('review.sub')}</p>
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
        <section aria-label={t('review.title')} className={cx('min-w-0', current && 'hidden lg:block')}>
          <div className="mb-4 flex flex-wrap items-end gap-3">
            <div role="tablist" aria-label={t('review.title')} className="flex gap-2">
              {(['OPEN', 'RESOLVED', 'DISMISSED'] as const).map((s) => (
                <button key={s} type="button" role="tab" aria-selected={status === s} onClick={() => { setStatus(s); setDone(null); }}
                  className={cx('inline-flex min-h-11 items-center gap-2 rounded-md border px-4 text-[15px] font-semibold', status === s ? 'border-brand-800 bg-brand-800 text-white' : 'border-line-strong bg-surface text-ink')}>
                  {t(`review.status.${s}`)}{s === 'OPEN' && q.data && <span className={cx('tabular-nums', status === s ? 'text-white' : 'text-muted')}>{q.data.openCount}</span>}
                </button>))}
            </div>
            <div className="ml-auto w-full sm:w-56">
              <label htmlFor="rq-reason" className="sr-only">{t('review.reason')}</label>
              <Select id="rq-reason" value={reason} onChange={(e) => setReason(e.target.value)}>
                <option value="">{t('review.allReasons')}</option>
                {REASONS.map((r) => <option key={r} value={r}>{t(`flag.reason.${r}`)}</option>)}
              </Select>
            </div>
          </div>
          {done && <div className="mb-3"><Alert kind="success">{done}</Alert></div>}
          <ErrorAlert error={q.error} />
          {q.loading && !q.data ? <div aria-busy="true" className="flex flex-col gap-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-20" />)}</div>
            : rows.length === 0 ? <EmptyState title={status === 'OPEN' ? t('review.empty') : t('review.emptyDone')} />
              : (
                <ul className="divide-y divide-line border-y border-line bg-surface">
                  {rows.map((f) => (
                    <li key={f.id}>
                      <button type="button" onClick={() => { setSelected(f.id); setDone(null); }} aria-current={selected === f.id || undefined}
                        className={cx('flex w-full items-start gap-3 px-3 py-3 text-left hover:bg-canvas', selected === f.id && 'bg-brand-50')}>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-baseline gap-x-3">
                            <span className="text-base font-semibold text-ink">{t(`flag.reason.${f.reason}`)}</span>
                            <span className="text-sm text-muted">{f.raisedBy ? f.raisedBy.name ?? '—' : t('review.rules')}</span>
                          </div>
                          {(f.note || f.message.excerpt) && <p className="mt-0.5 line-clamp-2 text-[15px] text-ink-2">{f.note ? `“${f.note}”` : f.message.excerpt}</p>}
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            {f.message.urgencyLevel && <UrgencyBadge urgency={f.message.urgencyLevel} />}
                            <span className="text-sm text-muted tabular-nums">{status === 'OPEN' ? `${t('review.waiting')} ${minutesAgo(f.createdAt)}` : f.resolvedAt ? when(f.resolvedAt) : ''}</span>
                          </div>
                        </div>
                        <ChevronRight size={20} aria-hidden="true" className="mt-1 shrink-0 text-muted" />
                      </button>
                    </li>))}
                </ul>)}
          {cursor && <div className="mt-4 text-center"><Button variant="secondary" onClick={() => void more()}>{t('common.more')}</Button></div>}
        </section>
        <aside aria-label={t('review.decision')} className={cx('min-w-0', !current && 'hidden lg:block')}>
          {current ? <FlagDetail key={current.id} flag={current} onBack={() => setSelected(null)} onSaved={onSaved} />
            : <p className="hidden border-y border-line py-10 text-center text-muted lg:block">{rows.length ? t('review.decision') : ''}</p>}
        </aside>
      </div>
    </AppShell>
  );
}

function FlagDetail({ flag, onBack, onSaved }: { flag: Flag; onBack(): void; onSaved(id: string): void }) {
  const t = useT();
  const [decision, setDecision] = useState<'RESOLVED' | 'DISMISSED' | null>(null); const [resolution, setResolution] = useState('');
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<ApiError | null>(null);
  const open = flag.status === 'OPEN';

  async function save(e: FormEvent) {
    e.preventDefault(); if (!decision) return;
    setBusy(true); setErr(null);
    try { await api.patch(`/admin/review-queue/${flag.id}`, { status: decision, resolution: resolution.trim() }); onSaved(flag.id); }
    catch (x) { setErr(x as ApiError); } finally { setBusy(false); }
  }

  return (
    <div className="flex flex-col gap-5">
      <button type="button" onClick={onBack} className="inline-flex min-h-11 items-center gap-1 self-start font-semibold text-brand-800 lg:hidden"><ArrowLeft size={18} aria-hidden="true" />{t('common.back')}</button>
      <div>
        <h2 className="text-xl font-semibold">{t(`flag.reason.${flag.reason}`)}</h2>
        <p className="text-sm text-muted">{flag.raisedBy ? flag.raisedBy.name ?? '—' : t('review.rules')} · {t('review.raisedAgo', { ago: when(flag.createdAt) })}</p>
      </div>

      <section className="flex flex-col gap-3 border-t border-line pt-4">
        <h3 className="text-base font-semibold">{t('review.whatHappened')}</h3>
        {flag.note && <div><div className="text-sm font-semibold text-muted">{t('review.reporterNote')}</div><p className="text-[15px]">“{flag.note}”</p></div>}
        <div>
          <div className="text-sm font-semibold text-muted">{t('review.aiSaid')}</div>
          {flag.message.urgencyLevel && <div className="my-1.5"><UrgencyBadge urgency={flag.message.urgencyLevel} /></div>}
          <p className="whitespace-pre-line text-[15px]">{flag.message.excerpt ?? t('review.noExcerpt')}</p>
        </div>
        <Link href={`/app/consultations/${flag.message.consultationId}`} className="inline-flex min-h-11 items-center self-start font-semibold text-brand-800 underline">{t('review.openConsultation')}</Link>
      </section>

      {open ? (
        <form onSubmit={save} className="flex flex-col gap-4 border-t border-line pt-4" noValidate>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-base font-semibold">{t('review.decision')}</legend>
            {(['RESOLVED', 'DISMISSED'] as const).map((d) => (
              <label key={d} className={cx('flex min-h-12 cursor-pointer items-center gap-3 rounded-md border px-3 text-[15px]', decision === d ? 'border-brand-800 bg-brand-50 font-semibold' : 'border-line-strong bg-surface')}>
                <input type="radio" name="decision" value={d} checked={decision === d} onChange={() => setDecision(d)} className="h-5 w-5 accent-[var(--color-brand-800)]" />
                {t(`review.decide.${d}` as StringKey)}
              </label>))}
          </fieldset>
          <Field label={t('review.resolution')} hint={t('review.resolutionHint')} htmlFor="rq-res" error={err?.fieldError('resolution')}>
            <Textarea id="rq-res" value={resolution} onChange={(e) => setResolution(e.target.value)} maxLength={2000} />
          </Field>
          {err && !err.fieldError('resolution') && <Alert>{err.message}</Alert>}
          <Button type="submit" loading={busy} disabled={!decision || resolution.trim().length < 3}>{t('review.save')}</Button>
        </form>
      ) : (
        <section className="border-t border-line pt-4">
          <h3 className="text-base font-semibold">{t(`review.status.${flag.status}`)}</h3>
          {flag.resolvedBy && flag.resolvedAt && <p className="text-sm text-muted">{t('review.decidedBy', { name: flag.resolvedBy.name ?? '—', when: when(flag.resolvedAt) })}</p>}
          {flag.resolution && <p className="mt-2 whitespace-pre-line text-[15px]">{flag.resolution}</p>}
        </section>
      )}
    </div>
  );
}
