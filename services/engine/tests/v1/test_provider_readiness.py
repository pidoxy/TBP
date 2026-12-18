"""Real-mode provider readiness is reported honestly (no key => not available), and /ready always lists voice providers.
Hermetic: provider keys are cleared, and real-mode startup makes no network call."""
from fastapi.testclient import TestClient

from aidcare_pipeline.v1.app import create_app
from aidcare_pipeline.v1.config import Settings
from aidcare_pipeline.v1.security import sign
from .conftest import KEY

_KEYS = ("OPENAI_API_KEY", "GOOGLE_API_KEY", "SAHARA_API_KEY", "INTRON_API_KEY")


def _real_client(monkeypatch) -> TestClient:
    # create_app and the lazy asr-package import both call load_dotenv(override=False), which would reload this machine's
    # real keys. Setting them to "" first wins: load_dotenv won't override an existing var, and "" reads as no key.
    for k in _KEYS:
        monkeypatch.setenv(k, "")
    return TestClient(create_app(Settings(env="test", provider_mode="real", internal_key=KEY)))


def _get(c: TestClient, path: str):
    return c.get(path, headers=sign(KEY, path))


def test_providers_report_llm_unavailable_without_key(monkeypatch):
    body = _get(_real_client(monkeypatch), "/v1/providers").json()
    llm = [p for p in body if p["kind"] == "llm"]
    assert llm and llm[0]["available"] is False and "OPENAI" in llm[0]["reason"]
    sahara = [p for p in body if p.get("name") == "sahara"]
    assert sahara and sahara[0]["available"] is False


def test_ready_is_degraded_and_lists_voice_without_keys(monkeypatch):
    r = _get(_real_client(monkeypatch), "/ready")
    assert r.status_code == 503
    body = r.json()
    assert body["checks"]["llm"]["ok"] is False
    assert "asr" in body["voiceProviders"] and "tts" in body["voiceProviders"]


def test_ready_lists_voice_in_fake_mode(api):
    body = api.get("/ready").json()
    assert body["voiceProviders"]["tts"][0]["name"] == "fake"
