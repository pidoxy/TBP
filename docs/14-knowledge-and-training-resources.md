# 14 — Knowledge and Training Resources

**Why this exists:** the original intent ([03 §7](03-history-and-stability.md)) is that AidCare's medical intelligence comes from **named, trustworthy, locally relevant sources** — and that it *learns* from provider feedback. This document fixes (a) which resources feed the system, (b) what "training" means in Core, and (c) the permissions and data-governance each resource needs before it may be used.
**Authoritative data:** [`data/knowledge/sources.json`](../data/knowledge/sources.json) (the register). **Gate:** `python scripts/knowledge/verify_sources.py --profile production` must pass before any release (TC-KB-05).
**Requirements:** FR-KB-01…06, FR-CLN-08, FR-ADM-06, FR-MIX-08/10 · **Hazards:** HZ-23.

---

## 1. Principles
1. **Only listed sources.** Nothing enters the retrieval index, evaluation sets or any training run unless it has a register entry.
2. **Permission before production.** Each source has a recorded licence/permission. The production profile of the verifier fails if any in-repo, production-use source is not `VERIFIED`.
3. **Local first.** Prefer Nigerian government and professional-body documents (national standing orders, IDSR, NEML) over foreign commercial texts.
4. **Provenance is shown.** Every output cites the source document, section/code and edition; the knowledge-base version is stamped on each AI message (`kbVersion`).
5. **No patient data in training** without explicit consent, de-identification, a DPIA, and governor approval (§4).

## 2. The register today (2026-10-09)

| ID | Resource | Intended use | In repo | Permission | Blocking issue |
|---|---|---|---|---|---|
| KB-NSO-CHEW | National Standing Orders — CHEWs (CHPRBN + NPHCDA, 2024) | production retrieval | yes | UNVERIFIED | confirm digitised-derivative use |
| KB-NSO-CHO | National Standing Orders — CHOs (2024) | production retrieval | yes | UNVERIFIED | same |
| KB-NSO-JCHEW | National Standing Orders — Junior CHEWs | none (OQ-08) | yes (`parsed/`) | UNVERIFIED | scope decision |
| KB-IDSR-NG | Nigeria IDSR Guidelines (NCDC) | production retrieval | yes — **5 of many diseases** | UNVERIFIED | confirm terms; extend coverage |
| **KB-OHCM-EXTRACT** | **Oxford Handbook of Clinical Medicine 11th ed. — 18 condition summaries** | production retrieval (clinical) | yes | **NOT_PERMITTED** | **blocker HZ-23: licence from OUP or remove** |
| KB-WHO-GUIDELINES | WHO guidelines (to select) | production retrieval | no | UNVERIFIED | select docs; WHO texts are typically CC BY-NC-SA 3.0 IGO (non-commercial) — check against the business model |
| KB-NEML | National Essential Medicines List | production formulary (FR-CLN-08) | no | UNVERIFIED | obtain edition + permission; clinical sign-off (OQ-13) |
| KB-FEEDBACK | Clinician corrections, flagged outputs | evaluation + KB backlog | no | UNVERIFIED | consent/contract clause; de-identification |
| SPEECH-AFRISWITCHCARE | AfriSwitchCare medical code-switch speech (Intron, HF) | ASR + downstream evaluation | no | UNVERIFIED | access + licence; is fine-tuning allowed? |
| SPEECH-AFRISWITCH | AfriSwitch general code-switch speech | ASR evaluation | no | UNVERIFIED | licence |
| SPEECH-LYNGUAL-YO-EN | LyngualLabs Yoruba–English | ASR evaluation | no | UNVERIFIED | licence |
| SPEECH-OWN-CLIPS | AidCare consented clips (validation slice) | ASR + downstream evaluation | manifest only | UNVERIFIED | per-speaker consent on file; n = 1 so far |
| SYN-CONVERSATIONS-10 | 10 synthetic doctor–patient conversations (ChatGPT, 2025-05) | triage/clinical fixtures | no | UNVERIFIED | import; check generator terms |

