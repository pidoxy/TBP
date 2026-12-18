import Link from 'next/link';
import { useRouter } from 'next/router';
import { useEffect, useRef, useState } from 'react';
import { AppShell, Splash } from '@/components/core/AppShell';
import { BtnRow, bullets, ChatPage, linkCls, Panel, RightText, Section, smallBtn, TextBar } from '@/components/core/chat';
import { Avatar } from '@/components/core/Avatar';
import { FileIcon } from '@/components/core/icons';
import { UrgencyWord } from '@/components/core/UrgencyBadge';
import { PatientForm } from '@/components/core/PatientForm';
import { FileText, Pencil } from 'lucide-react';
import { Alert, Button, ErrorAlert, Field, Modal, pillCls, Select, Skeleton, Spinner } from '@/components/core/ui';
import { ageYM } from '@/lib/format';
import { api, ApiError } from '@/lib/api';
import { keepDraft } from '@/lib/draft';
import { useRequireAuth } from '@/lib/auth';
import { languageOptions } from '@/lib/languages';
import { useT } from '@/lib/lang';
import type { Consultation, DocumentRow, LanguageSetting, Page, Patient } from '@/lib/types';
import { useAsync } from '@/lib/useAsync';


export default function PatientPage() {
  const t = useT(); const router = useRouter(); const id = router.query.id as string | undefined;
  const { me, loading: authLoading, can } = useRequireAuth();
  const enabled = !!me && !!id;
  const patient = useAsync((s) => (enabled ? api.get<Patient>(`/patients/${id}`, s) : Promise.resolve(null as never)), [id, !!me]);
  const consults = useAsync((s) => (enabled ? api.get<{ items: Consultation[] }>(`/patients/${id}/consultations`, s) : Promise.resolve({ items: [] })), [id, !!me]);
  const docs = useAsync((s) => (enabled ? api.get<{ items: DocumentRow[] }>(`/patients/${id}/documents`, s) : Promise.resolve({ items: [] })), [id, !!me]);
  const [editing, setEditing] = useState(false); const [consenting, setConsenting] = useState(false); const [consentErr, setConsentErr] = useState<ApiError | null>(null); const [consentBusy, setConsentBusy] = useState(false); const [starting, setStarting] = useState<null | 'TRIAGE' | 'CLINICAL'>(null);
  const [lang, setLang] = useState<LanguageSetting>('EN'); const [startErr, setStartErr] = useState<ApiError | null>(null); const [upErr, setUpErr] = useState<string | null>(null); const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null); const camRef = useRef<HTMLInputElement>(null); const [showContact, setShowContact] = useState(false); const [msg, setMsg] = useState('');

  // Poll while any document is still being read.
  const pending = docs.data?.items.some((d) => d.status === 'QUEUED' || d.status === 'PROCESSING');
  useEffect(() => { if (!pending) return; const i = setInterval(() => void docs.reload(), 2000); return () => clearInterval(i); }, [pending, docs]);

  if (authLoading || !me) return <Splash />;
  const p = patient.data;
  const canTriage = can('consultations.create.triage'); const canClinical = can('consultations.create.clinical');

  async function start() {
    if (!starting || !id) return; setStartErr(null);
    try { const c = await api.post<Consultation>('/consultations', { patientId: id, mode: starting, languageSetting: lang }); if (msg.trim()) keepDraft(msg.trim()); await router.push(`/app/consultations/${c.id}`); }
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

  if (editing && p) return <AppShell title={`${p.firstName} ${p.lastName}`}><PatientForm initial={p} onCancel={() => setEditing(false)} onSaved={(np) => { patient.setData({ ...p, ...np }); setEditing(false); }} /></AppShell>;
  const none = t('patient.recordedNone'); const visits = consults.data?.items ?? []; const files = docs.data?.items ?? []; const last = visits[0];
  const mayUpload = can('documents.upload'); const inline = 'underline underline-offset-2';
  return (
    <AppShell title={p ? `${p.firstName} ${p.lastName}` : t('patients.title')}>
      {!p ? <div className="p-6"><ErrorAlert error={patient.error} />{!patient.error && <div aria-busy="true" className="flex flex-col gap-3"><Skeleton className="h-[58px]" /><Skeleton className="h-40" /></div>}</div> : (
        <ChatPage
          right={last?.lastUrgency ? <RightText label={t('consult.urgency')}><UrgencyWord urgency={last.lastUrgency} /></RightText> : undefined}
          pills={<>{canTriage && <button type="button" className={pillCls(true)} onClick={() => setStarting('TRIAGE')}>{t('patient.startTriage')}</button>}{canClinical && <button type="button" className={pillCls(true)} onClick={() => setStarting('CLINICAL')}>{t('patient.startClinical')}</button>}</>}
          top={(
            <div className="flex items-center gap-4 xl:gap-6"><Avatar />
              <div className="flex min-h-[58px] min-w-0 flex-1 items-center gap-3 rounded-lg border border-card bg-surface px-5 py-3">
                <h1 className="min-w-0 flex-1 text-sm font-normal leading-5">{p.firstName} {p.lastName}, {ageYM(p.dateOfBirth)}, {t(`patient.gender.${p.gender}` as never).toLowerCase()}, {t('patient.born')} {new Date(p.dateOfBirth).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}</h1>
                {can('patients.update') && <button type="button" aria-label={t('common.edit')} onClick={() => setEditing(true)} className="-my-2 -mr-2 grid h-11 w-11 shrink-0 place-items-center text-ink"><Pencil size={20} strokeWidth={1.75} aria-hidden="true" /></button>}
              </div>
            </div>)}
          panel={<Panel title={t('panel.title')}>
            <p>{p.firstName} {p.lastName}, {ageYM(p.dateOfBirth)}. {p.allergies ? `${t('patient.allergyLabel')}: ${p.allergies}.` : `${t('patient.noAllergies')}.`}</p>
            {last && <p>{t('patients.lastVisit')}: {new Date(last.updatedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}.{last.lastUrgency && <> <UrgencyWord urgency={last.lastUrgency} />.</>}{last.preview && ` ${last.preview}`}</p>}
          </Panel>}
          bar={canTriage || canClinical ? <TextBar type="text" label={t('consult.typeHere')} sendLabel={t('patient.startWithWords')} value={msg} onChange={setMsg} onSubmit={() => setStarting(canTriage ? 'TRIAGE' : 'CLINICAL')}
            leading={mayUpload && <button type="button" aria-label={t('start.upload')} disabled={uploading} onClick={() => fileRef.current?.click()} className="grid h-11 w-11 shrink-0 place-items-center text-ink">{uploading ? <Spinner small /> : <FileIcon />}</button>} /> : undefined}>
          <div className="flex flex-col gap-10 xl:pl-12">
            <Section title={t('patient.allergies')}><ul className={bullets}><li>{p.allergies || t('patient.noAllergies')}</li></ul></Section>
            <Section title={t('patient.history')}><ul className={bullets}><li>{p.medicalHistory || none}</li></ul></Section>
            <Section title={t('patient.meds')}><ul className={bullets}><li>{p.currentMedications || none}</li></ul></Section>
            <Section title={t('patient.consultations')}>
              <ErrorAlert error={consults.error} />
              <ul className={bullets}>
                {visits.map((c) => <li key={c.id}><Link href={`/app/consultations/${c.id}`} className={inline}>{t(`consult.mode.${c.mode}` as never)}, {t(`lang.${c.languageSetting}` as never)}, {new Date(c.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}</Link> ({t(`consult.status.${c.status}` as never).toLowerCase()})</li>)}
                {enabled && !consults.loading && visits.length === 0 && <li>{t('patients.noVisits')}</li>}
              </ul>
            </Section>
            <Section title={t('patient.documents')}>
              {upErr && <div className="mb-3"><Alert>{upErr}</Alert></div>}
              <ErrorAlert error={docs.error} />
              {files.length > 0 ? <ul className="flex flex-col gap-3">{files.map((d) => (
                <li key={d.id} className="inline-flex min-h-[50px] max-w-full items-center gap-2.5 self-start rounded-sm border border-card bg-surface py-1.5 pl-2.5 pr-5 font-ui"><span aria-hidden="true" className="grid h-[30px] w-[30px] shrink-0 place-items-center rounded-[6px] bg-brand-800 text-white"><FileText size={16} /></span>
                  <span className="min-w-0"><span className="block truncate text-sm leading-4">{d.originalFilename}</span><span className="block text-xs leading-4 text-muted">{t(`doc.status.${d.status}` as never)}</span></span></li>))}</ul>
                : enabled && !docs.loading && <ul className={bullets}><li>{none}</li></ul>}
            </Section>
            <Section title={t('patient.contact')}>
              {showContact && <ul className={bullets}><li>{p.phoneNumber || '—'}</li>{p.address && <li>{p.address}</li>}</ul>}
              <button type="button" aria-expanded={showContact} onClick={() => setShowContact((s) => !s)} className={linkCls}>{t(showContact ? 'patient.contactHide' : 'patient.contactShow')}</button>
            </Section>
            <Section title={t('patient.consentTitle')}>
              <ul className={bullets}>
                <li>{t(p.consentDataUse ? 'patient.consentYes' : 'patient.consentNo')}</li>
                {p.consentDataUse && p.consentRecordedAt && <li>{t('patient.consentBy', { name: p.consentRecordedByName ?? '—', date: new Date(p.consentRecordedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }) })}</li>}
                <li>{t('patient.audioDeleted')}</li>
              </ul>
              {can('patients.update') && <button type="button" onClick={() => { setConsentErr(null); setConsenting(true); }} className={linkCls}>{t(p.consentDataUse ? 'patient.consentWithdraw' : 'patient.consentRecord')}</button>}
            </Section>
            {mayUpload && (
              <BtnRow>
                <input ref={camRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} />
                <input ref={fileRef} type="file" accept="application/pdf,image/jpeg,image/png" className="hidden" id="doc" onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} />
                <button type="button" className={smallBtn} disabled={uploading} onClick={() => camRef.current?.click()}>{t('patient.takePhoto')}</button>
                <button type="button" className={smallBtn} disabled={uploading} onClick={() => fileRef.current?.click()}>{t('patient.chooseFile')}</button>
              </BtnRow>)}
          </div>
        </ChatPage>)}
      {starting && (
        <Modal title={t(starting === 'TRIAGE' ? 'patient.startTriage' : 'patient.startClinical')} onClose={() => setStarting(null)}>
          <div className="flex flex-col gap-4">
            {startErr && <Alert>{startErr.message}</Alert>}
            {languageOptions().length > 1 && <Field label={t('consult.language')} htmlFor="lang" hint={t('consult.voiceLangHint')}><Select id="lang" value={lang} onChange={(e) => setLang(e.target.value as LanguageSetting)}>{languageOptions().map((l) => <option key={l} value={l}>{t(`lang.${l}` as never)}</option>)}</Select></Field>}
            <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setStarting(null)}>{t('common.cancel')}</Button><Button onClick={start}>{t('common.create')}</Button></div>
          </div>
        </Modal>)}
      {consenting && p && (
        <Modal title={t('patient.consentTitle')} onClose={() => setConsenting(false)}>
          <div className="flex flex-col gap-4">
            <p className="text-base text-ink-2">{p.consentDataUse ? t('patient.consentWithdrawBody') : t('patient.consentBody')}</p>
            {!p.consentDataUse && <p className="font-medium">{t('patient.consentAsk')}</p>}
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
