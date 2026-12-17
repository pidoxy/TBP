from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

from .llm import DEFAULT_PRICES, parse_prices


def _repo_root(here: Path | None = None) -> Path:
    # <repo>/services/engine/aidcare_pipeline/v1/config.py. In a container the package sits at /app/aidcare_pipeline/v1/config.py,
    # which has no fifth parent: fall back to the filesystem root (the paths are then set by REDFLAG_LEXICON_PATH etc.).
    parents = (here or Path(__file__)).resolve().parents
    return parents[4] if len(parents) > 4 else parents[len(parents) - 1]


@dataclass
class Settings:
    env: str = "development"
    provider_mode: str = "real"                 # "real" | "fake" (fake = hermetic, no keys, no network)
    internal_key: str = ""
    auth_required: bool = True
    llm_provider_order: list[str] = field(default_factory=lambda: ["openai", "gemini"])
    asr_default_provider: str = "sahara"
    asr_fallback_order: list[str] = field(default_factory=lambda: ["openai", "gemini"])
    allowed_providers: set[str] | None = None   # None = all registered; production sets an allow-list (docs/08 §7.3)
    # gpt-5.6-luna: best understanding of Hausa / Yoruba / Igbo / Pidgin / mixed speech per dollar (eval/language, 2026-10-11:
    # symptom recall 0.97 vs 0.54, red-flag accuracy 1.00 vs 0.75 for gpt-4o-mini). gpt-4o-mini stays as the automatic fallback.
    openai_model_recommend: str = "gpt-5.6-luna"
    openai_model_extract: str = "gpt-5.6-luna"
    openai_fallback_model: str = "gpt-4o-mini"
    openai_reasoning_effort: str = "low"
    gemini_model: str = "gemini-2.5-flash"
    openai_tts_model: str = "gpt-4o-mini-tts"
    retrieval_max_distance: float = 1.2         # dense (FAISS) retriever only; L2 on MiniLM embeddings
    retrieval_min_relevance: float = 0.65        # lexical retriever: below this ⇒ "no matching standing order" (calibrated by eval/retrieval, 2026-10-09)
    retrieval_min_relevance_reference: float = 0.52  # clinical-only references (STG, WHO PEN, hypertension, IMCI, IDSR): no heading shortcut, so
                                                     # scores run lower; 0.52 rejects every off-topic eval query (max 0.50 after TB/HIV/hepatitis/malaria were added, 2026-10-11)
    kb_lexical_dir: Path | None = None          # directory with kb_chunks.jsonl + kb_manifest.json (python -m aidcare_pipeline.kb.build)
    require_reviewed_phrases: bool = False      # production: only phrase-bank languages marked reviewed
    max_audio_bytes: int = 10 * 1024 * 1024
    lexicon_path: Path = field(default_factory=lambda: _repo_root() / "packages/i18n/redflags/lexicon.json")
    rules_path: Path = field(default_factory=lambda: _repo_root() / "packages/i18n/redflags/rules.json")
    phrasebank_path: Path = field(default_factory=lambda: _repo_root() / "packages/i18n/redflags/phrasebank.json")
    kb_dir: Path = field(default_factory=lambda: Path(__file__).resolve().parents[2] / "data")
    kb_expected_version: str | None = None
    prompt_version: str = "triage-v1"
    llm_prices: dict[str, tuple[float, float]] = field(default_factory=lambda: dict(DEFAULT_PRICES))   # USD per 1M tokens (input, output); see llm.DEFAULT_PRICES

    @classmethod
    def from_env(cls, env: dict[str, str] | None = None) -> "Settings":
        e = os.environ if env is None else env
        s = cls(
            env=e.get("ENV", e.get("NODE_ENV", "development")),
            provider_mode=e.get("PROVIDER_MODE", "real"),
            internal_key=e.get("ENGINE_INTERNAL_KEY", ""),
            llm_provider_order=[x.strip() for x in e.get("LLM_PROVIDER_ORDER", "openai,gemini").split(",") if x.strip()],
            asr_default_provider=e.get("ASR_DEFAULT_PROVIDER", "sahara"),
            asr_fallback_order=[x.strip() for x in e.get("ASR_FALLBACK_ORDER", "openai,gemini").split(",") if x.strip()],
            openai_model_recommend=e.get("OPENAI_MODEL_RECOMMEND", "gpt-5.6-luna"),
            openai_model_extract=e.get("OPENAI_MODEL_EXTRACTION", "gpt-5.6-luna"),
            openai_fallback_model=e.get("OPENAI_MODEL_FALLBACK", "gpt-4o-mini"),
            openai_reasoning_effort=e.get("OPENAI_REASONING_EFFORT", "low"),
            gemini_model=e.get("GEMINI_MODEL_CLINICAL_SUPPORT", "gemini-2.5-flash"),
            openai_tts_model=e.get("OPENAI_MODEL_TTS", "gpt-4o-mini-tts"),
            retrieval_max_distance=float(e.get("RETRIEVAL_MAX_DISTANCE", "1.2")),
            retrieval_min_relevance=float(e.get("RETRIEVAL_MIN_RELEVANCE", "0.65")),
            retrieval_min_relevance_reference=float(e.get("RETRIEVAL_MIN_RELEVANCE_REFERENCE", "0.52")),
            require_reviewed_phrases=e.get("REQUIRE_REVIEWED_PHRASES", "false").lower() == "true",
            kb_expected_version=e.get("KB_EXPECTED_VERSION") or None,
        )
        s.llm_prices = parse_prices(e.get("LLM_PRICES"))
        allowed = e.get("ALLOWED_PROVIDERS")
        s.allowed_providers = {x.strip() for x in allowed.split(",") if x.strip()} if allowed else None
        if e.get("REDFLAG_LEXICON_PATH"): s.lexicon_path = Path(e["REDFLAG_LEXICON_PATH"])
        if e.get("RULES_PATH"): s.rules_path = Path(e["RULES_PATH"])
        if e.get("PHRASEBANK_PATH"): s.phrasebank_path = Path(e["PHRASEBANK_PATH"])
        if e.get("KB_INDEX_DIR"): s.kb_dir = Path(e["KB_INDEX_DIR"])
        if e.get("KB_LEXICAL_DIR"): s.kb_lexical_dir = Path(e["KB_LEXICAL_DIR"])
        s.validate()
        return s

    def validate(self) -> None:
        prod = self.env == "production"
        if self.provider_mode not in ("real", "fake"):
            raise ValueError("PROVIDER_MODE must be 'real' or 'fake'")
        if prod and self.provider_mode == "fake":
            raise ValueError("PROVIDER_MODE=fake is not allowed in production")
        if self.auth_required and len(self.internal_key) < 16:
            raise ValueError("ENGINE_INTERNAL_KEY must be set (>= 16 chars)")
