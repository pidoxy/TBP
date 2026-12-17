# Frontend Consolidation Plan

This document is the feature-preservation checklist for the AidCare frontend cleanup.

The goal is simple: consolidate the frontend without losing any real user-facing capability from `apps/lang`, `aidcare-pwa`, `apps/web`, `apps/triage`, or `aidcare-copilot`.

## Recommended Canonical Setup

Use three canonical frontend surfaces for now:

1. `apps/web`
   - Main public website
   - Authentication and organization onboarding
   - Authenticated care-team workspace
   - Patient records, consultations, uploads, reports

2. `apps/triage`
   - Public and CHW-facing triage experience
   - Voice-first and text-first symptom intake
   - Multilingual flow
   - Triage result screens and action prompts

3. `aidcare-copilot`
   - Doctor shift workflow
   - Live scribe
   - Handover
   - Cognitive load / burnout dashboards
   - Admin monitoring

Short-term rule:

- `apps/lang` is a feature donor to `apps/triage`
- `aidcare-pwa` is a UX donor to `apps/triage`
- old duplicate root frontend folders (`pages`, `components`, `public`, `styles`) should not receive new work

This is the lowest-risk way to move forward without forcing all products into one app too early.

## Feature Matrix

| Area | Feature to keep | Best current source | Canonical destination | Action |
| --- | --- | --- | --- | --- |
| Public site | Marketing landing page, product story, CTA flow | `apps/web/pages/index.js` | `apps/web` | Keep and modernize |
| Auth | Login, signup, success, saved-session redirect | `apps/web/pages/login.js`, `apps/web/pages/signup/index.js`, `apps/web/pages/signup/success.js` | `apps/web` | Keep, rewire to Prisma contract |
| Org admin | Invite team members / onboarding flow | `apps/web/pages/onboard.js`, `apps/web/components/Sidebar/index.js` | `apps/web` | Keep |
| Patients | Patient list, patient search shell, new patient modal | `apps/web/components/Sidebar/index.js`, `apps/web/components/patients/NewPatientModal.js` | `apps/web` | Keep, finish search |
| Consultations | Patient detail page and consultation routes | `apps/web/pages/app/patient/[patientId].js`, `apps/web/pages/app/patient/[patientId]/consultation/[consultationId].js` | `apps/web` | Keep |
| Clinician chat | Realtime consultation flow with role-aware response handling | `apps/web/components/ChatDashboard/index.js` | `apps/web` | Keep, rewire backend contract |
| Live collaboration | Shared live triage room for CHW and doctor on one case | Partial in `apps/web/components/ChatDashboard/index.js` | `apps/web` | Build properly; current realtime flow is single-user, not shared collaboration |
| Clinician input | Manual notes entry plus audio transcription | `apps/web/components/ChatDashboard/index.js`, `apps/web/components/AudioRecorder/index.js` | `apps/web` | Keep |
| Documents | Upload patient files during consultation | `apps/web/components/DocumentUploader/index.js` | `apps/web` | Keep |
| Reports | Export consultation summary / AI report | `apps/web/components/ReportGenerator/index.js` | `apps/web` | Keep, replace mock data |
| Workspace UX | Loading toast, confirmation modal, and feedback states | `apps/web/components/LoadingToast/index.js`, `apps/web/components/ConfirmationModal/index.js` | `apps/web` | Keep |
| Branding | Shared logo and branded headers / footers | `apps/web/components/Logo/index.js`, `apps/lang/components/BrandingHeader.tsx`, `apps/lang/components/BrandingFooter.tsx` | All canonical apps | Keep brand consistency |
| Analytics | Landing-page and conversion tracking | `apps/web/pages/index.js`, `apps/web/components/Analytics/*` | `apps/web` | Keep |
| Public triage | Disclaimer gate before assessment | `apps/triage/app/page.tsx` | `apps/triage` | Keep |
| Public triage | Voice and text conversational assessment | `apps/triage/app/page.tsx`, `apps/lang/components/NaijaConversation.tsx` | `apps/triage` | Merge both strengths |
| Multilingual | English, Hausa, Yoruba, Igbo, Pidgin language selection | `apps/lang/components/LanguageSelector.tsx`, `apps/lang/lib/languages.ts` | `apps/triage` | Port fully |
| Multilingual UX | Localized greetings, labels, placeholders, accent styling | `apps/lang/lib/languages.ts` | `apps/triage` | Port fully |
| TTS | Spoken playback of assistant replies | `apps/lang/lib/tts.ts`, `apps/lang/components/NaijaConversation.tsx` | `apps/triage` | Port fully |
| Triage results | Urgency / risk card, symptom summary, recommended actions | `apps/lang/components/NaijaResults.tsx`, `apps/triage/app/page.tsx` | `apps/triage` | Merge |
| Triage actions | Emergency, clinic, and help CTAs from result screen | `apps/triage/app/page.tsx`, `apps/lang/components/NaijaResults.tsx` | `apps/triage` | Keep |
| Evidence display | Evidence note / reference-friendly output | `apps/lang/components/NaijaResults.tsx`, `aidcare-pwa/src/app/components/RecommendationDisplay.jsx` | `apps/triage` | Keep |
| Audio UX | Microphone permission handling and unsupported-browser fallback | `aidcare-pwa/src/app/components/AudioRecorder.jsx` | `apps/triage` | Port |
| Error UX | Friendly loading and error states for triage | `aidcare-pwa/src/app/components/ErrorMessage.jsx`, `apps/triage/app/page.tsx` | `apps/triage` | Keep |
| Doctor entry | Doctor selection and start-shift flow | `aidcare-copilot/app/doctor/page.tsx` | `aidcare-copilot` | Keep |
| Doctor recording | Live audio capture for consultation scribing | `aidcare-copilot/app/doctor/scribe/page.tsx` | `aidcare-copilot` | Keep |
| Scribe output | Transcript, SOAP note, summary, flags, complexity | `aidcare-copilot/app/doctor/scribe/page.tsx` | `aidcare-copilot` | Keep |
| Scribe review | Editable SOAP note before save | `aidcare-copilot/app/doctor/scribe/page.tsx` | `aidcare-copilot` | Keep |
| Shift ops | Current shift summary and consultation list | `aidcare-copilot/app/doctor/shift/page.tsx` | `aidcare-copilot` | Keep |
| Handover | Generated handover report with copy-ready text | `aidcare-copilot/app/doctor/handover/page.tsx` | `aidcare-copilot` | Keep |
| Wellbeing | Cognitive Load Score dashboard and history | `aidcare-copilot/app/doctor/stats/page.tsx` | `aidcare-copilot` | Keep |
| Admin ops | Team dashboard, red-zone alerts, doctor filtering | `aidcare-copilot/app/admin/page.tsx` | `aidcare-copilot` | Keep |
| Session continuity | Browser session persistence for doctor and app flows | `aidcare-copilot/lib/session.ts`, `apps/web/context/AppContext.js` | `apps/web`, `aidcare-copilot` | Keep |

