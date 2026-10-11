"""One object the pipeline asks for safety hits: free-text red flags (lexicon) + combination rules (age/context). Deterministic."""
from __future__ import annotations

from typing import List, Optional

from .redflags import RedFlagHit, RedFlagMatcher
from .rules import RuleEngine, age_interval
from .vitals import vitals_hits


class SafetyLayer:
    def __init__(self, matcher: RedFlagMatcher, rules: Optional[RuleEngine] = None):
        self.matcher, self.rules = matcher, rules
        self.version = matcher.version if rules is None else f"{matcher.version}+rules-{rules.version}"
        self.status = matcher.status
        self.rules_status = rules.status if rules else None

    def check(self, *texts: str, age_years: Optional[int] = None, age_months: Optional[int] = None) -> List[RedFlagHit]:
        hits = list(self.matcher.check(*texts))
        if self.rules is not None:
            seen = {h.id for h in hits if not h.negated}
            hits += [h for h in self.rules.evaluate([t for t in texts if t], age_interval(age_years, age_months)) if h.id not in seen]
        hits += vitals_hits(list(texts))                      # blood pressure read from the text (deterministic)
        order = {"WATCH": 0, "URGENT": 1, "EMERGENCY": 2}
        return sorted(hits, key=lambda h: (-order[h.severity], h.id))
