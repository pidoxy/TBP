"""Deterministic scope-of-practice gate (FR-SCOPE-01, docs/08).

Mirrors the urgency floor's philosophy: a deterministic layer the LLM cannot override.
Every knowledge-base entry belongs to a cadre's National Standing Order (its ``family``:
``jchew`` | ``chew`` | ``cho``). Scope of practice widens JCHEW -> CHEW -> CHO. A worker may
act only within their own cadre's standing order and below; when the only matching guidance
belongs to a HIGHER cadre, the case is beyond the worker's scope and must be escalated.

Referral/escalation is always *within* scope -- it is exactly what a worker does when a case
is beyond them -- so a scope decision never lowers urgency, it can only hold or raise it.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Optional

# Widening order of practice.
CADRE_ORDER = ["JCHEW", "CHEW", "CHO"]
_FAMILY_TO_CADRE = {"jchew": "JCHEW", "chew": "CHEW", "cho": "CHO"}
CADRE_LABEL = {
    "JCHEW": "Junior CHEW (JCHEW)",
    "CHEW": "Community Health Extension Worker (CHEW)",
    "CHO": "Community Health Officer (CHO)",
}


def normalize_cadre(c: Optional[str]) -> Optional[str]:
    """Accept 'CHEW', 'chew', or a chunk family; return the canonical cadre or None."""
    if not c:
        return None
    u = str(c).strip().upper()
    if u in CADRE_ORDER:
        return u
    return _FAMILY_TO_CADRE.get(str(c).strip().lower())


def _rank(c: Optional[str]) -> int:
    c = normalize_cadre(c)
    return CADRE_ORDER.index(c) if c in CADRE_ORDER else -1


def entry_cadre(e) -> Optional[str]:
    """The cadre a retrieved entry belongs to, from its chunk ``family`` (None if untagged)."""
    fam = (getattr(e, "raw", None) or {}).get("family")
    return normalize_cadre(fam)


@dataclass
class ScopeDecision:
    # None = not evaluated (no cadre supplied, or nothing retrieved); True/False otherwise.
    within_scope: Optional[bool]
    escalate_to_cadre: Optional[str] = None
    basis: Optional[str] = None
    # Entries the worker may actually treat from (their cadre or below, plus untagged clinical refs).
    in_scope_entries: list = field(default_factory=list)


def evaluate(cadre: Optional[str], entries: list) -> ScopeDecision:
    """Decide whether the retrieved guidance is within the worker's cadre.

    - cadre unknown  -> not gated (back-compat): every retrieved entry stays available.
    - some entry at the worker's cadre or below (or untagged clinical/IDSR) -> within scope.
    - only HIGHER-cadre entries matched            -> out of scope; escalate to the nearest cadre above.
    - nothing retrieved                            -> not evaluated (triage handles 'no standing order' -> REFER).
    """
    cadre = normalize_cadre(cadre)
    if cadre is None:
        return ScopeDecision(None, in_scope_entries=list(entries))

    worker = _rank(cadre)
    in_scope: list = []
    higher: list = []
    for e in entries:
        er = _rank(entry_cadre(e))
        if er == -1:
            # Untagged source (clinical textbook / IDSR): not cadre-restricted guidance.
            in_scope.append(e)
        elif er <= worker:
            in_scope.append(e)
        else:
            higher.append(e)

    if in_scope:
        return ScopeDecision(True, in_scope_entries=in_scope)
    if higher:
        target = min((entry_cadre(e) for e in higher), key=_rank)
        basis = (
            f"Standing-order guidance for this presentation is at {CADRE_LABEL.get(target, target)} "
            f"level, beyond {CADRE_LABEL.get(cadre, cadre)} scope."
        )
        return ScopeDecision(False, escalate_to_cadre=target, basis=basis, in_scope_entries=[])
    return ScopeDecision(None, in_scope_entries=[])
