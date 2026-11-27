# 04 — Architecture

**Goal:** frontend, backend and ML built, versioned, tested and deployed **together** as one product, with the safety and language capabilities as shared platform layers rather than separate apps.
**Related:** requirements in [01](01-PRD.md) · contracts in [06](06-api-and-realtime-contract.md) · ops in [11](11-deployment-and-operations.md) · decisions in [13](13-decision-log.md).

---

## 1. Principles

| # | Principle | Consequence |
|---|---|---|
| A1 | **One repo, one release.** | A single commit describes web + api + engine + schema + knowledge base |
| A2 | **One public boundary.** Browser → `services/api` only. | Engine is private; no AI keys or engine URLs in the browser |
| A3 | **One schema owner.** Prisma. | Engine has no tables; no ORM models for domain data |
| A4 | **One source for contracts.** Zod → JSON Schema → generated TS types and Python models. | Contract drift fails CI |
| A5 | **Surfaces are routes.** | Public triage, workspace, admin = routes in `apps/web`; Copilot is the only separate app, and only because it is a separate tier |
| A6 | **Providers are interfaces.** ASR, LLM, TTS, embeddings. | Swap/fallback without changing flows (ADR-08) |
| A7 | **Safety is a layer, not a prompt.** | Deterministic red-flag and static emergency content sit outside the LLM |
| A8 | **Fail toward caution.** | Every timeout/error path produces equal-or-higher urgency guidance |
| A9 | **Reproducible knowledge.** | KB indexes are built from versioned sources in CI, not copied by hand |
| A10 | **Observable by default.** | Request ids, provider metrics, no raw PHI in logs |

---

## 2. Why two runtimes remain (and what "together" means)

The ML pipeline needs Python (FAISS, sentence-transformers, OCR, Whisper/MMS options, evaluation). The product API needs TypeScript (shared types with web, socket.io, Prisma). Rewriting the pipeline in TypeScript would lose capabilities with no user benefit (**Option C rejected**, ADR-03).

"Together" is therefore defined as:
1. same repo and CI, same release tag;
2. engine **not publicly exposed** and **not a data owner**;
3. one `docker compose up` for the full stack;
4. generated, shared contracts;
5. one deploy pipeline that ships web + api + engine from the same commit.

**Hosting option B** (single container running api+engine under a supervisor) stays available if operations simplicity outweighs independent scaling ([11 §3](11-deployment-and-operations.md)). Nothing in the code design prevents it.

---

## 3. Monorepo layout (target)

```
aidcare/
├─ apps/
│  ├─ web/                  Next.js 15/16, TypeScript — the only user-facing Core app
│  │   pages|app/           / (site)  /triage (public)  /app/** (workspace)  /admin/**
│  └─ copilot/              Tier 2 (parked; not a workspace, own lockfile)
├─ services/
│  ├─ api/                  Express + TS + Prisma + socket.io — only public backend
│  └─ engine/               FastAPI — internal AI service (stateless)
│      aidcare_pipeline/    asr/ llm/ tts/ rag/ triage/ clinical/ safety/ docs/ translate/
├─ packages/
│  ├─ database/             Prisma schema, migrations, seed — single schema owner
│  ├─ contracts/            Zod schemas (source) → JSON Schema → TS types + Python models   (evolves packages/types)
│  ├─ i18n/                 UI catalogues, static emergency phrase bank, red-flag lexicons (JSON, shared by web/api/engine)
│  └─ config/               eslint, tsconfig, prettier presets
├─ data/knowledge/          NSO CHEW/CHO sources, textbook extract, IDSR, manifest + checksums
├─ eval/                    golden sets, ASR/code-switch benchmark harness, retrieval eval, safety eval
├─ deploy/                  Dockerfiles, compose, Railway/Vercel config, env templates
├─ docs/                    this set
└─ .github/workflows/       ci.yml, eval-nightly.yml, deploy.yml
```

**Current → target mapping**

| Today | Target | Notes |
|---|---|---|
| `apps/web` | `apps/web` | Keep; migrate JS → TS incrementally |
| `apps/triage`, `apps/web/pages/codeswitch.tsx`, `apps/web/pages/triage.tsx` | `apps/web` `/triage` (+ language/mode selector) | One public triage; `apps/triage` deleted 2026-11-26 |
| `aidcare-copilot/` | `apps/copilot/` | Moved 2026-11-26; parked, see [12](12-copilot-tier.md) |
| `services/api` | same | Add auth hardening, RBAC, jobs, audit, rate limits |
| `services/engine` | same | Remove DB ownership; add `safety/`, `translate/`; provider interfaces |
| `packages/database` | same | Re-baseline migrations ([05 §6](05-data-model-and-migration.md)) |
| `packages/types` | `packages/contracts` | Zod-first, generate Python |
| `services/engine/data/**` | `data/knowledge/**` | Shared, versioned |
| `services/engine/benchmark/**`, `aidcare-codeswitch/benchmark+asr` | `eval/**` + `services/engine/aidcare_pipeline/asr` | One ASR registry used by app and eval |
| `redundant/`, root `assets/ styles/ public/ …` stray dirs | delete / merge | After owner review (WP-02) |

