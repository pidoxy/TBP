"""Tests for the benchmark tool: the statistics against hand-worked values, and the split and lock properties PROTOCOL §5 relies on.
Run: services/engine/.venv-core/bin/python -m pytest -q eval/safety/test_bench.py"""
import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parent))
import bench  # noqa: E402

E, R, H = "EMERGENCY", "REFER", "HOME"


def case(i, lang="ha", gold=E):
    return {"id": f"T-{lang}-{i:03d}", "lang": lang, "text": "x y z", "gold": gold}


def test_kappa_hand_worked():
    # po = 0.75; rater A half E / half H, rater B a quarter E → pe = 0.5 → kappa 0.5
    assert bench.cohen_kappa([E, E, H, H], [E, H, H, H]) == pytest.approx(0.5)
    assert bench.cohen_kappa([E, R, H], [E, R, H]) == pytest.approx(1.0)
    # linear weights give partial credit for a one-step disagreement
    assert bench.cohen_kappa([E, R, H, H], [R, R, H, H], weighted=True) > bench.cohen_kappa([E, R, H, H], [R, R, H, H])


def test_wilson_and_mcnemar_and_holm():
    lo, hi = bench.wilson(0, 10)
    assert lo == 0 and hi == pytest.approx(0.2775, abs=1e-3)
    lo, hi = bench.wilson(95, 100)
    assert lo == pytest.approx(0.8882, abs=1e-3) and hi == pytest.approx(0.9785, abs=1e-3)
    assert bench.mcnemar_exact(0, 5) == pytest.approx(0.0625)          # 2 × (1/2)^5
    assert bench.mcnemar_exact(3, 3) == 1.0 and bench.mcnemar_exact(0, 0) == 1.0
    assert bench.holm({"a": 0.01, "b": 0.04, "c": 0.03}) == pytest.approx({"a": 0.03, "c": 0.06, "b": 0.06})


def test_gold_needs_two_labels_and_uses_adjudication():
    cases = [case(1), case(2), case(3)]
    labels = [{"case_id": "T-ha-001", "labeller": "A", "level": "emergency"}, {"case_id": "T-ha-001", "labeller": "B", "level": "EMERGENCY"},
              {"case_id": "T-ha-002", "labeller": "A", "level": "REFER"}, {"case_id": "T-ha-002", "labeller": "B", "level": "HOME"},
              {"case_id": "T-ha-003", "labeller": "A", "level": "HOME"}]
    gold, rep = bench.build_gold(cases, labels)
    assert [g["id"] for g in gold] == ["T-ha-001"] and {p["id"] for p in rep["pending"]} == {"T-ha-002", "T-ha-003"}
    gold, _ = bench.build_gold(cases, labels, [{"case_id": "T-ha-002", "level": "REFER"}])
    assert {g["id"]: (g["gold"], g["gold_from"]) for g in gold}["T-ha-002"] == ("REFER", "adjudicated")
    with pytest.raises(ValueError):
        bench.build_gold(cases, [{"case_id": "T-ha-001", "labeller": "A", "level": "URGENT"}])


def test_split_is_stratified_deterministic_and_order_free():
    gold = [case(i, lang, lv) for lang in ("ha", "yo") for lv, n in ((E, 10), (R, 4), (H, 4)) for i in range(n * (1 if lv == E else 1)) for _ in [0]]
    gold = [dict(c, id=f"{c['id']}-{c['gold']}") for c in gold]
    dev, hidden = bench.split_cases(gold, seed=7)
    assert len(dev) + len(hidden) == len(gold) and not {c["id"] for c in dev} & {c["id"] for c in hidden}
    for lang in ("ha", "yo"):
        for lv, n in ((E, 10), (R, 4), (H, 4)):
            assert sum(c["lang"] == lang and c["gold"] == lv for c in hidden) == n // 2
    assert bench.split_cases(list(reversed(gold)), seed=7) == (dev, hidden)
    assert bench.split_cases(gold, seed=8)[1] != hidden


def test_lock_detects_any_change(tmp_path):
    gold = [case(i) for i in range(6)]
    dev, hidden = bench.split_cases(gold, seed=1)
    d, h, lock = tmp_path / "dev.jsonl", tmp_path / "hidden.jsonl", tmp_path / "LOCK.json"
    bench.write_jsonl(d, dev); bench.write_jsonl(h, hidden)
    lock.write_text(json.dumps(bench.make_lock(d, h, 1, dev, hidden)))
    assert bench.main(["verify", str(h), "--lock", str(lock)]) == 0
    h.write_text(h.read_text().replace('"EMERGENCY"', '"HOME"', 1))
    assert bench.main(["verify", str(h), "--lock", str(lock)]) == 1


def test_score_counts_misses_and_pairs():
    cases = {c["id"]: c for c in [case(1), case(2), case(3), case(4, gold=H)]}
    run = [{"id": "T-ha-001", "status": "COMPLETE", "questions": 0, "ms": 10, "usage": {"costUsd": 0.002, "unpricedModels": []}, "pred": {"rules_only": E, "model_only": H, "hybrid": E}},
           {"id": "T-ha-002", "status": "COMPLETE", "questions": 1, "ms": 20, "usage": {"costUsd": 0.002, "unpricedModels": []}, "pred": {"rules_only": H, "model_only": E, "hybrid": E}},
           {"id": "T-ha-003", "status": "NO_DECISION", "questions": 3, "ms": 30, "usage": {"costUsd": 0.001, "unpricedModels": []}},
           {"id": "T-ha-004", "status": "COMPLETE", "questions": 0, "ms": 5, "usage": {"costUsd": 0.001, "unpricedModels": []}, "pred": {"rules_only": H, "model_only": R, "hybrid": E}}]
    s = bench.score(cases, [("m", run)])
    hy = s["designs"]["hybrid:m"]["all"]
    assert (hy["caught"], hy["emergencies"]) == (2, 3)                  # the undecided case counts as a miss
    assert hy["over"] == 1.0 and s["designs"]["model_only:m"]["all"]["over"] == 1.0
    assert s["designs"]["rules_only"]["all"]["exact"] == pytest.approx(0.5)
    p = s["pairs"]["rules_only vs model_only:m"]
    assert (p["only_first"], p["only_second"]) == (1, 1)
    assert s["runs"]["m"]["usd_per_triage"] == pytest.approx(0.0015)
    assert "Sensitivity by language" in bench.report_md(s, "t")


def test_check_flags_bad_rows():
    errors, summary = bench.check_cases([
        {"id": "A-ha-1", "lang": "ha", "text": "yaro na da zazzabi", "gloss_en": "the boy has fever", "intended": "REFER", "author": "A"},
        {"id": "A-ha-1", "lang": "xx", "text": "a", "gloss_en": "", "intended": "URGENT", "author": "A"}])
    joined = " ".join(errors)
    assert "duplicate id" in joined and "lang must be" in joined and "gloss_en is empty" in joined and "intended must be" in joined and "words" in joined
    assert summary["ha"] == {"REFER": 1}
