#!/usr/bin/env python3
"""Export every machine-drafted non-English string for native-speaker + clinician review (WP-38).
Writes review-packs/<lang>.csv with columns: area,key,english,draft,verdict(OK/FIX/UNSURE),corrected,notes — reviewers fill the last three.
Re-run after any catalogue change; `--check` fails if the committed packs are stale."""
from __future__ import annotations

import csv
import io
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
LANGS = ["ha", "yo", "ig", "pcm"]
OUT = ROOT / "review-packs"


def ts_catalogue(path: Path) -> dict[str, str]:
    """Parse the `'key': 'value'` pairs of a catalogue .ts file (values in single or double quotes, escaped quotes allowed)."""
    pairs = re.finditer(r"""'([\w.]+)':\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")""", path.read_text(encoding="utf-8"))
    return {m.group(1): (m.group(2) if m.group(2) is not None else m.group(3)).replace("\\'", "'").replace('\\"', '"') for m in pairs}


def rows(lang: str) -> list[list[str]]:
    web = ROOT / "apps/web/lib"
    en = ts_catalogue(web / "strings.en.ts"); cat = ts_catalogue(web / "catalogues" / f"{lang}.ts")
    out = [["ui", k, en.get(k, ""), v, "", "", ""] for k, v in cat.items()]
    pb = json.loads((ROOT / "packages/i18n/redflags/phrasebank.json").read_text(encoding="utf-8"))["entries"]
    out += [["safety-phrase", k, e.get("en", ""), e[lang], "", "", "STATIC safety text — highest priority"] for k, e in pb.items() if lang in e]
    lex = json.loads((ROOT / "packages/i18n/redflags/lexicon.json").read_text(encoding="utf-8"))
    for ent in lex["entries"]:
        for p in ent["phrases"].get(lang, []):
            out.append(["red-flag-phrase", ent["id"], ent["category"].replace("_", " "), p, "", "", "Would a patient/CHW really say this? Is it an emergency?"])
    return out


def render(lang: str) -> str:
    buf = io.StringIO(); w = csv.writer(buf, lineterminator="\n")
    w.writerow(["area", "key", "english", "draft", "verdict", "corrected", "notes"]); w.writerows(rows(lang))
    return buf.getvalue()


def main() -> int:
    check = "--check" in sys.argv; OUT.mkdir(exist_ok=True); stale = []
    for lang in LANGS:
        text = render(lang); f = OUT / f"{lang}.csv"
        if check:
            if not f.exists() or f.read_text(encoding="utf-8") != text: stale.append(lang)
        else:
            f.write_text(text, encoding="utf-8"); print(f"{f.relative_to(ROOT)}: {text.count(chr(10)) - 1} rows")
    if check and stale:
        print("stale review packs:", stale, "- run scripts/i18n/export_review_pack.py"); return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
