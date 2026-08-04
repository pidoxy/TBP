# AidCare CodeSwitch — Voice Triage for How Nigeria Actually Speaks

**PRD & Challenge-Adaptation Plan**
Version 1.0 · Date: 2026-08-04 · Status: Draft for build
Challenge: **MLC (Africa) × Intron Agentic Voice AI Challenge** — Deep Learning Indaba 2026
Category: **Health** (community health / patient intake / clinical documentation)

> ⏰ **Hard deadline: Aug 6, 2026, 1:00 PM WAT.** Finalists present live Aug 7 (Main Plenary Hall). Workshop prizes: $1,200 / $800. Submission can then carry into the extended **Sahara CodeSwitch Africa Challenge** (build through mid-Sept, winners Oct 1, $10,000 pool). This PRD scopes a **shippable Aug 6 MVP** and a **roadmap to mid-September**.

---

## 0. TL;DR

**AidCare CodeSwitch** is a voice-driven agentic triage copilot for Nigerian Community Health Workers (CHWs). A CHW (or patient) speaks naturally — mixing Hausa/Yoruba/Igbo/Pidgin *with* English in the same sentence — and the app doesn't just transcribe: it **runs a downstream clinical action**. It gathers symptoms conversationally, retrieves the matching Nigerian national standing-order guideline, produces a structured **triage decision (urgency + differential + referral)**, and **auto-fills a referral/handover note** the CHW acts on.

It is built as a **new app (`apps/codeswitch`) in the existing AidCare monorepo, reusing the `services/engine` ML pipeline and `services/api` boundary** — so we inherit a working agentic triage flow and 5-language TTS on day one, and spend our two days on the two things the challenge actually judges: **code-switching robustness** and a **rigorous multi-model ASR benchmark**.

The one hard pivot from the existing AidCare design: today the app forces the user to *pick one language* and forbids the model from mixing. The challenge is the opposite of that. CodeSwitch **embraces mixed-language input**, and we **measure** which speech model survives it — benchmarking **Intron Sahara** against **OpenAI (GPT-4o-transcribe / Whisper)** and **Google Chirp/USM** (plus **Meta MMS** as an open-source, offline-capable bonus) on Intron's **AfriSwitchCare** medical code-switch dataset, using **WER + CER** per Intron's benchmarking framework.

---

## 1. The problem (and why it's real)

Across Nigeria, health conversations are **code-switched by default**. A patient describes chest symptoms in Hausa but says "chest pain," "BP," and "since Monday" in English. A CHW documents in Pidgin. Nigerian Pidgin is *itself* a continuous English–substrate mix. Monolingual ASR — the kind that expects you to declare one language and stick to it — degrades exactly here, in the low-resource, high-stakes settings where voice tools are most needed.

The current AidCare triage engine already assumes a single declared language (`ha` | `yo` | `ig` | `pcm` | `en`) and *instructs the model to respond in that language only* (`services/engine/aidcare_pipeline/multilingual.py`). That is the wrong assumption for real speech. **CodeSwitch fixes the assumption and proves the fix with numbers.**

### Target users & population
- **Primary:** Nigerian CHWs / CHEWs / CHOs doing community and maternal-health visits, patient intake, and referrals — often offline or on low bandwidth.
- **Secondary:** The patient themselves (self-service intake in their own mixed language).
- **Population scale:** Nigeria has tens of thousands of frontline CHWs serving ~200M people across 500+ languages; the four we cover (Hausa, Yoruba, Igbo, Pidgin) + English reach the large majority of the population. This is the "real problem for a meaningful population" the judges reward.

---

## 2. What we're building (the product)

### 2.1 The agentic loop — voice *drives an action*, not just transcription

This is judging criterion #1 ("Is the solution agentic?"). Our voice input drives a real downstream clinical workflow:

```
🎙️ Code-switched speech (CHW or patient)
   │
   ▼
[1] ASR  ── pluggable provider (Sahara | OpenAI | Google | MMS)  → mixed-language transcript
   │
   ▼
[2] Conversational symptom-gathering agent  → asks ONE focused follow-up at a time
   │                                           (multi-turn, urgency-aware, auto-completes)
   ▼
[3] Symptom extraction  → structured clinical fields (English-normalized JSON)
   │
   ▼
[4] RAG over Nigerian national standing orders (CHEW/CHO)  → matched guideline
   │
   ▼
[5] TRIAGE DECISION  → urgency level · differential · recommended action · referral
   │
   ▼
[6] AGENTIC ACTION  → auto-fills a referral/handover note + routes:
                       • red-flag → escalate ("go to nearest clinic now") in patient's language
                       • else → generate spoken + written referral the CHW hands off
   │
   ▼
🔊 Response spoken back (TTS) in the patient's dominant language
```

