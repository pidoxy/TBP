# AidCare Core — Product Requirements Document (v2.1)

**Date:** 2026-10-09 · **Status:** Draft for owner review · v2.1 adds original-intent requirements found in the owner's ChatGPT project ([03 §7](03-history-and-stability.md)) · **Owner:** Emmanuel Idoko
**Scope:** AidCare **Core (Tier 1)**. Copilot is **Tier 2** and specified separately in [12](12-copilot-tier.md).
**Companion docs:** baseline in [02](02-baseline-specification.md) · history in [03](03-history-and-stability.md) · architecture in [04](04-architecture.md).

---

## 1. Summary

AidCare Core is an AI-assisted frontline-care platform for Nigerian health workers. A **community health worker (CHW)** talks with (or types about) a patient, in the language the patient actually speaks — including **mixed language** such as Hausa + English — and AidCare:

1. understands the symptoms,
2. grounds the advice in the **Nigerian National Standing Orders for CHEW/CHO**,
3. returns a clear urgency level and next actions (and speaks them back),
4. records everything against a **patient in the organisation's workspace**,
5. and lets a **clinician** see the case, get **clinical decision support**, and take over.

It is **clinical decision support, not diagnosis**: every AI output is labelled, cited, and reviewable.

### 1.1 What this release is

> **The June 2025 platform, rebuilt as one monorepo and made better, with Lang and mixed-language voice triage built in.**

| Dimension | June 2025 baseline | Core 1.0 target |
|---|---|---|
| Codebases | 3 repos (+ a separate PWA) | **One monorepo**, one product |
| Backends the browser talks to | 2 (Backend + Engine directly) | **1** (API); Engine is internal |
| Patient identity | Two stores, dual-write | **One** patient record |
| Languages | English only | English, Hausa, Yorùbá, Igbo, Pidgin (text + spoken) |
| Voice | English Whisper (local, slow) | Multi-provider ASR with fallback, **mixed-language mode** |
| Safety | Disclaimer-level | Deterministic red-flag layer, review states, audit, fail-safe |
| Auth | JWT, token in socket URL, open CORS | Hardened sessions, RBAC matrix, org isolation tests |
| Reports | `.txt` | PDF + referral note |
| Offline | Separate PWA, partial | Installable, offline capture + static emergency guidance |
| Quality | No automated tests | Contract, unit, e2e, per-language eval gates |

### 1.2 Locked decisions (details in [13](13-decision-log.md))

| ID | Decision |
|---|---|
| ADR-01 | Baseline = June 2025 platform |
| ADR-02 | One monorepo (`pidoxy/Engine` becomes the product repo); `frontend` and `Backend` repos are archived |
| ADR-03 | One backend boundary: browser → `services/api` only. Python engine is internal (two runtimes, one boundary) |
| ADR-04 | One schema owner: Prisma. Engine owns no tables |
| ADR-05 | Surfaces are routes/modes in one web app, not separate apps |
| ADR-06 | Lang and mixed voice are options inside baseline workflows (authenticated *and* public) |
| ADR-07 | Copilot is a separate tier, isolated and flagged off in Core |
| ADR-08 | Requirements name capabilities, not vendors (ASR/LLM/TTS are pluggable) |

---

## 2. Problem and vision

**Problem.** Frontline workers use thick paper standing orders under time pressure, far from a doctor. Triage quality varies, escalation is late, nothing follows the patient, and the tools that exist assume English (or one language at a time). Clinicians reviewing referrals get inconsistent notes and have no quick evidence support.

**Vision.** One workflow where speaking naturally in any mix of Nigeria's major languages leads to a safe, guideline-grounded next step that a clinician can see and trust.

**Principles**
1. **Safety first, never false reassurance.** Any failure degrades toward *more* caution.
2. **Meet people in their language**, including when they mix languages.
3. **One record.** One patient, one consultation, one ID, everywhere.
4. **Grounded and cited.** Output traces to a named standing-order entry or reference.
5. **Human in the loop.** AI proposes; a person reviews where it matters.
6. **Works where the user is.** Mobile, low bandwidth, intermittent connectivity.
7. **Modes, not apps.** New capability = route/flag/provider, not a new deployable.

---

## 3. Scope

### 3.1 In scope (Core)
Organisations, users, roles · patients and documents · consultations with real-time chat · CHW triage · clinical support · voice capture + transcription · Lang · mixed-language voice triage · public triage · reports and referral notes · offline basics · admin and audit · knowledge-base management · marketing site.

### 3.2 Out of scope (Core)
Diagnosis/prescribing automation · full EHR, billing, scheduling, claims · emergency dispatch · lab/pharmacy integration · telemedicine video · **Copilot** (Tier 2: shifts, scribe/SOAP, handover, cognitive-load score) · languages beyond the five (P2).

