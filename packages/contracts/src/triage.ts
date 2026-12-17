import { z } from "zod/v4";
import { Cadre, LanguageCode, ReferralLevel, RedFlagSeverity, TrafficLight, UrgencyLevel, UrgencySource } from "./enums.js";

/** Engine payloads keep baseline snake_case names (docs/06 §4) so stored baseline messages stay valid. */

export const RetrievedGuideline = z.object({
  source: z.string().nullable().optional(),
  code: z.string().nullable().optional(),
  case: z.string().nullable().optional(),
  score: z.number().nullable().optional(),
});

export const RedFlag = z.object({
  id: z.string(),
  matched: z.string(),
  lang: z.string(),               // language code, "mixed", or "extracted" (found in the model's English symptom list)
  severity: RedFlagSeverity,
  /** True when the mention is negated ("no chest pain"); negated hits never raise the urgency floor. */
  negated: z.boolean().optional(),
});
export type RedFlag = z.infer<typeof RedFlag>;

export const PatientContextUsed = z.object({
  has_medical_history: z.boolean(),
  has_allergies: z.boolean(),
  has_current_medications: z.boolean(),
  historical_documents_count: z.number().int().nonnegative(),
});

const TriageRecommendationBase = z.object({
  summary_of_findings: z.string(),
  recommended_actions_for_chw: z.array(z.string()),
  key_guideline_references: z.array(z.string()),
  important_notes_for_chw: z.array(z.string()).optional(),
});

/** Current (v1) recommendation: enum urgency + derived fields. */
export const TriageRecommendationV1 = TriageRecommendationBase.extend({
  urgency_level: UrgencyLevel,
  urgency_label: z.string(),
  traffic_light: TrafficLight,
  urgency_source: UrgencySource,
  emergency_instruction: z.string().optional(), // static phrase-bank text when RED
  /** FR-TRI-10: deterministic destination; optional so baseline-era stored messages stay valid. */
  referral_level: ReferralLevel.optional(),
  referral_label: z.string().optional(),
  referral_basis: z.string().optional(),
  /**
   * Scope-of-practice gate (cadre-aware, FR-SCOPE-01). Deterministic, set by the engine after retrieval+generation:
   * false when the indicated management is beyond the worker's cadre under the National Standing Orders.
   * Optional so baseline-era stored messages stay valid; when absent, treat as "not evaluated".
   */
  within_scope: z.boolean().optional(),
  /** When `within_scope` is false, the cadre to escalate to (JCHEW→CHEW→CHO); null when it needs a facility (see `referral_level`). */
  escalate_to_cadre: Cadre.nullable().optional(),
  /** Short deterministic reason for the scope decision (e.g. which standing-order section / cadre boundary). */
  scope_basis: z.string().optional(),
  /** WP-37: what is read aloud — static urgency/destination phrases in the reply language + the first actions. Never client-supplied. */
  spoken_text: z.string().max(900).optional(),
});

/** Baseline recommendation: free-text urgency string. */
export const TriageRecommendationLegacy = TriageRecommendationBase.extend({
  urgency_level: z.string(),
});

/** Anonymous public triage view (FR-PUB-06): three levels, one instruction, at most three steps, all from static reviewed phrases. */
export const PublicView = z.object({
  level: z.enum(["EMERGENCY", "URGENT", "MONITOR"]), instruction: z.string(), steps: z.array(z.string()).max(3), language: z.string(),
});
export type PublicView = z.infer<typeof PublicView>;

export const TriageRecommendationResponseV1 = z.object({
  schemaVersion: z.literal(1),
  mode: z.string(),
  /** The cadre whose standing order grounded this turn (echoed back for audit/display). Optional for baseline compatibility. */
  cadre: Cadre.optional(),
  input_transcript: z.string(),
  language: LanguageCode,
  languages_detected: z.array(z.string()).optional(),
  extracted_symptoms: z.array(z.string()),
  red_flags: z.array(RedFlag),
  retrieved_guidelines_summary: z.array(RetrievedGuideline),
  triage_recommendation: TriageRecommendationV1,
  care_note_en: z.string(),
  patient_context_used: PatientContextUsed.optional(),
  documents_used: z.array(z.object({ documentId: z.string(), filename: z.string() })).optional(),
  public_view: PublicView.optional(),
  meta: z.record(z.string(), z.unknown()).optional(),
});
export type TriageRecommendationResponseV1 = z.infer<typeof TriageRecommendationResponseV1>;

/** Baseline stored shape (docs/02 §2.6). Extra fields are tolerated. */
export const TriageResponseLegacy = z.looseObject({
  session_uuid: z.string().optional(),
  mode: z.string().optional(),
  input_transcript: z.string().optional(),
  extracted_symptoms: z.array(z.string()).optional(),
  retrieved_guidelines_summary: z.array(RetrievedGuideline).optional(),
  triage_recommendation: TriageRecommendationLegacy,
  patient_context_used: PatientContextUsed.optional(),
});

/** What the API may find in Chat.triageData: new or baseline. */
export const StoredTriageData = z.union([TriageRecommendationResponseV1, TriageResponseLegacy]);

/** What one engine turn cost in model tokens (NFR-14). Added by the engine around the whole turn; prices are the engine's LLM_PRICES. */
export const AiUsage = z.object({
  calls: z.number().int().nonnegative(),
  inputTokens: z.number().int().nonnegative(),
  outputTokens: z.number().int().nonnegative(),
  costUsd: z.number().nonnegative(),
  unpricedModels: z.array(z.string()),
});
export type AiUsage = z.infer<typeof AiUsage>;

/** Multi-turn control (docs/06 §4.3): a red flag forces COMPLETE. */
export const TriageTurnResponse = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("ASKING"),
    next_question: z.string().min(1),
    language: LanguageCode,
    // ASKING is only legal when there is no live red flag (negated mentions are allowed).
    red_flags: z.array(RedFlag).refine((a) => a.every((f) => f.negated === true), "live red flag forces COMPLETE"),
    usage: AiUsage.optional(),
  }),
  z.object({ status: z.literal("COMPLETE"), result: TriageRecommendationResponseV1, usage: AiUsage.optional() }),
]);
export type TriageTurnResponse = z.infer<typeof TriageTurnResponse>;
