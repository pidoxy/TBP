# 11 — Deployment and Operations

**Scope:** how Core runs in the cloud and locally: topology, environments, configuration, secrets, CI/CD, observability, backup/DR, runbooks.
**Starting point (from the repo today):** web on Vercel (`vercel.json`, region `fra1`, API at `https://api.theaidcare.com` — to be replaced by `api.aidcare.pidoxy.com`), API on Railway (`services/api/railway.json`: Dockerfile build, `preDeployCommand` = `prisma migrate deploy`, health check `/health`), Engine Docker image (Railway/DO/HF Spaces variants exist), Postgres unspecified, `docker-compose.yml` for local.
**Current state and exact steps: [`deploy/README.md`](deploy/README.md)** (web is live on Vercel project `aidcare-core-web`; API/engine need owner accounts).
**Decisions still open:** OQ-06 (database/object-storage host). Domain decided: `aidcare.pidoxy.com` (§11).

---

## 1. Topology

```
                    ┌──────────────┐        ┌───────────────────────────┐
   Users ──HTTPS──▶ │ Vercel       │        │ Railway project "aidcare" │
                    │ apps/web     │──API──▶│  api  (public, TLS)       │
                    │ (CDN, SSR)   │──WSS──▶│  engine (private network) │
                    └──────────────┘        └──────────┬────────────────┘
                                                      │
                          ┌───────────────────────────┴───────────────┐
                          │ PostgreSQL (managed; branchable preferred)│
                          │ Object storage (S3-compatible, private)   │
                          └───────────────────────────────────────────┘
                External: ASR / LLM / TTS providers (called by engine only), email (SMTP/API) (called by api only)
```

| Component | Host (recommended) | Why / alternative |
|---|---|---|
| Web | Vercel | already configured; edge CDN; preview deploys |
| API | Railway (Docker) | already configured; supports WebSockets; private networking to engine |
| Engine | Railway (Docker), **no public domain** | internal-only (ADR-03); alt: same container as API (Option B) |
| Postgres | Neon (branch-per-PR, point-in-time restore) or Railway Postgres | Neon branching suits previews and migrations tests; decide in OQ-06 |
| Object storage | S3-compatible (R2/S3) | audio (transient) and documents; signed URLs |
| Email | Transactional provider (e.g., Postmark/SES/Resend) | verification, reset, invites |
| Error tracking | Sentry (scrubbed) or equivalent | no request bodies |
| Metrics/logs | Platform logs + OpenTelemetry → Grafana Cloud/Better Stack | alerts |
| Uptime | external probe on `/ready` and a synthetic triage | |

**Region.** Prefer an EU/Africa-adjacent region for latency (`fra1` today) subject to data-residency advice (OQ-02).

### 1.1 Option B (single container for API + Engine)
Run both processes under a supervisor (e.g., `s6-overlay`/`supervisord`) in one image; Engine binds to `127.0.0.1`. Pros: one deployable, no network exposure, simpler secrets. Cons: ~1–2 GB image (torch/faiss), scales as one unit, restart couples. Adopt if operations simplicity outweighs independent scaling after the pilot sizing is known.

---

## 2. Environments

| Env | URL pattern | DB | Providers | Deploy trigger |
|---|---|---|---|---|
| Local | `localhost` | compose Postgres | `PROVIDER_MODE=fake` by default | `docker compose up` |
| Preview | `pr-<n>.<domain>` (web) + shared preview API | DB branch per PR | fake + selected real | PR open/update |
| Staging | `staging.<domain>`, `api-staging.<domain>` | staging DB | real (capped) | merge to `main` |
| Production | `<domain>`, `api.<domain>` | prod DB | real | git tag `core-v*` + manual approval |

Promotion is by **immutable image tags** (same image from staging to prod); only env differs.

---

## 3. Configuration reference

All config is environment-driven, **validated at startup** (zod for Node, pydantic-settings for Python). Missing required values stop the process. No defaults for secrets.

### 3.1 Web (`apps/web`) — build-time `NEXT_PUBLIC_*` only
| Var | Required | Purpose |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | ✓ | API origin (REST) |
| `NEXT_PUBLIC_WEBSOCKET_URL` | ✓ | socket origin (same origin as API unless split) |
| `NEXT_PUBLIC_GA_ID` | — | analytics id (loaded after consent) |
| `NEXT_PUBLIC_APP_ENV` | ✓ | `development|preview|staging|production` |
| ~~`NEXT_PUBLIC_API_ENGINE_URL`~~ | removed | the browser never talks to the engine |