### 3.3 Tiers
| Tier | Name | Contents | Status |
|---|---|---|---|
| 1 | **Core** | Everything in 3.1 | This PRD |
| 2 | **Copilot** | Doctor scribe → SOAP, shifts, handover, burnout/cognitive-load, admin team view | Isolated; see [12](12-copilot-tier.md) |

Core must not depend on Tier 2 code, tables, or env vars. Tier 2 may depend on Core's auth, org, patient and API.

---

## 4. Users and journeys

### 4.1 Personas
| Persona | Role in system | Goals | Constraints |
|---|---|---|---|
| **CHW / CHEW / CHO** | `CHW` | Triage quickly per national orders; know when to refer; document | Phone, patchy data, speaks local language, may be hands-busy |
| **Clinician / consultant** | `CLINICIAN` | See referred cases, get decision support, record decisions | Time-poor, wants citations and brevity |
| **Org admin / facility owner** | `ORG_ADMIN` | Onboard staff, control access, see usage | Not clinical, accountable for data |
| **Public user** | none | Know whether to seek care now | No account, may be low-literacy, may speak mixed language |
| **Clinical governor** (internal) | `PLATFORM_REVIEWER` | Review flagged outputs, approve KB changes | Needs queue + audit |
| **Programme stakeholder** (government parastatal / NGO) | none (P2) | See de-identified usage and referral patterns; support CHWs remotely | Not a clinical user; no patient-level access |

### 4.2 Journeys
**J1 — Org setup.** Admin signs up → verifies email → invites staff by email with a role → staff complete registration via single-use link. *(BL-01, BL-04)*

**J2 — CHW triage with a registered patient.** CHW opens patient (or creates) → starts consultation → picks language or **Mixed (auto)** → speaks or types → reviews/edit transcript → AI asks one follow-up at a time → result: urgency traffic light, red flags, actions, guideline citation → reply is spoken in patient's language → CHW generates referral note → case appears for clinicians. *(BL-12…BL-17)*

**J3 — Clinician takes over.** Clinician sees escalated case → opens consultation, history, documents → runs clinical support (text or audio) → reviews conditions/investigations/alerts with sources → marks reviewed, adds note → generates report. *(BL-14, BL-17, BL-18)*

**J4 — Patient documents.** Staff uploads lab report PDF/photo → OCR runs in background with status → text becomes context, with attribution in the output. *(BL-10, BL-11)*

**J5 — Public triage.** Visitor reads disclaimer → picks language/mixed → describes symptoms by voice/text → gets traffic-light guidance and emergency instruction. No account; optional anonymous persistence. *(Jan–Feb 2026 triage + lang)*

**J6 — Mixed-language voice.** Patient says "*Chest dey pain me since Monday, ina jin kamar BP ya hau*" → ASR keeps mixed transcript → extraction normalises to English symptoms → red-flag layer fires on chest pain → English referral note + reply in Pidgin/Hausa mirroring patient. *(new)*

**J7 — Offline field visit.** CHW installs PWA → loses signal → records patient + audio → sees static emergency guidance → reconnects → queue syncs, AI runs, result attached. *(BL-27)*

**J8 — Governance.** Reviewer sees flagged outputs and disagreements → corrects → feeds eval set → KB/prompt change goes through sign-off. *(new)*

---

## 5. Functional requirements

Columns: **ID · Requirement · Pri · Status · Baseline link.** Detailed contracts are in [06](06-api-and-realtime-contract.md); language/voice detail is in [07](07-language-and-voice-spec.md).

### 5.1 Identity, organisations, access (ID)
| ID | Requirement | Pri | Status | BL |
|---|---|---|---|---|
| FR-ID-01 | Org self-signup creates org + first `ORG_ADMIN`. Email verification required before first login. Signup is rate-limited and abuse-protected. | P0 | Improve | BL-01 |
| FR-ID-02 | Email+password login. Session via `HttpOnly; Secure; SameSite` cookie; short-lived access token; refresh rotation. **Tokens never appear in URLs** (incl. socket handshake). | P0 | Improve | BL-02, BD-16 |
| FR-ID-03 | Password forgot/reset (single-use, expiring token), change password; password policy; prior sessions revoked on change. | P0 | Baseline | BL-03 |
| FR-ID-04 | Admin invites staff by email with a role; invitee registers via single-use link. One mechanism replaces web `/onboard` and PWA `/register/[token]`. | P0 | Improve | BL-04 |
| FR-ID-05 | Roles `ORG_ADMIN`, `CLINICIAN`, `CHW` with a **server-enforced permission matrix** ([06 §RBAC](06-api-and-realtime-contract.md)). Every query is org-scoped. Cross-org access tests are release-blocking. | P0 | Improve | BL-05, BD-08 |
| FR-ID-06 | Admin can deactivate/reactivate a user and change role; active sessions revoked immediately. | P0 | New | — |
| FR-ID-07 | Login throttling and lockout; generic error messages. | P1 | New | — |
| FR-ID-08 | Org profile read/update; delete = soft-delete with retention window. | P1 | Improve | BL-06 |
| FR-ID-09 | Custom roles/permissions (the dormant baseline `Role` model). | P2 | New | BD-08 |

