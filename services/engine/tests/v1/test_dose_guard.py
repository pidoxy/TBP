from aidcare_pipeline.v1.dose_guard import guard, guard_text, unverified

SRC = "Give paracetamol 500mg every 6 hourly. Amoxicillin 250 mg 8 hourly for 5 days. ORS 1 sachet after each loose stool."
PTR = "See the standing order for dosing."


def test_verbatim_dose_passes():
    assert unverified("Give paracetamol 500mg", SRC) == []
    assert unverified("Amoxicillin 250 mg 8 hourly", SRC) == []


def test_invented_dose_flagged():
    assert unverified("Give paracetamol 1000mg", SRC)
    assert unverified("Give it 4 hourly", SRC)


def test_whitespace_and_case_insensitive():
    assert unverified("ORS 1 SACHET", SRC) == []


def test_guard_replaces_and_dedupes():
    items, n = guard(["Rest", "Give 900mg", "Give 70 mg"], SRC, PTR)
    assert items == ["Rest", PTR] and n == 2


def test_guard_text_sentence_level():
    t, n = guard_text("Keep warm. Give 900mg now. Review in 2 days.", SRC, PTR)
    assert n == 1 and "900" not in t and "Keep warm." in t and PTR in t


def test_no_dose_untouched():
    items, n = guard(["Refer urgently", "Encourage fluids"], SRC, PTR)
    assert n == 0 and len(items) == 2


def test_lab_concentrations_are_not_doses():
    from aidcare_pipeline.v1.dose_guard import unverified
    assert unverified("Hb 8.9 g/dL suggests anaemia", "") == []
    assert unverified("random glucose 110 mg/dL", "") == []
    assert unverified("give ferrous sulphate 200 mg", "") == ["200mg"]          # a real dose is still caught
    assert unverified("amoxicillin 25 mg/kg", "") == ["25mg/kg"]
