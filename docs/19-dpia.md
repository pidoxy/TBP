# 19 — Data Protection Impact Assessment (DPIA)

**Status:** Draft for review. This is an engineering/product assessment, **not legal advice**. Items marked **[counsel]** need review by a qualified Nigerian data-protection lawyer before the pilot; items marked **[DPO]** are owned by the named Data Protection Owner ([08 §4.1](08-safety-privacy-governance.md)).
**Legal frame:** Nigeria Data Protection Act 2023 (NDPA), the NDPC **General Application and Implementation Directive 2025 (GAID)**, and the National Health Act 2014 (NHA).
**Scope of this assessment:** §§1–7 assess the **pilot** as originally scoped — **English-only, Community Health Worker (CHW) cadre only, text-first** triage on the National Standing Orders ([09](09-test-and-acceptance-plan.md)). **[§8 Addendum (2026-12-18)](#8-addendum--public-self-service-voice-and-local-language-voice-2026-12-18)** assesses the two widenings the owner has since asked for — **patients speaking in their own language** (inside a CHW consultation, and on the anonymous public triage page). Clinician/Copilot tiers and public-session persistence remain **out of scope** and are assessed separately when enabled.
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
Re-run this DPIA before: enabling the clinician/Copilot tier; enabling evaluation use of patient data; **persisting public sessions** (`FEATURE_PUBLIC_PERSISTENCE`); changing an AI provider or its region; adding any provider that receives audio; or any change that broadens the data collected. *(Multilingual voice and the public triage flow were triggers; they are assessed in [§8](#8-addendum--public-self-service-voice-and-local-language-voice-2026-12-18) but **not yet accepted**.)*

---

## 8. Addendum — public self-service voice and local-language voice (2026-12-18)

**Status: assessed, not accepted.** This addendum is an engineering/product assessment, **not legal advice**; **[counsel]** and **[DPO]** items are unchanged in meaning from §1. It does **not** make the pilot ready — it lists what is new, what is built, and what must still be closed (mirrored as section F of the [21 checklist](21-pilot-readiness-checklist.md)).

### 8.1 What changed

| | Original pilot (§§1–7) | Now |
|---|---|---|
| **A. Patient speaks inside a CHW consult** | English, text-first; dictation optional | The consultation language can be Hausa, Yorùbá, Igbo or Pidgin (`NEXT_PUBLIC_CONSULT_LANGUAGES`, reversible); the patient describes symptoms by voice and the CHW reviews the transcript. UI stays English. |
| **B. Patient speaks on the public page** | Out of scope | `/triage` offers a **Speak** button in en/ha/yo/ig/pcm → `POST /public/asr` → an **editable** transcript → the existing anonymous text triage. |

Both send **audio to a speech-recognition provider in a local language**, which the text-first English pilot did not require.

### 8.2 Data flow and what is (not) kept — public path

```
Browser ──TLS, no cookies──▶ API (memory only, ≤4 MB) ──HMAC, private──▶ Engine (stateless) ──▶ ASR provider
   │                                                                                          (Sahara → OpenAI → Gemini → local MMS, by availability)
   └─ (when bot protection is on) Cloudflare Turnstile: challenge token + caller IP
```
- **Audio:** held in API memory (`multer.memoryStorage`), forwarded to the engine, dropped when the reply returns. Never written to disk, object storage or the database. The engine keeps no state (ADR-04).
- **Transcript/triage text:** returned to the browser, which holds the conversation; the API stores nothing (`FEATURE_PUBLIC_PERSISTENCE` off). Logs carry counts only (`kind`, `provider`, `latencyMs`) — no text, no audio.
- **Caller address:** used for per-IP abuse limits. It was previously stored **raw** in `rate_counters.key` (swept after 2 days); it is now stored only as a **keyed hash** (`hashId`, as in audit/session records) — see P-13.
- **Device:** only the one-time disclaimer flag and the chosen UI language (`localStorage`); a short-lived bot-check pass in `sessionStorage` when protection is on. Checked in the browser after a full voice turn: `localStorage` held only those two entries and `sessionStorage` was empty — nothing from the audio or transcript.

### 8.3 Lawful basis, children and voice data

- **No consent capture and no guardian on this path.** The CHW flow rests on care + recorded consent with a CHW attestation for children (§3). The anonymous page has no account, no CHW and no consent record; its basis is the user's own request for **guidance** under the disclaimer gate, with no identifiers collected and nothing stored. **[counsel]** must confirm this is sufficient, in particular for **children using the page alone** (NDPA s.31). HZ-14 specifies an **age prompt**; the web flow has **none** (the engine may ask follow-up questions, but there is no age/guardian step).
- **Voice as personal data.** A voice recording can be **biometric** data if used to identify a person. Here it is used only to transcribe and is discarded. That purpose limitation must be **contractually** guaranteed by the ASR provider (no voiceprints, no retention, no training) — a DPA matter, not something this codebase can enforce (P-12).
- **Third parties in the room** (HZ-16/25): an on-screen recording indicator with a running clock is shown; there is no separate consent flag on the public path.

### 8.4 New and changed risks

| # | Risk to the individual | L | I | Controls (implemented unless noted) | Residual |
|---|---|---|---|---|---|
| P-11 | A **child's** health data or voice processed with no guardian or CHW | med | major | Disclaimer gate; no identifiers collected; nothing stored. **Gap:** no age/guardian step (HZ-14) **[counsel]** | **med until decided** |
| P-12 | Audio kept or **trained on** by an ASR provider | med | severe | API memory-only; engine stateless; `ALLOWED_PROVIDERS` allow-list. **Gap:** DPAs with no-retention/no-training pending for **every provider that can hear audio** ([20](20-processor-register.md) rows 3, 4, 5) | **med until DPAs signed** |
| P-13 | Caller IP retained | low | minor | **Fixed 2026-12-18:** counters keyed on a keyed hash, not the address; swept after 2 days; test pins it (`public.test.ts`) | low |
| P-14 | **Cloudflare Turnstile** receives caller IP + challenge data and its script loads from a third party | med | minor | Off unless `TURNSTILE_SECRET_KEY` is set; pass is an HMAC, stored nowhere. **Gap:** was **missing from the processor register** — row added ([20](20-processor-register.md) row 13) | **med until DPA/region confirmed** |
| P-15 | **Mis-heard local-language speech** leads to a wrong or missed triage | med | severe | Transcript is **editable and never auto-sent** (HZ-06); the deterministic red-flag floor reads every language and is re-run server-side (public + consult). **Gap:** ASR accuracy for ha/yo/ig/pcm clinical speech **on this path is unmeasured** (dev uses a fake ASR) | **med until measured** |
| P-16 | The **privacy notice is wrong or unclear in a local language** ("your voice is not saved") | med | major | Strings are short and plain. **Gap:** all non-English text is **machine-drafted, unreviewed** (WP-38); a patient may rely on it | **med until native review** |
| P-17 | **The public endpoints are live by default.** `PUBLIC_TRIAGE_ENABLED` defaults to `true`; there is no separate switch for public *voice* | high | major | Documented here. **Gap/control needed:** the CHW-only pilot environment must set `PUBLIC_TRIAGE_ENABLED=false` (checklist F1); a separate `PUBLIC_VOICE_ENABLED` is **recommended, not built** | **high until set** |
| P-18 | Abuse / cost via voice uploads | low | minor | Bot pass (when on), per-IP limit (10 / 10 min), 4 MB cap, shared daily spend cap; tested | low |

### 8.5 Controls added or verified with this change

- Public voice end-to-end, anonymous: **no cookies, no CSRF, `credentials: 'omit'`** (web test); human pass sent when held; a 403 for the pass is handled and the person is asked to confirm and retry.
- **The chosen language reaches the speech engine** (`ha`/`yo`/`ig`/`pcm`/`en`) — API test; the clip may arrive before or after the language field — API test.
- No raw IP in `rate_counters` — API test.
- Safe failure: the mic is hidden where the browser cannot record; denied permission shows a localized message and **"type instead"**; nothing is sent without the person pressing Continue.
- Local-language copy for the voice controls and the four previously **untranslated public strings** (emergency question beside the 112 link, "what to do now", etc.) added as **drafts**.

### 8.6 Open before this can be accepted

1. **Decide whether the public page runs in the pilot at all** (P-17). Recommended: **no** — set `PUBLIC_TRIAGE_ENABLED=false` in the pilot environment until the rest of this list is closed. Enabling it is a **controller decision** after sign-off, not an engineering default.
2. **DPAs with no-retention / no-training** for every provider that can receive audio (Sahara, OpenAI, Gemini; self-hosted MMS stays in-region) and a **decision on residency/transfer** (P-4 applies to audio too). Restrict with `ALLOWED_PROVIDERS` in production.
3. **Children on the public page:** an age/guardian step or an explicit documented acceptance **[counsel]** (P-11).
4. **Measure ASR accuracy** for Hausa, Yorùbá, Igbo and Pidgin on short clinical clips through this path, and publish the result with the release (P-15).
5. **Native-speaker review** (WP-38) of every local-language string a patient sees before any language is called "supported" (P-16). Until then the UI keeps labelling them **draft**.
6. Add **Cloudflare Turnstile** to the DPA process if bot protection is enabled (P-14).
7. Optional hardening: a separate `PUBLIC_VOICE_ENABLED` switch, so public text and public voice can be enabled independently.

**Decision:** the **engineering controls** for the addendum are implemented and tested; the addendum **cannot be accepted** until 8.6 items 1–3 are resolved by the controller/counsel and 4–6 are done. This does not change the §6 position: no pilot with real patient data before that section and this one are signed.
