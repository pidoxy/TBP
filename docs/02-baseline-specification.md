# 02 — Baseline Specification (as-built, June 2025)

**Purpose:** record precisely what "the original" did, so the rebuild can prove **parity** and then exceed it.
**Baseline window:** 2025-06-13 → 2025-06-25 (first coherent, deployed 3-repo system), with the Aug–Oct 2025 additions (report generator, landing page) treated as part of the baseline plateau. See [03](03-history-and-stability.md) for why this window.
**Method:** read from source at these refs. Items marked ⚠ are inferred, not observed running.

| Component | Repo | Ref used | Date |
|---|---|---|---|
| API (Express/Mongo) | `TheAidCare/Backend` | `main` (= `4bb401a` functional state; later commits only repoint engine URLs) | 2025-06-24 / 10-12 |
| Web app | `TheAidCare/frontend` | `staging` `9462687` (+ `development` `a958574`) | 2025-08-29 / 06-25 |
| Engine (FastAPI) | `pidoxy/Engine` | `3ac7ffb` (`aidcare-backend/`, June) and **`aabee2f` (deployed Oct 2025, unreachable by branch — fetch by SHA)** | 2025-06-18 / 2025-10-12 |
| Offline PWA client | `pidoxy/Engine` | `3ac7ffb` (`aidcare-pwa/`) | 2025-06-18 |

---

## 1. System context

```
 Browser (Next.js pages router, JS)                 Browser (PWA, Next app router, JSX)
   │  REST (axios/fetch)   │ socket.io                 │  REST + IndexedDB + service worker
   │                       │                           │
   │ ┌─────────────────────▼──────────────┐            │
   │ │ Backend: Express + TS + Mongoose   │◀───────────┘ (same REST API)
   │ │ MongoDB · JWT · socket.io          │
   │ └─────────────┬──────────────────────┘
   │               │ HTTPS (hard-coded DigitalOcean URL)
   └──direct──────▶▼──────────────────────────────────┐
      (transcribe,  Engine: FastAPI + SQLAlchemy        │
       upload)      Whisper-base (local) · Gemini 1.5   │
                    FAISS (MiniLM) · Tesseract OCR      │
                    SQL DB (patients, docs, sessions)   │
                    └───────────────────────────────────┘
```

Two datastores (Mongo, SQL), two patient tables, two ID origins. The browser calls the Engine **directly** for transcription and uploads (`NEXT_PUBLIC_API_ENGINE_URL`).

---

## 2. Baseline requirements (BL)

### 2.1 Identity and organisation
| ID | Behaviour | Where implemented |
|---|---|---|
| **BL-01** | **Org self-signup** creates an organisation and a root user with role `organization`. Web: `/signup` (orgName, orgEmail, orgPassword) → `/signup/success`. | `POST /api/v1/organization/with-root-user` (no auth); FE `pages/signup/*` |
| **BL-02** | **Login/logout.** Email+password → JWT (default expiry **90 days**) → `access` cookie (`httpOnly`, `secure` in production, sameSite configurable) plus a readable `logged_in` cookie; also accepts `Authorization: Bearer`. | `auth.controller.ts`, `auth.middleware.ts`; FE `pages/login.js`, `utils/auth.js` |
| **BL-03** | **Password lifecycle:** forgot, reset-by-token, update (authenticated). Mail via nodemailer/pug. | `auth.router.ts` ⚠ email delivery not verified |
| **BL-04** | **Staff onboarding:** admin creates users in the org with role `consultant` (default) or `chw`. Web: `/onboard` form (name, email, password, role). PWA: `/admin/invite` + `/register/[token]` invite-token registration. `register` also auto-logs-in the created user (sets cookie). | `POST /auth/register`; FE `pages/onboard.js`; PWA `admin/invite`, `register/[token]` |
| **BL-05** | **Roles:** `consultant`, `organization` (admin), `chw`. `authorize(...roles)` middleware. Org-scoped user directory: `GET /user/organization`, `GET /user/me`. A `Role` collection and permission validators exist but **no routes use them**. | `user.model.ts`, `role.model.ts`, `user.router.ts` |
| **BL-06** | **Org read/update/delete.** `PATCH` and `DELETE` require role `organization`. | `organization.router.ts` |

