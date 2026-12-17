# AidCare Product Requirements Document

Version: 1.0
Date: 2026-06-08
Status: Working PRD based on the current monorepo implementation
Authoring basis: repository inspection across `apps/web`, `apps/triage`, `apps/lang`, `aidcare-copilot`, `services/api`, `services/engine`, and architecture docs

## 1. Executive Summary

AidCare is an AI-assisted healthcare platform designed for frontline care delivery in Nigeria and similar low-resource settings. The platform combines clinician workflow support, community health worker triage, multilingual symptom capture, and doctor productivity tooling into a single product family.

The product currently spans four user-facing experiences:

1. `apps/web`: the main authenticated AidCare application for organizations, consultants, and community health workers.
2. `apps/triage`: a public or lightweight triage experience for symptom assessment without the full patient-management workflow.
3. `apps/lang`: a multilingual conversation-first triage experience for English, Hausa, Yoruba, Igbo, and Nigerian Pidgin.
4. `aidcare-copilot`: a doctor-focused copilot for live scribing, SOAP note generation, shift tracking, handover generation, and burnout visibility.

Behind these surfaces, AidCare uses:

- A TypeScript API for authentication, organizations, patients, consultations, and real-time chat orchestration.
- A Python AI engine for transcription, symptom extraction, triage recommendations, clinical support generation, multilingual interaction, text-to-speech, document processing, and copilot workflows.

AidCare’s core promise is to reduce the gap between limited healthcare capacity and growing patient demand by helping health workers capture information quickly, receive role-aware guidance, and act faster with more confidence.

## 2. Product Vision

AidCare should become the operating layer for AI-assisted care delivery in underserved and overstretched clinical environments.

The long-term product vision is:

- Give CHWs a safe, simple triage assistant that helps them identify risk, take the next best action, and escalate correctly.
- Give clinicians a structured assistant that reduces note-writing burden, improves consultation quality, and surfaces relevant guidance at the point of care.
- Give healthcare organizations a shared system for onboarding staff, managing patients, preserving consultation context, and monitoring workforce strain.
- Give multilingual users and low-bandwidth users access to healthcare guidance in familiar languages and interaction modes.

## 3. Problem Statement

AidCare addresses four connected problems:

### 3.1 Community health workers lack structured diagnostic support

CHWs in remote settings often operate with limited supervision, limited access to medical references, and inconsistent escalation pathways. They need a tool that can interpret symptoms, classify urgency, and suggest clear next steps without requiring specialist training.

### 3.2 Clinicians are overloaded and documentation-heavy

Doctors and consultants manage high patient volumes and frequently lose time to note-taking, transcription, recall, and shift handover. This increases cognitive load, reduces consultation quality, and introduces avoidable risk.

### 3.3 Language and literacy barriers reduce care access

Patients and frontline workers may be more comfortable speaking local languages than English. Existing digital health tools often assume English fluency, typing confidence, and stable connectivity.

### 3.4 Healthcare organizations lack a unified workflow layer

Patient intake, consultation records, triage assistance, AI outputs, uploaded documents, and shift-level intelligence are often fragmented across tools or not digitized at all.

## 4. Product Goals

### 4.1 Primary goals

- Reduce time to first meaningful clinical guidance.
- Improve consistency and safety of frontline triage decisions.
- Reduce clinician documentation burden during and after consultations.
- Make care support usable across multiple Nigerian languages.
- Provide organizations with a reusable patient and consultation system.

### 4.2 Secondary goals

- Improve patient handoff quality between shifts.
- Create auditable consultation histories.
- Support guideline-informed outputs through retrieval-augmented generation.
- Expand care access through lightweight public and mobile-friendly interfaces.

### 4.3 Non-goals

- AidCare is not intended to replace licensed medical judgment.
- AidCare is not a definitive diagnostic system.
- AidCare is not currently a full EHR.
- AidCare is not currently a billing, scheduling, or claims platform.

## 5. Target Users

### 5.1 Community Health Worker

Needs:

- Simple symptom capture
- Fast triage result
- Clear urgency classification
- Actionable next steps
- Support in local languages

Success looks like:

- The CHW can describe symptoms by text or audio and receive understandable guidance in under a few minutes.

### 5.2 Consultant / Clinician

Needs:

