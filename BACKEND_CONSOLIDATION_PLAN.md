# Backend Consolidation Plan

This document is the backend counterpart to `FRONTEND_CONSOLIDATION_PLAN.md`.

The goal is to consolidate backend responsibilities without losing the real product features already built across `services/engine`, `services/api`, `packages/database`, and the legacy `aidcare-backend` folder.

## Recommended Canonical Setup

Use four canonical backend layers:

1. `packages/database`
   - Source of truth for shared PostgreSQL schema
   - Shared app tables for users, organizations, patients, consultations, chats, and patient documents

2. `services/api`
   - Main app-facing backend for `apps/web`
   - Authentication, users, organizations, patients, consultations, and WebSocket orchestration
   - Gateway to `services/engine` for AI inference

3. `services/engine`
   - AI and processing service
   - Transcription, triage, multilingual conversation, clinical support, OCR, TTS
   - Doctor copilot endpoints for now

4. `aidcare-backend`
   - Legacy donor only
   - No new work should land here
   - Mine it for missing data assets and scripts, then retire it

Short-term rule:

- `packages/database` owns shared app schema
- `services/api` owns app records and app auth
- `services/engine` owns inference, document processing, TTS, and copilot logic
- `aidcare-backend` is a donor, not a destination

## What Each Backend Currently Contributes

### `services/engine`

This is the richest backend in the repo today.

It already contains:

- audio transcription via OpenAI Whisper
- symptom extraction via OpenAI GPT-4o-mini
- CHW triage recommendation generation via OpenAI GPT-4o-mini
- multi-turn triage conversation flow
- multilingual Nigerian language triage flow
- ElevenLabs TTS proxy
- clinical support generation
- OCR and PDF document processing
- FAISS-based CHW and clinical knowledge retrieval
- health, cache, and rate-limit admin endpoints
- doctor copilot endpoints
- admin dashboard endpoints for copilot

This is the real AI engine and should remain the canonical processing service.

### `services/api`

This is the app backend for the authenticated product.

It already contains:

- auth endpoints
- organization and user management
- patient creation and lookup
- consultation and chat persistence
- WebSocket consultation flow
- Prisma integration for some services

But it is still mid-migration and not yet internally consistent.

### `packages/database`

This is the correct source of truth for shared app data.

It already defines:

- `users`
- `organizations`
- `roles`
- `patients`
- `consultations`
- `chats`
- `patient_documents`

This should drive both Prisma and any SQLAlchemy mirror models used by the Engine.

### `aidcare-backend`

This is the older engine/backend prototype.

It still contributes:

- older scripts for preparing knowledge bases
- sample transcripts and testing helpers
- additional raw medical data archives not fully present in `services/engine`
- earlier versions of the triage and clinical support pipeline

Its code is no longer the canonical runtime, but it still contains assets we should not lose.

## Backend Feature Matrix

