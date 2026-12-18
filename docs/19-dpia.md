# 19 — Data Protection Impact Assessment (DPIA)

**Status:** Draft for review. This is an engineering/product assessment, **not legal advice**. Items marked **[counsel]** need review by a qualified Nigerian data-protection lawyer before the pilot; items marked **[DPO]** are owned by the named Data Protection Owner ([08 §4.1](08-safety-privacy-governance.md)).
**Legal frame:** Nigeria Data Protection Act 2023 (NDPA), the NDPC **General Application and Implementation Directive 2025 (GAID)**, and the National Health Act 2014 (NHA).
**Scope of this assessment:** the **pilot** as currently built — **English-only, Community Health Worker (CHW) cadre only, text-first** triage on the National Standing Orders ([09](09-test-and-acceptance-plan.md)). Multilingual voice, clinician/Copilot tiers and the public triage flow are **out of pilot scope** and are assessed separately when enabled.
**Linked:** [08 §7 Privacy](08-safety-privacy-governance.md), [05 Data model](05-data-model-and-migration.md), [20 Processor register](20-processor-register.md), [runbooks/breach-response](runbooks/breach-response.md), [21 Pilot-readiness checklist](21-pilot-readiness-checklist.md).

> **Why a DPIA is required (NDPA s.28 / GAID).** The processing is **high-risk**: it concerns **sensitive personal data** (health), is likely to involve **data about children** (paediatric cases are core to CHW practice), and uses **new technology** (AI decision support). Any one of these triggers a DPIA; all three apply.

---

## 1. Parties and roles

| Role | Party | Notes |
|---|---|---|
| **Data controller** | The deploying health organisation (pilot site) | Each `Organization` tenant is a controller for its own patients. AidCare is multi-tenant; tenants are isolated ([08 HZ-09](08-safety-privacy-governance.md)). |
| **Data controller of major importance** | AidCare operator (project owner) **[counsel]** | Whether the operator crosses the GAID threshold (data subjects / volume) and must **register with the NDPC** is to be confirmed. Assume yes for the pilot and register. |
| **Data processor** | AidCare operator / platform | Processes patient data on behalf of each pilot-site controller under a written agreement. |
| **Sub-processors** | AI/hosting vendors | Enumerated in [20 Processor register](20-processor-register.md); each needs a data-processing basis before production use (release gate). |
| **Data Protection Officer** | **[DPO] — to be named** (OQ-03) | NDPA requires a DPO for controllers of major importance and for large-scale processing of sensitive data. |

---

## 2. Description of the processing

### 2.1 Nature and purpose
Decision **support** for trained CHWs: a worker records a patient encounter as text (optionally dictated and transcribed), and AidCare returns a next-care-step recommendation grounded in the 2024 National Standing Orders, with a deterministic safety floor and a cadre scope-of-practice gate ([04 §5](04-architecture.md), [08 §3](08-safety-privacy-governance.md)). Purpose: safer, faster, standing-order-consistent triage at the frontline. **Not** diagnosis, prescribing or autonomous treatment.

### 2.2 Data categories (pilot)
| Category | Examples | Sensitive? | Source |
|---|---|---|---|
| Staff account | name, work email, role, **cadre**, CHPRBN reg. no. | no | self / org admin |
| Patient identifiers | name, phone, date of birth, gender | yes (identifiers) | CHW enters |
| Patient health data | presenting complaint transcript, symptoms, medical history, allergies, current medications, AI triage output, documents | **yes (health)** | CHW enters / uploads |
| Derived | urgency, red flags, scope decision, guideline citations, `kbVersion` | yes | engine |
| Operational | audit log (actor, action, entity id, ip **hash**), job/queue rows, rate counters | no (ids only) | system |
| Transient | dictated **audio** | yes | microphone — **transcribed then discarded, 0 h retention** (pilot) |

### 2.3 Data subjects
Patients of the pilot site (**including children**, via guardian), and AidCare staff users.

### 2.4 Volume and duration
Pilot-scale (single site / small cohort — see [17 Cost model](17-cost-model.md) pilot row). Records retained with the patient record; audit 24 months; audio 0 h; see [05 §4](05-data-model-and-migration.md) retention table.

### 2.5 Data flow (pilot)
```
CHW (browser) ──TLS──▶ API (Railway)  ──HMAC, private──▶ Engine (stateless)
    │                      │                                  │
    │                      ├─ Postgres (patient record, audit)│──▶ LLM / ASR / TTS providers
    │                      └─ Object storage (documents)      │    (minimised payload: NO name/phone/address)
```
The engine is **stateless** (ADR-04): it keeps no patient record. Only the least text needed is sent to AI providers; `toEngineContext` sends age/gender/history/allergies/medications and **never** name, phone or address (`services/api/src/lib/patient-context.ts`).

---

## 3. Necessity and proportionality

