import { useState } from 'react';
import type { ClinicalSupportResponseV1, ReferralLevel, TriageRecommendationResponseV1 } from '@aidcare/contracts';
import { ArrowRight, BookOpen, FileText, Building2, Check, ChevronDown, ChevronUp, CircleAlert, CircleCheck, Flag, Hospital, House, OctagonAlert, ShieldCheck, Stethoscope, TriangleAlert, type LucideIcon } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useT } from '@/lib/lang';
import type { StringKey } from '@/lib/strings.en';
import type { Chat } from '@/lib/types';
import { SpeakButton } from './SpeakButton';
import { Alert, Badge, Button, Field, Select, Textarea, cx } from './ui';

type Level = 'ACT' | 'REFER' | 'OK';
const levelOf = (u: string): Level => (u === 'URGENT' || u === 'EMERGENCY' ? 'ACT' : u === 'REFER' ? 'REFER' : 'OK');

/** Urgency is shape + word + fill: octagon (Act now), triangle (Refer), circle (Monitor). Readable in greyscale (design system v1). */
const BAND: Record<Level, { icon: LucideIcon; wrap: string; band: string; border: string }> = {
  ACT: { icon: OctagonAlert, wrap: 'border-act', band: 'bg-act text-white', border: 'border-act' },
  REFER: { icon: TriangleAlert, wrap: 'border-refer', band: 'bg-refer text-refer-on', border: 'border-refer' },
  OK: { icon: CircleCheck, wrap: 'border-ok-line', band: 'bg-ok-tint text-ok-fg', border: 'border-ok-line' },
};
const DEST_ICON: Record<ReferralLevel, LucideIcon> = { HOME: House, LOCAL_CLINIC: Stethoscope, DISTRICT_HOSPITAL: Hospital, SPECIALISED_FACILITY: Building2 };

/** What the assessment was based on besides the words spoken: patient record fields and uploaded documents (never hidden from the worker). */
function ContextUsed({ r }: { r: { patient_context_used?: { has_medical_history?: boolean; has_allergies?: boolean; has_current_medications?: boolean }; documents_used?: { documentId: string; filename: string }[] } }) {
  const t = useT(); const c = r.patient_context_used; const docs = r.documents_used ?? [];
  const parts = [c?.has_allergies && t('result.ctx.allergies'), c?.has_medical_history && t('result.ctx.history'), c?.has_current_medications && t('result.ctx.meds')].filter(Boolean) as string[];
  if (!parts.length && !docs.length) return null;
  return (
    <div className="flex items-start gap-2 text-sm leading-snug text-ink-2" data-testid="context-used"><FileText size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
      <div><b>{t('result.ctx.title')}:</b> {[...parts, ...docs.map((d) => d.filename)].join(' · ')}</div></div>
  );
}

