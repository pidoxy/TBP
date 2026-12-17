# 15 — Design Brief (whole application)

> **2026-12-16:** the visual rules here (brand colour, urgency palette) are superseded by the owner's Figma file; see the change history in `13-decision-log.md`.

**Audience:** a product designer (or an AI design tool) producing the full AidCare Core design system and screens.
**Status:** v1, 2026-10-09. Grounded in what is built (`apps/web`) and what [01-PRD](01-PRD.md) still requires. Where a screen is *Built* the designer should improve it, not reinvent its behaviour; where it is *To design* nothing exists yet.

---

## 1. What you are designing

AidCare helps Nigerian community health workers (CHWs) decide **how urgently a patient needs care and where to send them**, following the National Standing Orders. It is decision support, never a diagnosis. The same product also serves clinicians (second opinion, citations), org admins (team, audit) and — later — the public (no account).

**The one thing the design must get right:** in a stressful, noisy, low-connectivity moment, a tired person with one free hand must understand *"how urgent is this, and where do I go?"* in under two seconds — in their own language — and never be misled about it.

## 2. Users and their reality

| Persona | Device and context | Design consequence |
|---|---|---|
| **CHW / CHEW / CHO** (primary) | Mid/low Android phone, 360 px wide, sunlight, patchy 2G/3G, often hands-busy, may read English slowly, speaks Hausa/Yorùbá/Igbo/Pidgin, often **mixes languages** | Big targets, one decision per screen, voice first, icon + words, offline-tolerant, no dense tables |
| **Clinician** | Phone or laptop, time-poor | Dense but scannable, citations visible, fast review actions |
| **Org admin** | Laptop | Conventional admin patterns, clear audit trail |
| **Public user** (later) | Shared/cheap phone, may be low-literacy | Grade-6 words, three levels only, emergency call button, no sign-in |
| **Clinical governor** (internal, later) | Laptop | Queue of flagged outputs, side-by-side correction |

## 3. Design principles (in priority order)

1. **Safety before beauty.** Urgency is shown by *shape + icon + words + colour*, never colour alone. Emergency text is never collapsed, never smaller than body text, never behind a tap.
2. **Never overstate certainty.** Every AI result carries "AI draft — not yet reviewed" until a clinician accepts it. No face, mascot or voice that implies a doctor.
3. **One question, one decision per screen** for CHWs and the public. Progressive disclosure for clinicians.
4. **Voice is a first-class input and output**, not an add-on. Recording, transcript review, and "Listen" must be as prominent as typing.
5. **Language is designed, not translated.** Every layout must survive 40 % longer text, tone marks and under-dots (ẹ ọ ṣ ị ụ ń), and mixed-language content on the same screen.
6. **Calm, trustworthy, local.** Clinical green/teal, warm neutrals, real Nigerian context in illustration and photography; avoid stock Western medical imagery.
7. **Works when things fail.** Every screen has loading, empty, error, offline and "AI unavailable" states designed — not left to defaults.

## 4. Visual foundations (current → proposed)

**Current implementation** (Tailwind v4): primary emerald-800 `#065f46`, neutrals slate, urgency green/amber/red, system sans-serif, 44 px minimum targets, focus ring emerald-600.

Deliver as design tokens (colour, type, spacing, radius, elevation, motion) that map 1:1 to CSS variables / Tailwind theme:

