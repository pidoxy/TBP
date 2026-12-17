"""LLM provider interface with fallback (ADR-08). Real providers are imported lazily so the service (and its tests)
run without any SDK installed; PROVIDER_MODE=fake needs no keys or network."""
from __future__ import annotations

import contextvars
import json
import os
import re
import time
from typing import Protocol


class LLMError(Exception):
    """Generation failed on every configured provider. The API turns this into a rule-only/safe response."""


class LLM(Protocol):
    name: str
    model: str

    def complete_json(self, task: str, system: str, prompt: str, payload: dict) -> dict: ...


def _loads(raw: str) -> dict:
    s = raw.strip()
    s = re.sub(r"^```(?:json)?\s*|\s*```$", "", s)
    data = json.loads(s)
    if not isinstance(data, dict):
        raise LLMError("model did not return a JSON object")
    return data


# ───────────────────────────── usage and cost (NFR-14) ─────────────────────────────
# Each request that may call the model opens a UsageMeter; every provider call made inside it adds (model, input tokens, output tokens).
# A context variable, not a field on the shared LLM object, so concurrent requests never mix their counts.
_usage: contextvars.ContextVar[list[tuple[str, int, int]] | None] = contextvars.ContextVar("aidcare_llm_usage", default=None)

# USD per million tokens (input, output), from docs/17-cost-model.md. Override with LLM_PRICES="model=in/out,model=in/out".
DEFAULT_PRICES: dict[str, tuple[float, float]] = {
    "gpt-5.6-luna": (0.20, 1.20), "gpt-4o-mini": (0.15, 0.60), "gemini-2.5-flash": (0.30, 2.50), "fake-llm-1": (0.0, 0.0),
}


def record_usage(model: str, input_tokens: int, output_tokens: int) -> None:
    calls = _usage.get()
    if calls is not None:
        calls.append((model, max(0, int(input_tokens or 0)), max(0, int(output_tokens or 0))))


class UsageMeter:
    """with UsageMeter() as m: ...; m.summary(prices) → {"calls", "inputTokens", "outputTokens", "costUsd", "unpricedModels"}."""

    def __enter__(self) -> "UsageMeter":
        self.calls: list[tuple[str, int, int]] = []
        self._token = _usage.set(self.calls)
        return self

    def __exit__(self, *exc) -> None:
        _usage.reset(self._token)

    def summary(self, prices: dict[str, tuple[float, float]]) -> dict:
        cost, unpriced = 0.0, sorted({m for m, _, _ in self.calls if m not in prices})
        for m, i, o in self.calls:
            if m in prices:
                cost += (i * prices[m][0] + o * prices[m][1]) / 1_000_000
        return {"calls": len(self.calls), "inputTokens": sum(i for _, i, _ in self.calls), "outputTokens": sum(o for _, _, o in self.calls),
                "costUsd": round(cost, 8), "unpricedModels": unpriced}


def parse_prices(raw: str | None) -> dict[str, tuple[float, float]]:
    out = dict(DEFAULT_PRICES)
    for part in (raw or "").split(","):
        m = re.fullmatch(r"\s*([\w.:-]+)\s*=\s*([\d.]+)\s*/\s*([\d.]+)\s*", part)
        if m:
            out[m.group(1)] = (float(m.group(2)), float(m.group(3)))
        elif part.strip():
            raise ValueError(f"LLM_PRICES: cannot read '{part.strip()}' (expected model=input/output in USD per 1M tokens)")
    return out


# ───────────────────────────── fake (hermetic) ─────────────────────────────
_SYMPTOM_WORDS = {
    "fever": ["fever", "zazzabi", "iba", "ahu oku", "hot body", "body hot"], "cough": ["cough", "tari", "ikọ", "ikoko", "ikọ́"],
    "headache": ["headache", "ciwon kai", "ori fifo", "isi ike", "head dey pain"], "vomiting": ["vomit", "vomiting", "amai", "eebi", "ogbugbo"],
    "diarrhoea": ["diarrhoea", "diarrhea", "gudawa", "igbe gbuuru", "watery stool", "belle run"],
    "chest pain": ["chest pain", "chest dey pain", "ciwon kirji", "ciwon zuciya", "aya n dun"],
    "difficulty breathing": ["cant breathe", "cannot breathe", "difficulty breathing", "numfashi", "no fit breathe"],
    "bleeding": ["bleeding", "bleed", "zubar jini", "eje"], "fatigue": ["tired", "fatigue", "weak", "weakness", "gajiya"],
    "abdominal pain": ["stomach pain", "belly pain", "abdominal pain", "ciwon ciki", "belle dey pain"], "pallor": ["pallor", "pale"],
}
_HIGH = {"chest pain", "difficulty breathing", "bleeding"}