---

## 4. Logical architecture

```
┌────────────────────────────── Browser / PWA ──────────────────────────────┐
│ apps/web: site · /triage (public) · /app (workspace) · /admin             │
│ service worker + IndexedDB (offline queue, static emergency guidance)     │
└───────────────┬───────────────────────────────┬───────────────────────────┘
                │ HTTPS REST (cookie session)   │ WSS socket.io (cookie session)
┌───────────────▼───────────────────────────────▼───────────────────────────┐
│ services/api  (TypeScript)                                                │
│  Auth/session · RBAC · org isolation · rate limit · audit                 │
│  REST: orgs, users, patients, documents, consultations, reports, public   │
│  Realtime: consultation rooms, presence, escalate                         │
│  Jobs (Postgres queue): OCR, translation prefetch, retention sweeps       │
│  EngineClient (typed, timeouts, retries, circuit breaker)                 │
└───────┬───────────────────────────────────┬───────────────────────────────┘
        │ Prisma                            │ private HTTP (internal key)
┌───────▼─────────┐              ┌──────────▼───────────────────────────────┐
│ PostgreSQL      │              │ services/engine (Python, stateless)      │
│ (single schema) │              │  safety/    red flags, phrase bank        │
│                 │              │  asr/       registry + fallback           │
│ Object storage  │◀─ signed ───▶│  triage/    extract→retrieve→recommend    │
│ (audio, docs)   │   URLs       │  clinical/  extract→retrieve→support      │
└─────────────────┘              │  translate/ text translation              │
                                 │  tts/       providers + fallback          │
                                 │  docs/      OCR                           │
                                 │  rag/       FAISS (built from data/knowledge)│
                                 └───────────────────────────────────────────┘
        External providers (behind engine interfaces only): ASR · LLM · TTS · embeddings
```

### 4.1 Trust boundaries
| Boundary | Rule |
|---|---|
| Internet ↔ API | Only API is public. TLS, CORS allow-list, cookie auth, rate limits, request size limits |
| API ↔ Engine | Private network where available + `X-Internal-Key` HMAC; Engine rejects anything else; Engine has no outbound access to DB |
| Engine ↔ Providers | Keys only in Engine env; provider allow-list; payload minimisation (no names/phones/addresses sent to ASR/LLM unless required) |
| Web ↔ Storage | Browser never gets storage credentials; short-lived signed URLs via API |

### 4.2 Responsibility split
| Concern | Owner |
|---|---|
| Identity, sessions, RBAC, tenancy, audit | API |
| Domain data and persistence | API (Prisma) |
| Orchestration of a consultation turn | API (calls Engine with a **self-contained request**: transcript, language, patient context, doc snippets, mode) |
| ASR, extraction, retrieval, generation, translation, TTS, OCR | Engine |
| Red-flag detection and emergency content | Engine `safety/` (+ same lexicon file used by web for offline guidance) |
| Safety post-processing (urgency floor) | Engine, **verified again in API** (defence in depth) |
| UI, offline queue | Web |

The Engine receives context in the request and returns results; it **never reads Postgres**. This removes BD-02 and the dual-store class of bugs.

---

## 5. Key flows

### 5.1 Authenticated triage turn (text)
```
Web ──emit message{consultationId, text, lang, mode, clientMsgId}──▶ API(socket)
API: authz(org, role→mode), idempotency(clientMsgId), persist USER chat
API ──POST /v1/triage/turn {text, lang, patientContext, docSnippets, history, manualContext}──▶ Engine
Engine: normalise → symptoms(EN) → retrieve(top-k) → LLM recommend → safety.floor(urgency) → localise
Engine ──{triage_recommendation, extracted_symptoms, retrieved, meta}──▶ API
API: verify floor, persist SYSTEM chat(triageData, reviewState=DRAFT, meta), audit(metadata)
API ──emit response──▶ all room members (per-viewer language when FR-LANG-10)
on error: emit errorMessage{code,retryable}; no persisted SYSTEM chat; UI retry
```