### 3.2 API (`services/api`)
| Var | Req | Purpose |
|---|---|---|
| `DATABASE_URL` | ✓ | Postgres (pooled) |
| `DIRECT_URL` | ✓ (migrate) | non-pooled URL for migrations |
| `SESSION_SECRET`, `CSRF_SECRET` | ✓ | cookie signing |
| `ACCESS_TTL_MIN`, `REFRESH_TTL_DAYS` | — | defaults 15 / 30 |
| `CORS_ORIGIN` | ✓ | comma list; no `*` |
| ~~`COOKIE_DOMAIN`~~ | removed | cookies are host-only (see §11) |
| `ENGINE_URL`, `ENGINE_INTERNAL_KEY` | ✓ | private engine origin + HMAC key |
| `STORAGE_ENDPOINT`, `STORAGE_BUCKET`, `STORAGE_KEY_ID`, `STORAGE_SECRET` | ✓ | object storage |
| `EMAIL_*` (or provider API key), `EMAIL_FROM` | ✓ | transactional email |
| `PUBLIC_DAILY_SPEND_CAP`, rate-limit overrides | — | public endpoint guards |
| `FEATURE_*` | — | see [04 §9](04-architecture.md) |
| `LOG_LEVEL`, `SENTRY_DSN` | — | observability |
| `METRICS_TOKEN` | — | enables `GET /metrics` (≥ 24 chars, Bearer); unset = endpoint off |
| `JOBS_WORKER_ENABLED` | — | default `true`: this instance runs the durable job worker (ADR-12); set `false` on API-only replicas |
| `JOBS_POLL_MS`, `JOBS_BACKOFF_MS`, `JOBS_STALE_LOCK_MS`, `JOBS_CONCURRENCY` | — | defaults 2 000 / 15 000 / 300 000 / 4. Retry n waits backoff × 2^(n-1); a job locked longer than the stale-lock time is taken over |
| `PUBLIC_ASR_PER_IP_10MIN` | — | default 10: public voice clips per IP per 10 minutes |
| `TURNSTILE_SECRET_KEY` / `TURNSTILE_SITE_KEY` | — | public bot protection (ADR-25); unset = off. Both are needed. Cloudflare's test keys `1x0000000000000000000000000000000AA` / `1x00000000000000000000AA` always pass |
| `PUBLIC_HUMAN_PASS_MIN` | — | default 30: how long one bot check lasts |
| `FAKE_LLM_LATENCY_MS` (engine) | — | load tests only: the fake AI waits this long per call (`scripts/load/run.mjs`) |
| `TRIAGE_COST_BUDGET_USD` | — | default 0.005: model cost budget for one completed triage, shown on admin stats (`aiCost`) and used by the cost alert |
| `PUBLIC_DAILY_AI_USD` | — | optional: stop calling the AI for anonymous triage once the day's model spend reaches this many dollars (red flags still answered) |
| `FEATURE_COPILOT` | — | default `false`; refused in production (Tier 2, docs/12) |
| `PORT`, `NODE_ENV` | ✓ | runtime |
| ~~`JWT_SECRET`, `JWT_EXPIRES_IN`~~ | replaced | (baseline 90-day JWT removed) |

