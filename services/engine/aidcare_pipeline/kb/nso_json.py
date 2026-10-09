"""Digitised summary entries (the original 181-chunk index) → Chunks. Structured, high precision, but a lossy summary of the orders."""
from __future__ import annotations

import json
from pathlib import Path

from .chunks import Chunk, chunk_id


def load_summary_json(path: Path, source_id: str, source_name: str, family: str) -> list[Chunk]:
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    out: list[Chunk] = []
    for sec in data.get("sections", []):
        for sub in sec.get("subsections", []):
            for i, e in enumerate(sub.get("entries", [])):
                hist = e.get("history", []) or []; exam = e.get("examination", []) or []
                judg = e.get("clinical_judgement", "") or ""; act = e.get("action", []) or []; notes = e.get("notes", []) or []
                case = e.get("case", "") or ""
                text = "\n".join(p for p in [
                    f"Case: {case}" if case else "", "History: " + "; ".join(hist) if hist else "", "Examination: " + "; ".join(exam) if exam else "",
                    f"Clinical judgement: {judg}" if judg else "", "Actions: " + "; ".join(act) if act else "", "Notes: " + "; ".join(notes) if notes else "",
                ] if p)
                out.append(Chunk(
                    id=chunk_id(source_id, sub.get("code"), i, case), source_id=source_id, source_name=source_name, source_type="Guideline", kind="summary", family=family,
                    code=str(sub.get("code")), title=str(sub.get("title", "")), page=None, text=text,
                    heading_terms=f"{case} {sub.get('title', '')} {sec.get('title', '')}", weight=1.0,
                    fields={"case": case, "clinical_judgement": judg, "action": act, "notes": notes, "section_title": sec.get("title", "")},
                ))
    return out
