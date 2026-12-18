"""Engine v1 HTTP surface (docs/06 §5). Internal-only: every /v1 route needs a valid HMAC internal signature."""
from __future__ import annotations

import json
import logging
import os
from dataclasses import dataclass
from typing import Literal

from fastapi import Depends, FastAPI, File, Form, HTTPException, UploadFile
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel, ConfigDict, Field

from ..safety import RedFlagMatcher, RuleEngine, SafetyLayer, floor_for_flags
from ..safety.redflags import RedFlagHit
from .tts_service import TtsFailed, TtsService
from .asr_service import AsrAllFailed, AsrEmpty, AsrService
from .clinical import ClinicalEngine, load_neml
from .config import Settings
from .llm import LLMError, UsageMeter, build_llm
from .ocr import ocr_bytes
from .phrasebank import PhraseBank
from .rag import build_retrievers, kb_version
from .security import require_internal
from .triage import Services, TriageEngine

log = logging.getLogger("engine")
class TtsBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    text: str = Field(min_length=1, max_length=1000)
    language: Literal["en", "ha", "yo", "ig", "pcm"] = "en"


Lang = Literal["en", "ha", "yo", "ig", "pcm", "mixed"]


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class HistoryItem(_Strict):
    role: Literal["user", "assistant"]
    text: str = Field(max_length=8000)


class PatientCtx(_Strict):
    age_years: int | None = None
    age_months: int | None = Field(default=None, ge=0, le=1560)   # exact for infants: 0 whole years spans 0-11 months
    gender: str | None = None
    medical_history: str | None = Field(default=None, max_length=4000)
    allergies: str | None = Field(default=None, max_length=1000)
    current_medications: str | None = Field(default=None, max_length=2000)


class Snippet(_Strict):
    document_id: str
    filename: str
    text: str = Field(max_length=4000)


class TurnRequest(_Strict):
    text: str = Field(min_length=1, max_length=8000)
    language_setting: Lang
    history: list[HistoryItem] = Field(default_factory=list, max_length=80)
    patient_context: PatientCtx | None = None
    document_snippets: list[Snippet] = Field(default_factory=list, max_length=10)
    manual_context: str | None = Field(default=None, max_length=4000)
    public: bool = False          # anonymous public triage: adds a deterministic `public_view` (FR-PUB-06)
    cadre: Literal["JCHEW", "CHEW", "CHO"] | None = None   # worker cadre → scope-of-practice gate (FR-SCOPE-01)


class SafetyRequest(_Strict):
    text: str = Field(max_length=20000)
    age_months: int | None = Field(default=None, ge=0, le=1560)
    age_years: int | None = Field(default=None, ge=0, le=130)
    language_setting: Lang = "en"


@dataclass
class Container:
    settings: Settings
    triage: TriageEngine
    clinical: ClinicalEngine
    asr: AsrService
    tts: TtsService
    matcher: RedFlagMatcher
    phrases: PhraseBank
    retrievers: dict
    llm: object
    kb_version: str


def build_container(settings: Settings) -> Container:
    lex = json.loads(settings.lexicon_path.read_text(encoding="utf-8"))
    rules = RuleEngine.load(settings.rules_path, lex.get("negators")) if settings.rules_path.exists() else None
    matcher = SafetyLayer(RedFlagMatcher(lex), rules)
    phrases = PhraseBank.load(settings.phrasebank_path, settings.require_reviewed_phrases)
    llm = build_llm(settings)
    retrievers = build_retrievers(settings)
    kv = retrievers["chw"].version
    return Container(
        settings=settings, matcher=matcher, phrases=phrases, llm=llm, retrievers=retrievers, kb_version=kv, asr=AsrService(settings), tts=TtsService(settings),
        triage=TriageEngine(Services(llm, retrievers["chw"], matcher, phrases, settings, kv)),
        clinical=ClinicalEngine(llm, retrievers["clinical"], matcher, settings, kv, neml=load_neml(settings.kb_lexical_dir)),
    )


def _load_local_env() -> None:
    """Local runs keep keys and model names in services/engine/.env. Load it BEFORE reading settings (it used to be loaded only
    when the voice module was first imported, so typed turns before any voice turn ran without a key). Variables already set
    win, and deployments have no such file (Secret Manager sets the environment), so this is a no-op there."""
    path = os.path.join(os.path.dirname(__file__), "..", "..", ".env")
    if os.path.isfile(path):
        from dotenv import load_dotenv
        load_dotenv(path, override=False)