### 5.2 Voice turn (declared or mixed)
```
Web: record → confirm → POST /consultations/:id/audio (multipart) ─▶ API
API: authz; store audio in object storage (TTL) ; call Engine /v1/asr {audioUrl|bytes, lang|"auto", provider?}
Engine: registry.resolve → provider.transcribe → on failure fallback chain → ASRResult{text, provider, model, latencyMs, language?, confidence?}
API ─▶ Web: transcript (editable) + asr meta
Web: user edits → sends as a normal text turn (5.1) with `asrMeta`
API: delete audio at once (default) unless consent; keep text+meta
```
Mixed mode skips the language hint and uses the provider's best code-switch handling; see [07](07-language-and-voice-spec.md).

### 5.3 Document upload
```
Web ─POST /patients/:id/documents (multipart or signed upload) ─▶ API
API: authz, size/type check, store, PatientDocument{QUEUED}, enqueue job
Worker(API): call Engine /v1/docs/ocr {signedUrl} → text|error → update status + extractedText
Web: poll or receive socket `documentStatus`
Future turns: API selects ≤N most recent COMPLETED docs; passes snippets; Engine echoes `documents_used`
```

### 5.4 Public triage
```
/triage (no account) ─▶ POST /public/triage/turn {text|audioRef, lang|mixed, sessionToken?}
API: rate-limit(IP, device token), spend cap, no patient context
Engine: same triage path (same safety layer)
API: returns result; optional anonymous persistence (retention TTL)
```

### 5.5 Offline sync
```
Offline: IndexedDB queue {opId, type, payload, createdAt}; UI shows static emergency guidance
Online: replay in order with Idempotency-Key=opId → API dedupes → results attached to the original consultation
Conflict policy: server wins on patient fields (field-level LWW with timestamps); consultations are append-only
```

### 5.6 Live collaboration & cross-language
Rooms keyed by consultation id; presence events; `escalate` event notifies clinicians; for FR-LANG-10 the API computes the distinct viewer-languages in the room, translates each new turn once per target via Engine `/v1/translate`, caches in `Chat.translations`, and emits the original plus translations ([07 §8](07-language-and-voice-spec.md)).

---

## 6. Engine internal design

```
aidcare_pipeline/
  safety/      redflags.py (lexicon loader, matcher), floor.py (urgency floor), phrasebank.py
  asr/         base.py  registry.py  sahara.py  openai_asr.py  gemini_asr.py  mms_asr.py  fallback.py
  llm/         base.py  openai_llm.py  gemini_llm.py   (JSON-mode, retries, timeouts, token/cost metering)
  tts/         base.py  azure.py  openai_tts.py  elevenlabs.py  (optional)
  rag/         retriever.py  build_index.py  (reads data/knowledge, writes artifact)  integrity.py
  triage/      extract.py  recommend.py  conversation.py  localise.py
  clinical/    extract.py  support.py
  translate/   translate.py
  docs/        ocr.py
  api/         routers (v1) + schemas generated from packages/contracts
```

Engine rules:
1. **Stateless**: no DB, no local persistence besides read-only KB artifacts and temp files deleted in `finally`.
2. **Typed I/O** from generated models; reject unknown fields.
3. **Timeouts** per stage (default: ASR 30 s, extract 10 s, retrieve 2 s, generate 20 s, TTS 15 s); each stage reports `latency_ms`.
4. **Provider interface contract**: `available() -> (bool, reason)`, `call(...) -> Result{text|json, provider, model, latency_ms, usage}`; raise typed errors; registry handles ordered fallback and circuit breaking.
5. **Safety floor**: `final_urgency = max(llm_urgency, floor(red_flags, ...))`; the response includes `urgency_source` (`LLM`, `RULE`, `BOTH`).
6. **Prompt/version registry**: prompt files versioned; response includes `prompt_version`, `kb_version`, `models`.
7. **Health**: `/health` (liveness), `/ready` (KB integrity ok, at least one ASR/LLM provider available), `/providers` (status, no secrets).
8. **Knowledge build** is a CLI (`python -m aidcare_pipeline.rag.build_index`) executed in Docker build; the container fails to start if integrity fails.

---

## 7. API service design

