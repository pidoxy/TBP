# 06 — API and Real-time Contract

**Source of truth:** Zod schemas in `packages/contracts`. This document is the human-readable specification; CI generates JSON Schema, TS types and Python (pydantic) models from the Zod source and fails on drift (NFR-12).
**Surfaces:** (1) public REST + socket on `services/api`, (2) internal REST on `services/engine`.
**Conventions:** JSON, UTF-8, ISO-8601 UTC timestamps, UUID ids, cursor pagination, camelCase in API; **engine payloads keep the baseline snake_case field names** so stored baseline messages remain valid.

---

## 1. Conventions

### 1.1 Base
| Item | Value |
|---|---|
| Base path | `/api/v1` |
| Auth | Cookie session (`__Host-` prefixed access cookie, host-only on `api.aidcare.pidoxy.com`, `HttpOnly; Secure; SameSite=Lax`) + CSRF double-submit header `X-CSRF-Token` on unsafe methods. `Authorization: Bearer` supported for non-browser clients |
| Request id | Client may send `X-Request-Id`; server always returns one |
| Idempotency | `Idempotency-Key` header (8–128 of `[A-Za-z0-9_-]`) on `POST`s that create: patients, documents, consultations, flags, review resolution. Stored per user for 24 h. Same key + same request → first response replayed with `Idempotent-Replayed: true`; first call still running → `409 CONFLICT` (retryable); same key + different request → `422`; a failed first call releases the key. Socket and REST turns use `clientMsgId` |
| Pagination | `?limit=1..100&cursor=…` → `{ items: [], nextCursor: string|null }` |
| Time | Server returns UTC; client localises |
| Versioning | Path version + `schemaVersion` inside AI payloads |

### 1.2 Error envelope
```json
{ "error": { "code": "VALIDATION_FAILED", "message": "…", "details": [{"path":"dateOfBirth","issue":"future date"}], "requestId": "…", "retryable": false } }
```
| Code | HTTP | Meaning |
|---|---|---|
| `AUTH_REQUIRED` | 401 | no/expired session |
| `FORBIDDEN` | 403 | role/tenant denies |
| `NOT_FOUND` | 404 | (also returned for cross-tenant ids to avoid existence leaks) |
| `VALIDATION_FAILED` | 422 | schema errors |
| `CONFLICT` | 409 | duplicate/ state conflict |
| `RATE_LIMITED` | 429 | with `Retry-After` |
| `PAYLOAD_TOO_LARGE` / `UNSUPPORTED_MEDIA` | 413 / 415 | uploads |
| `ENGINE_UNAVAILABLE` / `ENGINE_TIMEOUT` | 503 / 504 | AI service issues (retryable) |
| `ASR_FAILED` / `ASR_EMPTY` | 502 / 422 | transcription issues |
| `LLM_FAILED` | 502 | generation failed (retryable) |
| `KB_UNAVAILABLE` | 503 | knowledge index not ready |

### 1.3 Roles → permissions (RBAC matrix)
`✓` allowed · `own` own records only · `—` denied. All data access is additionally filtered by `organizationId`.

| Permission | ORG_ADMIN | CLINICIAN | CHW |
|---|---|---|---|
| org.read / org.update | ✓ / ✓ | ✓ / — | ✓ / — |
| users.list | ✓ | ✓ (names, roles) | — |
| users.invite / role.change / deactivate | ✓ | — | — |
| patients.create / update | ✓ | ✓ | ✓ |
| patients.read | ✓ | ✓ | ✓ |
| documents.upload / read | ✓ | ✓ | ✓ |
| consultations.create `TRIAGE` | — | ✓ | ✓ |
| consultations.create `CLINICAL` | — | ✓ | — |
| consultations.read | ✓ (metadata only: no message bodies) | ✓ | ✓ (own + shared) |
| messages.review (accept/edit/dismiss) | — | ✓ | — |
| consultations.escalate | — | ✓ | ✓ |
| reports.generate | ✓ | ✓ | ✓ (triage reports) |
| admin.audit.read / admin.stats.read | ✓ | — | — |
| admin.review-queue | platform reviewers only | — | — |
| flag message | ✓ | ✓ | ✓ |

> Admins managing staff do not see clinical message bodies by default (privacy minimisation). A tenant setting may grant it (P2).

---

## 2. REST endpoints (public API)

