# aidcare_pipeline/asr/__init__.py
# ASR provider abstraction. Importing this package registers all providers
# (lazily instantiated) and exposes the registry helpers.

from .base import ASRProvider, ASRResult
from .registry import (
    register,
    get_provider,
    registered_names,
    available_providers,
)

# --- Self-register every provider (factories; no heavy work at import time) ---
from .openai_asr import OpenAIASR
from .gemini_asr import GeminiASR
from .mms_asr import MMSASR
from .sahara import SaharaASR

register("openai", lambda: OpenAIASR())
register("gemini", lambda: GeminiASR())
register("mms", lambda: MMSASR())
register("sahara", lambda: SaharaASR())

# The provider the LIVE app uses by default. Overridable via ASR_DEFAULT_PROVIDER.
# Hypothesis: 'sahara' wins on code-switch; until benchmarked/keyed, fall back.
import os

DEFAULT_PROVIDER = os.getenv("ASR_DEFAULT_PROVIDER", "openai")

__all__ = [
    "ASRProvider", "ASRResult",
    "register", "get_provider", "registered_names", "available_providers",
    "DEFAULT_PROVIDER",
]
