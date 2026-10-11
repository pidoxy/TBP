"""Table-aware extraction of the National Standing Orders from `pdftotext -layout` text.

Each standing-order table row (FINDING ON HISTORY | FINDINGS ON EXAMINATION | CLINICAL JUDGEMENT | ACTION) becomes ONE record with its
four columns kept apart, so a severity or an action can never be attached to the wrong row (the failure of flattened text).
Everything else (introductions, history/examination checklists, health education) is kept as prose per section.
Column positions are taken from the table header when the page has one, otherwise from where text segments start on the page
(pages alternate margins and continuation pages repeat no header)."""
from __future__ import annotations

import re
from collections import Counter
from dataclasses import dataclass, field

_RUNNING = re.compile(r"NATIONAL\s+STANDING\s+ORDERS\s+FOR|^\s*PAGE\s+\d+\s*$", re.I)
_SIDEBAR = re.compile(r"^\s{0,3}SECTION\s+(ONE|TWO|THREE|FOUR|FIVE|SIX|SEVEN|EIGHT)\s*$", re.I)
_SECTION = re.compile(r"^\s*((?:\d{1,2}\.){1,3}\d{0,2})\.?\s*([A-Z][A-Za-z0-9 ,/()&'’\-–—:]{2,90})\s*$")


def _is_section(line: str):
    """'4.9 SEXUALLY TRANSMITTED INFECTIONS (STIs)' — mostly upper-case words after a section number (not a table row or a dose)."""
    m = _SECTION.match(line)
    if not m: return None
    letters = [c for c in m.group(2) if c.isalpha()]
    if len(letters) < 3 or sum(c.isupper() for c in letters) / len(letters) < 0.8: return None
    return m
_HEADER = re.compile(r"FINDINGS?\s+ON\s+HISTORY", re.I)
_ROW = re.compile(r"^\s*(?:([IVX]{1,5})\b\s*[.)]?|(\d{1,2})\s*[.)])\s*(?=[A-Za-z(•*-])")
_PROSE_HEAD = re.compile(r"^\s*(HISTORY\b|HEALTH\s+EDUCATION|EXAMINATION/ACTIONS)", re.I)
_SEG = re.compile(r"\S(?:.*?\S)?(?=\s{2,}|$)")


_JUDGEMENT = re.compile(r"\b(condition|normal|suspect)\b", re.I)


@dataclass
class Row:
    section: str; title: str; page: int; label: str
    cols: list[list[str]] = field(default_factory=lambda: [[], [], [], []])
    raw: list[str] = field(default_factory=list)      # the row's own lines in reading order (fallback when columns are unclear)

    @property
    def structured(self) -> bool:
        """Columns are trusted only when the judgement column reads like a judgement and there is an action."""
        return bool(_JUDGEMENT.search(self.text(2))) and bool(self.text(3))

    def raw_text(self) -> str:
        return dehyphenate(re.sub(r"[ \t]{2,}", "  ", "\n".join(l.strip() for l in self.raw))).strip()

    def text(self, i: int) -> str:
        return dehyphenate(re.sub(r"\s+", " ", " ".join(self.cols[i]))).strip()


@dataclass
class Prose:
    section: str; title: str; page: int; lines: list[str] = field(default_factory=list)


def dehyphenate(t: str) -> str:
    """'Nau- sea' / 'distur-\nbance' (a word broken at a line end) -> 'Nausea' / 'disturbance'. Real hyphens ('Dextrose-Water') have no space."""
    return re.sub(r"([a-z])-\s+([a-z])", r"\1\2", t)


def _segments(line: str) -> list[tuple[int, str]]:
    return [(m.start(), m.group(0)) for m in _SEG.finditer(line)]


def _bounds_from_header(lines: list[str], i: int) -> list[int] | None:
    """Column starts from 'FINDING ON HISTORY  FINDINGS ON  CLINICAL  ACTION' (the header may wrap over two lines)."""
    joined = lines[i] + "\n" + (lines[i + 1] if i + 1 < len(lines) else "")
    starts = []
    for word in (r"FINDINGS?\s+ON\s+HISTORY", r"FINDINGS?\s+ON\b(?!\s+HISTORY)", r"CLINICAL", r"ACTION"):
        m = re.search(word, lines[i], re.I) or re.search(word, joined.split("\n")[1], re.I)
        if not m: return None
        starts.append(m.start())
    return sorted(starts) if len(set(starts)) == 4 else None