- Patient context
- Consultation history
- AI-assisted clinical support
- Faster documentation
- Better note quality

Success looks like:

- The clinician can document faster, review prior context, and get structured support without leaving the workflow.

### 5.3 Organization Admin / Facility Owner

Needs:

- Create an organization workspace
- Add users and roles
- Manage patients at organization scope
- Ensure secure access across teams

Success looks like:

- The organization can onboard staff quickly and keep patient and consultation workflows within one system.

### 5.4 Doctor Using Copilot

Needs:

- Live audio recording
- Auto-generated SOAP notes
- Patient summaries
- Shift tracking
- End-of-shift handover reports
- Burnout visibility

Success looks like:

- The doctor can move through a shift with less writing overhead and cleaner handovers.

### 5.5 Public / Unauthenticated User

Needs:

- Frictionless symptom assessment
- Clear disclaimer
- Mobile-first design
- Simple results

Success looks like:

- A user can start an assessment immediately and understand whether to monitor, seek care, or escalate urgently.

## 6. Product Scope

AidCare should be treated as one platform with multiple delivery surfaces.

### 6.1 Surface A: Main AidCare Web App (`apps/web`)

Core responsibilities:

- Marketing website and conversion pages
- User authentication
- Organization creation
- Staff onboarding
- Patient creation and management
- Consultation history
- Real-time AI-supported consultation chat
- Role-aware triage vs clinical support behavior
- Document upload
- Report generation

### 6.2 Surface B: Public Triage App (`apps/triage`)

Core responsibilities:

- Public or lightweight symptom assessment
- Onboarding disclaimer flow
- Chat-style conversation
- Text and microphone support
- Traffic-light style result presentation

### 6.3 Surface C: Multilingual Triage App (`apps/lang`)

Core responsibilities:

- Language selection
- Conversation flow in English, Hausa, Yoruba, Igbo, and Pidgin
- Result display localized to language context
- Audio playback support through TTS

### 6.4 Surface D: AidCare Copilot (`aidcare-copilot`)

Core responsibilities:

- Doctor selection / session start
- Shift start and shift context
- Live consultation recording
- Audio transcription
- SOAP note generation
- Patient summary extraction
- Complexity scoring and flags
- Consultation persistence
- Shift review
- Handover generation
- Burnout / CLS visibility
- Admin dashboard for doctor monitoring

## 7. Current Product State

This PRD reflects a platform that is functional but still consolidating.

### 7.1 What is clearly implemented

- Auth flows for login, signup, and invited user onboarding in the main web app.
- Organization and patient structures in the TypeScript API.
- Real-time consultation workflow in the main web app via Socket.io.
- Role-aware AI flow: CHW users receive triage output, while consultant users receive clinical support output.
- Audio transcription and text processing endpoints in the Python engine.
- Multilingual triage endpoints and multilingual frontend.
- TTS generation in the engine.
- Patient document upload support in the engine.
- Copilot doctor flows: shift start, scribe, consultation save, shift dashboard, handover, admin monitoring.

### 7.2 What appears to be in transition

- Data layer migration from older Mongoose-style models to Prisma/PostgreSQL.
- Consolidation of separate repos into the monorepo.
- Unification of patient and consultation source-of-truth across API and engine.
- Final positioning of the public triage app versus the main app’s triage flow.

### 7.3 Product implication

The PRD should define both:

- the present system the team can ship and iterate on now, and
- the intended unified platform state the architecture is moving toward.

## 8. Core User Journeys

### 8.1 Organization creates workspace and signs in

1. An organization admin lands on the marketing site.
2. The admin creates an organization via signup.
3. The admin is provisioned as the root user for that organization.
4. The admin enters the authenticated app.
5. Additional users can be invited or onboarded with organization context.

Expected outcomes:

- Organization record exists
- Root admin has authenticated access
- Team onboarding can begin

### 8.2 CHW starts a new patient consultation

1. CHW signs into the main app.
2. CHW opens the dashboard.
3. If no patient exists, CHW creates a patient first.
4. CHW enters text or records audio for symptoms.
5. The app creates a consultation session via WebSocket.
6. The engine returns extracted symptoms, guideline-backed triage, and recommended actions.
7. The result is stored under the patient consultation history.

Expected outcomes:

