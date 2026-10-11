#!/usr/bin/env python3
"""Automated PRE-review of the drafted Hausa / Yoruba / Igbo / Pidgin text, so native speakers start with a prioritised list
instead of 650 strings. It does NOT replace their review (OQ-09): it only decides what they should look at first.

What it checks
  * Safety-critical text first: red-flag detection phrases (lexicon.json, rules.json) and the spoken/displayed patient phrases
    (phrasebank.json); then the UI catalogues (apps/web/lib/catalogues).
  * Two independent reviewer models (neither is the production model) back-translate each string literally and judge whether it
    means the English it stands for. Disagreement between them is itself a reason to look.
  * Free deterministic checks: detection phrases that are very short or generic (false-alarm risk), the same phrase under two
    different red flags, Yoruba/Igbo display text without tone marks.

Output (eval/language/prereview/):
  review.csv    one row per string, sorted P1 -> P4, with empty columns for the reviewer (ok / correction / notes)
  results.json  raw reviewer answers, keyed by a hash of (model, language, text, reference): re-runs only pay for changed strings

Run:  OPENAI_API_KEY=... python eval/language/prereview.py [--reviewers gpt-5.5,gpt-6.1-sol] [--only safety|ui|all]
Costs about $1-3 per full run with two reviewers (≈650 strings, batched)."""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import os
import re
import sys
import time
import unicodedata
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "eval/language/prereview"
LANGS = {"ha": "Hausa", "yo": "Yoruba", "ig": "Igbo", "pcm": "Nigerian Pidgin"}
PRODUCTION_MODELS = {"gpt-5.6-luna", "gpt-4o-mini"}       # never review the drafts with the model that will read them in production
BATCH = 20


# ── collect ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
def _item(source, ident, lang, kind, text, ref, safety, all_en=None):
    # reference_en is short (CSV column, cache key); all_en is every English phrase of the flag/group, sent to the reviewer so a
    # phrase for one of the later signs (e.g. "vomiting blood" under acute abdomen) is not judged against the first few only.
    return {"source": source, "id": ident, "lang": lang, "kind": kind, "text": text, "reference_en": ref, "safety": safety, "all_en": all_en or []}


def collect(only: str) -> list[dict]:
    items: list[dict] = []
    if only in ("safety", "all"):
        lex = json.loads((ROOT / "packages/i18n/redflags/lexicon.json").read_text())
        for e in lex["entries"]:
            ref = f"{e['category'].replace('_', ' ')} — e.g. " + "; ".join(e["phrases"].get("en", [])[:6])
            for lang in LANGS:
                for p in e["phrases"].get(lang, []):
                    items.append(_item("lexicon.json", e["id"], lang, "detect", p, ref, True, e["phrases"].get("en", [])))
        rules = json.loads((ROOT / "packages/i18n/redflags/rules.json").read_text())
        for r in rules["entries"]:
            for gi, g in enumerate(r.get("groups", [])):
                signs = g.get("signs") if isinstance(g, dict) and "signs" in g else None
                for sub in (signs or [g]):
                    if not isinstance(sub, dict): continue
                    ref = "; ".join(sub.get("en", [])[:6])
                    for lang in LANGS:
                        for p in sub.get(lang, []) or []:
                            items.append(_item("rules.json", f"{r['id']}#group{gi + 1}", lang, "detect", p, ref, True, sub.get("en", [])))
        pb = json.loads((ROOT / "packages/i18n/redflags/phrasebank.json").read_text())["entries"]
        for k, v in pb.items():
            for lang in LANGS:
                if v.get(lang):
                    items.append(_item("phrasebank.json", k, lang, "say", v[lang], v.get("en", ""), True))
    if only in ("ui", "all"):
        en = _ts_strings(ROOT / "apps/web/lib/strings.en.ts")
        for lang in LANGS:
            for k, t in _ts_strings(ROOT / f"apps/web/lib/catalogues/{lang}.ts").items():
                if k in en:
                    items.append(_item(f"catalogues/{lang}.ts", k, lang, "ui", t, en[k], False))
    return items


def _ts_strings(path: Path) -> dict[str, str]:
    src = path.read_text()
    return {m.group(1): m.group(3).replace("\\'", "'") for m in re.finditer(r"'([\w.\-]+)'\s*:\s*(['\"])((?:\\.|(?!\2).)*)\2", src)}