### 5.2 Patients and documents (PAT)
| ID | Requirement | Pri | Status | BL |
|---|---|---|---|---|
| FR-PAT-01 | Create patient: first/last name, DOB, gender (required); phone, address, emergency contact, medical history, allergies, current medications (optional). UUID id. Org-bound. | P0 | Improve | BL-07 |
| FR-PAT-02 | **One patient record.** No mirror/dual-write to the engine; the engine receives patient context in each request. | P0 | Improve | BL-08, BD-02 |
| FR-PAT-03 | Searchable org patient list with last consultation, last urgency badge, paginated. | P0 | Improve | BL-09 |
| FR-PAT-04 | Patient detail: demographics, background (editable), consultation timeline, documents. | P0 | Baseline | BL-09 |
| FR-PAT-05 | Edit patient; every edit audited with before/after field names (not values in logs). | P0 | New | — |
| FR-PAT-06 | Upload PDF/JPG/PNG (limit proposed 10 MB). Stored in object storage. **Asynchronous OCR job** with status `QUEUED→PROCESSING→COMPLETED/FAILED`, retry, error visible. | P0 | Improve | BL-10, BD-13 |
| FR-PAT-07 | Document text is used as context (bounded: last N documents, snippet length); the UI **shows which documents were used**. | P0 | Baseline | BL-11 |
| FR-PAT-08 | Duplicate warning on create (name+DOB+phone similarity). | P1 | New | — |
| FR-PAT-09 | Consent record per patient (data use, audio retention); data-subject export and delete workflow ([08](08-safety-privacy-governance.md)). | P1 | New | — |
| FR-PAT-10 | Patient merge. | P2 | New | — |

### 5.3 Consultations and real-time chat (CON)
| ID | Requirement | Pri | Status | BL |
|---|---|---|---|---|
| FR-CON-01 | Start a consultation for a patient with `mode` (`TRIAGE` or `CLINICAL`) and `language`. **The server decides which modes a role may use** (CHW: triage; clinician: both; admin: none). The client flag is not trusted. | P0 | Improve | BL-12, BL-14, BD-06 |
| FR-CON-02 | Real-time chat over socket.io: user turn persisted → AI turn persisted → both emitted. Idempotency key prevents duplicates on reconnect. | P0 | Improve | BL-13 |
| FR-CON-03 | Engine/AI failure emits a typed `errorMessage` event; UI leaves "processing" state and offers retry. No infinite spinners. | P0 | Improve | BD-07 |
| FR-CON-04 | Resume a consultation with history after reload/reconnect; works with auth cookie, no token in URL. | P0 | Improve | BL-12 |
| FR-CON-05 | The **manual context** field reaches the engine and is shown with the result. (Baseline lost it: BD-01.) | P0 | Improve | BL-13 |
| FR-CON-06 | Lifecycle: `ACTIVE → COMPLETED` (or `ESCALATED`). AI outputs carry `reviewState`: `DRAFT` (AI only) → `REVIEWED` (a human accepted/edited). | P0 | New | — |
| FR-CON-07 | Live collaboration room: CHW and clinician in the same consultation with presence and an **Escalate** action that notifies clinicians. | P1 | Improve | (Jun 2026) |
| FR-CON-08 | Consultation title auto-derived from the presenting complaint, editable. | P1 | Improve | BL-12 |
| FR-CON-09 | Per-message metadata: language, ASR provider/model/latency (if voice), LLM model, KB version, latency. | P0 | New | — |

