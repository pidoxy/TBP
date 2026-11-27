# 12 — AidCare Copilot (Tier 2)

**Decision (ADR-07):** Copilot is a **separate tier**. It stays in the repository, isolated and flagged off, and it is **not** part of Core 1.0 scope, schedule, or acceptance.
**Why this document exists:** to define the boundary precisely so that parking Copilot costs Core nothing, and so Tier 2 can start later without rework.

---

## 1. What Copilot is

An "AI cognitive shield" for Nigerian doctors (built 2026-02-21, commit `3ee4954`, 38 files): a doctor records an encounter, gets a transcript and a **SOAP note** draft, completes a **shift**, produces an **end-of-shift handover** (including WhatsApp-ready text), and sees a **Cognitive Load Score (CLS)**; an admin sees a team view with red-zone alerts.

### 1.1 Existing assets (parked)
| Asset | Location today | Notes |
|---|---|---|
| Next.js 15 app (doctor login, scribe, shift, handover, stats, admin) | `apps/copilot/` (was `aidcare-copilot/` until 2026-11-26) | own auth/login; demo-grade; not a workspace, own lockfile |
| Engine models | `services/engine/aidcare_pipeline/copilot_models.py` | tables `copilot_doctors`, `_shifts`, `_consultations`, `_burnout_scores`, `_handover_reports`; own declarative `Base` (caused the 2026-06-09 `Consultation` mapper collision) |
| Engine CRUD | `copilot_crud.py` | |
| SOAP generation | `soap_generation.py` | Gemini (`GEMINI_MODEL_SOAP`) |
| Handover generation | `handover_generation.py` | Gemini (`GEMINI_MODEL_HANDOVER`), WhatsApp formatter |
| CLS | `burnout_calculator.py` | volume + complexity + duration + consecutive-shift components |
| Routers | `copilot_router.py` (`/doctor/*`), `admin_router.py` (`/admin/*`, incl. `/admin/seed-demo/`) | `seed-demo` must never be reachable in production |
| Seed | `scripts/seed_copilot_data.py` | 5 sample doctors |
| PRD doc | `AidCare_Copilot_PRD.docx` (root) | commercial/product narrative |

---

## 2. Tier definition

| | **Core (Tier 1)** | **Copilot (Tier 2)** |
|---|---|---|
| Audience | CHWs, clinicians, admins, public | Doctors in facilities; facility leadership |
| Entitlement | `Organization.plan = CORE` | `Organization.plan = COPILOT` (superset) |
| Release | Core 1.0 | After Core M2 + governance (see §6) |
| Surface | `apps/web` | `apps/copilot` (separate app because separate tier), shares Core auth + API |
| Data | Core tables | Additional Tier-2 tables, added by their own migrations |
| Engine | Core routers | `tier2/copilot` router mounted only when `FEATURE_COPILOT=true` |

Rule: **dependencies point one way.** Tier 2 may import Core packages (`contracts`, `database` client, auth). Core never imports Tier 2.

---

## 3. Isolation plan (what "parked" means in the repo)

| Area | Parking action | Done in |
|---|---|---|
| Frontend | Move `aidcare-copilot/` → `apps/copilot/`; add README "Tier 2 — parked"; exclude from Core CI required checks and from Core deploy; keep it building in a non-blocking CI job | WP-T2-01 |
| Engine code | Move `copilot_*.py`, `soap_generation.py`, `handover_generation.py`, `burnout_calculator.py`, routers into `aidcare_pipeline/tier2/copilot/`; mount routers only if `FEATURE_COPILOT=true` (default `false`) | WP-T2-02 |
| Engine DB | Copilot SQLAlchemy models are **not loaded** by default (no table creation at boot; remove from `start.py` auto-create) | WP-T2-02 |
| Dangerous endpoint | `/admin/seed-demo/` removed from routers loaded in any non-dev env; guarded by `ENV=development` | WP-T2-02 |
| Prisma | **No Tier-2 models in `0001_core_baseline`.** Tier-2 models are added later in `schema/tier2.prisma` with their own migration | WP-T2-03 |
| API | No Tier-2 routes; entitlement check helper `requirePlan('COPILOT')` exists but unused | WP-T2-04 |
| Config | `FEATURE_COPILOT=false`; `GEMINI_MODEL_SOAP`/`GEMINI_MODEL_HANDOVER` not required in Core env validation | with WP-19 |
| Docs/UI | No Copilot links in Core UI; marketing mentions only as "coming soon" if approved | WP-32 |

Effort to park: ≈ 3–4 person-days total, scheduled with Phase 1 so the Engine statelessness work (WP-12) doesn't have to carry Copilot's tables.

---

## 4. Tier-2 requirements (draft, to refine when Tier 2 starts)

