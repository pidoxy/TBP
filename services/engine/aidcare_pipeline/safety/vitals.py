"""Deterministic vital-sign rules (blood pressure). Numbers in free text are parsed, never interpreted by the model.
Thresholds are engineer-drafted from widely used obstetric/hypertension cut-offs and MUST be confirmed by the clinical governor:
  pregnancy:  >=160 systolic or >=110 diastolic -> URGENT (severe range);  >=140 or >=90 -> WATCH (refer)
  otherwise:  >=180 systolic or >=120 diastolic -> URGENT (severe hypertension)
Implausible readings (outside 50-300 / 20-200, or diastolic >= systolic) are ignored rather than guessed at."""
from __future__ import annotations

import re
from typing import List, Optional, Tuple

from .redflags import RedFlagHit

_BP = re.compile(r"(?<![\d/])(\d{2,3})\s*(?:/|over|on)\s*(\d{2,3})(?![\d/])", re.I)
_BP_CONTEXT = re.compile(r"\b(bp|b\.p\.|blood pressure|pressure|mmhg|hypertens\w*)\b", re.I)
_PREGNANT = re.compile(r"\b(pregnan\w*|weeks? (?:of )?gestation|\d{1,2}\s*weeks?\s*(?:pregnant|gestation|ga)\b|antenatal|anc\b|g\d\s*p\d|get belle|carry belle|dey carry belle|gestational)", re.I)


def blood_pressures(text: str) -> List[Tuple[int, int]]:
    """Readings like '165/112', 'BP 150 over 95'. Only numbers near a BP word (or written as mmHg) count, so '1/2 tablet' or dates do not."""
    out = []
    for m in _BP.finditer(text or ""):
        window = text[max(0, m.start() - 25): m.end() + 10]
        if not _BP_CONTEXT.search(window):
            continue
        s, d = int(m.group(1)), int(m.group(2))
        if 50 <= s <= 300 and 20 <= d <= 200 and d < s:
            out.append((s, d))
    return out


def vitals_hits(texts: List[str], pregnant_hint: Optional[bool] = None) -> List[RedFlagHit]:
    joined = " . ".join(t for t in texts if t)
    bps = blood_pressures(joined)
    if not bps:
        return []
    pregnant = pregnant_hint if pregnant_hint is not None else bool(_PREGNANT.search(joined))
    s, d = max(bps, key=lambda x: (x[0], x[1]))
    reading = f"{s}/{d}"
    if pregnant:
        if s >= 160 or d >= 110:
            return [RedFlagHit("RF-BP-SEVERE-PREGNANCY", reading, "mixed", "URGENT", "rule", False)]
        if s >= 140 or d >= 90:
            return [RedFlagHit("RF-BP-RAISED-PREGNANCY", reading, "mixed", "WATCH", "rule", False)]
        return []
    if s >= 180 or d >= 120:
        return [RedFlagHit("RF-BP-SEVERE", reading, "mixed", "URGENT", "rule", False)]
    return []