### 5.4 CHW triage (TRI)
| ID | Requirement | Pri | Status | BL |
|---|---|---|---|---|
| FR-TRI-01 | Pipeline: transcript → symptom extraction (English-normalised list) → retrieval over CHEW/CHO standing orders → recommendation. | P0 | Baseline | BL-21, BL-22 |
| FR-TRI-02 | Output schema **v1** (see [06 §Schemas](06-api-and-realtime-contract.md)): `urgency_level` (enum `ROUTINE, MONITOR, REFER, URGENT, EMERGENCY`), `traffic_light`, `summary_of_findings`, `recommended_actions_for_chw[]`, `important_notes_for_chw[]`, `key_guideline_references[]`, `red_flags[]`, `extracted_symptoms[]`, `retrieved_guidelines_summary[]`, `patient_context_used`. | P0 | Improve | BL-16 |
| FR-TRI-03 | **Deterministic red-flag layer** runs on transcript *and* extracted symptoms (all five languages + mixed lexicon). A hit sets urgency ≥ `URGENT` regardless of LLM output and attaches the emergency instruction. LLM can raise but never lower it. | P0 | New | HZ-01 |
| FR-TRI-04 | Every recommendation cites ≥1 standing-order entry (document, section, code, case). If retrieval is empty or below a relevance threshold, say so explicitly and default to conservative referral. | P0 | Improve | BL-16 |
| FR-TRI-05 | Patient context (history, allergies, medications, documents) is used and displayed; allergies constrain medication advice. | P0 | Baseline | BL-24 |
| FR-TRI-06 | Multi-turn: AI asks **one** focused question at a time, never repeats, and stops when a defined sufficiency rule is met or red flag fires. User can end early. | P0 | Improve | (Feb 2026) |
| FR-TRI-07 | Each recommendation records KB version, model ids, prompt version. | P1 | New | — |
| FR-TRI-08 | Age-aware retrieval: patient DOB selects/boosts the matching standing-order section (newborn, child, adolescent, adult, maternal, geriatric). | P1 | New | — |
| FR-TRI-09 | Result presented as traffic light + plain-language headline + actions; emergency disclaimer never suppressed. | P0 | Improve | Jan 2026 |
| FR-TRI-10 | **Referral destination** (original intent): every `REFER`/`URGENT`/`EMERGENCY` result states the level of care to go to — `HOME`, `LOCAL_CLINIC (PHC)`, `DISTRICT_HOSPITAL`, `SPECIALISED_FACILITY` — taken from the cited standing-order entry where it specifies one, otherwise a conservative default by urgency. Added to the result schema as `referral_level`. | P1 | New | vision |
| FR-TRI-11 | **Guided step-by-step checkup** for low-literacy CHWs: one decision per screen, icon + text, yes/no or ≤ 4 choices, plain language; the engine's follow-up questions (FR-TRI-06) render as guided steps. | P1 | New | vision |
| FR-TRI-12 | **Facility directory** ("where to send patients"): org-maintained list of facilities by level and area; referral notes name a facility when known. | P2 | New | vision |

### 5.5 Clinical support (CLN)
| ID | Requirement | Pri | Status | BL |
|---|---|---|---|---|
| FR-CLN-01 | Pipeline: transcript/notes → structured clinical extraction (symptoms+details, history, family/social history, meds, exam findings, allergies) → retrieval (guidelines + textbook + IDSR, top-5) → support generation. | P0 | Baseline | BL-17, BL-23 |
| FR-CLN-02 | Output schema **v1**: `potential_conditions[{name,reasoning,source_ref[]}]`, `suggested_investigations[{test,rationale,source_ref[]}]`, `medication_considerations_info[{drug_class_or_info,details,source_ref[]}]`, `alerts_and_flags[]`, `differential_summary_for_doctor`, `historical_context_summary[]`. | P0 | Baseline | BL-17 |
| FR-CLN-03 | Text **and** audio input both supported through the same path. | P0 | Improve | BL-17 |
| FR-CLN-04 | Alerts shown first. AI-generated items are labelled informational and **never contain AI-generated dosing or prescriptions**. Any dosing shown comes only through FR-CLN-08 (quoted from an approved formulary entry). | P0 | Improve | BL-17 |
| FR-CLN-05 | Clinician can accept, dismiss, or annotate each item and mark the output `REVIEWED`. | P0 | New | — |
| FR-CLN-06 | Allergy/medication cross-check against the patient record (deterministic rule list) raising alerts. | P1 | New | — |
| FR-CLN-07 | Knowledge-base expansion plan with provenance and clinical sign-off (see FR-KB-03). | P1 | New | BD-15 |
| FR-CLN-08 | **Medication reference** (original intent): dosing, contraindications and local alternatives **quoted from an approved formulary source (e.g., NEML) with citation and edition date**; visible to `CLINICIAN` only (never to CHW or public); labelled "reference, not a prescription"; allergy cross-check applies (FR-CLN-06). Out of scope until the formulary source and clinical sign-off exist (OQ-13). | P1 | New | vision |

### 5.6 Voice capture and transcription (VOI)
| ID | Requirement | Pri | Status | BL |
|---|---|---|---|---|
| FR-VOI-01 | Browser recording with start/stop/cancel, confirm step, upload progress. Supports Chrome/Android and Safari/iOS (mp4/AAC fallback). | P0 | Improve | BL-15 |
| FR-VOI-02 | Transcription via the **ASR provider registry** with config-selected default and ordered fallback. | P0 | New | — |
| FR-VOI-03 | **Editable transcript** shown before submission; user can fix errors. | P0 | Baseline | BL-15 |
| FR-VOI-04 | Limits: ≤ 120 s per clip (proposed), ≤ 10 MB; accepted formats webm, mp4/m4a, wav, ogg, mp3. Clear errors. | P0 | New | — |
| FR-VOI-05 | Raw audio is deleted after transcription by default; retained only with recorded consent ([08](08-safety-privacy-governance.md)). | P0 | New | — |
| FR-VOI-06 | Streaming/partial transcription. | P2 | New | — |
| FR-VOI-07 | **Ambient consultation capture** (original intent, clinical mode): with patient and clinician consent, record the whole consultation; produce a transcript and extract clinical information from it; present suggestions on a **visual-only panel** (no audio output) so rapport is not disrupted. Speaker separation (diarisation) is P2. Consent, retention and provider basis per [08](08-safety-privacy-governance.md). | P1 | New | vision, May 2025 |