- **Brand colour:** keep the clinical-green family unless research says otherwise; deliver light and dark modes.
- **Urgency palette (semantic, fixed meaning):** `ROUTINE`/`MONITOR` = green ✔ "Lower urgency"; `REFER` = amber ▲ "See a health worker soon"; `URGENT`/`EMERGENCY` = red ⚠ "Act now". Each needs text/background pairs meeting **WCAG AA (4.5:1)**, a high-contrast variant for sunlight, and a greyscale-safe variant (icon and label carry the meaning).
- **Typography:** one humane sans with **full Latin Extended Additional + combining diacritics** (test: "Ẹ̀rọ ìgbàlódé ń ṣiṣẹ́ — ọmọ ọ̀rẹ́ ọba, Ụlọ ọgwụ, Hausa ɓ ɗ ƙ"). Body ≥ 16 px; result headline ≥ 22 px; line-height ≥ 1.5. No light weights below 400.
- **Iconography:** simple, outlined, culturally neutral; every icon paired with a text label in CHW flows. Needed set: breathing, chest, bleeding, fever, seizure, pregnancy, child, elderly, referral/hospital, clinic, home, microphone, speaker, play/stop, document, camera, PDF, WhatsApp, offline, sync, warning, check.
- **Motion:** minimal; honour `prefers-reduced-motion`; recording pulse and loading spinner only. Nothing autoplays — including audio.

## 5. Component inventory (design each with all states)

Built in `components/core/`: Button (primary/secondary/ghost/danger, loading), Field/Input/Textarea/Select (error, hint), Badge (tones), Alert (info/warning/error), Spinner, Modal, **AppShell** (header, nav, language switcher, draft-translation banner, footer disclaimer), **AuthLayout**, **PatientForm**, **TriageResult**, **ClinicalResult**, **ReviewBar** (accept/dismiss/report), **GuidedStep** (big one-tap answers), **VoiceInput** (record/stop/cancel, timer, upload), **SpeakButton** (Listen/Stop), **ReportActions** (PDF/copy/WhatsApp), **LanguageSwitcher**.

Still to design: Toast/status, Empty state, Skeleton, Tabs, Table (admin), Pagination ("Load more"), Date picker (DOB, mobile-first), Confirm dialog, Offline/sync indicator, Install-PWA prompt, Consent sheet, Cookie/analytics consent, Phone/emergency call button, Stepper/progress, Avatar/initials, Print stylesheet, Share sheet.

Every component: default, hover, focus-visible, active, disabled, loading, error; touch target ≥ 44 px; light/dark; LTR only; screen-reader name and role annotated.

## 6. Screens

### 6.1 Built (improve, keep behaviour)
| Route | Purpose | Key design notes |
|---|---|---|
| `/login`, `/signup`, `/forgot-password`, `/reset-password`, `/verify-email`, `/accept-invite` | Account lifecycle | One column, large fields, password hint, clear error and lockout messaging, language switcher visible before sign-in |
| `/app` | Patient list, search, New patient | Search first; recent consultations hint; empty state teaches the first action |
| `/app/patients/[id]` | Patient record: background, allergies, documents, consultations, **Start triage / clinical support** (modal with language choice) | Allergies must be visually unmissable; document OCR status chips (queued/reading/ready/no text/failed) |
| `/app/consultations` | Queue/list with status filters (active/escalated/completed), mine vs all | Escalated cases for clinicians need top billing |
| `/app/consultations/[id]` | **The core screen.** Chat-style thread, guided questions, results, voice, Listen, reports, language selector, escalate/end, live presence | See §7 — most design effort goes here |
| `/admin/users` | Team, invite by email + role, pending invites, revoke | Role explained in plain words |
| `/admin/audit` | Append-only audit log with filter | Dense table, never editable, export later |

### 6.2 To design
1. **Landing / marketing** (`/`): what AidCare is, who it is for, honest limits ("decision support, not diagnosis"), CTAs *Try triage* / *Sign up*, trust section (standing orders source, review status), consent-gated analytics banner.
2. **Public triage** (`/triage`, WP-39): disclaimer acknowledgement → language or **Mixed (auto)** → speak/type → one question at a time → result as **three levels only** (Emergency / Urgent / Monitor) + one sentence + ≤ 3 steps + **call-emergency button**. Golden path ≤ 60 s, Grade-6 text, print/share text result.
3. **Offline & PWA:** install prompt, offline app shell, static emergency guidance in all five languages (no AI), capture queue with per-item sync state (waiting / syncing / done / conflict).
4. **Reviewer queue** (clinical governor): flagged outputs, reason, original input, AI output, correction field, "add to eval set".
5. **Onboarding / first-run:** org setup checklist (invite team, add patient, try a triage), consent explanation for patient data use and audio retention.
6. **Consent sheet** for patient data use and audio retention (plain-language, localised, recorded with time).
7. **Programme dashboard** (P2): de-identified aggregates only; no patient-level data.
8. **System pages:** 404, 403, session expired, maintenance, AI-unavailable, browser-unsupported.
9. **Emails and print:** verification, invite, password reset (plain, mobile-first); PDF consultation report and one-page **referral note** (print + WhatsApp-pasteable text).

