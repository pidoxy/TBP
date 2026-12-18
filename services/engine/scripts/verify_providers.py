#!/usr/bin/env python3
"""Live provider smoke-test (real-mode verification).

Confirms that the real LLM / ASR / TTS providers configured in the environment actually respond with the
keys present on THIS machine. It makes a tiny real call to each provider that has a key; providers without a
key are reported as "skipped", never failed. It is never imported by the test suite and makes no paid call
unless you run it yourself.

Usage (from services/engine, with your real keys exported or sourced from .env):
    python scripts/verify_providers.py                 # LLM + TTS (ASR needs a sample)
    python scripts/verify_providers.py --audio sample.webm --language ha   # also exercise ASR

Exit code: 0 if every provider that HAS a key succeeded; 1 if any keyed provider failed (usable as a
pre-deploy gate). Providers skipped for a missing key do not affect the exit code.
"""
from __future__ import annotations

import argparse
import os
import sys
import time
from pathlib import Path

# Run from anywhere: put the engine package root on the path.
ENGINE_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ENGINE_ROOT))

# Load services/engine/.env the same way the service does, so keys "just work" when run locally.
try:
    from dotenv import load_dotenv
    load_dotenv(ENGINE_ROOT / ".env", override=False)
except Exception:  # noqa: BLE001 — dotenv is optional; env may already be exported
    pass
# This tool calls providers directly, not the HMAC-protected HTTP API, so the internal key is irrelevant here.
os.environ.setdefault("ENGINE_INTERNAL_KEY", "verify-providers-local-key")

from aidcare_pipeline.v1.config import Settings          # noqa: E402
from aidcare_pipeline.v1.llm import LLMError, UsageMeter, build_llm  # noqa: E402
from aidcare_pipeline.v1.asr_service import AsrService    # noqa: E402
from aidcare_pipeline.v1.tts_service import TtsService    # noqa: E402

OK, FAIL, SKIP = "OK  ", "FAIL", "SKIP"


def _line(status: str, name: str, detail: str) -> None:
    print(f"  [{status}] {name:<22} {detail}")


def check_llm(settings: Settings, results: list[bool]) -> None:
    print("LLM")
    if settings.provider_mode == "fake":
        _line(SKIP, "llm", "PROVIDER_MODE=fake (no real call)"); return
    if not (os.environ.get("OPENAI_API_KEY") or os.environ.get("GOOGLE_API_KEY")):
        _line(SKIP, "llm", "no OPENAI_API_KEY / GOOGLE_API_KEY"); return
    llm = build_llm(settings)
    t0 = time.perf_counter()
    try:
        with UsageMeter() as m:
            out = llm.complete_json(
                "extract_symptoms",
                "Extract symptoms as JSON: {\"symptoms\": [\"...\"]}.",
                "Patient says: I have had fever and cough for two days.",
                {"text": "fever and cough"},
            )
        ms = int((time.perf_counter() - t0) * 1000)
        summary = m.summary(settings.llm_prices)
        model = llm.model_for("extract_symptoms") if hasattr(llm, "model_for") else getattr(llm, "model", "?")
        _line(OK, f"llm:{getattr(llm, 'name', '?')}", f"{model} · {ms} ms · {summary['inputTokens']}+{summary['outputTokens']} tok · ${summary['costUsd']:.6f} · keys→{sorted(out)[:3]}")
        results.append(True)
    except LLMError as e:
        _line(FAIL, "llm", str(e)[:160]); results.append(False)
    except Exception as e:  # noqa: BLE001
        _line(FAIL, "llm", f"{type(e).__name__}: {str(e)[:140]}"); results.append(False)


def check_tts(settings: Settings, results: list[bool]) -> None:
    print("TTS")
    svc = TtsService(settings)
    prov = svc.providers()[0]
    if not prov.get("available"):
        _line(SKIP, f"tts:{prov['name']}", prov.get("reason") or "unavailable"); return
    if settings.provider_mode == "fake":
        _line(SKIP, "tts", "PROVIDER_MODE=fake (no real call)"); return
    t0 = time.perf_counter()
    try:
        sp = svc.speak("Please go to the nearest clinic now.", "en")
        ms = int((time.perf_counter() - t0) * 1000)
        _line(OK, f"tts:{sp.provider}", f"{settings.openai_tts_model} · {ms} ms · {len(sp.audio)} bytes {sp.mime}")
        results.append(True)
    except Exception as e:  # noqa: BLE001
        _line(FAIL, "tts", f"{type(e).__name__}: {str(e)[:140]}"); results.append(False)


def check_asr(settings: Settings, audio: str | None, language: str, results: list[bool]) -> None:
    print("ASR")
    svc = AsrService(settings)
    provs = svc.providers()
    for p in provs:
        mark = OK if p.get("available") else SKIP
        _line(mark, f"asr:{p['name']}", p.get("reason") or "key present")
    if not audio:
        _line(SKIP, "asr:transcribe", "pass --audio <file> to make a real transcription call"); return
    data = Path(audio).read_bytes()
    t0 = time.perf_counter()
    try:
        r = svc.transcribe(data, Path(audio).name, language)
        ms = int((time.perf_counter() - t0) * 1000)
        _line(OK, f"asr:{r.provider}", f"{r.model} · {ms} ms · fallback={r.fallback_used} · \"{r.text[:60]}\"")
        results.append(True)
    except Exception as e:  # noqa: BLE001
        _line(FAIL, "asr:transcribe", f"{type(e).__name__}: {str(e)[:140]}"); results.append(False)


def main() -> int:
    ap = argparse.ArgumentParser(description="Live smoke-test for the real LLM/ASR/TTS providers.")
    ap.add_argument("--audio", help="path to a short audio file to exercise ASR")
    ap.add_argument("--language", default="auto", help="ASR language hint (auto|en|ha|yo|ig|pcm)")
    a = ap.parse_args()

    settings = Settings.from_env()
    print(f"PROVIDER_MODE={settings.provider_mode}  llm_order={settings.llm_provider_order}  "
          f"asr={settings.asr_default_provider}+{settings.asr_fallback_order}\n")
    results: list[bool] = []
    check_llm(settings, results)
    check_tts(settings, results)
    check_asr(settings, a.audio, a.language, results)

    failed = results.count(False)
    print(f"\n{len(results)} provider call(s) attempted · {results.count(True)} ok · {failed} failed")
    if failed:
        print("A provider with a key configured did not respond. Check the key, network and quota.")
        return 1
    print("All keyed providers responded. (Providers without a key were skipped.)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
