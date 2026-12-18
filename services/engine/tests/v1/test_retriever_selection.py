"""build_retrievers must use the 3-cadre NSO KB in real mode and never silently fall back to the legacy FAISS index.

Regression lock (2026-12-18): KB_LEXICAL_DIR unset previously dropped real mode to the 181-vector legacy
`data/kb_chw` FAISS index instead of the NSO lexical KB. These tests build a tiny NSO KB in a temp dir and
point the module default at it, so they run without a committed `.kb`.
"""
from pathlib import Path

import pytest

from aidcare_pipeline.v1 import rag
from aidcare_pipeline.kb.build import build

REPO = Path(__file__).resolve().parents[4]


@pytest.fixture(scope="module")
def nso_kb(tmp_path_factory):
    out = tmp_path_factory.mktemp("kb-sel")
    build(REPO, out, include_raw=False)          # summary-only: deterministic, offline, no raw extracts needed
    assert (out / "kb_chunks.jsonl").exists()
    return out


class _Settings:
    """Minimal stand-in: build_retrievers only reads these three attributes."""
    def __init__(self, provider_mode: str, kb_lexical_dir: Path | None = None):
        self.provider_mode = provider_mode
        self.kb_lexical_dir = kb_lexical_dir
        self.kb_dir = REPO / "services/engine/data"


def test_real_mode_defaults_to_nso_lexical_kb(nso_kb, monkeypatch):
    monkeypatch.setattr(rag, "_DEFAULT_LEXICAL_DIR", nso_kb)
    r = rag.build_retrievers(_Settings("real"))                 # no KB_LEXICAL_DIR set
    assert isinstance(r["chw"], rag.LexicalEngineRetriever)
    assert not isinstance(r["chw"], rag.FaissRetriever)         # never the 181-vector legacy index
    ok, msg = r["chw"].check()
    assert ok and "chunks" in msg                               # real corpus loaded


def test_chw_corpus_is_the_three_cadres_only(nso_kb, monkeypatch):
    monkeypatch.setattr(rag, "_DEFAULT_LEXICAL_DIR", nso_kb)
    chw = rag.build_retrievers(_Settings("real"))["chw"]
    for e in chw.retrieve(["fever in a child", "chest pain", "diarrhoea"], top_k=8):
        assert e.raw.get("family") in ("chew", "cho", "jchew"), e.raw.get("family")


def test_fake_mode_keeps_canned_retriever(nso_kb, monkeypatch):
    monkeypatch.setattr(rag, "_DEFAULT_LEXICAL_DIR", nso_kb)    # present, but fake mode must ignore it
    r = rag.build_retrievers(_Settings("fake"))
    assert isinstance(r["chw"], rag.FakeRetriever)


def test_explicit_kb_lexical_dir_overrides_in_any_mode(nso_kb, monkeypatch):
    monkeypatch.setattr(rag, "_DEFAULT_LEXICAL_DIR", Path("/nonexistent"))
    r = rag.build_retrievers(_Settings("fake", kb_lexical_dir=nso_kb))
    assert isinstance(r["chw"], rag.LexicalEngineRetriever)


def test_real_mode_without_any_kb_falls_back_to_faiss(monkeypatch, tmp_path):
    monkeypatch.setattr(rag, "_DEFAULT_LEXICAL_DIR", tmp_path / "nonexistent")
    r = rag.build_retrievers(_Settings("real"))                 # only when nothing better exists
    assert isinstance(r["chw"], rag.FaissRetriever)
