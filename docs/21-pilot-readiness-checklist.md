# 21 — Pilot-Readiness Checklist

**Status:** Live tracking doc. This is the single gate that must be **all-true before any pilot with real patient data**. It operationalises [08 §10](08-safety-privacy-governance.md) and adds the current, honest status of each item for the **CHW-only** pilot ([19 DPIA](19-dpia.md)). Sections A–E were written for the English-only, text-first scope; **section F** covers the widening to **patient voice in local languages** ([19 §8](19-dpia.md)).
**Legend:** ✅ done · 🟡 in progress / partial · ⛔ not started · 👤 human sign-off (cannot be closed by code).
**Linked:** [08 §10](08-safety-privacy-governance.md), [19 DPIA](19-dpia.md), [20 Processor register](20-processor-register.md), [runbooks/breach-response](runbooks/breach-response.md), [09 Test plan](09-test-and-acceptance-plan.md).

> Keep this file updated as items close. A pilot date may not be set while any row is ⛔ or 🟡.

---

## A. Clinical safety

| # | Gate | Status | Evidence / owner |
|---|---|---|---|
| A1 | Critical hazards' controls implemented + verified (HZ-01, 04, 06, 09, 10, 12) | 🟡 | Floor, scope gate, tenant guard, redaction, minimisation implemented + tested; HZ-06 (editable transcript) text-first; confirm each in [16](16-traceability.md) |
| A2 | Safety evals pass gates (under-triage recall ≥ 98 %); results archived with the release | 🟡 | engine `benchmark/` + `eval/`; archive the pilot run |
| A3 | Deterministic urgency floor + **scope-of-practice gate** verified | ✅ | `safety/scope.py`, re-enforced server-side; vignette verified (ADR 2026-12-18) |
| A4 | Clinical governor **named**; lexicon, phrase bank, prompts, **KB version signed** | ⛔ 👤 | OQ-03 — no governor named yet |
| A5 | KB OCR/source fidelity spot-checked against the standing orders by the governor | ⛔ 👤 | [08 §4.3]; gate for the 2024 NSO KB |
| A6 | Disclaimers on all surfaces; "report a problem" works | 🟡 | confirm on the CHW screens in scope |

## B. Data protection

| # | Gate | Status | Evidence / owner |
|---|---|---|---|
| B1 | **DPIA done** and signed | 🟡 👤 | [19](19-dpia.md) drafted; §6 sign-offs open |
| B2 | **Processor register complete; DPAs signed** | ⛔ 👤 | [20](20-processor-register.md) — rows pending (OQ-02) |
| B3 | Consent texts approved; capture + versioning live | 🟡 👤 | capture/versioning built (`consentVersion`); wording needs **[counsel]** |
| B4 | **Retention jobs live** | ✅ | `lib/retention.ts`; tested (jobs.test) |
| B5 | Data-subject rights (access/export, erasure, rectify, withdraw) built + tested | ✅ | DSR endpoints tested (patients.test, 2026-12-18) |
| B6 | Payload minimisation to providers; log redaction | ✅ | `patient-context.ts`; `REDACT_PATHS` + test (TC-PRIV-01) |
| B7 | Hosting + provider **residency** decided with a lawful transfer basis | ⛔ 👤 | OQ-06, OQ-02 — DPIA P-4 |
| B8 | DPO named; NDPC registration (controller of major importance) assessed | ⛔ 👤 | OQ-03, **[counsel]** |
| B9 | Breach runbook adopted; **one drill executed** | 🟡 👤 | [runbooks/breach-response](runbooks/breach-response.md) drafted; drill open |

## C. Security

| # | Gate | Status | Evidence / owner |
|---|---|---|---|
| C1 | Cross-tenant isolation suite green | ✅ | cross-tenant + tenancy tests |
| C2 | AuthN/session controls (cookies, CSRF, lockout, rotation, email verify) | ✅ | auth module + tests |
| C3 | **External security test done; high findings closed** | ⛔ 👤 | pen test not booked |
| C4 | Secrets not in repo; scanning in CI; rotation on exposure | 🟡 | `.env*` ignored; confirm CI secret scan |
| C5 | Rate limits / spend caps on exposed endpoints | ✅ | public bot protection (ADR-25); pilot is authenticated CHW |