export function TriageResult({ r, chat }: { r: TriageRecommendationResponseV1; chat: Chat }) {
  const t = useT(); const rec = r.triage_recommendation; const lvl = levelOf(rec.urgency_level); const B = rec.urgency_level === 'URGENT' ? { ...BAND.ACT, wrap: 'border-urgent', band: 'bg-urgent text-white' } : rec.urgency_level === 'MONITOR' ? { ...BAND.OK, wrap: 'border-monitor', band: 'bg-subtle text-monitor' } : BAND[lvl]; const Icon = B.icon;
  const [open, setOpen] = useState(false);
  const noMatch = rec.key_guideline_references.length === 0;
  const word = lvl === 'ACT' ? t('result.actNow') : lvl === 'REFER' ? t('result.refer') : t(rec.urgency_level === 'ROUTINE' ? 'result.routine' : 'result.monitor');
  const sub = lvl === 'ACT' ? t(rec.urgency_level === 'EMERGENCY' ? 'result.emergency' : 'result.urgent') : lvl === 'REFER' ? t('result.referSub') : t('result.lowerSub');
  const level = rec.referral_level as ReferralLevel | undefined; const showDest = !!level && lvl !== 'OK';
  const DestIcon = level ? DEST_ICON[level] : House; const destName = level ? t(`dest.${level}` as never) : '';
  const steps = rec.recommended_actions_for_chw.map((a) => a.replace(/^\s*\d+[.)]\s*/, ''));
  const flags = [...new Set(r.red_flags.filter((f) => !f.negated).map((f) => f.id.replace('RF-', '').replaceAll('-', ' ').toLowerCase()))];
  const hasMore = steps.length > 1 || flags.length > 0 || !!rec.important_notes_for_chw?.length || !noMatch;
  const aria = t('result.regionAria', { urgency: `${word}. ${sub}`, dest: destName || '—' });
  return (
    <section role="region" aria-label={aria} className={cx('flex-none overflow-hidden rounded-md border-2 bg-surface ', B.wrap)}>
      <div className={cx('flex items-start gap-3 p-4', B.band)}>
        <Icon size={30} aria-hidden="true" className="mt-0.5 shrink-0" />
        <div className="min-w-0 flex-1">
          <div className="text-[22px] font-semibold leading-tight">{word}</div>
          <div className="text-sm font-semibold leading-snug">{sub}</div>
          {rec.urgency_source !== 'LLM' && <div className="mt-0.5 flex items-center gap-1 text-[13px] font-semibold"><Flag size={13} aria-hidden="true" />{t('result.safetyRaised')}</div>}
        </div>
        <SpeakButton messageId={chat.id} />
      </div>

      <div className="flex flex-col gap-2.5 px-4 pb-4 pt-4">
        {noMatch && (
          <div className="rounded-md bg-refer-tint px-3.5 py-3 text-ink">
            <div className="text-base font-semibold">{t('result.noMatchTitle')}</div>
            <div className="text-[15px] leading-snug">{t('result.noMatchBody')}</div>
          </div>)}

        {rec.emergency_instruction && (
          <div role="note" aria-label={t('result.official')} className="rounded bg-subtle  outline outline-[1.5px] outline-ink">
            <div className="flex items-center gap-2 bg-ink px-3 py-1.5 text-[13px] font-semibold text-white"><ShieldCheck size={15} aria-hidden="true" />{t('result.official')}</div>
            <div className="px-3 py-2 text-[17px] font-semibold leading-snug [&>p+p]:mt-1 [&>p+p]:text-base [&>p+p]:font-medium [&>p+p]:text-ink-2">{rec.emergency_instruction.split('\n').map((line, i) => <p key={i}>{line}</p>)}</div>
          </div>)}

        {showDest && (
          <div className="flex items-center gap-3 rounded-md border-2 border-ink px-3 py-2">
            <DestIcon size={34} aria-hidden="true" className="shrink-0" />
            <div className="min-w-0 flex-1"><div className="text-sm font-semibold leading-tight text-muted">{t('result.goTo')}</div><div className="text-lg font-semibold leading-tight">{destName}</div></div>
            <ArrowRight size={22} aria-hidden="true" className="shrink-0" />
          </div>)}

        <ol className="flex flex-col gap-2.5">
          {(open ? steps : steps.slice(0, 1)).map((s, i) => (
            <li key={i} className="flex items-start gap-3"><span className="grid h-[30px] w-[30px] shrink-0 place-items-center rounded-full bg-ink text-[15px] font-semibold text-white">{i + 1}</span><span className="pt-[3px] text-base font-medium leading-snug">{s}</span></li>
          ))}
        </ol>

        {open && (
          <div className="flex flex-col gap-3">
            {flags.length > 0 && (
              <div className="flex flex-col gap-1.5"><div className="text-[15px] font-semibold">{t('result.warnTitle')}</div>
                <div className="flex flex-wrap gap-1.5">{flags.map((f) => <span key={f} className="inline-flex items-center gap-1.5 rounded-lg border border-act px-3 py-1.5 text-sm font-semibold text-act-fg"><CircleAlert size={15} aria-hidden="true" />{f}</span>)}</div></div>)}
            {rec.important_notes_for_chw && rec.important_notes_for_chw.length > 0 && <ul className="list-disc space-y-1 pl-5 text-[15px] text-ink-2">{rec.important_notes_for_chw.map((n, i) => <li key={i}>{n}</li>)}</ul>}
            {rec.key_guideline_references.length > 0 && <div className="flex items-start gap-2 text-sm leading-snug text-ink-2"><BookOpen size={16} aria-hidden="true" className="mt-0.5 shrink-0" /><div><b>{t('result.source')}:</b> <span className="font-mono text-[13px]">{rec.key_guideline_references.join(' · ')}</span></div></div>}
            <ContextUsed r={r} />
            <div className="text-sm text-ink-2">{t('result.guidanceOnly')}</div>
            <details className="text-sm"><summary className="min-h-11 cursor-pointer py-2 font-semibold text-ink-2">{t('result.careNote')}</summary><p className="whitespace-pre-line rounded-md bg-canvas p-2 text-ink">{r.care_note_en}</p></details>
          </div>)}

        {hasMore && (
          <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex min-h-11 items-center justify-center gap-1.5 rounded-md border border-line bg-canvas text-[15px] font-semibold text-ink">
            {open ? t('result.showLess') : t('result.showMore')}{open ? <ChevronUp size={18} aria-hidden="true" /> : <ChevronDown size={18} aria-hidden="true" />}
          </button>)}
        <ReviewBar chat={chat} />
      </div>
    </section>
  );
}

