import Link from 'next/link';
import { useRouter } from 'next/router';
import { useEffect, useRef, useState } from 'react';
import { AppShell, Splash } from '@/components/core/AppShell';
import { PatientForm } from '@/components/core/PatientForm';
import { Camera, ChevronLeft, FileUp, Pencil, Phone, TriangleAlert } from 'lucide-react';
import { Avatar } from '@/components/core/Avatar';
import { Alert, Badge, Button, Card, EmptyState, ErrorAlert, Field, Modal, Select, Skeleton, cx } from '@/components/core/ui';
import { ageYM } from '@/lib/format';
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
  const [editing, setEditing] = useState(false); const [consenting, setConsenting] = useState(false); const [consentErr, setConsentErr] = useState<ApiError | null>(null); const [consentBusy, setConsentBusy] = useState(false); const [starting, setStarting] = useState<null | 'TRIAGE' | 'CLINICAL'>(null);
  const [lang, setLang] = useState<LanguageSetting>('EN'); const [startErr, setStartErr] = useState<ApiError | null>(null); const [upErr, setUpErr] = useState<string | null>(null); const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null); const camRef = useRef<HTMLInputElement>(null); const [showContact, setShowContact] = useState(false);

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
  async function setConsent(dataUse: boolean) {
    setConsentBusy(true); setConsentErr(null);
    try { await api.put(`/patients/${id}/consent`, { dataUse }); await patient.reload(); setConsenting(false); }
    catch (x) { setConsentErr(x as ApiError); } finally { setConsentBusy(false); }
  }
  async function upload(file: File) {
    setUploading(true); setUpErr(null);
    try { const fd = new FormData(); fd.set('file', file); await api.upload(`/patients/${id}/documents`, fd); await docs.reload(); }
    catch (x) { setUpErr((x as ApiError).message); } finally { setUploading(false); if (fileRef.current) fileRef.current.value = ''; }
  }

  return (
    <AppShell title={p ? `${p.firstName} ${p.lastName}` : t('patients.title')}>
      <div className="mb-3 flex items-center justify-between">
        <Link href="/app" className="inline-flex min-h-11 items-center gap-1 font-semibold text-brand-800"><ChevronLeft size={20} aria-hidden="true" />{t('patient.backToList')}</Link>
        {p && can('patients.update') && <Button variant="secondary" size="sm" onClick={() => setEditing(true)}><Pencil size={16} aria-hidden="true" />{t('common.edit')}</Button>}
      </div>
      <ErrorAlert error={patient.error} />
      {!p ? <div aria-busy="true" className="flex flex-col gap-3"><Skeleton className="h-24" /><Skeleton className="h-16" /><Skeleton className="h-40" /></div> : (
        <div className="flex flex-col gap-4">
          <Card className="flex flex-col gap-4">
            <div className="flex items-center gap-3">
              <Avatar first={p.firstName} last={p.lastName} size={56} />
              <div className="min-w-0"><h1 className="text-[22px] font-extrabold leading-tight">{p.firstName} {p.lastName}</h1>
                <p className="text-[15px] text-muted">{ageYM(p.dateOfBirth)} · {t(`patient.gender.${p.gender}` as never)} · {t('patient.born')} {new Date(p.dateOfBirth).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</p></div>
            </div>
            {p.allergies
              ? <div role="alert" className="flex items-start gap-2.5 rounded-md border-2 border-act bg-act-tint px-3 py-2.5 text-act-fg"><TriangleAlert size={22} aria-hidden="true" className="mt-0.5 shrink-0" /><div><div className="text-sm font-bold">{t('patient.allergyLabel')}</div><div className="text-lg font-extrabold leading-snug">{p.allergies}</div></div></div>
              : <p className="text-sm text-muted">{t('patient.noAllergies')}</p>}
            <div className="flex flex-col gap-2 sm:flex-row">
              {canTriage && <Button size="cta" className="sm:flex-1" onClick={() => setStarting('TRIAGE')}>{t('patient.startTriage')}</Button>}
              {canClinical && <Button size="cta" variant="secondary" className="sm:flex-1" onClick={() => setStarting('CLINICAL')}>{t('patient.startClinical')}</Button>}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-muted">{t(p.consentDataUse ? 'patient.consentYes' : 'patient.consentNo')}{p.consentDataUse && p.consentRecordedAt ? ` · ${t('patient.consentBy', { name: p.consentRecordedByName ?? '—', date: new Date(p.consentRecordedAt).toLocaleDateString() })}` : ''} · {t('patient.audioDeleted')}</p>
              {can('patients.update') && <button type="button" onClick={() => { setConsentErr(null); setConsenting(true); }} className="min-h-11 px-2 text-[15px] font-semibold text-brand-800 underline">{t(p.consentDataUse ? 'patient.consentWithdraw' : 'patient.consentRecord')}</button>}
            </div>
          </Card>

          <div className="grid gap-4 sm:grid-cols-2">
            <Card><h2 className="text-sm font-semibold text-muted">{t('patient.history')}</h2><p className="mt-1 text-base">{p.medicalHistory || t('patient.recordedNone')}</p></Card>
            <Card><h2 className="text-sm font-semibold text-muted">{t('patient.meds')}</h2><p className="mt-1 text-base">{p.currentMedications || t('patient.recordedNone')}</p></Card>
          </div>
          <Card>
            <div className="flex items-center justify-between"><h2 className="flex items-center gap-2 text-sm font-semibold text-muted"><Phone size={16} aria-hidden="true" />{t('patient.contact')}</h2>
              <button type="button" aria-expanded={showContact} onClick={() => setShowContact((s) => !s)} className="min-h-11 px-2 text-[15px] font-semibold text-brand-800 underline">{t(showContact ? 'patient.hide' : 'patient.show')}</button></div>
            {showContact && <p className="mt-1 text-base">{p.phoneNumber || '—'}{p.address ? ` · ${p.address}` : ''}</p>}
          </Card>

          <Card>
            <h2 className="mb-2 text-lg font-bold">{t('patient.consultations')}</h2>
            <ErrorAlert error={consults.error} />
            {enabled && !consults.loading && consults.data?.items.length === 0 && <p className="text-muted">{t('patients.noVisits')}</p>}
            <ul className="divide-y divide-line">
              {consults.data?.items.map((c) => (
                <li key={c.id}><Link href={`/app/consultations/${c.id}`} className="flex min-h-14 items-center justify-between gap-3 py-2.5 hover:bg-canvas">
                  <span><span className="font-semibold">{t(`consult.mode.${c.mode}` as never)}</span><span className="block text-sm text-muted">{t(`lang.${c.languageSetting}` as never)} · {new Date(c.createdAt).toLocaleString()}</span></span>
                  <Badge tone={c.status === 'ESCALATED' ? 'red' : c.status === 'COMPLETED' ? 'slate' : 'green'}>{t(`consult.status.${c.status}` as never)}</Badge></Link></li>))}
            </ul>
          </Card>

          <Card>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-bold">{t('patient.documents')}</h2>
              {can('documents.upload') && (
                <div className="flex gap-2">
                  <input ref={camRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} />
                  <input ref={fileRef} type="file" accept="application/pdf,image/jpeg,image/png" className="hidden" id="doc" onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} />
                  <Button variant="secondary" size="sm" onClick={() => camRef.current?.click()}><Camera size={16} aria-hidden="true" />{t('patient.takePhoto')}</Button>
                  <Button variant="secondary" size="sm" loading={uploading} onClick={() => fileRef.current?.click()}><FileUp size={16} aria-hidden="true" />{t('patient.chooseFile')}</Button>
                </div>)}</div>
            {upErr && <Alert>{upErr}</Alert>}
            <ErrorAlert error={docs.error} />
            <ul className="divide-y divide-line">
              {docs.data?.items.map((d) => (<li key={d.id} className="flex min-h-12 items-center justify-between gap-3 py-2 text-[15px]"><span className="truncate">{d.originalFilename}</span><Badge tone={docTone(d.status)}>{t(`doc.status.${d.status}` as never)}</Badge></li>))}
              {enabled && !docs.loading && docs.data?.items.length === 0 && <li className="py-2 text-muted">{t('common.none')}</li>}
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
      {consenting && p && (
        <Modal title={t('patient.consentTitle')} onClose={() => setConsenting(false)}>
          <div className="flex flex-col gap-4">
            <p className="text-base text-ink-2">{p.consentDataUse ? t('patient.consentWithdrawBody') : t('patient.consentBody')}</p>
            {!p.consentDataUse && <p className="font-semibold">{t('patient.consentAsk')}</p>}
            <ErrorAlert error={consentErr} />
            <div className="flex flex-col gap-2 sm:flex-row-reverse">
              <Button size="cta" variant={p.consentDataUse ? 'danger' : 'primary'} loading={consentBusy} onClick={() => void setConsent(!p.consentDataUse)}>{t(p.consentDataUse ? 'patient.consentWithdraw' : 'patient.consentRecord')}</Button>
              <Button size="cta" variant="secondary" onClick={() => setConsenting(false)}>{t('common.cancel')}</Button>
            </div>
          </div>
        </Modal>
      )}
    </AppShell>
  );
}
