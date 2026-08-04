# aidcare_pipeline/asr/gemini_asr.py
# Google Gemini multimodal STT. Gemini transcribes audio directly from a prompt,
# and (unlike a language-locked ASR) tends to preserve code-switching because it
# is not forced into a single output language — a useful contrast in the benchmark.

from __future__ import annotations

import os
from typing import Optional

from .base import ASRProvider, ASRResult

_LANG_NAME = {"ha": "Hausa", "yo": "Yoruba", "ig": "Igbo",
              "pcm": "Nigerian Pidgin", "en": "English"}

# Verbatim transcription prompt: keep the mixed languages exactly as spoken.
_PROMPT = (
    "Transcribe this audio verbatim. The speaker may code-switch between English "
    "and a Nigerian language ({lang}) within the same sentence. Write each word in "
    "the language it was actually spoken in — do NOT translate to English and do "
    "NOT normalize to a single language. Output only the transcript text, nothing else."
)


class GeminiASR(ASRProvider):
    name = "gemini"

    def __init__(self, model: Optional[str] = None):
        self.default_model = model or os.getenv("GEMINI_ASR_MODEL", "gemini-1.5-flash")

    def available(self) -> tuple[bool, str]:
        if not os.environ.get("GOOGLE_API_KEY"):
            return False, "GOOGLE_API_KEY not set"
        try:
            import google.generativeai  # noqa: F401
        except Exception:
            return False, "google-generativeai not installed"
        return True, ""

    def _transcribe(self, audio_path: str, language: Optional[str] = None) -> ASRResult:
        import google.generativeai as genai

        genai.configure(api_key=os.environ["GOOGLE_API_KEY"])
        lang = _LANG_NAME.get(language, "a Nigerian language") if language else "a Nigerian language"
        audio_file = genai.upload_file(path=audio_path)
        try:
            model = genai.GenerativeModel(self.default_model)
            resp = model.generate_content(
                [_PROMPT.format(lang=lang), audio_file],
                generation_config=genai.types.GenerationConfig(temperature=0.0),
            )
            text = (resp.text or "").strip()
        finally:
            try:
                genai.delete_file(audio_file.name)
            except Exception:
                pass
        return ASRResult(text=text, provider=self.name, model=self.default_model,
                         language_hint=language)