| Module | Content |
|---|---|
| `auth` | sessions (access + refresh rotation), email verification, password reset, invite tokens, lockout |
| `rbac` | permission matrix; `authorize(permission)` replaces `authorize(role)`; org-scoped Prisma helpers so every query includes `organizationId` |
| `patients`, `documents` | CRUD, upload, jobs, signed URLs |
| `consultations` | lifecycle, messages, review states |
| `realtime` | socket.io namespace `/ws`; cookie auth on handshake; rooms; Redis adapter when > 1 instance (P1) |
| `turns` | orchestrator for a consultation turn (5.1), idempotency, engine calls, persistence |
| `public` | public triage endpoints, anonymous sessions, abuse controls |
| `reports` | PDF and referral note generation (server-side HTML→PDF) |
| `admin` | users, audit log, aggregate stats, review queue |
| `engine-client` | typed client from contracts; timeouts, retries (idempotent only), circuit breaker, structured error mapping |
| `jobs` | Postgres-backed queue (e.g., pg-boss): OCR, retention sweeps, nightly eval trigger |
| `audit` | append-only writer used by middleware and services |
| `observability` | pino logger with redaction, request ids, metrics |

---

## 8. Web design

| Concern | Decision |
|---|---|
| Framework | Next.js (pages router today). Migrate gradually to TypeScript; app-router migration is optional and not required |
| Routing | `/` site · `/triage` public · `/app` workspace · `/app/patient/[id]` · `/app/patient/[id]/consultation/[cid]` · `/admin` · `/login` `/signup` `/accept-invite/[token]` |
| State | Server state via fetch layer + socket; local UI state; offline queue module |
| Language | `packages/i18n` catalogue; `useT()`; language per consultation; mixed mode toggle |
| Voice | Single `<VoiceInput>` component used in workspace and public triage; wraps recorder, confirm, upload, editable transcript |
| TTS | Single `useSpeech()` hook enforcing play-once, abort, fallback; used by both surfaces |
| Result views | `<TriageResult>` and `<ClinicalResult>` shared by workspace and public pages |
| PWA | next-pwa/Workbox service worker; IndexedDB wrapper; static emergency guidance bundled |
| Analytics | After consent; no health payloads |

One component library for all surfaces removes the duplication that produced BD-22.

---

## 9. Configuration and feature flags

| Flag/config | Default | Purpose |
|---|---|---|
| `FEATURE_COPILOT` | `false` | Tier 2 code paths and routes |
| `FEATURE_MIXED_LANGUAGE` | `true` | Mixed (auto) option |
| `FEATURE_CROSS_LANGUAGE` | `false` | FR-LANG-10 |
| `FEATURE_PUBLIC_PERSISTENCE` | `false` | Anonymous session storage |
| `ASR_DEFAULT_PROVIDER`, `ASR_FALLBACK_ORDER` | `sahara`, `openai,gemini` | ASR selection |
| `LLM_PROVIDER_*`, `TTS_PROVIDER_ORDER` | see 11 | Provider routing |
| `SAFETY_STRICT_MODE` | `true` | Always apply floor; cannot be disabled in production |
| `RETENTION_AUDIO_HOURS` | `0` | Delete immediately after transcription unless consented |

All config via env validated at startup (zod / pydantic settings); the process refuses to boot with missing required values.

---

## 10. Degradation matrix

| Failure | User experience | System action |
|---|---|---|
| ASR primary down | Slightly slower result | Fallback provider; record `asr_fallback=true` |
| All ASR down | "Couldn't hear that — type instead" + static emergency guidance | Alert; no triage result fabricated |
| LLM down/timeouts | Rule-based interim: red-flag result if any, else "We can't assess right now — if symptoms are severe seek care" + facility referral wording | Retry once; alert |
| Retrieval empty/low relevance | Result states no matching standing order; conservative referral | Log retrieval miss for KB backlog |
| KB integrity fails | Engine not ready; API returns static guidance | Deploy blocked/rollback |
| TTS down | Text only; speaker button shows unavailable | Fallback provider first |
| DB down | Read-only static guidance on `/triage`; workspace unavailable | Health fails; alert |
| Engine unreachable | `errorMessage{retryable:true}` | Circuit breaker; static guidance |
| Offline client | Capture queue + static guidance | Sync later |

---

## 11. Security architecture (summary; detail in [08](08-safety-privacy-governance.md))

1. Cookie sessions (`HttpOnly; Secure; SameSite=Lax/Strict`), CSRF protection for state-changing REST, socket handshake authenticated by cookie (no token in URL).
2. Server-side RBAC and tenant filter helpers; automated cross-org tests.
3. Engine accessible only with internal key from API; deny by default.
4. Upload hardening: MIME sniffing, size limits, virus scan (P1), no execution, storage outside web root, signed URLs.
5. Prompt-injection stance: patient text and document text are **data**, not instructions; system prompts fixed; output validated against schema; urgency floor enforced after generation; documents never alter system instructions.
6. Secrets in platform secret stores; scanning in CI; rotate on exposure.
7. Dependency and image scanning in CI.
8. Logging redaction for names, phone numbers, free text.

