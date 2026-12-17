# AidCare CodeSwitch Benchmark Report

**Submission:** MLC (Africa) x Intron Agentic Voice AI Challenge  
**Category:** Health  
**System:** AidCare CodeSwitch  
**Date:** August 6, 2026

## 1. Summary

AidCare CodeSwitch is a voice-driven triage assistant for community health workers (CHWs) operating in multilingual care settings. The benchmark goal was not just to compare transcription quality, but to test whether code-switched speech remains useful for the downstream task that matters in the product: symptom extraction, urgency classification, and English referral-note generation.

This submission includes:

- **1 fully measured validation clip** in Nigerian Pidgin/English from the health domain
- **3 speech models** evaluated on the exact same audio and reference transcript
- **A shared ASR abstraction** between the benchmark harness and the live product
- **A downstream evaluation check** to test whether clinically important handoff decisions are preserved even when transcription differs

The benchmark is intentionally narrow but rigorous: same clip, same reference, same normalization, same downstream task, different ASR providers.

## 2. Models Compared

| Model | Type | Role in Benchmark |
| --- | --- | --- |
| **Intron Sahara 2.5** | API, Africa-focused speech model | Required challenge model |
| **OpenAI gpt-4o-transcribe** | API, global speech model | Commercial comparison baseline |
| **Meta MMS 1B** | Open-source offline speech model | Open-source comparison baseline |

## 3. Benchmark Data

### Validation clip

| Field | Value |
| --- | --- |
| Sample ID | `val-pcm-001` |
| Language pair | Nigerian Pidgin / English |
| Domain | Health symptom report |
| Noise condition | Clean |
| Reference transcript | `BP na high, chest dey pain me since morning, my head too dey turn` |

### Why this clip was used

This clip is representative of a realistic first-contact symptom report in a frontline setting:

- it is short enough for a live demo
- it contains natural mixed-language usage
- it includes clinically meaningful symptoms
- it is difficult enough to expose differences across models

## 4. Method

The benchmark design follows the core fairness principle of **same audio, same reference, same normalization, different models**.

### 4.1 Shared product/benchmark stack

AidCare uses one ASR provider interface for both:

- the live app shown in the demo
- the offline benchmark harness

This matters because the model being benchmarked is the same model serving users in the product experience.

### 4.2 Metrics

We report:

- **WER (Word Error Rate)**, normalized and raw
- **CER (Character Error Rate)**, normalized and raw
- **Latency (ms)**
- **Downstream triage preservation**

### 4.3 Normalization

Normalized scoring applies:

- lowercase conversion
- punctuation stripping
- whitespace collapsing
- Unicode normalization

This prevents superficial punctuation or casing differences from dominating the score.

### 4.4 Downstream evaluation

Because AidCare is an **agentic** application, we also evaluated whether the ASR output still preserved the downstream action needed by the CHW workflow.

The downstream check recorded:

- whether urgency classification matched the gold outcome
- whether referral intent was preserved
- symptom overlap with the gold interpretation

## 5. Quantitative Results

### 5.1 ASR transcription results

| Model | WER (norm) | WER (raw) | CER (norm) | CER (raw) | Avg latency (ms) | Errors |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| **Sahara 2.5** | **0.000** | 0.357 | **0.000** | 0.096 | 5,795 | 0 |
| **OpenAI gpt-4o-transcribe** | 0.143 | **0.214** | 0.040 | **0.058** | **2,872** | 0 |
| **Meta MMS 1B** | 0.500 | 0.571 | 0.180 | 0.250 | 32,997 | 0 |

### 5.2 Downstream task preservation

| Model | Gold urgency | ASR-derived urgency | Referral preserved | Symptom overlap |
| --- | --- | --- | --- | ---: |
| **Sahara 2.5** | Moderate | Moderate | Yes | **1.00** |
| **OpenAI gpt-4o-transcribe** | Moderate | Moderate | Yes | 0.50 |
| **Meta MMS 1B** | Moderate | Moderate | Yes | 0.25 |

## 6. Qualitative Findings

### Sahara 2.5

**Pros**

