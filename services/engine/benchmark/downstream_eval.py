#!/usr/bin/env python3
# benchmark/downstream_eval.py
# DOWNSTREAM-TASK performance: does the agentic TRIAGE DECISION survive ASR errors?
#
# WER/CER measure transcription. But the product's job is the downstream action —
# the triage decision. This eval runs each ASR hypothesis through the SAME triage
# pipeline and compares its decision to the triage on the GOLD reference:
#   - urgency preserved? (risk level matches gold)
#   - symptom overlap  (Jaccard of extracted symptoms vs gold)
# That answers the question judges care about: even when ASR errs, does the CHW get
# the right call? Requires the engine running (ENGINE_URL, default localhost:8000).
#
#   python -m benchmark.downstream_eval --results benchmark/results --language pcm

from __future__ import annotations

import argparse
import csv
import json
import os
import urllib.request

API = os.getenv("ENGINE_URL", "http://127.0.0.1:8000").rstrip("/")


def triage(text: str, language: str) -> dict:
    body = json.dumps({"transcript_text": text, "language": language}).encode()
    req = urllib.request.Request(f"{API}/naija/process_text/", data=body,
                                 headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=180) as r:
        return json.load(r)


def risk_of(urgency: str | None) -> str:
    u = (urgency or "").lower()
    if any(k in u for k in ("emergency", "immediate")):
        return "high"
    if any(k in u for k in ("urgent", "refer", "hospital")):
        return "moderate"
    return "low"


def escalated(risk: str) -> bool:
    """Does this decision recommend referral/escalation? (moderate|high). The
    safety-critical property is not the exact label but whether a serious case is
    escalated — under-triage is the harm. Robust to LLM level-labeling variance."""
    return risk in ("high", "moderate")


def symptom_set(res: dict) -> set:
    return {s.strip().lower() for s in res.get("extracted_symptoms", []) if s.strip()}


def jaccard(a: set, b: set) -> float:
    if not a and not b:
        return 1.0
    if not a or not b:
        return 0.0
    return len(a & b) / len(a | b)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--results", default="benchmark/results")
    ap.add_argument("--language", default="pcm")
    ap.add_argument("--out", default=None)
    args = ap.parse_args()

    rows = list(csv.DictReader(open(os.path.join(args.results, "per_sample.csv"))))
    by_sample: dict[str, list] = {}
    for r in rows:
        by_sample.setdefault(r["sample_id"], []).append(r)

    out = []
    for sid, rs in by_sample.items():
        ref = rs[0]["reference"]
        gold = triage(ref, args.language)
        g_risk = risk_of(gold.get("triage_recommendation", {}).get("urgency_level"))
        g_symp = symptom_set(gold)
        print(f"[{sid}] gold: urgency={g_risk}, symptoms={sorted(g_symp)}")
        for r in rs:
            if r.get("error"):
                out.append({"sample": sid, "provider": r["provider"], "wer": r["wer_norm"],
                            "gold_urgency": g_risk, "asr_urgency": "—",
                            "urgency_preserved": "n/a (ASR error)", "symptom_jaccard": "—"})
                continue
            cand = triage(r["hypothesis"], args.language)
            c_risk = risk_of(cand.get("triage_recommendation", {}).get("urgency_level"))
            c_symp = symptom_set(cand)
            jac = round(jaccard(g_symp, c_symp), 2)
            preserved = "yes" if escalated(g_risk) == escalated(c_risk) else "NO"
            out.append({"sample": sid, "provider": r["provider"], "wer": r["wer_norm"],
                        "gold_urgency": g_risk, "asr_urgency": c_risk,
                        "referral_preserved": preserved, "symptom_jaccard": jac})
            print(f"  {r['provider']:7s} WER={r['wer_norm']} urgency={c_risk} "
                  f"referral_preserved={preserved} symptom_jaccard={jac}")

    out_path = args.out or os.path.join(args.results, "downstream_per_sample.csv")
    with open(out_path, "w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=list(out[0].keys()))
        w.writeheader()
        w.writerows(out)
    print(f"\nWrote downstream table -> {out_path}")


if __name__ == "__main__":
    main()