def create_app(settings: Settings | None = None, container: Container | None = None) -> FastAPI:
    if settings is None:
        _load_local_env()
    settings = settings or Settings.from_env()
    c = container or build_container(settings)
    app = FastAPI(title="AidCare Engine", version="1.0", docs_url=None if settings.env == "production" else "/docs", redoc_url=None)
    auth = [Depends(require_internal(settings))]

    @app.exception_handler(LLMError)
    async def _llm(_r, e):  # noqa: ANN001
        log.warning("llm failed: %s", str(e)[:200])
        return JSONResponse(status_code=502, content={"detail": {"code": "LLM_FAILED"}})

    @app.get("/health")
    def health():
        return {"status": "ok"}

    @app.get("/ready")
    def ready():
        checks: dict[str, object] = {}
        for k, r in c.retrievers.items():
            ok, detail = r.check(); checks[f"kb_{k}"] = {"ok": ok, "detail": detail}
        checks["lexicon"] = {"ok": True, "version": c.matcher.version, "status": c.matcher.status}
        checks["rules"] = {"ok": c.matcher.rules is not None, "version": getattr(c.matcher.rules, "version", None), "status": c.matcher.rules_status, "count": len(c.matcher.rules.rules) if c.matcher.rules else 0}
        checks["phrasebank"] = {"ok": True, "version": c.phrases.version}
        if settings.provider_mode == "real":
            have = bool(os.environ.get("OPENAI_API_KEY") or os.environ.get("GOOGLE_API_KEY"))
            checks["llm"] = {"ok": have, "detail": "key present" if have else "no OPENAI_API_KEY/GOOGLE_API_KEY"}
        else:
            checks["llm"] = {"ok": True, "detail": "fake"}
        ok = all(v.get("ok") for v in checks.values())  # type: ignore[union-attr]
        # Voice providers are informational: ASR/TTS degrade gracefully (text triage is unaffected), so they never gate /ready.
        voice = {"asr": c.asr.providers(), "tts": c.tts.providers()}
        return JSONResponse(status_code=200 if ok else 503, content={"status": "ready" if ok else "degraded", "mode": settings.provider_mode, "kbVersion": c.kb_version, "checks": checks, "voiceProviders": voice})

    @app.post("/v1/safety/check", dependencies=auth)
    def safety_check(r: SafetyRequest):
        hits = c.matcher.check(r.text, age_years=r.age_years, age_months=r.age_months)
        live = [h for h in hits if not h.negated]
        sev = max((h.severity for h in live), key=["WATCH", "URGENT", "EMERGENCY"].index, default=None)
        return {"red_flags": [h.as_contract() for h in hits], "max_severity": sev, "floor": floor_for_flags(hits), "emergency_instruction": c.phrases.all_emergency()}

    @app.post("/v1/triage/turn", dependencies=auth)
    def triage_turn(r: TurnRequest):
        try:
            with UsageMeter() as m:
                out = c.triage.turn(r.model_dump())
            return {**out, "usage": m.summary(settings.llm_prices)}   # NFR-14: what this turn cost in model tokens
        except HTTPException:
            raise
        except LLMError:
            raise
        except (OSError, FileNotFoundError) as e:
            raise HTTPException(status_code=503, detail={"code": "KB_UNAVAILABLE", "message": str(e)[:200]})

    @app.post("/v1/clinical/turn", dependencies=auth)
    def clinical_turn(r: TurnRequest):
        try:
            with UsageMeter() as m:
                out = c.clinical.turn(r.model_dump())
            return {**out, "usage": m.summary(settings.llm_prices)}
        except (OSError, FileNotFoundError) as e:
            raise HTTPException(status_code=503, detail={"code": "KB_UNAVAILABLE", "message": str(e)[:200]})

    @app.post("/v1/asr", dependencies=auth)
    async def asr(audio: UploadFile = File(...), language: str = Form("auto"), fallback: str = Form("true")):
        data = await audio.read()
        if len(data) > settings.max_audio_bytes:
            raise HTTPException(status_code=413, detail={"code": "PAYLOAD_TOO_LARGE"})
        if not data:
            raise HTTPException(status_code=422, detail={"code": "ASR_EMPTY"})
        if language not in ("auto", "mixed", "en", "ha", "yo", "ig", "pcm"):
            raise HTTPException(status_code=422, detail={"code": "VALIDATION_FAILED", "message": "bad language"})
        try:
            r = c.asr.transcribe(data, audio.filename or "audio.webm", language)
        except AsrEmpty as e:
            raise HTTPException(status_code=422, detail={"code": "ASR_EMPTY", "attempts": e.attempts})
        except AsrAllFailed as e:
            raise HTTPException(status_code=502, detail={"code": "ASR_FAILED", "attempts": e.attempts})
        return {"text": r.text, "provider": r.provider, "model": r.model, "latency_ms": r.latency_ms, "fallback_used": r.fallback_used,
                "attempts": r.attempts, "language_hint": r.language_hint or language}

    @app.post("/v1/tts", dependencies=auth)
    def tts(b: TtsBody):
        try:
            sp = c.tts.speak(b.text.strip(), b.language)
        except TtsFailed as e:
            raise HTTPException(status_code=502, detail={"code": "TTS_FAILED", "attempts": e.attempts})
        return Response(content=sp.audio, media_type=sp.mime, headers={"X-TTS-Provider": sp.provider, "X-TTS-Cached": str(sp.cached).lower(), "Cache-Control": "no-store"})

    @app.post("/v1/docs/ocr", dependencies=auth)
    async def ocr(file: UploadFile = File(...)):
        data = await file.read()
        return ocr_bytes(data, file.content_type or "application/octet-stream", settings.provider_mode)

    @app.get("/v1/providers", dependencies=auth)
    def providers():
        out = c.asr.providers() + c.tts.providers()
        llm_ok = settings.provider_mode == "fake" or bool(os.environ.get("OPENAI_API_KEY") or os.environ.get("GOOGLE_API_KEY"))
        out.append({"kind": "llm", "name": getattr(c.llm, "name", "?"), "available": llm_ok,
                    "reason": "" if llm_ok else "no OPENAI_API_KEY/GOOGLE_API_KEY"})
        return out

    return app
