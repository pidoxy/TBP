import Link from 'next/link';
import { useRouter } from 'next/router';
import { useEffect, useRef, useState } from 'react';
import { AppShell, Splash } from '@/components/core/AppShell';
import { PatientForm } from '@/components/core/PatientForm';
import { Alert, Badge, Button, Card, ErrorAlert, Field, Modal, Select, Spinner, urgencyTone } from '@/components/core/ui';
import { api, ApiError } from '@/lib/api';
import { useRequireAuth } from '@/lib/auth';
import { useT } from '@/lib/lang';
import type { Consultation, DocumentRow, LanguageSetting, Page, Patient } from '@/lib/types';
import { useAsync } from '@/lib/useAsync';

const LANGS: LanguageSetting[] = ['EN', 'PCM', 'HA', 'YO', 'IG', 'MIXED'];
const docTone = (s: string) => (s === 'COMPLETED' ? 'green' : s === 'FAILED' ? 'red' : 'amber') as 'green' | 'red' | 'amber';

export default function PatientPage() {
  const t = useT(); const router = useRouter(); const id = router.query.id as string | undefined;
  const { me, loading: authLoading, can } = useRequireAuth();
  const enabled = !!me && !!id;
  const patient = useAsync((s) => (enabled ? api.get<Patient>(`/patients/${id}`, s) : Promise.resolve(null as never)), [id, !!me]);
  const consults = useAsync((s) => (enabled ? api.get<{ items: Consultation[] }>(`/patients/${id}/consultations`, s) : Promise.resolve({ items: [] })), [id, !!me]);
  const docs = useAsync((s) => (enabled ? api.get<{ items: DocumentRow[] }>(`/patients/${id}/documents`, s) : Promise.resolve({ items: [] })), [id, !!me]);
  const [editing, setEditing] = useState(false); const [starting, setStarting] = useState<null | 'TRIAGE' | 'CLINICAL'>(null);
  const [lang, setLang] = useState<LanguageSetting>('EN'); const [startErr, setStartErr] = useState<ApiError | null>(null); const [upErr, setUpErr] = useState<string | null>(null); const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // Poll while any document is still being read.
  const pending = docs.data?.items.some((d) => d.status === 'QUEUED' || d.status === 'PROCESSING');
  useEffect(() => { if (!pending) return; const i = setInterval(() => void docs.reload(), 2000); return () => clearInterval(i); }, [pending, docs]);

  if (authLoading || !me) return <Splash />;
  const p = patient.data;
  const canTriage = can('consultations.create.triage'); const canClinical = can('consultations.create.clinical');

  async function start() {
    if (!starting || !id) return; setStartErr(null);
    try { const c = await api.post<Consultation>('/consultations', { patientId: id, mode: starting, languageSetting: lang }); await router.push(`/app/consultations/${c.id}`); }
    catch (x) { setStartErr(x as ApiError); }
  }
  async function upload(file: File) {
    setUploading(true); setUpErr(null);
    try { const fd = new FormData(); fd.set('file', file); await api.upload(`/patients/${id}/documents`, fd); await docs.reload(); }
    catch (x) { setUpErr((x as ApiError).message); } finally { setUploading(false); if (fileRef.current) fileRef.current.value = ''; }
  }

  return (
    <AppShell title={p ? `${p.firstName} ${p.lastName}` : t('patients.title')}>
      <Link href="/app" className="mb-3 inline-block text-sm text-emerald-800 underline">← {t('nav.patients')}</Link>
      <ErrorAlert error={patient.error} />
      {!p ? <div className="flex justify-center py-10 text-emerald-800"><Spinner /></div> : (
        <div className="flex flex-col gap-5">
          <Card>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div><h1 className="text-2xl font-semibold text-slate-900">{p.firstName} {p.lastName}</h1>
                <p className="text-slate-600">{new Date(p.dateOfBirth).toLocaleDateString()} · {t(`patient.gender.${p.gender}` as never)}{p.phoneNumber ? ` · ${p.phoneNumber}` : ''}</p></div>
              <div className="flex flex-wrap gap-2">
                {can('patients.update') && <Button variant="secondary" onClick={() => setEditing(true)}>{t('common.edit')}</Button>}
                {canTriage && <Button onClick={() => setStarting('TRIAGE')}>{t('patient.startTriage')}</Button>}
                {canClinical && <Button variant="secondary" onClick={() => setStarting('CLINICAL')}>{t('patient.startClinical')}</Button>}
              </div>
            </div>
            <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
              <div><dt className="font-medium text-slate-500">{t('patient.allergies')}</dt><dd className="text-slate-900">{p.allergies || t('common.none')}</dd></div>
              <div><dt className="font-medium text-slate-500">{t('patient.history')}</dt><dd className="text-slate-900">{p.medicalHistory || t('common.none')}</dd></div>
              <div><dt className="font-medium text-slate-500">{t('patient.meds')}</dt><dd className="text-slate-900">{p.currentMedications || t('common.none')}</dd></div>
            </dl>
          </Card>

          <Card>
            <h2 className="mb-3 text-lg font-semibold">{t('patient.consultations')}</h2>
            <ErrorAlert error={consults.error} />
            {enabled && !consults.loading && consults.data?.items.length === 0 && <p className="text-slate-500">{t('patients.noVisits')}</p>}
            <ul className="divide-y divide-slate-100">
              {consults.data?.items.map((c) => (
                <li key={c.id}><Link href={`/app/consultations/${c.id}`} className="flex items-center justify-between gap-3 py-3 hover:bg-slate-50">
                  <span><span className="font-medium">{t(`consult.mode.${c.mode}` as never)}</span> <span className="text-sm text-slate-500">· {t(`lang.${c.languageSetting}` as never)} · {new Date(c.createdAt).toLocaleString()}</span></span>
                  <Badge tone={c.status === 'ESCALATED' ? 'red' : c.status === 'COMPLETED' ? 'slate' : 'blue'}>{t(`consult.status.${c.status}` as never)}</Badge></Link></li>
              ))}
            </ul>
          </Card>

          <Card>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold">{t('patient.documents')}</h2>
              {can('documents.upload') && <><input ref={fileRef} type="file" accept="application/pdf,image/jpeg,image/png" className="hidden" id="doc" onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} />
                <Button variant="secondary" loading={uploading} onClick={() => fileRef.current?.click()}>{t('patient.upload')}</Button></>}</div>
            {upErr && <Alert>{upErr}</Alert>}
            <ErrorAlert error={docs.error} />
            <ul className="divide-y divide-slate-100">
              {docs.data?.items.map((d) => (<li key={d.id} className="flex items-center justify-between gap-3 py-2 text-sm"><span className="truncate">{d.originalFilename}</span><Badge tone={docTone(d.status)}>{t(`doc.status.${d.status}` as never)}</Badge></li>))}
              {enabled && !docs.loading && docs.data?.items.length === 0 && <li className="py-2 text-slate-500">{t('common.none')}</li>}
            </ul>
          </Card>
        </div>
      )}
      {editing && p && <Modal title={`${p.firstName} ${p.lastName}`} onClose={() => setEditing(false)}><PatientForm initial={p} onCancel={() => setEditing(false)} onSaved={(np) => { patient.setData({ ...p, ...np }); setEditing(false); }} /></Modal>}
      {starting && (
        <Modal title={t(starting === 'TRIAGE' ? 'patient.startTriage' : 'patient.startClinical')} onClose={() => setStarting(null)}>
          <div className="flex flex-col gap-4">
            {startErr && <Alert>{startErr.message}</Alert>}
            <Field label={t('consult.language')} htmlFor="lang"><Select id="lang" value={lang} onChange={(e) => setLang(e.target.value as LanguageSetting)}>{LANGS.map((l) => <option key={l} value={l}>{t(`lang.${l}` as never)}</option>)}</Select></Field>
            <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setStarting(null)}>{t('common.cancel')}</Button><Button onClick={start}>{t('common.create')}</Button></div>
          </div>
        </Modal>)}
    </AppShell>
  );
}
