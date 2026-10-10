"""Deterministic combination rules (docs/08 §3): age- and context-aware floors that the free-text lexicon cannot express
("fever" alone is not urgent; fever in a baby under 2 months is). Built on the same negation-aware matcher as the lexicon.
Rules can only RAISE urgency. An age-limited rule never fires when the age is unknown (we do not guess)."""
from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Optional

from .redflags import RedFlagHit, RedFlagMatcher

_FLOOR_SEVERITY = {"REFER": "WATCH", "URGENT": "URGENT", "EMERGENCY": "EMERGENCY"}


@dataclass(frozen=True)
class Rule:
    id: str
    floor: str
    source: str
    months_lt: Optional[float]
    years_lt: Optional[float]
    group_ids: tuple[str, ...]

    def age_ok(self, age_months: Optional[tuple[float, float]]) -> bool:
        """`age_months` is the (lowest, highest) age consistent with what we know. An age-limited rule fires only when the WHOLE
        interval is below the limit: "0 years" (0-11 months) is not "under 2 months"."""
        if self.months_lt is None and self.years_lt is None:
            return True
        if age_months is None:
            return False                                   # unknown age never satisfies an age-limited rule
        hi = age_months[1]
        if self.months_lt is not None and hi >= self.months_lt:
            return False
        if self.years_lt is not None and hi >= self.years_lt * 12:
            return False
        return True


class RuleEngine:
    def __init__(self, spec: dict, negators: dict | None = None):
        self.version = spec.get("version", "unknown"); self.status = spec.get("status", "UNKNOWN")
        entries, rules = [], []
        for r in spec["entries"]:
            if r["floor"] not in _FLOOR_SEVERITY:
                raise ValueError(f"rule {r['id']}: bad floor {r['floor']!r}")
            gids = []
            for i, g in enumerate(r["groups"]):
                gid = f"{r['id']}::g{i}"; gids.append(gid)
                entries.append({"id": gid, "category": r["id"], "severity": "URGENT", "negatable": True, "phrases": g})
            age = r.get("age") or {}
            rules.append(Rule(r["id"], r["floor"], r.get("source", ""), age.get("months_lt"), age.get("years_lt"), tuple(gids)))
        self.rules = rules
        self._matcher = RedFlagMatcher({"version": self.version, "status": self.status, "negators": negators or {}, "entries": entries})

    @classmethod
    def load(cls, path: Path, negators: dict | None = None) -> "RuleEngine":
        return cls(json.loads(Path(path).read_text(encoding="utf-8")), negators)

    def evaluate(self, texts: list[str], age_months: Optional[tuple[float, float]]) -> list[RedFlagHit]:
        """Rule hits as RedFlagHit objects (id = the rule id) so the rest of the pipeline treats them like any red flag."""
        live = {h.id for h in self._matcher.check(*texts) if not h.negated}
        out: list[RedFlagHit] = []
        for r in self.rules:
            if r.age_ok(age_months) and all(g in live for g in r.group_ids):
                out.append(RedFlagHit(r.id, r.source.split(":")[0][:80], "mixed", _FLOOR_SEVERITY[r.floor], "rule", False))
        return out


def age_interval(age_years: Optional[int] = None, age_months: Optional[int] = None) -> Optional[tuple[float, float]]:
    """Exact when months are known; otherwise whole years give a 12-month interval; nothing known gives None."""
    if age_months is not None:
        return (float(age_months), float(age_months))
    if age_years is not None:
        return (age_years * 12.0, age_years * 12.0 + 11.0)
    return None