### 5.7 Lang — multilingual consultation (LANG)
Full spec: [07](07-language-and-voice-spec.md).

| ID | Requirement | Pri | Status |
|---|---|---|---|
| FR-LANG-01 | Languages: `en`, `ha`, `yo`, `ig`, `pcm`. Language is a property of the consultation and of each message. | P0 | New |
| FR-LANG-02 | UI strings come from a translation catalogue; `en` complete; others reviewed by a native speaker before release. | P0 | New |
| FR-LANG-03 | **Declared-language mode:** AI conversational replies are in the selected language. | P0 | New |
| FR-LANG-04 | Spoken replies (TTS) on demand and optional auto-play; **plays exactly once**; stop control; provider fallback. | P0 | New |
| FR-LANG-05 | Structured output values localised; **keys and enums stay English**; the clinician-facing note defaults to English. | P0 | New |
| FR-LANG-06 | Language persists across the session; changing it mid-consultation applies to subsequent turns and is recorded per message. | P0 | New |
| FR-LANG-07 | Language selection available in authenticated consultations **and** public triage. | P0 | New |
| FR-LANG-08 | User default language preference. | P1 | New |
| FR-LANG-09 | Emergency and red-flag messages come from a **static, native-reviewed phrase bank**, not generated text. | P0 | New |
| FR-LANG-10 | **Cross-language consultation:** author once, render per viewer language, translate once per message per target and cache. | P1 | New |
| FR-LANG-11 | UTF-8 input incl. diacritics (Yorùbá tonal marks, Igbo subdots); normalisation before extraction/matching. | P0 | New |
| FR-LANG-12 | Additional languages by adding a catalogue + lexicon + voices. | P2 | New |

### 5.8 Mixed-language voice triage (MIX)
| ID | Requirement | Pri | Status |
|---|---|---|---|
| FR-MIX-01 | A **Mixed (auto)** option sits beside the five declared languages in every triage entry point (authenticated chat and public). | P0 | New |
| FR-MIX-02 | The transcript is stored **verbatim** (mixed). Symptom extraction normalises to English clinical terms for retrieval. | P0 | New |
| FR-MIX-03 | Reply language **mirrors** the patient's dominant language (detected per turn); the model is *not* forced to a single language. | P0 | New |
| FR-MIX-04 | Red-flag lexicon includes code-switched phrasings; recall measured on a labelled mixed set. | P0 | New |
| FR-MIX-05 | ASR default and fallback chain are configuration; provider, model, latency recorded per message. | P0 | New |
| FR-MIX-06 | The referral/care note is **always English**; the original mixed transcript is attached. | P0 | New |
| FR-MIX-07 | **Fail-safe:** empty/low-confidence transcript or provider failure never lowers urgency; user is prompted to retry or type; if any emergency lexicon matches, emergency guidance still shows. | P0 | New |
| FR-MIX-08 | In-repo evaluation harness: WER/CER (normalised + raw), latency, **downstream preservation** (does the triage decision survive ASR errors). Runs on demand and nightly in CI with a fixed set. | P1 | New |
| FR-MIX-09 | Per-language and per-condition (noise/device) breakdowns visible to reviewers. | P1 | New |
| FR-MIX-10 | Consented, de-identified audio collection flow for evaluation data. | P1 | New |
| FR-MIX-11 | Offline ASR option (open model) and streaming. | P2 | New |

### 5.9 Public triage (PUB)
| ID | Requirement | Pri | Status |
|---|---|---|---|
| FR-PUB-01 | `/triage` needs no account. Mandatory disclaimer acknowledgment before first use; stored per device. | P0 | Improve |
| FR-PUB-02 | Same engine path as FR-TRI (same safety layer, same schema), with public-appropriate wording and an emergency call-to-action for `URGENT/EMERGENCY`. | P0 | Improve |
| FR-PUB-03 | Optional persistence of the anonymous session with retention limit; no PII required. | P1 | Improve |
| FR-PUB-04 | Abuse controls: per-IP rate limits, bot protection, request size limits, cost caps. | P0 | New |
| FR-PUB-05 | Print/share result (text). | P1 | New |
| FR-PUB-06 | **Public UX rules** (Jan 2026 PRD): golden path ≤ 60 s; one decision per screen; Grade-6 language; three displayed levels (Emergency / Urgent / Monitor ← the five internal levels); result = badge + one-sentence instruction + ≤ 3 steps + emergency call button; steps come from approved templates (deterministic); 48 px targets; works one-handed on low-end phones. | P0 | Improve |

