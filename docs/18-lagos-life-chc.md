# 18 — Community Health Centre in Lagos Life

**Status 2026-10-12: Stage 1 built and tested locally, in demo mode.** Connecting to Lagos Life needs the owner's Vatar developer
keys and a Vercel deploy (the game server runs as Vercel functions; no separate backend).

## What it is

Lagos Life (Vatar) is a Nigerian life-simulation game played in the browser. Its developer platform lets outside games run inside
the game's own "Games" app. AidCare's game is the **Community Health Centre**: the level of care the game is missing between the
chemist and the General Hospital, run by AidCare's community health worker agent. It is phone-first, text only, and every patient is
fictional.

- **Ask the health worker (practice desk):** the player types a short concern. The text stays in the page (it is not sent anywhere
  or stored) and is matched locally to the closest *fictional training case* to practise. It never shows an outcome for the typed
  text: it shows an emergency notice (112) when the text contains a danger sign from the same reviewed red-flag lexicon the real
  safety layer uses, in every language, or when the closest case is an emergency, and it always points to the real symptom check
  (aidcare.pidoxy.com/triage) for a real person. Logic and tests: `apps/web/lib/chc/talk.ts`, `test/chc-talk.test.ts`.
- **Someone is sick (Desk 1):** the player brings in their avatar, or someone they know, describes the illness in English, Pidgin,
  Hausa, Yorùbá or Igbo, guesses where to go, and gets the answer: Act now, Health centre today, or Home care. The answer shows the
  reviewed phrase-bank sentence in their language, where to go, what the health worker does, the danger sign to learn, and the
  Standing Orders row.
- **Work a shift:** timed patients (25 s each), three choices, points for speed and streaks, and Vatar's leaderboard.
- **Health Officer course (₦200, one-off):** the senior shift (15 s, double points) and a badge. The guidance itself is never paid.

## How it works

| Part | Where |
|---|---|
| Case bank: 25 cases, each citing one CHEW National Standing Orders (2024) row; outcomes must match the row's judgement (Severe → Act now, Moderate → Health centre, Mild → Home care) | `scripts/chc/cases_source.py` → `scripts/chc/build_cases.py` → `packages/i18n/chc/cases.json` |
| Agreement with the real safety layer: Act-now statements raise an urgent red flag (English and Pidgin); no mild case raises one in any language; Hausa/Yorùbá/Igbo misses are listed as known gaps | `services/engine/tests/safety/test_chc_cases.py` |
| Game page with the practice desk, SDK wrapper and demo fallback | `apps/web/pages/chc.tsx`, `apps/web/lib/chc/*` |
| Framing: `/chc` alone may be framed, only by the Lagos Life addresses, and may load Vatar's SDK | `apps/web/next.config.mjs` |
| Server: session check, purchase check and delivery, webhook, anonymous counts. It runs as **Vercel functions** next to the page, so the game needs no separate backend; it talks to Neon over its serverless driver | `apps/web/lib/chc/server.ts` (handlers), `store-neon.ts`, `pages/api/chc/*`; tables `chc_entitlements`, `chc_case_stats` |

No doses appear in the game; the "what the health worker does" lines follow each row's action without medicines or amounts.

## Testing with real players

Players in live or test mode send anonymous counts per case, language and desk: plays, correct answers, and "does this sound
right?" ratings for the drafted translations. There are no player ids, and nothing is sent in demo mode. `GET /api/chc/stats`
returns the totals. This measures understanding and language quality, not clinical accuracy.

Building the case bank exposed one real gap in the live app: the English phrase "hard to wake" did not trigger the unconscious red
flag. It now does.

## Connecting it (owner)

1. At lagoslife.app/developers, create a developer draft: game name, `https://aidcare.pidoxy.com/chc`, contact email, and
   optionally the webhook `https://aidcare.pidoxy.com/api/chc/webhook`. Accept the Developer Agreement.
2. Put the database url and the Vatar test secrets on the Vercel project (never in the page's code):
   `grep '^DATABASE_URL=' .secrets/neon.env | cut -d= -f2- | tr -d '"\n' | vercel env add DATABASE_URL production`, then
   `vercel env add VATAR_SECRET production` and `vercel env add VATAR_WEBHOOK_SECRET production` (each asks for the value).
3. In the dashboard, create the product `health_officer_course` at ₦200 (one-off).
4. Deploy the web app (`vercel --prod`), then play in the Vatar sandbox until the integration checklist is ticked. The game does
   not need the separate API.
5. Submit with the listing in `promo/lagos-life/listing.md`.

## Not in Stage 1

Live AI symptom checks inside the game, the in-world centre building, and the "Community Health" career all need Vatar's agreement,
plus a data agreement before any real health text is sent to AidCare servers. See the brief at
https://claude.ai/artifact/XmdQKWzQFbypt4sW6WLA5A.
