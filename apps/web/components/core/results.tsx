import { useState } from 'react';
import type { ClinicalSupportResponseV1, ReferralLevel, TriageRecommendationResponseV1 } from '@aidcare/contracts';
import { Check } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useT } from '@/lib/lang';
import type { StringKey } from '@/lib/strings.en';
import type { Chat } from '@/lib/types';
import { bullets, BtnRow, Section as Sec, smallBtn } from './chat';
import { ReportPdfButton } from './ReportActions';
import { Alert, Button, Field, pillCls, Select, Textarea, cx } from './ui';

const Section = (p: React.ComponentProps<typeof Sec>) => <Sec as="h3" {...p} />;

type Level = 'ACT' | 'REFER' | 'OK';
const levelOf = (u: string): Level => (u === 'URGENT' || u === 'EMERGENCY' ? 'ACT' : u === 'REFER' ? 'REFER' : 'OK');

/** What the assessment was based on besides the words spoken: patient record fields and uploaded documents (never hidden from the worker). */
function ContextUsed({ r }: { r: { patient_context_used?: { has_medical_history?: boolean; has_allergies?: boolean; has_current_medications?: boolean }; documents_used?: { documentId: string; filename: string }[] } }) {
  const t = useT(); const c = r.patient_context_used; const docs = r.documents_used ?? [];
  const parts = [c?.has_allergies && t('result.ctx.allergies'), c?.has_medical_history && t('result.ctx.history'), c?.has_current_medications && t('result.ctx.meds')].filter(Boolean) as string[];
  if (!parts.length && !docs.length) return null;
  return (
    <div className="text-sm leading-5 text-muted" data-testid="context-used">
      <div>{t('result.ctx.title')}: {[...parts, ...docs.map((d) => d.filename)].join(' · ')}</div></div>
  );
}

export function TriageResult({ r, chat }: { r: TriageRecommendationResponseV1; chat: Chat }) {
  const t = useT(); const rec = r.triage_recommendation; const lvl = levelOf(rec.urgency_level);
  const [open, setOpen] = useState(false);
  const noMatch = rec.key_guideline_references.length === 0;
  const word = lvl === 'ACT' ? t('result.actNow') : lvl === 'REFER' ? t('result.refer') : t(rec.urgency_level === 'ROUTINE' ? 'result.routine' : 'result.monitor');
  const sub = lvl === 'ACT' ? t(rec.urgency_level === 'EMERGENCY' ? 'result.emergency' : 'result.urgent') : lvl === 'REFER' ? t('result.referSub') : t('result.lowerSub');
  const level = rec.referral_level as ReferralLevel | undefined; const showDest = !!level && lvl !== 'OK'; const destName = level ? t(`dest.${level}` as never) : '';
  const steps = rec.recommended_actions_for_chw.map((a) => a.replace(/^\s*\d+[.)]\s*/, ''));
  const flags = [...new Set(r.red_flags.filter((f) => !f.negated).map((f) => f.id.replace('RF-', '').replaceAll('-', ' ').toLowerCase()))];
  return (
    <section role="region" aria-label={t('result.regionAria', { urgency: `${word}. ${sub}`, dest: destName || '—' })} className="flex flex-col gap-10 text-ink">
      <Section title={t('consult.urgency')}><ul className={bullets}><li><span className="font-medium">{word}</span>. {sub}</li>{rec.urgency_source !== 'LLM' && <li>{t('result.safetyRaised')}</li>}</ul></Section>
      {noMatch && <Section title={t('result.noMatchTitle')}><ul className={bullets}><li>{t('result.noMatchBody')}</li></ul></Section>}
      {rec.emergency_instruction && (
        <Section role="note" aria-label={t('result.official')} title={t('result.official')}><ul className={bullets}>{rec.emergency_instruction.split('\n').filter((l) => l.trim()).map((line, i) => <li key={i}>{line}</li>)}</ul></Section>)}
      {showDest && <Section title={t('result.goTo')}><ul className={bullets}><li>{destName}</li></ul></Section>}
      <Section title={t('result.actions')}><ol className="list-decimal space-y-3 pl-[26px] text-base leading-5">{steps.map((s, i) => <li key={i}>{s}</li>)}</ol></Section>
      {flags.length > 0 && <Section title={t('clin.alerts')}><ul className={bullets}>{flags.map((f) => <li key={f} className="first-letter:uppercase">{f}</li>)}</ul></Section>}
      {open && (
        <>
          {!!rec.important_notes_for_chw?.length && <ul className={bullets}>{rec.important_notes_for_chw.map((n, i) => <li key={i}>{n}</li>)}</ul>}
          {!noMatch && <Section title={t('result.source')}><p className="text-sm leading-5 text-muted">{rec.key_guideline_references.join(' · ')}</p></Section>}
          <ContextUsed r={r} />
          <Section title={t('result.careNote')}><p className="whitespace-pre-line text-base leading-6">{r.care_note_en}</p></Section>
          <p className="text-sm leading-5 text-muted">{t('result.guidanceOnly')}</p>
        </>)}
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="inline-flex min-h-11 items-center self-start text-base underline underline-offset-2">{open ? t('result.showLess') : t('result.showMore')}</button>
      <ReviewBar chat={chat} />
    </section>
  );
}

