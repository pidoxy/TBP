# aidcare_pipeline/asr/__init__.py
# ASR provider abstraction. Importing this package registers all providers
# (lazily instantiated) and exposes the registry helpers.

from dotenv import find_dotenv, load_dotenv

# Ensure provider availability checks see the same .env-backed credentials whether
# ASR is imported from the FastAPI app, the benchmark CLI, or an ad-hoc script.
load_dotenv(find_dotenv(), override=False)

from .base import ASRProvider, ASRResult
from .registry import (
    register,
    get_provider,
    registered_names,
    available_providers,
    resolve_provider,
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

# Per the challenge, the PRODUCT/DEMO is built on Sahara — so it's the preferred
# default. `resolve_provider()` degrades gracefully (to openai/gemini/mms) when
# Sahara isn't keyed yet. Override the preference with ASR_DEFAULT_PROVIDER.
import os

DEFAULT_PROVIDER = os.getenv("ASR_DEFAULT_PROVIDER", "sahara")

__all__ = [
    "ASRProvider", "ASRResult",
    "register", "get_provider", "registered_names", "available_providers",
    "resolve_provider", "DEFAULT_PROVIDER",
]
