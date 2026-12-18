# AidCare Documentation Set

**Product:** AidCare Core (Tier 1) · **Doc set version:** 2.0 · **Date:** 2026-10-09 · **Status:** Draft for owner review

This folder is the single source of truth for what AidCare is, what it was, and how it is rebuilt as **one product in one monorepo**. It replaces the scattered root-level docs (see "Supersession map" below).

## What was decided (and recorded here)

| # | Decision | Source |
|---|---|---|
| 1 | The **June 2025 platform** (frontend + Backend + Engine, CHW triage on the National Standing Orders + clinical support + org/patient/consultation workflow) is **"the original baseline"**. | [03](03-history-and-stability.md), [02](02-baseline-specification.md) |
| 2 | It is **rebuilt together as one monorepo**, and made better than it was (security, correctness, safety, reliability, UX, offline). | [01](01-PRD.md), [04](04-architecture.md) |
| 3 | The **Lang feature** (Hausa, Yorùbá, Igbo, Pidgin, English; spoken replies) is implemented *inside* the baseline workflows, not as a separate app. | [07](07-language-and-voice-spec.md) |
| 4 | **Mixed-language (code-switched) voice triage** is an option inside the same baseline triage flow. | [07](07-language-and-voice-spec.md) |
| 5 | **Copilot is a separate tier** (Tier 2): kept in the repo, isolated, feature-flagged, and out of Core's release scope. | [12](12-copilot-tier.md) |

## Reading order

| # | Document | Read it when you need to… |
|---|---|---|
| 01 | [Product Requirements (PRD v2.0)](01-PRD.md) | Know **what** Core is, for whom, with which requirements and acceptance |
| 02 | [Baseline Specification (as-built, June 2025)](02-baseline-specification.md) | Know exactly **what the original did**, incl. its defect register |
| 03 | [History, Versions & Stability](03-history-and-stability.md) | See how the product evolved and **when it was stable** |
| 04 | [Architecture](04-architecture.md) | See how one monorepo, one boundary, one schema owner work |
| 05 | [Data Model & Migration](05-data-model-and-migration.md) | Build the schema; map Mongo/SQLAlchemy → Prisma |
| 06 | [API & Real-time Contract](06-api-and-realtime-contract.md) | Implement or consume REST, socket events, internal engine calls |
| 07 | [Language & Voice Spec](07-language-and-voice-spec.md) | Build Lang + mixed-language voice triage |
| 08 | [Safety, Privacy & Clinical Governance](08-safety-privacy-governance.md) | Know the hazards, controls, and pilot gates |
| 09 | [Test & Acceptance Plan](09-test-and-acceptance-plan.md) | Prove each requirement; release gates |
| 10 | [Delivery Plan & Backlog](10-delivery-plan.md) | Sequence the work, see dependencies and risks |
| 11 | [Deployment & Operations](11-deployment-and-operations.md) | Run it in the cloud: envs, secrets, CI/CD, observability |
| 12 | [Copilot Tier](12-copilot-tier.md) | Know how Tier 2 is isolated and what it contains |
| 13 | [Decision Log (ADRs)](13-decision-log.md) | See why choices were made and what is still open |
| 14 | [Knowledge & Training Resources](14-knowledge-and-training-resources.md) | Know which sources feed the system, their licences, and what "training" means |
| 15 | [Design Brief](15-design-brief.md) + [design pack](design/README.md) | Brief a designer or Claude Design (screenshots, round prompts, known issues) to produce the whole application's design system and screens |
| 16 | [Traceability Matrix](16-traceability.md) | See every requirement's status and the test that proves it |
| 17 | [Cost Model](17-cost-model.md) | Estimate running costs from pilot to a million users |
| 18 | [Community Health Centre in Lagos Life](18-lagos-life-chc.md) | Run the AidCare game inside Lagos Life and test with real players |
| 19 | [Data Protection Impact Assessment (DPIA)](19-dpia.md) | Assess the pilot's privacy risk (NDPA 2023 / GAID 2025 / NHA 2014) |
| 20 | [Processor Register and DPA Status](20-processor-register.md) | Track every third party, what data it gets, and its DPA (release gate) |
| 21 | [Pilot-Readiness Checklist](21-pilot-readiness-checklist.md) | The single all-true gate before any pilot with real patient data |
| — | [Runbooks](runbooks/README.md) | Operational procedures (breach response, …) |