### 2.1 Auth
| ID | Method & path | Body → Response | Notes |
|---|---|---|---|
| API-AUTH-01 | `POST /auth/signup-org` | `{orgName, adminFirstName, adminLastName, email, password}` → `201 {pendingVerification:true}` | Replaces `/organization/with-root-user`. Rate-limited (5/h/IP). Sends verification email |
| API-AUTH-02 | `POST /auth/verify-email` | `{token}` → `204` | |
| API-AUTH-03 | `POST /auth/login` | `{email,password}` → `200 {user}` + cookies | Lockout after 10 failures/15 min; generic error |
| API-AUTH-04 | `POST /auth/refresh` | cookie → `204` + rotated cookies | Refresh rotation; reuse detection revokes family |
| API-AUTH-05 | `POST /auth/logout` | → `204` | Revokes session |
| API-AUTH-06 | `POST /auth/forgot-password` | `{email}` → `202` always | |
| API-AUTH-07 | `POST /auth/reset-password` | `{token,password}` → `204` | Single use; revokes sessions |
| API-AUTH-08 | `POST /auth/change-password` | `{current,new}` → `204` | |
| API-AUTH-09 | `GET /auth/me` | → `{user, organization, permissions[], featureFlags}` | |
| API-AUTH-10 | `POST /auth/accept-invite` | `{token, firstName, lastName, password}` → `201` + cookies | Does **not** touch any existing admin session (fixes BD-20) |

### 2.2 Organisation and users
| ID | Method & path | Notes |
|---|---|---|
| API-ORG-01 | `GET /org` · `PATCH /org` | PATCH admin only |
| API-ORG-02 | `DELETE /org` | admin; soft-delete, 30 d retention |
| API-USR-01 | `GET /users?role=&status=` | org-scoped |
| API-USR-02 | `POST /users/invite` `{email, role}` → `201 {inviteId}` | `ORG_ADMIN`; emails link `/accept-invite/<token>` |
| API-USR-03 | `GET /users/invites` · `DELETE /users/invites/:id` | |
| API-USR-04 | `PATCH /users/:id` `{role?, status?}` | revokes sessions on deactivate/role change |

### 2.3 Patients and documents
| ID | Method & path | Notes |
|---|---|---|
| API-PAT-01 | `POST /patients` | body per FR-PAT-01; returns patient; duplicate warnings in `warnings[]` |
| API-PAT-02 | `GET /patients?q=&cursor=&limit=` | search by name/phone; includes `lastConsultation{id,at,urgencyLevel}` |
| API-PAT-03 | `GET /patients/:id` | demographics + background + consent |
| API-PAT-04 | `PATCH /patients/:id` | audited |
| API-PAT-05 | `GET /patients/:id/consultations` | |
| API-DOC-01 | `POST /patients/:id/documents` (multipart `file`) | `202 {documentId,status:"QUEUED"}`; PDF/JPG/PNG ≤ 10 MB |
| API-DOC-02 | `GET /patients/:id/documents` | statuses |
| API-DOC-03 | `GET /documents/:id` | metadata + short-lived signed URL |
| API-DOC-04 | `DELETE /documents/:id` | audited |

### 2.4 Consultations, turns, review
| ID | Method & path | Notes |
|---|---|---|
| API-CON-01 | `POST /consultations` `{patientId, mode, languageSetting}` | server checks role→mode |
| API-CON-02 | `GET /consultations?status=&mine=` | clinician queue uses `status=ESCALATED` |
| API-CON-03 | `GET /consultations/:id` | metadata |
| API-CON-04 | `GET /consultations/:id/messages?cursor=` | |
| API-CON-05 | `PATCH /consultations/:id` `{title?, languageSetting?}` | language change recorded; applies to next turn |
| API-CON-06 | `POST /consultations/:id/escalate` · `POST /consultations/:id/complete` | |
| API-CON-07 | `POST /consultations/:id/turns` | REST equivalent of socket `turn` (used by offline replay). Body per EV-C2S-02. Idempotent by `clientMsgId` |
| API-CON-08 | `POST /consultations/:id/audio` (multipart `audio`, form `language=auto|en|ha|yo|ig|pcm`) | returns `{transcript, asr{provider,model,latencyMs,fallbackUsed,language?}}`; audio deleted after (unless consent) |
| API-REV-01 | `POST /messages/:id/review` `{action:"ACCEPT"|"EDIT"|"DISMISS", note?, edits?}` | clinicians only; sets `reviewState=REVIEWED` |
| API-REV-02 | `POST /messages/:id/flag` `{reason, note?}` | any member; creates `ReviewFlag` |

