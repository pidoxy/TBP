"""Multilingual red-flag matcher (docs/07 §7). Deterministic; fuzzy on long tokens; negation-aware."""
from __future__ import annotations

import json
import os
from dataclasses import dataclass, field
from pathlib import Path
from typing import Dict, List, Optional, Sequence

from .normalize import normalize_text, tokenize

_SEVERITY_ORDER = {"WATCH": 0, "URGENT": 1, "EMERGENCY": 2}


@dataclass(frozen=True)
class RedFlagHit:
    id: str
    matched: str
    lang: str            # language code, or "mixed" for cross-language proximity hits
    severity: str        # WATCH | URGENT | EMERGENCY
    category: str = ""
    negated: bool = False

    def as_contract(self) -> dict:
        """Shape of contracts.RedFlag (id, matched, lang, severity) + negated."""
        return {"id": self.id, "matched": self.matched, "lang": self.lang, "severity": self.severity, "negated": self.negated}


def _edit_distance_le1(a: str, b: str) -> bool:
    if a == b:
        return True
    la, lb = len(a), len(b)
    if abs(la - lb) > 1:
        return False
    i = j = 0
    edits = 0
    while i < la and j < lb:
        if a[i] == b[j]:
            i += 1; j += 1; continue
        edits += 1
        if edits > 1:
            return False
        if la == lb:
            i += 1; j += 1
        elif la > lb:
            i += 1
        else:
            j += 1
    return edits + (la - i) + (lb - j) <= 1


def _tok_eq(pattern_tok: str, text_tok: str) -> bool:
    if pattern_tok == text_tok:
        return True
    if len(pattern_tok) >= 4 and (text_tok == pattern_tok + "s" or pattern_tok == text_tok + "s"):
        return True  # simple plural/3rd-person ("pains", "hurts")
    # Typos/ASR slips: allow one edit only on tokens of 5+ letters (avoids "pain"/"pan"-type false hits).
    return len(pattern_tok) >= 5 and len(text_tok) >= 4 and _edit_distance_le1(pattern_tok, text_tok)


def _find_phrase(tokens: Sequence[str], phrase: Sequence[str], start_at: int = 0) -> List[int]:
    n, m = len(tokens), len(phrase)
    out: List[int] = []
    if m == 0:
        return out
    for i in range(start_at, n - m + 1):
        if all(_tok_eq(phrase[k], tokens[i + k]) for k in range(m)):
            out.append(i)
    return out


@dataclass
class _Entry:
    id: str
    category: str
    severity: str
    negatable: bool
    phrases: Dict[str, List[List[str]]] = field(default_factory=dict)
    proximity: List[dict] = field(default_factory=list)


class RedFlagMatcher:
    def __init__(self, lexicon: dict):
        self.version = lexicon.get("version", "unknown")
        self.status = lexicon.get("status", "UNKNOWN")
        self._negators = {n for lst in lexicon.get("negators", {}).values() for n in (normalize_text(x) for x in lst) if n}
        self._entries: List[_Entry] = []
        for e in lexicon["entries"]:
            ent = _Entry(e["id"], e.get("category", ""), e["severity"], bool(e.get("negatable", True)))
            for lang, plist in e.get("phrases", {}).items():
                ent.phrases[lang] = [tokenize(p) for p in plist if tokenize(p)]
            for prox in e.get("proximity", []):
                ent.proximity.append({
                    "groups": [[tokenize(p) for p in g if tokenize(p)] for g in prox["groups"]],
                    "window": int(prox.get("window", 4)),
                })
            self._entries.append(ent)

    # -- negation -----------------------------------------------------------------------------
    def _is_negated(self, tokens: Sequence[str], start: int, end: int, between: Sequence[str] = ()) -> bool:
        """Negation = a negator within 3 tokens BEFORE the match, or (proximity matches only) between the
        two anchor groups ("chest no dey pain"). Words inside a matched phrase never negate it: several
        emergency phrases contain negators themselves ("mi ko le jade", "i no fit breathe")."""
        before = tokens[max(0, start - 3):start]
        return any(t in self._negators for t in before) or any(t in self._negators for t in between)

    # -- matching -----------------------------------------------------------------------------
    def check(self, *texts: str) -> List[RedFlagHit]:
        """Check one or more texts (transcript, extracted symptoms joined, manual context). Returns de-duplicated hits."""
        hits: Dict[tuple, RedFlagHit] = {}
        for text in texts:
            tokens = tokenize(text or "")
            if not tokens:
                continue
            for ent in self._entries:
                for lang, plist in ent.phrases.items():
                    for ptoks in plist:
                        for pos in _find_phrase(tokens, ptoks):
                            self._record(hits, ent, lang, " ".join(tokens[pos:pos + len(ptoks)]),
                                         ent.negatable and self._is_negated(tokens, pos, pos + len(ptoks)))
                for prox in ent.proximity:
                    self._match_proximity(hits, ent, tokens, prox)
        return sorted(hits.values(), key=lambda h: (-_SEVERITY_ORDER[h.severity], h.id))

    def _match_proximity(self, hits: dict, ent: _Entry, tokens: Sequence[str], prox: dict) -> None:
        groups, window = prox["groups"], prox["window"]
        pos_lists: List[List[tuple]] = []
        for g in groups:
            ps: List[tuple] = []
            for ptoks in g:
                for p in _find_phrase(tokens, ptoks):
                    ps.append((p, p + len(ptoks)))
            if not ps:
                return
            pos_lists.append(ps)
        # Two-group proximity (the only form used): any pair within `window` tokens.
        a_list, b_list = pos_lists[0], pos_lists[1]
        for a in a_list:
            for b in b_list:
                if a == b:
                    continue
                lo, hi = (a, b) if a[0] <= b[0] else (b, a)
                if lo[1] > hi[0]:
                    continue  # overlapping spans
                if hi[0] - lo[1] <= window:
                    start, end = lo[0], hi[1]
                    self._record(hits, ent, "mixed", " ".join(tokens[start:end]),
                                 ent.negatable and self._is_negated(tokens, start, end, tokens[lo[1]:hi[0]]))
                    return

    @staticmethod
    def _record(hits: dict, ent: _Entry, lang: str, matched: str, negated: bool) -> None:
        sev = "WATCH" if negated else ent.severity
        key = (ent.id, negated)
        prev = hits.get(key)
        if prev is None or _SEVERITY_ORDER[sev] > _SEVERITY_ORDER[prev.severity]:
            hits[key] = RedFlagHit(ent.id, matched, lang, sev, ent.category, negated)


_DEFAULT: Optional[RedFlagMatcher] = None


def default_lexicon_path() -> Path:
    env = os.getenv("REDFLAG_LEXICON_PATH")
    if env:
        return Path(env)
    here = Path(__file__).resolve()
    # <repo>/services/engine/aidcare_pipeline/safety/redflags.py -> <repo>/packages/i18n/redflags/lexicon.json
    return here.parents[4] / "packages" / "i18n" / "redflags" / "lexicon.json"


def load_default_matcher() -> RedFlagMatcher:
    global _DEFAULT
    if _DEFAULT is None:
        with open(default_lexicon_path(), encoding="utf-8") as fh:
            _DEFAULT = RedFlagMatcher(json.load(fh))
    return _DEFAULT
