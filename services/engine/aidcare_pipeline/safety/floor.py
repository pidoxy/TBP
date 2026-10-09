"""Urgency floor: final = max(LLM, rule floor). The LLM can raise but never lower (FR-TRI-03).
Mirrors packages/contracts/src/urgency.ts; tests assert the enum order matches the generated JSON Schema."""
from __future__ import annotations

from typing import Iterable, Optional, Tuple

URGENCY_ORDER = ["ROUTINE", "MONITOR", "REFER", "URGENT", "EMERGENCY"]
_FLOOR_FOR_SEVERITY = {"WATCH": "REFER", "URGENT": "URGENT", "EMERGENCY": "EMERGENCY"}


def _rank(u: str) -> int:
    return URGENCY_ORDER.index(u)


def max_urgency(a: str, b: str) -> str:
    return a if _rank(a) >= _rank(b) else b


def traffic_light_for(u: str) -> str:
    return "GREEN" if u in ("ROUTINE", "MONITOR") else "AMBER" if u == "REFER" else "RED"


def floor_for_flags(flags: Iterable) -> Optional[str]:
    """Highest floor over non-negated flags; None when there is none. Negated hits never raise the floor."""
    best: Optional[str] = None
    for f in flags:
        if getattr(f, "negated", False):
            continue
        fl = _FLOOR_FOR_SEVERITY[f.severity]
        best = fl if best is None else max_urgency(best, fl)
    return best


def apply_urgency_floor(llm: str, floor: Optional[str]) -> Tuple[str, str]:
    """Return (final_urgency, source) where source is 'LLM' | 'RULE' | 'BOTH'."""
    if llm not in URGENCY_ORDER:
        raise ValueError(f"unknown urgency {llm!r}")  # callers must fail toward caution, never default to ROUTINE
    if floor is None:
        return llm, "LLM"
    if _rank(floor) > _rank(llm):
        return floor, "RULE"
    if _rank(floor) == _rank(llm):
        return llm, "BOTH"
    return llm, "LLM"
