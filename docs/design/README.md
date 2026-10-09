# Design pack for Claude Design

Everything needed to produce the AidCare UI mockups in **Claude Design** (the design canvas on claude.ai). Captured 2026-10-09 from the running app (demo data only, no real patients).

## How to run it

1. Open Claude Design (new canvas). If you have a design system, attach it; otherwise round 1 below creates one.
2. Attach: [`../15-design-brief.md`](../15-design-brief.md) and **all images in `screenshots/`** (they are the *current* UI — a baseline to improve, not a style to copy), plus `samples/pdf-report-page1.png`.
3. Paste the **Master prompt** below, then work **one round at a time** (round prompts below). Review each round before the next.
4. Export the tokens and component specs from round 1 back to the repo (`apps/web/styles`, Tailwind theme) and hand the rest to the developer.

## Master prompt (paste first)

> You are designing **AidCare**, a mobile-first clinical decision-support app for Nigerian community health workers (CHWs), with clinician and admin views and a future public no-account triage. Read the attached design brief fully; the screenshots show the current UI, which works but needs a real design system. Primary device: low-end Android, 360 × 640, bright sun, patchy data, one free hand. Languages: English, Hausa, Yorùbá, Igbo, Nigerian Pidgin and mixed-language input — every layout must survive 40 % longer text and diacritics (ẹ ọ ṣ ị ụ ń ɓ ɗ ƙ). Safety rules for the design: urgency is always shown by icon + words + colour (never colour alone); emergency guidance is official static text, visually distinct from AI text, never collapsed; every AI result says "AI draft — not yet reviewed" until a clinician accepts it; nothing autoplays (audio included); no dosing, no diagnosis wording, nothing that implies a human doctor. Keep the clinical-green identity (current primary #065f46) unless you can justify a better one for sunlight legibility. Produce light and dark themes, all component states (default, focus, active, disabled, loading, error), and annotate accessibility (WCAG 2.1 AA). Work in rounds and ask before moving on.

## Round prompts

**Round 1 — Foundations.** "Create the design system: colour tokens (brand, neutrals, the three urgency colours with AA text/background pairs, a high-contrast sunlight variant and a greyscale-safe check), type scale (test string: *Ẹ̀rọ ìgbàlódé ń ṣiṣẹ́ — ọmọ ọ̀rẹ́ ọba, Ụlọ ọgwụ, Hausa ɓ ɗ ƙ*), spacing, radius, elevation, motion, and the icon set from section 4 of the brief. Show every component in section 5 with all states, light and dark."

**Round 2 — Core consultation screen (360 × 640 first).** "Redesign the consultation screen from screenshots 04, 05, 07, 08, 09, 12. Fix the known issues listed below. Show: empty thread, guided question card with each quick-answer type, voice recording → editable transcript, AI thinking, and result cards for Emergency/Urgent, Refer, Monitor/Routine and *No matching standing order*, each with the destination line, warning chips, three numbered actions, source line, Listen (idle / preparing / playing / error) and the review bar. Then the clinician version (conditions, investigations, alerts with source chips, Accept/Dismiss) and the failure states (AI unavailable, reconnecting, message failed, ended, escalated)."

**Round 3 — Rest of the existing app.** "Redesign login/signup/reset/verify/invite (01), patient list (02), patient record (03), consultation list (06 — add urgency at a glance), team (13) and audit log (14) for 360, 768 and 1280. Include the language switcher and the draft-translation treatment (10)."

**Round 4 — New surfaces.** "Design: landing page (replace 15 and align with the app's identity), public triage (3 levels, emergency call button, ≤ 60 s golden path), offline/PWA states and sync queue, consent sheet, onboarding checklist, reviewer queue, programme dashboard (de-identified), system/error pages."

**Round 5 — Print and email.** "Design the PDF consultation report and one-page referral note (see `samples/`), plus verification / invite / password-reset emails."

**Round 6 — Stress tests.** "Re-render the core screen and patient record in Hausa, Yorùbá, Igbo and Pidgin with the longest strings, at 200 % zoom, in greyscale, and in dark mode; list anything that breaks."

## Screenshot index (what each shows, and what to improve)

| File | Shows | Notes for the designer |
|---|---|---|
| `01-mobile-login` | Sign in, 375 px | Plain; language switcher floats top-right; logo is just text |
| `02-mobile-patients-list` | Patients, search, "New patient", last-visit badge | Header wastes space: language select and Sign out sit on their own rows |
| `03-mobile-patient-record` | Patient card: allergies, history, meds; consultations; documents | Allergies should be unmissable (safety); "Start triage" is the primary action |
| `04`, `05-mobile-consultation-urgent-*` | Urgent result on a phone (top / actions) | **Composer + header leave about half the screen for the result**; result card is long; Listen/review are below the fold |
| `06-mobile-consultations-list` | Queue with status filter chips | No urgency or last-message preview; filter chips overflow |
| `07-desktop-guided-checkup` | One-question card with quick answers | Good pattern — keep, refine hierarchy |
| `08-desktop-result-monitor-listen` | Monitor result: steps, source, Listen, review state | No destination line for Monitor by design |
| `09-desktop-mixed-language-urgent-referral` | Pidgin + Hausa + English input → Urgent, emergency block, destination, safety-rule tag | The emergency block must look like **official guidance**, not chat text |
| `10-desktop-hausa-ui-draft-banner` | UI in Hausa with draft banner | Banner is thin; needs a clearer but calm treatment |
| `11-desktop-mic-blocked-fallback` | Microphone blocked message | Needs a proper permission-help state |
| `12-desktop-voice-message-caption` | Voice message with "transcribed by" caption | Caption is tiny; consider a transcript-confidence/edit affordance |
| `13-desktop-admin-team`, `14-desktop-admin-audit` | Team table + invite; audit table | Audit "Details" shows raw JSON; roles need plain-language help |
| `15-desktop-landing-legacy` | Old marketing page | Uses an unrelated blue/indigo style and a placeholder video — redesign to match the app |
| `samples/pdf-report-page1.png`, `report.pdf`, `referral-note.txt` | Current PDF and WhatsApp-ready note | Plain; needs hierarchy, urgency badge, logo, facility header |

## Known issues to fix in the redesign

1. Mobile header is cramped (brand, language select, Sign out and tabs on four rows).
2. Sticky composer plus header consume ~40–50 % of a 640 px screen and can hide the newest result.
3. Result card is long on phones: put urgency + destination + first action in the first screen; fold the rest.
4. Consultation list does not show urgency or who is waiting.
5. Landing page is visually unrelated to the app.
6. Audit details are raw JSON.
7. Draft-translation notice is easy to miss on mobile and tiny on desktop.
8. (Fixed in code, 2026-10-09) the patient record briefly said "No consultations yet" while loading.

## What not to design

Dosing tables, diagnosis statements, ambient-listening/Copilot UI, billing, native apps (see brief §12).