---

## 12. Scalability and cost

| Concern | Position |
|---|---|
| Pilot scale (≈50 concurrent, ≈5k consultations/month) | Single API instance + single Engine instance suffice; DB connection pooling |
| Engine CPU/RAM | FAISS + MiniLM small; avoid local Whisper in production (provider ASR) |
| Realtime scale-out | Redis adapter for socket.io when running > 1 API instance |
| LLM cost | Meter per request (`usage` in meta); per-org and public daily caps |
| Caching | Optional response cache keyed on normalised symptoms + patient-context hash, **disabled for anything containing PHI** unless keyed per tenant |

---

## 13. Conformance to PRD §9 (checked 2026-11-26)

What the code does today against each architecture rule and contract in the PRD. "Gap" items are tracked in [10](10-delivery-plan.md) and [16](16-traceability.md).

| PRD §9 item | Status | Where / what is missing |
|---|---|---|
| R1 One repo, one release | Met | web, api, engine, schema, KB and eval in this repo; one CI workflow |
| R2 One public boundary | Met | browser → `services/api` only; engine HMAC-keyed (`services/api/src/engine/client.ts`) |
| R3 One schema owner, stateless engine | Met | Prisma only; engine has no DB code (WP-12) |
| R4 One source for contracts | Partly | Zod → JSON Schema with drift check; engine validates against the JSON Schemas in tests. Generated pydantic models still deferred |
| R5 Surfaces are routes | Met | site, `/triage`, `/app`, `/admin` in `apps/web`, the only Core workspace app. Legacy `apps/triage` deleted; Copilot moved to `apps/copilot` outside the workspace (Tier 2, [12](12-copilot-tier.md)) |
| R6 Providers are interfaces | Met (LLM, ASR, OCR); partly (TTS: one real provider) | engine registries + `ALLOWED_PROVIDERS` |
| R7 Safety is a layer | Met | engine `safety/` + API second check + rule-only fallback |
| R8 Fail toward caution | Met | degradation matrix §10; public cap still answers red flags |
| R9 Reproducible knowledge | Met | `aidcare_pipeline.kb.build` in CI; source register gate (ADR-22) |
| R10 Observable by default | Met for logs and metrics | request ids, pino redaction, `GET /metrics` (ADR-24). Dashboards, alert rules and tracing not set up |
| §9.3 Data model, retention | Met | 12 domain models + `jobs`, `idempotency_keys`; hourly `retention.sweep` (docs/11 §8). Audit-log expiry and org purge not automated |
| §9.4 Public API | Partly | all areas built incl. review queue and `POST /public/asr`. Not built: `POST /tts` and `POST /public/tts` (speech is per stored message: `POST /messages/:id/speech`), `POST /translate`, `POST /public/triage/sessions` (FEATURE_PUBLIC_PERSISTENCE) |
| §9.4 Idempotency-Key | Met | `services/api/src/lib/idempotency.ts` (ADR-23) |
| §9.5 Real-time | Partly | join/turn/setLanguage/escalate/leave, processing, documentStatus. `setViewLanguage` / `translation` wait for cross-language (FEATURE_CROSS_LANGUAGE, WP-49) |
| §9.6 Engine v1 | Met except `/v1/translate` | WP-49 |
| §9.7 Hosting | Kits written | Vercel (web), Brimble/Cloud Run kits (api, engine); Docker images not yet built in CI |
| §9.8 Config and flags | Met | validated at start-up (API `config.ts`, engine `config.py`); `FEATURE_COPILOT` refused in production |
| Jobs (ADR-12) | Met | durable Postgres queue: OCR survives restarts; any instance can work it |
| Offline (FR-OFF-02) | Partly | queue + idempotent ordered replay in `apps/web/lib/offline/`; not yet wired into the screens (waits for the Figma UI pass); audio is not queued |

## 14. Migration from the current repo

1. Keep git history; no force-push.
2. Create branch `core/2.0` from `feat/unified-consolidation`; cherry-pick/merge `feat/codeswitch-challenge` after review (WP-01).
3. Re-baseline Prisma migrations to a single `0001_core_baseline` (no production DB applied yet — confirm via OQ-01).
4. Move code per the mapping table in §3, one PR per move, CI green at each step.
5. Archive `TheAidCare/frontend` and `TheAidCare/Backend`; keep `pidoxy/Engine` as the product repo (rename to `aidcare` optional — decision OQ-11 in [13](13-decision-log.md)).
