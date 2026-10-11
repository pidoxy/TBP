"""The Lagos Life Community Health Centre case bank (packages/i18n/chc/cases.json) must agree with the real safety layer.

* Every "Act now" case raises an urgent red flag from what the patient says, in English and Pidgin.
* No "Health centre" or "Home care" case raises an urgent flag in ANY language (a false alarm would teach the wrong lesson).
* Hausa / Yoruba / Igbo statements the deterministic layer cannot read yet are listed in KNOWN_GAPS: the live app catches them through
  the model's English extraction, and they are on the native-speaker review list. The list is a ratchet: a new miss fails, and a gap
  that closes must be removed from the list."""
import json
import unittest
from pathlib import Path

from aidcare_pipeline.safety import floor_for_flags
from tests.safety.test_rules import LAYER

CASES = json.loads((Path(__file__).resolve().parents[4] / "packages/i18n/chc/cases.json").read_text())["cases"]
URGENT = {"URGENT", "EMERGENCY"}
KNOWN_GAPS = {
    ("child-fever-vomits-all", "yo"), ("child-fever-vomits-all", "ig"),
    ("stroke-one-side", "yo"), ("stroke-one-side", "ig"),
    ("fever-stiff-neck", "ha"), ("fever-stiff-neck", "yo"), ("fever-stiff-neck", "ig"),
    ("head-injury-ear-bleeding", "yo"),
    ("child-convulsion-fever", "yo"),
    ("pregnancy-severe-preeclampsia", "ha"), ("pregnancy-severe-preeclampsia", "yo"), ("pregnancy-severe-preeclampsia", "ig"),
    ("pregnancy-bleeding", "ig"),
}


def urgent(case: dict, lang: str) -> bool:
    p = case["patient"]
    hits = [h for h in LAYER.check(case["statement"][lang], age_years=p["age_years"], age_months=p.get("age_months")) if not h.negated]
    return bool(hits) and floor_for_flags(hits) in URGENT


class ChcCaseBank(unittest.TestCase):
    def test_every_case_cites_a_standing_order_row(self):
        for c in CASES:
            self.assertTrue(c["nso"]["section"].startswith("§") and c["nso"]["row"] and c["nso"]["page"], c["id"])
            self.assertNotRegex(c["does"] + c["learn"], r"\d+\s?(mg|ml|mls|g)\b", f"{c['id']}: no doses in the game")

    def test_act_now_cases_raise_an_urgent_flag(self):
        for c in (c for c in CASES if c["outcome"] == "ACT_NOW"):
            for lang in ("en", "pcm", "ha", "yo", "ig"):
                if (c["id"], lang) in KNOWN_GAPS:
                    continue
                with self.subTest(case=c["id"], lang=lang):
                    self.assertTrue(urgent(c, lang), f"{c['id']} [{lang}] did not raise an urgent flag: {c['statement'][lang]}")

    def test_known_gaps_are_still_gaps(self):
        closed = sorted(k for k in KNOWN_GAPS if urgent(next(c for c in CASES if c["id"] == k[0]), k[1]))
        self.assertEqual(closed, [], f"these now raise the flag: remove them from KNOWN_GAPS {closed}")

    def test_no_false_alarms_in_any_language(self):
        for c in (c for c in CASES if c["outcome"] != "ACT_NOW"):
            for lang in ("en", "pcm", "ha", "yo", "ig"):
                with self.subTest(case=c["id"], lang=lang):
                    self.assertFalse(urgent(c, lang), f"{c['id']} [{lang}] raised an urgent flag: {c['statement'][lang]}")


if __name__ == "__main__":
    unittest.main()
