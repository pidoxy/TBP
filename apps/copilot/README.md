# AidCare Copilot (Tier 2, parked)

A Next.js demo for doctors: live scribe, SOAP notes, shift list, handover and wellbeing stats. It is a separate product tier
and is **not** part of AidCare Core. See [docs/12-copilot-tier.md](../../docs/12-copilot-tier.md).

- **Not a workspace.** The root `package.json` lists `apps/web` only, so `npm ci`, `turbo build`, Core CI and Core deploys
  never install or build this app. It keeps its own `package-lock.json`.
- **Own auth.** It has its own demo login and talks to the legacy Railway backend (`vercel.json`). It does not yet use the
  Core API or Core auth (WP-T2-02 onwards).
- **Deploy.** Linked to the Vercel project `aidcare-copilot` from this folder (`.vercel/`, not committed). If that project
  deploys from git, its Root Directory must be `apps/copilot` (it was `aidcare-copilot` before 2026-11-26).

## Run locally

```bash
cd apps/copilot
npm install
npm run dev
```
