from tests.v1.test_engine_v1 import PRIOR, _complete
from tests.v1.conftest import req


def ctx(age_months):
    return {"age_years": age_months // 12, "age_months": age_months, "gender": "FEMALE", "medical_history": None, "allergies": None, "current_medications": None}


def test_young_infant_with_fever_is_floored_even_when_the_model_is_calm(api):
    r = api.post("/v1/triage/turn", json=req("my baby has fever since yesterday and cries a lot", "en", history=PRIOR, patient_context=ctx(1))).json()
    rec = r["result"]["triage_recommendation"]
    assert rec["urgency_level"] in ("URGENT", "EMERGENCY") and rec["urgency_source"] in ("RULE", "BOTH")
    assert any(f["id"] == "RF-YOUNG-INFANT-ILLNESS" for f in r["result"]["red_flags"])
    assert rec["referral_level"] in ("DISTRICT_HOSPITAL", "SPECIALISED_FACILITY") and rec["emergency_instruction"]


def test_same_words_for_an_adult_do_not_trigger_the_infant_rule(api):
    r = api.post("/v1/triage/turn", json=req("I have fever since yesterday and feel tired", "en", history=PRIOR, patient_context=ctx(34 * 12))).json()
    assert not any(f["id"] == "RF-YOUNG-INFANT-ILLNESS" for f in r["result"]["red_flags"])


def test_unknown_age_never_fires_an_age_limited_rule(api):
    r = api.post("/v1/triage/turn", json=req("baby has fever since yesterday and cries", "en", history=PRIOR)).json()
    assert not any(f["id"] == "RF-YOUNG-INFANT-ILLNESS" for f in r["result"]["red_flags"])


def test_rule_hit_ends_questioning_like_any_red_flag(api):
    r = api.post("/v1/triage/turn", json=req("baby has fever", "en", history=[], patient_context=ctx(1))).json()
    assert r["status"] == "COMPLETE"          # a live red flag never waits for follow-up questions


def test_safety_check_uses_the_age_and_rejects_nonsense_ages(api):
    ok = api.post("/v1/safety/check", json={"text": "baby has fever", "age_months": 1}).json()
    assert ok["floor"] == "URGENT" and any(f["id"] == "RF-YOUNG-INFANT-ILLNESS" for f in ok["red_flags"])
    assert api.post("/v1/safety/check", json={"text": "baby has fever"}).json()["floor"] is None
    assert api.post("/v1/safety/check", json={"text": "x", "age_months": -1}).status_code == 422
    assert api.post("/v1/safety/check", json={"text": "x", "age_months": 5000}).status_code == 422


def test_ready_reports_the_rules(api):
    checks = api.get("/ready").json()["checks"]
    assert checks["rules"]["ok"] and checks["rules"]["count"] >= 7 and "DRAFT" in checks["rules"]["status"]


def test_a_zero_year_old_with_unknown_months_is_not_treated_as_a_neonate(api):
    r = api.post("/v1/triage/turn", json=req("baby has fever since yesterday and cries", "en", history=PRIOR, patient_context={"age_years": 0, "gender": "MALE", "medical_history": None, "allergies": None, "current_medications": None})).json()
    assert not any(f["id"] == "RF-YOUNG-INFANT-ILLNESS" for f in r["result"]["red_flags"])      # cannot say "under 2 months" from "0 years"


def test_public_view_is_three_levels_from_static_phrases(api):
    em = api.post("/v1/triage/turn", json={**req("he cannot breathe and has chest pain", "ha", history=PRIOR), "public": True}).json()["result"]["public_view"]
    assert em["level"] in ("EMERGENCY", "URGENT") and em["language"] == "ha" and 1 <= len(em["steps"]) <= 3 and "112" in " ".join(em["steps"])
    ok = api.post("/v1/triage/turn", json={**req("headache and mild cough for two days", "en", history=PRIOR), "public": True}).json()["result"]["public_view"]
    assert ok["level"] in ("MONITOR", "URGENT") and ok["steps"]
    nopub = api.post("/v1/triage/turn", json=req("headache and mild cough for two days", "en", history=PRIOR)).json()["result"]
    assert "public_view" not in nopub
