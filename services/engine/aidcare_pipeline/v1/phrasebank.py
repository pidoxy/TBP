"""Static, human-reviewed safety text (docs/07 §7.5). Never generated or machine-translated."""
from __future__ import annotations

import json
from pathlib import Path

LANGS = ("en", "pcm", "ha", "yo", "ig")


class PhraseBank:
    def __init__(self, data: dict, require_reviewed: bool = False):
        self.entries: dict[str, dict[str, str]] = data["entries"]
        self.reviewed: dict[str, bool] = data.get("reviewed", {})
        self.require_reviewed = require_reviewed
        self.version = data.get("version", "unknown")

    @classmethod
    def load(cls, path: Path, require_reviewed: bool = False) -> "PhraseBank":
        return cls(json.loads(Path(path).read_text(encoding="utf-8")), require_reviewed)

    def _usable(self, lang: str) -> bool:
        return lang == "en" or not self.require_reviewed or self.reviewed.get(lang, False)

    def get(self, key: str, lang: str) -> str:
        """Phrase in `lang`; falls back to English when the language lacks the entry or (in production) is unreviewed.
        English is ALWAYS available so emergency text is never withheld."""
        e = self.entries[key]
        if lang in e and self._usable(lang):
            return e[lang]
        return e["en"]

    def emergency(self, lang: str) -> str:
        """Local text first, then English, so a mixed-language reader always sees an understandable instruction."""
        local = self.get("EMERGENCY_GENERIC", lang)
        en = self.entries["EMERGENCY_GENERIC"]["en"]
        return local if local == en else f"{local}\n{en}"

    def all_emergency(self) -> dict[str, str]:
        return {l: self.emergency(l) for l in LANGS}