| Test | Assessment |
|---|---|
| **Lawful basis (NHA s.26, NDPA s.25)** | Provision of **health care** by/under the responsibility of a health worker, plus **consent** recorded at patient creation for use of the record in that organisation. Consent is purpose-specific, versioned (`consentVersion`, currently `ndpa-2026-12`) and stamped with who/when. **[counsel]** confirm the basis split (care vs consent) and whether vital-interest applies to emergencies. |
| **Children (NDPA s.31)** | Paediatric cases require **guardian** consent. Pilot control: the attending CHW attests the guardian was informed at record creation; the consent notice names the guardian path. **[counsel]** confirm wording and age threshold. |
| **Data minimisation** | Providers receive minimised payloads (no direct identifiers); logs are redacted ([08 §7.5], `REDACT_PATHS`); audit stores ids only. Audio is discarded immediately in the pilot. |
| **Purpose limitation** | Evaluation use of data is **not enabled** in the pilot (no eval store is populated; audio is not retained). If enabled later it needs a **separate explicit opt-in** ([08 §9]). |
| **Storage limitation** | Retention sweep enforces time-boxed deletion of transient rows (`services/api/src/lib/retention.ts`); patient records deletable on request ([§5 below]). |
| **Proportionality** | Decision-support only; human remains responsible; deterministic floor/scope gate bound the AI's influence. Less-intrusive alternative (no AI) rejected because the standing-order lookup burden is the problem being solved. |

---

## 4. Risks to data subjects and mitigations

Risk rating after controls (residual). Clinical-safety hazards live in [08 §2](08-safety-privacy-governance.md); this table is the **privacy/security** view.

| # | Risk to the individual | Likelihood | Impact | Controls (implemented unless noted) | Residual |
|---|---|---|---|---|---|
| P-1 | Health data exposed across tenants | low | severe | Tenant-guard Prisma extension throws without `organizationId`; cross-tenant test suite; NOT_FOUND for foreign ids ([08 HZ-09]) | low |
| P-2 | Health data leaks to an AI provider | med | severe | Payload minimisation (no identifiers); provider allowlist; **DPAs + zero-retention/no-training settings pending** ([20], OQ-02) **[counsel]** | **med until DPAs signed** |
| P-3 | PHI in logs / error reports | low | major | `REDACT_PATHS` redaction with test (TC-PRIV-01); error bodies scrubbed; audit ids-only | low |
| P-4 | Cross-border transfer without a lawful route | med | major | Hosting region decision pending (OQ-06); provider regions pending (OQ-02); NDPA transfer conditions **[counsel]** | **med until residency decided** |
| P-5 | Unauthorised account access | low | major | `__Host-` cookies, CSRF, Argon2id/bcrypt, lockout, refresh rotation, email verification; MFA is P1 | low |
| P-6 | Data kept longer than needed | low | minor | Retention sweep; audio 0 h; documented retention table | low |
| P-7 | Individual cannot exercise their rights | low | major | DSR export + erasure endpoints, **implemented and tested** ([§5]) | low |
| P-8 | Child's data processed without guardian consent | med | major | Guardian attestation at creation; consent notice; **[counsel]** wording | med |
| P-9 | Audio captures a third party | low | major | Audio off-path for text-first pilot; when used, transcribed and discarded, no retention ([08 HZ-16/25]) | low |
| P-10 | Breach not notified in time | low | major | 72 h breach runbook ([runbooks/breach-response]); audit trail supports assessment | low |

---

## 5. Data-subject rights (how each is served)

NDPA rights, mapped to the built system ([08 §7.4]). Target response time **30 days**.

| Right | How it is served | Status |
|---|---|---|
| Access & portability | `GET /patients/:id/export` — full JSON bundle (patient + consultations + messages + document metadata); blobs/extracted text never inlined | **built + tested** |
| Rectification | `PATCH /patients/:id` (audited, field names only) | built |
| Erasure | `DELETE /patients/:id` — document blobs then DB rows in one transaction; cascades chats/flags/documents; audit keeps ids/counts only | **built + tested** |
| Restriction / objection to evaluation use | Evaluation not enabled in pilot; opt-in required before it is ([08 §9]) | n/a for pilot |
| Withdraw consent | `PUT /patients/:id/consent {dataUse:false}` — clears the stamp, keeps the audit trail | built |
| Withdraw audio consent | Audio is not retained in the pilot, so there is nothing to withdraw | n/a for pilot |
| Complain to the NDPC | Notice names the route | **[DPO]** wording |

A **PDF** access export (in addition to JSON) is a proposed enhancement; JSON satisfies portability for the pilot.

---

## 6. Consultation outcome and sign-off

| Item | Owner | Status |
|---|---|---|
| DPO appointed and consulted | **[DPO]** (OQ-03) | **open** |
| Legal review of lawful basis, children, transfers | **[counsel]** | **open** |
| Processor register complete; DPAs signed | [20] | **open** (release gate) |
| Hosting + provider **residency** decided | OQ-06, OQ-02 | **open** |
| NDPC registration (controller of major importance) | **[counsel]/[DPO]** | **open** |
| Breach runbook adopted; one drill run | [runbooks/breach-response] | runbook drafted; **drill open** |
| Consent notice text approved | **[counsel]** | **open** |
| Residual risks accepted by controller | pilot-site controller | **open** |

**Decision:** the **engineering controls** for the pilot are implemented and tested; the DPIA **cannot be closed** until the open legal/governance items above are resolved. No pilot with real patient data may begin before this section is fully signed ([21 Pilot-readiness checklist](21-pilot-readiness-checklist.md)).

---

## 7. Review triggers
Re-run this DPIA before: enabling multilingual voice; enabling the clinician/Copilot tier; enabling the public triage flow; enabling evaluation use of patient data; changing an AI provider or its region; or any change that broadens the data collected.
