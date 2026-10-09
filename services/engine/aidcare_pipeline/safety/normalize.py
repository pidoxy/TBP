"""Text normalisation for matching only (never for display). docs/07 §7.2 rule 1."""
from __future__ import annotations

import re
import unicodedata

_APOSTROPHES = "'’‘`ʼ"
_NON_WORD = re.compile(r"[^a-z0-9]+")


def normalize_text(text: str) -> str:
    """NFKD -> strip combining marks (Yorùbá tone marks, Igbo/Yorùbá subdots) -> lower -> drop apostrophes
    -> every other non-alphanumeric run becomes one space."""
    if not text:
        return ""
    t = unicodedata.normalize("NFKD", text)
    t = "".join(ch for ch in t if not unicodedata.combining(ch))
    t = t.lower()
    for a in _APOSTROPHES:
        t = t.replace(a, "")
    # Letters that NFKD does not decompose.
    t = t.replace("ı", "i").replace("ł", "l").replace("ø", "o").replace("đ", "d")
    return _NON_WORD.sub(" ", t).strip()


def tokenize(text: str) -> list[str]:
    n = normalize_text(text)
    return n.split(" ") if n else []
