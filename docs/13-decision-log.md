# 13 — Decision Log (ADRs) and Open Decisions

Format: **Context → Decision → Consequences → Alternatives rejected**. Status: **Accepted** (owner confirmed in conversation on 2026-10-09 unless noted), **Proposed** (needs owner confirmation), **Open**.

---

## Accepted

### ADR-01 — The baseline is the June 2025 platform
- **Context:** Eight versions exist ([03](03-history-and-stability.md)). Only June 2025–Dec 2025 shows a coherent, deployed, low-churn three-repo system built around the core job.
- **Decision:** "The original" = frontend + Backend + Engine as of Jun 2025 (+ Aug–Oct 2025 additions). Core parity is measured against [02](02-baseline-specification.md).
- **Consequences:** Later work (public triage, Lang, CodeSwitch) is implemented as options inside this workflow. Parity matrix is a release gate.
- **Alternatives:** Jan 2026 triage PWA as baseline (too narrow); Jun 2026 consolidated repo (most capable but unstable at last push).
- **Status:** Accepted.

### ADR-02 — One monorepo; `pidoxy/Engine` is the product repo
- **Decision:** All code lives in one repository with a single CI and release tag. `TheAidCare/frontend` and `TheAidCare/Backend` are archived after M5. Repo rename is optional (OQ-11).
- **Consequences:** Single history for web+api+engine; easier atomic changes; contributors' history preserved in the monorepo since 2026-03-30 and in the archived repos.
- **Status:** Accepted.

### ADR-03 — One public boundary; Engine is private; two runtimes remain
- **Decision:** Browser → `services/api` only. `services/engine` (Python) is reachable only from the API using an internal key on a private network. No rewrite of the ML pipeline into TypeScript.
- **Consequences:** Removes BD-04/BD-18; adds an `EngineClient` and contract tests; hosting Option B (single container) remains possible.
- **Alternatives:** Rewrite Engine in TS (rejected: loses FAISS/OCR/ASR options); expose Engine publicly with its own auth (rejected: two auth systems).
- **Status:** Accepted.

### ADR-04 — Prisma is the only schema owner; Engine owns no tables
- **Decision:** All domain tables are defined and migrated by Prisma. Engine receives context in requests and is stateless.
- **Consequences:** Eliminates dual patient stores (BD-02) and ORM collisions (2026-06-09 bug). Copilot SQLAlchemy models are parked (ADR-07).
- **Status:** Accepted.

### ADR-05 — Surfaces are routes/modes, not apps
- **Decision:** Public triage, workspace, admin, site are routes in `apps/web` sharing components (`VoiceInput`, `useSpeech`, `TriageResult`, `ClinicalResult`). `apps/triage` and the stand-alone CodeSwitch page are merged and deleted.
- **Consequences:** Removes UI duplication (BD-22). A "frontline" or "codeswitch" variant is a flag/theme, not a deployable.
- **Status:** Accepted.

### ADR-06 — Lang and mixed voice are options inside baseline workflows
- **Decision:** Language setting (`EN|HA|YO|IG|PCM|MIXED`) is a property of every consultation and public session; voice input is a component inside the consultation chat and public triage.
- **Status:** Accepted.

### ADR-07 — Copilot is a separate tier
- **Decision:** Kept in repo, isolated, flagged off; excluded from Core scope; may depend on Core, never the reverse ([12](12-copilot-tier.md)).
- **Status:** Accepted.

---

### ADR-23 — Idempotency-Key on creating requests; offline replay through the same API
- **Context:** FR-OFF-02 queues writes on the phone and sends them when signal returns; replies get lost on bad networks, so the same request can arrive twice.
- **Decision:** Creating `POST`s accept `Idempotency-Key`; the API stores the first successful response for 24 h per user and replays it. The web offline queue (`apps/web/lib/offline/queue.ts`, IndexedDB) uses each queued item's id as its key, replays in order, fills ids of records created offline into later requests, stops on network/retryable/401 errors, and keeps rejected items (and their dependants) for the person to fix. The queue is cleared on sign-out because it holds patient details.
- **Alternatives:** Client-generated UUID primary keys (schema change on every model, and server-side duplicate detection still needed); a separate sync endpoint (a second write path to keep safe).

### ADR-24 — Metrics as a token-protected Prometheus endpoint
- **Decision:** The API exports Prometheus text at `GET /metrics` with no client library; labels are low-cardinality and never identify a person or record (route templates, not URLs). Off unless `METRICS_TOKEN` is set.
- **Alternatives:** OpenTelemetry SDK now (heavier; tracing stays the target in docs/11 §7.3); vendor agent (lock-in, cost).

