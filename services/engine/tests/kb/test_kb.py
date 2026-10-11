"""KB build determinism, retrieval behaviour and eval floors (FR-KB-04/05, TC-KB-04). Floors are measured values minus margin."""
import json
import sys
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parents[4]
import importlib.util  # noqa: E402

_spec = importlib.util.spec_from_file_location("eval_retrieval_run", REPO / "eval" / "retrieval" / "run.py")   # by path: eval/mixed/run.py has the same module name
_mod = importlib.util.module_from_spec(_spec); _spec.loader.exec_module(_mod)  # type: ignore[union-attr]
evaluate, load_gold = _mod.evaluate, _mod.load_gold

from aidcare_pipeline.kb.build import build  # noqa: E402
from aidcare_pipeline.kb.chunks import read_chunks  # noqa: E402
from aidcare_pipeline.kb.retriever import LexicalRetriever  # noqa: E402

GOLD = load_gold(REPO / "eval" / "retrieval" / "gold.jsonl")
HAS_RAW = all((REPO / "data/knowledge/raw" / f).exists() for f in ("chew.txt", "cho.txt", "jchew.txt"))


@pytest.fixture(scope="module")
def summary_kb(tmp_path_factory):
    out = tmp_path_factory.mktemp("kb-summary")
    m = build(REPO, out, include_raw=False)
    return m, LexicalRetriever(read_chunks(out / "kb_chunks.jsonl"), "t"), out


@pytest.fixture(scope="module")
def full_kb(tmp_path_factory):
    out = tmp_path_factory.mktemp("kb-full")
    m = build(REPO, out, include_raw=True)
    return m, LexicalRetriever(read_chunks(out / "kb_chunks.jsonl"), "t")


def test_build_is_deterministic(summary_kb, tmp_path):
    m1, _, out1 = summary_kb
    m2 = build(REPO, tmp_path, include_raw=False)
    assert m1["kbVersion"] == m2["kbVersion"]
    assert (out1 / "kb_chunks.jsonl").read_bytes() == (tmp_path / "kb_chunks.jsonl").read_bytes()


def test_manifest_and_chunks_shape(summary_kb):
    m, _, out = summary_kb
    assert m["kbVersion"].startswith("kb-") and m["totalChunks"] > 100
    assert json.loads((out / "kb_manifest.json").read_text())["kbVersion"] == m["kbVersion"]
    for c in read_chunks(out / "kb_chunks.jsonl")[:20]:
        assert c.text.strip() and c.title and c.citation


def test_summary_eval_floors(summary_kb):
    r = evaluate(summary_kb[1], GOLD)
    assert r["hit@3"] >= 0.62 and r["hit@5"] >= 0.65 and r["mrr"] >= 0.55
    assert max(r["neg_rel"]) < 0.6                       # every off-topic query rejected at the default threshold
    assert sum(x >= 0.6 for x in r["pos_rel"]) / len(r["pos_rel"]) >= 0.7


@pytest.mark.skipif(not HAS_RAW, reason="raw extracts absent (permission unverified, never committed)")
def test_full_eval_floors(full_kb):
    r = evaluate(full_kb[1], GOLD)
    assert r["hit@1"] >= 0.78 and r["hit@3"] >= 0.9 and r["hit@5"] >= 0.94 and r["mrr"] >= 0.84
    assert r["age_section_acc"] >= 0.9
    assert max(r["neg_rel"]) < 0.6
    assert sum(x >= 0.6 for x in r["pos_rel"]) / len(r["pos_rel"]) >= 0.92


def test_off_topic_is_rejected(summary_kb):
    hits = summary_kb[1].retrieve(["how do I change a car tyre"], top_k=3)
    assert not hits or hits[0].relevance < 0.6


def test_age_sensitivity(summary_kb):
    r = summary_kb[1]
    child = r.retrieve(["fever and cough"], 3, age_years=2, sex=None)
    adult = r.retrieve(["fever and cough"], 3, age_years=30, sex=None)
    assert child and adult and child[0].chunk.id != adult[0].chunk.id or (child[0].chunk.code or "")[:1] != (adult[0].chunk.code or "")[:1]


def test_chw_scope_excludes_idsr(full_kb):
    from aidcare_pipeline.v1.rag import LexicalEngineRetriever
    # IDSR is clinical-only: the CHW retriever must never cite it
    kb = Path(__file__).resolve().parents[4] / "services/engine/.kb"
    if not (kb / "kb_chunks.jsonl").exists():
        pytest.skip("local .kb not built")
    chw = LexicalEngineRetriever("chw", kb)
    for q in ("cholera outbreak case definition", "lassa fever surveillance"):
        for e in chw.retrieve([q], 5):
            assert e.source_type != "IDSR" and "IDSR" not in e.source_name


def test_chw_scope_is_standing_orders_only():
    """CHW mode relies solely on the National Standing Orders: every CHW citation must come from a standing-order source."""
    from aidcare_pipeline.v1.rag import LexicalEngineRetriever
    kb = Path(__file__).resolve().parents[4] / "services/engine/.kb"
    if not (kb / "kb_chunks.jsonl").exists():
        pytest.skip("local .kb not built")
    chw = LexicalEngineRetriever("chw", kb)
    for q in ("diabetes thirst frequent urination", "hypertension management", "asthma inhaler", "cholera outbreak", "snake bite",
              "chest pain", "fever in a child", "tuberculosis cough", "sickle cell crisis", "peptic ulcer"):
        for e in chw.retrieve([q], 5):
            assert e.raw.get("source_id", "").startswith("KB-NSO") or e.ref.startswith(("CHEW National", "CHO National", "JCHEW National")), (q, e.ref)
