"""ASR with ordered fallback (FR-VOI-02, FR-MIX-05). Wraps the existing provider registry (aidcare_pipeline.asr), which is the
same code path the evaluation harness scores. Fake mode needs no keys: bytes starting with b'FAKE:' decode to the transcript."""
from __future__ import annotations

import os
import tempfile
import time
from dataclasses import dataclass, field


class AsrAllFailed(Exception):
    def __init__(self, attempts: list[dict]):
        super().__init__("all ASR providers failed"); self.attempts = attempts


class AsrEmpty(Exception):
    def __init__(self, attempts: list[dict]):
        super().__init__("no speech recognised"); self.attempts = attempts


@dataclass
class AsrOutcome:
    text: str; provider: str; model: str; latency_ms: float | None; fallback_used: bool
    attempts: list[dict] = field(default_factory=list); language_hint: str | None = None


class AsrService:
    def __init__(self, settings):
        self.s = settings

    def providers(self) -> list[dict]:
        if self.s.provider_mode == "fake":
            return [{"kind": "asr", "name": "fake", "available": True, "reason": ""}]
        from ..asr import available_providers  # lazy
        return [{"kind": "asr", "name": n, "available": r == "", "reason": r} for n, r in available_providers().items()]

    def _chain(self) -> list[str]:
        chain = list(dict.fromkeys([self.s.asr_default_provider, *self.s.asr_fallback_order]))
        if self.s.allowed_providers is not None:
            chain = [c for c in chain if c in self.s.allowed_providers]
        return chain

    def transcribe(self, audio: bytes, filename: str, language: str) -> AsrOutcome:
        hint = None if language in ("auto", "mixed", "pcm") else language   # no single-language constraint for mixed speech
        if self.s.provider_mode == "fake":
            text = audio[5:].decode("utf-8", "ignore").strip() if audio.startswith(b"FAKE:") else "child has fever and cough"
            if not text: raise AsrEmpty([{"provider": "fake", "ok": True}])
            return AsrOutcome(text, "fake", "fake-asr-1", 5.0, False, [{"provider": "fake", "ok": True}], hint)
        from ..asr import get_provider  # lazy
        suffix = os.path.splitext(filename)[1] or ".webm"
        attempts: list[dict] = []
        with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as fh:
            fh.write(audio); path = fh.name
        try:
            for i, name in enumerate(self._chain()):
                try:
                    p = get_provider(name)
                    ok, reason = p.available()
                    if not ok:
                        attempts.append({"provider": name, "ok": False, "error": f"unavailable: {reason}"}); continue
                    r = p.transcribe(path, hint)
                except Exception as e:  # noqa: BLE001
                    attempts.append({"provider": name, "ok": False, "error": f"{type(e).__name__}: {e}"}); continue
                if r.ok and r.text.strip():
                    attempts.append({"provider": name, "ok": True})
                    return AsrOutcome(r.text.strip(), r.provider, r.model, r.latency_ms, i > 0 or len(attempts) > 1, attempts, hint)
                attempts.append({"provider": name, "ok": False, "error": r.error or "empty transcript"})
        finally:
            try: os.remove(path)
            except OSError: pass
        if any(a.get("error") == "empty transcript" for a in attempts) and not any("unavailable" in str(a.get("error")) or "Error" in str(a.get("error")) for a in attempts):
            raise AsrEmpty(attempts)
        raise AsrAllFailed(attempts)