### ADR-25 — Public bot protection: one Turnstile check, then a short-lived pass
- **Decision:** When `TURNSTILE_SECRET_KEY` is set, public triage and public voice input need a "human pass": the browser solves one Cloudflare Turnstile check, `POST /public/human` verifies it and returns an HMAC pass (default 30 min), sent as `x-human-pass`. No cookie and nothing stored. Without a pass a red flag is still answered by the deterministic safety check (no AI cost); only ordinary questions are refused.
- **Why:** per-IP limits and the daily cap stop volume, not scripted use from many addresses; a challenge on every turn would slow a frightened person down.
- **Alternatives:** hCaptcha/reCAPTCHA (heavier, more tracking); a challenge per turn (slow); a cookie session (public triage stores nothing by design).

### ADR-26 — Cost per triage is measured in the engine and stored per AI message
- **Decision:** The engine counts the tokens of every model call made during a turn (provider-reported for OpenAI and Gemini, billed even when the answer fails to parse) and prices them with `LLM_PRICES` (defaults from docs/17 §1). The turn response carries `usage {calls, inputTokens, outputTokens, costUsd, unpricedModels}` (optional in the contract, so an older engine still works). The API stores tokens and micro-dollars on the AI message, exports `aidcare_ai_cost_usd_total` / `aidcare_ai_tokens_total` / `aidcare_triage_completed_total`, and shows admins the 30-day cost per completed triage against `TRIAGE_COST_BUDGET_USD` (default $0.005). Public triage keeps a daily dollar counter for the optional `PUBLIC_DAILY_AI_USD` cap.
- **Why:** NFR-14 asks for a tracked per-triage budget; docs/17 was estimates only. The engine is the only place that knows which model answered (fallbacks included), and a stored figure per message lets cost be summed per consultation, organisation or period without provider consoles.
- **Alternatives:** read provider billing exports (daily, not per triage, needs console access); estimate from character counts in the API (wrong for reasoning tokens and fallbacks); a separate usage table (one more table; the message row already exists).
- **Not covered:** voice-in and read-aloud are still priced per minute from docs/17, not measured.

## Proposed (recommended; confirm)

### ADR-08 — Requirements name capabilities, not vendors
- **Context:** LLM, TTS and ASR vendors changed repeatedly (Gemini→GPT-4o; ElevenLabs↔OpenAI↔Azure; Whisper→Sahara).
- **Decision:** ASR/LLM/TTS/OCR/embeddings are provider interfaces with config-driven order, fallback, and an allow-list tied to the data-processing register.
- **Consequences:** Provider swaps need an eval run, not a code rewrite.

### ADR-09 — Deterministic safety layer with an urgency floor
- **Context:** The current multilingual urgent-keyword list only changes chat reply tone and never feeds triage urgency (verified in `multilingual.py`/`main.py`). The LLM alone decides urgency.
- **Decision:** Red-flag lexicon + static phrase bank run outside the LLM; `final = max(LLM, floor)`; API re-checks; LLM can raise but never lower.
- **Consequences:** Safety becomes testable (property tests, recall gates). Requires clinician-reviewed lexicon (OQ-03).

### ADR-10 — Cookie sessions with refresh rotation replace long-lived bearer JWTs
- **Context:** Baseline used a 90-day JWT in cookie/Bearer and in the socket URL query.
- **Decision:** Short-lived access + rotating refresh, `HttpOnly; Secure; SameSite`, CSRF token for unsafe methods, socket handshake by cookie.
- **Alternatives:** Keep JWT with shorter life (no revocation); third-party IdP (cost/complexity for pilot; revisit later).

### ADR-11 — Zod-first contracts generate TS and Python types
- **Decision:** `packages/contracts` is the single source; CI fails on drift; Engine payloads keep baseline snake_case names to stay compatible with stored messages.

### ADR-12 — Postgres-backed job queue for OCR and sweeps
- **Decision:** Use a Postgres queue (e.g., pg-boss) inside the API; no Redis in pilot. Socket.io Redis adapter is added only when scaling past one API instance.
- **Implemented 2026-11-26** as a small in-repo queue (`services/api/src/lib/jobs.ts`, table `jobs`) instead of pg-boss: claim with `FOR UPDATE SKIP LOCKED`, exponential backoff, stale-lock takeover, `dedupeKey` for one recurring job per time slot across instances. Payloads carry ids only. Chosen over pg-boss because it needs one table under Prisma migrations (A3, one schema owner) and about 150 lines we test directly.
- **Alternatives:** Redis/BullMQ (extra infra), Engine background tasks (state in a stateless service).

