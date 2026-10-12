# Deploy AidCare's backend on Brimble

Two Brimble **web services** run pre-built Docker images from GitHub's private container registry:

| Project | Image | Size | Public? |
|---|---|---|---|
| `aidcare-engine` | `ghcr.io/pidoxy/aidcare-engine:latest` | 1 vCPU, 1 GB | Its brimble.app URL exists, but every request needs the engine key; the API calls it on the private network |
| `aidcare-api` | `ghcr.io/pidoxy/aidcare-api:latest` | 1 vCPU, 1 GB | Yes, `api.aidcare.pidoxy.com` |

Neon stays the database. Uploaded documents go to a private Brimble bucket (S3-compatible). **Region: Germany** (Neon is in
Frankfurt; every API request talks to the database, so keep them close).

Estimated cost is about **$7–8 a month**: Hacker plan $3, plus 2 × (1 vCPU at $1 and 1 GB at $1), plus a little bandwidth and
storage. Set a spending limit in Billing.

## 0. Once, on your Mac

```bash
gh auth refresh -h github.com -s write:packages,read:packages
```
```bash
bash deploy/brimble/build-push.sh
```
```bash
bash deploy/brimble/migrate.sh
```

## 1. Brimble account

Sign up at brimble.io, choose the **Hacker** plan (web services need a paid plan), add a card, and set a spending limit.

## 2. Bucket for documents

Object storage → **New bucket** `aidcare-documents` (private, Germany) → Credentials → **New credential**, role **Editor**.
Copy the access key id and secret straight into the API's variables (step 4). The secret is shown only once.

## 3. Engine project

New project → **Docker image** → `ghcr.io/pidoxy/aidcare-engine:latest`.
Registry credentials: username `pidoxy`, token = a GitHub token with `read:packages` (github.com/settings/tokens → classic → `read:packages` only).
Service type **Web service**, region **Germany**, **1 vCPU / 1 GB**, health check path `/health`.

| Variable | Value |
|---|---|
| `ENV` | `production` |
| `PROVIDER_MODE` | `real` |
| `LLM_PROVIDER_ORDER` | `openai` |
| `ENGINE_INTERNAL_KEY` | a long random string; create one with `openssl rand -base64 48`; **the same value goes on the API** |
| `OPENAI_API_KEY` | your OpenAI key (secret) |

## 4. API project

New project → **Docker image** → `ghcr.io/pidoxy/aidcare-api:latest`, same registry credentials, **Web service**, **Germany**,
**1 vCPU / 1 GB**, health check path `/health`.

| Variable | Value |
|---|---|
| `NODE_ENV` | `production` |
| `ENGINE_URL` | `http://aidcare-engine.service.brimble.internal:{{@aidcare-engine.SERVICE_PORT}}` (use the engine's real slug from its dashboard URL) |
| `ENGINE_INTERNAL_KEY` | same value as the engine |
| `DATABASE_URL` | the Neon **pooled** url (the `DATABASE_URL` line in `.secrets/neon.env`) |
| `SESSION_SECRET` | another `openssl rand -base64 48` |
| `APP_BASE_URL` | `https://aidcare.pidoxy.com` |
| `CORS_ORIGIN` | `https://aidcare.pidoxy.com` |
| `STORAGE_DRIVER` | `s3` |
| `STORAGE_ENDPOINT` | the bucket's endpoint (bucket page) |
| `STORAGE_REGION` | the bucket's region (bucket page) |
| `STORAGE_BUCKET` | `aidcare-documents` |
| `STORAGE_FORCE_PATH_STYLE` | `true` |
| `STORAGE_KEY_ID` / `STORAGE_SECRET` | the Editor credential from step 2 |
| `RATE_LIMIT_ENABLED` | `true` |
| `PUBLIC_TRIAGE_DAILY_CAP` | `500` |
| `ORG_DAILY_AI_TURNS` | `1000` |
| `EMAIL_DRIVER` | `console` until Resend is ready; then `smtp` with `EMAIL_HOST=smtp.resend.com`, `EMAIL_PORT=587`, `EMAIL_USERNAME=resend`, `EMAIL_PASSWORD=<Resend key>`, `EMAIL_FROM=AidCare <no-reply@aidcare.pidoxy.com>` |
| `VATAR_SECRET`, `VATAR_WEBHOOK_SECRET` | from the Lagos Life developer dashboard, when you have them |

Domains → add `api.aidcare.pidoxy.com` and copy the DNS record it shows. It goes on Vercel, where pidoxy.com's DNS lives
(`vercel dns add pidoxy.com api.aidcare CNAME <target>`).

## 5. Check

```bash
curl -fsS https://api.aidcare.pidoxy.com/health && curl -fsS https://api.aidcare.pidoxy.com/ready
```
`/ready` reports `"db":"ok","engine":"ok"` when the API reaches both Neon and the engine over the private network.

## Updating

Commit, then `bash deploy/brimble/build-push.sh`, run `deploy/brimble/migrate.sh` if there are new migrations, and click
**Redeploy** on both projects (they pull `:latest`).