type ItemNote = { decision: 'KEEP' | 'DISMISS'; note?: string };
const parseItems = (raw?: string | null): Record<string, ItemNote> => {
  try { const j = JSON.parse(raw ?? '{}') as { items?: { key: string; decision: 'KEEP' | 'DISMISS'; note?: string }[] }; return Object.fromEntries((j.items ?? []).map((i) => [i.key, { decision: i.decision, note: i.note }])); } catch { return {}; }
};

export function ClinicalResult({ r, chat }: { r: ClinicalSupportResponseV1; chat: Chat }) {
  const t = useT(); const d = r.clinical_support_details; const { can } = useAuth();
  const [ann, setAnn] = useState<Record<string, ItemNote>>({}); const reviewed = chat.reviewState === 'REVIEWED';
  const saved = parseItems(chat.reviewNote); const editable = can('messages.review') && !reviewed;
  /** FR-CLN-05: per-item decision and note. Dismissed items are struck through; decisions are saved when the clinician reviews the whole output. */
  const Item = ({ k, children }: { k: string; children: React.ReactNode }) => {
    const a = (reviewed ? saved[k] : ann[k]) as ItemNote | undefined;
    return (
      <li className={cx(a?.decision === 'DISMISS' && 'opacity-60')}>
        <div className={cx(a?.decision === 'DISMISS' && 'line-through')}>{children}</div>
        {editable && (
          <div className="mt-1 flex flex-wrap items-center gap-2" data-testid={`item-${k}`}>
            <button type="button" aria-pressed={a?.decision === 'KEEP'} onClick={() => setAnn((m) => ({ ...m, [k]: { ...m[k], decision: m[k]?.decision === 'KEEP' ? undefined as never : 'KEEP' } }))} className={cx('min-h-11 rounded-md border px-3 text-sm font-semibold', a?.decision === 'KEEP' ? 'border-ok-line bg-ok-tint text-ok-fg' : 'border-line bg-surface text-ink-2')}>{t('result.itemKeep')}</button>
            <button type="button" aria-pressed={a?.decision === 'DISMISS'} onClick={() => setAnn((m) => ({ ...m, [k]: { ...m[k], decision: m[k]?.decision === 'DISMISS' ? undefined as never : 'DISMISS' } }))} className={cx('min-h-11 rounded-md border px-3 text-sm font-semibold', a?.decision === 'DISMISS' ? 'border-act bg-act-tint text-act-fg' : 'border-line bg-surface text-ink-2')}>{t('result.itemDismiss')}</button>
            <input aria-label={t('result.itemNote')} placeholder={t('result.itemNote')} maxLength={500} value={ann[k]?.note ?? ''} onChange={(e) => setAnn((m) => ({ ...m, [k]: { ...m[k], note: e.target.value } }))} className="min-h-11 min-w-0 flex-1 rounded-md border border-line-strong bg-surface px-2 text-sm" />
          </div>)}
        {reviewed && a?.note && <p className="mt-0.5 text-sm italic text-ink-2">{t('result.itemNote')}: {a.note}</p>}
      </li>
    );
  };
  const items = Object.entries(ann).filter(([, v]) => v.decision || v.note?.trim()).map(([key, v]) => ({ key, decision: v.decision ?? 'KEEP', note: v.note?.trim() || undefined }));
  const ruleAlerts = r.rule_alerts ?? []; const aiNotes = d.alerts_and_flags;
  const Sources = ({ s }: { s: string[] }) => <span className="mt-0.5 block font-mono text-[13px] text-muted">{t('clin.sources')}: {s.join(' · ')}</span>;
  const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (<div className="rounded-lg border border-dashed border-line-strong bg-canvas p-3.5"><h3 className="mb-1.5 text-base font-semibold">{title}</h3><ul className="space-y-2.5">{children}</ul></div>);
  return (
    <section className="flex flex-col gap-3 rounded-md border border-line bg-surface p-4">
      {/* Deterministic safety alerts (rules, red flags, allergy conflicts): solid, first. The model's own notes are AI text: dashed, labelled. */}
      {ruleAlerts.length > 0 && <div role="alert" className="rounded-lg border-2 border-ink bg-surface p-3"><div className="flex items-center gap-2 text-sm font-semibold text-act-fg"><OctagonAlert size={18} aria-hidden="true" />{t('clin.alerts')}</div><ul className="mt-1 list-disc pl-5 text-base font-semibold">{ruleAlerts.map((a, i) => <li key={i}>{a}</li>)}</ul></div>}
      {aiNotes.length > 0 && <div className="rounded-lg border border-dashed border-line-strong bg-canvas p-3"><div className="text-sm font-semibold text-ink-2">{t('clin.aiNotes')}</div><ul className="mt-1 list-disc pl-5 text-[15px]">{aiNotes.map((a, i) => <li key={i}>{a}</li>)}</ul></div>}
      {d.potential_conditions.length > 0 && <Section title={t('clin.conditions')}>{d.potential_conditions.map((c, i) => <Item key={i} k={`conditions:${i}`}><b>{c.name}</b> — {c.reasoning}<Sources s={c.source_ref} /></Item>)}</Section>}
      {d.suggested_investigations.length > 0 && <Section title={t('clin.investigations')}>{d.suggested_investigations.map((c, i) => <Item key={i} k={`investigations:${i}`}><b>{c.test}</b> — {c.rationale}<Sources s={c.source_ref} /></Item>)}</Section>}
      {d.medication_considerations_info.length > 0 && <Section title={t('clin.meds')}>{d.medication_considerations_info.map((c, i) => <Item key={i} k={`medications:${i}`}><b>{c.drug_class_or_info}</b> — {c.details}<Sources s={c.source_ref} /></Item>)}</Section>}
      {r.medicine_availability && r.medicine_availability.length > 0 && (
        <div className="rounded-lg border border-line bg-surface p-3" data-testid="neml">
          <h3 className="mb-1 text-sm font-semibold text-ink-2">{t('clin.neml')}</h3>
          <ul className="space-y-1.5 text-[15px]">{r.medicine_availability.map((m) => (
            <li key={m.medicine}><b>{m.medicine}</b> — {m.lists.join(', ')}{m.forms[0] ? <span className="text-ink-2"> · {m.forms[0]}</span> : null}
              <span className="block font-mono text-[12px] text-muted">{m.source}</span></li>))}</ul>
          <a href="https://greenbook.nafdac.gov.ng/" target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-brand-800 underline">{t('clin.nafdac')}</a>
        </div>)}
      <ContextUsed r={r} />
      <div><div className="text-sm font-semibold text-muted">{t('clin.summary')}</div><p className="text-base">{d.differential_summary_for_doctor}</p></div>
      <ReviewBar chat={chat} items={items} />
    </section>
  );
}

