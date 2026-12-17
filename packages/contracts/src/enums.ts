import { z } from "zod/v4";

/** Language codes used in engine payloads and the web UI (lower-case). */
export const LanguageCode = z.enum(["en", "ha", "yo", "ig", "pcm"]);
export type LanguageCode = z.infer<typeof LanguageCode>;

/** Consultation/session language setting; MIXED = code-switched, auto (docs/07). */
export const LanguageSetting = z.enum(["en", "ha", "yo", "ig", "pcm", "mixed"]);
export type LanguageSetting = z.infer<typeof LanguageSetting>;

export const UrgencyLevel = z.enum(["ROUTINE", "MONITOR", "REFER", "URGENT", "EMERGENCY"]);
export type UrgencyLevel = z.infer<typeof UrgencyLevel>;

export const TrafficLight = z.enum(["GREEN", "AMBER", "RED"]);
export type TrafficLight = z.infer<typeof TrafficLight>;

/** Who determined the final urgency (docs/04 §6). */
export const UrgencySource = z.enum(["LLM", "RULE", "BOTH"]);
export type UrgencySource = z.infer<typeof UrgencySource>;

/** Where the patient should go next (FR-TRI-10). */
export const ReferralLevel = z.enum(["HOME", "LOCAL_CLINIC", "DISTRICT_HOSPITAL", "SPECIALISED_FACILITY"]);
export type ReferralLevel = z.infer<typeof ReferralLevel>;

export const ReviewState = z.enum(["DRAFT", "REVIEWED"]);
export type ReviewState = z.infer<typeof ReviewState>;

export const ConsultationMode = z.enum(["TRIAGE", "CLINICAL"]);
export type ConsultationMode = z.infer<typeof ConsultationMode>;

/**
 * Community-health worker cadre, per the CHPRBN National Standing Orders (2024).
 * Scope of practice widens JCHEW → CHEW → CHO; the engine retrieves and recommends
 * only within the worker's cadre and escalates beyond it (docs/08 scope-of-practice gate).
 */
export const Cadre = z.enum(["JCHEW", "CHEW", "CHO"]);
export type Cadre = z.infer<typeof Cadre>;

export const RedFlagSeverity = z.enum(["WATCH", "URGENT", "EMERGENCY"]);
export type RedFlagSeverity = z.infer<typeof RedFlagSeverity>;

export const InputType = z.enum(["TEXT", "VOICE"]);
export type InputType = z.infer<typeof InputType>;
