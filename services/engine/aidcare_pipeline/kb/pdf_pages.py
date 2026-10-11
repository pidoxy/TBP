"""Generic page-aware loader for reference PDFs extracted with `pdftotext` (WHO IMCI, NCDC IDSR technical guidelines).

Pages are separated by form feeds. Each page's text is windowed; the title is the most heading-like line on the page
(mostly uppercase, short) so citations stay human-readable ("WHO IMCI chart booklet — COUGH OR DIFFICULT BREATHING (p.4)")."""
from __future__ import annotations

import re
from pathlib import Path

from .chunks import Chunk, chunk_id

MAX_CHARS = 1800
_NOISE = re.compile(r"^(page\s*\d+|\d{1,4}|3DJHRI|\W+)$", re.I)


def _heading(lines: list[str]) -> str:
    best = ""
    for ln in lines[:40]:
        letters = [c for c in ln if c.isalpha()]
        if 4 <= len(ln) <= 70 and len(letters) >= 4 and sum(c.isupper() for c in letters) / len(letters) >= 0.8:
            return ln.strip(" .:")
        if not best and 4 <= len(ln) <= 60 and not ln.endswith((",", ";")) and ln[0].isupper():
            best = ln.strip(" .:")
    return best


def load_pdf_pages(path: Path, source_id: str, source_name: str, family: str, source_type: str = "Guideline",
                   weight: float = 0.8, skip_first_pages: int = 0, last_page: int | None = None) -> list[Chunk]:
    pages = Path(path).read_text(encoding="utf-8", errors="ignore").split("\f")
    out: list[Chunk] = []
    for pno, raw in enumerate(pages, start=1):
        if pno <= skip_first_pages or (last_page is not None and pno > last_page):
            continue
        lines = [re.sub(r"\s+", " ", l).strip() for l in raw.splitlines()]
        lines = [l for l in lines if l and not _NOISE.match(l)]
        if not lines:
            continue
        title = _heading(lines) or f"page {pno}"
        buf: list[str] = []; size = 0; widx = 0
        def flush():
            nonlocal buf, size, widx
            text = "\n".join(buf).strip()
            alpha = sum(c.isalpha() for c in text)
            if alpha >= 160 and alpha / max(1, len(text)) >= 0.5:
                out.append(Chunk(id=chunk_id(source_id, pno, widx, text[:40]), source_id=source_id, source_name=source_name, source_type=source_type,
                                 kind="fulltext", family=family, code=None, title=title, page=pno,
                                 text=f"[{source_name} — {title}, p.{pno}]\n{text}", heading_terms=title, weight=weight))
                widx += 1
            buf, size = [], 0
        for ln in lines:
            if size + len(ln) > MAX_CHARS and size > 600:
                flush()
            buf.append(ln); size += len(ln) + 1
        flush()
    return out