### 5.10 Reports and referral (RPT)
| ID | Requirement | Pri | Status | BL |
|---|---|---|---|---|
| FR-RPT-01 | PDF consultation report: patient, dates, mode, languages, transcript, symptoms, urgency, actions, citations, review state, author. | P0 | Improve | BL-18 |
| FR-RPT-02 | One-page **referral note** (English) printable and shareable as text (WhatsApp-friendly). | P0 | New | — |
| FR-RPT-03 | Patient-facing summary in the patient's language, with TTS. | P1 | New | — |
| FR-RPT-04 | Record export (JSON/PDF) for data-subject requests. | P1 | New | — |

### 5.11 Offline and PWA (OFF)
| ID | Requirement | Pri | Status | BL |
|---|---|---|---|---|
| FR-OFF-01 | Installable PWA with offline app shell. | P1 | Improve | BL-27 |
| FR-OFF-02 | Offline capture of patients, notes and audio into IndexedDB; sync on reconnect with deterministic conflict policy; visible sync state. | P1 | Improve | BL-27 |
| FR-OFF-03 | **Static offline guidance:** emergency/red-flag instructions in all five languages with no AI dependency. | P0 | New | — |
| FR-OFF-04 | On-device ASR. | P2 | New | — |
| FR-OFF-05 | **Offline-first triage on basic Android** (original intent): deterministic standing-order decision trees run with no network; results sync later; QR/USB transfer between devices. | P2 | New | vision |

### 5.12 Administration and audit (ADM)
| ID | Requirement | Pri | Status |
|---|---|---|---|
| FR-ADM-01 | User management: list, invite, deactivate, role change. | P0 | Improve |
| FR-ADM-02 | **Audit log** (append-only): login, failed login, patient view/create/edit, document upload, export, role change, AI invocation (metadata only). Viewable by `ORG_ADMIN`; exportable. | P0 | New |
| FR-ADM-03 | Aggregate usage dashboard (consultations, urgency mix, language mix, ASR fallback rate). No patient-level data. | P1 | New |
| FR-ADM-04 | Safety review queue: outputs flagged by users or by rules (e.g., clinician disagreement). | P1 | New |
| FR-ADM-05 | `Organization.plan` entitlement (`CORE` / `COPILOT`). | P1 | New |
| FR-ADM-06 | **Feedback loop** (original intent): clinician corrections and user flags are stored, triaged, and converted into evaluation cases and a knowledge-base backlog. No automatic model retraining in Core 1.x. | P1 | New |
| FR-ADM-07 | **Programme dashboard** for government/NGO stakeholders: aggregate, de-identified usage and referral patterns across organisations that opt in. | P2 | New |

### 5.13 Knowledge base (KB)
| ID | Requirement | Pri | Status | BL |
|---|---|---|---|---|
| FR-KB-01 | Sources versioned in-repo (`data/knowledge/`): CHEW and CHO standing orders, textbook extract, IDSR. Deterministic build script produces index + metadata; artifacts built in CI/Docker, not hand-copied. | P0 | Improve | BL-22 |
| FR-KB-02 | Startup integrity check (vector count = metadata count; non-empty); failure marks `/health` degraded. | P0 | New | — |
| FR-KB-03 | Add-source pipeline with provenance, license note and clinical sign-off recorded. | P1 | New | — |
| FR-KB-04 | Retrieval eval set (symptom phrase → expected standing-order code), target hit@3 tracked per release. | P1 | New | — |
| FR-KB-05 | Evaluate multilingual embeddings versus English-normalisation. | P2 | New | — |
| FR-KB-06 | **Source register** listing every knowledge source with owner, edition/date, licence and permission status. The vision names: National Standing Orders (CHEW/CHO), Oxford Handbook of Clinical Medicine, WHO guidelines, National Essential Medicines List, IDSR. **No source ships to production without a recorded licence/permission (HZ-23).** | P0 | New | vision |

### 5.14 Marketing site (SITE)
| ID | Requirement | Pri | Status | BL |
|---|---|---|---|---|
| FR-SITE-01 | Landing page with CTAs to *Try triage* and *Sign up*; SEO metadata. | P1 | Baseline | BL-28 |
| FR-SITE-02 | Analytics only after consent; no health content in analytics events. | P1 | Improve | BL-28 |

---

## 6. Non-functional requirements

Targets marked *(proposed)* need owner confirmation or baseline measurement.