- A patient record exists
- A consultation record exists
- A triage result is visible and reviewable later

### 8.3 Consultant uses clinical support on an existing patient

1. Consultant signs into the main app.
2. Consultant opens a patient page with prior consultation history.
3. Consultant provides audio or text plus optional manual context.
4. The app routes to the clinical support flow instead of the CHW triage flow.
5. The engine performs deeper information extraction, RAG retrieval, and support generation.
6. The response is shown inside the consultation thread.

Expected outcomes:

- The consultant receives structured support, not just triage.
- The session is linked to the patient and can incorporate historical patient document context.

### 8.4 Public user completes a lightweight triage

1. User opens the triage app.
2. User reads and accepts a disclaimer.
3. User starts an assessment.
4. User types or records symptoms.
5. AidCare responds conversationally and eventually produces a result.
6. The result is displayed with a risk level and action guidance.

Expected outcomes:

- The user can access care guidance without account creation.
- The UI remains lightweight and mobile friendly.

### 8.5 User completes multilingual triage

1. User selects a language.
2. User interacts with the conversation in the chosen language.
3. AidCare continues the conversation using language-specific prompts and endpoints.
4. Results are returned in a form appropriate to that experience.
5. Optional TTS output can reinforce accessibility.

Expected outcomes:

- The language barrier is reduced.
- The experience feels local and conversational.

### 8.6 Doctor completes a consultation with Copilot

1. Doctor selects profile and confirms ward.
2. Doctor starts a shift.
3. Doctor records patient consultation audio.
4. Copilot transcribes the encounter and generates a SOAP note.
5. Doctor edits the SOAP note if needed.
6. Doctor saves the consultation.
7. Copilot updates the shift record and cognitive load state.

Expected outcomes:

- Documentation time is reduced.
- Structured notes are saved.
- The doctor can continue quickly to the next patient.

### 8.7 Doctor ends shift with handover

1. Doctor opens the shift page.
2. Doctor reviews consultations and complexity.
3. Doctor opens handover.
4. Copilot generates a prioritized handover report.
5. Doctor copies or shares the report and ends the shift.

Expected outcomes:

- Incoming teams receive a concise patient-status summary.
- Critical cases are surfaced first.

## 9. Functional Requirements

### 9.1 Marketing and Conversion

The product must:

- Present AidCare as AI-powered support for communities and clinicians.
- Explain dual value propositions for CHWs and clinicians.
- Offer clear CTAs to sign up or log in.
- Support analytics for key conversion events.

### 9.2 Authentication and Access Control

The product must:

- Allow login with email and password.
- Allow organization signup with automatic root-user creation.
- Allow invited or organization-linked staff onboarding.
- Persist authenticated sessions in local storage and/or cookies.
- Enforce route protection for authenticated product areas.
- Support at least these roles:
  - Organization
  - Consultant
  - Community Health Worker

### 9.3 Organization Management

The product must:

- Create organizations.
- Associate users with organizations.
- Scope patient lists to organization membership.
- Preserve role-aware behavior across the organization.

### 9.4 Patient Management

The product must:

- Create patients with core demographics.
- Retrieve all patients for an organization.
- View an individual patient.
- Preserve patient consultation history.
- Support linking patient records to AI-generated sessions.

### 9.5 Consultation Management

The product must:

- Create consultations.
- Associate consultations with patients.
- Preserve time-stamped chat messages.
- Distinguish user messages from AI/system responses.
- Support revisiting a prior consultation thread.

### 9.6 Real-Time Consultation Chat

The product must:

- Open a WebSocket session for patient-specific consultations.
- Start new consultations.
- Continue existing consultations.
- Emit user messages immediately.
- Render AI responses once engine processing completes.
- Route requests based on role:
  - CHW -> triage flow
  - Consultant -> clinical support flow

### 9.7 CHW Triage Support

The product must:

- Accept text symptom input.
- Accept audio symptom input where supported.
- Extract symptoms from raw narrative input.
- Retrieve relevant standing orders or guideline context.
- Produce urgency level, summary, and recommended CHW actions.
- Present outputs in understandable language.

### 9.8 Clinical Support

The product must:

- Accept consultation audio or text.
- Accept optional manual context from the clinician.
- Perform deeper clinical information extraction.
- Retrieve relevant medical knowledge.
- Produce structured support outputs for clinicians.
- Support patient-scoped clinical processing using historical documents where available.

