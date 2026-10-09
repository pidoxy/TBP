from aidcare_pipeline.v1.referral import referral_for


def test_defaults_by_urgency():
    assert referral_for("ROUTINE", [])["referral_level"] == "HOME"
    assert referral_for("MONITOR", [])["referral_level"] == "HOME"
    assert referral_for("REFER", [])["referral_level"] == "LOCAL_CLINIC"
    assert referral_for("URGENT", [])["referral_level"] == "DISTRICT_HOSPITAL"
    assert referral_for("EMERGENCY", [])["referral_level"] == "DISTRICT_HOSPITAL"


def test_standing_order_can_raise_never_lower():
    r = referral_for("REFER", ["Refer to a hospital for further assessment."])
    assert r["referral_level"] == "DISTRICT_HOSPITAL" and "standing order" in r["referral_basis"]
    assert referral_for("URGENT", ["Refer to the nearest PHC."])["referral_level"] == "DISTRICT_HOSPITAL"   # never lowered
    assert referral_for("EMERGENCY", ["refer to tertiary hospital"])["referral_level"] == "SPECIALISED_FACILITY"


def test_no_escalation_for_home_care():
    assert referral_for("ROUTINE", ["refer to a tertiary hospital if worse"])["referral_level"] == "HOME"


def test_unknown_urgency_is_conservative():
    assert referral_for("???", [])["referral_level"] == "LOCAL_CLINIC"


def test_turn_includes_referral(api):
    from tests.v1.test_engine_v1 import _complete
    res = _complete(api, "I have chest pain and I cannot breathe")["result"]["triage_recommendation"]
    assert res["referral_level"] in ("DISTRICT_HOSPITAL", "SPECIALISED_FACILITY") and res["referral_label"] and res["referral_basis"]
    mild = _complete(api, "mild headache since this morning, no other problem, eating well")["result"]["triage_recommendation"]
    assert mild["referral_level"] in ("HOME", "LOCAL_CLINIC", "DISTRICT_HOSPITAL")


def test_child_respiratory_danger_signs_raise_the_floor(api):
    r = api.post("/v1/safety/check", json={"text": "she is breathing fast with her chest pulling in"}).json()
    assert r["floor"] in ("URGENT", "EMERGENCY")
    assert api.post("/v1/safety/check", json={"text": "no fast breathing today"}).json()["floor"] in (None, "WATCH")
