# 10 — Delivery Plan and Backlog

**Goal:** rebuild the June 2025 baseline as one monorepo, better, with Lang and mixed-language voice triage, ready for a controlled pilot. Copilot (Tier 2) is planned separately ([12](12-copilot-tier.md)).
**Sizing:** S = 0.5–1 person-day, M = 2–3, L = 4–7, XL = 8–15. Estimates are planning guesses (±40 %) for one experienced developer working with AI assistance; they assume no unknown production-data migration (OQ-01) and no more than one external dependency slip.

---


## 0. Progress log

| Date | WP | Status |
|---|---|---|
| 2026-10-09 | WP-01 | **Done:** `aabee2f` preserved (branch `archive/engine-deployed-2025-10-12`, tag `baseline/2025-10-engine-deployed`); `feat/codeswitch-challenge` + 4 baseline tags pushed. Open: PR #2 head `461bb07` |
| 2026-10-09 | WP-03 | **Mostly done:** `.gitignore` hardened; working-tree scan clean. Owner to rotate the flagged Google key and delete `services/engine/.env.bak` |
| 2026-10-09 | WP-04 | **Done (skeleton):** branch `core/2.0`, `.github/workflows/ci.yml` |
| 2026-10-09 | WP-10 | **Done:** Core Prisma schema + `0001_core_baseline` migration (+ DB-level append-only guard on `audit_logs`); old migrations archived; applied to scratch DBs |
| 2026-10-09 | WP-11 | **Done (TS side):** `packages/contracts` — Zod schemas, 5 generated JSON Schemas with drift check, golden baseline fixtures, 10 tests. Python models are validated against the JSON Schemas in engine tests (pydantic code-gen deferred) |
| 2026-10-09 | WP-12 | **Done:** engine is stateless — legacy `main.py` and every DB-owning module removed; Copilot parked under `aidcare_pipeline/tier2/copilot/` (WP-T2-02) |
| 2026-10-09 | WP-13 | **Done:** Engine v1 (`aidcare_pipeline/v1`): HMAC-authenticated `/v1/{safety/check,triage/turn,clinical/turn,asr,docs/ocr,providers}`, `/health`, `/ready`; 24 tests incl. JSON-Schema conformance |
| 2026-10-09 | WP-14 | **Done:** `EngineClient` (HMAC, timeouts, retry, circuit breaker, strict response validation) + idempotent turn orchestrator with second safety check, rule-only fallback |
| 2026-10-09 | WP-15 | **Done:** auth rebuild — scrypt, cookie sessions, refresh rotation + reuse detection, CSRF, lockout, email verification, invites, reset/change password |
| 2026-10-09 | WP-16 | **Done:** RBAC matrix, tenant-guarded Prisma client, 31-case cross-tenant matrix, unscoped-client allow-list test |
| 2026-10-09 | WP-17 | **Done:** audit service (field names only), pino redaction (tested), request ids |
| 2026-10-09 | WP-18 | **Done:** socket.io `/ws` v2 — cookie/Bearer auth (no token in URL), origin allow-list, rooms, presence, escalate, typed `errorMessage`, session sweep |
| 2026-10-09 | WP-19 | **Partly done:** LLM/ASR provider interfaces with fakes and fallback (TTS provider interface lands with WP-37) |
| 2026-10-09 | WP-26 | **Core done + wired:** engine safety layer and API second check; urgency floor proven by property tests, API integration tests and the cross-runtime e2e. Pending: clinician-approved lexicon/phrase bank, native review |
| 2026-10-09 | WP-08 | **Partly done:** `scripts/dev-stack.sh` (`npm run dev:stack`) runs Postgres + engine (fake providers) + API natively; compose + Dockerfiles written but **not yet built** (Docker Desktop could not reach its registry on this machine) |
| 2026-10-09 | — | **Phase 1 test totals:** contracts 10 · engine safety 15 (stdlib) + v1 24 (pytest) · API 113 (Postgres, incl. real-engine e2e) |
| 2026-10-09 | WP-29 (part) | **Register done:** `data/knowledge/sources.json` + `scripts/knowledge/verify_sources.py` (+10 tests, CI); production gate blocked by design pending licences (A1–A5). Index build/manifests still to do |
| 2026-10-09 | WP-20/21/23 (web, first pass) | **Built and driven in a real browser against the live API+engine:** typed API client (CSRF, one-shot refresh, error envelope; 8 tests) · auth context · i18n-ready strings · responsive app shell (role-based nav) · signup/verify/login/forgot/reset/accept-invite · patients (list, search, create/edit with consent, documents upload+status) · consultation chat (REST turns + live socket room, triage/clinical result cards with emergency text, citations, review/flag, language switch, escalate/complete) · consultation queue · team admin (invite/role/deactivate) · audit viewer. Verified by hand: signup→verify→invite→accept→create patient→mixed-language red-flag triage (desktop + 375 px). **Not yet clicked through:** audit page, queue, document upload, clinical result, escalate; no browser-automation tests yet (Playwright = WP-31) |
| 2026-10-09 | WP-29 (KB pipeline) | **Done (lexical):** deterministic `aidcare_pipeline/kb` build (summary JSON + full-text NSO extracts for CHEW/CHO/**JCHEW** + IDSR → `kb_chunks.jsonl`, `kbVersion=nso-2024-<hash>`); pure-Python BM25 with heading boost, lay-term synonyms, age/sex section scheme, family weights, calibrated relevance threshold (0.6). Measured on `eval/retrieval/gold.jsonl` (63 on-topic + 14 off-topic): full text hit@1 0.83 · hit@3 0.95 · hit@5 0.98 · MRR 0.89, all off-topic rejected (with WHO IMCI + NCDC IDSR 3rd ed. added: hit@3 0.97, gate 0.65); summary-only (CI) hit@3 0.68. Engine now passes age/sex, filters on relevance, and applies a **dose guard** (HZ-24: unverified doses replaced by a pointer to the standing order). 52 engine tests (+28). Raw extracts stay git-ignored until permission A1 is recorded. Next: further sources (WHO IMCI, NEML, fuller IDSR) — each needs owner approval + a register entry |
| 2026-10-09 | Baseline completion (part) | **Referral destination (FR-TRI-10)** deterministic in the engine (default by urgency, raised only by cited standing order) · **PDF report + referral note (FR-RPT-01/02)** with audited, tenant-scoped endpoints and web actions (PDF / copy / WhatsApp) · **English voice (FR-VOI-01/03/04)** recorder with editable transcript · dev seed (`npm run dev:seed -w services/api`) · Playwright baseline spec `e2e/baseline.spec.ts` (`npm run e2e`; needs `@playwright/test` browsers installed). Verified by hand in the browser against the live stack. Tests: API 119 · engine 57 · web 12. Child respiratory danger signs (chest indrawing, fast breathing, blue lips) added to the DRAFT red-flag lexicon (clinician review still required). **Guided checkup (FR-TRI-11):** follow-up questions render as one big-tap step (yes/no/not sure, duration, severity; free text otherwise), verified in the browser. Open: Playwright browser install and first run; translate the guided answers with the Lang catalogue (WP-35) |
| 2026-10-09 | WP-35 (web, first pass) | **UI language layer:** reactive `useT` + `LangProvider`, language switcher (per device, localStorage), DRAFT catalogues for ha/yo/ig/pcm covering the consultation, result, guided, voice and report screens (falls back to English per key; visible "draft" labels), catalogue tests (keys ⊆ English, same placeholders, urgency labels distinct). Verified in the browser. **Needs native-speaker review (WP-38) before any pilot use.** Not yet: auth/admin screens translated, per-user stored preference, engine declared-mode output (WP-36), TTS (WP-37) |
| 2026-10-09 | WP-36 / WP-37 (first pass) | **Declared-language replies:** prompt tests per language; `spoken_text` built deterministically from static phrase-bank sentences (urgency, destination — 8 new draft entries × 5 languages) + the localised actions, so what is read aloud is never softer than the safety floor. **Speech:** engine `/v1/tts` (fake WAV in dev; OpenAI TTS when keyed; in-memory cache keyed by language+text; HMAC-protected), API `POST /messages/:id/speech` (speaks only stored engine text, same access rule as reading the message, audited), web `SpeechController` + Listen/Stop button (single instance, never autoplays/loops, stale loads discarded, URLs revoked) with tests. Verified in the browser (Hausa consultation). Tests: engine 73 · API 123 · web 37. **Open:** real TTS quality for ha/yo/ig/pcm is unverified (needs keys + native listeners; consider Azure/Google voices — ADR needed); phrase-bank entries need native review (WP-38); engine output-language fidelity check not built |
| 2026-10-09 | WP-41/42/43 (part) | **Mixed voice:** voice messages show ASR provider/latency/fallback (FR-MIX-05); API test proves ASR failure stores nothing and a typed emergency is still floored (FR-MIX-07). **Red-flag recall on code-switched text measured honestly** (`eval/mixed`): first pass 0.88 on the authoring set; on two *unseen* sets before tuning **0.58 and 0.56** — a phrase lexicon does not generalise. Added ~190 draft variants across all 9 flags (all 5 languages); all three sets now ≥ 0.95 with 0 false alarms, but those sets are now tuning data. Regression floors in `tests/safety/test_mixed_recall.py`. **Release gate still open:** clinician/native-speaker-authored unseen set (≥ 30 per language) and lexicon review (WP-38/43); LLM-assisted red-flag detection to complement the lexicon is worth an ADR |
| 2026-10-09 | WP-38 (prep) + design | **Review packs** `review-packs/{ha,yo,ig,pcm}.csv` (≈470 draft rows: UI, static safety phrases, red-flag phrases) with reviewer instructions, CI freshness check · **Design brief** `docs/15-design-brief.md` (personas, principles, tokens, component and screen inventory incl. screens still to design, accessibility, deliverables, AI-design-tool prompt). Awaiting: recruit native reviewers + a clinician (owner) |
| 2026-10-10 | **UI v2 implemented** (from the owner's Claude Design boards, kept in `docs/design/v2/`) | Tokens (Be Vietnam Pro/Noto Sans, brand green + indigo accent, urgency system with octagon/triangle/circle), Lucide icons, primitives, one-row shell with avatar menu + mobile bottom nav + violet draft-translation row, **new consultation screen** (result card with official-guidance block, destination line, folded details, Listen in the band; guided radiogroup; one-row Speak/Type composer with editable transcript; thinking/slow/failed states; result scrolls under the header, never under the composer), patients list (unfinished pin, urgency badges), queue (urgency edge, preview, awaiting), patient record (allergy band, consent line, contact on demand, camera upload), team (role help), audit (sentences + raw record), landing page (honest copy), 404/500, **WhatsApp-style referral note** (<900 chars), **A4 report** with embedded Noto Sans, HTML+text emails. API: queue hints (message readers only), audit actor names. **Not built (needs features that do not exist):** public triage, offline/PWA + sync, reviewer queue, programme dashboard, consent recording flow. Visual check in the browser pending (pane was hidden) |
| 2026-10-10 | WP-31 browser tests | **Playwright suite: 11 flows × phone (Pixel 7) + desktop = 22 tests, ~40 s, all green** against the real stack (engine fake providers + API + Next). One sign-in per role (`global-setup`, saved sessions). Covers guided English triage → labelled result → Listen → PDF + referral note; mixed-language emergency → Act now + official guidance + destination + safety-rules flag; result never under the composer; mic blocked fallback; editable voice transcript + ASR caption; queue urgency/preview; draft-translation banner + Show English; admin role help + audit sentences + raw record; permission redirect; landing honesty; 404. Runs on the installed Chrome (`E2E_CHANNEL=chromium` for Playwright's own). New CI job `e2e` starts the stack with `scripts/dev-stack.sh`, builds + starts the web app and uploads diagnostics on failure. Local: `RATE_LIMIT_ENABLED=false npm run dev:stack`, `npm run dev:seed -w services/api`, web on :3000, then `npm run e2e`. First CI run still to be observed |
| 2026-10-10 | Completion pass | **Done:** engine rules layer (age/context floors, age in months), LLM output repair + retry, injection defanging, language-mismatch flag, deterministic allergy warning, triage vignette gold set (zero under-triage; found and fixed snake-bite and acute-abdomen gaps); consent recording with who/when; public triage (API + `/triage`, 3 levels from static phrases, per-IP + daily caps); offline emergency guidance + service worker; item-level clinician annotation; optional play-once read-aloud; documents-used line. Traceability matrix: [16](16-traceability.md). Open: bot protection on public triage, API/engine hosting accounts, native/clinical review |
| 2026-11-26 | Architecture gap pass (PRD §9) | **ADR-12 done:** durable Postgres job queue (`jobs` table, SKIP LOCKED, backoff, stale-lock takeover, per-slot dedupe); OCR moved onto it; hourly `retention.sweep` (docs/11 §8); `/ready` reports job backlog. **Idempotency-Key** on creating POSTs (ADR-23). **Review-queue API** (FR-ADM-04, clinicians only). **`POST /public/asr`**. **`GET /metrics`** (ADR-24) + engine-call instrumentation. **Web offline queue** (FR-OFF-02 library: IndexedDB, ordered replay, offline-created ids, cleared on sign-out). `FEATURE_COPILOT` flag. Conformance table: [04 §13](04-architecture.md). Tests: API 177 (+27) · web 69 (+8). Not done: screens for the review queue and sync status (Figma UI pass), cross-language (WP-49), public TTS/sessions, pydantic generation, legacy `apps/triage` / `aidcare-copilot/` (owner) |
| 2026-11-27 | Screens for the gap pass | **Review queue** `/app/review` (clinicians: filter, decide, note; Figma 07). **Sync** `/app/sync` + header status (Figma 09); **patients can be registered offline** and send on reconnect; workspace opens offline (cached profile + service-worker shells for `/app`, `/app/sync`). Readable flag reasons. Browser tests `e2e/review-sync.spec.ts` (3 flows × 2 devices). Full browser suite **48/48**: urgency badge back to the three words of docs/15 (URGENT/EMERGENCY = "Act now", as on the result), landing test runs signed out |
| 2026-11-27 | Pilot hardening | **Accessibility:** axe WCAG 2.1 AA on 13 screens × phone/desktop (`e2e/a11y.spec.ts`); fixed the avatar button name and the live-status dot. **Page weight** checked in CI (all pages ≤ 176 KB gz of 300). **Bot protection** (ADR-25, Turnstile → pass; red flags never blocked), verified in a browser with Cloudflare test keys. **Golden path** 25 s on a throttled phone (limit 60). **Load test** 50 users, turn p95 2.5 s, 0 errors. **Alert rules** `deploy/monitoring/alerts.yml`. Manual screen-reader pass still to do |
| 2026-11-27 | Rest of hardening | **Cost per triage** (ADR-26): engine prices every model call, API stores cost per AI message, admin stats `aiCost` (30-day cost per triage vs $0.005 budget), metrics, optional public dollar cap. **Dashboard** `deploy/monitoring/grafana` (20 panels) and cost alerts, run locally with Prometheus + Grafana: every panel query returns data. **Wording** check: English public text Flesch–Kincaid grade 2.8; one question reworded. **Docker compose** run end to end (fixed the missing `DIRECT_URL`): migrate, engine, API healthy, 1,625 turns in 20 s with 0 errors. Not done: screen-reader pass, real-provider latency (needs keys), voice cost measured (still estimated) |
| — | WP-09 | Not started (web TS migration; Phase 2 UI work) |

## 1. Milestones

| ID | Milestone | Exit evidence | Phases |
|---|---|---|---|
| **M0** | **Secured & decided** | All work pushed and tagged; secrets clean; open questions that block design answered | P0 |
| **M1** | **Walking skeleton** (unified stack, thin slice) | Clean checkout → `docker compose up` → signup → invite → patient → TRIAGE text turn with safety floor → result; CI green | P1 + slices of P2 |
| **M2** | **Baseline parity+** | Baseline acceptance script passes; parity matrix 100 %; BD fixes verified; deploy to staging | P2 |
| **M3** | **Lang** | 5 languages in workspace + public triage; TTS once-only; phrase bank | P3 |
| **M4** | **Mixed voice** | Mixed (auto) end-to-end with fallback and fail-safe; eval gates pass | P4 |
| **M5** | **Pilot-ready** | Offline basics; governance, privacy, security, UAT done | P5–P6 |

Indicative duration: ~175 person-days ⇒ roughly 8–9 months solo, 4–5 months with two developers, if work packages parallelise as shown. A **cut-line plan** is in §6.

---

## 2. Phases and work packages

### Phase 0 — Secure and prepare (≈ 11 days)
| WP | Work | Size | Depends | Output |
|---|---|---|---|---|
| WP-01 | **Push and tag.** Push `feat/codeswitch-challenge`; tag `baseline/2025-10-engine-deployed` (= deployed Engine `aabee2f`, currently on no branch — preserve first), `baseline/2025-06-platform` (frontend `development`/`staging`, Backend `main`, Engine `3ac7ffb`), `baseline/2026-01-triage-pwa`, `baseline/2026-06-consolidated` (`e4e7e0f`), `codeswitch/2026-08-06`. Commit or stash the uncommitted edits first (review diff) | S | — | Everything recoverable |
| WP-02 | **Branch reconciliation + repo hygiene plan** (see [03 §5.1](03-history-and-stability.md): Engine `temp`, PR #2 commit `461bb07`, PR #5, frontend `letam_fe`/`landing_page`).  List stray root dirs (`assets/ styles/ public/ scripts/ output/ tmp*/ data/`, `redundant/`, `.cursor/`), old docs, `.DS_Store`; decide keep/move/delete with owner | S | WP-01 | Cleanup PR list |
| WP-03 | **Secrets hygiene.** Rotate the flagged Google key and any key ever pasted into docs; remove `services/engine/.env.bak`; add gitleaks; confirm `.env*` ignored | S | — | Clean scan |
| WP-04 | **Branch + CI skeleton.** Branch `core/2.0` from `feat/unified-consolidation`; GitHub Actions: install, lint, typecheck, unit; protected main | M | WP-01 | CI on PRs |
| WP-05 | **Baseline spike (optional).** Run June 2025 versions; confirm acceptance script; confirm BD-01, BD-11, BD-20 | S | WP-01 | Evidence appended to 02 |
| WP-06 | **Stabilise current deployment.** Resolve remaining Jun 10 issues: Railway health/migrations, Vercel env names; write the env matrix; smoke test | M | WP-04 | Reproducible deploy |
| WP-07 | **Resolve decisions** OQ-01 (prod data), OQ-02 (provider basis), OQ-03 (clinical governor), OQ-06 (hosting), OQ-11 (repo name) | S | — | ADR updates |
| WP-08 | **Dev environment.** `docker compose` (pg, api, engine, web), seed, `PROVIDER_MODE=fake`, README quick-start | M | WP-04 | One-command local stack |

### Phase 1 — Foundations: one schema, one contract, one boundary (≈ 40 days)
| WP | Work | Size | Depends |
|---|---|---|---|
| WP-09 | **TypeScript strict migration plan + tooling** for `apps/web` (allowJs, strict on new files, convert shared libs first) | L | WP-04 |
| WP-10 | **Prisma re-baseline** (`0001_core_baseline`), seed, archive old migrations ([05](05-data-model-and-migration.md)) | M | WP-07 |
| WP-11 | **`packages/contracts`**: Zod schemas for all payloads in [06](06-api-and-realtime-contract.md); generate JSON Schema, TS types, pydantic; CI drift check; golden baseline fixtures | M | WP-04 |
| WP-12 | **Engine stateless**: delete SQLAlchemy domain models/CRUD from Engine; patient context & doc snippets come in the request; keep Copilot code parked | L | WP-11 |
| WP-13 | **Engine API v1**: routers per [06 §5](06-api-and-realtime-contract.md), internal key + timestamp, OpenAPI export, `/ready` with KB integrity | M | WP-11, WP-12 |
| WP-14 | **API `EngineClient` + turn orchestrator**: timeouts, retries (idempotent), circuit breaker, idempotency by `clientMsgId`, persistence of meta | L | WP-10, WP-13 |
| WP-15 | **Auth rebuild**: sessions + refresh rotation, email verification, invites, lockout, CSRF, password flows (replaces Mongo-era code paths) | L | WP-10 |
| WP-16 | **RBAC matrix + tenant helper + cross-tenant generated test suite** | M | WP-15 |
| WP-17 | **Audit log + structured logging with redaction + request ids** | M | WP-10 |
| WP-18 | **Realtime v2**: `/ws` namespace, cookie auth, events (EV-*), error semantics, rooms/presence/escalate | M | WP-14, WP-15 |
| WP-19 | **Provider interfaces** (LLM, TTS, ASR) + fakes + config validation; pin model ids | M | WP-13 |

**M1 slice (parallel):** WP-21 (minimal patient create), WP-23 (chat shell), WP-24 (text triage v0) are pulled forward to exercise the stack by week ~6–8.

### Phase 2 — Baseline parity and improvements (≈ 54 days)
| WP | Work | Size | Depends | Closes |
|---|---|---|---|---|
| WP-20 | Org/user admin UI: invite, accept-invite, roles, deactivate | M | WP-15, WP-16 | BL-04/05, BD-20 |
| WP-21 | Patients UI+API: create/edit/search, background fields, consent flags, duplicate warning | M | WP-10, WP-16 | BL-07/09, BD-02 |
| WP-22 | Documents: object storage, signed URLs, Postgres job queue, async OCR (Engine `/v1/docs/ocr`), status events, UI | L | WP-13, WP-14 | BL-10/11, BD-13 |
| WP-23 | Consultation workspace UI: chat, inference panels (`<TriageResult>`, `<ClinicalResult>`), history, error/retry, manual context | L | WP-18 | BL-12…20, BD-01/07 |
| WP-24 | **Triage pipeline v1**: extraction (English-normalised), retrieval (top-k), recommendation JSON v1, citation filter, KB version, multi-turn sufficiency, localisation hooks | L | WP-13, WP-29 | BL-16/21/22/24 |
| WP-25 | **Clinical pipeline v1**: text+audio, schema v1, source refs, alerts-first, review actions; allergy cross-check (P1) | M | WP-13 | BL-17/23 |
| WP-26 | **Safety layer**: lexicon loader + matcher, urgency floor, API second check, EN phrase bank, property tests ([07 §7](07-language-and-voice-spec.md)) | L | WP-13 | HZ-01, FR-TRI-03 |
| WP-27 | Review states, flag button, review queue API | M | WP-23 | FR-CON-06, FR-ADM-04 |
| WP-28 | Reports: PDF consultation report, referral note (text+PDF) | M | WP-23 | BL-18 |
| WP-29 | **KB pipeline** (register + verifier done 2026-10-09; see [14](14-knowledge-and-training-resources.md)): move sources to `data/knowledge`, deterministic build, manifest/`kbVersion`, integrity, retrieval eval set seed | L | WP-04 | BL-22, BD-15 (start) |
| WP-30 | **Legacy data migration** — **deferred** (OQ-01 decided: proceed without migrating; revisit only if real data is found) | L | WP-10 | TC-DATA-01 |
| WP-31 | **Parity E2E**: baseline script + parity matrix tests; golden messages | M | WP-23…28 | Parity |
| WP-32 | Marketing site merge (landing, SEO, consent-gated analytics) | S | WP-09 | BL-28 |
| WP-33 | Observability: metrics, dashboards, alerts on provider/health | M | WP-17 | NFR-09 |
| WP-34 | Performance pass: bundle size, indexes, k6 baseline | M | WP-31 | NFR-01/05 |

### Phase 3 — Lang (≈ 19 days)
| WP | Work | Size | Depends |
|---|---|---|---|
| WP-35 | `packages/i18n`: catalogue structure, `useT`, language selector, `languageSetting` on consultations & public sessions, per-message language | M | WP-23 |
| WP-36 | Declared-mode prompts + localised structured output + `care_note_en` + English phrase bank → 5 languages draft | L | WP-24, WP-26 |
| WP-37 | TTS: Engine `/v1/tts` (Azure→OpenAI), cache, `useSpeech()` play-once, stop controls, tests for the Feb 2026 bug class | M | WP-19 |
| WP-38 | Native-speaker review of UI, phrase bank, red-flag patterns (external) | M | WP-35, WP-36 |
| WP-39 | **Unify public triage**: merge `apps/triage`, `apps/web/pages/codeswitch.tsx`, `/triage` into one route using shared components; delete `apps/triage` (**folder deleted 2026-11-26**; CodeSwitch page merge still open) | L | WP-35…37 |

### Phase 4 — Mixed-language voice (≈ 21 days)
| WP | Work | Size | Depends |
|---|---|---|---|
| WP-40 | ASR in Engine API: registry, ordered fallback, circuit breaker, metrics; Sahara/OpenAI/Gemini/MMS providers cleaned up | M | WP-19 |
| WP-41 | `<VoiceInput>`: record/confirm/upload/progress/editable transcript; audio retention rules; Safari support | M | WP-23, WP-40 |
| WP-42 | Mixed mode: prompts, dominant-language detection, mirror replies, fail-safe rules, English care note, ASR meta in UI | L | WP-36, WP-40 |
| WP-43 | Mixed lexicon + red-flag sets + `mixed-triage` set (clinician-authored) + gates | L | WP-26 |
| WP-44 | Move benchmark to `eval/`; nightly smoke; reports; import `aidcare-codeswitch` harness | M | WP-40 |
| WP-45 | Consent-based evaluation-audio collection flow | M | WP-41 |

### Phase 5 — Offline basics (≈ 9 days)
| WP | Work | Size | Depends |
|---|---|---|---|
| WP-46 | PWA shell: manifest, service worker, install prompt | M | WP-39 |
| WP-47 | IndexedDB queue + replay with idempotency + conflict policy + sync UI | L | WP-14, WP-46 |
| WP-48 | Static emergency guidance bundle (5 languages) from phrase bank | S | WP-36 |

### Phase 6 — Pilot readiness (≈ 24 days)
| WP | Work | Size | Depends |
|---|---|---|---|
| WP-49 | Cross-language consultation (`/v1/translate`, `Chat.translations`, per-viewer language) | L | WP-18, WP-36 |
| WP-50 | Admin: audit viewer, stats, review-queue UI | M | WP-17, WP-27 |
| WP-51 | Runbooks (`docs/runbooks/`): deploy, rollback, provider outage, incident S1/S2, restore | M | WP-33 |
| WP-52 | Privacy: consent texts, retention jobs, export/delete workflow, DPIA draft, processor register | M | WP-21 |
| WP-53 | External security test + fixes | M | WP-31 |
| WP-54 | Clinician review + UAT + device matrix + field rehearsal | L | WP-42 |
| WP-55 | Pilot launch checklist ([08 §10](08-safety-privacy-governance.md)) and go/no-go | M | all |
| WP-56 | Archive `TheAidCare/frontend` & `TheAidCare/Backend` with pointers; archive superseded root docs | S | WP-55 |

---

## 3. Dependency picture (critical path)

```
WP-04 ─▶ WP-11 ─▶ WP-12 ─▶ WP-13 ─▶ WP-14 ─▶ WP-18 ─▶ WP-23 ─▶ WP-31 ─▶ M2
   │         │                 ▲                          ▲
   │         └─▶ WP-26 safety ─┘            WP-24 ◀─ WP-29 KB
   ├─▶ WP-10 ─▶ WP-15 ─▶ WP-16 ─▶ WP-20/21
M2 ─▶ P3 (WP-35→36→39) ─▶ P4 (WP-40→42→43) ─▶ M4 ─▶ P5/P6 ─▶ M5
```
Critical path ≈ WP-04 → 11 → 12 → 13 → 14 → 18 → 23 → 24 → 31 → 36 → 42 → 43 → 54 → 55.
Parallelisable with a second developer: WP-15/16/17 (identity) alongside WP-12/13 (engine); WP-29 (KB) alongside WP-24; WP-22 alongside WP-23; P3/P4 UI vs. engine halves; WP-32.

---

## 4. First two weeks (concrete)

| Day | Actions |
|---|---|
| 1 | WP-01 push/tag; WP-03 rotate key + scan; WP-07 answer OQ-01/02/03/06 |
| 2 | WP-04 branch `core/2.0`, CI skeleton |
| 3–4 | WP-08 compose + seed + fake providers; WP-06 start (deploy checklist) |
| 5 | WP-05 spike: run baseline acceptance script, record defects confirmed |
| 6–8 | WP-10 Prisma baseline; WP-11 contracts package with TriageV1/ClinicalV1/Chat; golden fixtures |
| 9–10 | WP-12 begin: remove Engine DB ownership; first `/v1/triage/turn` returning fake data |
| 11–14 | WP-14 orchestrator skeleton + WP-26 safety floor unit/property tests (can ship before the rest) |

By day 14: the safety floor and contracts exist with tests, and the stack boots from one command — the highest-leverage early wins.

---

## 5. Definition of Done (per work package)

1. Requirement IDs listed in the PR; acceptance tests from [09](09-test-and-acceptance-plan.md) added and green.
2. Types: no `any` in new TS; contracts regenerated and committed.
3. Security: authz tests for new endpoints; no PHI in logs; secrets not committed.
4. i18n: no hard-coded user strings; `en` present; other languages added or flagged.
5. Docs: relevant section in `docs/` updated; ADR added if a decision changed.
6. Observability: logs/metrics for new failure paths.
7. Accessibility: axe clean for new UI.
8. Reviewed (self-review checklist if solo) and merged via PR with CI green.

### Branching and releases
Trunk-based: short-lived branches → PR → main; `core/2.0` is the long-lived integration branch until M2, then merged to `main`. Tags `core-v2.0.0-rc.N`. Deploy previews per PR; staging from main; production from tags.

---

## 6. Cut lines if time is short

| Cut | Keep | Defer |
|---|---|---|
| Level 1 (minimum credible pilot) | P0, P1, P2, Lang declared mode, mixed voice with fallback + fail-safe, safety layer, privacy/governance | Offline (P5), cross-language (WP-49), admin stats UI, TS migration beyond new files |
| Level 2 | + Offline static guidance only (WP-48) | queue/replay (WP-47) |
| Never cut | Safety floor (WP-26), tenancy tests (WP-16), contracts (WP-11), consent/retention (WP-52), phrase bank review (WP-38), eval gates (WP-43) | — |

---

## 7. Risks to the plan

| Risk | Effect | Mitigation |
|---|---|---|
| Unknown production data (OQ-01) | +10–15 days (WP-30) | Decide at WP-07 |
| Provider terms/keys (Sahara) | ASR default unavailable | Fallback chain; OpenAI/Gemini as default until resolved |
| Native reviewers unavailable | Languages stay "beta" | Start sourcing in week 1; ship `en` + 1–2 languages first |
| Clinical governor not named | Safety sign-off blocked | WP-07; no pilot without |
| Scope creep from Tier 2 | Delays | ADR-07 enforced; Tier 2 parked |
| Deploy/hosting churn | Time lost on ops | WP-06 early; keep stack minimal |
| Solo dependency | Schedule risk | Docs, CI, runbooks; consider a second developer from P2 |
| AI-assisted code drift (inconsistent patterns) | Quality | Contracts, lint rules, tests, small PRs |

---

## 8. Backlog beyond Core 1.0
Multilingual embeddings (FR-KB-05) · streaming ASR · on-device ASR · more languages · patient merge · custom roles · MFA · field encryption · SBOM · SMS/WhatsApp delivery of referral notes · facility directory · analytics for ministries (aggregate) · Tier 2 Copilot ([12](12-copilot-tier.md)).
