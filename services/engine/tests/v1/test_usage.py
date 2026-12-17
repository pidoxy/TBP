"""Cost per turn (NFR-14): every model call inside a turn is counted, priced and returned as `usage`; concurrent turns never mix."""
import threading
from types import SimpleNamespace

import jsonschema
import pytest

from aidcare_pipeline.v1.llm import DEFAULT_PRICES, FallbackLLM, OpenAILLM, UsageMeter, parse_prices, record_usage

from .conftest import req, schema


def test_triage_turn_reports_usage_and_conforms(api):
    r = api.post("/v1/triage/turn", json=req("child has fever and headache for two days, vomiting since morning"))
    body = r.json()
    jsonschema.validate(body, schema("triage-turn-response"))
    u = body["usage"]
    assert u["calls"] == (2 if body["status"] == "COMPLETE" else 1)          # extraction (+ recommendation once complete)
    assert u["inputTokens"] > 0 and u["outputTokens"] > 0
    assert u["costUsd"] == 0 and u["unpricedModels"] == []                      # the fake model is priced at zero


def test_clinical_turn_reports_usage(api):
    body = api.post("/v1/clinical/turn", json=req("fatigue and pallor for a month")).json()
    jsonschema.validate(body, schema("clinical-support-response.v1"))
    assert body["usage"]["calls"] >= 1


def test_pricing_and_unpriced_models():
    with UsageMeter() as m:
        record_usage("gpt-5.6-luna", 2500, 1000)
        record_usage("mystery-model", 100, 100)
    s = m.summary(DEFAULT_PRICES)
    assert s["costUsd"] == pytest.approx(2500 * 0.20 / 1e6 + 1000 * 1.20 / 1e6)
    assert s["unpricedModels"] == ["mystery-model"] and s["calls"] == 2
    record_usage("gpt-4o-mini", 1, 1)   # outside a meter: ignored, never raises


def test_price_overrides():
    p = parse_prices("gpt-5.6-luna=0.25/1.5, my-model=1/2")
    assert p["gpt-5.6-luna"] == (0.25, 1.5) and p["my-model"] == (1.0, 2.0) and p["gpt-4o-mini"] == DEFAULT_PRICES["gpt-4o-mini"]
    with pytest.raises(ValueError):
        parse_prices("gpt-5.6-luna=cheap")


def test_openai_usage_counted_even_when_the_answer_does_not_parse(monkeypatch):
    class FakeClient:
        def __init__(self, **_): self.chat = SimpleNamespace(completions=SimpleNamespace(create=self.create))
        def create(self, **_):
            return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content="not json"))], usage=SimpleNamespace(prompt_tokens=1200, completion_tokens=300))
    import openai
    monkeypatch.setattr(openai, "OpenAI", FakeClient)
    monkeypatch.setenv("OPENAI_API_KEY", "sk-test")
    with UsageMeter() as m:
        with pytest.raises(Exception):
            FallbackLLM([OpenAILLM("gpt-5.6-luna")]).complete_json("recommend", "s", "p", {})
    assert m.summary(DEFAULT_PRICES)["inputTokens"] == 1200   # billed tokens are counted on the failed call too


def test_concurrent_turns_do_not_mix():
    results = {}
    def work(n):
        with UsageMeter() as m:
            for _ in range(n):
                record_usage("gpt-4o-mini", 10, 10)
            results[n] = m.summary(DEFAULT_PRICES)["calls"]
    ts = [threading.Thread(target=work, args=(n,)) for n in (1, 5, 20)]
    [t.start() for t in ts]; [t.join() for t in ts]
    assert results == {1: 1, 5: 5, 20: 20}
