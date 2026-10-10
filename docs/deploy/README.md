# Deployment runbook (web on Vercel · API + engine on a container host)

**Status 2026-10-10.** The web app is deployed. The API and engine are **not** deployed yet: that needs hosting, database, storage, email and AI-provider accounts that only the owner can create. Everything below is ready to be followed; each step says who does it.

| Piece | Where | State |
|---|---|---|
| Web (`apps/web`) | Vercel project **`aidcare-core-web`** (team `pidoxy's projects`) | **Deployed** — https://aidcare.pidoxy.com (alias of https://aidcare-core-web.vercel.app); redeployed 2026-10-10 with public triage, offline guidance and the latest UI. Sign-in and AI triage return errors until the API exists |
| API (`services/api`) | Railway service, Dockerfile `services/api/Dockerfile` | Config ready (`services/api/railway.json`), not created |
| Engine (`services/engine`) | Railway service, **private** (no public domain) | Config ready (`services/engine/railway.json`), not created |
| Postgres | **Neon** project `aidcare-core` (org `Emmanuel`, AWS eu-central-1, free plan), id `holy-art-61738426` | **Created, both migrations applied.** URLs in git-ignored `.secrets/neon.env`; set `DATABASE_URL` = pooled, `DIRECT_URL` = non-pooled on the API host |
| Documents | S3-compatible bucket (Cloudflare R2 recommended) | Not created |
| Email | SMTP provider (Postmark / Resend / SES) | Not created |
| AI | OpenAI key (LLM, transcription fallback, speech); optional Gemini | Needs owner keys |

## 1. Why the layout is what it is
- **Vercel runs the web app only.** The API holds WebSocket connections (live consultations) and the engine is a long-running Python service, neither of which fits serverless functions.
- **Same site, different hosts.** Web `aidcare.pidoxy.com` and API `api.aidcare.pidoxy.com` share the registrable domain, so `SameSite=Lax` cookies flow on API calls. Cookies are **host-only** with the `__Host-` prefix (never `Domain=.pidoxy.com`). Because the web page cannot read the API host's CSRF cookie, the API also returns the token in login / refresh / me responses and the web app echoes it in `X-CSRF-Token`.
- **Vercel preview URLs cannot sign in** (a `*.vercel.app` page is cross-site to the API, so cookies are not sent). Test auth on the production/staging domains or locally.
- The browser never talks to the engine. The API signs each engine call with HMAC (`ENGINE_INTERNAL_KEY`); the engine has no public route.

## 2. What was done on Vercel (reproducible)
Project created with the API (`vercel api /v11/projects …`): framework Next.js, **root directory `apps/web`**, source files outside the root enabled, Node 22 build, install command `cd ../.. && npm ci --ignore-scripts --workspace=apps/web --workspace=packages/contracts --include-workspace-root`, function region `fra1`.
Environment variables (Production + Preview): `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_WEBSOCKET_URL` = `https://api.aidcare.pidoxy.com`, `NEXT_PUBLIC_APP_ENV`.
The CLI upload is restricted by the root `.vercelignore` **whitelist** (private knowledge extracts, review packs, env files and reports can never be uploaded). `apps/web/next.config.mjs` refuses a production build with a missing or non-https API URL and sends the CSP / HSTS / frame / permissions headers.

Redeploy from your machine: `vercel deploy --prod --scope pidoxys-projects` from the repo root (or connect the GitHub repo in the Vercel dashboard → Git; then every push to the production branch deploys).

## 3. Steps that need the owner
### 3.1 Railway (API + engine + Postgres)
1. New project → add **Postgres**. Copy its connection URL.
2. Add service **api** from this GitHub repo: config path `services/api/railway.json` (builds `services/api/Dockerfile`; pre-deploy runs `prisma migrate deploy`). Variables: copy names from `services/api/.env.production.example`. Generate `SESSION_SECRET` and `ENGINE_INTERNAL_KEY` with `openssl rand -base64 48`.
3. Add service **engine**: config path `services/engine/railway.json`. **No public domain.** Variables from `services/engine/.env.production.example`; same `ENGINE_INTERNAL_KEY`. Set `ENGINE_URL` on the API to the engine's private address (`http://<service>.railway.internal:<PORT>`).
4. **Knowledge base.** The image builds the retrieval index at build time. Without the licensed full-text extracts it ships the weaker summary-only index (hit@3 0.68 vs 0.97). The extracts are git-ignored (permission unverified), so a Git-triggered Railway build can never contain them. For a licensed build, build the image in CI instead: fetch `data/knowledge/raw/{chew,cho,jchew,who-imci-2014,ncdc-idsr-2019}.txt` from private storage into the build context, build with `--build-arg REQUIRE_FULLTEXT=true` (the build fails rather than silently shipping the weaker index), push to a private registry, and point the Railway engine service at that image. **Do this only after the permissions in `data/knowledge/sources.json` are VERIFIED** (production gate: `python scripts/knowledge/verify_sources.py --profile production`).
5. Give the **api** service the custom domain `api.aidcare.pidoxy.com`; add the CNAME Railway shows at your DNS host.
6. Object storage: create a private bucket (R2/S3) and set the `STORAGE_*` variables. Production refuses local-disk storage.
7. Email: set `EMAIL_*` (the API refuses the console driver in production).

### 3.2 Domain for the web app — done
`aidcare.pidoxy.com` is attached to the project (verified) and serves the production deployment. It was added with `vercel api /v10/projects/<id>/domains -X POST -F name=aidcare.pidoxy.com` (the `vercel domains add` form rejects the project argument when the directory is already linked).

### 3.3 Smoke test
```
node scripts/smoke-prod.mjs https://aidcare.pidoxy.com https://api.aidcare.pidoxy.com
```
Checks security headers, CORS (exact origin, credentials), that a failed login sets no cookie, no stack traces, 401 on patient data, and that the engine is not reachable via the API host. Then sign up, verify email, run one triage in English and one mixed-language emergency, download the PDF.

## 4. Release gates (not code, but required before real patients)
Production env check · `verify_sources.py --profile production` passes · native-speaker + clinician review of `review-packs/` applied and `reviewed` flags set in `packages/i18n/redflags/phrasebank.json` (then `REQUIRE_REVIEWED_PHRASES=true` is meaningful) · red-flag recall measured on a clinician-authored unseen set · backups and restore tested · error tracking and uptime probe configured · rollback rehearsed.

## 5. Rollback and rotation
- Web: Vercel dashboard → Deployments → promote a previous deployment (instant), or `vercel rollback`.
- API/engine: redeploy the previous image tag in Railway. Migrations are forward-only; ship expand/contract changes.
- Rotate `SESSION_SECRET` (signs out everyone) or `ENGINE_INTERNAL_KEY` (update both services together) by editing variables and redeploying.