type ItemNote = { decision: 'KEEP' | 'DISMISS'; note?: string };
const parseItems = (raw?: string | null): Record<string, ItemNote> => {
  try { const j = JSON.parse(raw ?? '{}') as { items?: { key: string; decision: 'KEEP' | 'DISMISS'; note?: string }[] }; return Object.fromEntries((j.items ?? []).map((i) => [i.key, { decision: i.decision, note: i.note }])); } catch { return {}; }
};

export function ClinicalResult({ r, chat }: { r: ClinicalSupportResponseV1; chat: Chat }) {
  const t = useT(); const d = r.clinical_support_details; const { can } = useAuth();
  const [perItem, setPerItem] = useState(false); const [ann, setAnn] = useState<Record<string, ItemNote>>({}); const reviewed = chat.reviewState === 'REVIEWED';
  const saved = parseItems(chat.reviewNote); const editable = can('messages.review') && !reviewed;
  /** FR-CLN-05: per-item decision and note. Dismissed items are struck through; decisions are saved when the clinician reviews the whole output. */
  const Item = ({ k, children }: { k: string; children: React.ReactNode }) => {
    const a = (reviewed ? saved[k] : ann[k]) as ItemNote | undefined;
    return (
      <li className={cx(a?.decision === 'DISMISS' && 'opacity-60')}>
        <div className={cx(a?.decision === 'DISMISS' && 'line-through')}>{children}</div>
        {editable && perItem && (
          <div className="mt-2 flex flex-wrap items-center gap-2" data-testid={`item-${k}`}>
            {(['KEEP', 'DISMISS'] as const).map((d) => (
              <button key={d} type="button" aria-pressed={a?.decision === d} onClick={() => setAnn((m) => ({ ...m, [k]: { ...m[k], decision: m[k]?.decision === d ? undefined as never : d } }))} className={pillCls(a?.decision === d)}>{t(d === 'KEEP' ? 'result.itemKeep' : 'result.itemDismiss')}</button>))}
            <input aria-label={t('result.itemNote')} placeholder={t('result.itemNote')} maxLength={500} value={ann[k]?.note ?? ''} onChange={(e) => setAnn((m) => ({ ...m, [k]: { ...m[k], note: e.target.value } }))} className="min-h-11 min-w-0 flex-1 rounded-2xl bg-subtle px-4 text-sm placeholder:text-hint" />
          </div>)}
        {reviewed && a?.note && <p className="mt-0.5 text-sm italic text-ink-2">{t('result.itemNote')}: {a.note}</p>}
      </li>
    );
  };
  const items = Object.entries(ann).filter(([, v]) => v.decision || v.note?.trim()).map(([key, v]) => ({ key, decision: v.decision ?? 'KEEP', note: v.note?.trim() || undefined }));
  const ruleAlerts = r.rule_alerts ?? []; const aiNotes = d.alerts_and_flags;
  const Sources = ({ s }: { s: string[] }) => <span className="mt-1 block text-sm leading-5 text-muted">{t('clin.sources')}: {s.join(' · ')}</span>;
  return (
    <section className="flex flex-col gap-10 text-base leading-5 text-ink">
      {/* Deterministic safety alerts (rules, red flags, allergy conflicts) come first; the model's own notes sit under an AI heading. */}
      {ruleAlerts.length > 0 && <Section role="alert" title={t('clin.alerts')}><ul className={bullets}>{ruleAlerts.map((a, i) => <li key={i}>{a}</li>)}</ul></Section>}
      {d.potential_conditions.length > 0 && <Section title={t('clin.conditions')}><ul className={bullets}>{d.potential_conditions.map((c, i) => <Item key={i} k={`conditions:${i}`}>{c.name}: {c.reasoning}<Sources s={c.source_ref} /></Item>)}</ul></Section>}
      {d.suggested_investigations.length > 0 && <Section title={t('clin.investigations')}><ul className={bullets}>{d.suggested_investigations.map((c, i) => <Item key={i} k={`investigations:${i}`}>{c.test}: {c.rationale}<Sources s={c.source_ref} /></Item>)}</ul></Section>}
      {d.medication_considerations_info.length > 0 && <Section title={t('clin.meds')}><ul className={bullets}>{d.medication_considerations_info.map((c, i) => <Item key={i} k={`medications:${i}`}>{c.drug_class_or_info}: {c.details}<Sources s={c.source_ref} /></Item>)}</ul></Section>}
      {aiNotes.length > 0 && <Section title={t('clin.aiNotes')}><ul className={bullets}>{aiNotes.map((a, i) => <li key={i}>{a}</li>)}</ul></Section>}
      {r.medicine_availability && r.medicine_availability.length > 0 && (
        <Section data-testid="neml" title={t('clin.neml')}>
          <ul className={bullets}>{r.medicine_availability.map((m) => <li key={m.medicine}>{m.medicine}: {m.lists.join(', ')}{m.forms[0] ? ` · ${m.forms[0]}` : ''}<span className="mt-1 block text-sm text-muted">{m.source}</span></li>)}</ul>
          <a href="https://greenbook.nafdac.gov.ng/" target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex min-h-11 items-center underline underline-offset-2">{t('clin.nafdac')}</a>
        </Section>)}
      <ContextUsed r={r} />
      {editable && <button type="button" aria-expanded={perItem} onClick={() => setPerItem((o) => !o)} className="inline-flex min-h-11 items-center self-start underline underline-offset-2">{t('result.reviewItems')}</button>}
      <ReviewBar chat={chat} items={items} />
    </section>
  );
}

