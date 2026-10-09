"""Full National Standing Orders text (from the official PDFs) → section chunks that keep section code, title and page.

The PDF text is table-heavy and OCR-ish, so we do NOT try to reconstruct tables. Each section's text is windowed at line
boundaries; every window is prefixed with its heading so it is self-describing, and carries the page where it starts."""
from __future__ import annotations

import re
from pathlib import Path

from .chunks import Chunk, chunk_id
from .text import clean_lines

# "2.3. FEVER", "5.17 HEAD INJURIES", "2.16.1 WOUNDS" — number, optional dot, mostly-uppercase title.
_HEAD = re.compile(r"^(\d{1,2}(?:\.\d{1,3}){1,3})\.?\s*([A-Z][A-Za-z0-9 /,&()'’\-–.:]{2,80})$")
_ONLY_NUM = re.compile(r"^\d{1,4}$")
MAX_CHARS, OVERLAP_LINES = 1800, 3


def _is_heading(line: str) -> tuple[str, str] | None:
    m = _HEAD.match(line)
    if not m:
        return None
    code, title = m.group(1), m.group(2).strip(" .")
    letters = [c for c in title if c.isalpha()]
    if len(letters) < 3:
        return None
    upper = sum(c.isupper() for c in letters) / len(letters)
    return (code, title) if upper >= 0.7 else None


def load_nso_text(path: Path, source_id: str, source_name: str, family: str, weight: float = 0.8) -> list[Chunk]:
    lines = clean_lines(Path(path).read_text(encoding="utf-8", errors="ignore"))
    # Locate headings, skipping table-of-contents entries (heading immediately followed by a bare page number).
    heads: list[tuple[int, str, str]] = []
    for i, (ln, _) in enumerate(lines):
        h = _is_heading(ln)
        if not h:
            continue
        nxt = lines[i + 1][0] if i + 1 < len(lines) else ""
        if _ONLY_NUM.match(nxt):         # TOC row
            continue
        heads.append((i, h[0], h[1]))
    chunks: list[Chunk] = []
    for hi, (start, code, title) in enumerate(heads):
        end = heads[hi + 1][0] if hi + 1 < len(heads) else len(lines)
        body = lines[start + 1:end]
        if not body:
            continue
        # Window the section body.
        buf: list[str] = []; size = 0; page0 = body[0][1]; widx = 0
        def flush(final: bool = False):
            nonlocal buf, size, page0, widx
            text = "\n".join(buf).strip()
            alpha = sum(c.isalpha() for c in text)
            if alpha >= 160 and alpha / max(1, len(text)) >= 0.45:
                chunks.append(Chunk(
                    id=chunk_id(source_id, code, widx, text[:40]), source_id=source_id, source_name=source_name, source_type="Guideline", kind="fulltext", family=family,
                    code=code, title=title, page=page0, text=f"[{source_name} §{code} {title}"+(f", p.{page0}" if page0 else "")+f"]\n{text}",
                    heading_terms=f"{title} {code}", weight=weight,
                ))
                widx += 1
            if not final and buf:
                buf = buf[-OVERLAP_LINES:]; size = sum(len(x) + 1 for x in buf)
                page0 = page0
            else:
                buf, size = [], 0
        for ln, pg in body:
            if size + len(ln) > MAX_CHARS and size > 600:
                flush()
                page0 = pg or page0
            buf.append(ln); size += len(ln) + 1
            if page0 is None: page0 = pg
        flush(final=True)
    return chunks
