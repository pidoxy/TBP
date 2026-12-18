import { useState } from 'react';
import type { ClinicalSupportResponseV1, ReferralLevel, TriageRecommendationResponseV1 } from '@aidcare/contracts';
import { Check } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useT } from '@/lib/lang';
import type { StringKey } from '@/lib/strings.en';
import type { Chat } from '@/lib/types';
import { bullets, BtnRow, Section as Sec, smallBtn } from './chat';
import { MonoLabel } from './editorial';
import { SpeakButton } from './SpeakButton';
import { ReportPdfButton } from './ReportActions';
import { Alert, Button, Field, pillCls, Select, Textarea, cx } from './ui';

const Section = (p: React.ComponentProps<typeof Sec>) => <Sec as="h3" {...p} />;

type Level = 'ACT' | 'REFER' | 'OK';
const levelOf = (u: string): Level => (u === 'URGENT' || u === 'EMERGENCY' ? 'ACT' : u === 'REFER' ? 'REFER' : 'OK');

/** Editorial result section: a Space Mono micro-label over its content, matching the Figma triage layout. */
const EResult = ({ label, children, role, ariaLabel }: { label: string; children: React.ReactNode; role?: string; ariaLabel?: string }) => (
  <section role={role} aria-label={ariaLabel} className="flex flex-col gap-2.5 px-6 py-5">
    <MonoLabel>{label}</MonoLabel>
    <div className="text-[15px] leading-relaxed text-ink">{children}</div>
  </section>
);

type Tone = { text: string; dot: string; soft: string };
const TONES: Record<string, Tone> = {
  emergency: { text: 'text-emergency', dot: 'bg-emergency', soft: 'bg-emergency/[0.07]' },
  urgent: { text: 'text-urgent', dot: 'bg-urgent', soft: 'bg-urgent/[0.08]' },
  monitor: { text: 'text-monitor', dot: 'bg-monitor', soft: 'bg-monitor/[0.08]' },
  routine: { text: 'text-muted', dot: 'bg-muted', soft: 'bg-surface' },
};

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
  const tone = TONES[rec.urgency_level === 'EMERGENCY' ? 'emergency' : (rec.urgency_level === 'URGENT' || lvl === 'REFER') ? 'urgent' : rec.urgency_level === 'MONITOR' ? 'monitor' : 'routine'];
  return (
    <section role="region" aria-label={t('result.regionAria', { urgency: `${word}. ${sub}`, dest: destName || '—' })}
      className="overflow-hidden rounded-[20px] border border-line bg-raised text-ink shadow-float">
      {/* Urgency header — the one thing the worker must read first. */}
      <header className={cx('flex flex-col gap-2 border-b border-line px-6 py-5', tone.soft)}>
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className={cx('size-2.5 shrink-0 rounded-full', tone.dot)} aria-hidden="true" />
            <MonoLabel>{t('consult.urgency')}</MonoLabel>
          </div>
          <SpeakButton messageId={chat.id} />
        </div>
        <p className="text-[26px] font-semibold leading-tight tracking-[-0.01em]"><span className={tone.text}>{word}.</span> <span className="font-normal text-ink-2">{sub}</span></p>
        {rec.urgency_source !== 'LLM' && <p className="font-mono text-[11.5px] uppercase tracking-[0.14em] text-ink-2">{t('result.safetyRaised')}</p>}
      </header>

      <div className="divide-y divide-line">
        {noMatch && <EResult label={t('result.noMatchTitle')}>{t('result.noMatchBody')}</EResult>}
        {rec.emergency_instruction && (
          <EResult label={t('result.official')} role="note" ariaLabel={t('result.official')}>
            <ul className={bullets}>{rec.emergency_instruction.split('\n').filter((l) => l.trim()).map((line, i) => <li key={i}>{line}</li>)}</ul>
          </EResult>)}
        {showDest && (
          <EResult label={t('result.goTo')}>
            <span className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3.5 py-1.5 text-[15px] font-medium text-ink">
              <span className={cx('size-1.5 rounded-full', tone.dot)} aria-hidden="true" />{destName}</span>
          </EResult>)}
        <EResult label={t('result.actions')}>
          <ol className="flex list-none flex-col gap-3 text-[15px] leading-relaxed">
            {steps.map((s, i) => (
              <li key={i} className="flex gap-3">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-surface font-mono text-[12px] text-ink-2" aria-hidden="true">{i + 1}</span>
                <span className="pt-0.5">{s}</span>
              </li>))}
          </ol>
        </EResult>
        {flags.length > 0 && (
          <EResult label={t('clin.alerts')}>
            <div className="flex flex-wrap gap-2">{flags.map((f) => (
              <span key={f} className="inline-flex items-center gap-1.5 rounded-full bg-emergency/[0.08] px-3 py-1 text-[13px] font-medium capitalize text-emergency">
                <span className="size-1.5 rounded-full bg-emergency" aria-hidden="true" />{f}</span>))}</div>
          </EResult>)}
        {open && (
          <>
            {!!rec.important_notes_for_chw?.length && (
              <div className="px-6 py-5"><ul className={bullets}>{rec.important_notes_for_chw.map((n, i) => <li key={i}>{n}</li>)}</ul></div>)}
            <EResult label={t('result.careNote')}><p className="whitespace-pre-line leading-relaxed">{r.care_note_en}</p></EResult>
            {!noMatch && <EResult label={t('result.source')}><p className="text-[13px] leading-relaxed text-ink-2">{rec.key_guideline_references.join(' · ')}</p></EResult>}
            <div className="px-6 pt-5"><ContextUsed r={r} /></div>
            <div className="px-6 py-5"><p className="text-[13px] leading-relaxed text-muted">{t('result.guidanceOnly')}</p></div>
          </>)}
      </div>

      <div className="flex flex-col gap-4 border-t border-line px-6 py-5">
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="inline-flex min-h-9 items-center self-start text-[15px] font-medium text-accent underline-offset-2 hover:underline">{open ? t('result.showLess') : t('result.showMore')}</button>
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

