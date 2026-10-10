"""Deterministic safety layer (docs/07 §7, docs/08 §3). Pure Python, no external deps, no I/O at call time."""
from .normalize import normalize_text, tokenize
from .redflags import RedFlagMatcher, RedFlagHit, load_default_matcher
from .rules import RuleEngine
from .layer import SafetyLayer
from .floor import (
    URGENCY_ORDER, apply_urgency_floor, floor_for_flags, max_urgency, traffic_light_for,
)

__all__ = [
    "normalize_text", "tokenize", "RuleEngine", "SafetyLayer", "RedFlagMatcher", "RedFlagHit", "load_default_matcher",
    "URGENCY_ORDER", "apply_urgency_floor", "floor_for_flags", "max_urgency", "traffic_light_for",
]
