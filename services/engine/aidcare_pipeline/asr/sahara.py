# aidcare_pipeline/asr/sahara.py
# Intron Sahara v2.5 — African-accent-optimized, code-switch-aware ASR.
# This is the challenge's required model and our hypothesized product default.
#
# The exact request/response shape lives behind the authenticated docs
# (docs.voice.intron.io; key from voice.intron.io -> Developers). Rather than
# hardcode guesses, everything is env-configurable so this is a true drop-in once
# the key + endpoint are confirmed:
#
#   SAHARA_API_KEY        (or INTRON_API_KEY)   -- required
#   SAHARA_BASE_URL       default https://api.intron.io
#   SAHARA_TRANSCRIBE_PATH default /v1/transcribe
#   SAHARA_AUTH_SCHEME    default "Bearer"      -- header: Authorization: Bearer <key>
#   SAHARA_FILE_FIELD     default "file"        -- multipart field name for the audio
#   SAHARA_LANG_FIELD     default "language"    -- form field for the language hint
#   SAHARA_MODEL          default "sahara-2.5"
#
# TODO(confirm-with-docs): verify path/field names against docs.voice.intron.io
# once the key is issued; only these env defaults should need to change.

from __future__ import annotations

import os
from typing import Optional

from .base import ASRProvider, ASRResult

# Sahara advertises code-switch language *pairs*; pass Nigerian pair codes through.
_LANG_MAP = {"ha": "ha-en", "yo": "yo-en", "ig": "ig-en", "pcm": "pcm", "en": "en"}


def _extract_text(payload) -> str:
    """Tolerate the common JSON response shapes until we confirm the exact one."""
    if isinstance(payload, str):
        return payload.strip()
    if isinstance(payload, dict):
        for key in ("text", "transcript", "transcription", "result"):
            v = payload.get(key)
            if isinstance(v, str):
                return v.strip()
        # nested { "results": [ { "transcript": ... } ] }
        results = payload.get("results")
        if isinstance(results, list) and results:
            first = results[0]
            if isinstance(first, dict):
                for key in ("transcript", "text"):
                    if isinstance(first.get(key), str):
                        return first[key].strip()
    return ""


class SaharaASR(ASRProvider):
    name = "sahara"

    def __init__(self):
        self.default_model = os.getenv("SAHARA_MODEL", "sahara-2.5")
        self.base_url = os.getenv("SAHARA_BASE_URL", "https://api.intron.io").rstrip("/")
        self.path = os.getenv("SAHARA_TRANSCRIBE_PATH", "/v1/transcribe")
        self.auth_scheme = os.getenv("SAHARA_AUTH_SCHEME", "Bearer")
        self.file_field = os.getenv("SAHARA_FILE_FIELD", "file")
        self.lang_field = os.getenv("SAHARA_LANG_FIELD", "language")

    def _key(self) -> Optional[str]:
        return os.environ.get("SAHARA_API_KEY") or os.environ.get("INTRON_API_KEY")

    def available(self) -> tuple[bool, str]:
        if not self._key():
            return False, "SAHARA_API_KEY / INTRON_API_KEY not set (register at voice.intron.io -> Developers)"
        return True, ""

    def _transcribe(self, audio_path: str, language: Optional[str] = None) -> ASRResult:
        import httpx

        url = f"{self.base_url}{self.path}"
        headers = {"Authorization": f"{self.auth_scheme} {self._key()}".strip()}
        data = {}
        if language:
            data[self.lang_field] = _LANG_MAP.get(language, language)

        with open(audio_path, "rb") as fh:
            files = {self.file_field: (os.path.basename(audio_path), fh, "application/octet-stream")}
            with httpx.Client(timeout=120.0) as client:
                resp = client.post(url, headers=headers, data=data, files=files)
        resp.raise_for_status()
        try:
            payload = resp.json()
        except Exception:
            payload = resp.text
        text = _extract_text(payload)
        return ASRResult(text=text, provider=self.name, model=self.default_model,
                         language_hint=language,
                         raw={"status": resp.status_code})
