#!/usr/bin/env python3
# benchmark/run_benchmark.py
# Run N speech models over the same code-switched audio set and score WER/CER.
# The live app and this harness share the SAME ASR providers (aidcare_pipeline.asr),
# so benchmarked model == served model.
#
# Examples:
#   # local samples, the 3 models runnable today:
#   python -m benchmark.run_benchmark --source local \
#       --manifest data/codeswitch_samples/manifest.csv \
#       --providers openai,gemini,mms --out benchmark/results
#
#   # add Sahara once the key is set (SAHARA_API_KEY=...):
#   python -m benchmark.run_benchmark --source local \
#       --manifest data/codeswitch_samples/manifest.csv \
#       --providers sahara,openai,gemini,mms --out benchmark/results
#
#   # HF (AfriSwitchCare medical), Nigerian pairs only, 100 clips:
#   python -m benchmark.run_benchmark --source hf \
#       --dataset intronhealth/afriswitchcare --limit 100 \
#       --languages ha,yo,ig,pcm --providers openai,gemini,mms

from __future__ import annotations

import argparse
import csv
import json
import os
import sys

# Allow running both as `python -m benchmark.run_benchmark` and directly.
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from aidcare_pipeline.asr import get_provider, available_providers  # noqa: E402
from benchmark.datasets import load_local, load_huggingface, BenchSample  # noqa: E402
from benchmark.metrics import SampleScore  # noqa: E402


def _iter_samples(args):
    if args.source == "local":
        yield from load_local(args.manifest)
    else:
        langs = args.languages.split(",") if args.languages else None
        yield from load_huggingface(args.dataset, split=args.split,
                                    limit=args.limit, languages=langs)


def main():
    ap = argparse.ArgumentParser(description="Code-switch ASR benchmark")
    ap.add_argument("--source", choices=["local", "hf"], default="local")
    ap.add_argument("--manifest", default="data/codeswitch_samples/manifest.csv")
    ap.add_argument("--dataset", default="intronhealth/afriswitchcare")
    ap.add_argument("--split", default="test")
    ap.add_argument("--languages", default="", help="comma codes to keep: ha,yo,ig,pcm,en")
    ap.add_argument("--limit", type=int, default=None)
    ap.add_argument("--providers", default="openai,gemini,mms",
                    help="comma provider names; include 'sahara' when keyed")
    ap.add_argument("--out", default="benchmark/results")
    args = ap.parse_args()

    provider_names = [p.strip() for p in args.providers.split(",") if p.strip()]
    avail = available_providers()
    active = []
    for p in provider_names:
        reason = avail.get(p, "unknown provider")
        if reason:
            print(f"  ! skipping '{p}': {reason}", file=sys.stderr)
        else:
            active.append(p)
    if not active:
        sys.exit("No available providers. Set keys (OPENAI_API_KEY / GOOGLE_API_KEY / "
                 "SAHARA_API_KEY) or install local deps for 'mms'.")
    print(f"Active providers: {', '.join(active)}")

    os.makedirs(args.out, exist_ok=True)
    rows = []          # per (sample, provider)
    n_samples = 0
    for sample in _iter_samples(args):
        if not sample.reference:
            continue  # can't score without a gold transcript
        n_samples += 1
        for pname in active:
            provider = get_provider(pname)
            res = provider.transcribe(sample.audio_path, sample.language)
            score = SampleScore.compute(sample.reference, res.text) if res.ok else None
            rows.append({
                "sample_id": sample.sample_id,
                "provider": pname,
                "model": res.model,
                "language": sample.language or "",
                "language_pair": sample.metadata.get("language_pair", ""),
                "noise_condition": sample.metadata.get("noise_condition", ""),
                "snr_db": sample.metadata.get("snr_db", ""),
                "latency_ms": round(res.latency_ms, 1) if res.latency_ms else "",
                "error": res.error or "",
                "reference": sample.reference,
                "hypothesis": res.text,
                "wer_norm": round(score.wer_norm, 4) if score else "",
                "wer_raw": round(score.wer_raw, 4) if score else "",
                "cer_norm": round(score.cer_norm, 4) if score else "",
                "cer_raw": round(score.cer_raw, 4) if score else "",
            })
            tag = res.error or f"WER {score.wer_norm:.2f}"
            print(f"  [{sample.sample_id}] {pname:8s} {tag}")

    csv_path = os.path.join(args.out, "per_sample.csv")
    with open(csv_path, "w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=list(rows[0].keys()) if rows else [])
        writer.writeheader()
        writer.writerows(rows)

    meta = {"n_samples": n_samples, "providers": active, "source": args.source,
            "dataset": args.dataset if args.source == "hf" else args.manifest}
    with open(os.path.join(args.out, "run_meta.json"), "w", encoding="utf-8") as fh:
        json.dump(meta, fh, indent=2)

    print(f"\nWrote {len(rows)} rows across {n_samples} samples -> {csv_path}")
    print("Next: python -m benchmark.report --results", args.out)


if __name__ == "__main__":
    main()