- Best normalized WER and CER on the measured clip
- Strongest preservation of clinically important symptom wording
- Best symptom overlap in downstream triage interpretation
- Most aligned with the code-switching challenge objective

**Cons**

- Not the fastest model in this benchmark
- Raw punctuation differences still appear in the transcript

**When to use**

Best fit for the production AidCare care flow where code-switched recognition quality matters more than minimum latency.

### OpenAI gpt-4o-transcribe

**Pros**

- Fastest model in the benchmark
- Strong raw transcript quality
- Preserved referral decision correctly

**Cons**

- Missed some clinically relevant phrasing compared with Sahara
- Lower downstream symptom overlap than Sahara

**When to use**

Strong latency-oriented comparison baseline and useful fallback for fast transcription.

### Meta MMS 1B

**Pros**

- Open-source and offline-capable
- Preserved broad referral direction despite lower transcript quality

**Cons**

- Weakest WER/CER performance on the measured clip
- Very high latency in this setup
- Lowest downstream symptom overlap

**When to use**

Useful as an open-source baseline and future low-resource/offline exploration path, but not yet the best fit for the current product experience.

## 7. Interpretation

Three conclusions stand out:

1. **Sahara performed best on normalized code-switched recognition** for the measured validation clip.
2. **OpenAI offered the best latency**, but with weaker symptom fidelity than Sahara.
3. **All three models preserved the referral decision**, but only Sahara preserved the full symptom set cleanly enough to best support the downstream CHW handoff.

For this application, the most important outcome is not merely transcript similarity. It is whether the ASR output remains clinically usable inside the triage workflow. On that criterion, Sahara gave the strongest overall result.

## 8. Fairness, Robustness, and Scope

This benchmark is intentionally scoped as a **tight, fully reproducible validation slice**, not a claim of final large-scale coverage.

Current scope:

- 1 measured validation clip
- 1 language pair
- 1 domain
- 1 noise condition

Why this is still useful:

- it gives a controlled like-for-like comparison
- it validates the benchmark harness end to end
- it connects ASR quality directly to downstream task performance
- it is ready to scale to broader AfriSwitchCare-style evaluation

Planned scale-up path:

- additional Hausa-English, Yoruba-English, and Igbo-English clips
- multiple speakers and accent conditions
- clean vs noisy capture conditions
- device-level variation
- larger fairness slices by language pair and recording condition

## 9. Product Relevance

AidCare is not a passive transcription demo. The system turns mixed-language symptom speech into:

- extracted symptoms
- urgency classification
- recommended next steps
- an English referral note for CHW handoff

That is why the benchmark includes a downstream preservation check. The transcript only matters insofar as it supports the care action that follows.

## 10. Conclusion

AidCare CodeSwitch demonstrates that a voice-driven health workflow can be both:

- **agentic**, because speech triggers a real downstream care action
- **benchmarkable**, because ASR quality is compared fairly across models on the same code-switched input

On the measured validation clip, **Intron Sahara 2.5** delivered the best normalized recognition quality and the strongest preservation of clinically relevant symptom content, making it the best overall fit for the current AidCare care workflow.

## Appendix A. Measured Validation Clip Outputs

### Reference

`BP na high, chest dey pain me since morning, my head too dey turn`

### Sahara 2.5

`BP na high. Chest dey pain me since morning. My head too dey turn.`

### OpenAI gpt-4o-transcribe

`BP na high, chest dey pain me since morning, my head today turn.`

### Meta MMS 1B

`bepenahy shest dey pain mi since morning my head today turn`

## Appendix B. Reproducibility Note

The benchmark harness, metrics, and report generator are implemented in:

- [services/engine/benchmark/README.md](/Users/mac/Desktop/career/code/aidcare/services/engine/benchmark/README.md)
- [services/engine/benchmark/results/REPORT.md](/Users/mac/Desktop/career/code/aidcare/services/engine/benchmark/results/REPORT.md)
- [services/engine/benchmark/results/per_sample.csv](/Users/mac/Desktop/career/code/aidcare/services/engine/benchmark/results/per_sample.csv)
- [services/engine/benchmark/results/downstream_per_sample.csv](/Users/mac/Desktop/career/code/aidcare/services/engine/benchmark/results/downstream_per_sample.csv)