### ADR-13 — Care note is always English; transcript is verbatim
- **Context:** Receiving clinicians need English; patients speak mixed languages.
- **Decision:** Store verbatim transcript and generate `care_note_en`; conversational replies mirror the patient's language.

### ADR-14 — Public triage uses the same engine path and safety layer
- **Decision:** Public mode differs only in context (no patient), stricter limits and no medication advice; not a separate pipeline.

### ADR-15 — No user-facing ASR provider picker in care flows
- **Context:** The last CodeSwitch commit removed it from the care flow.
- **Decision:** Provider selection is operational configuration with a reviewer-only comparison view.

### ADR-16 — UUIDs for all primary keys
- **Decision:** Replace Mongo ObjectIds; keep patient UUIDs from the baseline.

### ADR-17 — Re-baseline Prisma migrations
- **Context:** Existing migrations were never applied to any DB (unless OQ-01 reveals otherwise).
- **Decision:** Single `0001_core_baseline`, forward-only after.

### ADR-18 — Documentation lives in `docs/`; root-level planning docs are archived
- **Decision:** This set replaces the scattered docs; ADR/PRD changes are made by PR.

### ADR-19 — Eval is part of the product
- **Decision:** The ASR/mixed-triage/red-flag/retrieval evaluation harness lives in `eval/`, shares the app's provider registry, and gates releases; results below minimum sample sizes are labelled "indicative".

### ADR-20 — Admins do not see clinical message bodies by default
- **Decision:** `ORG_ADMIN` sees metadata and aggregates; access to bodies requires an explicit org setting (P2). Minimises exposure and aligns with Copilot's workload-score policy.