Steps 2–6 already exist in `services/engine` (`/naija/*`, `recommendation.py`, `soap_generation.py`, `handover_generation.py`, `rag_retrieval.py`). We are **re-pointing** them at a code-switch-tolerant front of pipeline and adding the **benchmark + provider abstraction**. The "spoken-language form-filler" and "voice-driven triage tool" are literally two of the challenge's named examples of agentic apps — we do both.

### 2.2 The code-switch capability (the new thing)

1. **Provider-agnostic ASR** — a thin `ASRProvider` interface so any of the benchmarked models can transcribe the live app. Default the *product* to the best code-switch performer from our benchmark (hypothesis: Sahara), with automatic fallback.
2. **No forced monolingual output** — replace the "respond in language X only" prompts with **"respond in the patient's dominant language, mirroring their code-switching naturally."** Detect the dominant language from the transcript rather than a dropdown (dropdown becomes an optional override).
3. **Code-switch-aware urgency detection** — the existing multilingual `URGENT_KEYWORDS` list already spans all 5 languages; extend it with mixed-phrase red flags ("chest dey pain me since…").

### 2.3 Out of scope for Aug 6 (roadmap items)
Finetuning our own model on adaptation-lab credits; streaming/real-time ASR; the full supervisor dashboard from `AIDCARE_MULTILINGUAL_AND_FRONTLINE_PLAN.md`; languages beyond the core five.

---

## 3. Architecture — reuse, don't rebuild

**Decision (locked with PO): new app in the monorepo, reuse the engine.** We add a thin new frontend surface and a benchmark + ASR-abstraction layer; the heavy ML pipeline stays in `services/engine`, still behind `services/api`.

```
apps/codeswitch/                 ← NEW: challenge demo UI (voice in, triage out, model picker)
services/api/                    ← REUSE: single boundary; add /asr/provider passthrough
services/engine/
  aidcare_pipeline/
    asr/                         ← NEW: provider abstraction
      base.py                    ← ASRProvider interface: transcribe(audio, lang_hint?) -> {text, meta}
      openai_whisper.py          ← wraps existing transcription.py (whisper-1 + gpt-4o-transcribe)
      sahara.py                  ← Intron Sahara (file-upload; streaming later)
      google_chirp.py            ← Google Chirp/USM
      mms.py                     ← Meta MMS (open-source, local — offline/bonus)
      registry.py                ← name -> provider; used by app AND benchmark
    multilingual.py              ← EDIT: drop "respond in one language only"; dominant-lang mirror
    (recommendation / rag / soap / handover / tts — UNCHANGED, reused)
  benchmark/                     ← NEW: the challenge's benchmark harness
    run_benchmark.py             ← loads AfriSwitchCare/AfriSwitch, runs each provider, WER+CER
    metrics.py                   ← WER/CER (normalized + unnormalized), per-language, per-SNR
    report.py                    ← emits markdown + CSV → Benchmark Report deliverable
    datasets.py                  ← loaders for AfriSwitchCare, AfriSwitch, LyngualLabs
```

**Why this shape:** the benchmark and the live app **share one `ASRProvider` registry**, so "the model we benchmarked" and "the model serving users" are provably the same code path — a strong technical-execution signal for judges.

---

## 4. The benchmark (challenge requirement #2 — the heart of the score)

> "Benchmark performance on code-switched audio input across **at least three speech models, including an Intron Sahara API, and at least two other models** of the team's choice."

### 4.1 Models (we run 3 required + 1 bonus)

| # | Model | Type | Why it's in the comparison |
|---|-------|------|----------------------------|
| 1 | **Intron Sahara v2.5** | Commercial, African-optimized | **Required.** Purpose-built for African accents + code-switch; our hypothesized product default. |
| 2 | **OpenAI GPT-4o-transcribe** (+ `whisper-1` baseline) | Commercial, global | Already integrated in AidCare; strong global baseline that expects monolingual input — the contrast that *shows* the code-switch gap. |
| 3 | **Google Chirp / USM** | Commercial, multilingual | Broad African-language coverage; a second global contender so the comparison isn't OpenAI-vs-Sahara alone. |
| 4 | **Meta MMS** *(bonus)* | **Open-source, runs locally** | Scores the challenge's explicit bonuses: open-source coverage **and** offline / low-bandwidth readiness for rural CHWs. |

