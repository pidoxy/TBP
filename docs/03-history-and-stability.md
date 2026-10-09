# 03 — History, Versions and Stability

**Purpose:** show how AidCare evolved from inception to today, which version was stable when, what each version added or reversed, and why the **June 2025 platform** is the baseline for the rebuild.
**Evidence:** git history of 6 repos ([README evidence base](README.md#evidence-base)). No old version was run; stability is inferred from commit patterns and is rated by confidence.

---

## 1. Who built what

| Period | People (from commit authors) | Work |
|---|---|---|
| May 2025 | Emmanuel Idoko (`pidoxy`) | Engine: speech → symptoms → RAG → recommendation; clinical mode; Docker |
| May–Jun 2025 | Ridwan Adeyemo (`rhedwan`) | Backend: orgs, users, patients, consultations, socket chat |
| May–Jun 2025 | Sodiq Sanusi | Web app: signup/login/onboarding, sidebar, chat dashboard, recorder |
| Jun 2025 | Emmanuel | Offline PWA, admin/invite flows, patient flow, deployment |
| Aug–Oct 2025 | Emmanuel, Ridwan, Letam | Report generator, engine URL repoints, landing page, SEO/GA |
| Jan–Jun 2026 | Emmanuel (with AI pair-programming) | Triage PWA, Lang, Copilot, monorepo, consolidation, deploy fixes |
| Aug 2026 | Emmanuel | CodeSwitch (challenge) |

Activity per month (commits, all branches):

| Repo | 2025-05 | 06 | 08 | 09 | 10 | 2026-01 | 02 | 03 | 05 | 06 |
|---|---|---|---|---|---|---|---|---|---|---|
| frontend | 5 | 26 | 2 | 3 | 14 | 1 | | | | |
| Backend | 21 | 41 | 2 | | 2 | | | | | |
| Engine | 20 | 23 | | | | 15 | 22 | 4 | 4 | 23 |

The **gap from Jul to Dec 2025** in Engine and the near-silence in Backend are the "plateau": the system was in use without needing fixes.

---

## 2. Version ledger

| Ver | Dates | Name | What existed | Key evidence |
|---|---|---|---|---|
| **V0** | 2025-05-05 → 05-16 | Speech-to-text seed | Generic "speech to text" README; local Whisper; symptom extraction | `8c3e7a8`, `1c7a2a5` |
| **V1** | 2025-05-21 | **CHW Triage** (original product) | Audio → Whisper → symptoms (Gemini 1.5 Flash) → FAISS over digitised National Standing Orders (CHEW, CHO, JCHEW PDFs) → recommendation | `7e1053b` (message states entire scope) |
| **V1.1** | 2025-05-29 → 05-30 | Deployable + Clinical mode | Docker, `aidcare_pipeline/` refactor, clinical extraction/support, clinical KB (textbook + IDSR) | `00594fc`, `da8d462` |
| **V2** | 2025-05-25 → 06-17 | Platform skeleton | Backend (orgs/users/patients/consultations/socket chat/JWT); web (signup, login, sidebar, chat dashboard, recorder, uploader); Engine patient/document endpoints | Backend `673dc62`…`3771818`; FE `abd5b3d`…`ac3f122` |
| **V2.1** | 2025-06-10 → 06-18 | Offline PWA + admin | `aidcare-pwa` (IndexedDB, SW, doctor consult, invites, admin dashboard); UUID patient IDs; clinical data in chat; `create_with_documents` | Engine `18a378c`, `a4cbed0`, `3ac7ffb`; Backend `494ef0c`, `edf0a73` |
| **V2.2 — plateau** | 2025-06-24 → 2025-10-12 | Operated platform | Backend CORS/clinical tweaks (06-24), then only URL repoints (08-27, 08-28, 10-02); FE report generator (08-29); landing page, SEO, GA (09-28 → 10-24) | Backend `4bb401a`…`faf7308`; FE `9462687`…`13088c5` |
| **V3** | 2026-01-21 → 01-27 | Triage Public Release 1.0 | Public no-login triage PWA, disclaimer, traffic-light, history, offline records, rate-limit + cache, Gemini 3 Flash/Pro, dark UI, Next 16 | Engine `6f10886`, `869c676`, `c23b809`…`b6fefad`; `PRD_IMPLEMENTATION.md` |
| **V4** | 2026-02-17 → 02-19 | **Lang** | 5 languages, OpenAI Whisper API + GPT-4o(-mini), ElevenLabs TTS, `/naija/*`, `/tts/generate`; UNDP/Timbuktu branding | `04505cf`, `f9d32aa`, `867938f` |
| **V4.1** | 2026-02-21 | **Copilot** | Scribe → SOAP, shifts, handover, cognitive-load score, admin; `copilot_*` tables | `3ee4954` |
| **V5** | 2026-03-30 | Monorepo + Prisma | Turborepo; Mongoose → Prisma/Postgres; Engine ORM aligned; shared types; compose | `9eb3c7c`, `ca2a453`, `b4e9e97` |
| **V5.1** | 2026-05-14 | TTS vendor flip-flop | ElevenLabs ↔ OpenAI ×3 then Azure Neural with OpenAI fallback | `6fad986`…`3021567` |
| **V6** | 2026-06-08 → 06-10 | **Consolidation** | API boundary; `/triage` in web; public session persistence; real report docs; live collaboration rooms; donor apps retired; Vercel+Railway | `eca9fdf`…`673dc62`, `285ec3b`, `71cae3c`, `6c02009`, Jun 10 fixes |
| **V7** | 2026-08-04 → 08-06 | **CodeSwitch** | Mixed-language voice triage, ASR registry (Sahara/OpenAI/Gemini/MMS), benchmark + downstream eval, English care note | `aidcare-codeswitch` repo (pushed, private) + local branch `feat/codeswitch-challenge` (web/API/engine integration, **not on any remote**) |
| **V8** | (this work) | **Core 2.0** | Baseline rebuilt as one monorepo + Lang + mixed voice; Copilot as Tier 2 | docs 01–13 |

---

## 3. Stability assessment

Rules: **Stable** = coherent end-to-end, deployed, followed by a plateau or small fixes. **Churning** = last commits are repeated deploy/config fixes. **Demo-grade** = built for a date, fast, not hardened.

| Window | Verdict | Evidence | Confidence |
|---|---|---|---|
| 2025-05-21 (V1) | Works locally, not deployed | One big commit; deploy attempts follow on 05-29 | Medium |
| 2025-05-29 → 06-13 | **Churning** (deployment) | 12 "update/deployment update" commits in Engine | High |
| **2025-06-13 → 06-25** | **Stable: first end-to-end 3-repo system** | Engine deployment series ended 06-13; FE Netlify CD 06-17; Backend functional work ends 06-24; FE `development` ends 06-25 | **Medium-high** |
| **2025-07 → 2025-12** | **Stable plateau (operated)** | Backend: 2 commits (URL repoints only) in 4 months; Engine: 0 commits; FE: report generator + landing only | **Medium-high** |
| 2026-01-21 → 01-27 | Stable *for the triage PWA* | Own implementation doc; test script; security upgrade; only 2 fixes | Medium-high (triage only) |
| 2026-02-17 → 02-21 | Demo-grade | 12 fixes in Feb, 7 on 02-18 alone (TTS playback); two apps added in 4 days | Low-medium |
| 2026-03-30 | **Schema unification on paper only** | Migration created; a Jun 8 note says "not yet applied" and "no DB in dev env" | Low |
| 2026-06-08 → 06-10 | **Churning** | 10 fix commits on 06-10 (Vercel env names, install pin, Railway paths, health check) | High |
| 2026-08-04 → 08-06 | Demo-grade (competition) | Built to deadline; honest status notes in its README ("full benchmark pending") | Medium |

**Conclusion.** The best-supported *functioning* baselines are:
1. **June 25 – December 2025** platform (the chosen baseline) — it ran for months with almost no fixes.
2. **January 2026** triage PWA (source of the public-triage requirements).

Everything after is additive; the Jun 2026 consolidated repo has the most capability but was mid-fix at last push.

> **Recommended 1-hour spike (optional but valuable):** check out `frontend@staging`, `Backend@main`, and Engine `3ac7ffb`; stand up locally with a Mongo and run the baseline acceptance script in [02 §4](02-baseline-specification.md). This converts "inferred stable" to "observed stable" and may reveal runtime issues invisible in source.

---

## 4. What each version changed in the product

| Version | Added | Changed or reversed | Dropped / orphaned |
|---|---|---|---|
| V1.1 | Clinical mode | One pipeline became two modes | — |
| V2.1 | PWA, admin, invites | Doctor/admin UI exists in **two** frontends | — |
| V2.2 | Report, landing page | Product gained a public face | — |
| V3 | Public triage; traffic light; disclaimer; rate-limit + cache | Audience widened to the public; **chat-first instead of audio-first** | Voice-first emphasis |
| V4 | 5 languages, TTS, language-forced replies | Local Whisper → API; Gemini → GPT-4o(-mini) for multilingual | Valyu hybrid search removed |
| V4.1 | Copilot (new persona + tables) | New table family `copilot_*` | — |
| V5 | Postgres/Prisma; shared types | Mongo retired | Mongoose models → `redundant/` |
| V6 | One API boundary; `/triage` in web; rooms | Engine becomes internal; single domain | `apps/lang`, `aidcare-pwa`, `aidcare-backend` retired as apps (**offline capability lost**) |
| V7 | Code-switch, ASR registry, benchmark | **Reverses V4's "one language only" rule** | — |

### 4.1 Drift to be aware of
1. **Vendor churn:** LLM (Gemini 1.5 → 3 → GPT-4o/mini), TTS (ElevenLabs ↔ OpenAI ↔ Azure), ASR (Whisper local → API → Sahara). Requirements must stay vendor-neutral (ADR-08).
2. **Voice vs chat:** voice was the wedge (V1); V3 made chat primary; V7 returned to voice. Core treats both as first-class.
3. **Audience creep:** CHW → clinician → public → shift doctor → competition. Each became an app; Core makes each a route/mode.
4. **Safety posture arrived late** (V3). Core applies it everywhere from day one.
5. **Capability regressions** during consolidation: offline PWA, invite-token registration.
6. **Documentation sprawl:** 20+ root docs with overlapping/contradicting status. Superseded by `docs/`.

---

## 5. Repository facts that matter for the rebuild

**DigitalOcean evidence (viewed 2026-10-09, read-only):**
| App | Region | Created/activity | State |
|---|---|---|---|
| `aidcare-backend` (Node API; component `backend`, no app-level env vars) | FRA1 | deploys from `TheAidCare/Backend/main` (`6f4b2f1` 2025-08-27, `2b533d5` 2025-08-28); first deploy failed 2025-08-08; restarted/rebuilt 2025-10-12 by `rhedwan`; archived 2025-11-01, restored/archived again | **Archived** (live app deleted, config kept) |
| `aidcare-engine` (`…-sf4zw`) | FRA1 | created 2025-10-02 by the owner's account; deploys from `TheAidCare/Engine/main` (`0dacdcb`, `aabee2f` on 2025-10-12); archived/restored by `rhedwan` several times; last archived 2025-12-13 | **Archived** |
Consequences: **nothing from the 2025 platform is currently live**; the production Engine source is commit `aabee2f` (not on any branch); the repo `TheAidCare/Engine` has since been renamed/moved to `pidoxy/Engine`. The MongoDB location is **not** visible from these apps (no managed DB component, no app-level env vars) — likely an external cluster.


| Fact | Consequence |
|---|---|
| `pidoxy/Engine` `main` = `feat/unified-consolidation` = `e4e7e0f` (2026-06-10) | It is the product repo; start from it |
| Local branch `feat/codeswitch-challenge` is **9 commits ahead** and unpushed; plus uncommitted edits to `apps/triage/app/page.tsx`, `apps/web/lib/triage/languages.ts`, `apps/web/next.config.mjs`, `apps/web/pages/codeswitch.tsx`, `services/api/src/server.ts`, `services/engine/aidcare_pipeline/transcription.py`, `services/engine/env.example` | WP-01: push, then tag |
| `pidoxy/aidcare-codeswitch` (private) holds the *pushed* challenge package: `asr/`, `benchmark/`, ETHICS/SOLUTION/BENCHMARK docs (10 commits) | Source for the eval harness |
| CodeSwitch UI exists **twice** in the working tree: `apps/web/pages/codeswitch.tsx` (1,346 lines) and modifications in `apps/triage/app/page.tsx` (1,051 lines) | Collapse into one route (WP-39) |
| `services/engine/.env.bak` untracked; `aidcare-codeswitch` README mentions a "flagged Google key" needing rotation | Secret hygiene action (WP-03). A pattern scan of full git history of Engine, Backend and frontend found **no** API keys or cloud credentials; only localhost/dev DB URLs. Scan was regex-based, not exhaustive |
| Backend's Engine URL changed 3 times; Backend source calls `/clinical_support/process_text/{id}` since 2025-06-24 | Engine in production was ahead of git (BD-05) |
| `apps/web` still has a Jun 2025-style JS codebase (pages router) with TS added only for triage | Migrate progressively to TS (WP-09) |
| Prisma schema exists and migration `20260608000000_add_consultation_language` was never applied to a DB | Start migrations from a clean baseline (05 §6) |
| Engine owns SQLAlchemy models (`db_models.py`, `copilot_models.py`) with its own `Consultation` classes → the 2026-06-09 collision bug | ADR-04: remove table ownership from Engine |

### 5.1 Branch reconciliation (checked 2026-10-09: every branch vs `main`, plus all PRs)

| Repo | Branch / PR | Unique vs `main` | What it holds | Action |
|---|---|---|---|---|
| Engine | **`temp`** (tip `3ac7ffb`, 2025-06-18) | **+21 commits** not in `main` | The **June 2025 baseline**: PWA (offline, IndexedDB), signup, invite flow, admin dashboard, patient-UUID/doc-upload fixes, `manual_context` for triage, deployment/requirements fixes | Tag as `baseline/2025-06-platform`; **mine for BL-04/BL-27** (invites, offline) during WP-20/46 — `main` retired the PWA without carrying this over |
| Engine | commits `0dacdcb`, `aabee2f` (2025-10-12) | **on no branch** (GitHub serves by SHA) | The **engine actually deployed** on DigitalOcean (has `clinical_support/process_text`) | Preserve as branch/tag first (WP-01) |
| Engine | PR #2 head `461bb07` (closed, unmerged, `staging`) | not in clone | Unknown; fetch via API before it is collected | WP-01 |
| Engine | PR #5 `railway/fix-deploy-cfc93b` (open) | +1 (`f76bce1`, Railway bot: migrate in `preDeployCommand`) | Deploy fix **not in `main`** (the repo's `railway.json` for the API already has it locally) | Merge or cherry-pick (WP-06) |
| Engine | PR #4 `feat/unified-consolidation` (open) | 0 (identical to `main`) | consolidation | close after `core/2.0` |
| Engine | `cjid`, `staging`, `hackathon`, `triage`, `feature/lang-app` | 0 | fully contained in `main` | keep as history |
| Frontend | **`letam_fe`** (PR #10 open, tip `175d27f`) | **+5** (≈695 additions / 3,740 deletions vs main) | Diverged UI rework by Letam (Oct 2025) | Review before archiving the repo; harvest anything wanted (WP-32) |
| Frontend | **`landing_page`** (PR #9 open, tip `064e570`) | **+2** (≈973 additions, 22 files) | Landing page variant | same |
| Frontend | `development`, `staging` | 0 | contained in `main` | history |
| Backend | `main` only; 0 PRs | — | — | none |
| Local only | `claude/condescending-montalcini-576c39`, `claude/distracted-dijkstra` | 0 (fully contained in `core/2.0`) | worktree branches from earlier AI sessions | safe to delete with their worktrees |

Not yet inspected in depth: the *content* of `letam_fe`/`landing_page` diffs, PR #2's commit, and the private repos' branches (`aidcare-codeswitch`: `main` only; `Engine-Redacted`: `main`, `feature/lang-app`, a Vercel CVE branch).

---

## 6. Why the June 2025 platform is the baseline (rationale for ADR-01)

1. It is the **last version built around the core job** — a worker triaging a patient against national orders and a clinician taking over — before audience creep.
2. It contains the **multi-tenant, patient-linked, consultation-based** workflow that later versions (public triage, Lang, CodeSwitch, Copilot) all need underneath.
3. It was **stable in operation** for months.
4. Later features are **options on this workflow** (language, voice mode, public entry), not alternatives to it.
5. It exposes concrete, fixable defects (BD list) — a clear "better than before" agenda.

---

## 7. Original-intent evidence: the owner's ChatGPT "AidCare" project (read 2026-10-09)

Six project chats pre-date or run alongside the code. They are the clearest statement of the *original intent*, and several things in them are **not in the code or in earlier drafts of these docs**.

| Date | Chat | What it establishes |
|---|---|---|
| 2025-05-12 → 05-31 | *Digitising Medical Documents* | Original build plan, written one week after the first commit. **"Audio listens in on the conversation between the patient and the health worker → transcribed (Whisper) as part of the report → symptoms and details deduced from the audio."** Pipeline: transcribe → extract → RAG over CHO/CHEW → recommendation; "no formal diagnosis"; offline/semi-offline; report with full transcript + action log; offline sync (QR/USB); CHW feedback loop. Also 10 sample doctor–patient conversations for clinical-support testing |
| 2025-06-13 | *Architecture Diagram* | Target architecture: CHW/Doctor/Admin/Auth UIs · FastAPI · AI pipeline phases 2–5 · Postgres + file storage + KB files · Gemini · **future: Celery/Redis async, offline PWA with service worker, WASM models, IndexedDB, QR/USB sync** |
| 2025-08-01 | *Product vision* (UniPod challenge) | The owner's own vision document (below) |
| 2025-09-16 | *Medical documents and transcript* | (not read in detail) |
| 2025-11-20 | *Target customer problem summary* | Startup-application material (not product scope) |
| 2026-01-27 | *Live Triage Mode PRD* | Spec for the public triage release (V3), below |

### 7.1 The 2025-08 vision document, in the owner's words (summarised)
- **Two integrated modes.** *Triage (CHW):* walks health workers through **simple step-by-step checkups**, **works offline on basic Android phones**, **simple language with visual aids**, tells the worker whether the patient needs a **local clinic, district hospital, or specialised facility**, captures basic patient data for continuity. *Clinical Support (doctor):* **listens passively during consultations**, displays potential conditions, suggests lab tests, gives a **quick reference for medication dosing, contraindications and local alternatives**, highlights overlooked critical symptoms, and **operates via a visual interface (no audio) so it does not disrupt patient–provider rapport**.
- **Differentiators:** Nigeria-specific (disease patterns, **medication availability, local facilities to refer to**); works with intermittent connectivity via caching; dual-purpose; **privacy-conscious (local processing when possible)**; **learning system that improves from provider feedback**; integration-ready.
- **Knowledge sources:** National Standing Orders (CHO/CHEW), **Oxford Handbook of Clinical Medicine**, WHO guidelines, **National Essential Medicines List (NEML)** / local formularies, and provider feedback.
- **Stakeholders:** CHWs, doctors/nurses/clinical officers, **government parastatals and NGOs** (programme-level visibility), hospitals.
- **Barriers it names:** clinician trust (be transparent about sources), power/connectivity, digital literacy, set-up cost (tiered rollout), privacy, integration, regulation, sustainability.

### 7.2 The 2026-01 live-triage PRD (public release)
Golden path ≤ 60 s; **one decision per screen**; yes/no or visual choices; Grade-6 plain language; **three displayed levels (Emergency/Urgent/Monitor)**; result screen = badge + one-sentence instruction + ≤ 3 steps + emergency call button; no login; **disclaimer shown subtly at the bottom, "never mid-flow"**; offline fallback shows emergency instructions; **pre-approved response templates, deterministic outputs preferred, no hallucinated claims**; WCAG AA, ≥ 48 px targets. v1.1+: voice triage, body map, local emergency-number detection, offline PWA.

### 7.3 Gap analysis — original intent vs baseline vs Core PRD v2.0
| Original intent | Baseline (Jun 2025) | PRD v2.0 as first written | Resolution (PRD v2.1, 2026-10-09) |
|---|---|---|---|
| **Ambient listening** to the whole consultation (both speakers) | CHW records a voice note → transcript → text turn; no conversation capture | Not covered (only "record, confirm, edit") | **FR-VOI-07** (P1) ambient capture with consent; diarisation P2 |
| **Referral destination** (clinic / district hospital / specialised) and **where to send patients** | Free-text urgency only | Urgency level only; facility directory in backlog | **FR-TRI-10** (P1) referral level; **FR-TRI-12** (P2) facility directory |
| **Step-by-step guided checkup, visual aids**, low-literacy UX | Chat box | One question at a time (text) | **FR-TRI-11** (P1) guided mode with icons; public UX rules **FR-PUB-06** |
| **Medication dosing / contraindications / local alternatives** quick reference | Clinical mode listed "medication considerations" (info only) | **Forbids dosing language** (FR-CLN-04) — *conflicts with the vision* | **FR-CLN-08** (P1) formulary-sourced reference, clinician-only; FR-CLN-04 reworded. **Needs owner + clinical decision (OQ-13)** |
| **Learning from provider feedback** | None | Review/flag only | **FR-ADM-06** (P1): corrections become eval cases + KB backlog (no auto-retraining) |
| **Offline on basic Android**, caching, QR/USB sync | Separate PWA | P1 offline queue + static guidance | FR-OFF-01…03 kept; **FR-OFF-05** (P2) deterministic offline triage + sync options |
| **Government / NGO programme visibility** | None | Aggregate stats (P1) | FR-ADM-03 retained; **FR-ADM-07** (P2) programme dashboard |
| **Knowledge sources** incl. OHCM, WHO, NEML | CHEW/CHO, textbook JSON, IDSR | Same | **FR-KB-06**: source register; **textbook licensing risk HZ-23** |
| **Public disclaimer "never mid-flow"** | — | Mandatory acknowledgement gate (FR-PUB-01) | **Conflict → OQ-14**; recommendation: one-time first-use notice + persistent footer, never between questions |
| **Deterministic outputs / pre-approved templates** | LLM-generated | Safety layer + phrase bank | Consistent; extended by FR-PUB-06 (public results use approved templates for steps) |