### 9.9 Document Upload and Processing

The product must:

- Allow uploading patient documents.
- Store uploaded files.
- Extract text from uploaded documents.
- Associate documents with patients and optionally consultations.
- Make extracted text available to downstream AI workflows.

### 9.10 Public Triage Experience

The product must:

- Present a disclaimer before first use.
- Store disclaimer acknowledgment locally.
- Provide a simple start screen.
- Support text and microphone interaction.
- Present results using intuitive severity visual cues.
- Provide action-oriented recommendations.

### 9.11 Multilingual Support

The product must:

- Support at least English, Hausa, Yoruba, Igbo, and Pidgin.
- Maintain language-specific greetings and prompts.
- Allow continued back-and-forth conversation in the selected language.
- Provide text-to-speech or spoken response support where configured.

### 9.12 Copilot Scribe

The product must:

- Allow a doctor to start a shift.
- Allow audio capture from the browser.
- Transcribe the recording.
- Generate a SOAP note.
- Produce a patient summary.
- Produce a complexity score and clinical flags.
- Allow editing before saving.
- Save consultations against the current shift.

### 9.13 Shift Management and Handover

The product must:

- Track active shifts.
- Show consultation count and average complexity.
- Generate a handover report for the shift.
- Separate critical, stable, and discharged/transferred patients in the handover.
- Provide a plain-text export format suitable for messaging tools.

### 9.14 Burnout / CLS Monitoring

The product must:

- Compute a Cognitive Load Score for doctors.
- Present at least safe, moderate, and high-risk statuses.
- Show per-doctor status in an admin dashboard.
- Surface red-zone alerts for immediate attention.

## 10. User Experience Requirements

### 10.1 UX Principles

- Simplicity over density for frontline and public flows.
- Role-aware complexity: CHW flows should feel simpler than consultant flows.
- Mobile-friendly first, especially for triage interfaces.
- Minimal dependency on typing where voice can help.
- Clear visual hierarchy for urgency.
- Explicit disclaimer language where health risk exists.

### 10.2 Main Web App UX

- Dashboard should make it obvious how to begin a new consultation.
- Patient creation should be easy and interruptible from the consultation flow.
- Consultation history should be easily revisitable.
- AI outputs should feel embedded in the workflow, not detached from it.

### 10.3 Public and Multilingual Triage UX

- First-time users must be able to begin in under 30 seconds.
- Conversation UI should feel safe, calm, and non-technical.
- Empty states and loading states should reassure the user that analysis is in progress.

### 10.4 Copilot UX

- Recording must be a single primary action.
- The system should minimize context switching for doctors.
- Editing SOAP notes should be fast and straightforward.
- Shift handover output should be readable at a glance.

## 11. AI and Data Requirements

### 11.1 AI Capabilities

AidCare currently depends on:

- Audio transcription
- Symptom extraction
- Clinical information extraction
- Triage recommendation generation
- Guideline retrieval using FAISS
- Multilingual response generation
- Text-to-speech generation
- SOAP note generation
- Handover report generation
- Burnout score calculation

### 11.2 Knowledge Sources

The engine includes local knowledge assets such as:

- CHW/CHEW/CHO standing orders
- Clinical knowledge base files
- Medical source documents
- Indexed retrieval assets for FAISS search

### 11.3 Data Entities

The unified target data model includes:

- User
- Organization
- Role
- Patient
- Consultation
- Chat
- PatientDocument

Additional copilot-specific entities appear to include:

- Doctor
- Shift
- Consultation records for copilot workflows
- Burnout score records

## 12. Non-Functional Requirements

### 12.1 Performance

- Initial triage responses should feel near-real-time for text input.
- Audio workflows should clearly indicate recording, processing, and completion states.
- The platform should degrade gracefully if upstream AI calls slow down.

### 12.2 Reliability

- Health endpoints must be available for monitoring.
- Rate limiting and caching should protect the engine from overload.
- Consultation sessions should not silently disappear during a workflow.

### 12.3 Security

- Protected routes must require authentication.
- Consultation and patient access must be scoped appropriately.
- Passwords must be stored securely.
- Cookies and tokens must follow environment-aware security configuration.
- Patient documents must be stored with careful access controls.