| Area | Feature to keep | Best current source | Canonical destination | Action |
| --- | --- | --- | --- | --- |
| Shared schema | Users, orgs, patients, consultations, chats, patient documents | `packages/database/prisma/schema.prisma` | `packages/database` | Keep as source of truth |
| Auth | Login, register, logout, password reset/update | `services/api/src/controllers/auth.controller.ts`, `services/api/src/service/user.service.ts` | `services/api` | Keep, finish Prisma migration |
| User/org admin | User and organization CRUD | `services/api/src/service/user.service.ts`, `services/api/src/service/organization.service.ts` | `services/api` | Keep |
| Patient records | Patient create, list, detail, consultation lookup | `services/api/src/service/patient.service.ts` | `services/api` | Keep |
| Consultation persistence | Consultations and chats in Postgres | `services/api/src/service/consultation.service.ts` | `services/api` | Keep |
| Realtime app workflow | WebSocket consultation orchestration | `services/api/src/service/chat.service.ts` | `services/api` | Keep, rewire to real engine routes |
| Live collaboration | Multi-party doctor/CHW live triage session | Partial in `services/api/src/service/chat.service.ts` | `services/api` | Build proper room-based collaboration; current socket flow is single-session, not shared live collaboration |
| Patient sync | Patient stub sync into engine-side SQLAlchemy mirror | `services/engine/main.py` `/patients/` | `services/engine` | Keep as compatibility bridge |
| Transcription | Audio-to-text via Whisper API | `services/engine/aidcare_pipeline/transcription.py` | `services/engine` | Keep |
| CHW triage | Text triage pipeline | `services/engine/main.py` `/triage/process_text/` | `services/engine` | Keep |
| CHW triage | Audio triage pipeline | `services/engine/main.py` `/triage/process_audio/` | `services/engine` | Keep |
| Conversation | Multi-turn triage follow-up flow | `services/engine/main.py` `/triage/continue_conversation/` | `services/engine` | Keep |
| Multilingual | Naija language conversation and triage | `services/engine/main.py` `/naija/*`, `services/engine/aidcare_pipeline/multilingual.py` | `services/engine` | Keep |
| TTS | Nigerian language audio playback | `services/engine/main.py` `/tts/generate/`, `services/engine/aidcare_pipeline/tts_service.py` | `services/engine` | Keep |
| Clinical support | Audio clinical support generation | `services/engine/main.py` `/clinical_support/process_consultation/` | `services/engine` | Keep, normalize route contract |
| Document processing | Patient document upload + OCR extraction | `services/engine/main.py` `/patients/{patient_uuid}/upload_document/`, `services/engine/aidcare_pipeline/document_processing.py` | `services/engine` | Keep, fix upload task wiring |
| Knowledge retrieval | FAISS retrieval for CHW and clinical modes | `services/engine/aidcare_pipeline/rag_retrieval.py` | `services/engine` | Keep |
| Hybrid retrieval hooks | Valyu enrichment hooks | `services/engine/aidcare_pipeline/rag_retrieval.py` | `services/engine` | Keep concept, restore missing source or remove dead path |
| Rate limiting and cache | Inference cache and provider protection | `services/engine/aidcare_pipeline/rate_limiter.py` | `services/engine` | Keep |
| Doctor copilot | Doctor list, shifts, scribe, consultations, handover, burnout | `services/engine/aidcare_pipeline/copilot_router.py` | `services/engine` | Keep |
| Admin copilot | Team dashboard, doctor detail, seed demo | `services/engine/aidcare_pipeline/admin_router.py` | `services/engine` | Keep |
| Copilot persistence | Doctor, shift, burnout, handover tables | `services/engine/aidcare_pipeline/copilot_models.py` | `services/engine` for now | Keep, decide longer-term ownership later |
| Legacy donor assets | KB prep scripts, test transcripts, extra medical archives | `aidcare-backend` | Move into `services/engine` as needed | Harvest then retire |

## Critical Integration Gaps

These are the backend blockers we need to treat as first-class migration issues.

### 1. `services/api` is not fully Prisma-based yet

The intended direction is obvious:

- Prisma is the shared database layer
- `packages/database/prisma/schema.prisma` is the shared schema
- several services already use `prisma`

But the API still has Mongoose-era remnants in:

- auth controller logic
- old model files
- ObjectId-based validation
- route assumptions built for Mongo IDs

That means the API is not yet operating on one clean data contract.

### 2. The app chat path points to engine routes that do not exist

`services/api/src/service/chat.service.ts` currently calls:

- `/triage/process_text/{patientId}`
- `/clinical_support/process_text/{patientId}`

But the Engine actually exposes:

- `/triage/process_text/`
- `/clinical_support/process_consultation/`
- `/clinical_support/process_consultation/{patient_uuid}/`

So the current realtime consultation path is miswired.

### 3. Shared data ownership is still split in confusing ways

Today:

- `services/api` persists consultations and chats
- `services/engine` also mirrors patient/consultation/document data in SQLAlchemy models
- `services/engine` additionally owns separate copilot tables

