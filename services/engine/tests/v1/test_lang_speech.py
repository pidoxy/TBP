"""WP-36 declared-language mode and WP-37 speech replies."""
import io
import json
import wave
from pathlib import Path

import pytest

from aidcare_pipeline.v1 import prompts
from aidcare_pipeline.v1.phrasebank import PhraseBank
from aidcare_pipeline.v1.spoken import spoken_text
from tests.v1.test_engine_v1 import _complete

PB = PhraseBank.load(Path(__file__).resolve().parents[4] / "packages/i18n/redflags/phrasebank.json")
LANGS = ["en", "pcm", "ha", "yo", "ig"]


@pytest.mark.parametrize("lang", ["ha", "yo", "ig", "pcm"])
def test_declared_language_is_in_the_recommend_prompt(lang):
    instr = prompts.language_instruction(lang, lang)
    assert prompts.LANG_NAMES[lang] in instr and "care_note_en" in instr and "English" in instr
    _, p = prompts.recommend_prompt(["fever"], [], None, None, [], lang, lang)
    assert prompts.LANG_NAMES[lang] in p


def test_phrasebank_covers_every_spoken_key_in_all_languages():
    for k in ["URGENCY_SPOKEN_ROUTINE", "URGENCY_SPOKEN_MONITOR", "URGENCY_SPOKEN_REFER", "URGENCY_SPOKEN_URGENT", "GOTO_HOME", "GOTO_LOCAL_CLINIC", "GOTO_DISTRICT_HOSPITAL", "GOTO_SPECIALISED_FACILITY"]:
        assert set(PB.entries[k]) == set(LANGS), k
        assert all(v.strip() for v in PB.entries[k].values())


def test_spoken_text_never_softer_than_urgency():
    for lang in LANGS:
        urgent = spoken_text(PB, lang, "URGENT", "DISTRICT_HOSPITAL", ["1. Give fluids."])
        assert PB.get("URGENCY_SPOKEN_URGENT", lang) in urgent and PB.get("GOTO_DISTRICT_HOSPITAL", lang) in urgent and "Give fluids." in urgent
        em = spoken_text(PB, lang, "EMERGENCY", "DISTRICT_HOSPITAL", [])
        assert PB.entries["EMERGENCY_GENERIC"]["en"] in em or PB.get("EMERGENCY_GENERIC", lang) in em


def test_spoken_text_is_bounded_and_strips_numbering():
    t = spoken_text(PB, "en", "REFER", "LOCAL_CLINIC", ["1. " + "x" * 2000, "2. second", "3. third", "4. fourth"])
    assert len(t) <= 900 and "1." not in t[:60]
    assert "fourth" not in spoken_text(PB, "en", "REFER", "LOCAL_CLINIC", ["a", "b", "c", "fourth"])


@pytest.mark.parametrize("lang", ["ha", "yo", "ig", "pcm", "en"])
def test_turn_includes_spoken_text_in_declared_language(api, lang):
    rec = _complete(api, "fever and cough for three days with weakness", lang)["result"]["triage_recommendation"]
    assert rec["spoken_text"]
    assert PB.get(f"GOTO_{rec['referral_level']}", lang) in rec["spoken_text"] or rec["referral_level"] == "HOME" or rec["urgency_level"] in ("EMERGENCY",) or PB.get("EMERGENCY_GENERIC", lang) in rec["spoken_text"]


def test_tts_returns_audio_and_caches(api):
    r1 = api.post("/v1/tts", json={"text": "Go to the clinic.", "language": "en"})
    assert r1.status_code == 200 and r1.headers["content-type"] == "audio/wav" and r1.headers["x-tts-cached"] == "false"
    with wave.open(io.BytesIO(r1.content)) as w:
        assert w.getnframes() > 0
    r2 = api.post("/v1/tts", json={"text": "Go to the clinic.", "language": "en"})
    assert r2.headers["x-tts-cached"] == "true" and r2.content == r1.content
    assert api.post("/v1/tts", json={"text": "Go to the clinic.", "language": "ha"}).headers["x-tts-cached"] == "false"   # language is part of the key


def test_tts_validates_and_requires_signature(api):
    assert api.post("/v1/tts", json={"text": "", "language": "en"}).status_code == 422
    assert api.post("/v1/tts", json={"text": "x" * 1001, "language": "en"}).status_code == 422
    assert api.post("/v1/tts", json={"text": "hi", "language": "fr"}).status_code == 422
    assert api.post("/v1/tts", json={"text": "hi", "language": "en", "x": 1}).status_code == 422
    assert api.post("/v1/tts", json={"text": "hi", "language": "en"}, sign_it=False).status_code == 401


def test_providers_lists_tts(api):
    assert any(p["kind"] == "tts" for p in api.get("/v1/providers").json())
