# Lagos Life listing: AidCare Community Health Centre

Paste these into the Vatar developer dashboard (lagoslife.app/developers/dashboard) when submitting for review.

| Field | Value |
|---|---|
| Game name | AidCare Community Health Centre |
| Studio | AidCare |
| HTTPS address | `https://aidcare.pidoxy.com/chc` |
| Webhook (optional) | `https://aidcare.pidoxy.com/api/chc/webhook` |
| Category | Education / Simulation |
| Multiplayer | No (first version) |
| Icon | `icon-512.png` (512 × 512 PNG) |
| Screenshots | `screenshot-1-home.png`, `screenshot-2-visit.png`, `screenshot-3-result.png`, `screenshot-4-shift.png` (375 × 812, 2×) |

## Short description (120 characters max)

> Can you spot an emergency? Triage fictional patients by Nigeria's Standing Orders, in Pidgin, Hausa, Yorùbá & Igbo.

(115 characters)

## Long description

> The AidCare Community Health Centre is Lagos's missing step between the chemist and the General Hospital.
>
> **Ask the health worker:** type what is wrong in a few words and find the closest fictional training case to practise. Nothing you type leaves the page. If your words include a danger sign, the game tells you to call 112, and it always points to real triage for a real person.
>
> **Someone is sick:** bring in your avatar, or anyone you know in Lagos, and describe what is wrong in English, Pidgin, Hausa, Yorùbá or Igbo. The community health worker checks them, asks what you think, then tells you: home care, the health centre today, or "Act now: go to the hospital". Every answer comes from Nigeria's National Standing Orders for community health workers, and shows the exact row it comes from.
>
> **Work a shift:** be the health officer. Patients arrive one after another with 25 seconds each. Decide Act now, Health centre today or Home care, and score points for speed and streaks. Climb the leaderboard and learn the danger signs that save real lives: fever with vomiting everything, a stiff neck, chest pain spreading to the arm, bleeding in pregnancy, a snake bite.
>
> **Health Officer course (₦200):** the senior shift (15 seconds a patient, double points, every case, including pregnancy and child emergencies) and your Health Officer badge. All the health guidance stays free for everyone.
>
> All patients are fictional and nothing about you is collected. This is learning, not medical advice. If you are unwell in real life, visit a health facility, or call 112 in an emergency.

## Product (create in the dashboard)

| Product id | Name | Price | Type | What it gives |
|---|---|---|---|---|
| `health_officer_course` | Health Officer course | ₦200 | One-off | The senior shift and the Health Officer badge |

## How the review checklist is met

| Vatar check | How |
|---|---|
| SDK init, test purchase, server verifies, marks delivered | `apps/web/lib/chc/vatar.ts` with `apps/web/lib/chc/server.ts` (`/api/chc/claim` re-checks with `GET /purchases/{id}`, then `POST …/deliver`); the webhook is signature-checked |
| Loads inside the frame | `/chc` sends `frame-ancestors` for the five Lagos Life addresses (apps/web/next.config.mjs); every other page stays unframable |
| Phone first, 375 × 812, touch | Single column, buttons at least 44 px tall, no hover-only controls (e2e/chc.spec.ts runs at 375 × 812) |
| onPause / onResume | The shift timer stops while paused; the game has no sound |
| Honest products | One ₦200 one-off item, no timers or tricks; the guidance itself is free |
| No outside payments, logins or personal data | Payments only through `Vatar.purchase`; no accounts or cookies; only the per-game pseudonym and display name are used; patients are fictional; text typed on the practice desk stays in the page (not sent or stored) |
| No gambling | No stakes or prizes |