## D. Operations

| # | Gate | Status | Evidence / owner |
|---|---|---|---|
| D1 | Deployed to a staging/pilot environment end-to-end | ⛔ | not yet deployed |
| D2 | Runbooks + on-call contact; **incident drill executed once** | 🟡 👤 | breach runbook drafted; others per [11](11-deployment-and-operations.md) |
| D3 | **Backup/restore tested** | ⛔ | after DB host chosen (OQ-06) |
| D4 | Observability: health checks, metrics, alerts | 🟡 | metrics/alerts built; wire in the pilot env |
| D5 | Model/provider versions pinned; nightly eval + fallback | ✅ | gpt-5.6-luna + 4o-mini fallback |

## E. Site readiness

| # | Gate | Status | Evidence / owner |
|---|---|---|---|
| E1 | Pilot site lead trained users; **local escalation pathway documented** | ⛔ 👤 | site-specific |
| E2 | Facility directory / referral targets loaded | 🟡 | org-maintained (OQ-16) |

## F. Patient voice and local languages ([19 §8](19-dpia.md))

| # | Gate | Status | Evidence / owner |
|---|---|---|---|
| F1 | **The public anonymous page is a deliberate decision, not a default.** `PUBLIC_TRIAGE_ENABLED` defaults to `true`; the CHW-only pilot environment sets it `false`, or the controller accepts §8 | ⛔ 👤 | P-17. Recommended: `false` until F2–F5 close. Optional hardening: a separate `PUBLIC_VOICE_ENABLED` (not built) |
| F2 | **ASR providers: DPAs with no audio retention and no training** for every provider that can hear audio; `ALLOWED_PROVIDERS` restricted to them; residency decided | ⛔ 👤 | [20](20-processor-register.md) rows 3–5; P-12, P-4 |
| F3 | **Children on the public page:** age/guardian step built, or acceptance documented | ⛔ 👤 | P-11, HZ-14, **[counsel]** (NDPA s.31) |
| F4 | **ASR accuracy measured** for Hausa, Yorùbá, Igbo, Pidgin on short clinical clips **through this path**; result archived with the release | ⛔ | P-15. Dev runs a fake ASR — real quality is unknown |
| F5 | **Native-speaker review** of every local-language string a patient sees (voice controls, privacy line, emergency question, steps heading) | ⛔ 👤 | P-16, WP-38. Drafted 2026-12-18; UI still labels them *draft* |
| F6 | If bot protection is on, Cloudflare Turnstile has an accepted DPA and region | ⛔ 👤 | [20](20-processor-register.md) row 13, P-14 |
| F7 | Public voice is anonymous: no cookies/CSRF, nothing stored, audio memory-only, ≤ 4 MB, rate-limited and spend-capped | ✅ | `public.ts`; `public.test.ts`, `human-check.test.ts`, web `public-asr.test.ts` |
| F8 | The chosen language reaches the speech engine; transcript is editable and never auto-sent | ✅ | `public.test.ts` (language propagation); `triage.tsx` |
| F9 | No raw caller IP stored (keyed hash only; counters swept after 2 days) | ✅ | `public.test.ts` (P-13), `lib/retention.ts` |

---

## Summary (today)

**Engineering controls for data protection and safety are largely ✅ and tested.** The pilot is **blocked** on items that are legal, clinical or operational sign-offs, not code:

- 👤 **People:** name a **clinical governor** (A4/A5) and a **DPO** (B8) — OQ-03.
- 👤 **Legal:** sign **provider DPAs**, decide **residency** and the transfer basis, approve **consent wording**, assess **NDPC registration** — OQ-02 / OQ-06, **[counsel]**.
- 🟡 **Process:** run the **breach drill** (B9/D2); book the **external pen test** (C3).
- ⛔ **Deploy:** stand up the **pilot environment** (D1), test **backup/restore** (D3).
- ⛔ **Patient voice (section F):** decide the **public page** (`PUBLIC_TRIAGE_ENABLED` is **on by default**), sign **audio-provider DPAs**, settle **children on the public page**, **measure local-language ASR**, and get **native review** of the local-language copy. The engineering controls (F7–F9) are done and tested; F1–F6 are not code.

No pilot date is set until every row above is ✅.