### 3.3 Engine (`services/engine`)
| Var | Req | Purpose |
|---|---|---|
| `ENGINE_INTERNAL_KEY` | ✓ | verifies calls from API |
| `PROVIDER_MODE` | — | `real` (default prod) or `fake` |
| `LLM_PRICES` | — | override model prices, USD per 1M tokens: `gpt-5.6-luna=0.20/1.20,gpt-4o-mini=0.15/0.60`. Defaults are docs/17 §1. A model with no price is reported in `usage.unpricedModels` and counted as $0 |
| **Web (Vercel):** `DATABASE_URL` (Neon pooled), `VATAR_SECRET`, `VATAR_WEBHOOK_SECRET`, optional `VATAR_API_BASE`, `CHC_ENABLED` | Vatar developer dashboard; Neon | Lagos Life Community Health Centre game server, as Vercel functions `/api/chc/*` (docs/18) |
| `ENABLE_MIXED_LANGUAGE` (API), `NEXT_PUBLIC_ENABLE_MIXED_LANGUAGE` (web) | `false` | offer the "Mixed (auto)" language setting; off for now (docs/13, 2026-10-11) |
| `OPENAI_API_KEY`, `OPENAI_MODEL_EXTRACTION`, `OPENAI_MODEL_RECOMMEND` (default `gpt-5.6-luna`), `OPENAI_MODEL_FALLBACK` (default `gpt-4o-mini`), `OPENAI_REASONING_EFFORT` (default `low`), `OPENAI_ASR_MODEL` | per provider | LLM/ASR; local runs read services/engine/.env at start-up |
| `GOOGLE_API_KEY`, `GEMINI_MODEL_*`, `GEMINI_ASR_MODEL` | per provider | Gemini |
| `SAHARA_API_KEY` (or `INTRON_API_KEY`), `SAHARA_MODEL` | per provider | Intron Sahara |
| `AZURE_TTS_KEY`, `AZURE_TTS_REGION` | per provider | Azure TTS |
| `ELEVENLABS_API_KEY`, `ELEVENLABS_VOICE_*` | optional | legacy TTS |
| `ASR_DEFAULT_PROVIDER`, `ASR_FALLBACK_ORDER` | — | defaults `sahara`, `openai,gemini` |
| `TTS_PROVIDER_ORDER` | — | default `azure,openai` |
| `EMBEDDING_MODEL_RAG` | — | default `all-MiniLM-L6-v2` |
| `KB_INDEX_DIR`, `KB_EXPECTED_VERSION` | ✓ | built artifacts + version pin |
| `LLM_TIMEOUT_S`, `ASR_TIMEOUT_S`, `TTS_TIMEOUT_S`, `MAX_CONCURRENCY` | — | guards |
| `ALLOWED_PROVIDERS` | ✓ prod | allow-list enforcing processor register (TC-PRIV-03) |
| ~~`DATABASE_URL`~~ | removed | engine has no DB |
| ~~Valyu / Gemini cache flags~~ | removed unless re-introduced by ADR | |

### 3.4 Secrets handling
- Stored only in Vercel/Railway/secret manager; never in git, docs, tickets or chat.
- `.env.example` lists names with empty values.
- Rotation: quarterly and on any exposure; provider keys scoped per environment; staging keys have spend limits.
- CI uses short-lived OIDC credentials where supported; otherwise repository secrets with environment protection.
- Secret scanning (gitleaks) on every PR and weekly on full history.

---

## 4. Containers and build

| Image | Base | Notes |
|---|---|---|
| `api` | `node:22-slim` multi-stage | `npm ci --ignore-scripts` for deps layer (lesson from Jun 10 2026: postinstall broke Docker deps), then `prisma generate` + build; non-root user; healthcheck `/health` |
| `engine` | `python:3.11-slim` multi-stage | wheels cached; **KB build step** (`python -m aidcare_pipeline.rag.build_index`) runs in build; image fails if integrity check fails; Tesseract + poppler for OCR; non-root |
| `web` | Vercel build | `installCommand: npm ci` pinned to repo lockfile (lesson: duplicate React from mismatched installs) |

Local: `docker compose up` brings `postgres`, `api`, `engine`, `web`, `mailpit` (email capture), `minio` (S3-compatible). Compose profile `fake` (default) runs the engine with fake providers; profile `real` reads provider keys from a git-ignored `.env.local`.

### 4.1 Working in cloud sessions (no local Docker)
Because development often happens in cloud sessions where Docker may be unavailable:
1. `pnpm/npm run dev:cloud` starts web + api + engine as plain processes with `PROVIDER_MODE=fake`.
2. Postgres via a managed dev branch (e.g., Neon branch) referenced by `DATABASE_URL` in the session's secret store.
3. Object storage uses a dev bucket or a local filesystem adapter (`STORAGE_DRIVER=fs`).
4. CI is the source of truth for the full compose-based integration run.

---

## 5. CI/CD

| Workflow | Trigger | Steps |
|---|---|---|
| `ci.yml` | PR | see [09 §7](09-test-and-acceptance-plan.md) |
| `preview.yml` | PR | build images; deploy web preview; create DB branch; seed; comment URLs |
| `deploy-staging.yml` | push `main` | build & push images (tag = sha), `prisma migrate deploy` (pre-deploy), deploy api+engine+web, smoke journey |
| `deploy-prod.yml` | tag `core-v*` + approval | promote same image tags; run migrations; smoke; auto-rollback on failure |
| `eval-nightly.yml` | cron | cost-capped eval; post summary; fail on gate regression |
| `security-weekly.yml` | cron | dependency + full-history secret scan; image scan |

**Migrations:** forward-only; run as Railway `preDeployCommand` (as today) against the **direct** DB URL; backwards-compatible (expand → migrate → contract) so a rolled-back image still works with the migrated schema.

**Release checklist (tag):** CI green · staging smoke green · eval gates green · changelog · DB backup snapshot taken · feature flags reviewed · rollback plan noted.

---

## 6. Health, readiness and startup behaviour

Lessons from the Jun 10 2026 churn are encoded as rules:

