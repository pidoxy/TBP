import { AiUsage } from "./triage.js";
import { z } from "zod/v4";

export const PotentialCondition = z.object({ name: z.string(), reasoning: z.string(), source_ref: z.array(z.string()) });
export const SuggestedInvestigation = z.object({ test: z.string(), rationale: z.string(), source_ref: z.array(z.string()) });
export const MedicationConsideration = z.object({
  drug_class_or_info: z.string(), details: z.string(), source_ref: z.array(z.string()),
});

export const ExtractedClinicalInfo = z.object({
  presenting_symptoms: z.array(z.string()),
  symptom_details: z.record(z.string(), z.string()),
  relevant_medical_history: z.array(z.string()),
  relevant_family_history: z.array(z.string()),
  social_history_highlights: z.array(z.string()),
  current_medications_mentioned: z.array(z.string()),
  key_examination_findings_verbalized: z.array(z.string()),
  allergies_mentioned: z.array(z.string()),
});

export const ClinicalSupportDetails = z.object({
  potential_conditions: z.array(PotentialCondition),
  suggested_investigations: z.array(SuggestedInvestigation),
  medication_considerations_info: z.array(MedicationConsideration),
  alerts_and_flags: z.array(z.string()),
  differential_summary_for_doctor: z.string(),
});

export const RetrievedDocumentSummary = z.object({
  source_type: z.string().nullable().optional(),
  source_name: z.string().nullable().optional(),
  hint: z.string().nullable().optional(),
  score: z.number().nullable().optional(),
});

const ClinicalBase = z.object({
  mode: z.string().optional(),
  transcript: z.string(),
  extracted_clinical_info: ExtractedClinicalInfo,
  manual_context_provided: z.string().nullable().optional(),
  retrieved_documents_summary: z.array(RetrievedDocumentSummary),
  clinical_support_details: ClinicalSupportDetails,
  historical_context_summary: z.array(z.string()).optional(),
});

export const ClinicalSupportResponseV1 = ClinicalBase.extend({
  schemaVersion: z.literal(1),
  rule_alerts: z.array(z.string()).optional(),
  /** Deterministic: medicines named in the output, looked up in the Nigeria Essential Medicines List (which levels of care stock them). */
  medicine_availability: z.array(z.object({
    medicine: z.string(), on_neml: z.boolean(), lists: z.array(z.string()), forms: z.array(z.string()), source: z.string(),
  })).optional(),
  documents_used: z.array(z.object({ documentId: z.string(), filename: z.string() })).optional(),
  meta: z.record(z.string(), z.unknown()).optional(),
  usage: AiUsage.optional(),
});
export type ClinicalSupportResponseV1 = z.infer<typeof ClinicalSupportResponseV1>;

export const ClinicalResponseLegacy = ClinicalBase.extend({ session_uuid: z.string().optional() }).loose();

export const StoredClinicalData = z.union([ClinicalSupportResponseV1, ClinicalResponseLegacy]);
