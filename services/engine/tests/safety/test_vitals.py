import unittest

from aidcare_pipeline.safety.vitals import blood_pressures, vitals_hits


def ids(*t):
    return [h.id for h in vitals_hits(list(t))]


class Vitals(unittest.TestCase):
    def test_parses_only_real_bp_readings(self):
        self.assertEqual(blood_pressures("BP 165/112 today"), [(165, 112)])
        self.assertEqual(blood_pressures("blood pressure 150 over 95"), [(150, 95)])
        self.assertEqual(blood_pressures("140/90 mmHg"), [(140, 90)])
        self.assertEqual(blood_pressures("take 1/2 tablet on 12/10"), [])          # fractions and dates are not BP
        self.assertEqual(blood_pressures("BP 90/120"), [])                         # diastolic above systolic: implausible, ignored
        self.assertEqual(blood_pressures("BP 400/90"), [])

    def test_pregnancy_thresholds(self):
        self.assertEqual(ids("28 weeks pregnant, BP 165/112, headache"), ["RF-BP-SEVERE-PREGNANCY"])
        self.assertEqual(ids("pregnant woman, bp 145/92"), ["RF-BP-RAISED-PREGNANCY"])
        self.assertEqual(ids("pregnant, BP 120/80"), [])
        self.assertEqual(ids("she dey carry belle, BP 150/100"), ["RF-BP-RAISED-PREGNANCY"])

    def test_non_pregnant_thresholds(self):
        self.assertEqual(ids("BP 165/112"), [])                                    # high, but not an emergency outside pregnancy
        self.assertEqual(ids("BP 190/125, headache"), ["RF-BP-SEVERE"])

    def test_severity_maps_to_floor(self):
        from aidcare_pipeline.safety import floor_for_flags
        self.assertEqual(floor_for_flags(vitals_hits(["pregnant BP 170/115"])), "URGENT")
        self.assertEqual(floor_for_flags(vitals_hits(["pregnant BP 145/95"])), "REFER")


if __name__ == "__main__":
    unittest.main()
