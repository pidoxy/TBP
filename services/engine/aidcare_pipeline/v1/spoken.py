"""Deterministic spoken reply (WP-37): static phrase-bank sentences for urgency and destination, then the localised actions.
The urgency and destination are never LLM-written, so what is spoken can never be softer than the safety floor."""
from __future__ import annotations

import re

from .phrasebank import PhraseBank

MAX_CHARS = 900
_NUM = re.compile(r"^\s*\d+[.)]\s*")


def spoken_text(phrases: PhraseBank, lang: str, urgency: str, referral_level: str | None, actions: list[str], emergency_instruction: str | None = None) -> str:
    parts: list[str] = []
    if urgency == "EMERGENCY" or emergency_instruction:
        parts.append(emergency_instruction or phrases.emergency(lang))
    else:
        parts.append(phrases.get(f"URGENCY_SPOKEN_{urgency}", lang) if f"URGENCY_SPOKEN_{urgency}" in phrases.entries else "")
    if referral_level and f"GOTO_{referral_level}" in phrases.entries:
        parts.append(phrases.get(f"GOTO_{referral_level}", lang))
    for a in actions[:3]:
        a = _NUM.sub("", a).strip()
        if a:
            parts.append(a if a.endswith((".", "!", "?")) else a + ".")
    text = " ".join(p.strip() for p in parts if p and p.strip())
    return text[:MAX_CHARS]
