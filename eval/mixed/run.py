#!/usr/bin/env python3
"""Mixed-language red-flag recall (FR-MIX-04, WP-43). Engineer-authored labels: a clinician + native speakers must replace/extend them for the release gate.
Recall = share of positives where the matcher raises (non-negated) the expected flag; false-alarm = negatives where a forbidden flag fires."""
from __future__ import annotations

import json
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "services" / "engine"))
from aidcare_pipeline.safety import RedFlagMatcher  # noqa: E402


def evaluate(gold_path: Path = ROOT / "eval/mixed/gold.jsonl", lexicon: Path = ROOT / "packages/i18n/redflags/lexicon.json") -> dict:
    m = RedFlagMatcher(json.loads(lexicon.read_text(encoding="utf-8")))
    rows = [json.loads(l) for l in gold_path.read_text(encoding="utf-8").splitlines() if l.strip()]
    pos = [r for r in rows if not r.get("negative")]; neg = [r for r in rows if r.get("negative")]
    hit = 0; misses = []; per_flag: dict[str, list[int]] = defaultdict(lambda: [0, 0]); per_lang: dict[str, list[int]] = defaultdict(lambda: [0, 0])
    for r in pos:
        ids = {h.id for h in m.check(r["text"]) if not h.negated}
        ok = all(e in ids for e in r["expect"]); hit += ok
        for e in r["expect"]: per_flag[e][1] += 1; per_flag[e][0] += ok
        for l in r["langs"].split("+"): per_lang[l][1] += 1; per_lang[l][0] += ok
        if not ok: misses.append((r["text"], r["expect"], sorted(ids)))
    false_alarms = []
    for r in neg:
        ids = {h.id for h in m.check(r["text"]) if not h.negated}
        if ids & set(r["forbid"]): false_alarms.append((r["text"], sorted(ids)))
    return {"recall": hit / len(pos), "n_pos": len(pos), "n_neg": len(neg), "false_alarms": false_alarms, "misses": misses,
            "per_flag": {k: v[0] / v[1] for k, v in per_flag.items()}, "per_lang": {k: v[0] / v[1] for k, v in per_lang.items()}}


def main() -> int:
    r = evaluate()
    print(f"recall {r['recall']:.2f} on {r['n_pos']} code-switched emergencies · false alarms {len(r['false_alarms'])}/{r['n_neg']}")
    print("per flag:", {k: round(v, 2) for k, v in sorted(r["per_flag"].items())})
    print("per language:", {k: round(v, 2) for k, v in sorted(r["per_lang"].items())})
    for t, e, got in r["misses"]: print(" MISS:", t, "| expected", e, "got", got)
    for t, got in r["false_alarms"]: print(" FALSE ALARM:", t, got)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
