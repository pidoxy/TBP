import { useState } from 'react';
import type { ClinicalSupportResponseV1, TriageRecommendationResponseV1 } from '@aidcare/contracts';
import { api, ApiError } from '@/lib/api';
import { useT } from '@/lib/lang';
import type { Chat } from '@/lib/types';
import { SpeakButton } from './SpeakButton';
import { Alert, Badge, Button, Field, Select, Textarea } from './ui';

const LIGHT = {
  GREEN: { box: 'border-emerald-600 bg-emerald-50', text: 'text-emerald-900', icon: '✔' },
  AMBER: { box: 'border-amber-500 bg-amber-50', text: 'text-amber-900', icon: '▲' },
  RED: { box: 'border-red-600 bg-red-50', text: 'text-red-900', icon: '⚠' },
} as const;

/** Urgency is conveyed by icon + words + colour (never colour alone, NFR-06). */
export function TriageResult({ r, chat }: { r: TriageRecommendationResponseV1; chat: Chat }) {
  const t = useT(); const rec = r.triage_recommendation; const L = LIGHT[rec.traffic_light];
  return (
    <div className={`rounded-xl border-2 p-4 ${L.box}`}>
      <div className={`flex flex-wrap items-center gap-2 text-lg font-bold ${L.text}`}>
        <span aria-hidden="true" className="text-2xl">{L.icon}</span><span>{t(`urgency.${rec.urgency_level}` as never)}</span>
        <span className="text-sm font-medium opacity-80">· {t(`light.${rec.traffic_light}` as never)}</span>
      </div>
      {rec.emergency_instruction && <p className="mt-2 whitespace-pre-line rounded-lg bg-white/70 p-3 text-base font-semibold text-red-900">{rec.emergency_instruction}</p>}
      {rec.referral_label && rec.urgency_level !== 'ROUTINE' && rec.urgency_level !== 'MONITOR' && <p className="mt-2 text-base font-semibold text-slate-900">➜ {t('report.goTo')}: {rec.referral_label}</p>}
      <p className="mt-3 text-slate-900">{rec.summary_of_findings}</p>
      {r.red_flags.filter((f) => !f.negated).length > 0 && (
        <div className="mt-3"><div className="text-sm font-semibold text-slate-700">{t('result.redFlags')}</div>
          <div className="mt-1 flex flex-wrap gap-1">{r.red_flags.filter((f) => !f.negated).map((f) => <Badge key={f.id} tone="red">{f.id.replace('RF-', '').replaceAll('-', ' ').toLowerCase()}</Badge>)}</div></div>)}
      {rec.recommended_actions_for_chw.length > 0 && (
        <div className="mt-3"><div className="text-sm font-semibold text-slate-700">{t('result.actions')}</div>
          <ol className="mt-1 list-decimal space-y-1 pl-5 text-slate-900">{rec.recommended_actions_for_chw.map((a, i) => <li key={i}>{a.replace(/^\s*\d+[.)]\s*/, '')}</li>)}</ol></div>)}
      {rec.important_notes_for_chw && rec.important_notes_for_chw.length > 0 && <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-slate-700">{rec.important_notes_for_chw.map((n, i) => <li key={i}>{n}</li>)}</ul>}
      <div className="mt-3 text-sm text-slate-600">
        {rec.key_guideline_references.length ? <><span className="font-semibold">{t('result.refs')}:</span> {rec.key_guideline_references.join(' · ')}</> : <span>{t('result.noMatch')}</span>}
        {rec.urgency_source !== 'LLM' && <div className="mt-1 font-medium text-red-800">⚑ {t('result.byRules')}</div>}
      </div>
      <details className="mt-3 text-sm"><summary className="cursor-pointer font-medium text-slate-700">{t('result.careNote')}</summary><p className="mt-2 whitespace-pre-line rounded bg-white/70 p-2 text-slate-800">{r.care_note_en}</p></details>
      {rec.spoken_text && <SpeakButton messageId={chat.id} />}
      <ReviewBar chat={chat} />
    </div>
  );
}

