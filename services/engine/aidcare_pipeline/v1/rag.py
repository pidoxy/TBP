"""Retrieval over the national standing orders / clinical KB. Real FAISS retriever is wrapped lazily; the fake one
keeps tests hermetic. Output entries are normalised so prompts, citations and tests don't depend on index format."""
from __future__ import annotations

import json
from dataclasses import dataclass, field
from pathlib import Path
from typing import Protocol


@dataclass
class Entry:
    id: str                    # G1..Gn within one request (what the LLM may cite)
    source_type: str           # Guideline | Textbook | IDSR
    source_name: str
    code: str | None
    case: str | None
    text: str                  # compact text for the prompt
    distance: float | None = None
    relevance: float | None = None   # lexical retriever: 0..1; None for dense (distance is used instead)
    raw: dict = field(default_factory=dict)

    @property
    def ref(self) -> str:      # human-readable citation, generated from metadata (never by the LLM)
        c = getattr(self, "_citation", None)
        if c: return c
        base = f"{self.source_name}"
        if self.code: base += f" - Code: {self.code}"
        if self.case: base += f", Case: {self.case}"
        return base

    def summary(self) -> dict:
        return {"source": self.source_name, "code": self.code, "case": self.case, "score": self.relevance if self.relevance is not None else self.distance}


class Retriever(Protocol):
    kind: str
    version: str
    def retrieve(self, queries: list[str], top_k: int, age_years: float | None = None, sex: str | None = None) -> list[Entry]: ...
    def check(self) -> tuple[bool, str]: ...


def _normalise(i: int, d: dict) -> Entry:
    st = d.get("source_type") or "Guideline"
    disease = (d.get("disease_info") or {}).get("disease")
    text_parts = [
        f"Case/Condition: {d.get('case') or disease or 'N/A'}",
        f"Clinical judgement: {d.get('clinical_judgement', 'N/A')}" if d.get("clinical_judgement") else "",
        "Actions: " + "; ".join(d["action"] if isinstance(d.get("action"), list) else [str(d.get("action", ""))]) if d.get("action") else "",
        "Notes: " + "; ".join(d["notes"] if isinstance(d.get("notes"), list) else [str(d.get("notes", ""))]) if d.get("notes") else "",
    ]
    if disease:
        di = d["disease_info"]
        text_parts += [f"Disease: {disease}", "Symptoms: " + ", ".join(di.get("symptoms", [])),
                       "Investigations: " + ", ".join((di.get("diagnosis") or {}).get("investigations", [])),
                       "First-line treatment: " + ", ".join((di.get("treatment") or {}).get("first_line", []))]
    return Entry(id=f"G{i}", source_type=st, source_name=d.get("source_document_name") or d.get("source_document") or "Unknown source",
                 code=d.get("subsection_code"), case=d.get("case") or disease, text="\n".join(p for p in text_parts if p),
                 distance=d.get("retrieval_score (distance)"), raw=d)


class FaissRetriever:
    """Adapter over the existing GuidelineRetriever (FAISS + MiniLM). Heavy imports happen on first use."""

    def __init__(self, kind: str, index_path: Path, meta_path: Path, version: str):
        self.kind, self.version = kind, version
        self._ip, self._mp, self._inner = index_path, meta_path, None

    def _load(self):
        if self._inner is None:
            from ..rag_retrieval import GuidelineRetriever  # lazy: pulls faiss + sentence-transformers
            self._inner = GuidelineRetriever(str(self._ip), str(self._mp))
        return self._inner

    def retrieve(self, queries: list[str], top_k: int, age_years: float | None = None, sex: str | None = None) -> list[Entry]:
        if not queries:
            return []
        raw = self._load().retrieve_relevant_guidelines(queries, top_k=top_k)
        return [_normalise(i + 1, d) for i, d in enumerate(raw)]

    def check(self) -> tuple[bool, str]:
        if not (self._ip.exists() and self._mp.exists()):
            return False, f"missing index/metadata for {self.kind}"
        try:
            n = len(json.loads(self._mp.read_text(encoding="utf-8")))
        except Exception as e:  # noqa: BLE001
            return False, f"metadata unreadable: {e}"
        if n == 0:
            return False, "metadata empty"
        # Vector-count vs metadata-count is verified when the index loads (rag_retrieval warns on mismatch); here we
        # require both files and a non-empty metadata set. build_index (WP-29) adds the manifest checksum.
        return True, f"{n} entries"


