import { useState, type FormEvent } from 'react';
import { api, ApiError } from '@/lib/api';
import { offlineQueue } from '@/lib/offline/queue';
import { useT } from '@/lib/lang';
import type { Patient } from '@/lib/types';
import { Alert, Button, Field, Input, Select, Textarea } from './ui';

const GENDERS = ['FEMALE', 'MALE', 'OTHER', 'PREFER_NOT_TO_SAY'] as const;

/** `onQueued` (create only): when there is no network the new patient is saved in the offline queue instead (FR-OFF-02) and sent,
 *  with an Idempotency-Key, when the device is back online. */
export function PatientForm({ initial, onSaved, onCancel, onQueued }: { initial?: Patient; onSaved(p: Patient): void; onCancel(): void; onQueued?(): void }) {
  const t = useT();
  const [f, setF] = useState({
    firstName: initial?.firstName ?? '', lastName: initial?.lastName ?? '', dateOfBirth: initial?.dateOfBirth?.slice(0, 10) ?? '', gender: initial?.gender ?? 'FEMALE',
    phoneNumber: initial?.phoneNumber ?? '', allergies: initial?.allergies ?? '', medicalHistory: initial?.medicalHistory ?? '', currentMedications: initial?.currentMedications ?? '',
    consentDataUse: initial?.consentDataUse ?? false,
  });
  const [err, setErr] = useState<ApiError | null>(null); const [busy, setBusy] = useState(false);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((s) => ({ ...s, [k]: v }));
  const text = (k: 'phoneNumber' | 'allergies' | 'medicalHistory' | 'currentMedications') => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set(k, e.target.value);

  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setErr(null);
    const body = { ...f, phoneNumber: f.phoneNumber || null, allergies: f.allergies || null, medicalHistory: f.medicalHistory || null, currentMedications: f.currentMedications || null };
    try { onSaved(initial ? await api.patch<Patient>(`/patients/${initial.id}`, body) : await api.post<Patient>('/patients', body)); }
    catch (x) {
      if (!initial && onQueued && x instanceof ApiError && x.status === 0) {
        await offlineQueue().enqueue({ method: 'POST', path: '/patients', body, label: t('sync.newPatient', { name: `${f.firstName} ${f.lastName}`.trim() }) });
        onQueued();
      } else setErr(x as ApiError);
    } finally { setBusy(false); }
  }
  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      {err && !err.details.length && <Alert>{err.message}</Alert>}
      <div className="grid grid-cols-1 gap-4">
        <Field label={t('patient.firstName')} htmlFor="pf" error={err?.fieldError('firstName')}><Input id="pf" required value={f.firstName} onChange={(e) => set('firstName', e.target.value)} /></Field>
        <Field label={t('patient.lastName')} htmlFor="pl" error={err?.fieldError('lastName')}><Input id="pl" required value={f.lastName} onChange={(e) => set('lastName', e.target.value)} /></Field>
        <Field label={t('patient.dob')} htmlFor="pd" error={err?.fieldError('dateOfBirth')}><Input id="pd" type="date" required max={new Date().toISOString().slice(0, 10)} value={f.dateOfBirth} onChange={(e) => set('dateOfBirth', e.target.value)} /></Field>
        <Field label={t('patient.gender')} htmlFor="pg"><Select id="pg" value={f.gender} onChange={(e) => set('gender', e.target.value as never)}>{GENDERS.map((g) => <option key={g} value={g}>{t(`patient.gender.${g}` as never)}</option>)}</Select></Field>
      </div>
      <details className="border-b border-line pb-4" open={initial ? true : undefined}>
        <summary className="flex min-h-12 cursor-pointer items-center rounded-md capitalize border border-line px-4 text-base font-semibold text-brand-800">{t('common.optional')}</summary>
        <div className="mt-4 flex flex-col gap-4">
      <Field label={t('patient.phone')} htmlFor="pp" optionalLabel={t('common.optional')}><Input id="pp" type="tel" value={f.phoneNumber} onChange={text('phoneNumber')} /></Field>
      <Field label={t('patient.allergies')} htmlFor="pa" optionalLabel={t('common.optional')}><Input id="pa" value={f.allergies} onChange={text('allergies')} /></Field>
      <Field label={t('patient.history')} htmlFor="ph" optionalLabel={t('common.optional')}><Textarea id="ph" value={f.medicalHistory} onChange={text('medicalHistory')} /></Field>
      <Field label={t('patient.meds')} htmlFor="pm" optionalLabel={t('common.optional')}><Textarea id="pm" value={f.currentMedications} onChange={text('currentMedications')} /></Field>
        </div>
      </details>
      <label className="flex items-start gap-3 text-sm text-ink-2"><input type="checkbox" className="mt-1 h-5 w-5" checked={f.consentDataUse} onChange={(e) => set('consentDataUse', e.target.checked)} />{t('patient.consent')}</label>
      <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={onCancel}>{t('common.cancel')}</Button><Button type="submit" loading={busy} disabled={!f.firstName || !f.lastName || !f.dateOfBirth}>{t('common.save')}</Button></div>
    </form>
  );
}
