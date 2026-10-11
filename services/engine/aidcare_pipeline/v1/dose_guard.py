"""Dose guard (HZ-24): an AI may never invent or alter a dose. Any dose quantity in generated text must appear verbatim in the
retrieved source text; otherwise that sentence is replaced by a pointer to the standing order. Pure functions, fully tested."""
from __future__ import annotations

import re

# 125mg, 2.5 ml, 500 mcg, 1 tablet, 2 sachets, 5 drops, 10 IU, "8 hourly" (frequency is also a dose parameter)
_UNITS = r"(?:mg|mcg|µg|ug|g|kg|ml|l|iu|units?|tablets?|tabs?|caps?|capsules?|drops?|sachets?|puffs?|ampoules?|vials?|teaspoons?|tsp|tablespoons?)"
# A quantity "per decilitre / per litre" is a concentration (lab value: Hb 8.9 g/dL, glucose 110 mg/dL), not a dose.
_CONC = r"(?!\s?/\s?(?:d\s?l|l)\b)"
DOSE = re.compile(rf"(?<![\w.])(\d+(?:[.,]\d+)?(?:\s?-\s?\d+(?:[.,]\d+)?)?)\s?({_UNITS})\b{_CONC}(?:\s?/\s?\d*\s?{_UNITS}\b)?", re.I)
FREQ = re.compile(r"(?<![\w.])(\d{1,2})\s?-?\s?(hourly|hrly|times (?:a|per|each) day|times daily|x\s?daily)\b", re.I)


def _norm(s: str) -> str:
    return re.sub(r"[\s,]", "", s.lower()).replace("µg", "mcg").replace("ug", "mcg")


def _tokens(text: str) -> set[str]:
    out = {_norm(m.group(0)) for m in DOSE.finditer(text)}
    out |= {_norm(m.group(0)) for m in FREQ.finditer(text)}
    return out


def unverified(sentence: str, source_text: str) -> list[str]:
    """Dose/frequency tokens in `sentence` that do not occur in `source_text` (compared whitespace/case-insensitively)."""
    src = _tokens(source_text); hay = _norm(source_text)
    return [t for t in _tokens(sentence) if t not in src and t not in hay]


def guard(items: list[str], source_text: str, pointer: str) -> tuple[list[str], int]:
    """Replace any item containing an unverified dose with `pointer`; returns (items, number replaced). Order preserved, duplicates collapsed."""
    out: list[str] = []; n = 0
    for it in items:
        if unverified(it, source_text):
            n += 1
            if pointer not in out: out.append(pointer)
        else:
            out.append(it)
    return out, n


def guard_text(text: str, source_text: str, pointer: str) -> tuple[str, int]:
    """Same for a free-text field: sentences with unverified doses are replaced by the pointer."""
    parts = re.split(r"(?<=[.!?])\s+", text.strip()); out: list[str] = []; n = 0
    for s in parts:
        if unverified(s, source_text):
            n += 1; out.append(pointer) if pointer not in out else None
        else: out.append(s)
    return " ".join(out), n
