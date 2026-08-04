#!/usr/bin/env python3
# benchmark/report.py
# Turn per_sample.csv into the challenge's "Benchmark Report" deliverable:
# headline table (model x WER/CER/latency), per-language and per-noise slices
# (fairness), and a pros/cons stub per model to fill in from the numbers.
#
#   python -m benchmark.report --results benchmark/results --out benchmark/results/REPORT.md

from __future__ import annotations

import argparse
import csv
import os
import statistics as st
from collections import defaultdict


def _mean(xs):
    xs = [x for x in xs if x != "" and x is not None]
    return st.mean(xs) if xs else float("nan")


def _fmt(x):
    return "—" if x != x else f"{x:.3f}"  # x!=x catches NaN


def _load(results_dir):
    path = os.path.join(results_dir, "per_sample.csv")
    with open(path, newline="", encoding="utf-8") as fh:
        rows = list(csv.DictReader(fh))
    for r in rows:
        for k in ("wer_norm", "wer_raw", "cer_norm", "cer_raw", "latency_ms"):
            r[k] = float(r[k]) if r.get(k) not in ("", None) else ""
    return rows


def _table(headers, rows):
    line = "| " + " | ".join(headers) + " |"
    sep = "| " + " | ".join("---" for _ in headers) + " |"
    body = "\n".join("| " + " | ".join(str(c) for c in r) + " |" for r in rows)
    return "\n".join([line, sep, body])


def build(results_dir, out_path):
    rows = _load(results_dir)
    providers = sorted({r["provider"] for r in rows})
    ok = [r for r in rows if not r["error"]]
    n_samples = len({r["sample_id"] for r in rows})

    md = []
    md.append("# AidCare CodeSwitch — ASR Benchmark Report\n")
    md.append(f"Code-switched Nigerian speech · **{len(providers)} models** · "
              f"**{n_samples} samples** · Health / CHW-triage vertical.\n")
    md.append("Metrics: **WER** and **CER**, normalized and unnormalized "
              "(lower = better). Same audio, same references, identical "
              "normalization across every model.\n")

    # --- Headline table ---
    md.append("## Overall\n")
    head = ["Model", "WER (norm)", "WER (raw)", "CER (norm)", "CER (raw)",
            "Avg latency (ms)", "Errors"]
    trows = []
    for p in providers:
        pr = [r for r in rows if r["provider"] == p]
        pr_ok = [r for r in pr if not r["error"]]
        trows.append([
            p,
            _fmt(_mean([r["wer_norm"] for r in pr_ok])),
            _fmt(_mean([r["wer_raw"] for r in pr_ok])),
            _fmt(_mean([r["cer_norm"] for r in pr_ok])),
            _fmt(_mean([r["cer_raw"] for r in pr_ok])),
            f"{_mean([r['latency_ms'] for r in pr_ok]):.0f}" if pr_ok else "—",
            sum(1 for r in pr if r["error"]),
        ])
    # rank by normalized WER
    trows.sort(key=lambda t: (t[1] == "—", t[1]))
    md.append(_table(head, trows) + "\n")
    if trows:
        md.append(f"**Best overall (WER norm):** `{trows[0][0]}`.\n")

    # --- Fairness: per language-pair ---
    md.append("## Per language (fairness)\n")
    langs = sorted({r["language"] for r in ok if r["language"]})
    if langs:
        head = ["Model"] + [f"{l} WER" for l in langs]
        trows = []
        for p in providers:
            row = [p]
            for l in langs:
                sub = [r["wer_norm"] for r in ok if r["provider"] == p and r["language"] == l]
                row.append(_fmt(_mean(sub)))
            trows.append(row)
        md.append(_table(head, trows) + "\n")
    else:
        md.append("_No per-language labels in this run._\n")

    # --- Fairness: per noise condition ---
    noises = sorted({r["noise_condition"] for r in ok if r["noise_condition"]})
    if noises:
        md.append("## Per noise condition (robustness)\n")
        head = ["Model"] + [f"{n} WER" for n in noises]
        trows = []
        for p in providers:
            row = [p]
            for n in noises:
                sub = [r["wer_norm"] for r in ok if r["provider"] == p and r["noise_condition"] == n]
                row.append(_fmt(_mean(sub)))
            trows.append(row)
        md.append(_table(head, trows) + "\n")

    # --- Pros / cons scaffold (required by the challenge) ---
    md.append("## Pros & cons per model\n")
    md.append("_Fill from the numbers above + qualitative transcript review._\n")
    for p in providers:
        md.append(f"### {p}\n- **Pros:** \n- **Cons:** \n- **When to use:** \n")

    md.append("## Method\n")
    md.append("- One `ASRProvider` interface; the same providers serve the live app.\n"
              "- WER/CER via Levenshtein over word/char sequences; normalization = "
              "NFKC + lowercase + punctuation-strip + whitespace-collapse.\n"
              "- Failed calls are recorded as errors (excluded from score means), not "
              "silently dropped.\n")

    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    with open(out_path, "w", encoding="utf-8") as fh:
        fh.write("\n".join(md))
    print(f"Wrote report -> {out_path}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--results", default="benchmark/results")
    ap.add_argument("--out", default="benchmark/results/REPORT.md")
    args = ap.parse_args()
    build(args.results, args.out)


if __name__ == "__main__":
    main()
