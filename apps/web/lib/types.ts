import type { TriageRecommendationResponseV1, ClinicalSupportResponseV1 } from '@aidcare/contracts';

export type Role = 'ORG_ADMIN' | 'CLINICIAN' | 'CHW';
export type LanguageSetting = 'EN' | 'HA' | 'YO' | 'IG' | 'PCM' | 'MIXED';
export type Urgency = 'ROUTINE' | 'MONITOR' | 'REFER' | 'URGENT' | 'EMERGENCY';

export interface User { id: string; organizationId: string; email: string; firstName: string; lastName: string; role: Role; status: string; preferredLanguage: string | null }
export interface Me { user: User; organization: { id: string; name: string; plan: string } | null; permissions: string[]; featureFlags: { crossLanguage: boolean; publicPersistence: boolean } }
export interface Patient {
  id: string; firstName: string; lastName: string; dateOfBirth: string; gender: 'MALE' | 'FEMALE' | 'OTHER' | 'PREFER_NOT_TO_SAY';
  phoneNumber: string | null; address: string | null; medicalHistory: string | null; allergies: string | null; currentMedications: string | null;
  consentDataUse: boolean; consentAudioRetention: boolean; consentRecordedAt?: string | null; consentRecordedByName?: string | null; createdAt: string;
  lastConsultation?: { id: string; at: string; urgencyLevel: Urgency | null } | null; warnings?: { code: string; patientIds: string[] }[];
}
export interface Consultation { id: string; patientId: string; mode: 'TRIAGE' | 'CLINICAL'; languageSetting: LanguageSetting; status: 'ACTIVE' | 'ESCALATED' | 'COMPLETED'; title: string; createdAt: string; updatedAt: string; patient?: { id: string; firstName: string; lastName: string }; lastUrgency?: Urgency | null; preview?: string | null; awaitingAnswer?: boolean }
export interface Chat {
  id: string; consultationId: string; sender: 'USER' | 'SYSTEM'; inputType: 'TEXT' | 'VOICE'; userMessage: string | null; manualContext: string | null;
  triageData: ({ status: 'COMPLETE'; result: TriageRecommendationResponseV1 } | { status: 'ASKING'; next_question: string; language: string; red_flags: unknown[] }) | null;
  clinicalData: ClinicalSupportResponseV1 | null; urgencyLevel: Urgency | null; trafficLight: 'GREEN' | 'AMBER' | 'RED' | null; urgencySource: 'LLM' | 'RULE' | 'BOTH' | null;
  asrProvider?: string | null; asrModel?: string | null; asrLatencyMs?: number | null; asrFallbackUsed?: boolean;
  reviewState: 'DRAFT' | 'REVIEWED'; reviewNote?: string | null; clientMsgId: string | null; createdAt: string;
}
export interface Page<T> { items: T[]; nextCursor: string | null }
export interface DocumentRow { id: string; originalFilename: string; mimeType: string; sizeBytes: number; status: 'QUEUED' | 'PROCESSING' | 'COMPLETED' | 'COMPLETED_EMPTY' | 'FAILED'; hasText: boolean; uploadedAt: string }
