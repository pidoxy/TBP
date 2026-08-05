# aidcare_pipeline/asr/sahara.py
# Intron Sahara v2.5 — African-accent-optimized, code-switch-aware ASR.
# This is the challenge's REQUIRED model and the intended PRODUCT default: per the
# challenge, the product and demo are built on Sahara; the benchmark then compares
# Sahara against 2+ others.
#
# API shape confirmed from docs.voice.intron.io (STT → File Upload Sync):
#   POST https://infer.voice.intron.io/file/v1/upload/sync
#   Authorization: Bearer <API_KEY>
#   multipart: audio_file_blob=@<file>, audio_file_name="<name>",
#              use_language_asr_input=<code>   (default "en")
#   response JSON: data.audio_transcript
#
# Key: SAHARA_API_KEY (or INTRON_API_KEY), from voice.intron.io → Developer tab.
# Endpoint/field names are env-overridable in case the API revs.

from __future__ import annotations

import os
from typing import Optional

from .base import ASRProvider, ASRResult

# Our language codes → Sahara `use_language_asr_input` codes (code-switch pairs).
# Supported today: Hausa-, Yoruba-, Pidgin-English. Igbo-English is NOT yet live
# (Intron: "coming next week") — omit the hint so Sahara doesn't reject 'ig'; the
# app should prefer another provider for Igbo until Sahara adds it.
_LANG_MAP = {"ha": "ha", "yo": "yo", "pcm": "pcm", "en": "en"}
# Languages Sahara cannot yet code-switch (surface this instead of failing silently).
_UNSUPPORTED = {"ig"}


class SaharaASR(ASRProvider):
    name = "sahara"

    def __init__(self):
        self.default_model = os.getenv("SAHARA_MODEL", "sahara-2.5")
        self.url = os.getenv(
            "SAHARA_URL", "https://infer.voice.intron.io/file/v1/upload/sync"
        )

    def _key(self) -> Optional[str]:
        return os.environ.get("SAHARA_API_KEY") or os.environ.get("INTRON_API_KEY")

    def available(self) -> tuple[bool, str]:
        if not self._key():
            return False, ("SAHARA_API_KEY / INTRON_API_KEY not set "
                           "(voice.intron.io → Developer tab)")
        return True, ""

    def _transcribe(self, audio_path: str, language: Optional[str] = None) -> ASRResult:
        import httpx

        headers = {"Authorization": f"Bearer {self._key()}"}
        data = {"audio_file_name": os.path.basename(audio_path)}
        # Only send a language hint Sahara supports; else let it default to "en".
        if language and language in _LANG_MAP:
            data["use_language_asr_input"] = _LANG_MAP[language]
        note = "igbo-english not yet supported by Sahara" if language in _UNSUPPORTED else None

        with open(audio_path, "rb") as fh:
            files = {"audio_file_blob": (os.path.basename(audio_path), fh,
                                         "application/octet-stream")}
            with httpx.Client(timeout=120.0) as client:
                resp = client.post(self.url, headers=headers, data=data, files=files)
        resp.raise_for_status()
        payload = resp.json()
        # Documented shape: { "data": { "audio_transcript": "..." } }
        text = ""
        if isinstance(payload, dict):
            d = payload.get("data")
            if isinstance(d, dict):
                text = (d.get("audio_transcript") or "").strip()
            elif isinstance(payload.get("audio_transcript"), str):
                text = payload["audio_transcript"].strip()
        return ASRResult(text=text, provider=self.name, model=self.default_model,
                         language_hint=language,
                         raw={"status": resp.status_code, "note": note} if note
                              else {"status": resp.status_code})