class FakeLLM:
    """Deterministic stand-in: keyword extraction, rule-of-thumb urgency. For tests and keyless local runs ONLY."""
    name, model = "fake", "fake-llm-1"

    def model_for(self, task: str) -> str:
        return self.model

    def complete_json(self, task: str, system: str, prompt: str, payload: dict) -> dict:
        out = self._answer(task, payload)
        record_usage(self.model, (len(system) + len(prompt)) // 4, len(json.dumps(out)) // 4)   # rough 4-characters-per-token estimate
        return out

    def _answer(self, task: str, payload: dict) -> dict:
        # Load tests only (TC-PERF-01): FAKE_LLM_LATENCY_MS makes each call take roughly as long as a real model. Default 0.
        delay = int(os.environ.get("FAKE_LLM_LATENCY_MS", "0") or 0)
        if delay > 0:
            time.sleep(delay / 1000)
        t = (payload.get("text") or "").lower()
        if task == "extract_symptoms":
            found = [s for s, words in _SYMPTOM_WORDS.items() if any(w in t for w in words)]
            return {"symptoms": found, "unclear_phrases": [], "dominant_language": None}
        if task == "recommend":
            symptoms = set(payload.get("symptoms", []))
            gl = payload.get("guidelines", [])
            urgency = "URGENT" if symptoms & _HIGH else ("REFER" if gl else "REFER")
            if symptoms and not (symptoms & _HIGH) and symptoms <= {"cough", "headache", "fatigue"}:
                urgency = "MONITOR"
            return {
                "summary_of_findings": f"Reported: {', '.join(sorted(symptoms)) or 'no clear symptoms'}. " + ("Matches standing order guidance." if gl else "No matching standing order."),
                "recommended_actions_for_chw": ["1. Check temperature and breathing.", "2. Refer to the nearest clinic if symptoms persist or worsen."],
                "urgency_level": urgency, "important_notes_for_chw": ["Guidance only — confirm with a qualified health worker."],
                "used_guideline_ids": [gl[0]["id"]] if gl else [], "care_note_en": f"Patient reports {', '.join(sorted(symptoms)) or 'unspecified symptoms'}.",
            }
        if task == "clinical_extract":
            syms = [s for s, words in _SYMPTOM_WORDS.items() if any(w in t for w in words)]
            return {"presenting_symptoms": syms, "symptom_details": {}, "relevant_medical_history": [], "relevant_family_history": [], "social_history_highlights": [],
                    "current_medications_mentioned": [], "key_examination_findings_verbalized": [], "allergies_mentioned": []}
        if task == "clinical_support":
            gl = payload.get("guidelines", [])
            ref = [gl[0]["ref"]] if gl else []
            return {
                "potential_conditions": [{"name": "Anaemia", "reasoning": "Fatigue with pallor.", "source_ref": ref}] if {"fatigue", "pallor"} & set(payload.get("symptoms", [])) else [],
                "suggested_investigations": [{"test": "Full blood count", "rationale": "Screen for anaemia.", "source_ref": ref}] if ref else [],
                "medication_considerations_info": [{"drug_class_or_info": "Iron supplementation", "details": "Informational only; check allergies.", "source_ref": ref}] if ref else [],
                "alerts_and_flags": [], "differential_summary_for_doctor": "Decision support only; confirm clinically.",
            }
        raise LLMError(f"fake llm: unknown task {task}")


# ───────────────────────────── real providers ─────────────────────────────
_EXTRACT_TASKS = {"extract_symptoms", "clinical_extract"}


def _is_reasoning(model: str) -> bool:
    return model.startswith(("gpt-5", "gpt-6", "o1", "o3", "o4"))


class OpenAILLM:
    """One OpenAI model per task family: extraction (understanding the patient's words, in any language) and generation.
    Newer reasoning models take `reasoning_effort` instead of `temperature`."""
    name = "openai"

    def __init__(self, model: str, timeout: float = 40.0, extract_model: str | None = None, reasoning_effort: str = "low"):
        self.model, self._timeout = model, timeout
        self.extract_model = extract_model or model
        self.reasoning_effort = reasoning_effort

    def model_for(self, task: str) -> str:
        return self.extract_model if task in _EXTRACT_TASKS else self.model

    def complete_json(self, task: str, system: str, prompt: str, payload: dict) -> dict:
        from openai import OpenAI  # lazy

        key = os.environ.get("OPENAI_API_KEY")
        if not key:
            raise LLMError("OPENAI_API_KEY not set")
        model = self.model_for(task)
        kw = {"reasoning_effort": self.reasoning_effort} if _is_reasoning(model) else {"temperature": 0.15}
        client = OpenAI(api_key=key, timeout=self._timeout, max_retries=3)
        r = client.chat.completions.create(
            model=model, response_format={"type": "json_object"}, **kw,
            messages=[{"role": "system", "content": system}, {"role": "user", "content": prompt}],
        )
        u = getattr(r, "usage", None)   # billed even if the answer below fails to parse; completion tokens include reasoning tokens
        if u is not None:
            record_usage(model, getattr(u, "prompt_tokens", 0), getattr(u, "completion_tokens", 0))
        return _loads(r.choices[0].message.content or "")


class GeminiLLM:
    name = "gemini"

    def __init__(self, model: str):
        self.model = model

    def complete_json(self, task: str, system: str, prompt: str, payload: dict) -> dict:
        import google.generativeai as genai  # lazy

        key = os.environ.get("GOOGLE_API_KEY")
        if not key:
            raise LLMError("GOOGLE_API_KEY not set")
        genai.configure(api_key=key)
        m = genai.GenerativeModel(self.model, system_instruction=system)
        r = m.generate_content(prompt, generation_config={"temperature": 0.15, "response_mime_type": "application/json"})
        u = getattr(r, "usage_metadata", None)
        if u is not None:
            record_usage(self.model, getattr(u, "prompt_token_count", 0) or 0,
                         (getattr(u, "candidates_token_count", 0) or 0) + (getattr(u, "thoughts_token_count", 0) or 0))
        return _loads(r.text)


class FallbackLLM:
    """Tries providers in order; failures are collected and surfaced only if all fail."""

    def __init__(self, chain: list[LLM]):
        self.chain, self.name = chain, "+".join(c.name for c in chain)
        self.model = chain[0].model if chain else ""
        self.last_used: LLM | None = None
        self.last_model: dict[str, str] = {}               # task -> model that actually answered (for result metadata)

    def model_for(self, task: str) -> str:
        if task in self.last_model: return self.last_model[task]
        p = self.chain[0] if self.chain else None
        return p.model_for(task) if hasattr(p, "model_for") else getattr(p, "model", "")

    def complete_json(self, task: str, system: str, prompt: str, payload: dict) -> dict:
        errors: list[str] = []
        for p in self.chain:
            t0 = time.perf_counter()
            try:
                out = p.complete_json(task, system, prompt, payload)
                self.last_used = p
                self.last_model[task] = p.model_for(task) if hasattr(p, "model_for") else p.model
                return out
            except Exception as e:  # noqa: BLE001 - provider boundary
                errors.append(f"{p.name}: {type(e).__name__}: {e}")
        raise LLMError("; ".join(errors) or "no LLM provider configured")


def build_llm(settings) -> LLM:
    if settings.provider_mode == "fake":
        return FakeLLM()
    chain: list[LLM] = []
    for n in settings.llm_provider_order:
        if settings.allowed_providers is not None and n not in settings.allowed_providers:
            continue
        if n == "openai":
            chain.append(OpenAILLM(settings.openai_model_recommend, extract_model=settings.openai_model_extract,
                                   reasoning_effort=settings.openai_reasoning_effort))
            # the previous, proven model as a safety net if the primary model is unavailable or errors
            if settings.openai_fallback_model and settings.openai_fallback_model not in (settings.openai_model_recommend, settings.openai_model_extract):
                chain.append(OpenAILLM(settings.openai_fallback_model))
        elif n == "gemini":
            chain.append(GeminiLLM(settings.gemini_model))
    return FallbackLLM(chain)
