import { useState, type FormEvent } from 'react';
import { api, ApiError } from '@/lib/api';
import { offlineQueue } from '@/lib/offline/queue';
import { useT } from '@/lib/lang';
import type { Patient } from '@/lib/types';
import { Alert, Button, Field, Input, Select } from './ui';

const GENDERS = ['FEMALE', 'MALE', 'OTHER', 'PREFER_NOT_TO_SAY'] as const;

/** New or edited patient, on the create-an-account layout: indigo title, one line under it, pairs of fields, a pill at the left.
 *  `onQueued` (create only): when there is no network the new patient is saved in the offline queue instead (FR-OFF-02) and sent,
 *  with an Idempotency-Key, when the device is back online. */
export function PatientForm({ initial, onSaved, onCancel, onQueued }: { initial?: Patient; onSaved(p: Patient): void; onCancel(): void; onQueued?(): void }) {
  const t = useT();
  const [f, setF] = useState({
    firstName: initial?.firstName ?? '', lastName: initial?.lastName ?? '', dateOfBirth: initial?.dateOfBirth?.slice(0, 10) ?? '', gender: initial?.gender ?? 'FEMALE',
    phoneNumber: initial?.phoneNumber ?? '', address: initial?.address ?? '', allergies: initial?.allergies ?? '', medicalHistory: initial?.medicalHistory ?? '', currentMedications: initial?.currentMedications ?? '',
    consentDataUse: initial?.consentDataUse ?? false,
  });
  const [err, setErr] = useState<ApiError | null>(null); const [busy, setBusy] = useState(false);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((s) => ({ ...s, [k]: v }));
  const text = (k: 'firstName' | 'lastName' | 'dateOfBirth' | 'phoneNumber' | 'address' | 'allergies' | 'medicalHistory' | 'currentMedications') => (e: React.ChangeEvent<HTMLInputElement>) => set(k, e.target.value);

  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setErr(null);
    const body = { ...f, phoneNumber: f.phoneNumber || null, address: f.address || null, allergies: f.allergies || null, medicalHistory: f.medicalHistory || null, currentMedications: f.currentMedications || null };
    try { onSaved(initial ? await api.patch<Patient>(`/patients/${initial.id}`, body) : await api.post<Patient>('/patients', body)); }
    catch (x) {
      if (!initial && onQueued && x instanceof ApiError && x.status === 0) {
        await offlineQueue().enqueue({ method: 'POST', path: '/patients', body, label: t('sync.newPatient', { name: `${f.firstName} ${f.lastName}`.trim() }) });
        onQueued();
      } else setErr(x as ApiError);
    } finally { setBusy(false); }
  }
  const pair = 'grid grid-cols-2 items-end gap-2.5'; const opt = t('common.optional');
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-[697px] px-4 py-8 lg:py-20">
        <h1 className="text-[28px] font-medium leading-tight text-brand-800 sm:text-[32px]">{initial ? `${initial.firstName} ${initial.lastName}` : t('patients.new')}</h1>
        <p className="mt-1.5 text-base leading-5 text-ink-2">{!initial && `${t('patients.one')} `}<button type="button" onClick={onCancel} className="relative text-ink underline after:absolute after:-inset-3 after:content-['']">{initial ? t('common.cancel') : t('patients.searchLink')}</button></p>
        <form onSubmit={submit} className="mt-8 flex flex-col gap-8" noValidate>
          {err && !err.details.length && <Alert>{err.message}</Alert>}
          <div className={pair}>
            <Field label={t('patient.firstName')} htmlFor="pf" error={err?.fieldError('firstName')}><Input id="pf" required value={f.firstName} onChange={text('firstName')} /></Field>
            <Field label={t('patient.lastName')} htmlFor="pl" error={err?.fieldError('lastName')}><Input id="pl" required value={f.lastName} onChange={text('lastName')} /></Field>
          </div>
          <div className={pair}>
            <Field label={t('patient.dob')} htmlFor="pd" error={err?.fieldError('dateOfBirth')}><Input id="pd" type="date" required max={new Date().toISOString().slice(0, 10)} value={f.dateOfBirth} onChange={text('dateOfBirth')} /></Field>
            <Field label={t('patient.gender')} htmlFor="pg"><Select id="pg" value={f.gender} onChange={(e) => set('gender', e.target.value as never)}>{GENDERS.map((g) => <option key={g} value={g}>{t(`patient.gender.${g}` as never)}</option>)}</Select></Field>
          </div>
          <div className={pair}>
            <Field label={t('patient.phone')} htmlFor="pp" optionalLabel={opt} error={err?.fieldError('phoneNumber')}><Input id="pp" type="tel" value={f.phoneNumber} onChange={text('phoneNumber')} /></Field>
            <Field label={t('patient.address')} htmlFor="pad" optionalLabel={opt} error={err?.fieldError('address')}><Input id="pad" value={f.address} onChange={text('address')} /></Field>
          </div>
          <Field label={t('patient.allergies')} htmlFor="pa" optionalLabel={opt}><Input id="pa" value={f.allergies} onChange={text('allergies')} /></Field>
          <div className={pair}>
            <Field label={t('patient.history')} htmlFor="ph" optionalLabel={opt}><Input id="ph" value={f.medicalHistory} onChange={text('medicalHistory')} /></Field>
            <Field label={t('patient.meds')} htmlFor="pm" optionalLabel={opt}><Input id="pm" value={f.currentMedications} onChange={text('currentMedications')} /></Field>
          </div>
          <label className="flex items-start gap-3 text-base leading-5 text-ink-2"><input type="checkbox" className="h-5 w-5 shrink-0" checked={f.consentDataUse} onChange={(e) => set('consentDataUse', e.target.checked)} />{t('patient.consent')}</label>
          <Button type="submit" size="xl" className="self-start" loading={busy} disabled={!f.firstName || !f.lastName || !f.dateOfBirth}>{t('patient.save')}</Button>
        </form>
      </div>
    </div>
  );
}
