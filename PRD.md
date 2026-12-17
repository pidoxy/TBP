# AidCare Product Requirements Document

**Version:** 1.0  
**Date:** 2026-09-08  
**Status:** Draft for product and clinical review  
**Product:** AidCare

## 1. Product summary

AidCare is an AI-assisted frontline-care platform for Nigerian healthcare settings. It helps community health workers (CHWs) and clinicians collect symptoms by text or voice, understand urgency, access guideline-informed support, document consultations, and hand patients over safely. It supports English, Hausa, Yoruba, Igbo, and Nigerian Pidgin.

The product must help users make the *next appropriate care decision* quickly. It is clinical decision support, not a diagnostic or autonomous treatment system.

## 2. Problem

Frontline care teams often work with high patient loads, inconsistent documentation, limited access to clinical references, local-language communication needs, and weak continuity between intake, consultation, and handover. These constraints lead to delayed escalation, variable triage quality, avoidable documentation burden, and lost patient context.

AidCare addresses this by combining structured intake, clear risk guidance, evidence retrieval, and lightweight workflow tools in one mobile-friendly experience.

## 3. Goals and non-goals

### Goals

- Give CHWs a safe, understandable path from symptom capture to escalation guidance.
- Reduce clinician documentation time with transcription and structured note generation.
- Support text, voice, and local-language care interactions.
- Maintain a patient-linked history of consultations, documents, and AI outputs.
- Improve care continuity with consultation summaries and shift handovers.
- Give facilities controlled, role-based access to care workflows.

### Non-goals

- Diagnose, prescribe, or replace licensed clinical judgment.
- Operate as a complete electronic health record, billing, scheduling, or claims system.
- Provide emergency services or guarantee patient outcomes.
- Treat AI output as a substitute for local protocols, supervision, or referral systems.

## 4. Users

| User | Primary need | Success outcome |
|---|---|---|
| Community health worker | Capture symptoms and know when/how to escalate | Completes a supported assessment in minutes and understands the next action |
| Clinician / consultant | Review context, document quickly, and receive clinical support | Produces an accurate reviewable note with less manual effort |
| Facility administrator | Manage teams, access, and patient workflow | Staff are onboarded with appropriate access and shared records |
| Doctor using Copilot | Record encounters, complete a shift, and hand off safely | Creates usable SOAP notes and a clear shift handover |
| Public triage user | Obtain simple, safety-first guidance without an account | Understands whether to seek routine, prompt, or emergency care |

## 5. Product scope

AidCare is delivered through four connected experiences:

1. **Core web application** — authenticated organizations, patients, consultations, documents, and role-aware support.
2. **Triage experience** — lightweight, mobile-first symptom assessment with clear urgency presentation.
3. **Multilingual experience** — conversational text/audio intake and spoken playback in supported Nigerian languages.
4. **Clinician Copilot** — scribing, SOAP-note drafting, consultation capture, shift review, handover, and workload/burnout visibility.

The target product is one continuous workflow, even while some experiences remain separately deployed during consolidation.

## 6. Primary user journeys

### 6.1 CHW triage

1. The CHW starts an assessment and acknowledges the clinical-support disclaimer.
2. They select a language and enter symptoms by text or audio.
3. AidCare asks only the follow-up questions needed to understand urgency.
4. The system returns a clearly labeled urgency level, a short summary, red flags, immediate actions, and escalation/referral guidance.
5. The CHW may save the interaction to a patient record when authenticated.
6. The CHW can start a new assessment without losing an already saved record.

### 6.2 Clinician consultation

1. The clinician selects or creates a patient and reviews prior consultations and documents.
2. They capture the encounter through chat, text, and/or audio.
3. AidCare transcribes audio, extracts structured information, retrieves relevant guideline context, and presents a reviewable support response.
4. The clinician edits, approves, and saves the consultation note and follow-up plan.
5. The approved record becomes visible to authorized members of the organization.

### 6.3 Copilot shift and handover

1. A doctor starts a shift and records or uploads an encounter.
2. Copilot generates a transcript and draft SOAP note; the doctor reviews and corrects it before saving.
3. The product aggregates saved consultations for the shift.
4. At shift end, the doctor generates a handover with outstanding issues, acuity/complexity indicators, and follow-up needs.

## 7. Functional requirements

### 7.1 Identity, organizations, and access

- Users can register, sign in, complete onboarding, and join an organization.
- Administrators can create organizations and manage staff access.
- The system must enforce role-based access for organization, patient, consultation, and administrative data.
- Patient data must never be exposed across organizations without an explicit authorized sharing model.

### 7.2 Patient and consultation records

- Authorized users can create, view, edit, and search patient records in their organization.
- A consultation must link to a patient, author, timestamp, and organization.
- Users can review consultation history and attach/upload relevant patient documents.
- Draft and AI-generated material must be visibly distinguishable from clinician-approved content.

### 7.3 AI-assisted triage

- Users can submit free-text symptoms and supported audio formats.
- The system must transcribe audio, extract structured symptoms, and request clarification when essential details are missing.
- Results must include an urgency classification, concise summary, recommended next actions, and prominent red-flag/escalation instructions where applicable.
- Triage output must be grounded in the configured clinical knowledge base when relevant context is available; source or confidence limitations must be communicated appropriately.
- Any error, unavailable AI service, or incomplete input must result in a safe fallback message rather than false reassurance.

### 7.4 Multilingual and voice interaction

- Users can choose English, Hausa, Yoruba, Igbo, or Nigerian Pidgin before beginning an assessment.
- The conversation, prompts, and result presentation should remain in the selected language unless the user changes it.
- Supported users can speak their input and play supported output via text-to-speech.
- The interface must retain the selected language across the active assessment/session.
- Language coverage must be shown as supported assistance, not a guarantee of clinical translation accuracy.

