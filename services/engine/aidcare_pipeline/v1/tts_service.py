"""Text-to-speech (WP-37). Stateless; results are cached in memory by (language, text) so a replay costs nothing.
Fake mode returns a short deterministic WAV so the whole chain is testable without keys. Quality for Hausa/Yorùbá/Igbo/Pidgin
depends on the provider and MUST be listened to by native speakers before pilot use (docs/07 §8)."""
from __future__ import annotations

import hashlib
import io
import math
import os
import struct
import wave
from collections import OrderedDict
from dataclasses import dataclass


class TtsFailed(Exception):
    def __init__(self, attempts: list[dict]):
        super().__init__("all TTS providers failed"); self.attempts = attempts


@dataclass
class Speech:
    audio: bytes; mime: str; provider: str; cached: bool


def _fake_wav(text: str) -> bytes:
    """0.4 s tone whose pitch depends on the text — deterministic, valid WAV."""
    rate = 8000; hz = 300 + (int(hashlib.sha256(text.encode()).hexdigest()[:4], 16) % 400)
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(rate)
        w.writeframes(b"".join(struct.pack("<h", int(8000 * math.sin(2 * math.pi * hz * i / rate))) for i in range(int(rate * 0.4))))
    return buf.getvalue()


class TtsService:
    def __init__(self, settings, cache_size: int = 64):
        self.s = settings; self._cache: OrderedDict[str, Speech] = OrderedDict(); self._max = cache_size

    def providers(self) -> list[dict]:
        if self.s.provider_mode == "fake":
            return [{"kind": "tts", "name": "fake", "available": True, "reason": ""}]
        have = bool(os.environ.get("OPENAI_API_KEY"))
        return [{"kind": "tts", "name": "openai", "available": have, "reason": "" if have else "OPENAI_API_KEY not set"}]

    def _openai(self, text: str, lang: str) -> tuple[bytes, str]:
        from openai import OpenAI  # lazy

        key = os.environ.get("OPENAI_API_KEY")
        if not key:
            raise RuntimeError("OPENAI_API_KEY not set")
        r = OpenAI(api_key=key, timeout=40).audio.speech.create(model=self.s.openai_tts_model, voice="alloy", input=text, response_format="mp3")
        return r.read(), "audio/mpeg"

    def speak(self, text: str, lang: str) -> Speech:
        key = hashlib.sha256(f"{lang}|{text}".encode()).hexdigest()
        if key in self._cache:
            self._cache.move_to_end(key); hit = self._cache[key]
            return Speech(hit.audio, hit.mime, hit.provider, True)
        attempts: list[dict] = []
        try:
            if self.s.provider_mode == "fake":
                sp = Speech(_fake_wav(text), "audio/wav", "fake", False)
            else:
                audio, mime = self._openai(text, lang); sp = Speech(audio, mime, "openai", False)
        except Exception as e:  # noqa: BLE001 — surfaced as TTS_FAILED, never as a crash
            attempts.append({"provider": "fake" if self.s.provider_mode == "fake" else "openai", "error": str(e)[:160]})
            raise TtsFailed(attempts)
        self._cache[key] = sp
        while len(self._cache) > self._max:
            self._cache.popitem(last=False)
        return sp
