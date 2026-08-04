# aidcare_pipeline/asr/base.py
# Provider-agnostic ASR interface.
# Every speech model we benchmark (Sahara, OpenAI, Gemini, MMS, ...) implements
# this same interface, so the LIVE app and the BENCHMARK share one code path —
# "the model we benchmarked" is provably "the model serving users".

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Optional


@dataclass
class ASRResult:
    """Normalized transcription result returned by every provider."""
    text: str
    provider: str                       # short id, e.g. "openai", "sahara"
    model: str                          # concrete model id, e.g. "gpt-4o-transcribe"
    language_hint: Optional[str] = None  # BCP-47-ish hint we passed in ('ha', 'yo', ...)
    latency_ms: Optional[float] = None   # wall-clock for the transcribe call
    error: Optional[str] = None          # set when the call failed (text = "")
    raw: dict = field(default_factory=dict)  # provider-specific extras

    @property
    def ok(self) -> bool:
        return self.error is None


class ASRProvider(ABC):
    """Base class for a speech-to-text provider.

    Subclasses set `name` (stable short id used by the registry, the CLI, and the
    benchmark report) and implement `_transcribe`. `available()` lets the harness
    skip a provider whose key/deps are missing instead of crashing the whole run.
    """

    name: str = "base"
    default_model: str = ""

    def available(self) -> tuple[bool, str]:
        """Return (is_available, reason). Override to check API keys / local deps."""
        return True, ""

    @abstractmethod
    def _transcribe(self, audio_path: str, language: Optional[str] = None) -> ASRResult:
        """Do the actual transcription. Implemented per provider."""
        raise NotImplementedError

    def transcribe(self, audio_path: str, language: Optional[str] = None) -> ASRResult:
        """Public entry: times the call and normalizes failures into an ASRResult
        (error set, text="") so one bad provider never aborts a benchmark run."""
        import time
        ok, reason = self.available()
        if not ok:
            return ASRResult(text="", provider=self.name, model=self.default_model,
                             language_hint=language, error=f"unavailable: {reason}")
        start = time.perf_counter()
        try:
            result = self._transcribe(audio_path, language)
            if result.latency_ms is None:
                result.latency_ms = (time.perf_counter() - start) * 1000.0
            return result
        except Exception as e:  # noqa: BLE001 — deliberately broad; report, don't crash
            return ASRResult(text="", provider=self.name, model=self.default_model,
                             language_hint=language,
                             latency_ms=(time.perf_counter() - start) * 1000.0,
                             error=f"{type(e).__name__}: {e}")
