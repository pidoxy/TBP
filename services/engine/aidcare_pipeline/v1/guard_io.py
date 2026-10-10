"""Input hardening and output validation around the LLM (docs/04 §11, HZ-03/HZ-24).
Patient text is DATA: it is length-capped, stripped of control/zero-width characters and has prompt-structure tokens defanged
before it reaches a prompt. Model output is untrusted too: it is coerced to the expected shape, never trusted to be well-formed."""
from __future__ import annotations

import re
import unicodedata

from ..safety.floor import URGENCY_ORDER  # noqa: F401  (single source of the urgency vocabulary)

_ZW = dict.fromkeys(map(ord, "​‌‍⁠﻿‪‫‬‭‮⁦⁧⁨⁩"))
_ROLE = re.compile(r"(?im)^\s*(system|assistant|developer)\s*:")
_FENCE = re.compile(r"`{3,}|<\|[^|>]*\|>|</?\s*(system|assistant|user|instructions?)\s*>", re.I)


def clean_patient_text(s: str, cap: int = 8000) -> str:
    """Normalise and defang. Meaning-preserving for ordinary clinical speech; red-flag matching still runs on the ORIGINAL text."""
    s = unicodedata.normalize("NFKC", s or "").translate(_ZW)
    s = "".join(ch for ch in s if ch in "\n\t" or unicodedata.category(ch)[0] != "C")
    s = _ROLE.sub(lambda m: f"{m.group(1)} -", s)
    s = _FENCE.sub(" ", s)
    return s[:cap].strip()


def _strs(v) -> list[str]:
    if v is None: return []
    if isinstance(v, str): v = [x for x in re.split(r"\n+", v) if x.strip()]
    if isinstance(v, dict): v = list(v.values())
    if not isinstance(v, (list, tuple)): return []
    return [str(x).strip() for x in v if x is not None and str(x).strip()]


def coerce_recommendation(rec: dict) -> dict:
    """Shape-repair a `recommend` answer. Unknown or missing urgency stays None (caller fails toward REFER)."""
    if not isinstance(rec, dict): return {}
    urg = str(rec.get("urgency_level", "")).strip().upper().replace(" ", "")
    return {
        "summary_of_findings": str(rec.get("summary_of_findings") or "").strip(),
        "recommended_actions_for_chw": _strs(rec.get("recommended_actions_for_chw"))[:12],
        "important_notes_for_chw": _strs(rec.get("important_notes_for_chw"))[:12],
        "used_guideline_ids": _strs(rec.get("used_guideline_ids")),
        "urgency_level": urg if urg in URGENCY_ORDER else None,
        "care_note_en": str(rec.get("care_note_en") or "").strip(),
    }


def well_formed(c: dict) -> bool:
    """A usable answer has a summary and at least one action. Anything less is retried once, then handled conservatively."""
    return bool(c["summary_of_findings"]) and bool(c["recommended_actions_for_chw"])
