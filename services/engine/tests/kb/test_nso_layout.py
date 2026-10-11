"""Table-aware standing-order parsing (kb/nso_layout.py) on a synthetic page pair that has the real layout's hazards:
centred headers, a continuation page with a different margin and no header, a rotated 'SECTION SIX' sidebar,
a word hyphenated across lines, and a numbered list that is not a table row."""
from aidcare_pipeline.kb.nso_layout import dehyphenate, parse

P1 = """
              PAGE 312      NATIONAL STANDING ORDERS FOR COMMUNITY HEALTH EXTENSION WORKERS
                     6.1 PRENATAL CARE
                      FINDING ON HISTORY                    FINDINGS ON                      CLINICAL                          ACTION
                                                            EXAMINATION                     JUDGEMENT
                     V. Headache, visual distur-      * Gestational age>20weeks       Severe condition Suspect     1. Set up IV infusion
                     bance, vomiting                  * BP > 160/110mmHg              severe pre-eclampsia         2. Refer immediately
                                                      * Protein 3 + in urine
                     VIII. Headache, puffiness        * BP > 140/90mmHg               Moderate to severe           1. Advice on danger
                     of the face                      * Protein 2 + in urine          condition                    signs of eclampsia
"""
P2 = """
NATIONAL STANDING ORDERS FOR COMMUNITY HEALTH EXTENSION WORKERS                                              PAGE 313
SECTION SIX
XI Headache pedal oedema         Protein 1+ in urine, with or     Severe condition Suspect    1. Advice on adequate bed rest
                                 without pitting oedema           mild pre-eclampsia          2. Review in 3 days
XII. Heartburn                   No other findings                Mild condition              1. Avoid spicy food
                                                                  (suspect reflux)            2. Review in 5 days
"""


def rows():
    r, _ = parse([P1, P2]); return {x.label: x for x in r}


def test_each_row_keeps_its_own_columns():
    r = rows()
    assert r["V"].text(0).startswith("V. Headache, visual disturbance, vomiting")          # hyphenated word rejoined
    assert "BP > 160/110mmHg" in r["V"].text(1) and "Protein 3 +" in r["V"].text(1)
    assert r["V"].text(2) == "Severe condition Suspect severe pre-eclampsia"
    assert r["V"].text(3).startswith("1. Set up IV infusion") and "Refer immediately" in r["V"].text(3)
    assert "140/90" in r["VIII"].text(1) and "160/110" not in r["VIII"].text(1)            # nothing leaks between rows
    assert r["VIII"].text(2) == "Moderate to severe condition"
    assert all(x.section == "6.1" and x.title == "PRENATAL CARE" for x in r.values())


def test_continuation_page_without_header_and_different_margin():
    r = rows()
    assert r["XI"].page == 2 and r["XI"].text(2) == "Severe condition Suspect mild pre-eclampsia"
    assert r["XI"].text(3).startswith("1. Advice on adequate bed rest")
    assert r["XII"].text(2) == "Mild condition (suspect reflux)" and "SECTION SIX" not in " ".join(r["XII"].raw)
    assert all(x.structured for x in r.values())


def test_dehyphenate_only_joins_line_break_hyphens():
    assert dehyphenate("Nau- sea and distur- bance") == "Nausea and disturbance"
    assert dehyphenate("Dextrose-Water") == "Dextrose-Water"