### 2.5 Reports, speech, translation
| ID | Method & path | Notes |
|---|---|---|
| API-RPT-01 | `GET /consultations/:id/report.pdf` | FR-RPT-01 |
| API-RPT-02 | `GET /consultations/:id/referral-note?format=text|pdf` | English; includes original mixed transcript |
| API-TTS-01 | `POST /tts` `{text, language}` → `audio/mpeg` | authenticated; length ≤ 600 chars; cached per (text,lang,voice) |
| API-TRN-01 | `POST /translate` `{text, source, targets[]}` | used by cross-language rooms |
| API-CFG-01 | `GET /config` | languages, feature flags, ASR providers availability (names only) |

### 2.6 Public (no account)
| ID | Method & path | Notes |
|---|---|---|
| API-PUB-01 | `POST /public/triage/turn` `{sessionId?, languageSetting, text, history[]}` | returns same envelope as engine `TriageTurnResponse` minus patient context |
| API-PUB-03 | `POST /public/human` `{token}` → `{pass, expiresAt}` | **built 2026-11-27** (ADR-25). 404 unless `TURNSTILE_SECRET_KEY` is set. Verifies a Cloudflare Turnstile token; the pass goes in `x-human-pass` on `/public/triage` and `/public/asr`. Without it: a red flag still gets the rule answer, anything else is 403 with `details: [{path: "x-human-pass"}]`. `GET /config` returns `humanCheck: {provider, siteKey}` or `null` |
| API-PUB-02 | `POST /public/asr` (multipart `audio` ≤ 4 MB, `language`) → `{transcript, provider, fallbackUsed}` | **built 2026-11-26.** No cookie, nothing stored; own per-IP limit (`PUBLIC_ASR_PER_IP_10MIN`, default 10) and the shared daily public spend cap; empty speech → `ASR_EMPTY` |
| API-PUB-03 | `POST /public/tts` | |
| API-PUB-04 | `POST /public/triage/sessions` | persist (flag-gated) |
Controls: per-IP + per-device-token rate limits, daily spend cap, bot challenge on first request, body ≤ 64 KB / audio ≤ 5 MB.

### 2.7 Admin and operations
| ID | Method & path | Notes |
|---|---|---|
| API-ADM-01 | `GET /admin/audit?actor=&action=&from=&to=&cursor=` | admin |
| API-ADM-02 | `GET /admin/stats?from=&to=` | aggregates only. **Since 2026-11-27** also `aiCost {days: 30, triages, triageUsd, clinicalUsd, perTriageUsd, budgetPerTriageUsd, overBudget, tokens {input, output}}` (ADR-26) |
| API-ADM-03 | `GET /admin/review-queue?status=OPEN\|RESOLVED\|DISMISSED&reason=&cursor=&limit=` → `{openCount, items[], nextCursor}` · `PATCH /admin/review-queue/:id {status: RESOLVED\|DISMISSED, resolution}` | **built 2026-11-26.** Permissions `review.queue.read` / `review.queue.resolve` (CLINICIAN only: items carry a 200-character excerpt of the flagged message, which is clinical content — ADR-20). Open items oldest first; `raisedBy: null` = raised by the safety rules. Resolving is audited with status and reason only |
| API-OPS-01 | `GET /health` (liveness) · `GET /ready` (DB + engine + job backlog) | unauthenticated; no secrets |
| API-OPS-02 | `GET /metrics` (Prometheus text) | **built 2026-11-26.** Off unless `METRICS_TOKEN` is set; `Authorization: Bearer <token>`; labels are route templates, engine operations and job names only |

---

## 3. Real-time protocol (socket.io, namespace `/ws`)

Handshake: cookie session; **no token in query string**. Origin allow-list (no `*`).

### 3.1 Client → server
| ID | Event | Payload |
|---|---|---|
| EV-C2S-01 | `join` | `{consultationId}` (membership authorised) |
| EV-C2S-02 | `turn` | `{consultationId, clientMsgId, text, inputType:"TEXT"|"VOICE", manualContext?, asrMeta?}` |
| EV-C2S-03 | `setLanguage` | `{consultationId, languageSetting}` |
| EV-C2S-04 | `escalate` | `{consultationId, reason?}` |
| EV-C2S-05 | `leave` | `{consultationId}` |
| EV-C2S-06 | `setViewLanguage` | `{consultationId, language}` (FR-LANG-10) |