Coverage reality check: CHW index = 181 chunks; clinical index = 199 (≈18 from the textbook extract); IDSR = 5 diseases. **This is far thinner than the vision implies.** FR-KB-03/04 and the acquisition plan (§5) address it.

## 3. What "training the model" means in Core

| Mechanism | In Core 1.x? | How |
|---|---|---|
| **Knowledge grounding (RAG)** over governed sources | **Yes — the main "learning"** | Deterministic KB build from the register; versioned `kbVersion`; retrieval eval (FR-KB-04) |
| **Feedback loop** (original "learning system") | **Yes** | Clinician review/dismiss/flag (FR-CON-06, FR-ADM-04) → reviewer triage → new **evaluation cases** and **KB backlog** items (FR-ADM-06). Improvements ship as prompt/lexicon/KB changes under change control (docs/08 §5) |
| **ASR adaptation / fine-tuning** (code-switch) | **Planned, gated** | Evaluate providers first (FR-MIX-08). Fine-tuning (e.g., the Sahara adaptation programme, credits already requested in the challenge) only on **licensed** datasets or **consented, de-identified** own clips (FR-MIX-10) |
| **LLM fine-tuning** | **No** | Not justified for Core 1.x: grounding + safety layer + provider choice cover the need. Revisit only if evals show a persistent gap that prompts/retrieval cannot close, and only on synthetic or consented data |
| **Training on patient data** | **No** (default) | Requires explicit patient consent, de-identification, DPIA, governor and data-owner approval; opt-in per organisation |
| **Automatic online learning** | **Never** | Model behaviour changes only through reviewed, versioned releases |

### 3.1 Training/evaluation data governance
- **Consent** (FR-MIX-10): explicit, recorded per speaker; covers evaluation vs training separately; withdrawable.
- **De-identification:** no names, phone numbers, addresses or IDs in clips or transcripts; speaker ids pseudonymised.
- **Metadata** per clip: `language_pair, domain, accent_country, device_type, noise_condition, duration_s, consent, speaker_id`.
- **Segregation:** evaluation/training audio lives outside the production database and outside git; access is logged; deletion on request.
- **Synthetic data:** allowed for fixtures and tests; labelled synthetic; never presented as clinical evidence.
- **Licences:** public datasets are used under their licences; evaluation-only licences are not used for training.

## 4. Knowledge-base pipeline (WP-29)
```
data/knowledge/sources.json  ──verify (licence, checksum)──▶  build_index (deterministic chunking + embeddings)
        │                                                          │
        └── kbVersion = <name>-<yyyy.mm>-<hash8> ◀────────────────┘   manifest.json (source checksums, chunk counts, embed model)
Artifacts are built in CI/Docker; the engine refuses to start on an integrity mismatch (FR-KB-02).
```
Rules: sources are chunked by guideline entry (case/section/code preserved) so citations stay exact; the production build runs the verifier in `production` profile; adding a source requires a register entry, clinical sign-off, and a retrieval-eval pass.

## 5. Acquisition and permission plan (owner actions)

| # | Action | Owner | Unblocks |
|---|---|---|---|
| A1 | Ask CHPRBN/NPHCDA (and FMoH) for written permission to use the 2024 National Standing Orders (CHEW, CHO, JCHEW) in AidCare, including digitised derivative and AI use | Owner | KB-NSO-* → VERIFIED |
| A2 | Ask NCDC for IDSR reuse terms; obtain the full guideline to cover all notifiable diseases | Owner | KB-IDSR-NG |
| A3 | **Decide on OHCM:** license from Oxford University Press, or remove the 18 extracts from the production index and replace from open/government sources | Owner + counsel | HZ-23 |
| A4 | Select WHO documents and record per-document licences; check non-commercial terms | Owner + governor | KB-WHO-GUIDELINES |
| A5 | Obtain the current NEML (and any state formularies) + permission; name the clinician who will sign off dosing content | Owner + governor | FR-CLN-08 |
| A6 | Confirm access and terms for AfriSwitchCare / AfriSwitch / LyngualLabs; ask Intron whether adaptation/fine-tuning is allowed on them | Owner | ASR training/eval |
| A7 | Draft the consent form for speech collection and for feedback reuse | Counsel + governor | FR-MIX-10, FR-ADM-06 |
| A8 | Record clinician-authored test cases (≥ 30/language pair; ≥ 50 red-flag phrases/language) | Governor + native speakers | eval gates |