| ID | Requirement | Pri |
|---|---|---|
| T2-01 | Doctor profile extends a Core `User` (role `CLINICIAN`) — no separate Copilot login | P0 |
| T2-02 | Start/end **shift**; one active shift per doctor | P0 |
| T2-03 | **Scribe:** record encounter (uses Core `<VoiceInput>`, ASR registry, language modes) → transcript → **SOAP draft** | P0 |
| T2-04 | SOAP note is a `DRAFT` until the doctor edits/approves; approval stored with timestamp; only approved notes feed handover and stats | P0 |
| T2-05 | Link encounter to a **Core patient/consultation** (no parallel patient identity) | P0 |
| T2-06 | **Handover** at shift end: acuity groups (critical/stable/discharged), outstanding issues, follow-ups; WhatsApp plain-text export | P0 |
| T2-07 | **CLS:** transparent formula; doctor sees own score; **admins see aggregates by default**, per-person view only with an explicit org policy and doctor notice | P0 |
| T2-08 | CLS and workload metrics are **never** used for automated employment, scheduling or clinical decisions; UI says so | P0 |
| T2-09 | Admin team view with red-zone alerts (opt-in policy), exportable | P1 |
| T2-10 | Entitlement: Tier-2 features visible only when `plan = COPILOT` | P0 |
| T2-11 | Audit: SOAP view/edit/approve, handover generation, CLS access | P0 |
| T2-12 | Language: Copilot supports declared/mixed language for dictation; notes default to English | P1 |
| T2-13 | Offline dictation queue (reuse Core offline queue) | P2 |
| T2-14 | Billing/subscription integration | out of scope until commercial plan exists |

### 4.1 Data entities (sketch)
`ClinicianProfile(userId, specialty, facility)` · `Shift(id, clinicianId, startedAt, endedAt, status)` · `Encounter(id, shiftId, consultationId?, patientId, transcript, soapJson, status DRAFT|APPROVED, approvedAt)` · `HandoverReport(id, shiftId, json, whatsappText, generatedAt)` · `LoadScore(id, clinicianId, shiftId?, date, score, components JSON)`.

### 4.2 Safety and ethics specific to Copilot
| Risk | Control |
|---|---|
| Draft SOAP mistaken for the record | `DRAFT/APPROVED`, label, approval required before export |
| Hallucinated content in notes | Only include facts present in transcript; highlight uncertain items; show transcript beside note |
| Burnout score misused (surveillance, discipline) | Aggregate-by-default, doctor-visible self score, policy + notice, no automated decisions (T2-07/08), governor review |
| Recording colleagues/patients | Consent flow (shared with Core), audio deletion default |
| Handover omissions causing harm | Handover lists **all** open items from approved notes; unresolved flags highlighted; doctor must confirm before sharing |

---

## 5. Integration with Core (so Tier 2 is cheap later)

| Core capability | Tier-2 use |
|---|---|
| Auth, RBAC, org tenancy, audit | identical; add `requirePlan` |
| Patients/Consultations | encounters reference them |
| `<VoiceInput>`, ASR registry, language modes | scribe dictation |
| Contracts package | add `SoapNoteV1`, `HandoverV1` |
| Engine provider interfaces (LLM) | SOAP/handover generation with same safety/provenance meta |
| Review states | SOAP drafts reuse `DRAFT/REVIEWED` pattern |
| Observability | same metrics, plus `soap_generation_*` |

Core should avoid decisions that would make this hard: no patient identity outside `Patient`, no auth outside Core, no per-feature logging formats.

---

## 6. Start criteria for Tier 2
1. Core M2 (parity) achieved; Core pilot underway or scheduled.
2. Commercial decision: pricing/entitlement model and target facilities.
3. Clinical governor signs the SOAP/handover content rules.
4. A written policy for workload-score use (with a doctor representative).
5. Data-processing basis for dictation audio (extends OQ-02).

## 7. What not to do now
- Do not port Copilot UI into `apps/web`.
- Do not migrate `copilot_*` tables into Prisma.
- Do not expose any Copilot route in Core deployments.
- Do not let Copilot-driven requirements change Core's schema or contracts.

## 8. Tier-2 work packages (parking only; full plan later)
| WP | Work | Size |
|---|---|---|
| WP-T2-01 | Move app to `apps/copilot`, README, non-blocking CI job (**done 2026-11-26**; the Vercel project `aidcare-copilot` needs Root Directory `apps/copilot` if it deploys from git) | S |
| WP-T2-02 | Engine code to `tier2/copilot`, flag-gated mount, remove auto-create + `seed-demo` exposure | M |
| WP-T2-03 | Document future Prisma `tier2.prisma` plan; no models yet | S |
| WP-T2-04 | `requirePlan` helper + `Organization.plan` in schema (already in Core schema) | S |
