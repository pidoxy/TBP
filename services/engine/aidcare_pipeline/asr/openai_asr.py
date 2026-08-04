# aidcare_pipeline/asr/openai_asr.py
# OpenAI speech-to-text. Defaults to gpt-4o-transcribe (stronger on accents/
# code-switch than whisper-1); whisper-1 selectable for the legacy baseline.

from __future__ import annotations

import os
from typing import Optional

from .base import ASRProvider, ASRResult

# whisper-1 accepts these ISO hints; Nigerian Pidgin auto-detects (English-adjacent).
_LANG_MAP = {"ha": "ha", "yo": "yo", "ig": "ig", "en": "en", "pcm": None}

# gpt-4o-transcribe does NOT recognize the Nigerian ISO codes ('ha'/'yo'/'ig' →
# 400 "Language code not recognized"), and forcing a single language is wrong for
# code-switched audio anyway. So for gpt-4o models we auto-detect (no hint).
def _resolve_hint(model: str, language: Optional[str]) -> Optional[str]:
    if not language:
        return None
    if model.startswith("whisper"):
        return _LANG_MAP.get(language)
    return None  # gpt-4o-transcribe et al.: let it auto-detect (code-switch-friendly)


class OpenAIASR(ASRProvider):
    name = "openai"

    def __init__(self, model: Optional[str] = None):
        self.default_model = model or os.getenv("OPENAI_ASR_MODEL", "gpt-4o-transcribe")

    def available(self) -> tuple[bool, str]:
        if not os.environ.get("OPENAI_API_KEY"):
            return False, "OPENAI_API_KEY not set"
        return True, ""

    def _transcribe(self, audio_path: str, language: Optional[str] = None) -> ASRResult:
        from openai import OpenAI

        client = OpenAI(api_key=os.environ["OPENAI_API_KEY"])
        hint = _resolve_hint(self.default_model, language)
        kwargs = {"model": self.default_model, "response_format": "text"}
        if hint:
            kwargs["language"] = hint
        with open(audio_path, "rb") as fh:
            kwargs["file"] = fh
            resp = client.audio.transcriptions.create(**kwargs)
        text = resp.strip() if isinstance(resp, str) else str(resp).strip()
        return ASRResult(text=text, provider=self.name, model=self.default_model,
                         language_hint=language)