## 6. Repository hygiene findings (found while building the register)
- **Public git history contains test uploads with personal documents** (`aidcare-backend/patient_documents_storage/…`, Engine commit `f2ecffd`, 2025-06-10): a PDF named *…School_ID.pdf* and an invoice. They are the owner's own test files, but they are in **public** history (and in the retained `pidoxy/Engine` clone network). Options, in order of effort: (1) accept and delete the files from the tip (done in Core: the folder no longer exists); (2) rewrite history with `git filter-repo` and force-push — **destructive and outward-facing; do only with the owner's explicit approval and after backing up**; (3) rotate anything that could be derived from those documents.
- The original NSO PDFs were committed at `7e1053b` and remain in history — acceptable only if A1 confirms permission.
- `services/engine/data/` mixes sources, indexes and speech samples. WP-29 moves sources under `data/knowledge/` and builds indexes as artifacts.

## 7. Done in this change
`data/knowledge/sources.json` (13 entries) · `scripts/knowledge/verify_sources.py` (+10 tests) · CI step · production gate (currently **blocked by design**: 0/6 production sources verified).

## 8. Knowledge strengthening pass (2026-10-09)

- **JCHEW** is now in the retrieval index (chw scope, family weight 0.9). CHEW/CHO/JCHEW **full text** (449/549/437 chunks) is extracted from the official PDFs by `scripts/knowledge/extract_nso_pdfs.sh` into `data/knowledge/raw/` (git-ignored; register status `local-only`, checksum verified when present). Without the extracts the build falls back to the digitised summaries.
- **OHCM** extract stays out of the lexical build (NOT_PERMITTED, HZ-23).
- Measured quality (`python eval/retrieval/run.py`): full text hit@3 0.95, summary-only 0.68; every one of 14 off-topic queries is rejected at the default `RETRIEVAL_MIN_RELEVANCE=0.6`, so the engine answers "No matching standing order" instead of guessing. Known gap: adult sexual assault (the NSO files it under childhood only).
- Safety: the **dose guard** (`v1/dose_guard.py`) replaces any generated dose/frequency not present verbatim in retrieved text.
- **Added with owner approval (2026-10-09), clinical mode only:** WHO IMCI chart booklet 2014 (5.3 MB, 80 pp; 96 chunks) and NCDC IDSR Technical Guidelines 3rd ed. 2019 (5.1 MB, 616 pp; 901 chunks). Both are `local-only` and UNVERIFIED in the register (WHO text is CC BY-NC-SA IGO: non-commercial). They are "reference families": retrieval gives them coverage-only relevance ×0.8 so large generic text cannot outrank the NSOs or leak off-topic answers. With them: hit@3 0.97 on 66 queries, off-topic max relevance 0.58, default gate raised to 0.65.
- **Could not be fetched:** Nigeria NEML 7th ed. (policyvault.africa does not resolve from the dev machine), WHO sick-young-infant booklet 2019 (iris.who.int blocks scripted downloads), Nigeria malaria guidelines 4th ed. 2020 (nmcp.gov.ng exposes no PDF link). Owner can download these manually into `data/knowledge/raw/dl/`; then run `scripts/knowledge/extract_nso_pdfs.sh` and add a loader entry.
