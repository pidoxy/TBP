"""Sahara requires use_language_asr_input (400 without it): mixed / unknown speech must still send one ("en", its default)."""
import os
import tempfile
from unittest import mock

from aidcare_pipeline.asr.sahara import SaharaASR


def test_language_is_always_sent():
    os.environ["SAHARA_API_KEY"] = "test-key-not-real"
    sent = {}
    class R:
        status_code = 200
        def raise_for_status(self): pass
        def json(self): return {"data": {"audio_transcript": "ok"}}
    class C:
        def __init__(self, **k): pass
        def __enter__(self): return self
        def __exit__(self, *a): pass
        def post(self, url, headers, data, files): sent.update(data); return R()
    f = tempfile.NamedTemporaryFile(suffix=".wav", delete=False); f.write(b"RIFF"); f.close()
    with mock.patch("httpx.Client", C):
        for lang, want in ((None, "en"), ("auto", "en"), ("mixed", "en"), ("ha", "ha"), ("pcm", "pcm")):
            sent.clear(); SaharaASR()._transcribe(f.name, lang)
            assert sent["use_language_asr_input"] == want, lang
    os.remove(f.name)