## What Each Existing Frontend Contributes

### `apps/web`

This is the strongest source for the authenticated product.

It already contains:

- the public website and acquisition flow
- user login and signup
- organization onboarding
- patient navigation and patient creation
- consultation history
- audio-assisted consultation workflow
- document upload
- report generation

What it does not have yet:

- the new Prisma-aligned contract
- clean role and ID handling
- a working chat path to the current Engine endpoints
- multilingual public triage
- doctor shift / handover / CLS features

### `apps/lang`

This is the best source for the multilingual public experience.

It contributes:

- language selection
- localized copy and UI tone per language
- conversation flow tuned for Hausa, Yoruba, Igbo, Pidgin, and English
- text-to-speech playback
- polished triage result cards

This should not stay as a separate long-term app if `apps/triage` becomes the canonical triage surface.

### `apps/triage`

This is the best starting point for the final triage product name and route surface.

It contributes:

- disclaimer gate
- simple triage-first assessment flow
- result screen with action buttons
- app-router-based structure

It should absorb the stronger multilingual and TTS features from `apps/lang`.

### `aidcare-pwa`

This is mostly an older prototype, but it still contributes a few useful UX details:

- microphone permission messaging
- unsupported-browser fallback
- explicit transcript display
- visible guideline/reference presentation

