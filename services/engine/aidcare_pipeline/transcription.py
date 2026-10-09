# aidcare_pipeline/transcription.py
# Audio transcription via OpenAI Whisper API
# Replaces local whisper-base model — eliminates 30-90s CPU bottleneck
# Same function signature kept for full backward compatibility

import os

from aidcare_pipeline.asr.base import ASRResult

OPENAI_API_KEY = os.environ.get("OPENAI_API_KEY")

# Language code map: BCP-47 hints accepted by OpenAI Whisper API
# pcm (Nigerian Pidgin) has no dedicated Whisper model — fall back to English
_WHISPER_LANGUAGE_MAP = {
    'ha': 'ha',   # Hausa
    'yo': 'yo',   # Yoruba
    'ig': 'ig',   # Igbo
    'en': 'en',   # English
    'pcm': 'en',  # Nigerian Pidgin — Whisper uses English as closest match
}


def load_whisper_model():
    """
    No-op — kept for backward compatibility with main.py startup sequence.
    OpenAI Whisper API has no local model to load.
    """
    print("Transcription: Using OpenAI Whisper API (no local model to load).")


def transcribe_audio_with_result(audio_file_path: str, language: str = None,
                                 provider: str = None) -> ASRResult:
    """
    Transcribe audio via the pluggable ASR provider abstraction and return the
    normalized provider result, including the model/provider that actually served
    the request after any fallback.

    The same providers power the benchmark (aidcare_pipeline/asr/), so the model
    serving users is exactly the model we benchmark. Backward compatible: with no
    `provider`, uses ASR_DEFAULT_PROVIDER (default 'openai'), preserving the prior
    OpenAI-transcription behaviour and the (text) return type.

    Args:
        audio_file_path: Path to the audio file (mp3, wav, webm, m4a, etc.)
        language: Optional language-code hint ('ha', 'yo', 'ig', 'pcm', 'en').
        provider: Optional ASR provider name ('sahara'|'openai'|'gemini'|'mms').
                  Defaults to env ASR_DEFAULT_PROVIDER.

    Returns:
        ASRResult containing transcript, provider, model, latency, and any error

    Raises:
        FileNotFoundError: If the audio file does not exist
        RuntimeError: If the selected provider fails or is unavailable
    """
    if not os.path.exists(audio_file_path):
        raise FileNotFoundError(f"Audio file not found: {audio_file_path}")

    from aidcare_pipeline.asr import get_provider, resolve_provider, DEFAULT_PROVIDER
    preferred = resolve_provider(provider or DEFAULT_PROVIDER)
    # Live fallback chain: if the chosen provider's CALL fails (bad key, 403, empty),
    # try the next API provider so triage still works. 'mms' is deliberately excluded
    # — it's a 1B local model that must not load in the API process (benchmark-only).
    chain = [preferred] + [p for p in ("sahara", "openai", "gemini") if p != preferred]
    print(f"Transcribing '{audio_file_path}' (pref='{preferred}', "
          f"language hint: {language or 'auto-detect'})...")
    last_error = None
    for name in chain:
        result = get_provider(name).transcribe(audio_file_path, language)
        if result.ok and result.text.strip():
            if name != preferred:
                print(f"ASR fallback: '{preferred}' unusable, served via '{name}'.")
            print(f"Transcription OK via '{name}' ({len(result.text)} chars, "
                  f"{result.latency_ms:.0f}ms).")
            return result
        last_error = result.error or "empty transcript"
        print(f"ASR '{name}' unusable: {last_error}")
    raise RuntimeError(f"All ASR providers failed. Last error: {last_error}")


def transcribe_audio_local(audio_file_path: str, language: str = None,
                           provider: str = None) -> str:
    """
    Backward-compatible wrapper that returns transcript text only.
    """
    return transcribe_audio_with_result(audio_file_path, language, provider).text