## Identifier conventions

| Prefix | Meaning | Defined in |
|---|---|---|
| `BL-nn` | Baseline requirement (what June 2025 did) | 02 |
| `BD-nn` | Baseline defect / gap | 02 |
| `FR-<module>-nn` | Core functional requirement | 01 |
| `NFR-nn` | Non-functional requirement | 01 |
| `HZ-nn` | Hazard | 08 |
| `API-…`, `EV-…` | REST endpoint / socket event | 06 |
| `TC-<area>-nn` | Test case group | 09 |
| `WP-nn` | Work package | 10 |
| `ADR-nn` | Architecture/product decision | 13 |
| `T2-nn` | Tier-2 (Copilot) requirement | 12 |

Priority: **P0** = required for Core pilot release · **P1** = Core 1.x · **P2** = later.
Status tag on every requirement: **Baseline** (carry over as-is), **Improve** (existed, must be better), **New** (did not exist).

## Evidence base

Everything about the past is derived from git history, not memory:

| Repo | Visibility | Commits | Span | Used for |
|---|---|---|---|---|
| `pidoxy/Engine` | public | 111 | 2025-05-05 → 2026-06-10 | Origin; engine; monorepo (`main` = consolidated product) |
| `TheAidCare/Backend` | public | 66 | 2025-05-25 → 2025-10-12 | Original API, socket protocol, Mongo models |
| `TheAidCare/frontend` | public | 51 | 2025-05-21 → 2026-01-23 | Original web app, landing page |
| `pidoxy/aidcare-codeswitch` | **private** | 10 | 2026-08-04 → 08-05 | CodeSwitch submission package (ASR registry, benchmark, ethics) |
| `pidoxy/Engine-Redacted` | **private** | 51 | 2025-05-05 → 2026-04-23 | Pre-monorepo layout copy of Engine |
| `pidoxy/aidcare` | **private** | 1 (shallow read) | 2025-05-31 → 06-02 | Early mirror of Engine at `a0e3ff4` |
| Local working tree | — | branch `feat/codeswitch-challenge`, 9 commits ahead of `feat/unified-consolidation` | 2026-08-04 → 08-06 | Web/API/Engine integration of CodeSwitch (not on any remote) |

What was **not** possible: running the 2025 versions. Where behaviour is inferred from code rather than observed, the document says so.

## Supersession map (root-level docs)

| Existing root doc | Status | Where its content now lives |
|---|---|---|
| `PRD.md`, `AIDCARE_DETAILED_PRD.md` | Superseded (earlier derived drafts) | 01 |
| `AIDCARE_INTEGRATED_PRD.md` (v3.0) | Superseded; history retained in git | 01, 04 |
| `AIDCARE_DELIVERY_PLAN.md`, `BACKEND_CONSOLIDATION_PLAN.md`, `FRONTEND_CONSOLIDATION_PLAN.md`, `CONSOLIDATION_BACKLOG.md` | Superseded | 10 |
| `AIDCARE_MULTILINGUAL_AND_FRONTLINE_PLAN.md` | Superseded; cross-language consult retained as FR-LANG-10 | 07 |
| `AIDCARE_CODESWITCH_CHALLENGE_PRD.md`, `BENCHMARK_REPORT.md` | Retained as evidence; requirements absorbed | 07, 09 |
| `ARCHITECTURE.md`, `MONOREPO_SETUP.md`, `BACKEND_MIGRATION.md`, `BACKEND_CONTRACTS.md` | Superseded | 04, 05, 06 |
| `RAILWAY_DEPLOY.md`, `VERCEL_DEPLOY.md`, `SHIPPING.md`, `SETUP_CHECKLIST.md`, `QUICK_START.md` | Superseded | 11 |
| `PRD_IMPLEMENTATION.md`, `TRIAGE_MVP_COMPLETE.md`, `IMPLEMENTATION_SUMMARY.md` | Historical (Jan–Feb 2026 triage/lang) | 03 |
| `NHEF_*`, `AidCare_Pitch_Deck.pptx`, `AidCare_Copilot_PRD.docx` | Out of scope here (external/commercial) | — |
| `AIDCARE_PRD_HISTORY_AND_UNIFICATION.md` | Removed; replaced by 01 + 03 + 04 | — |

Nothing else was deleted. The old files remain until the owner decides to archive them (WP-02).