### 3.2 Server → client
| ID | Event | Payload |
|---|---|---|
| EV-S2C-01 | `joined` | `{consultation, recentMessages[], participants[]}` |
| EV-S2C-02 | `message` | `{chat}` the persisted user turn |
| EV-S2C-03 | `processing` | `{clientMsgId, stage:"ASR"|"EXTRACT"|"RETRIEVE"|"GENERATE"|"TRANSLATE"}` (optional progress) |
| EV-S2C-04 | `response` | `{chat}` persisted AI turn (schema §4) |
| EV-S2C-05 | `errorMessage` | `{clientMsgId, code, message, retryable}` (fixes BD-07) |
| EV-S2C-06 | `participantJoined` / `participantLeft` | `{user{id,name,role}}` |
| EV-S2C-07 | `escalated` | `{consultationId, by, at}` |
| EV-S2C-08 | `translation` | `{chatId, language, text}` |
| EV-S2C-09 | `documentStatus` | `{documentId, status}` |
| EV-S2C-10 | `info` | `{message}` informational only, never errors |

Ordering guarantees: events for one `clientMsgId` arrive as `message` → (`processing`)* → `response` | `errorMessage`. Reconnect with the same `clientMsgId` returns the existing result (idempotent).

---

## 4. Schemas

### 4.1 `Chat` (public)
```ts
{
  id, consultationId, sender: "USER"|"SYSTEM", authorId?, inputType: "TEXT"|"VOICE",
  userMessage?: string,              // verbatim, mixed language preserved
  manualContext?: string,
  language?: "EN"|"HA"|"YO"|"IG"|"PCM", dominantLanguage?: same,
  triageData?: TriageRecommendationResponseV1,
  clinicalData?: ClinicalSupportResponseV1,
  urgencyLevel?, trafficLight?, urgencySource?,
  reviewState: "DRAFT"|"REVIEWED", reviewedBy?, reviewedAt?, reviewNote?,
  translations?: { [lang]: string },
  meta: { asr?: {provider,model,latencyMs,fallbackUsed}, llm?: {model,promptVersion}, kbVersion?, engineLatencyMs? },
  createdAt
}
```

### 4.2 `TriageRecommendationResponseV1` (engine → API → stored)
Baseline fields are **preserved**; additions are marked +.
```jsonc
{
  "schemaVersion": 1,
  "mode": "chw_triage",
  "input_transcript": "…",                       // verbatim
  "language": "pcm",                             // + declared or detected dominant
  "languages_detected": ["ha","en"],             // + for mixed
  "extracted_symptoms": ["chest pain","fever"],  // English-normalised
  "red_flags": [                                  // +
    {"id":"RF-CHEST-PAIN","matched":"chest dey pain me","lang":"pcm","severity":"URGENT"}
  ],
  "retrieved_guidelines_summary": [{"source":"CHEW Guidelines","code":"5.3.2","case":"Chest pain","score":0.41}],
  "triage_recommendation": {
    "summary_of_findings": "…",                  // localised
    "recommended_actions_for_chw": ["1. …"],     // localised
    "urgency_level": "URGENT",                   // enum (was free text)
    "urgency_label": "Urgent referral to higher facility/hospital", // + human text (legacy-compatible)
    "traffic_light": "RED",                      // +
    "urgency_source": "RULE",                    // + LLM|RULE|BOTH
    "key_guideline_references": ["CHEW Guidelines - Code: 5.3.2, Case: Chest pain"],
    "important_notes_for_chw": ["…"],
    "emergency_instruction": "…"                 // + static phrase-bank text in the output language when RED
  },
  "care_note_en": "…",                           // + English referral note (always English)
  "patient_context_used": {"has_medical_history":true,"has_allergies":false,"has_current_medications":false,"historical_documents_count":2},
  "documents_used": [{"documentId":"…","filename":"lab.pdf"}],  // +
  "meta": {"models":{"extract":"…","recommend":"…"},"promptVersion":"triage-v3","kbVersion":"nso-2025.06-a1b2c3","latencyMs":{"extract":812,"retrieve":43,"recommend":3120}}
}
```
Rules: `urgency_level` is **never lower** than the highest `red_flags[].severity` (urgency floor). If `retrieved_guidelines_summary` is empty, `triage_recommendation.summary_of_findings` must state that no matching standing order was found.

### 4.3 `TriageTurnResponse` (conversation control)
```jsonc
{ "status": "ASKING", "next_question": "How long has the fever lasted?", "language": "ha", "red_flags": [] }
// or
{ "status": "COMPLETE", "result": TriageRecommendationResponseV1 }
```
Both statuses (and the clinical response) may carry `"usage": {"calls": 2, "inputTokens": 3120, "outputTokens": 980, "costUsd": 0.00180, "unpricedModels": []}`: the model cost of this turn, priced by the engine's `LLM_PRICES` (ADR-26). Optional, so an engine without it still validates; the API stores it on the AI message and never returns it in the stored triage data.
`ASKING` is only allowed when no `URGENT/EMERGENCY` red flag has fired; a red flag forces `COMPLETE`.