### 12.4 Compliance and Safety

- Every public triage experience must include a clear medical disclaimer.
- Outputs must be framed as guidance or support, not definitive diagnosis.
- Emergency escalation guidance must be clearly visible in high-risk cases.

### 12.5 Accessibility

- The product should support keyboard-friendly input where possible.
- Color-coded risk must not be the only severity signal.
- Voice support should be treated as an accessibility feature, not only a convenience feature.

## 13. Metrics and Success Criteria

### 13.1 Platform metrics

- Sign-up conversion rate
- Login-to-first-consultation rate
- Organization activation rate
- Monthly active health workers

### 13.2 CHW / triage metrics

- Time to completed assessment
- Percentage of assessments completed successfully
- High-risk referral rate
- Repeat usage rate
- Language selection distribution

### 13.3 Clinician workflow metrics

- Average consultation documentation time
- Percentage of consultations saved with AI assistance
- Revisit rate for prior consultations
- Number of uploaded patient documents used in care workflows

### 13.4 Copilot metrics

- Average time from recording stop to SOAP note availability
- SOAP edit rate before save
- Shift handover generation rate
- Average CLS by doctor and ward
- Red-zone alert frequency

## 14. Risks and Constraints

### 14.1 Product risks

- Users may over-trust AI outputs unless disclaimers and framing are strong.
- Public triage may be misunderstood as diagnosis.
- Language quality may vary across supported local languages.

### 14.2 Technical risks

- The data architecture is mid-migration between older and target models.
- Duplicate patient representations can create fragmentation.
- Multiple app surfaces increase maintenance overhead.
- AI provider latency, cost, or quota issues can affect core flows.

### 14.3 Operational risks

- Healthcare org onboarding may require more operational support than self-serve tools alone provide.
- Voice capture quality in noisy environments may degrade output quality.
- Clinical adoption depends heavily on trust, speed, and editability.

## 15. Roadmap Priorities

### 15.1 Near-term priorities

- Finalize unified patient and consultation source-of-truth.
- Complete Prisma/PostgreSQL migration across the platform.
- Clarify whether `apps/triage` remains standalone or merges into the core platform strategy.
- Harden document upload and patient-scoped clinical support.
- Improve production readiness around env configuration, CORS, and deployment consistency.

### 15.2 Medium-term priorities

- Stronger admin tooling for organizations.
- Invitation and team management workflows.
- Better consultation search and filtering.
- More explicit auditability of AI outputs and guideline references.
- Offline-aware or low-connectivity enhancements for field use.

### 15.3 Longer-term opportunities

- Deeper EHR interoperability
- Facility and referral mapping
- Expanded language coverage
- Care pathway analytics
- Workforce planning insights from CLS trends

## 16. Open Questions

These are the main product questions that still need explicit resolution:

1. Is the main web app the long-term home for CHW triage, or should the public triage app remain a separate product surface?
2. Which service is the authoritative owner of patient and consultation records in production?
3. Will Copilot remain a distinct product brand or become a module within AidCare proper?
4. What level of organization administration is expected in self-serve mode versus manually supported onboarding?
5. Which AI outputs must be persisted permanently versus treated as ephemeral session results?
6. What regulatory, consent, and storage requirements apply to patient audio in target deployments?

## 17. Recommended Product Positioning

The strongest current positioning is:

AidCare is an AI-assisted care operations platform for frontline health workers, clinicians, and healthcare organizations. It combines triage, multilingual care guidance, patient-linked consultation support, and doctor copilot workflows in a system designed for low-resource, high-pressure environments.

That framing matches both the present codebase and the likely strategic direction better than positioning AidCare as only a triage app, only a documentation tool, or only a public health chatbot.

## 18. Appendix: Product Surface Summary

### Main web app

- Audience: organizations, consultants, CHWs
- Key value: patient and consultation workflow plus role-aware AI support

### Public triage app

- Audience: public users or lightweight field usage
- Key value: simple symptom assessment with clear urgency output

### Multilingual app

- Audience: users needing local-language interaction
- Key value: lower language barrier and more natural symptom capture

### Copilot

- Audience: doctors and supervisors
- Key value: transcription, SOAP automation, handover quality, and cognitive load visibility

