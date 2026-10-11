"""Combination rules (age/context floors). Labels are engineer-authored DRAFT; they guard behaviour, not clinical truth."""
import json
import unittest
from pathlib import Path

from aidcare_pipeline.safety import RedFlagMatcher, RuleEngine, SafetyLayer, floor_for_flags

ROOT = Path(__file__).resolve().parents[4] / "packages/i18n/redflags"
LEX = json.loads((ROOT / "lexicon.json").read_text(encoding="utf-8"))
LAYER = SafetyLayer(RedFlagMatcher(LEX), RuleEngine.load(ROOT / "rules.json", LEX["negators"]))
INF, TODDLER, ADULT = 1, 36, 34 * 12   # ages in MONTHS: one month, three years, thirty-four years


def floor(text, age=None):
    return floor_for_flags(LAYER.check(text, age_months=age))


def ids(text, age=None):
    return {h.id for h in LAYER.check(text, age_months=age) if not h.negated}


class Rules(unittest.TestCase):
    def test_every_rule_is_well_formed(self):
        spec = json.loads((ROOT / "rules.json").read_text(encoding="utf-8")); seen = set()
        for r in spec["entries"]:
            self.assertNotIn(r["id"], seen); seen.add(r["id"]); self.assertTrue(r["id"].startswith("RF-"))
            self.assertIn(r["floor"], ("REFER", "URGENT", "EMERGENCY")); self.assertTrue(r["source"]); self.assertTrue(r["groups"])
            for g in r["groups"]:
                for sign in (g["signs"] if "signs" in g else [g]):
                    self.assertTrue(sign.get("en"), f"{r['id']}: every group/sign needs English phrases")
            # medical provenance: standing-order rules cite a section; safety nets say so and are never presented as standing orders
            self.assertIn(r.get("basis"), ("nso", "safety-net"), r["id"])
            if r["basis"] == "nso":
                self.assertIn("National Standing Orders", r["source"]); self.assertIn("§", r["source"])
            else:
                self.assertIn("SAFETY NET", r["source"]); self.assertIn("not a standing-order row", r["source"])

    def test_every_lexicon_flag_cites_the_standing_orders(self):
        lex = json.loads((ROOT / "lexicon.json").read_text(encoding="utf-8"))
        for e in lex["entries"]:
            self.assertIn("National Standing Orders", e.get("source", ""), e["id"]); self.assertIn("§", e["source"], e["id"])

    def test_fever_alone_is_not_urgent_but_fever_in_a_young_infant_is(self):
        self.assertIsNone(floor("she has fever since yesterday", ADULT))
        self.assertEqual(floor("he has fever since yesterday", INF), "URGENT")
        self.assertIn("RF-YOUNG-INFANT-ILLNESS", ids("baby is not feeding well", INF))

    def test_age_limited_rules_need_a_known_age_and_do_not_fire_outside_the_range(self):
        self.assertNotIn("RF-YOUNG-INFANT-ILLNESS", ids("baby has fever", None))          # unknown age is never guessed
        self.assertNotIn("RF-YOUNG-INFANT-ILLNESS", ids("baby has fever", 6))             # six months: not a young infant
        self.assertIn("RF-YOUNG-INFANT-ILLNESS", ids("baby has fever", 1))              # one month
        self.assertNotIn("RF-YOUNG-INFANT-ILLNESS", ids("baby has fever", 2))           # exactly two months is outside "under 2 months"
        yrs = {h.id for h in LAYER.check("baby has fever", age_years=0) if not h.negated}
        self.assertNotIn("RF-YOUNG-INFANT-ILLNESS", yrs)          # "0 whole years" spans 0-11 months: not enough to say under 2 months
        zero = {h.id for h in LAYER.check("vomits everything", age_years=0) if not h.negated}
        self.assertNotIn("RF-CHILD-DANGER-SIGN", zero)            # the standing-order row starts at 2 months: "0 years" may be younger
        self.assertIn("RF-CHILD-DANGER-SIGN-NO-FEVER", zero)      # the safety net covers every under-five

    def test_local_language_signs(self):
        # Yoruba: diarrhoea since yesterday, sunken eyes, cannot drink well, sleeping too much -> §2.6 row II severe dehydration
        self.assertIn("RF-CHILD-SEVERE-DEHYDRATION", ids("omo mi n gbuuru omi lati ana, oju re ti wo inu, ko le mu omi daradara, o n sun ju", TODDLER))
        self.assertIn("RF-CHILD-SEVERE-DEHYDRATION", ids("yaro yana gudawa, idanunsa sun shige, ba ya iya sha", TODDLER))
        self.assertIn("RF-PREGNANCY-WARNING-SIGN", ids("ina da ciki, severe headache since morning", ADULT))

    def test_negation_blocks_a_rule(self):
        self.assertIsNone(floor("baby has no fever and is feeding well", INF))
        self.assertNotIn("RF-FEVER-STIFF-NECK", ids("he has fever but no stiff neck"))

    def test_general_danger_signs_in_children_under_five(self):
        # §2.3 FEVER row I: fever + danger sign (standing order); without fever: the labelled WHO IMCI safety net.
        both = ids("fever and the child vomits everything", TODDLER)
        self.assertIn("RF-CHILD-DANGER-SIGN", both); self.assertNotIn("RF-CHILD-DANGER-SIGN-NO-FEVER", both)   # one flag, the standing-order one
        self.assertEqual(floor("the child vomits everything", TODDLER), "URGENT")
        self.assertEqual(ids("the child vomits everything", TODDLER) & {"RF-CHILD-DANGER-SIGN", "RF-CHILD-DANGER-SIGN-NO-FEVER"}, {"RF-CHILD-DANGER-SIGN-NO-FEVER"})
        self.assertIsNone(floor("the child vomits everything", 9 * 12))                       # under-fives only
        self.assertEqual(floor("e no fit drink and e dey weak", TODDLER), "URGENT")
        # the severe-dehydration standing-order row already lists "not able to drink": one flag, the standing-order one
        dehy = ids("diarrhoea since yesterday, sunken eyes, unable to drink, lethargic", TODDLER)
        self.assertIn("RF-CHILD-SEVERE-DEHYDRATION", dehy); self.assertNotIn("RF-CHILD-DANGER-SIGN-NO-FEVER", dehy)

    def test_fever_with_stiff_neck_at_any_age_even_without_age(self):
        self.assertEqual(floor("fever and a stiff neck since morning"), "URGENT")
        self.assertEqual(floor("body dey hot and neck dey stiff", ADULT), "URGENT")

    def test_pregnancy_warning_signs(self):
        self.assertEqual(floor("she is pregnant and has a severe headache and blurred vision", ADULT), "URGENT")
        self.assertIsNone(floor("she is pregnant and feels fine, came for antenatal", ADULT))

    def test_malnutrition_and_head_injury_and_dehydration(self):
        self.assertEqual(floor("both feet are swollen and he is very thin", TODDLER), "URGENT")
        self.assertEqual(floor("he hit his head on the floor and now he is vomiting", 8 * 12), "URGENT")
        # §2.6 row II needs TWO or more severe signs; one sign alone is not a standing-order row.
        self.assertIsNone(floor("loose stool and sunken eyes", TODDLER))
        self.assertEqual(floor("watery stool, sunken eyes and he is very sleepy", TODDLER), "URGENT")
        self.assertIsNone(floor("watery stool, sunken eyes and he is very sleepy", ADULT))
        # §2.6 row III: 14 days or more with two or more signs of some dehydration
        self.assertEqual(floor("diarrhoea for two weeks, very thirsty and sunken eyes", TODDLER), "URGENT")
        self.assertIsNone(floor("diarrhoea for two days, very thirsty and sunken eyes", TODDLER))
        # §2.32 row II: diarrhoea and unable to pass urine
        self.assertEqual(floor("diarrhoea since yesterday and he has not passed urine", TODDLER), "URGENT")

    def test_rules_only_ever_raise(self):
        hit = [h for h in LAYER.check("baby has fever", age_months=INF) if h.id == "RF-YOUNG-INFANT-ILLNESS"][0]
        self.assertEqual(hit.severity, "URGENT"); self.assertFalse(hit.negated)

    def test_lexicon_behaviour_is_unchanged_by_the_layer(self):
        plain = RedFlagMatcher(LEX)
        for t in ["chest pain and cannot breathe", "no chest pain", "my pikin no fit breathe"]:
            self.assertEqual([h.id for h in plain.check(t)], [h.id for h in LAYER.check(t) if not h.id.startswith("RF-YOUNG") and h.category != "rule"])


if __name__ == "__main__":
    unittest.main()
