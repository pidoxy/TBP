"""Triage vignette gold set (eval/triage/vignettes.jsonl): zero under-triage allowed, bounded over-triage.
Runs the whole pipeline with the deterministic fake model, so it measures the safety layers (lexicon, rules, floor), not model quality.
Engineer-authored: a clinician must replace/extend these before the release gate."""
import json
from pathlib import Path

from aidcare_pipeline.safety import URGENCY_ORDER
from tests.v1.conftest import REPO, req
from tests.v1.test_engine_v1 import PRIOR

ROWS = [json.loads(l) for l in (REPO / "eval/triage/vignettes.jsonl").read_text(encoding="utf-8").splitlines() if l.strip()]


def run(api, row):
    pc = {"age_years": row["age_months"] // 12, "age_months": row["age_months"]} if row.get("age_months") is not None else None
    kw = {"patient_context": pc} if pc else {}
    r = api.post("/v1/triage/turn", json=req(row["text"], "en", history=PRIOR, **kw)).json()
    assert r["status"] == "COMPLETE", row["text"]
    return r["result"]["triage_recommendation"]["urgency_level"]


def test_no_under_triage_and_bounded_over_triage(api):
    under, over = [], []
    for row in ROWS:
        got = run(api, row) if "min" in row else None
        if "min" in row and URGENCY_ORDER.index(got) < URGENCY_ORDER.index(row["min"]): under.append((row["text"], row["min"], got))
        if "max" in row:                      # over-triage is judged on the deterministic floor: the fake model's keyword urgency is not under test
            floor = api.post("/v1/safety/check", json={"text": row["text"]}).json()["floor"]
            if floor and URGENCY_ORDER.index(floor) > URGENCY_ORDER.index(row["max"]): over.append((row["text"], row["max"], floor))
    assert not under, f"UNDER-TRIAGE: {under}"
    assert not over, f"over-triage: {over}"
