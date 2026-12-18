# 20 — Processor Register and DPA Status

**Status:** Draft register for completion before the pilot. **Not legal advice** — the DPA, region and retention columns need vendor contracts and **[counsel]** review.
**Rule (release gate, [08 §7.3](08-safety-privacy-governance.md)):** **no third party is enabled in production until its row here has a signed/accepted data-processing basis.** The pilot cannot start with any "Blocked" row enabled.
**Linked:** [19 DPIA](19-dpia.md) (P-2, P-4), [08 §7.3 processors](08-safety-privacy-governance.md), [11 Deployment](11-deployment-and-operations.md), [17 Cost model](17-cost-model.md), decision OQ-02 (provider DPAs/region).

---

## 1. How to read this register

- **Function** — what the vendor does in the pipeline.
- **Data sent** — the categories that actually leave our boundary (after minimisation).
- **Role** — sub-processor (processes patient data for us) or infrastructure (hosts it).
- **DPA** — is there a signed data-processing agreement / accepted DPA terms?
- **Region** — where the data is processed/stored; relevant to NDPA cross-border transfer.
- **No-train / zero-retention** — is provider-side training opt-out and minimal retention configured?
- **Gate** — ✅ clear for pilot · ⏳ pending an action · ⛔ blocked (must not be enabled).

Status reflects engineering configuration, not legal confirmation; a ✅ still needs the DPA cell signed.

---

## 2. Register (pilot configuration)

The **pilot is English-only, CHW-only, text-first**. Only the rows marked **enabled for pilot** are in the data path; the rest are in the codebase but off.

| # | Function | Vendor | Role | Enabled for pilot | Data sent | DPA | Region | No-train / zero-retention | Gate |
|---|---|---|---|---|---|---|---|---|---|
| 1 | LLM (recommend + extract) | **OpenAI** (`gpt-5.6-luna`, fallback `gpt-4o-mini`) | sub-processor | **yes** | minimised case text: symptoms, age/gender, history, allergies, meds — **no name/phone/address** | ⏳ accept OpenAI DPA + zero-data-retention | ⏳ confirm (US default) **[counsel]** cross-border | ⏳ set no-training + ZDR | ⛔→⏳ |
| 2 | TTS (spoken reply) | **OpenAI** (`gpt-4o-mini-tts`) | sub-processor | **no** (text-first pilot) | AI reply text (no PHI by design) | ⏳ as row 1 | ⏳ | ⏳ | off |
| 3 | ASR (dictation) | **Intron / Sahara** (`sahara-2.5`) | sub-processor | **optional** (if dictation used; audio discarded after transcription) | audio clip | ⏳ DPA + retention terms | ⏳ confirm | ⏳ no-retention | ⏳ |
| 4 | LLM / ASR alternate | **Google (Gemini)** | sub-processor | **no** | as rows 1/3 | ⏳ | ⏳ | ⏳ | off |
| 5 | ASR local | **MMS** (self-hosted) | — | **no** | audio (stays in our infra) | n/a (self-hosted) | our region | n/a | ✅ when hosted |
| 6 | OCR | **Tesseract** (self-hosted) | — | **yes** (document text) | document images (stay in our infra) | n/a | our region | n/a | ✅ |
| 7 | Web hosting | **Vercel** | infrastructure | **yes** | all request traffic (served app) | ⏳ accept Vercel DPA | ⚠️ region `fra1` today ([11]) — confirm NDPA transfer route | n/a | ⏳ |
| 8 | API hosting | **Railway** | infrastructure | **yes** | all patient data in transit/compute | ⏳ accept Railway DPA | ⏳ confirm region (OQ-06) | n/a | ⏳ |
| 9 | Database | **Postgres host** (OQ-06, undecided) | infrastructure | **yes** | the full patient record at rest | ⏳ DPA + at-rest encryption | ⏳ **choose a region with a lawful transfer basis** | n/a | ⛔ until chosen |
| 10 | Object storage | **S3-compatible** (R2 / S3 / MinIO) | infrastructure | **yes** | uploaded documents at rest | ⏳ DPA + encryption | ⏳ confirm region | n/a | ⏳ |
| 11 | Email | transactional mailer | sub-processor | **yes** | staff email + verification/invite links (no patient PHI) | ⏳ DPA | ⏳ | n/a | ⏳ |
| 12 | Analytics | GA (optional) | sub-processor | **no** (off until consent) | route names + anonymous counters only, **no PHI** ([08 §7.5]) | ⏳ | ⏳ | n/a | off |

⚠️ **Residency is the critical open item** (DPIA P-4). The default hosting regions above are non-Nigerian; NDPA permits cross-border transfer only under specific conditions. Either host in an adequate/approved region or document a lawful transfer basis **[counsel]** before enabling rows 7–10 with real data.

---

## 3. What must be true before the pilot (checklist)

- [ ] Every **enabled** row (1, 3?, 6, 7, 8, 9, 10, 11) has a signed/accepted DPA.
- [ ] OpenAI configured with **no-training** and **zero/short data-retention**; setting recorded.
- [ ] If dictation is used, Sahara ASR retention terms accept **no audio retention**.
- [ ] Database and object-storage **region chosen** (OQ-06) with a documented NDPA transfer basis.
- [ ] Vercel/Railway regions confirmed or transfer basis documented **[counsel]**.
- [ ] Any row still ⛔/⏳ at go-live is **disabled by configuration**, not merely unused.
- [ ] This register attached to the [19 DPIA](19-dpia.md) and the [21 checklist](21-pilot-readiness-checklist.md).

---

## 4. Change control
Adding or swapping a provider is a **Model/provider swap** change ([08 §5]): nightly eval ≥ baseline, cost check, **and a DPA check** — approved by Engineering + the Data Protection Owner. Update this register and re-check the DPIA (P-2/P-4) in the same change.