### 4.4 `ClinicalSupportResponseV1`
Baseline fields preserved:
```jsonc
{
  "schemaVersion": 1, "mode": "clinical_support",
  "transcript": "…",
  "extracted_clinical_info": {
    "presenting_symptoms": [], "symptom_details": {}, "relevant_medical_history": [],
    "relevant_family_history": [], "social_history_highlights": [],
    "current_medications_mentioned": [], "key_examination_findings_verbalized": [], "allergies_mentioned": []
  },
  "manual_context_provided": "…",
  "retrieved_documents_summary": [{"source_type":"Guideline|Textbook|IDSR","source_name":"…","hint":"…","score":0.0}],
  "clinical_support_details": {
    "potential_conditions": [{"name":"…","reasoning":"…","source_ref":["…"]}],
    "suggested_investigations": [{"test":"…","rationale":"…","source_ref":["…"]}],
    "medication_considerations_info": [{"drug_class_or_info":"…","details":"…","source_ref":["…"]}],
    "alerts_and_flags": ["…"],
    "differential_summary_for_doctor": "…"
  },
  "rule_alerts": ["Allergy conflict: patient allergic to penicillin; …"],   // + FR-CLN-06 (P1)
  "historical_context_summary": ["Used text from 'lab.pdf' (Status: COMPLETED)"],
  "documents_used": [], "meta": {}
}
```

### 4.5 `ASRResponse`
```json
{ "text":"…", "provider":"sahara","model":"sahara-2.5","latency_ms":5795,"fallback_used":false,
  "attempts":[{"provider":"sahara","ok":true}], "language_hint":"auto","detected_language":"ha-en?","confidence":null }
```
`confidence` is nullable because providers differ; the fail-safe rules do not depend on it being present.

### 4.6 `TTSResponse`
Binary `audio/mpeg` with headers `X-TTS-Provider`, `X-TTS-Voice`; errors use the error envelope.

---

## 5. Engine internal API (v1)

All routes require `X-Internal-Key` and echo `X-Request-Id`. Not reachable from the internet.

| ID | Method & path | Request | Response |
|---|---|---|---|
| ENG-01 | `POST /v1/asr` | multipart: `audio`, `language` (`auto|en|ha|yo|ig|pcm`), `provider?`, `fallback=true` | `ASRResponse` |
| ENG-02 | `POST /v1/triage/turn` | `{text, language_setting, history[], patient_context?{age,gender,history,allergies,medications}, document_snippets[], manual_context?, org_policy?}` | `TriageTurnResponse` |
| ENG-03 | `POST /v1/clinical/turn` | `{text, language_setting, patient_context, document_snippets[], manual_context?}` | `ClinicalSupportResponseV1` |
| ENG-04 | `POST /v1/translate` | `{text, source, targets[]}` | `{translations:{lang:text}}` |
| ENG-05 | `POST /v1/tts` | `{text, language, voice?}` | audio |
| ENG-06 | `POST /v1/docs/ocr` | `{signed_url, mime}` | `{text, status, provider}` |
| ENG-07 | `GET /v1/providers` | — | `[{kind, name, available, reason}]` (no secrets) |
| ENG-08 | `GET /health` · `GET /ready` | — | liveness · KB integrity + provider availability |
| ENG-09 | `POST /v1/safety/check` | `{text, language_setting}` | `{red_flags[], max_severity}` — deterministic only; used by API for the second-line floor check and by the public offline bundle build |

Backward compatibility with baseline routes (`/triage/process_text/{uuid}` etc.) is **not** maintained; there are no other clients.

---

## 6. Rate limits and quotas (defaults, configurable)

| Scope | Limit |
|---|---|
| Login | 10 / 15 min / IP+email |
| Org signup | 5 / h / IP |
| Authenticated turn | 30 / min / user |
| Authenticated audio | 10 / min / user |
| Public triage turn | 20 / h / IP, 100 / day / device |
| Public ASR/TTS | 10 / h / IP |
| Engine concurrency | 8 simultaneous LLM-bound requests (queue beyond) |
| Daily spend cap (public) | configured per day; at cap, API returns static guidance only |

---

## 7. Contract tests (see [09](09-test-and-acceptance-plan.md))
1. Every endpoint validates request and response against the generated schemas (API tests).
2. Pact-style tests: API's `EngineClient` vs Engine OpenAPI.
3. Golden stored-message fixtures from the baseline (`triageData`, `clinicalData`) must still validate and render.
4. Socket sequence tests: ordering, idempotency, error events, cross-tenant join denied.
