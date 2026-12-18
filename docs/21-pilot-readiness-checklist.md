# 21 — Pilot-Readiness Checklist

**Status:** Live tracking doc. This is the single gate that must be **all-true before any pilot with real patient data**. It operationalises [08 §10](08-safety-privacy-governance.md) and adds the current, honest status of each item for the **English-only, CHW-only, text-first** pilot ([19 DPIA](19-dpia.md)).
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

---

## Summary (today)

**Engineering controls for data protection and safety are largely ✅ and tested.** The pilot is **blocked** on items that are legal, clinical or operational sign-offs, not code:

- 👤 **People:** name a **clinical governor** (A4/A5) and a **DPO** (B8) — OQ-03.
- 👤 **Legal:** sign **provider DPAs**, decide **residency** and the transfer basis, approve **consent wording**, assess **NDPC registration** — OQ-02 / OQ-06, **[counsel]**.
- 🟡 **Process:** run the **breach drill** (B9/D2); book the **external pen test** (C3).
- ⛔ **Deploy:** stand up the **pilot environment** (D1), test **backup/restore** (D3).

No pilot date is set until every row above is ✅.