### ADR-21 — Learning policy: grounding + feedback, no autonomous or patient-data training
- **Context:** The 2025 vision promises a "learning system" and named knowledge sources; regulation and trust require control over how behaviour changes.
- **Decision:** Core "learns" through (1) governed, versioned knowledge sources (RAG), (2) a human feedback loop that produces evaluation cases and KB backlog, (3) provider/prompt/lexicon changes under change control, and (4) *optionally* ASR adaptation on licensed or consented speech data. No LLM fine-tuning in Core 1.x; no online learning; no training on patient data without explicit consent, de-identification, DPIA and governor approval. Details in [14](14-knowledge-and-training-resources.md).
- **Status:** Proposed (consistent with the owner's instruction to follow the original intents and resources).

### ADR-22 — Source register is a release gate
- **Decision:** `data/knowledge/sources.json` lists every knowledge/training resource with licence status; `verify_sources.py --profile production` must pass for a release. Today it is intentionally blocked (OHCM extract; unverified NSO/IDSR permissions).
- **Status:** Accepted in practice (implemented 2026-10-09).

---

## Open decisions (owner input)

| ID | Question | Needed by | Default if unanswered |
|---|---|---|---|
| OQ-01 | **Decided 2026-10-09: proceed without migrating** (Mongo access unavailable; WP-30 deferred, revisit if real data surfaces). Production data in Mongo/Engine DB to migrate? (Evidence 2026-10-09: both DO apps are archived; the Mongo cluster and the Engine's SQL DB host are still unlocated) | WP-07 | assume **no** → skip WP-30 |
| OQ-02 | Lawful basis, provider set, residency for health text/audio | before pilot; informs WP-19 | only OpenAI + Azure enabled in staging with synthetic data |
| OQ-03 | Named clinical governor + sign-off process | before WP-26 content freeze | owner acts provisionally; no pilot |
| OQ-04 | Pilot site(s) and authoritative guideline editions | WP-29 | CHEW/CHO as in repo |
| OQ-05 | Sahara commercial terms/keys after the challenge | WP-40 | OpenAI default; Sahara optional |
| OQ-06 | Postgres + object storage host | WP-06/10 | Neon + S3-compatible |
| OQ-07 | **Decided 2026-10-09:** `aidcare.pidoxy.com` (web) and `api.aidcare.pidoxy.com` (API); host-only cookies, never `.pidoxy.com` | WP-06 | — |
| OQ-08 | **Decided 2026-12-18: include.** JCHEW 2024 NSO captured (`data/knowledge/raw/jchew.txt`) and ingested (866 chunks, family `jchew`); production trust still pending OCR-fidelity governor sign-off (OQ-03). | WP-29 | exclude until reviewed |
| OQ-09 | Native reviewers for ha/yo/ig/pcm | WP-38 | ship `en` first; others beta |
| OQ-10 | Retention periods | WP-52 | values in [05 §4](05-data-model-and-migration.md) |
| OQ-11 | Rename `pidoxy/Engine` → `aidcare` (and move under an org)? | WP-04 | keep name; add README pointer |
| OQ-12 | Do we keep Google Chirp as a benchmarked provider? | WP-44 | no |
| OQ-13 | Medication dosing reference (original intent): in Core 1.0? which formulary/edition, who signs off? | P2 backlog item | **not in 1.0** until formulary + sign-off exist |
| OQ-14 | Public disclaimer: first-use gate vs footer only (Jan 2026 PRD said "never mid-flow") | WP-39 | first-use notice + persistent footer |
| OQ-15 | Ambient consultation capture: Core 1.0 or later? | WP-41/42 | later (P1, after mixed voice) |
| OQ-16 | Facility-directory source | FR-TRI-12 | org-maintained |
| OQ-17 | Textbook (Oxford Handbook) licences | WP-29 | exclude unlicensed text from the production KB |

---

## Change history
| Date | Change |
|---|---|
| 2026-10-09 | Initial set: ADR-01…07 accepted in conversation; ADR-08…20 proposed |
| 2026-10-09 | PRD v2.1: original-intent requirements added from the owner's ChatGPT project (OQ-13…17) |
| 2026-10-09 | OQ-07 resolved: deploy as `aidcare.pidoxy.com` subdomain |
| 2026-10-09 | OQ-01 resolved by owner: continue without Mongo data; WP-30 deferred |
| 2026-10-09 | Phase 0 started locally: `.gitignore` hardened (WP-03), branch `core/2.0`, CI skeleton (WP-04) |
| 2026-10-11 | Engine LLM switched to gpt-5.6-luna (local-language benchmark, eval/language); gpt-4o-mini kept as fallback |
| 2026-10-11 | Owner: leave out the "Mixed (auto)" language setting for now. Switched off by default (API `ENABLE_MIXED_LANGUAGE`, web `NEXT_PUBLIC_ENABLE_MIXED_LANGUAGE`); existing MIXED consultations keep working; red-flag detection still reads every language in any message |
| 2026-10-12 | Owner: build the AidCare Community Health Centre for Lagos Life (Vatar Games SDK). Stage 1 is fictional NSO cases, shifts and a ₦200 course; real-life checks in the game wait for Vatar's agreement (docs/18) |
| 2026-11-26 | Architecture gap pass against PRD §9: ADR-12 implemented (durable jobs + retention sweep), ADR-23 (idempotency + offline replay), ADR-24 (metrics); review-queue API and public voice input built |
| 2026-11-26 | Owner: tidy the legacy folders. `apps/triage` deleted (public triage lives at `apps/web` `/triage`); `aidcare-copilot/` moved to `apps/copilot` (WP-T2-01) and kept out of the npm workspace (`workspaces` lists `apps/web` only), with a non-blocking CI build |
| 2026-11-27 | Rest of hardening: ADR-26 cost per triage (engine usage → stored per message → metrics and admin stats), Grafana dashboard, cost alerts, Grade-6 wording check for the public text (QUESTION_OTHER reworded to "trouble breathing"), Docker compose run |
| 2026-11-27 | Pilot hardening: automated accessibility checks (axe, WCAG 2.1 AA) on every main screen, page-weight budget in CI, ADR-25 public bot protection, timed public golden path, load test at pilot size, Prometheus alert rules |
| 2026-12-16 | Owner: `apps/web` follows one design only, the AidCare Figma file `vICXi8CiQtZF78ytHlLkoh`. Replaces the teal Paper style. Tokens in `styles/globals.css`, exported icons in `components/core/icons.tsx`, sidebar shell in `components/core/Sidebar.tsx`. Kept on top: urgency icon + word + colour, AI-draft labels, official-guidance box, allergy warnings. Departures from the file: phone layout (it is desktop only), slightly darker reds/oranges and darker indigo on tinted areas for WCAG AA, Inter for Hausa/Yorùbá/Igbo (Poppins lacks their letters), no 4-digit code screen (email links are used), no "Clear consultations" (records cannot be cleared). Fonts are self-hosted and cached for offline use. `/design/paper` stays only as a record |
| 2026-12-18 | Cadre-aware scope of practice: deterministic scope-of-practice gate in the engine (`safety/scope.py`), sibling to the urgency floor — a worker acts only within their cadre's National Standing Order (JCHEW<CHEW<CHO) and escalates when the matched guidance is at a higher cadre; the model can never authorise out-of-scope treatment. `Cadre` enum + `cadre` on the turn request + `within_scope`/`escalate_to_cadre`/`scope_basis` on the response (contracts); `User.cadre` + `chprbnRegNo` (Prisma); the API passes the worker's cadre and re-enforces the gate server-side (defence in depth) with audit. KB confirmed 3-cadre (chew 1106 / cho 1097 / jchew 866); end-to-end vignette verified (a JCHEW escalates severe chest pain to CHEW; CHEW/CHO stay in scope). Remaining gates: OCR-fidelity governor sign-off (OQ-03), source permission VERIFIED, provider DPAs + residency (OQ-02) |
| 2026-12-18 | Data-protection governance drafted for the pilot: DPIA ([19](19-dpia.md)), processor/DPA register ([20](20-processor-register.md), release gate), 72 h NDPC breach runbook ([runbooks/breach-response](runbooks/breach-response.md)) and the all-true pilot-readiness checklist ([21](21-pilot-readiness-checklist.md)). Engineering controls (tenant guard, consent + versioning, DSR export/erasure tested, retention sweep, payload minimisation, log redaction) are ✅; the pilot remains blocked on human/legal sign-offs — clinical governor and DPO (OQ-03), provider DPAs + residency (OQ-02/OQ-06, [counsel]), consent wording, NDPC registration, breach drill, external pen test, and deployment |
| 2026-12-18 | NDPA data-subject rights operationalised: `GET /patients/:id/export` (access + portability, JSON bundle), `DELETE /patients/:id` (erasure — document blobs then DB rows in one transaction, cascades clear chats/flags/documents, audit keeps ids only), consent capture stamps `consentVersion`; new RBAC permissions `patients.export` (ORG_ADMIN + CLINICIAN) and `patients.erase` (ORG_ADMIN) |
| 2026-12-16 | Owner, after seeing the first version: follow the file strictly, colours and tone included. Removed the red and orange status colours, the solid urgency banner, the black guidance box, tinted alert boxes and darkened contrast variants. Supersedes the 'kept on top' colour rule above and docs/15 §urgency palette. Urgency is now icon + word, first and largest in the answer; official guidance, alerts, allergy and the AI-draft note are plain headings and text. Known cost: urgency levels are no longer separable by colour at a glance, and two file colours are below WCAG AA (indigo `#5865F2` headings on `#E0F7FA`, hint text `#6B7280` at 50%), plus the error orange `#F2451C` on white (3.7:1) |
| 2026-12-18 | Owner: **patients should be able to speak to the app, in their own language.** (A) In a CHW consultation the language can be Hausa, Yorùbá, Igbo or Pidgin while the UI stays English-only — `languageOptions()` now keys off its own flag `NEXT_PUBLIC_CONSULT_LANGUAGES` (`ALL_LANGUAGES` implies it), reversible; the start dialog tells the CHW the patient can speak. A **Listen** control (engine `spoken_text` via TTS) sits in the triage result card. (B) The public `/triage` page gets a **Speak** button over the existing `POST /public/asr` (FR-PUB-03): language passed to the engine, editable transcript, nothing stored; the recorder is shared (`useAudioRecorder`). Raw caller IPs are no longer stored in `rate_counters` (keyed hash). Reopens the English-only / CHW-only pilot scope: assessed in [19 §8](19-dpia.md) (**not accepted** — P-11…P-18), register rows 3–5 and 13 ([20](20-processor-register.md)), gate [21 §F](21-pilot-readiness-checklist.md). Finding: `PUBLIC_TRIAGE_ENABLED` defaults **on**, so the CHW-only pilot environment must switch the public page off unless the controller accepts §8 |
| 2026-12-18 | Owner: `apps/web` is being rebuilt from the **editorial** Figma file `fuHCkY7t08meZ6wW1NjPmf` (paper canvas, ink, periwinkle accent, Schibsted Grotesk + Space Mono), **supersedes** the 2026-12-16 `vICXi8…` decision above. Scope for now: the CHW triage flow only (patients list, patient record, consultation + triage result) — no clinician screens. Public/auth/marketing pages are not yet migrated |