That creates three classes of persistence:

- shared app tables
- engine-side mirror tables for the same app concepts
- copilot-only tables

We need to make ownership explicit.

### 4. Document upload processing is wired incorrectly

The current Engine upload path creates a `PatientDocument` record and then schedules a background task, but the arguments passed into the task do not match the task signature.

That means the upload feature exists, but the async OCR processing path is not trustworthy until fixed.

### 5. Docs and env examples lag behind reality

The Engine now mixes:

- OpenAI Whisper
- OpenAI GPT-4o-mini
- OpenAI GPT-4o
- Gemini
- ElevenLabs
- OCR tooling

But some docs still present a mostly Gemini-only picture.

### 6. Legacy donor assets have not been rationalized

`aidcare-backend` still contains raw medical data and prep scripts that are not all present in `services/engine`.

If we delete it too early, we risk losing useful source material for future KB rebuilds.

## Canonical Backend Ownership

### `packages/database`

Owns:

- shared schema for app data
- migrations for shared app data

Should not own:

- provider-specific inference logic
- API orchestration code

### `services/api`

Owns:

- app auth
- org/user/patient/consultation/chat APIs
- authorization rules
- WebSocket orchestration for `apps/web`
- persistence of shared app records

Should not own:

- transcription
- triage reasoning
- multilingual inference
- TTS
- OCR
- doctor copilot reasoning

### `services/engine`

Owns:

- AI inference and retrieval
- transcription
- multilingual conversation
- triage and clinical support generation
- document OCR and extraction
- TTS
- doctor copilot domain for now

Should not be the long-term owner of:

- main app auth
- main app user/org CRUD
- main app consultation/chat source of truth

### `aidcare-backend`

Owns:

- nothing at runtime

Used for:

- harvesting scripts
- harvesting medical data assets
- historical reference

## Recommended Build Order

### Phase 1 - Freeze ownership and document the contracts

- Treat `packages/database`, `services/api`, and `services/engine` as the only active backend targets
- Stop adding runtime features to `aidcare-backend`
- Define the exact app-to-API and API-to-Engine contracts
- Decide which tables are canonical and which are temporary mirrors

### Phase 2 - Finish the API migration

- remove remaining Mongoose dependencies from `services/api`
- replace ObjectId assumptions with UUID-safe validation
- align auth, patient, org, and user paths with Prisma
- make the API the clear owner of shared app data

### Phase 3 - Normalize the Engine contracts

- standardize triage and clinical support request/response shapes
- add the missing text-based clinical support path or rename existing routes to a stable scheme
- fix document upload background processing
- clean up provider/env documentation

### Phase 4 - Reduce duplicate persistence

- keep SQLAlchemy patient/consultation mirroring only where the Engine truly needs it
- avoid dual writes when the API already owns the shared record
- decide whether copilot remains Engine-owned or moves into shared schema later

### Phase 5 - Retire legacy donor code safely

- move any needed `aidcare-backend` scripts or datasets into `services/engine`
- document how to rebuild FAISS indexes from source assets
- archive or remove `aidcare-backend` only after parity is confirmed

## Immediate Next Tasks

1. Create and adopt one shared backend contract doc for:
   - patient sync
   - triage text/audio
   - multilingual triage
   - clinical support
   - document upload + OCR
   - doctor copilot
2. Fix the route mismatch between `services/api` and `services/engine`
3. Fix the Engine document upload background task wiring
4. Finish the Prisma migration in `services/api`
5. Move any missing legacy engine assets from `aidcare-backend` into a deliberate home under `services/engine`

## Decision Summary

The right backend move is:

- `packages/database` stays the shared schema source of truth
- `services/api` becomes the stable app backend
- `services/engine` becomes the stable AI processing backend
- `aidcare-backend` becomes a donor to be harvested and retired

The main job now is not inventing new backend features.

It is bringing the existing features together behind one clean contract and one clear ownership model.