# ── deterministic checks (free) ──────────────────────────────────────────────────────────────────────────────────────────
def _strip(t: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFKD", t) if not unicodedata.combining(c)).lower()


def static_flags(items: list[dict]) -> None:
    # Only lexicon.json phrases fire a red flag ON THEIR OWN. A rules.json phrase is one part of a combination (e.g. "diarrhoea"
    # AND "sunken eyes"), so short or shared words there are expected and are left to the reviewer models.
    owners: dict[tuple[str, str], set[str]] = {}
    for it in items:
        if it["kind"] == "detect" and it["source"] == "lexicon.json":
            owners.setdefault((it["lang"], _strip(it["text"]).strip()), set()).add(it["id"].split("#")[0])
    for it in items:
        f = []
        if it["kind"] == "detect" and it["source"] == "lexicon.json":
            words = _strip(it["text"]).split()
            if len(words) <= 1 or len("".join(words)) <= 6:
                f.append("very short detection phrase: may fire on unrelated speech (false alarm)")
            others = owners[(it["lang"], _strip(it["text"]).strip())] - {it["id"].split("#")[0]}
            if others:
                f.append("same phrase also triggers " + ", ".join(sorted(others)))
        elif it["kind"] != "detect" and it["lang"] in ("yo", "ig") and it["text"] == _strip(it["text"]) and re.search(r"[a-z]{3}", it["text"]):
            f.append("no tone marks / subdots in text that people will read or hear")
        it["static_flags"] = f


# ── reviewer models ──────────────────────────────────────────────────────────────────────────────────────────────────────
SYSTEM = """You are a careful bilingual reviewer of health-related text in Nigerian languages (Hausa, Yoruba, Igbo, Nigerian Pidgin).
For each item: translate the text LITERALLY into English (do not repair it), then judge whether it conveys the English reference.
Item kinds:
  detect = a phrase the system searches for in what a patient or health worker says, to raise an emergency red flag. The reference
           describes the danger sign; all_english_phrases_for_this_sign lists EVERY sign it covers — the phrase matches if it means
           any one of them (a combination rule needs other signs too, so a phrase for one sign of the list is correct). Tone marks are removed before matching, so judge the words, not the marks. Ask: would a
           native speaker plausibly say this when describing that sign, and could it appear in ordinary speech NOT about that sign?
  say    = a sentence the system shows or speaks to a patient; it must carry the same instruction as the English reference.
  ui     = an interface label; it must mean the English label.
verdict: "match" (same meaning, natural), "partial" (meaning close but incomplete, odd, or ambiguous), "mismatch" (different
meaning, wrong language, ungrammatical to the point of confusion, or would mislead). Be strict for detect and say items.
Return JSON: {"items": [{"n": <number>, "back_translation": "...", "verdict": "match|partial|mismatch", "confidence": 0.0-1.0,
"issue": "<short, empty if none>", "suggestion": "<better phrasing in the same language, empty if none>"}]}"""


def _key(model: str, it: dict) -> str:
    return hashlib.sha256(json.dumps([model, it["lang"], it["kind"], it["text"], it["reference_en"]]).encode()).hexdigest()[:20]


def review(model: str, batch: list[dict]) -> list[dict]:
    from openai import OpenAI
    lines = [{"n": i, "kind": it["kind"], "language": LANGS[it["lang"]], "text": it["text"], "english_reference": it["reference_en"],
              **({"all_english_phrases_for_this_sign": it["all_en"]} if it["all_en"] else {})} for i, it in enumerate(batch)]
    kw = {"reasoning_effort": "medium"} if model.startswith(("gpt-5", "gpt-6")) else {"temperature": 0}
    client = OpenAI(timeout=120, max_retries=2)
    for attempt in range(4):
        try:
            r = client.chat.completions.create(model=model, response_format={"type": "json_object"}, **kw,
                                               messages=[{"role": "system", "content": SYSTEM}, {"role": "user", "content": json.dumps(lines, ensure_ascii=False)}])
            got = {x.get("n"): x for x in json.loads(r.choices[0].message.content or "{}").get("items", [])}
            if len(got) >= len(batch) * 0.9:
                return [got.get(i, {"verdict": "unknown", "issue": "no answer"}) for i in range(len(batch))]
        except Exception as e:  # network on this machine is flaky: back off and retry
            print(f"  {model}: {type(e).__name__}: {str(e)[:120]} (retry {attempt + 1})", file=sys.stderr)
        time.sleep(3 * (attempt + 1))
    return [{"verdict": "unknown", "issue": "reviewer unavailable"} for _ in batch]


# ── prioritise ───────────────────────────────────────────────────────────────────────────────────────────────────────────
def priority(it: dict, answers: list[dict]) -> tuple[str, str]:
    v = [a.get("verdict", "unknown") for a in answers]
    disagree = len(set(v)) > 1
    if it["safety"]:
        if "mismatch" in v: return "P1", "a reviewer model says the meaning is wrong"
        if "unknown" in v: return "P2", "not reviewed automatically"
        if "partial" in v or disagree: return "P2", "meaning incomplete/ambiguous or reviewer models disagree"
        if it["static_flags"]: return "P2", it["static_flags"][0]
        return "P4", "both reviewer models agree it matches"
    if "mismatch" in v: return "P3", "UI label: a reviewer model says the meaning is wrong"
    if "partial" in v or disagree or it["static_flags"] or "unknown" in v: return "P3", "UI label: check wording"
    return "P4", "both reviewer models agree it matches"


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--reviewers", default="gpt-5.5,gpt-6.1-sol")
    ap.add_argument("--only", choices=["safety", "ui", "all"], default="all")
    ap.add_argument("--workers", type=int, default=8)
    ap.add_argument("--recheck", default="", help="re-review rows currently at these priorities, e.g. P1,P2 (drops their cached answers)")
    ap.add_argument("--dry-run", action="store_true", help="collect + static checks only (no model calls)")
    a = ap.parse_args()
    models = [m.strip() for m in a.reviewers.split(",") if m.strip()]
    if set(models) & PRODUCTION_MODELS:
        print(f"reviewers must differ from the production models {sorted(PRODUCTION_MODELS)}", file=sys.stderr); return 2
    items = collect(a.only); static_flags(items)
    OUT.mkdir(parents=True, exist_ok=True)
    cache_path = OUT / "results.json"
    cache = json.loads(cache_path.read_text()) if cache_path.exists() else {}
    if a.recheck:   # re-ask only the rows a previous run flagged (e.g. after a prompt fix): cheap compared with a full run
        want = {x.strip() for x in a.recheck.split(",")}
        for it in items:
            if priority(it, [cache.get(_key(m, it), {"verdict": "unknown"}) for m in models])[0] in want:
                for m in models: cache.pop(_key(m, it), None)
    if not a.dry_run:
        for m in models:
            todo = [it for it in items if _key(m, it) not in cache]
            print(f"{m}: {len(todo)} to review ({len(items) - len(todo)} cached)", file=sys.stderr)
            batches = [todo[i:i + BATCH] for i in range(0, len(todo), BATCH)]
            done = 0
            with ThreadPoolExecutor(max_workers=a.workers) as pool:   # one batch takes minutes at medium reasoning: run several at once
                for b, answers in zip(batches, pool.map(lambda b: review(m, b), batches)):
                    for it, ans in zip(b, answers):
                        if ans.get("verdict") in ("match", "partial", "mismatch"):
                            cache[_key(m, it)] = ans
                    cache_path.write_text(json.dumps(cache, ensure_ascii=False, indent=0, sort_keys=True))
                    done += len(b); print(f"  {m}: {done}/{len(todo)}", file=sys.stderr, flush=True)

    rows = []
    for it in items:
        answers = [cache.get(_key(m, it), {"verdict": "unknown"}) for m in models]
        p, why = priority(it, answers)
        best = next((x for x in answers if x.get("verdict") == "mismatch"), None) or next((x for x in answers if x.get("verdict") == "partial"), None) or answers[0]
        rows.append({"priority": p, "why": why, "language": LANGS[it["lang"]], "file": it["source"], "id": it["id"], "kind": it["kind"],
                     "text": it["text"], "english_meaning_intended": it["reference_en"],
                     **{f"back_translation_{i + 1}": x.get("back_translation", "") for i, x in enumerate(answers)},
                     "verdicts": " / ".join(x.get("verdict", "unknown") for x in answers),
                     "issue": "; ".join(filter(None, [best.get("issue", "")] + it["static_flags"])),
                     "model_suggestion": best.get("suggestion", ""),
                     "reviewer_ok (Y/N)": "", "reviewer_correction": "", "reviewer_name": "", "reviewer_notes": ""})
    order = {"P1": 0, "P2": 1, "P3": 2, "P4": 3}
    rows.sort(key=lambda r: (order[r["priority"]], r["language"], r["file"], r["id"]))
    with (OUT / "review.csv").open("w", newline="", encoding="utf-8-sig") as f:   # BOM: Excel opens UTF-8 (tone marks) correctly
        w = csv.DictWriter(f, fieldnames=list(rows[0])); w.writeheader(); w.writerows(rows)
    by = {}
    for r in rows: by.setdefault(r["language"], {}).setdefault(r["priority"], 0); by[r["language"]][r["priority"]] += 1
    print(json.dumps({"strings": len(rows), "by_language": by}, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main())
