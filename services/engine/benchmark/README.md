# AidCare CodeSwitch — ASR Benchmark

Benchmarks ≥3 speech models on **code-switched Nigerian audio** for the
MLC (Africa) × Intron Agentic Voice AI Challenge (Health / CHW-triage vertical).

The benchmark and the live app share **one** ASR abstraction
(`aidcare_pipeline/asr/`), so the model we benchmark is the model that serves users.

## Models

| name | what | needs |
| --- | --- | --- |
| `sahara` | Intron Sahara v2.5 (required) | `SAHARA_API_KEY` (voice.intron.io → Developers) |
| `openai` | OpenAI `gpt-4o-transcribe` | `OPENAI_API_KEY` ✅ |
| `gemini` | Google Gemini multimodal STT | `GOOGLE_API_KEY` ✅ |
| `mms` | Meta MMS `facebook/mms-1b-all` (open-source, offline) | `torch`+`transformers` ✅ |

Check what's runnable right now:

```bash
cd services/engine
python -c "from aidcare_pipeline.asr import available_providers; import json; print(json.dumps(available_providers(), indent=2))"
```

## Run

Run from `services/engine` with the engine `.env` loaded.

```bash
# Local samples (your own consented clips), the 3 models runnable today:
python -m benchmark.run_benchmark --source local \
  --manifest data/codeswitch_samples/manifest.csv \
  --providers openai,gemini,mms --out benchmark/results

# Add Sahara once keyed (export SAHARA_API_KEY=...):
python -m benchmark.run_benchmark --source local \
  --manifest data/codeswitch_samples/manifest.csv \
  --providers sahara,openai,gemini,mms --out benchmark/results

# Intron AfriSwitchCare (medical) from HF, Nigerian pairs, 100 clips:
python -m benchmark.run_benchmark --source hf \
  --dataset intronhealth/afriswitchcare --limit 100 \
  --languages ha,yo,ig,pcm --providers openai,gemini,mms --out benchmark/results

# Build the Benchmark Report deliverable:
python -m benchmark.report --results benchmark/results --out benchmark/results/REPORT.md
```

## Data

- **Local:** drop audio in `data/codeswitch_samples/audio/` and fill
  `manifest.csv`. Columns match the challenge's required metadata
  (`language_pair, domain, accent_country, device_type, noise_condition, snr_db,
  consent, speaker_id`). `reference` is the gold transcript.
- **HF:** `--source hf --dataset intronhealth/afriswitchcare` (or `.../afriswitch`).
  Needs `datasets` + `soundfile` (`pip install datasets soundfile`) and HF access
  to the Intron collection.

## Outputs

- `benchmark/results/per_sample.csv` — one row per (sample, model): WER/CER
  (norm + raw), latency, errors, reference vs hypothesis.
- `benchmark/results/REPORT.md` — headline table + per-language + per-noise
  fairness slices + pros/cons scaffold.