### 7.5 Clinician Copilot

- Doctors can start a shift, capture consultation audio, and receive a transcript.
- Copilot can generate a draft SOAP note and structured patient summary.
- Doctors must be able to edit and approve every generated note before it is stored as the clinical record.
- Users can review saved consultations, shift statistics, and generate an end-of-shift handover.
- Administrative views may show aggregate workload and burnout/clinical-load indicators only to authorized users; they must not make employment or clinical decisions automatically.

### 7.6 Reporting and auditability

- Users can generate or export consultation reports where their role permits.
- The system must record the author, timestamps, approval state, and AI-processing status for consultations.
- Administrators need an auditable record of access-sensitive actions, including exports and role changes.

## 8. Safety, privacy, and quality requirements

- Display a clear disclaimer before public/unauthenticated triage and near clinical-support output.
- Prominently instruct users to seek emergency care for severe symptoms and never delay emergency care while awaiting a response.
- Do not present generated output as a confirmed diagnosis, prescription, or independent clinical decision.
- Require clinician review before AI-generated documentation becomes an approved clinical record.
- Encrypt data in transit; protect data at rest according to the selected hosting and database capabilities.
- Minimize collection of personally identifiable and health information to what is necessary for the workflow.
- Define retention, deletion, access review, incident response, and consent policies before production clinical use.
- Log model/provider failures and unsafe-output reports without retaining unnecessary sensitive payloads.

## 9. Non-functional requirements

| Area | Requirement |
|---|---|
| Mobile and bandwidth | Core triage works on current mobile browsers and communicates progress during slow network or transcription processing |
| Accessibility | Keyboard-operable controls, readable contrast, labeled audio controls, and plain-language result hierarchy |
| Reliability | Health checks, graceful AI-provider fallbacks, request timeouts, and clear retry states |
| Performance | Typical text triage result target: under 15 seconds; show progressive state if longer. Audio result target begins after upload/transcription completes |
| Security | Authenticated endpoints enforce authorization server-side; secrets are stored only in environment/secret management |
| Observability | Track request failures, latency, model/provider usage, and safety/escalation events without logging raw PHI by default |
| Maintainability | Use one canonical patient and consultation identifier across operational and AI workflows |

## 10. Success metrics

Metrics are to be baselined during pilot; targets should be finalized with clinical and facility partners.

- Assessment completion rate and median time to result.
- Percentage of urgent/red-flag assessments that display and acknowledge escalation guidance.
- Clinician median documentation time before vs. after Copilot use.
- Percentage of generated notes edited or approved by a clinician.
- Handover completion rate at the end of active shifts.
- Multilingual assessment completion and fallback/error rate by language.
- AI service failure rate, p95 response time, and successful safe-fallback rate.
- Safety incident reports, corrected outputs, and guideline-review findings.

## 11. MVP acceptance criteria

The MVP is ready for controlled pilot use when:

- A CHW can complete a text assessment in any supported language and receive a readable urgency/action result.
- A supported audio assessment can be transcribed or receives a safe retry/fallback state.
- Urgent outputs visibly include escalation instructions and the product never suppresses the emergency disclaimer.
- An authenticated clinician can create/select a patient, run a consultation, review the AI output, and save an approved note.
- A doctor can generate, edit, save, and hand over a Copilot-derived consultation summary.
- Organization-level authorization prevents cross-organization patient and consultation access.
- Errors from speech, model, knowledge-retrieval, or network dependencies are observable and provide a user-safe response.
- Privacy, retention, clinical review, and escalation ownership have documented operational owners before external pilot enrollment.

## 12. Delivery priorities

### Phase 1 — Safe pilot foundation

- Reliable text and audio triage
- Urgency, red-flag, and referral presentation
- Patient/consultation linkage
- Authentication and organization scoping
- Clinician review and audit trail
- Core multilingual interaction

### Phase 2 — Workflow depth

- Document ingestion and patient-context retrieval
- Copilot SOAP notes, shift review, and handover
- Improved monitoring, reporting, and administrative controls
- Formal clinical content review cycle

### Phase 3 — Product consolidation

- Merge separate entry points into the core application where it improves continuity
- Establish a single source of truth for patients, consultations, and AI sessions
- Improve low-connectivity behavior and local-language quality through measured field feedback

## 13. Key risks and decisions

| Risk / decision | Product response |
|---|---|
| AI output may be incomplete or unsafe | Use guideline grounding, visible uncertainty, red flags, clinician review, and monitored fallback paths |
| Fragmented systems can create duplicate records | Establish canonical patient and consultation IDs before expanding integrated workflows |
| Local-language speech/translation can be inaccurate | Test per language, expose retry/typed alternatives, and do not overstate accuracy |
| Slow or unavailable model providers | Show processing status, time out safely, retry when appropriate, and offer non-AI escalation guidance |
| Sensitive health data handling | Implement scoped access, minimization, audit trails, and defined retention/governance before scale |
| Copilot draft could be mistaken for a final record | Mark drafts clearly and require clinician approval/editing before finalization |

## 14. Open questions

1. Which clinical guidelines and referral pathways are authoritative for each initial pilot facility and geography?
2. What is the approved clinical governance process for reviewing prompts, knowledge-base content, and reported unsafe outputs?
3. What consent, retention, and deletion policy applies to audio recordings, transcripts, and patient documents?
4. Which patient/consultation service is the canonical record during the transition to a unified platform?
5. What minimum offline or intermittent-connectivity experience is required for the first pilot?
6. Which users may view aggregate Copilot workload indicators, and what safeguards govern their use?