We should port the useful pieces and then retire this app.

### `aidcare-copilot`

This is a distinct and valuable doctor product, not just a demo.

It contributes:

- doctor login / start shift
- consultation scribe
- SOAP note editing
- shift-level consultation history
- handover generation
- doctor cognitive-load tracking
- admin monitoring

It is already coherent enough to keep as its own app during the main consolidation.

## Non-Negotiable Parity Checklist

Before we retire any old frontend, the new setup must include all of the following:

- multilingual triage with English, Hausa, Yoruba, Igbo, and Pidgin
- both text input and voice input for triage
- TTS playback for assistant responses
- disclaimer / consent gate for public triage
- triage result cards with urgency, symptoms, actions, and evidence note
- microphone permission fallback and unsupported-browser messaging
- public marketing pages and auth flow
- organization onboarding / team invitation
- patient list and new patient creation
- patient consultation history
- live doctor/CHW shared case view with realtime updates
- clinician consultation workflow with audio + manual context
- document upload
- report export
- clear loading, confirmation, and error states
- brand-consistent headers, logo, and footer treatment
- session continuity for signed-in users and active shifts
- marketing analytics / conversion tracking
- doctor shift start flow
- live scribe with editable SOAP output
- shift summary
- handover report
- CLS / burnout dashboard
- admin monitoring dashboard

If any of these are absent, the migration is not done.

## Recommended Build Order

### Phase 1 - Freeze contracts and ownership

- Treat `apps/web`, `apps/triage`, and `aidcare-copilot` as the only frontend targets
- Stop adding features to `apps/lang`, `aidcare-pwa`, and duplicate root folders
- Define the API contracts that each frontend depends on:
  - auth and user session
  - patient and consultation records
  - triage conversation and triage result payload
  - document upload
  - doctor shift, scribe, handover, burnout, and admin data

### Phase 2 - Make `apps/triage` the canonical triage product

Build `apps/triage` by merging:

- the disclaimer and action flow from `apps/triage`
- the multilingual experience and TTS from `apps/lang`
- the permission/fallback UX from `aidcare-pwa`

End state for this phase:

- `apps/triage` fully replaces `apps/lang`
- `aidcare-pwa` has no remaining unique frontend value

### Phase 3 - Rebuild `apps/web` on the new data contract

Carry forward:

- marketing
- auth
- onboarding
- patient workspace
- consultation history
- document upload
- report export

Fix the contract issues while doing it:

- remove old `_id` / lowercase role assumptions
- align with Prisma IDs and enums
- reconnect chat and consultation flows to the real Engine/API paths

### Phase 4 - Keep `aidcare-copilot` live and clean it up separately

For now:

- keep it as a standalone doctor product
- clean up env docs and API assumptions
- do not force-merge it into `apps/web` until the main product contract is stable

This reduces risk and keeps the most complete doctor workflow usable.

### Phase 5 - Retire donors and duplicates

Only after parity is confirmed:

- retire `apps/lang`
- retire `aidcare-pwa`
- remove duplicate root frontend folders if they are still exact copies
- archive or delete untracked legacy folders outside the canonical app set

## Immediate Next Tasks

1. Build a shared frontend contract document for:
   - user
   - patient
   - consultation
   - triage result
   - doctor shift / scribe / handover / burnout
2. Turn this feature matrix into implementation tickets, grouped by:
   - `apps/triage`
   - `apps/web`
   - `aidcare-copilot`
3. Start with `apps/triage` parity work, because that is the easiest clean consolidation:
   - port `apps/lang` language system
   - port `apps/lang` TTS flow
   - port `aidcare-pwa` microphone fallback states
4. Then repair `apps/web` against the Prisma/API contract.

## Decision Summary

The right move is not to squeeze everything into one app immediately.

The right move is:

- one canonical web workspace: `apps/web`
- one canonical public triage app: `apps/triage`
- one canonical doctor copilot app: `aidcare-copilot`

Then mine `apps/lang` and `aidcare-pwa` for the features they do best, and retire them only after parity is complete.