| Rule | Reason |
|---|---|
| `/health` (liveness) must not depend on DB/engine and must come up before dependencies | Railway killed instances whose health check waited on DB |
| `/ready` checks DB, engine reachability, KB integrity | used by uptime probe and rollout gating |
| Migrations run in `preDeployCommand`, not in the start command | failing migration must block the release, not crash-loop the app |
| Start commands use absolute paths and need no CWD assumptions | path errors in `startCommand` |
| `restartPolicy: ON_FAILURE` with max retries and alerts | avoid silent flapping |
| Startup config validation fails fast with a clear message | missing env names (Vercel env mismatch) |

---

## 7. Observability

### 7.1 Logs
JSON logs (pino / structlog) with `requestId`, `userId` (uuid), `orgId`, `route`, `status`, `durationMs`, `provider`, `model`. Redaction list: `password`, `token`, `authorization`, `cookie`, `text`, `transcript`, `message`, `firstName`, `lastName`, `phone`, `address`.

### 7.2 Metrics (names)
**Alert rules** are in `deploy/monitoring/alerts.yml` (with an example `prometheus.yml`): API down, `/ready` failing, restart loop, 5xx rate > 2 %, voice error rate > 10 %, AI turn error rate > 5 %, failed jobs, triage p95 > 15 s, non-AI p95 > 1 s, public triage on course to pass the daily cap. model cost per triage over budget for 6 h, more than $5 of model spend in an hour. `services/api/test/alerts.test.ts` fails if a rule or a dashboard panel names a metric the API does not export.

**Load test:** `scripts/load/run.mjs` (see its header). 2026-11-27 on a laptop, fake AI at 1.5 s per call: 25 users → text turn p95 1.6 s; 50 users (pilot sizing) → p95 2.5 s, 0 errors.

**Exported today** by the API at `GET /metrics` (token-protected): `aidcare_http_request_duration_ms` (method, route template, status class), `aidcare_engine_call_duration_ms` (op, outcome), `aidcare_job_duration_ms` (job, outcome: done/retry/failed), `aidcare_safety_floor_applied_total` (source), `aidcare_process_uptime_seconds`, `aidcare_ai_cost_usd_total` (kind: chw_triage / clinical / public_triage), `aidcare_ai_tokens_total` (kind, direction), `aidcare_triage_completed_total` (kind). The rest of this table is the target set.

| Metric | Labels | Alert |
|---|---|---|
| `http_request_duration_ms` | route, status | p95 > 2× baseline 10 min |
| `turn_duration_ms` | mode, language | p95 > 15 s |
| `engine_stage_duration_ms` | stage, provider | spikes |
| `asr_requests_total`, `asr_failures_total`, `asr_fallback_total` | provider, language | failure rate > 10 % / 5 min; **`asr_all_failed` > 0** pages |
| `llm_failures_total` | provider | > 5 % |
| `red_flag_hits_total` | language, severity | trend monitoring |
| `urgency_upgrade_total` | source (RULE) | review spikes (LLM under-triage signal) |
| `retrieval_empty_total` | mode | KB gap backlog |
| `tts_failures_total` | provider | > 10 % |
| `public_triage_requests_total`, `public_spend_usd` | — | cap proximity 80 % |
| `socket_connections` | — | capacity |
| `job_queue_depth`, `ocr_failures_total` | — | stuck jobs |
| `auth_failures_total`, `lockouts_total` | — | credential stuffing |

### 7.3 Tracing
OpenTelemetry spans around API → Engine → provider calls with `requestId` propagation (no payload attributes).

### 7.4 Dashboards
**Built 2026-11-27:** `deploy/monitoring/grafana/dashboards/aidcare.json` (20 panels), loaded automatically by the provisioning files beside it.
Rows: service health (up, ready, 5xx share, AI failure share, restarts, failed jobs, request rate, slowest routes) · AI and safety (engine
p50/p95 per operation, engine errors, safety-floor raises) · cost (model cost per completed triage against the budget, spend over the range,
completed triages, projected public triage per day, spend per hour, tokens per minute). Try it locally with `deploy/monitoring/docker-compose.yml`
(Prometheus + blackbox exporter + Grafana on :3001; see the file header). Still to build: per-language quality and auth/security views.

### 7.5 Status communication
Simple status page / banner; the web shows degraded-mode banners driven by `/ready`.

---

## 8. Backup, DR and retention jobs