## 7. The core consultation screen — behaviours to design explicitly

- **Thread:** user bubbles (right), system cards (left). Voice messages show "🎤 Spoken, transcribed by *provider* · *latency*" and a "backup service used" note.
- **Guided question card** (above composer): the engine's next question, large; quick answers appear when the question is yes/no (Yes / No / Not sure), duration (Since today / 1–2 days / 3–6 days / A week or more) or severity (Mild / Moderate / Severe); otherwise "type or speak".
- **Result card, by urgency:**
  - *Emergency / Urgent (red):* emergency instruction block first (static, local language + English), then **"➜ Go to: <destination>"** (Home / Primary health centre / General or district hospital / Specialist hospital), warning signs (chips), what to do (numbered, max ~3 visible), source, **Listen**, review bar.
  - *Refer (amber):* destination + steps + "See a health worker soon".
  - *Monitor / Routine (green):* steps + "when to come back"; no destination line.
  - *No matching standing order:* explicit message; never an empty card; never below Refer.
  - A small "⚑ Urgency raised by safety rules" tag when the rules overrode the AI.
- **Composer:** Speak button above the text box; after recording, the transcript drops into the box with "Check the text and fix mistakes before sending"; Notes-for-assistant disclosure; Send. The composer is sticky but must **never cover the newest result** on a 360 × 640 screen (current known issue: scroll position leaves the result under the composer).
- **Listen:** one reply plays at a time; shows Preparing → Stop; errors inline; never autoplays.
- **Reports:** Download PDF, Copy referral note, Share on WhatsApp — visible but secondary to the result.
- **States:** AI thinking (calm, with elapsed hint after 8 s), AI unavailable (rules-only fallback explained, retry), connection lost ("Reconnecting…"), message failed (retry in place), consultation ended (read-only), escalated (clinicians notified).
- **Clinician view of the same thread:** conditions, investigations, medication *information* (never doses), alerts, each with a source chip; one-tap Accept / Dismiss with optional note.

## 8. Language and content design

- Languages: English, Hausa, Yorùbá, Igbo, Nigerian Pidgin, plus **Mixed (auto)**. All UI strings are keyed (`strings.*`); designers receive the English catalogue ( `apps/web/lib/strings.en.ts` ) as the source of copy.
- **Non-English UI is currently machine-drafted.** Design a visible, non-alarming "Draft translation — not yet checked by a native speaker" treatment (exists as a thin banner) and a reviewer-friendly mode that shows the key beside the string.
- Tone: plain, kind, direct; Grade-6 for CHW and public; no jargon without a gloss; never blame the patient; never promise outcomes.
- Allow 40 % expansion; no text in images; numerals and units always shown in a form the local audience reads (e.g. "3 days", not "3d").
- Right-to-left is **not** required.
- Safety copy (emergency instruction, "go to the nearest facility", self-harm support line) is **static, reviewed text** — design a distinct "official guidance" style so it never looks like AI chat output.

## 9. Accessibility and inclusion (WCAG 2.1 AA minimum)

Contrast AA in both themes and a sunlight high-contrast mode; touch targets ≥ 44 px; visible focus; labelled audio controls and live-region announcements for results and errors; full keyboard operation; zoom to 200 % without loss; captions/transcripts for all audio; reduced-motion respected; test with TalkBack on Android. Low literacy: icon + label pairs, read-aloud on every result, minimal reading load. Colour-vision safe: urgency never by colour alone.

## 10. Privacy and trust cues to design in