/** Review state + actions: clinicians accept/dismiss; anyone can report a problem. AI text always says it is a draft until reviewed. */
function ReviewBar({ chat, items }: { chat: Chat; items?: { key: string; decision: 'KEEP' | 'DISMISS'; note?: string }[] }) {
  const t = useT(); const { can } = useAuth(); const [state, setState] = useState(chat.reviewState); const [flagOpen, setFlagOpen] = useState(false); const [reason, setReason] = useState('INCORRECT'); const [note, setNote] = useState('');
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
    <div className="flex flex-col gap-5">
      <p className="text-sm leading-5 text-muted">{state === 'REVIEWED' ? <><Check size={14} aria-hidden="true" className="mr-1.5 inline" />{t('result.reviewed')}</> : t('result.draft')}. <button type="button" className="relative text-ink underline after:absolute after:-inset-3 after:content-['']" onClick={() => setFlagOpen((o) => !o)}>{t('result.report')}</button></p>
      <BtnRow>
        {state === 'DRAFT' && can('messages.review') && <><button type="button" className={smallBtn} onClick={() => void review('ACCEPT')}>{t('result.accept')}</button><button type="button" className={smallBtn} onClick={() => void review('DISMISS')}>{t('result.dismiss')}</button></>}
        {can('reports.generate') && <ReportPdfButton consultationId={chat.consultationId} />}
      </BtnRow>
      {msg && <p role="status" className="mt-2 text-sm text-ink">{msg}</p>}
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

