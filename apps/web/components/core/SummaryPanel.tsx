import { ageYM } from '@/lib/format';
import { useT } from '@/lib/lang';
import type { Chat, Patient } from '@/lib/types';
import { Panel } from './chat';

export const isResult = (m: Chat) => m.sender !== 'USER' && ((!!m.triageData && m.triageData.status === 'COMPLETE') || !!m.clinicalData);

/** The Summary beside a patient's answer. Facts from the record come first, then what was reported, then the AI-written note, marked as a draft. */
export function SummaryPanel({ patient, chats }: { patient: Patient; chats: Chat[] }) {
  const t = useT();
  const said = chats.filter((m) => m.sender === 'USER' && m.userMessage).map((m) => m.userMessage);
  const result = [...chats].reverse().find(isResult);
  const triage = result?.triageData?.status === 'COMPLETE' ? result.triageData.result.care_note_en : null;
  const note = result?.clinicalData ? result.clinicalData.clinical_support_details.differential_summary_for_doctor : triage;
  return (
    <Panel title={result ? t('panel.title') : `${t('panel.title')}…`}>
      <p>{patient.firstName} {patient.lastName}, {ageYM(patient.dateOfBirth)}, {t(`patient.gender.${patient.gender}` as never).toLowerCase()}. {patient.allergies ? `${t('patient.allergyLabel')}: ${patient.allergies}.` : `${t('patient.noAllergies')}.`}</p>
      {patient.medicalHistory && <p>{t('patient.history')}: {patient.medicalHistory}</p>}
      {patient.currentMedications && <p>{t('patient.meds')}: {patient.currentMedications}</p>}
      {said.length > 0 && <p>{t('panel.reported')}: {said.join(' · ')}</p>}
      {note && <p className="whitespace-pre-line">{note}</p>}
      {note && result && result.reviewState !== 'REVIEWED' && <p>{t('result.aiDraftTag')}</p>}
    </Panel>
  );
}
