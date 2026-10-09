# AidCare CodeSwitch — ASR Benchmark Report

Code-switched Nigerian speech · **3 models** · **1 samples** · Health / CHW-triage vertical.

Metrics: **WER** and **CER**, normalized and unnormalized (lower = better). Same audio, same references, identical normalization across every model.

## Overall

| Model | WER (norm) | WER (raw) | CER (norm) | CER (raw) | Avg latency (ms) | Errors |
| --- | --- | --- | --- | --- | --- | --- |
| sahara | 0.000 | 0.357 | 0.000 | 0.096 | 5795 | 0 |
| openai | 0.143 | 0.214 | 0.040 | 0.058 | 2872 | 0 |
| mms | 0.500 | 0.571 | 0.180 | 0.250 | 32997 | 0 |

**Best overall (WER norm):** `sahara`.

## Per language (fairness)

| Model | pcm WER |
| --- | --- |
| mms | 0.500 |
| openai | 0.143 |
| sahara | 0.000 |

## Per noise condition (robustness)

| Model | clean WER |
| --- | --- |
| mms | 0.500 |
| openai | 0.143 |
| sahara | 0.000 |

## Pros & cons per model

_Fill from the numbers above + qualitative transcript review._

### mms
- **Pros:** 
- **Cons:** 
- **When to use:** 

### openai
- **Pros:** 
- **Cons:** 
- **When to use:** 

### sahara
- **Pros:** 
- **Cons:** 
- **When to use:** 

## Method

- One `ASRProvider` interface; the same providers serve the live app.
- WER/CER via Levenshtein over word/char sequences; normalization = NFKC + lowercase + punctuation-strip + whitespace-collapse.
- Failed calls are recorded as errors (excluded from score means), not silently dropped.