| Item | Policy |
|---|---|
| Postgres | Daily snapshot + PITR (≥ 7 days; 30 days prod); quarterly restore drill (TC-OPS-04) |
| Object storage | Versioning on documents; audio bucket lifecycle = auto-delete after 24 h/30 d |
| KB artifacts | Rebuilt from git; image-embedded |
| Config | Infra as code for Railway/Vercel where possible; env matrix in this doc |
| RPO / RTO targets *(proposed)* | RPO ≤ 15 min, RTO ≤ 4 h |
| Retention jobs | **Built 2026-11-26** as the recurring job `retention.sweep` (hourly, one instance per slot, `services/api/src/lib/retention.ts`): expired public sessions; refresh sessions 7 days after expiry or revocation; email tokens 7 days after use or expiry; unaccepted invites 30 days after expiry; rate counters after 2 days; idempotency records after 24 h; finished jobs after 7 days (failed after 30). Logs counts only. Not in the sweep: audit logs (append-only at DB level; 24-month expiry needs a privileged operation) and soft-deleted organisations (to do). Raw audio is never stored, so there is nothing to expire |

---

## 9. Capacity and cost management

- Pilot sizing: one API instance (512 MB–1 GB), one Engine instance (1–2 GB RAM for FAISS + MiniLM), pooled DB connections ≤ 20.
- Engine concurrency limit and queue protect against LLM/ASR rate limits.
- Cost levers: provider selection per language (eval-driven), response caching for TTS, daily caps for public endpoints, per-org soft quotas, metered `usage` in responses.
- **Cost per triage (NFR-14, built 2026-11-27):** the engine counts the tokens of every model call in a turn (a context variable per request, so
  concurrent turns never mix), prices them with `LLM_PRICES` and returns `usage` with the turn. The API stores tokens and micro-dollars on the
  AI message (`chats.aiInputTokens / aiOutputTokens / aiCostMicroUsd`), exports them as metrics, and `GET /admin/stats` → `aiCost` gives the
  30-day cost per completed triage against `TRIAGE_COST_BUDGET_USD` (follow-up questions count toward their triage). Public triage keeps a
  daily dollar counter for the optional `PUBLIC_DAILY_AI_USD` cap. Model cost only: voice-in and read-aloud are still estimated (docs/17 §2).

---

## 10. Runbooks (to write in WP-51)
| Runbook | Trigger |
|---|---|
| Deploy / rollback | any release |
| ASR provider outage | `asr_all_failed` or failure rate alert |
| LLM provider outage | `llm_failures_total` alert |
| Engine not ready / KB integrity failure | `/ready` fails |
| Database restore | data loss / bad migration |
| Secret exposure | scanner hit or report |
| S1 safety incident | any safety report ([08 §6](08-safety-privacy-governance.md)) |
| Public endpoint abuse | spend/rate alert |
| Add a language / update lexicon / update KB | planned change ([08 §5](08-safety-privacy-governance.md)) |
| Onboard a new organisation | support |

---

## 11. Domain and routing plan (decided 2026-10-09: subdomain of `pidoxy.com`)

Core deploys under **`aidcare.pidoxy.com`**. `pidoxy.com` also hosts other sites, so nothing may be scoped to the parent domain.

| Host | Purpose |
|---|---|
| `aidcare.pidoxy.com` | web (site, `/triage`, `/app`, `/admin`) |
| `api.aidcare.pidoxy.com` | API + WebSocket |
| `staging.aidcare.pidoxy.com`, `api-staging.aidcare.pidoxy.com` | staging |
| (none) | Engine — private only |

Rules that follow from this:
1. **Cookies are host-only** on the API host (`__Host-` prefix, no `Domain` attribute). **Never** set `Domain=.pidoxy.com`; that would share sessions with every other pidoxy.com site. Web and API share the registrable domain, so they are *same-site* and `SameSite=Lax` works with credentialed `fetch`/socket requests.
2. CORS allows exactly `https://aidcare.pidoxy.com` (+ the staging origin on staging; preview origins by pattern on preview only). No `*`.
3. `NEXT_PUBLIC_API_URL` / `NEXT_PUBLIC_WEBSOCKET_URL` = `https://api.aidcare.pidoxy.com`.
4. DNS: `CNAME aidcare -> cname.vercel-dns.com` (web) and `CNAME api.aidcare -> <railway target>`; TLS issued by the hosts.
5. Email (verification/reset/invites) sends from a subdomain-scoped sender, e.g. `no-reply@aidcare.pidoxy.com`, with SPF/DKIM/DMARC set on that subdomain.
6. Analytics/consent banner and privacy notice name the `aidcare.pidoxy.com` service explicitly.
7. Any `theaidcare.com` references (old Vercel config, CORS defaults, Azure/CORS lists) are removed in WP-06.
