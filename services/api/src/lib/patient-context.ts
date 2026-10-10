import type { Patient, PatientDocument } from "@prisma/client";
import type { PatientContext } from "../engine/client";

export function ageYears(dob: Date, now = new Date()): number {
  let a = now.getUTCFullYear() - dob.getUTCFullYear();
  const m = now.getUTCMonth() - dob.getUTCMonth();
  if (m < 0 || (m === 0 && now.getUTCDate() < dob.getUTCDate())) a--;
  return Math.max(0, a);
}

export function ageMonths(dob: Date, now = new Date()): number {
  let m = (now.getUTCFullYear() - dob.getUTCFullYear()) * 12 + (now.getUTCMonth() - dob.getUTCMonth());
  if (now.getUTCDate() < dob.getUTCDate()) m--;
  return Math.max(0, m);
}

/** The engine is stateless (ADR-04): everything it needs about the patient travels in the request. No name/phone/address. */
export function toEngineContext(p: Patient): PatientContext {
  return {
    age_years: ageYears(p.dateOfBirth), age_months: ageMonths(p.dateOfBirth), gender: p.gender, medical_history: p.medicalHistory,
    allergies: p.allergies, current_medications: p.currentMedications,
  };
}

export function toSnippets(docs: PatientDocument[], maxChars: number) {
  return docs
    .filter((d) => (d.status === "COMPLETED") && d.extractedText)
    .map((d) => ({ document_id: d.id, filename: d.originalFilename, text: d.extractedText!.slice(0, maxChars) }));
}