| ID | Area | Requirement |
|---|---|---|
| NFR-01 | Latency (text triage) | p95 ≤ 15 s end-to-end *(proposed)*; progress states if > 3 s |
| NFR-02 | Latency (voice) | Transcription p95 ≤ 10 s for ≤ 60 s audio *(proposed; Sahara averaged 5.8 s and OpenAI 2.9 s on the validation clip)* |
| NFR-03 | Availability | API 99.5 % monthly excluding planned maintenance *(proposed)*; engine outage must degrade to static guidance, not blank screens |
| NFR-04 | Mobile | Works at 360 px width on Android Chrome (current−2) and iOS Safari 16+; touch targets ≥ 44 px |
| NFR-05 | Bandwidth | Core triage page ≤ 300 KB gz initial JS *(proposed)*; audio upload resumable or retried |
| NFR-06 | Accessibility | WCAG 2.1 AA target; labelled audio controls; non-colour urgency cue |
| NFR-07 | Security | OWASP ASVS L2 target; secrets only in secret manager/env; dependency audit in CI; all authz server-side |
| NFR-08 | Privacy | Nigeria Data Protection Act 2023 alignment (counsel to confirm); minimisation; no raw PHI in logs/analytics; retention schedule enforced |
| NFR-09 | Observability | Structured logs with request id, per-provider latency/error metrics, alerting on ASR/LLM error rate and health-check failures |
| NFR-10 | Reliability | Provider timeouts + retries + fallback; circuit breaker; idempotent writes |
| NFR-11 | i18n | All user-visible strings via catalogue; no hard-coded English in components |
| NFR-12 | Maintainability | TypeScript strict in web/api; Python typed models for engine I/O; contracts generated from one source; CI runs typecheck + tests on every PR |
| NFR-13 | Portability | `docker compose up` reproduces the full stack locally (DB, API, engine, web) |
| NFR-14 | Cost | Per-triage variable cost budget tracked; public endpoints have daily spend caps |
| NFR-15 | Capacity | Pilot sizing *(assumption)*: 50 concurrent users, ~5,000 consultations/month |
| NFR-16 | Data integrity | Foreign keys + migrations only; no schema changes outside Prisma migrations |

---

## 7. Safety, privacy, governance (summary)

Full hazard analysis and controls are in [08](08-safety-privacy-governance.md). Non-negotiables:

1. Disclaimer before public triage and beside clinical-support output.
2. **Red-flag layer is deterministic, multilingual, and cannot be lowered by the LLM.**
3. AI output is always labelled `DRAFT` until a human reviews it where a clinician is involved.
4. No output states a confirmed diagnosis or prescription.
5. Every failure path degrades toward caution.
6. Audio is not retained without consent. PHI is not logged.
7. Sending health text/audio to third-party AI providers requires an approved data-processing basis (open question OQ-02).
8. Named owners for clinical content, incidents and data requests before external pilot.

---

## 8. Success metrics

| Area | Metric | Target at pilot (proposed) |
|---|---|---|
| Adoption | Weekly active CHWs per pilot site | set after baseline |
| Triage completion | % started assessments reaching a result | ≥ 85 % |
| Time to result | Median, text / voice | ≤ 5 / ≤ 8 min incl. conversation |
| Safety | Red-flag recall on labelled set, all languages incl. mixed | ≥ 98 % *(release gate)* |
| Safety | LLM-lowered-urgency incidents | 0 (structurally prevented) |
| Voice | Downstream preservation (urgency + referral intent) on mixed set | ≥ 90 % *(release gate)* |
| Voice | Normalised WER on mixed set, per language | tracked; no language > 2× best |
| Retrieval | Hit@3 on retrieval eval set | ≥ 85 % |
| Clinician | Share of AI outputs reviewed | ≥ 70 % |
| Reliability | Provider fallback rate / unrecovered error rate | < 10 % / < 1 % |
| Language | Completion rate parity (non-English vs English) | ≥ 0.9 |
| Satisfaction | CHW "would use again" | ≥ 80 % |

---

## 9. Release plan and acceptance

Phases, work packages and dependencies are in [10](10-delivery-plan.md). Test cases and gates are in [09](09-test-and-acceptance-plan.md).

### 9.1 Core 1.0 pilot-ready when
1. Every **P0** requirement passes its test group in [09](09-test-and-acceptance-plan.md).
2. **Parity:** every `BL-nn` from [02](02-baseline-specification.md) is demonstrably present or explicitly retired with a reason (parity matrix in 09 §3).
3. **Isolation:** cross-organisation access tests pass (FR-ID-05).
4. **Safety gates** met: red-flag recall, downstream preservation, no-LLM-lowering test, fail-safe tests (09 §6).
5. **One monorepo** build/deploy from a clean checkout; `frontend` and `Backend` repos archived with pointers.
6. Cold deploy smoke test passes: signup → invite → patient → consultation (text, voice, mixed) → report.
7. Governance owners and consent/retention policy documented (08).

### 9.2 Explicit non-gates
Copilot, additional languages, on-device ASR, streaming, patient merge.

---

## 10. Risks

