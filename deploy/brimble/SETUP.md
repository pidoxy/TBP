# AidCare's backend on Brimble

**Status 2026-10-12: deployed and live** at https://api.aidcare.pidoxy.com (`/ready` → database ok, engine ok).

| Project | Built from | Size | Address |
|---|---|---|---|
| `aidcare-api` | GitHub `pidoxy/Engine`, branch `core/2.0`, `Dockerfile.api` | 0.5 vCPU, 1 GB, Germany | `api.aidcare.pidoxy.com` (CNAME → `gateway.brimble.app` on Vercel DNS) |
| `aidcare-engine` | private GitHub repo `pidoxy/aidcare-engine-kb` (engine code, red-flag files, **pre-built** knowledge index) | 0.5 vCPU, 1 GB, Germany | `aidcare-engine.brimble.app` |

Neon stays the database. Documents go to the private bucket `aidcare-documents` (Frankfurt). About **$7–8 a month** on the
Hacker plan ($3, plus $1 per vCPU-month and $1 per GB-month).

## Why it looks like this (Hacker plan limits found the hard way)

- **No pre-built Docker images.** "Deploy Docker image" is locked on Hacker (the API answers `402 PLAN_UPGRADE_REQUIRED`), so both services
  build from GitHub.
- **The engine cannot build from the monorepo**: it needs the Standing Orders texts, which are not in git. `sync-engine-repo.sh` builds
  the index locally and publishes engine + index to the **private** repo `aidcare-engine-kb`.
- **No private network between services.** Hacker runs services outside Brimble's cluster scheduler, so the API cannot reach
  `*.brimble.internal`. The engine therefore has a public HTTPS address, protected by a signed-request check (HMAC with
  `ENGINE_INTERNAL_KEY`; real endpoints answer `401` without it, `/docs` is off). Moving to the Developer plan would allow a private engine.
- **Only a root Dockerfile is accepted**: `Dockerfile.api` is a copy of `services/api/Dockerfile` (a test keeps them in sync).
- **Variables apply on the next deploy**: after changing one, redeploy that project.
- **Every push to `core/2.0` redeploys the API** (auto-deploy).
- Brimble's API sits behind Cloudflare, which rejects Python's default user agent: scripts send their own.

## Files

| | |
|---|---|
| `setup.py` | creates the bucket, both projects, their variables and the domain (`--apply`); safe to re-run |
| `set-email.py` | sets Resend SMTP on the API and redeploys (needs `RESEND_API_KEY` in `.secrets/brimble.env`) |
| `sync-engine-repo.sh` | rebuilds the index and pushes the engine repo; Brimble redeploys the engine from it |
| `migrate.sh` | applies database migrations to Neon (run before deploying a new schema) |
| `build-push.sh`, `engine-repo/` | the Docker-image route (needs a higher plan), and the engine repo's Dockerfile |

Secrets live in git-ignored `.secrets/brimble.env` (`BRIMBLE_API_KEY`, `RESEND_API_KEY`) and are sent straight to Brimble; nothing is printed.

## Updating

- **API code:** push to `core/2.0`; Brimble rebuilds. Run `migrate.sh` first if the schema changed.
- **Engine, red-flag files or knowledge index:** `bash deploy/brimble/sync-engine-repo.sh`, then redeploy `aidcare-engine`.
- **A variable:** change it in the dashboard (or via the API), then redeploy that project.
- **Check:** `curl -fsS https://api.aidcare.pidoxy.com/ready`.