Patient data minimisation on screen (show only what the task needs; allergies prominent, phone/address on demand); consent status visible on the patient record; "Audio is deleted after transcription unless consent was recorded"; clear sign-out and idle-timeout warning; audit log accessible to admins; no health content in analytics. Provide a **data-use explainer** in plain language for patients and CHWs.

## 11. Responsive and platform

Design mobile-first at **360 × 640**, then 768 and 1280. Android Chrome (current−2) and iOS Safari 16+. Slow-network target: first useful paint on the consultation screen ≤ 300 KB gz JS; design skeletons so content never jumps. PWA installable; app-like on phones.

## 12. Out of scope for design (do not draw)

Dosing tables or prescribing UIs; anything that states a diagnosis; ambient-listening capture and Copilot Tier-2 clinical UI (separate tier, parked); billing; native apps.

## 13. Deliverables

1. **Research plan and findings:** 8–10 contextual interviews/usability sessions with CHWs and 3–4 clinicians in at least two languages; sunlight and noise tests on a low-end Android.
2. **Design system** in Figma (or equivalent): tokens, components with every state, light/dark, urgency system, icon set, illustration style, content guidelines per language.
3. **Flow maps and annotated prototypes** for J1–J8 in [01-PRD §4.2](01-PRD.md): org setup, CHW triage (typed and voice, EN and a non-English language), mixed-language voice, clinician takeover, patient documents, public triage, offline visit, governance.
4. **All screens in §6** at 360 / 768 / 1280 with states: loading, empty, error, offline, AI-unavailable, long-text (Hausa/Yorùbá/Igbo), diacritic stress test.
5. **Specs for developers:** spacing/typography scale, Tailwind token mapping, accessibility annotations (roles, names, focus order), motion specs.
6. **Print/PDF layouts** for the consultation report and referral note; **email templates**.
7. **Usability test report** on the redesigned core screen with task success and time-to-understanding-of-urgency (target ≤ 2 s from result appearing).

## 14. Acceptance criteria

- In a 5-second test, ≥ 90 % of CHW participants correctly state urgency and where to go from the result card, in their own language.
- Urgency remains identifiable in greyscale and by screen reader alone.
- No screen requires colour, hearing, or fine motor precision as the only means to proceed.
- All text in every screen fits at 360 px with the longest language and 200 % zoom.
- Designers and developers can build every screen from tokens and components without ad-hoc values.

## 15. Using Claude Design

The ready-to-run package (master prompt, six round prompts, captioned screenshots of the current app, sample PDF/referral note, known issues) is in [`design/README.md`](design/README.md). Attach this brief plus `design/screenshots/*` and follow the rounds.

## 16. Prompt block for an AI design tool

> Design the full UI for **AidCare**, a mobile-first clinical decision-support app for Nigerian community health workers. Primary device: low-end Android, 360 × 640, sunlight, patchy connectivity. Languages: English, Hausa, Yorùbá, Igbo, Nigerian Pidgin and mixed-language input — layouts must handle 40 % longer text and diacritics (ẹ ọ ṣ ị ụ ń ɓ ɗ ƙ). Style: calm clinical green (#065f46 family), warm neutrals, high contrast, large targets (≥ 44 px), icon + label everywhere, no colour-only meaning. Core screen: a chat-style consultation with a **guided one-question card** (big Yes/No/duration answers), a **Speak** button with an editable transcript, and a **result card** that shows urgency (icon + word + colour: green Lower urgency / amber See a health worker soon / red Act now), an official-guidance emergency block, "➜ Go to: <facility level>", warning-sign chips, up to three numbered actions, a source line, **Listen** (read aloud, never autoplay), and an "AI draft — not yet reviewed" badge with clinician Accept/Dismiss. Also design: patient list/record, consultation queue, team admin, audit log, landing page, public triage (3 levels, emergency call button), offline/sync states, consent sheet, PDF referral note, and system/error pages. Provide light and dark themes, all component states, and annotate accessibility (WCAG 2.1 AA). Do **not** design dosing, diagnosis statements, or any look that implies a human doctor.
