# aidcare_pipeline/asr/registry.py
# Name -> provider factory. Providers self-register on import (see __init__.py).
# Lazily instantiated so importing the registry never triggers a heavy model load
# (e.g. MMS/torch) until that specific provider is actually requested.

from __future__ import annotations

from typing import Callable, Dict, List

from .base import ASRProvider

_FACTORIES: Dict[str, Callable[[], ASRProvider]] = {}
_INSTANCES: Dict[str, ASRProvider] = {}


def register(name: str, factory: Callable[[], ASRProvider]) -> None:
    _FACTORIES[name] = factory


def get_provider(name: str) -> ASRProvider:
    if name not in _FACTORIES:
        raise KeyError(f"Unknown ASR provider '{name}'. Known: {sorted(_FACTORIES)}")
    if name not in _INSTANCES:
        _INSTANCES[name] = _FACTORIES[name]()
    return _INSTANCES[name]


def registered_names() -> List[str]:
    return sorted(_FACTORIES)


def available_providers() -> Dict[str, str]:
    """Map of provider name -> '' if available else the unavailability reason.
    Instantiates each provider but does NOT run a transcription."""
    out: Dict[str, str] = {}
    for name in registered_names():
        try:
            ok, reason = get_provider(name).available()
            out[name] = "" if ok else reason
        except Exception as e:  # noqa: BLE001
            out[name] = f"init failed: {type(e).__name__}: {e}"
    return out


# Fallback order when the preferred provider isn't usable. Sahara is the intended
# product default; before its key is set (or for Igbo, which Sahara doesn't yet
# cover) we degrade gracefully rather than fail.
_FALLBACK_ORDER = ["sahara", "openai", "gemini", "mms"]


def resolve_provider(preferred: str | None = None) -> str:
    """Return `preferred` if it's available, else the first available provider by
    fallback order. Raises if nothing is available."""
    avail = available_providers()
    if preferred and avail.get(preferred) == "":
        return preferred
    for name in _FALLBACK_ORDER + registered_names():
        if avail.get(name) == "":
            return name
    raise RuntimeError(
        "No ASR provider is available. Set SAHARA_API_KEY / OPENAI_API_KEY / "
        "GOOGLE_API_KEY, or install local deps for 'mms'."
    )
