# Consolidation Backlog

This is the working backlog for bringing AidCare into one coherent product setup.

It combines:

- frontend consolidation
- backend consolidation
- engine integration fixes
- deferred realtime collaboration work
- legacy cleanup

Related source-of-truth docs:

- `FRONTEND_CONSOLIDATION_PLAN.md`
- `BACKEND_CONSOLIDATION_PLAN.md`
- `BACKEND_CONTRACTS.md`

## Priority Legend

- `P0` = do first, blocks other work
- `P1` = important next, but can wait until `P0` is stable
- `P2` = valuable, but safe to defer

## Ordered Backlog

## Current Progress

- Done: `services/api` is now Prisma-first on the active auth and validation paths
- Done: `apps/web` now normalizes user, patient, consultation, and message shapes around the current API contract
- Done: the current socket payload mismatch in `apps/web` has been fixed to send `manual_context`
- In progress: `apps/triage` is absorbing multilingual routing plus microphone support guidance from `apps/lang` and `aidcare-pwa`
- Still pending: full TTS parity, donor-app retirement, and true doctor/CHW shared live collaboration

### P0 - Stabilize the shared app contract

1. Finish `services/api` Prisma migration
   - remove remaining Mongoose usage
   - remove ObjectId validation assumptions
   - align auth, patient, user, and organization flows to UUID + Prisma enums
   - make `req.user` and API responses use the same contract everywhere

2. Make `apps/web` match the real API contract
   - replace `_id` assumptions with `id`
   - replace `organization` assumptions with `organizationId`
   - normalize role handling to the Prisma enum direction
   - fix consultation/message mapping against the current API payloads

3. Normalize the main consultation flow end to end
   - keep `services/api` as the app-facing owner
   - keep `services/engine` as inference owner
   - make chat, triage, clinical support, and document upload use one stable request/response contract
   - fix the current live-mode payload mismatch (`consultant_note` vs `manual_context`)

### P1 - Consolidate the triage products

4. Make `apps/triage` the canonical triage app
   - merge in multilingual flow from `apps/lang`
   - merge in TTS support from `apps/lang`
   - merge in microphone permission / unsupported-browser UX from `aidcare-pwa`
   - keep disclaimer gate and result flow from current `apps/triage`

5. Confirm feature parity for triage before retiring donor apps
   - text + voice intake
   - multilingual UX
   - TTS playback
   - evidence notes
   - emergency / clinic action prompts

### P1 - Clean the Engine into a stable service

6. Finish normalizing Engine routes and docs
   - keep text and audio routes aligned
   - keep patient-scoped and non-patient-scoped clinical support aligned
   - update env/docs to match actual providers and runtime behavior

7. Harvest anything still missing from `aidcare-backend`
   - useful scripts
   - raw medical data assets
   - KB preparation helpers
   - test fixtures / transcripts

### P1 - Keep doctor workflows intact

8. Preserve and verify `aidcare-copilot`
   - keep doctor scribe
   - keep shift and handover
   - keep CLS / burnout
   - keep admin dashboards
   - clean docs and API assumptions only after the main app contract is stable

### P2 - Realtime live collaboration

9. Build true doctor + CHW shared live triage
   - consultation rooms
   - shared participation model
   - room-wide broadcasts
   - presence / typing / escalation events
   - doctor joins live case started by CHW

Important:

- this is necessary
- but it should come after the shared app contract is stable
- otherwise we will build collaboration on top of moving IDs, roles, and consultation shapes

### P2 - Legacy retirement and repo cleanup

10. Retire duplicate and donor folders only after parity is confirmed
   - `apps/lang`
   - `aidcare-pwa`
   - duplicate root frontend folders
   - `aidcare-backend`

## Recommended Start

Start with:

### `services/api` Prisma migration cleanup

Why this should be first:

- it is the biggest blocker for the authenticated app
- it affects auth, users, organizations, patients, consultations, and sockets
- `apps/web` cannot be cleaned properly until the API contract is stable
- realtime collaboration will also depend on the same consultation and participant model

In short:

- if we do this first, the rest of the app has something stable to build on
- if we skip it, every frontend fix will be half-temporary

## Immediate Next Slice

The next implementation slice should be:

1. remove remaining Mongoose/ObjectId assumptions in `services/api`
2. normalize auth/user/org/patient contracts to Prisma
3. then rewire `apps/web` to those stable shapes

Only after that should we move into:

- full `apps/triage` feature merge
- live doctor/CHW collaboration
- legacy folder retirement
