"""BP rules must match the National Standing Orders for CHEWs (2024) table rows exactly; each case names the row it checks."""
import unittest

from aidcare_pipeline.safety import floor_for_flags
from aidcare_pipeline.safety.vitals import SOURCES, blood_pressures, vitals_hits


def ids(*t):
    return [h.id for h in vitals_hits(list(t))]


class Parsing(unittest.TestCase):
    def test_parses_only_real_bp_readings(self):
        self.assertEqual(blood_pressures("BP 165/112 today"), [(165, 112)])
        self.assertEqual(blood_pressures("blood pressure 150 over 95"), [(150, 95)])
        self.assertEqual(blood_pressures("140/90 mmHg"), [(140, 90)])
        self.assertEqual(blood_pressures("take 1/2 tablet on 12/10"), [])
        self.assertEqual(blood_pressures("BP 90/120"), [])
        self.assertEqual(blood_pressures("BP 400/90"), [])


class Pregnancy(unittest.TestCase):
    def test_6_1_row_v(self):           # headache/visual/epigastric/vomiting + GA>20w + BP>160/110 -> severe
        self.assertEqual(ids("28 weeks pregnant, severe headache, BP 165/112"), ["RF-BP-SEVERE-PREECLAMPSIA"])
        self.assertEqual(ids("pregnant, blurred vision, BP 150/115"), ["RF-BP-SEVERE-PREECLAMPSIA"])
        self.assertEqual(floor_for_flags(vitals_hits(["pregnant, headache, BP 170/115"])), "URGENT")

    def test_6_1_row_viii(self):        # headache/puffiness/oedema + GA>20w + BP>140/90 -> moderate to severe -> REFER
        self.assertEqual(ids("pregnant, headache, BP 160/110"), ["RF-BP-PREECLAMPSIA"])       # not > 160/110: row VIII, not V
        self.assertEqual(ids("pregnant woman with swollen face, bp 145/92"), ["RF-BP-PREECLAMPSIA"])
        self.assertEqual(floor_for_flags(vitals_hits(["pregnant, headache, BP 145/95"])), "REFER")

    def test_no_row_matches_without_the_rows_symptoms(self):
        self.assertEqual(ids("28 weeks pregnant, BP 165/112"), [])          # neither row V nor VIII symptoms stated
        self.assertEqual(ids("pregnant, headache, BP 140/90"), [])          # "> 140/90" is strict

    def test_twenty_weeks_or_less_uses_the_general_rows(self):
        self.assertEqual(ids("16 weeks pregnant, headache, BP 150/95"), [])
        self.assertEqual(ids("16 weeks pregnant, headache, BP 170/105"), ["RF-BP-SEVERE-HYPERTENSION"])

    def test_pregnancy_said_in_local_languages(self):
        self.assertEqual(ids("ina da ciki 30 weeks, severe headache, BP 168/112"), ["RF-BP-SEVERE-PREECLAMPSIA"])
        self.assertEqual(ids("mo loyun, ori n fo mi, BP 165/112"), ["RF-BP-SEVERE-PREECLAMPSIA"])

    def test_6_3_postpartum_eclampsia(self):
        self.assertEqual(ids("delivered 3 days ago, now severe headache, BP 150/95"), ["RF-BP-POSTPARTUM-ECLAMPSIA"])


class General(unittest.TestCase):
    def test_5_23_row_iii(self):        # headache and/or dizziness + BP > 160/100 -> severe
        self.assertEqual(ids("headache, BP 165/104"), ["RF-BP-SEVERE-HYPERTENSION"])
        self.assertEqual(ids("feeling dizzy, BP 170/90"), ["RF-BP-SEVERE-HYPERTENSION"])
        self.assertEqual(ids("BP 190/125"), [])                             # no symptom: no standing-order row

    def test_5_8_row_i(self):           # chest pain with nausea/breathing/vomiting/radiation + BP > 180/110
        self.assertEqual(ids("chest pain going to the left arm, BP 185/100"), ["RF-BP-CHEST-PAIN"])

    def test_5_9_row_iii_is_moderate_and_sets_no_floor(self):
        self.assertEqual(ids("headache for 3 days, BP 145/92"), [])

    def test_every_rule_names_its_row(self):
        for rid, src in SOURCES.items():
            self.assertIn("National Standing Orders", src); self.assertIn("row", src)


if __name__ == "__main__":
    unittest.main()