def _bounds_from_page(lines: list[str]) -> list[int] | None:
    """Column 1 starts at the page's left margin; columns 2-4 are the three most frequent text-start positions to its right."""
    starts = [s for ln in lines for s, _ in _segments(ln)]
    if not starts: return None
    left = min(starts)
    c = Counter(s // 3 for s in starts if s > left + 8)
    peaks: list[int] = []
    for bucket, n in sorted(c.items(), key=lambda x: (-x[1], x[0])):
        if n < 2: break
        if all(abs(bucket - p) > 4 for p in peaks): peaks.append(bucket)
        if len(peaks) == 3: break
    return [left] + sorted(p * 3 for p in peaks) if len(peaks) == 3 else None


def _split_at_bounds(segs: list[tuple[int, str]], bounds: list[int]) -> list[tuple[int, str]]:
    """A segment that runs across a column start (columns separated by a single space) is split at the space nearest that start."""
    out = []
    for s, t in segs:
        for b in bounds[1:]:
            if s < b - 3 and s + len(t) > b + 2:
                cut = t.rfind(" ", 0, b - s + 2)
                if cut > 0:
                    out.append((s, t[:cut])); t = t[cut + 1:]; s = s + cut + 1
        out.append((s, t))
    return out


def _col(start: int, bounds: list[int]) -> int:
    k = 0
    for j, b in enumerate(bounds):
        if start >= b - 3: k = j
    return k


def parse(pages: list[str]) -> tuple[list[Row], list[Prose]]:
    rows: list[Row] = []; prose: list[Prose] = []
    sec, title = "", ""; in_table = False; bounds: list[int] | None = None; cur: Row | None = None
    for pno, page in enumerate(pages, start=1):
        lines = [l.rstrip() for l in page.split("\n")]
        lines = [l for l in lines if l.strip() and not _RUNNING.search(l) and not _SIDEBAR.match(l)]
        # Column starts come from where the table text actually starts (header labels are centred, not aligned with their column).
        hdr = next((i for i, ln in enumerate(lines) if _HEADER.search(ln)), None)
        region = lines[hdr + 1:] if hdr is not None else (lines if in_table else [])
        page_bounds = _bounds_from_page(region) if region else None
        if page_bounds: bounds = page_bounds
        skip = 0
        for i, ln in enumerate(lines):
            if skip: skip -= 1; continue
            m = _is_section(ln)
            if m and len(ln.strip()) < 100:
                sec, title = m.group(1).rstrip("."), m.group(2).strip(); in_table = False; cur = None
                prose.append(Prose(sec, title, pno)); continue
            if _HEADER.search(ln):
                in_table = True; cur = None
                if i + 1 < len(lines) and re.search(r"EXAMINATION|JUDGE?MENT", lines[i + 1], re.I): skip = 1
                continue
            if _PROSE_HEAD.match(ln) and in_table:
                in_table = False; cur = None
            if in_table and bounds:
                segs = _segments(ln)
                first = segs[0] if segs else None
                if first and _col(first[0], bounds) == 0 and _ROW.match(first[1]):
                    mm = _ROW.match(first[1]); cur = Row(sec, title, pno, mm.group(1) or mm.group(2)); rows.append(cur)
                if cur is None:
                    continue
                cur.raw.append(ln)
                for s, t in _split_at_bounds(segs, bounds):
                    cur.cols[_col(s, bounds)].append(t)
            else:
                if not prose or prose[-1].section != sec: prose.append(Prose(sec, title, pno))
                prose[-1].lines.append(ln.strip())
    # Numbered fragments with nothing in the judgement/action columns are list items, not table rows: return them to the prose.
    kept = []
    for r in rows:
        if r.label.isdigit() and not r.text(2) and not r.text(3) and not r.text(1):
            blk = next((p for p in reversed(prose) if p.section == r.section), None)
            if blk is None: blk = Prose(r.section, r.title, r.page); prose.append(blk)
            blk.lines += [l.strip() for l in r.raw]
        else:
            kept.append(r)
    return kept, [p for p in prose if p.lines]


# ── Chunks for the knowledge base ──
def load_nso_layout(path, source_id: str, source_name: str, family: str, weight: float = 0.8):
    """`path` = `pdftotext -layout` output of a standing-orders PDF (pages separated by form feeds; scripts/knowledge/extract_nso_layout.py)."""
    from pathlib import Path
    from .chunks import Chunk, chunk_id
    rows, prose = parse(Path(path).read_text(encoding="utf-8", errors="ignore").split("\f"))
    out = []
    for r in rows:
        loc = f"§{r.section} {r.title}, p.{r.page}, row {r.label}"
        if r.structured:
            body = (f"Finding on history: {r.text(0)}\nFindings on examination: {r.text(1) or '—'}\n"
                    f"Clinical judgement: {r.text(2)}\nAction: {r.text(3)}")
            fields = {"row": r.label, "finding": r.text(0), "examination": r.text(1), "clinical_judgement": r.text(2), "action": r.text(3), "structured": True}
        else:
            body = "(table row; columns could not be separated reliably — read the whole row)\n" + r.raw_text()
            fields = {"row": r.label, "structured": False}
        out.append(Chunk(id=chunk_id(source_id, r.section, r.page, r.label, body[:40]), source_id=source_id, source_name=source_name, source_type="Guideline",
                         kind="fulltext", family=family, code=r.section or None, title=r.title, page=r.page,
                         text=f"[{source_name} — {loc}]\n{body}", heading_terms=r.title, weight=weight, fields=fields))
    for p in prose:
        buf, size, w = [], 0, 0
        def flush():
            nonlocal buf, size, w
            text = dehyphenate("\n".join(buf)).strip()
            if sum(c.isalpha() for c in text) >= 120:
                out.append(Chunk(id=chunk_id(source_id, p.section, p.page, "prose", w, text[:40]), source_id=source_id, source_name=source_name,
                                 source_type="Guideline", kind="fulltext", family=family, code=p.section or None, title=p.title, page=p.page,
                                 text=f"[{source_name} — §{p.section} {p.title}, p.{p.page}]\n{text}", heading_terms=p.title, weight=weight))
                w += 1
            buf, size = [], 0
        for ln in p.lines:
            if size + len(ln) > 1500 and size > 500: flush()
            buf.append(ln); size += len(ln) + 1
        flush()
    return out