| ID | Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|---|
| R-01 | LLM output unsafe/incorrect | M | H | Deterministic red-flag layer, grounding + citation, review states, eval gates |
| R-02 | Local-language quality (ASR, generation, TTS) uneven | H | H | Per-language gates, native review, static phrase bank for emergencies, typed fallback |
| R-03 | Sending PHI to third-party AI without a lawful basis | M | H | Resolve OQ-02 before pilot; minimise payloads; DPAs; provider allowlist |
| R-04 | Deployed engine drifted from git in 2025 (BD-05) | H | M | Re-implement from contract; contract tests |
| R-05 | Single-developer bus factor | H | H | Docs (this set), CI, tests, runbooks |
| R-06 | Vendor churn/deprecation (LLM, TTS, ASR) | H | M | Provider interfaces, pinned versions, nightly eval |
| R-07 | Thin clinical KB (181 CHW chunks; ~18 non-guideline in clinical KB) | H | M | FR-KB-03/04, sign-off pipeline, show "no match" honestly |
| R-08 | Benchmark evidence is a 1-clip slice | H | M | FR-MIX-08 with ≥ N clips per language; do not claim results beyond data |
| R-09 | Deploy instability at last push (Jun 10 2026) | M | M | WP-06 stabilise first; smoke tests |
| R-10 | Unpushed integration work lost | M | M | WP-01 push and tag immediately |
| R-11 | Pidgin has no dedicated ASR hint in several providers | H | M | Auto mode + provider selection by eval; typed fallback |
| R-12 | Public endpoint abuse / cost blow-up | M | M | FR-PUB-04, spend caps |

---

## 11. Open questions (owner input needed)

| ID | Question | Why it matters |
|---|---|---|
| OQ-01 | Is there **production data** (Mongo Atlas, Engine DB on DigitalOcean) that must be migrated? | Determines migration work (05) |
| OQ-02 | What is the lawful basis and provider set for sending health text/audio to OpenAI/Google/Intron/Azure? Any data-residency requirement? | Pilot blocker |
| OQ-03 | Who is the named **clinical governor** and who signs off KB/prompt changes? | Governance (08) |
| OQ-04 | Which pilot site(s), and which guidelines are authoritative there (NSO editions/dates)? | KB scope |
| OQ-05 | Intron Sahara commercial terms and key ownership after the challenge? | Default ASR |
| OQ-06 | Hosting preference: keep Vercel + Railway, add managed Postgres (Neon)? | Ops (11) |
| OQ-07 | Primary domain(s) and whether `frontline.` surface still desired (ADR-05 says no) | Routing |
| OQ-08 | Is the JCHEW document in scope for the KB (present in early repo as PDFs)? | KB |
| OQ-09 | Native-speaker reviewers for ha/yo/ig/pcm UI strings and phrase bank? | FR-LANG-02/09 |
| OQ-10 | Retention periods for audio, transcripts, anonymous sessions? | 08 |
| OQ-13 | **Medication dosing reference (original intent) — in or out of Core 1.0?** Which formulary (NEML edition) and who signs off? | FR-CLN-08; patient-safety |
| OQ-14 | **Public disclaimer:** mandatory first-use acknowledgement (V3 as built) or subtle footer only, "never mid-flow" (Jan 2026 PRD)? Recommendation: one-time first-use notice + persistent footer, never between questions | FR-PUB-01/06 |
| OQ-15 | **Ambient consultation capture in Core 1.0 or later?** It is the original clinical-mode idea but raises consent, noise and diarisation issues | FR-VOI-07 |
| OQ-16 | Source for the **facility directory** (national registry? org-maintained?) | FR-TRI-12 |
| OQ-17 | **Licences for Oxford Handbook / other textbook extracts** already in the clinical KB | FR-KB-06, HZ-23 |

---

## 12. Traceability

Every baseline requirement maps to Core as follows (full matrix with tests in [09 §3](09-test-and-acceptance-plan.md)).

| BL | Core requirement(s) | | BL | Core requirement(s) |
|---|---|---|---|---|
| BL-01 | FR-ID-01 | | BL-16 | FR-TRI-02, 04, 09 |
| BL-02 | FR-ID-02 | | BL-17 | FR-CLN-01…05 |
| BL-03 | FR-ID-03 | | BL-18 | FR-RPT-01 |
| BL-04 | FR-ID-04 | | BL-19 | FR-PAT-04, FR-CON-04 |
| BL-05 | FR-ID-05 | | BL-20 | FR-PAT-03 |
| BL-06 | FR-ID-08 | | BL-21 | FR-TRI-01 |
| BL-07 | FR-PAT-01 | | BL-22 | FR-TRI-01, FR-KB-01 |
| BL-08 | FR-PAT-02 (retired, replaced) | | BL-23 | FR-CLN-01 |
| BL-09 | FR-PAT-03, 04 | | BL-24 | FR-TRI-05 |
| BL-10 | FR-PAT-06 | | BL-25 | FR-CON-09, 04 §5.1 |
| BL-11 | FR-PAT-07 | | BL-26 | NFR-09, FR-KB-02 |
| BL-12 | FR-CON-01, 04, 08 | | BL-27 | FR-OFF-01, 02 |
| BL-13 | FR-CON-02, 05 | | BL-28 | FR-SITE-01, 02 |
| BL-14 | FR-CON-01 | | BL-29 | NFR-13, doc 11 |
| BL-15 | FR-VOI-01, 03 | | BL-30 | NFR-07, FR-ID-02 |