### 2.2 Patients and documents
| ID | Behaviour | Where |
|---|---|---|
| **BL-07** | **Create patient:** firstName, lastName, phoneNumber?, dateOfBirth (not in future), gender (`male/female/other/prefer_not_to_say`), bound to caller's organisation, `_id` = UUID. Web: "New patient" modal/prompt. | `patient.model.ts`, `patient.validation.ts`; FE `components/patients/NewPatientModal.js` |
| **BL-08** | **Engine mirror:** after creating the Mongo patient, Backend `POST`s to Engine `/patients/` so the Engine has the same `patient_uuid` (extra Engine fields: address, emergency contact, history, allergies, medications). | `patient.service.ts` L29–42 (dual write) |
| **BL-09** | **List and view:** `GET /patients/organization` (patients with consultations), `GET /patients/:id` (with chat messages), `GET /patients/:patientId/consultation/:consultationId` (patient + one consultation's messages). Web sidebar lists patients; patient page shows data and history. | `patient.router.ts`; FE `Sidebar`, `pages/app/patient/*` |
| **BL-10** | **Document upload** per patient (PDF/images). Engine stores file, runs **Tesseract OCR** (English), records `processing_status` (`queued/processing/completed/completed_empty_text/completed_with_errors/failed`), exposes list. Called by browser directly. | Engine `POST /patients/{uuid}/upload_document/`, `GET .../documents/`; FE `DocumentUploader` |
| **BL-11** | **Documents as context:** last 5 processed documents; snippets of 800 chars (triage) / 1000 chars (clinical) injected into prompts with filename and upload date; response lists which documents were used (clinical). | `main.py` handlers |

### 2.3 Consultation and chat
| ID | Behaviour | Where |
|---|---|---|
| **BL-12** | **Start/resume consultation** via socket.io. Handshake query: `token`, `patientId`, `consultationId?`. With no `consultationId` the client emits `startConsultation` and the server creates a consultation, emits `consultationId`; with one, server emits `recentMessages`. Auth failure → `info` message + disconnect. | `chat.service.ts` |
| **BL-13** | **Send message:** client emits `message` `{transcript_text, manual_context, triage}`. Server stores user turn, emits it back, calls Engine, stores system turn with `triageData` or `clinicalData`, emits `response`, then `recentMessages`. Errors are reported on `info`. | `chat.service.ts` |
| **BL-14** | **Mode by role:** web sets `triage = (user.role === 'chw')`; others use clinical. The server honours the client flag. | FE `ChatDashboard` L62; `chat.service.ts` |
| **BL-15** | **Voice input:** `AudioRecorder` (MediaRecorder `audio/webm`) → confirmation modal ("Stop & Transcribe") → `POST {ENGINE}/transcribe/audio/` → text placed in the input box for review. | FE `AudioRecorder`, `ConfirmationModal` |
| **BL-16** | **Triage result panel:** urgency, summary, numbered actions, important notes, guideline references, extracted symptoms, retrieved guideline summary (source, code, case, score), patient-context-used flags. | Engine `process_text`; FE `ChatDashboard` |
| **BL-17** | **Clinical result panel:** potential conditions (name, reasoning, sources), suggested investigations (test, rationale, sources), medication considerations (info only), alerts/flags, differential summary, historical-context summary, manual context shown. | Engine `process_consultation`; FE `ChatDashboard` |
| **BL-18** | **Report generator:** mode detection (triage/clinical/unknown); builds a text report of patient + inference + documents; downloads `AIDCARE_Report_<name>_<date>.txt`. (PDF noted as "install jsPDF" — not done.) | FE `ReportGenerator` (Aug 29 2025) |
| **BL-19** | **History:** consultations per patient with titles and timestamps; open a consultation to see messages. | `consultation.router.ts` (`GET /consultations/:id/messages`), patient endpoints |
| **BL-20** | **Navigation:** sidebar with patient list, "new patient" prompt, logout; role redirects (admin → onboarding). | FE `Sidebar`, `LayoutShell` |

### 2.4 Engine (AI) behaviours
| ID | Behaviour | Detail |
|---|---|---|
| **BL-21** | **Symptom extraction.** Transcript → LLM → JSON list of symptoms. Gemini 1.5 Flash, temperature 0.1, `max_output_tokens=256`, markdown-fence stripping and retry. | `symptom_extraction.py` |
| **BL-22** | **Guideline RAG (CHW).** `all-MiniLM-L6-v2` embeddings, `faiss.IndexFlatL2`, **top-3**. Source: National Standing Orders **CHEW** and **CHO** (8 sections each: newborn, childhood, middle childhood, adolescent, adult (32 subsections), maternal, geriatric, facility management). Chunk text = guideline, section, age group, subsection+code, case, history items, examination items; metadata keeps clinical judgement, actions, notes. Index: **181 entries**. | `prepare_chw_kb.py`, `rag_retrieval.py` |
| **BL-23** | **Clinical RAG.** Same embedder; index combines CHEW/CHO + `medical_textbook_data.json` + IDSR disease JSON; **top-5**. Index: **199 entries** (≈18 beyond the guidelines). | `prepare_clinical_kb.py` |
| **BL-24** | **Patient context in prompts:** first/last name, DOB, gender, medical history, allergies, current medications, CHW manual context, historical document snippets. Prompt rules: ground strictly in provided guidelines, do not invent actions, no definitive diagnosis, avoid allergens, factor comorbidities. | `recommendation.py`, `clinical_support_generation.py` |
| **BL-25** | **Session persistence (Engine SQL):** `ConsultationSession` stores mode, transcript, manual context, extracted info JSON, retrieved docs summary JSON, final recommendation JSON, audio path. | `db_models.py` |
| **BL-26** | **Health:** `GET /` and `GET /health` (model initialised flag). | `main.py` |
| **BL-27** | **Offline PWA (separate client in the Engine repo):** installable, service worker cache, IndexedDB (`idbService`), role dashboards (admin/doctor/CHW), doctor consult flow with audio + documents, patient create, invite registration, push/background-sync claims. | `aidcare-pwa/` @ `18a378c` |
| **BL-28** | **Marketing:** landing page (Letam, Sep–Oct 2025), SEO metadata, Google Analytics via `NEXT_PUBLIC_GA_ID`. | FE `landing_page`/`letam_fe` merged to `main` |
| **BL-29** | **Deployment:** Engine Dockerfile (multi-stage, Python 3.11) on DigitalOcean App Platform; FE on Netlify (CD from Jun 17) / Vercel; Backend deployed (host not recorded in repo ⚠). | Dockerfiles, commit messages |
| **BL-30** | **Transport security:** `helmet`, CORS allow-list (`CORS_ORIGIN`, default `https://theaidcare.com`, `http://localhost:3000`) with credentials, cookie parser. Socket.io CORS is `*`. | `server.ts`, `chat.service.ts` |

### 2.5 Engine endpoint inventory (baseline `3ac7ffb`)
| Method & path | Purpose |
|---|---|
| `GET /`, `GET /health` | liveness |
| `POST /patients/`, `GET /patients/`, `GET /patients/{uuid}` | patient mirror |
| `POST /patients/create_with_documents/` | create + upload (added 06-18) |
| `POST /patients/{uuid}/upload_document/`, `GET .../documents/` | documents + OCR |
| `GET /patients/{uuid}/consultations/` | session summaries |
| `POST /transcribe/audio/` | Whisper transcription |
| `POST /triage/process_text/{uuid}` | triage from text (JSON `{transcript_text}`) |
| `POST /triage/process_audio/{uuid}` | triage from audio + `manual_context` form |
| `POST /clinical_support/process_consultation/{uuid}` | clinical support from audio + `manual_context` |
| ⚠ `POST /clinical_support/process_text/{uuid}` | **Called by the Backend since 2025-06-24 but absent from the Engine repo until 2026-03-30** (see BD-05) |

### 2.6 Baseline data shapes (the contract that must be reproduced)
Triage response (Engine → Backend → stored in `Chat.triageData`):
```json
{
  "session_uuid": "…", "mode": "chw_triage_text",
  "input_transcript": "…",
  "extracted_symptoms": ["…"],
  "retrieved_guidelines_summary": [{"source":"…","code":"…","case":"…","score":0.0}],
  "triage_recommendation": {
    "summary_of_findings": "…",
    "recommended_actions_for_chw": ["1. …","2. …"],
    "urgency_level": "Routine Care | Monitor at Home | Refer to Clinic for Assessment | Urgent Referral to Higher Facility/Hospital | Immediate Emergency Referral",
    "key_guideline_references": ["CHEW Guidelines - Code: 2.3, Case: …"],
    "important_notes_for_chw": ["…"]
  },
  "patient_context_used": {"has_medical_history":true,"has_allergies":false,"has_current_medications":false,"historical_documents_count":2}
}
```
Clinical response (stored in `Chat.clinicalData`): `session_uuid, mode, transcript, extracted_clinical_info{presenting_symptoms, symptom_details{}, relevant_medical_history, relevant_family_history, social_history_highlights, current_medications_mentioned, key_examination_findings_verbalized, allergies_mentioned}, manual_context_provided, retrieved_documents_summary[{source_type,source_name,hint,score}], clinical_support_details{potential_conditions[], suggested_investigations[], medication_considerations_info[], alerts_and_flags[], differential_summary_for_doctor}, historical_context_summary[]`.

Core v1 schemas extend these (add `traffic_light`, `red_flags`, `review_state`, metadata) without removing fields, so stored baseline messages remain renderable. See [06 §Schemas](06-api-and-realtime-contract.md).

### 2.7 Socket protocol (baseline)
| Direction | Event | Payload |
|---|---|---|
| C→S | handshake query | `token`, `patientId`, `consultationId?` |
| S→C | `info` | string (status **and** errors) |
| S→C | `consultationId` | string |
| S→C | `recentMessages` | `Chat[]` |
| C→S | `startConsultation` | `{transcript_text, manual_context, triage}` |
| C→S | `message` | `{transcript_text, manual_context, triage}` |
| S→C | `message` | the stored user turn |
| S→C | `response` | the stored system turn |

---

## 3. Baseline defect and gap register (BD)

Each row lists evidence and how Core addresses it. **These are the "better than it was" backlog.**

| ID | Severity | Defect / gap | Evidence | Core response |
|---|---|---|---|---|
| BD-01 | **High** | Clinician **manual context is silently dropped**: web sends `consultant_note`, server reads `manual_context`. | FE `ChatDashboard` L287 vs `chat.service.ts` L206/279 | FR-CON-05; contract test |
| BD-02 | **High** | **Two patient stores** and a non-transactional dual write; no compensation seen if the Engine call fails. | `patient.service.ts` L29–42 | FR-PAT-02 (one record) |
| BD-03 | Med | Engine URL **hard-coded** at 3 call sites and changed 3 times (`599bm`→`grboy`→`sf4zw`). | Backend commits `6f4b2f1`, `2b533d5`, `6341606` | Config via env; internal-only engine |
| BD-04 | **High** | Engine handlers show **no authentication**; the browser calls them directly; socket CORS `*`. | `main.py`; `chat.service.ts` L96 | ADR-03: engine private; API authenticates |
| BD-05 | **High** | **Deployed Engine ≠ any reachable branch.** Backend calls `/clinical_support/process_text/{id}` from 2025-06-24; no *reachable* commit contains it before 2026-03-30. **Resolved by evidence:** the engine deployed on DigitalOcean (Oct 2025) came from commits `0dacdcb` ("gemini api model fix") and `aabee2f` ("gemini version update"), both 2025-10-12, which GitHub still serves by SHA but no current branch contains (history was rewritten). `aabee2f` contains `POST /clinical_support/process_text/{patient_uuid}`, OpenAI `whisper-1` API transcription and `gemini-2.5-flash` defaults. | DO deployment history; `gh api repos/pidoxy/Engine/commits/aabee2f`; snapshot read 2026-10-09 | Treat `aabee2f` as the **true Engine baseline**; tag it in WP-01 before GitHub garbage-collects it |
| BD-06 | Med | **Mode chosen by client** (`triage` flag); role→mode mapping lives in the browser. | `ChatDashboard` L62; `chat.service.ts` | FR-CON-01 server-side |
| BD-07 | Med | Errors travel on the generic `info` event; UI can spin forever. | `chat.service.ts`; fixed only on 2026-06-09 (`6c02009`) | FR-CON-03 typed `errorMessage` |
| BD-08 | Med | RBAC is three hard-coded roles; `Role`/permission model exists but is unused; patient routes not role-differentiated. | `role.model.ts`, `permission.schema.ts`, `patient.router.ts` | FR-ID-05 matrix; FR-ID-09 later |
| BD-09 | Low | Report is a `.txt` download. | `ReportGenerator` L301–306 | FR-RPT-01 PDF |
| BD-10 | Med | **Rate limiter disabled** (commented out). | `server.ts` `// app.use(rateLimiter)` | FR-PUB-04, NFR-07 |
| BD-11 | **High** | **Unauthenticated routes that create/read users:** `POST /user`, `GET /user/:id` have no `authenticate`; `POST /organization/with-root-user` is open (necessarily) with no verification seen. Exact exposure depends on `createUserSchema`/service ⚠ (test it). | `user.router.ts`, `organization.router.ts` | FR-ID-01/04/05; authz tests |
| BD-12 | Med | **English-only ASR.** Repo commit `3ac7ffb` used local `whisper-base` on CPU (30–90 s/request per later commit `f9d32aa`); the Oct-2025 deployed build `aabee2f` already used the OpenAI `whisper-1` API, still with no language hint. | `transcription.py` @ `3ac7ffb` and `aabee2f` | FR-VOI-02, FR-MIX-* |
| BD-13 | Med | Document OCR **synchronous in request**, English-only Tesseract, local-disk storage. ⚠ sync-ness inferred from handler flow | `document_processing.py` | FR-PAT-06 async + object storage |
| BD-14 | Med | **No automated tests** in Backend/frontend; Engine has a manual script only (added later). | trees | NFR-12, doc 09 |
| BD-15 | Med | **Thin clinical KB:** 181 CHW chunks; clinical 199; IDSR = 5 disease files; one textbook JSON. | `data/kb_*` | FR-KB-03/04, FR-CLN-07 |
| BD-16 | Med | **JWT in socket URL query** (logged by proxies); 90-day token lifetime; no refresh/revocation. | `chat.service.ts` L111; `auth.controller.ts` L21 | FR-ID-02 |
| BD-17 | Low | LLM defaults pinned to `gemini-1.5-flash-latest` (vendor-aging). | `recommendation.py` | ADR-08 provider interface |
| BD-18 | Med | Browser holds Engine URL (`NEXT_PUBLIC_API_ENGINE_URL`) and posts audio/files straight to it. | FE components | ADR-03 |
| BD-19 | Low | ID mix: Mongo ObjectId for users/orgs/consultations vs UUID for patients. | models | UUIDs everywhere (05) |
| BD-20 | Med | `register` auto-logs-in the new user (sets cookie) — an admin onboarding a user may have their session replaced unless the client discards it. ⚠ verify | `auth.controller.ts` L87–110 | FR-ID-04 |
| BD-21 | Low | No audit trail; no consent record; no retention policy. | — | FR-ADM-02, FR-PAT-09, doc 08 |
| BD-22 | Med | Three separate frontends (web, PWA, later triage/lang) duplicate auth/UI, so features drift. | repo trees | ADR-05 |

### What was good and must be preserved
1. **The core insight:** voice/text → symptoms → *retrieval from the national standing orders* → cited recommendation. Preserve citation and "no invention" prompt rules.
2. **Clinical mode** with sources per item and "informational, not prescribing" framing.
3. **Patient context + document context** in prompts, with transparency about what was used.
4. **Consultation as a persisted chat** with structured AI payloads attached.
5. **Org-scoped multi-tenant model** with roles.
6. **Editable transcript before submit.**
7. **Session record per AI invocation** (transcript, extracted info, retrieval summary, recommendation) — an audit-friendly design.

---

## 4. Baseline acceptance script (used for parity in [09](09-test-and-acceptance-plan.md))

1. Sign up an org (BL-01) → land on success → log in (BL-02).
2. Onboard one `consultant` and one `chw` (BL-04).
3. As CHW: create a patient (BL-07); open it; start a consultation; type "child has fever and cough for 3 days"; expect a triage panel with urgency, actions, references (BL-12/13/16).
4. Record 10 s audio; confirm; transcript appears editable; send (BL-15).
5. Upload a PDF lab report; wait for status; send another message; expect "documents used" (BL-10/11).
6. As consultant: open the same patient; send a clinical text; expect conditions/investigations/alerts with sources (BL-17).
7. Generate a report (BL-18).
8. Reload; reopen the consultation; history present (BL-12/19).
9. As admin: update org name (BL-06).

Core must pass this script unchanged (steps' UI details may differ) and additionally pass the improved checks in 09.
