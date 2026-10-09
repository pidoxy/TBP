"""Referral destination (FR-TRI-10). Deterministic: a conservative default by urgency, raised (never lowered) when the cited
standing-order text names a higher level of care. The LLM does not choose the destination."""
from __future__ import annotations

import re

LEVELS = ("HOME", "LOCAL_CLINIC", "DISTRICT_HOSPITAL", "SPECIALISED_FACILITY")
LABEL = {
    "HOME": "Manage at home / community, with return advice",
    "LOCAL_CLINIC": "Primary health centre (PHC) / local clinic",
    "DISTRICT_HOSPITAL": "Secondary facility / district or general hospital",
    "SPECIALISED_FACILITY": "Tertiary / specialist facility",
}
DEFAULT_BY_URGENCY = {"ROUTINE": "HOME", "MONITOR": "HOME", "REFER": "LOCAL_CLINIC", "URGENT": "DISTRICT_HOSPITAL", "EMERGENCY": "DISTRICT_HOSPITAL"}

_SPECIAL = re.compile(r"\b(tertiary|teaching hospital|specialist (?:hospital|centre|center|facility|care)|referral centre|referral center|neurosurg|comprehensive emergency)", re.I)
_HOSPITAL = re.compile(r"\b(hospital|secondary (?:health )?(?:facility|care)|general hospital|district|comprehensive (?:health|care)|bemonc|cemonc)", re.I)
_CLINIC = re.compile(r"\b(phc|primary health (?:care )?(?:centre|center|facility)|health (?:centre|center)|clinic|health facility)", re.I)


def _named(text: str) -> str | None:
    if _SPECIAL.search(text): return "SPECIALISED_FACILITY"
    if _HOSPITAL.search(text): return "DISTRICT_HOSPITAL"
    if _CLINIC.search(text): return "LOCAL_CLINIC"
    return None


def referral_for(urgency: str, source_texts: list[str]) -> dict:
    """Returns {"referral_level", "referral_label", "referral_basis"}. Sources can raise the level only when the case needs referral at all."""
    base = DEFAULT_BY_URGENCY.get(urgency, "LOCAL_CLINIC")
    level, basis = base, "default for urgency"
    if urgency in ("REFER", "URGENT", "EMERGENCY"):
        named = [n for n in (_named(t) for t in source_texts) if n]
        if named:
            top = max(named, key=LEVELS.index)
            if LEVELS.index(top) > LEVELS.index(base):
                level, basis = top, "named in the cited standing order"
            else:
                basis = "default for urgency; consistent with the cited standing order"
    return {"referral_level": level, "referral_label": LABEL[level], "referral_basis": basis}
