#!/usr/bin/env python3
"""Which model understands Hausa / Yoruba / Igbo / Pidgin / mixed speech best, per language, for the triage extraction step?

  python eval/language/run.py --models gpt-4o-mini,gpt-4.1-mini,gemini-2.5-flash
Scores per language: symptom concept recall (each expected concept found in the extracted English symptoms) and red-flag
accuracy end to end (lexicon + rules over the raw text AND the extracted symptoms, exactly as the engine does).
Real API calls (a few cents). Engineer-authored sentences: native speakers must extend them before any release claim."""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
import time
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "services/engine"))
from aidcare_pipeline.safety import RedFlagMatcher  # noqa: E402
from aidcare_pipeline.safety.layer import SafetyLayer  # noqa: E402
from aidcare_pipeline.safety.rules import RuleEngine  # noqa: E402
from aidcare_pipeline.v1 import prompts  # noqa: E402

EFFORT = "low"   # reasoning effort for gpt-5/6 models (--effort)
PRICES = {  # USD per 1M tokens (input, output); confirm on the providers' pages
    "gpt-4o-mini": (0.15, 0.60), "gpt-4.1-mini": (0.40, 1.60), "gpt-4.1": (2.0, 8.0), "gpt-4o": (2.5, 10.0),
    "gpt-5-mini": (0.25, 2.0), "gpt-5": (1.25, 10.0), "gpt-5.4-mini": (0.75, 4.50), "gpt-5.4-nano": (0.20, 1.25), "gpt-5.5": (5.0, 30.0), "gpt-5.6-luna": (0.20, 1.20), "gpt-6-luna": (0.10, 0.50), "gemini-2.5-flash": (0.30, 2.50), "gemini-2.5-pro": (1.25, 10.0),
}


def call(model: str, system: str, prompt: str) -> tuple[dict, int, int]:
    if model.startswith("gemini"):
        import httpx
        key = os.environ["GOOGLE_API_KEY"]
        r = httpx.post(f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={key}", timeout=90, json={
            "systemInstruction": {"parts": [{"text": system}]}, "contents": [{"role": "user", "parts": [{"text": prompt}]}],
            "generationConfig": {"temperature": 0.1, "responseMimeType": "application/json"}})
        r.raise_for_status(); j = r.json()
        txt = j["candidates"][0]["content"]["parts"][0]["text"]; u = j.get("usageMetadata", {})
        return json.loads(txt), u.get("promptTokenCount", 0), u.get("candidatesTokenCount", 0) + u.get("thoughtsTokenCount", 0)
    from openai import OpenAI
    kw = {"reasoning_effort": EFFORT} if model.startswith(("gpt-5", "gpt-6")) else {"temperature": 0.1}
    r = OpenAI().chat.completions.create(model=model, response_format={"type": "json_object"}, **kw,
                                          messages=[{"role": "system", "content": system}, {"role": "user", "content": prompt}])
    return json.loads(r.choices[0].message.content or "{}"), r.usage.prompt_tokens, r.usage.completion_tokens


def main() -> int:
    ap = argparse.ArgumentParser(); ap.add_argument("--models", default="gpt-4o-mini,gpt-4.1-mini,gemini-2.5-flash"); ap.add_argument("--out"); ap.add_argument("--effort", default="low")
    a = ap.parse_args()
    global EFFORT; EFFORT = a.effort
    rows = [json.loads(l) for l in (ROOT / "eval/language/extraction.jsonl").read_text(encoding="utf-8").splitlines() if l.strip()]
    lex = json.loads((ROOT / "packages/i18n/redflags/lexicon.json").read_text(encoding="utf-8"))
    layer = SafetyLayer(RedFlagMatcher(lex), RuleEngine.load(ROOT / "packages/i18n/redflags/rules.json", lex.get("negators")))
    report = {}
    for model in a.models.split(","):
        per = defaultdict(lambda: {"concepts": 0, "found": 0, "flag_ok": 0, "n": 0}); tin = tout = 0; t0 = time.time(); misses = []
        for r in rows:
            ext, i, o, err = {"symptoms": []}, 0, 0, None
            for attempt in range(6):                     # flaky networks: retry connection errors with back-off
                try:
                    ext, i, o = call(model, *prompts.extract_prompt(r["text"])); err = None; break
                except Exception as e:  # noqa: BLE001
                    err = e; time.sleep(2 * (attempt + 1))
            if err is not None:
                misses.append((r["lang"], r["text"][:50], f"ERROR {type(err).__name__}: {str(err)[:80]}"))
            tin += i; tout += o
            sy = " | ".join(str(x).lower() for x in ext.get("symptoms", []))
            found = [bool(re.search(p, sy)) for p in r["expect"]]
            hits = {h.id for h in layer.check(r["text"], age_months=24) if not h.negated}
            hits |= {h.id for h in layer.check(sy.replace(" | ", " . "), age_months=24) if not h.negated}
            ok = any(f in hits for f in r["flag"].split("|")) if r["flag"] else not hits
            for k in (r["lang"], "ALL"):
                per[k]["concepts"] += len(found); per[k]["found"] += sum(found); per[k]["flag_ok"] += ok; per[k]["n"] += 1
            if not all(found) or not ok:
                misses.append((r["lang"], r["text"][:60], {"symptoms": sy[:120], "missing": [p for p, f in zip(r["expect"], found) if not f], "flag": r["flag"], "got": sorted(hits)}))
        pi, po = PRICES.get(model, (0, 0))
        report[model] = {"per_lang": {k: {"concept_recall": round(v["found"] / v["concepts"], 2), "flag_accuracy": round(v["flag_ok"] / v["n"], 2), "n": v["n"]} for k, v in per.items()},
                         "usd_per_1000_extractions": round((tin * pi + tout * po) / 1e6 / len(rows) * 1000, 3), "seconds_per_call": round((time.time() - t0) / len(rows), 2),
                         "misses": misses}
        pl = report[model]["per_lang"]
        print(f"{model:18} " + "  ".join(f"{k}:{pl[k]['concept_recall']:.2f}/{pl[k]['flag_accuracy']:.2f}" for k in ("yo", "ha", "ig", "pcm", "mixed", "ALL") if k in pl)
              + f"   ${report[model]['usd_per_1000_extractions']}/1k  {report[model]['seconds_per_call']}s")
    if a.out: Path(a.out).write_text(json.dumps(report, indent=1, ensure_ascii=False), encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