*(If time is tight on Aug 6, ship models 1–3 for the required trio and add MMS in the mid-Sept roadmap. Model choice is provider-swappable by design.)*

### 4.2 Data
- **Primary corpus: `intronhealth` AfriSwitchCare** — Africa's first *medical* code-switching dataset (10 languages). Directly on-domain for our Health vertical. Filter to Nigerian pairs (Hausa/Yoruba/Igbo/Pidgin ↔ English).
- **Secondary: AfriSwitch** (general, 12+ pairs) for breadth, and **LyngualLabs Yoruba–English** as an honorable-mention cross-check.
- **Our own consented samples** (see §5) for a small in-domain CHW slice.

### 4.3 Metrics & method (aligned to Intron's `Intron-Multimodal-Benchmarking`)
- **WER and CER**, both **normalized and unnormalized** (their framework's four core metrics).
- **Sliced by** language-pair, accent/country, and **SNR / noise condition** — so we can report *fairness*, not just an average (a judging criterion: "quality **and fairness** of the benchmark comparison").
- Same audio, same reference transcripts, same normalization for every model → apples-to-apples.
- Also log **latency** and **cost per minute** per provider (product-quality + technical-execution criteria).

### 4.4 Output → the "Benchmark Report" deliverable
`benchmark/report.py` emits a markdown report + CSV: a headline table (model × WER/CER/latency/cost), per-language and per-SNR breakdowns, and a **pros/cons paragraph per model** (the requirement is explicit about "pros and cons of using each"). Charts generated with the `dataviz` conventions.

---

## 5. Benchmark audio samples + metadata (deliverable, optional-but-bonus)

We will collect a small, **consented, de-identified** set of code-switched CHW/patient utterances (target ~20–40 clips) to complement the public datasets.

- **Consent & de-identification:** verbal consent recorded separately; no names/addresses/IDs in clips; speakers anonymized to IDs.
- **Metadata schema per clip** (challenge-required fields): `language_pair` (e.g. `ha-en`), `domain` (health/CHW), `accent_country`, `device_type`, `noise_condition`, `duration_s`, `consent=true`, `speaker_id`.
- Stored as `data/codeswitch_samples/*.wav` + `manifest.csv`. Only shared if consent permits.

---

## 6. Ethics, safety & inclusion (deliverable + judging criterion)

- **Consent & privacy:** explicit consent for any recorded audio; de-identification before storage; no PII in transcripts sent to third-party ASR; samples shared only when consent covers it.
- **Safety / fail-safe:** triage is **decision-support, not diagnosis.** Red-flag detection **fails safe** — on any high-urgency signal (or low model confidence) the app delivers a deterministic "seek immediate care / go to nearest clinic" message in the patient's language and flags for a human, per the risk-gate principle already in `AIDCARE_MULTILINGUAL_AND_FRONTLINE_PLAN.md §B.4`. Never let a high-risk case ride on the AI alone.
- **Bias awareness:** the benchmark is itself our fairness instrument — we report per-language and per-noise error, surfacing where each model under-serves specific Nigerian speakers instead of hiding it in an average.
- **Dignity & inclusion:** the whole premise is meeting people in the language they actually speak; low-bandwidth/offline (MMS) keeps rural CHWs included.
- **Responsible data use:** public datasets used under their licenses; no scraping; API keys server-side only (never in the browser), consistent with the existing `services/api` boundary.

---

## 7. Deliverables checklist (map to submission requirements)

| # | Required deliverable | Our artifact | Status |
|---|----------------------|--------------|--------|
| 1 | Solution Description | This PRD → condensed into a 1–2 page write-up | ⬜ derive from PRD |
| 2 | Demo video (unlisted/public YouTube) | Screen-record: code-switched speech → live triage + referral action; show model-picker | ⬜ record Aug 5–6 |
| 3 | Docs (code / technical) | This repo + README for `apps/codeswitch` + `benchmark/` | ⬜ |
| 4 | **Benchmark Report** (3+ models, pros/cons) | `benchmark/report.py` output (table + per-language/SNR + pros/cons) | ⬜ core build |
| 5 | Ethics / Inclusion note | §6 above → standalone 1-pager | ⬜ derive |
| 6 | Benchmark Audios + metadata *(optional)* | `data/codeswitch_samples/` + `manifest.csv` | ⬜ stretch |

---

## 8. Build plan for Aug 6 (two days)

Ordered so we always have a submittable state; benchmark first because it's the highest-scored, least-risky-to-fake piece.

**Prereqs (do immediately):**
- ✅ Register the team (forms.gle link) + request **Sahara API key** at `voice.intron.io → Developers`.
- ✅ Request **adaptation-lab credits** (for the Sept finetuning roadmap) via the Google Form.
- ✅ Confirm access to AfriSwitchCare on Hugging Face (`intronhealth` org).

**Day 1 — benchmark + providers (the score):**
1. `asr/base.py` + `registry.py`; wrap existing Whisper into `openai_whisper.py` (near-free — code exists).
2. `sahara.py` (file-upload/batch), `google_chirp.py`. Smoke-test each on 1 clip.
3. `benchmark/datasets.py` load AfriSwitchCare (Nigerian pairs) + `metrics.py` (WER/CER).
4. `run_benchmark.py` end-to-end on a subset (e.g. 50–100 clips/model) → first numbers.
5. `report.py` → **Benchmark Report v1**. ← *submittable milestone*

**Day 2 — agentic app + demo + writeups:**
6. `apps/codeswitch` minimal UI: mic/upload → transcript → live triage → referral note; ASR model picker.
7. Edit `multilingual.py`: dominant-language mirroring instead of forced-monolingual; wire code-switch urgency.
8. Add MMS provider *if* time remains; else roadmap it.
9. Record demo video; write Solution Description + Ethics note from this PRD.
10. Final benchmark run on the full subset; regenerate report; collect any consented samples.

**Cut lines if we run short:** drop MMS (keep 3 models); drop our own audio samples (optional deliverable); keep the demo to the single strongest code-switched example.

---

## 9. Roadmap → Sahara CodeSwitch Africa Challenge (mid-Sept, $10k)

- **Finetune** an open model (MMS/Whisper) on AfriSwitchCare + our CHW samples using **adaptation-lab credits**; add it as a 5th benchmarked (fine-tuned) model — directly earns the "fine-tuned model" bonus.
- **Streaming ASR** (Sahara websocket) for real-time CHW dictation.
- **Offline mode:** on-device MMS for zero-bandwidth rural use.
- **Expand** beyond the core five languages; deepen the supervisor/escalation loop from the Frontline plan.
- Fold the winner back into the main AidCare product as the default multilingual voice path.

---

## 10. Open decisions & risks

| Item | Note |
|------|------|
| **Sahara access latency** | Whole benchmark blocks on the API key. Register *first thing*; if delayed, build the harness + run the 2 other models, drop Sahara in the moment keys land (provider abstraction makes this a config change). |
| **AfriSwitchCare license/size** | Confirm license permits benchmarking + any redistribution; confirm we can pull enough Nigerian-pair clips. Fallback: AfriSwitch + LyngualLabs + our own samples. |
| **Google Chirp vs Meta MMS as model #3** | Chirp = easier commercial contrast; MMS = open-source/offline bonus but heavier to run. Recommend Chirp for the required trio, MMS as bonus. Swappable. |
| **Demo realism** | Live mic in a noisy hall is risky; pre-record the canonical code-switched clip AND support live mic. |
| **Scope creep** | The supervisor dashboard / cross-language translation from the older Frontline plan are *not* in the Aug 6 cut. |

---

## 11. Appendix — links & references

- Challenge & rules: `intron.io/compete` · register: team Google Form
- Sahara API docs: `docs.voice.intron.io` (keys: `voice.intron.io → Developers`)
- Benchmark framework: `github.com/intron-innovation/Intron-Multimodal-Benchmarking` (WER/CER, 9-model reference incl. Sahara, GPT-4o-transcribe, Azure, Google Medical STT, Gemini, Qwen3, Meta OmniCTC/OmniLLM, Gemma)
- Datasets: `huggingface.co/collections/intronhealth/code-switching` — AfriSwitch, **AfriSwitchCare (medical)**, LyngualLabs Yoruba-English; related: `intronhealth/afrispeech-dialog`
- Reused AidCare internals: `services/engine/aidcare_pipeline/{transcription,multilingual,tts_service,recommendation,rag_retrieval,handover_generation}.py`; single boundary `services/api/src/lib/engine.ts`
- Contact for sensitive questions: `ayomide@intron.io`; WhatsApp group first for the rest.
</content>
</invoke>
