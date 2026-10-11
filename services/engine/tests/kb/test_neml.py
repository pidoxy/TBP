"""Nigeria Essential Medicines List parsing and the deterministic availability note (synthetic fixture with the real layout)."""
from aidcare_pipeline.kb.neml import find_in, parse
from aidcare_pipeline.v1.clinical import medicine_availability

PAGES = [
    "TABLE OF CONTENTS\nLIST OF MEDICINES   1\nTHE PRIMARY HEALTH CARE LIST (HEALTH POSTS)  64",
    """LIST OF MEDICINES
6.2 Antibacterial medicines
Amoxicillin                       Capsule: 250 mg; 500 mg (trihydrate).
                                  Powder for oral liquid: 125 mg/5 mL.
Amoxicillin + Clavulanic acid     Tablet: 500 mg + 125 mg.
Sulfamethoxazole + Trimethoprim   Tablet: 400 mg + 80 mg.
Complementary List
Ceftriaxone                       Powder for injection: 1 g (sodium) in vial.
""",
    """THE PRIMARY HEALTH CARE LIST (HEALTH POSTS)
ANTI-INFECTIVE MEDICINES
Amoxicillin                       Dispersible tablets: 250 mg.
""",
]


def test_parse_records_lists_forms_and_complementary():
    meds = parse(PAGES, "adult-test")
    assert set(meds) >= {"amoxicillin", "amoxicillin + clavulanic acid", "sulfamethoxazole + trimethoprim", "ceftriaxone"}
    assert meds["amoxicillin"].lists == {"main", "health_post"}
    assert meds["amoxicillin"].forms[:2] == ["Capsule: 250 mg; 500 mg (trihydrate).", "Powder for oral liquid: 125 mg/5 mL."]
    assert meds["ceftriaxone"].complementary and not meds["amoxicillin"].complementary


def test_aliases_and_longest_name_first():
    meds = parse(PAGES, "adult-test")
    assert [m.name for m in find_in("give cotrimoxazole", meds)] == ["Sulfamethoxazole + Trimethoprim"]
    assert [m.name for m in find_in("Augmentin 625", meds)] == ["Amoxicillin + Clavulanic acid"]
    assert [m.name for m in find_in("amoxicillin + clavulanic acid", meds)] == ["Amoxicillin + Clavulanic acid"]   # not also plain amoxicillin
    assert find_in("Ampiclox capsules", meds) == []


def test_availability_note_says_which_levels_stock_it():
    meds = parse(PAGES, "adult-8th-2024")
    neml = {"adult-8th-2024": {"source": "NEML adults 2024", "catalogue": {k: {"name": m.name, "key": k, "forms": m.forms, "lists": sorted(m.lists), "pages": sorted(m.pages)} for k, m in meds.items()}}}
    a = medicine_availability(["Amoxicillin for pneumonia"], neml, child=False)
    assert a == [{"medicine": "Amoxicillin", "on_neml": True, "lists": ["health posts", "national list"], "forms": a[0]["forms"], "source": "NEML adults 2024, p.2"}]


def test_one_note_per_medicine_across_editions():
    meds = parse(PAGES, "x")
    cat = {k: {"name": m.name, "key": k, "forms": m.forms, "lists": sorted(m.lists), "pages": sorted(m.pages)} for k, m in meds.items()}
    neml = {"children-1st-2020": {"source": "children", "catalogue": cat}, "adult-8th-2024": {"source": "adults", "catalogue": cat}}
    a = medicine_availability(["Amoxicillin"], neml, child=True)
    assert len(a) == 1 and a[0]["source"].startswith("children") and "national children's list" in a[0]["lists"]