/** Review state + actions: clinicians accept/dismiss; anyone can report a problem. The AI-draft badge is dashed: AI text never looks official. */
function ReviewBar({ chat, items }: { chat: Chat; items?: { key: string; decision: 'KEEP' | 'DISMISS'; note?: string }[] }) {
  const t = useT(); const [state, setState] = useState(chat.reviewState); const [flagOpen, setFlagOpen] = useState(false); const [reason, setReason] = useState('INCORRECT'); const [note, setNote] = useState('');
  const [msg, setMsg] = useState<string | null>(null); const [err, setErr] = useState<string | null>(null);
  async function review(action: 'ACCEPT' | 'DISMISS') {
    setErr(null);
    try { await api.post(`/messages/${chat.id}/review`, { action, note: note || undefined, items: items?.length ? items : undefined }); setState('REVIEWED'); } catch (e) { setErr((e as ApiError).message); }
  }
  async function flag() {
    setErr(null);
    try { await api.post(`/messages/${chat.id}/flag`, { reason, note: note || undefined }); setMsg(t('result.reportSent')); setFlagOpen(false); } catch (e) { setErr((e as ApiError).message); }
  }
  return (
    <div className="border-t border-line pt-2.5">
      <div className="flex flex-wrap items-center gap-2">
        {state === 'REVIEWED'
          ? <Badge tone="green"><Check size={14} aria-hidden="true" />{t('result.reviewed')}</Badge>
          : <span className="inline-flex items-center rounded-lg border border-dashed border-line-strong bg-canvas px-2.5 py-0.5 text-sm font-semibold">{t('result.draft')}</span>}
        <button type="button" className="min-h-11 text-sm font-semibold text-ink-2 underline" onClick={() => setFlagOpen((o) => !o)}>{t('result.report')}</button>
      </div>
      {state === 'DRAFT' && <ReviewButtons onReview={review} />}
      {msg && <p role="status" className="mt-2 text-sm font-semibold text-ok-fg">{msg}</p>}
      {err && <div className="mt-2"><Alert>{err}</Alert></div>}
      {flagOpen && (
        <div className="mt-2 flex flex-col gap-2">
          <Field label={t('result.report')} htmlFor={`r-${chat.id}`}><Select id={`r-${chat.id}`} value={reason} onChange={(e) => setReason(e.target.value)}>{['INCORRECT', 'UNSAFE', 'MISSED_RED_FLAG', 'BAD_TRANSLATION', 'BAD_TRANSCRIPT', 'OTHER'].map((r) => <option key={r} value={r}>{t(`flag.reason.${r}` as StringKey)}</option>)}</Select></Field>
          <Field label={t('result.reviewNote')} htmlFor={`n-${chat.id}`}><Textarea id={`n-${chat.id}`} value={note} onChange={(e) => setNote(e.target.value)} className="min-h-16" /></Field>
          <div><Button variant="secondary" onClick={flag}>{t('common.send')}</Button></div>
        </div>)}
    </div>
  );
}

function ReviewButtons({ onReview }: { onReview: (a: 'ACCEPT' | 'DISMISS') => void }) {
  const t = useT(); const { can } = useAuth();
  if (!can('messages.review')) return null;
  return <div className="mt-2 flex gap-2"><Button size="sm" onClick={() => onReview('ACCEPT')}><Check size={16} aria-hidden="true" />{t('result.accept')}</Button><Button size="sm" variant="secondary" onClick={() => onReview('DISMISS')}>{t('result.dismiss')}</Button></div>;
}
