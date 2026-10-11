#!/usr/bin/env python3
"""OCR a scanned PDF page by page (tesseract), keeping page order and a per-page mean word confidence.

  python scripts/knowledge/ocr_pdf.py <in.pdf> <out.txt> [--dpi 300] [--jobs 8]
Writes <out.txt> (pages separated by form feeds, so page N of the PDF is page N here) and <out.txt>.conf.json
({page: mean confidence 0-100}). Low-confidence pages are excluded from the knowledge base by the builder, because OCR errors
in numbers (doses, thresholds) are exactly the errors that must never reach a recommendation."""
from __future__ import annotations

import argparse
import json
import subprocess
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path


def pages(pdf: str) -> int:
    out = subprocess.run(["pdfinfo", pdf], capture_output=True, text=True, check=True).stdout
    return int(next(l.split()[-1] for l in out.splitlines() if l.startswith("Pages:")))


def ocr_page(pdf: str, n: int, dpi: int, tmp: Path) -> tuple[int, str, float]:
    base = tmp / f"p{n:05d}"
    subprocess.run(["pdftoppm", "-r", str(dpi), "-f", str(n), "-l", str(n), "-gray", "-png", "-singlefile", pdf, str(base)], check=True, capture_output=True)
    img = f"{base}.png"
    tsv = subprocess.run(["tesseract", img, "stdout", "--psm", "4", "-l", "eng", "tsv"], capture_output=True, text=True).stdout
    words, confs, lines, last = [], [], [], None
    for row in tsv.splitlines()[1:]:
        c = row.split("\t")
        if len(c) < 12 or not c[11].strip(): continue
        key = (c[2], c[3], c[4])                       # block, paragraph, line
        if key != last and words: lines.append(" ".join(words)); words = []
        last = key; words.append(c[11])
        try:
            if float(c[10]) >= 0: confs.append(float(c[10]))
        except ValueError: pass
    if words: lines.append(" ".join(words))
    Path(img).unlink(missing_ok=True)
    return n, "\n".join(lines), round(sum(confs) / len(confs), 1) if confs else 0.0


def main() -> int:
    ap = argparse.ArgumentParser(); ap.add_argument("pdf"); ap.add_argument("out"); ap.add_argument("--dpi", type=int, default=300); ap.add_argument("--jobs", type=int, default=8)
    a = ap.parse_args(); total = pages(a.pdf); res: dict[int, tuple[str, float]] = {}
    with tempfile.TemporaryDirectory() as td, ThreadPoolExecutor(a.jobs) as ex:
        for i, (n, text, conf) in enumerate(ex.map(lambda n: ocr_page(a.pdf, n, a.dpi, Path(td)), range(1, total + 1)), start=1):
            res[n] = (text, conf)
            if i % 50 == 0: print(f"{i}/{total}", flush=True)
    Path(a.out).write_text("\f".join(res[n][0] for n in range(1, total + 1)), encoding="utf-8")
    Path(a.out + ".conf.json").write_text(json.dumps({n: res[n][1] for n in range(1, total + 1)}), encoding="utf-8")
    confs = [c for _, c in res.values() if c]
    print(f"done: {total} pages, mean confidence {sum(confs) / max(1, len(confs)):.1f}, pages < 80: {sum(1 for c in confs if c < 80)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