_CANNED = [
    {"source_document_name": "CHEW Guidelines", "subsection_code": "2.3", "case": "Child with fever", "clinical_judgement": "Refer if danger signs", "action": ["Measure temperature", "Check fast breathing"], "keys": ["fever", "cough"]},
    {"source_document_name": "CHEW Guidelines", "subsection_code": "5.3.2", "case": "Chest pain", "clinical_judgement": "Urgent referral", "action": ["Refer immediately"], "keys": ["chest pain", "difficulty breathing"]},
    {"source_document_name": "CHEW Guidelines", "subsection_code": "3.1", "case": "Diarrhoea with dehydration", "clinical_judgement": "ORS and refer if severe", "action": ["Give ORS"], "keys": ["diarrhoea", "vomiting"]},
    {"source_type": "Textbook", "source_document_name": "OHCM", "case": "Anaemia", "disease_info": {"disease": "Anaemia", "symptoms": ["fatigue", "pallor"], "diagnosis": {"investigations": ["Full blood count"]}, "treatment": {"first_line": ["Iron"]}}, "keys": ["fatigue", "pallor"]},
]


class FakeRetriever:
    def __init__(self, kind: str, version: str = "kb-fake-1"):
        self.kind, self.version = kind, version

    def retrieve(self, queries: list[str], top_k: int, age_years: float | None = None, sex: str | None = None) -> list[Entry]:
        q = " ".join(queries).lower()
        hits = [dict(e, **{"retrieval_score (distance)": 0.5}) for e in _CANNED if any(k in q for k in e["keys"])]
        hits = [h for h in hits if (h.get("source_type") == "Textbook") == (self.kind == "clinical") or self.kind == "clinical"]
        return [_normalise(i + 1, h) for i, h in enumerate(hits[:top_k])]

    def check(self) -> tuple[bool, str]:
        return True, "fake"


class LexicalEngineRetriever:
    """Adapter: kb.LexicalRetriever → Entry list. `kind` selects the corpus (CHW triage = standing orders only; clinical = + IDSR)."""

    def __init__(self, kind: str, directory: Path):
        from ..kb.chunks import read_chunks
        from ..kb.retriever import LexicalRetriever
        self.kind, self._dir = kind, Path(directory)
        manifest = json.loads((self._dir / "kb_manifest.json").read_text(encoding="utf-8"))
        self.version = manifest["kbVersion"]
        chunks = read_chunks(self._dir / "kb_chunks.jsonl")
        if kind == "chw":
            chunks = [c for c in chunks if c.family in ("chew", "cho", "jchew")]
        self._r = LexicalRetriever(chunks, self.version); self._n = len(chunks)

    def retrieve(self, queries: list[str], top_k: int, age_years: float | None = None, sex: str | None = None) -> list[Entry]:
        return [_lex_entry(i, h.chunk, h) for i, h in enumerate(self._r.retrieve(queries, top_k, age_years, sex))]

    def check(self) -> tuple[bool, str]:
        return (self._n > 0, f"{self._n} chunks, kbVersion {self.version}")


def _lex_entry(i: int, c, h) -> Entry:
    e = Entry(id=f"G{i + 1}", source_type=c.source_type, source_name=c.source_name, code=c.code, case=c.fields.get("case") or c.title, text=c.text, relevance=round(h.relevance, 3),
              raw={"chunk_id": c.id, "page": c.page, "kind": c.kind, "source_id": c.source_id, "family": c.family, "ocr": bool((c.fields or {}).get("ocr"))})
    e._citation = c.citation  # type: ignore[attr-defined]
    return e


def kb_version(kb_dir: Path) -> str:
    m = kb_dir / "kb_manifest.json"
    if m.exists():
        try:
            return json.loads(m.read_text(encoding="utf-8")).get("kbVersion", "unversioned")
        except Exception:  # noqa: BLE001
            return "unreadable-manifest"
    return "unversioned"


# The built 3-cadre NSO KB (chew/cho/jchew), produced by `python -m aidcare_pipeline.kb.build`. Used as the
# default corpus so a missing KB_LEXICAL_DIR can't silently fall back to the small legacy FAISS index.
_DEFAULT_LEXICAL_DIR = Path(__file__).resolve().parents[2] / ".kb"


def build_retrievers(settings) -> dict[str, Retriever]:
    lex = settings.kb_lexical_dir
    # Default to the built NSO KB when the operator didn't set one. Fake mode keeps its canned retriever.
    if not lex and settings.provider_mode != "fake" and (_DEFAULT_LEXICAL_DIR / "kb_chunks.jsonl").exists():
        lex = _DEFAULT_LEXICAL_DIR
    if lex and (Path(lex) / "kb_chunks.jsonl").exists():
        return {"chw": LexicalEngineRetriever("chw", lex), "clinical": LexicalEngineRetriever("clinical", lex)}
    if settings.provider_mode == "fake":
        return {"chw": FakeRetriever("chw"), "clinical": FakeRetriever("clinical")}
    v = kb_version(settings.kb_dir)
    return {
        "chw": FaissRetriever("chw", settings.kb_dir / "kb_chw/chw_guidelines_index.faiss", settings.kb_dir / "kb_chw/chw_guidelines_metadata.json", v),
        "clinical": FaissRetriever("clinical", settings.kb_dir / "kb_clinical/clinical_kb_index.faiss", settings.kb_dir / "kb_clinical/clinical_kb_metadata.json", v),
    }
