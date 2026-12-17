#!/usr/bin/env python3
"""Pilot set for DRY RUNS ONLY: the project's existing engineer-written cases, relabelled to the three levels.
Not part of the benchmark and never reported as a result: the authors and the labeller are the same engineer, and the
lexicon was tuned on several of these sentences. It exists to exercise every step of bench.py before real cases arrive."""
import csv, json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]; OUT = Path(__file__).parent
LANG = {"pcm+en": "pcm", "ha+en": "mixed", "yo+en": "mixed", "ig+en": "mixed"}
rows = []
for i, v in enumerate(l for l in (ROOT / "eval/triage/vignettes.jsonl").read_text().splitlines() if l.strip()):
    v = json.loads(v)
    gold = "EMERGENCY" if v.get("min") in ("URGENT", "EMERGENCY") else ("REFER" if v.get("min") == "REFER" else "HOME")
    rows.append({"id": f"PILOT-en-{i:03d}", "lang": "mixed", "text": v["text"], "gloss_en": v["text"], "age_years": "",
                 "age_months": v.get("age_months") or "", "sex": "", "pregnant": "yes" if "pregnan" in v["text"] else "",
                 "followup": "", "intended": gold, "sign": "", "author": "ENG", "gold": gold})
for i, g in enumerate(l for l in (ROOT / "eval/mixed/gold.jsonl").read_text().splitlines() if l.strip()):
    g = json.loads(g)
    lang = LANG.get(g.get("langs", ""), "pcm" if "dey" in g["text"] or " na " in g["text"] else "mixed")
    gold = "HOME" if g.get("negative") else "EMERGENCY"
    rows.append({"id": f"PILOT-mx-{i:03d}", "lang": lang, "text": g["text"], "gloss_en": "", "age_years": "", "age_months": "", "sex": "",
                 "pregnant": "", "followup": "", "intended": gold, "sign": ",".join(g.get("expect", [])), "author": "ENG", "gold": gold})
fields = ["id", "lang", "text", "gloss_en", "age_years", "age_months", "sex", "pregnant", "followup", "intended", "sign", "author"]
with (OUT / "cases.csv").open("w", newline="", encoding="utf-8") as f:
    w = csv.DictWriter(f, fieldnames=fields, extrasaction="ignore"); w.writeheader(); w.writerows(rows)
(OUT / "gold.jsonl").write_text("".join(json.dumps({**r, "age_months": int(r["age_months"]) if r["age_months"] else None, "age_years": None,
                                                    "pregnant": r["pregnant"] == "yes", "followup": None}, ensure_ascii=False) + "\n" for r in rows), encoding="utf-8")
print(f"{len(rows)} pilot cases")