export function ClinicalResult({ r, chat }: { r: ClinicalSupportResponseV1; chat: Chat }) {
  const t = useT(); const d = r.clinical_support_details;
  const alerts = [...d.alerts_and_flags, ...(r.rule_alerts ?? [])];
  const Sources = ({ s }: { s: string[] }) => <span className="block text-xs text-slate-500">{t('clin.sources')}: {s.join(' · ')}</span>;
  return (
    <div className="rounded-xl border border-slate-300 bg-white p-4">
      {alerts.length > 0 && <div className="mb-3 rounded-lg border-2 border-red-500 bg-red-50 p-3"><div className="font-semibold text-red-900">⚠ {t('clin.alerts')}</div><ul className="mt-1 list-disc pl-5 text-red-900">{alerts.map((a, i) => <li key={i}>{a}</li>)}</ul></div>}
      {d.potential_conditions.length > 0 && <Section title={t('clin.conditions')}>{d.potential_conditions.map((c, i) => <li key={i}><b>{c.name}</b> — {c.reasoning}<Sources s={c.source_ref} /></li>)}</Section>}
      {d.suggested_investigations.length > 0 && <Section title={t('clin.investigations')}>{d.suggested_investigations.map((c, i) => <li key={i}><b>{c.test}</b> — {c.rationale}<Sources s={c.source_ref} /></li>)}</Section>}
      {d.medication_considerations_info.length > 0 && <Section title={t('clin.meds')}>{d.medication_considerations_info.map((c, i) => <li key={i}><b>{c.drug_class_or_info}</b> — {c.details}<Sources s={c.source_ref} /></li>)}</Section>}
      <div className="mt-3"><div className="text-sm font-semibold text-slate-700">{t('clin.summary')}</div><p className="text-slate-900">{d.differential_summary_for_doctor}</p></div>
      <ReviewBar chat={chat} />
    </div>
  );
}
const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (<div className="mt-3"><div className="text-sm font-semibold text-slate-700">{title}</div><ul className="mt-1 list-disc space-y-2 pl-5 text-slate-900">{children}</ul></div>);

/** Review state + actions: clinicians accept/dismiss; anyone can report a problem. */
function ReviewBar({ chat }: { chat: Chat }) {
  const t = useT(); const [state, setState] = useState(chat.reviewState); const [flagOpen, setFlagOpen] = useState(false); const [reason, setReason] = useState('INCORRECT'); const [note, setNote] = useState('');
  const [msg, setMsg] = useState<string | null>(null); const [err, setErr] = useState<string | null>(null);
  async function review(action: 'ACCEPT' | 'DISMISS') {
    setErr(null);
    try { await api.post(`/messages/${chat.id}/review`, { action, note: note || undefined }); setState('REVIEWED'); } catch (e) { setErr((e as ApiError).message); }
  }
  async function flag() {
    setErr(null);
    try { await api.post(`/messages/${chat.id}/flag`, { reason, note: note || undefined }); setMsg(t('result.reportSent')); setFlagOpen(false); } catch (e) { setErr((e as ApiError).message); }
  }
  return (
    <div className="mt-4 border-t border-black/10 pt-3">
      <div className="flex flex-wrap items-center gap-2"><Badge tone={state === 'REVIEWED' ? 'green' : 'amber'}>{state === 'REVIEWED' ? t('result.reviewed') : t('result.draft')}</Badge>
        <button className="text-sm text-slate-600 underline" onClick={() => setFlagOpen((o) => !o)}>{t('result.report')}</button>
        {state === 'DRAFT' && <ReviewButtons onReview={review} />}</div>
      {msg && <p className="mt-2 text-sm text-emerald-800">{msg}</p>}
      {err && <Alert>{err}</Alert>}
      {flagOpen && (
        <div className="mt-2 flex flex-col gap-2">
          <Field label={t('result.report')} htmlFor={`r-${chat.id}`}><Select id={`r-${chat.id}`} value={reason} onChange={(e) => setReason(e.target.value)}>{['INCORRECT', 'UNSAFE', 'MISSED_RED_FLAG', 'BAD_TRANSLATION', 'BAD_TRANSCRIPT', 'OTHER'].map((r) => <option key={r} value={r}>{r.replaceAll('_', ' ').toLowerCase()}</option>)}</Select></Field>
          <Field label={t('result.reviewNote')} htmlFor={`n-${chat.id}`}><Textarea id={`n-${chat.id}`} value={note} onChange={(e) => setNote(e.target.value)} className="min-h-16" /></Field>
          <div><Button variant="secondary" onClick={flag}>{t('common.send')}</Button></div>
        </div>)}
    </div>
  );
}
import { useAuth } from '@/lib/auth';
function ReviewButtons({ onReview }: { onReview(a: 'ACCEPT' | 'DISMISS'): void }) {
  const t = useT(); const { can } = useAuth();
  if (!can('messages.review')) return null;
  return <><Button className="min-h-9 px-3 text-sm" onClick={() => onReview('ACCEPT')}>{t('result.accept')}</Button><Button variant="secondary" className="min-h-9 px-3 text-sm" onClick={() => onReview('DISMISS')}>{t('result.dismiss')}</Button></>;
}
