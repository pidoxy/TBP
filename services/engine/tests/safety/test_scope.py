"""Scope-of-practice gate (FR-SCOPE-01): deterministic, cadre-aware, escalate-only."""
from aidcare_pipeline.safety.scope import evaluate, normalize_cadre


class E:
    """Minimal stand-in for a retrieved Entry: the gate only reads .raw['family']."""
    def __init__(self, family=None):
        self.raw = {"family": family} if family else {}


def test_cadre_unknown_is_not_gated():
    d = evaluate(None, [E("cho")])
    assert d.within_scope is None and len(d.in_scope_entries) == 1


def test_within_scope_same_cadre():
    d = evaluate("CHEW", [E("chew"), E("cho")])
    assert d.within_scope is True and d.escalate_to_cadre is None


def test_within_scope_lower_cadre_entry():
    d = evaluate("CHO", [E("chew")])
    assert d.within_scope is True


def test_out_of_scope_jchew_escalates_to_nearest_cadre():
    d = evaluate("JCHEW", [E("chew"), E("cho")])
    assert d.within_scope is False and d.escalate_to_cadre == "CHEW"


def test_out_of_scope_chew_to_cho():
    d = evaluate("CHEW", [E("cho")])
    assert d.within_scope is False and d.escalate_to_cadre == "CHO"


def test_untagged_clinical_entry_is_in_scope():
    d = evaluate("JCHEW", [E(None)])
    assert d.within_scope is True


def test_nothing_retrieved_is_not_evaluated():
    d = evaluate("CHEW", [])
    assert d.within_scope is None


def test_normalize_cadre():
    assert normalize_cadre("chew") == "CHEW"
    assert normalize_cadre("JCHEW") == "JCHEW"
    assert normalize_cadre("nurse") is None
