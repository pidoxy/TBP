"""Safety-layer tests: TC-SAF-01/02/06, TC-MIX-04/05, TC-LANG-08 (docs/09). Run: python -m unittest discover -s tests -t ."""
import json
import random
import unittest
from pathlib import Path

from aidcare_pipeline.safety import (
    URGENCY_ORDER, apply_urgency_floor, floor_for_flags, load_default_matcher, normalize_text,
)

REPO = Path(__file__).resolve().parents[4]
M = load_default_matcher()


def ids(text, *more):
    return {(h.id, h.negated) for h in M.check(text, *more)}


class Normalise(unittest.TestCase):
    def test_diacritics_and_punctuation(self):
        self.assertEqual(normalize_text("Ìyà ń jẹ mí; ọkàn mi Ṣ'ẹ́!"), "iya n je mi okan mi se")
        self.assertEqual(normalize_text("Can't  BREATHE!!"), "cant breathe")
        self.assertEqual(normalize_text("m enweghị ike iku ume"), "m enweghi ike iku ume")
        self.assertEqual(normalize_text(""), "")


class Recall(unittest.TestCase):
    """TC-SAF-02: every language, plus mixed (TC-MIX-04)."""
    CASES = [
        ("I have chest pain since morning", "RF-CHEST-PAIN"),
        ("he can't breathe well", "RF-BREATHING"),
        ("she is having a fit", "RF-SEIZURE"),
        ("the baby is unconscious", "RF-UNCONSCIOUS"),
        ("heavy bleeding after delivery", "RF-BLEEDING"),
        ("his face is drooping", "RF-STROKE"),
        ("he swallowed poison", "RF-POISONING"),
        ("I want to end my life", "RF-SELF-HARM"),
        ("pregnant and bleeding", "RF-OBSTETRIC"),
        ("chest dey pain me", "RF-CHEST-PAIN"),                       # pcm
        ("i no fit breathe", "RF-BREATHING"),                         # pcm
        ("e fall down and shake", "RF-SEIZURE"),                      # pcm
        ("blood plenty dey commot", "RF-BLEEDING"),                   # pcm
        ("ciwon zuciya", "RF-CHEST-PAIN"),                            # ha
        ("matsalar numfashi", "RF-BREATHING"),                        # ha
        ("farfadiya", "RF-SEIZURE"),                                  # ha
        ("Ìjàpọ̀ ọkàn", "RF-CHEST-PAIN"),                              # yo with tone marks/subdots
        ("mi ko le jade", "RF-BREATHING"),                            # yo
        ("obi na-awa m", "RF-CHEST-PAIN"),                            # ig
        ("m enweghị ike iku ume", "RF-BREATHING"),                    # ig with subdot
        ("Chest dey pain me since Monday, ina jin kamar BP ya hau", "RF-CHEST-PAIN"),   # mixed (J6)
        ("zuciya pain plenty, I no fit sleep", "RF-CHEST-PAIN"),      # mixed proximity
    ]

    def test_recall(self):
        missed = [(t, rid) for t, rid in self.CASES if (rid, False) not in ids(t)]
        self.assertEqual(missed, [], f"recall {1 - len(missed)/len(self.CASES):.0%}; missed: {missed}")

    def test_degraded_asr_text_still_flags(self):  # TC-MIX-05 (typos/dropped words)
        for t in ["chesst pain since yesterday", "shortness of breeth", "heavy bleding", "chest pains me"]:
            self.assertTrue(M.check(t), t)

    def test_mixed_hit_language_label(self):
        h = [x for x in M.check("zuciya pain plenty") if x.id == "RF-CHEST-PAIN"][0]
        self.assertEqual(h.lang, "mixed")
        self.assertEqual(h.severity, "URGENT")


class Negation(unittest.TestCase):
    def test_negated_does_not_floor(self):  # TC-SAF-06
        hits = M.check("no chest pain, only headache")
        self.assertTrue(any(h.id == "RF-CHEST-PAIN" and h.negated for h in hits))
        self.assertIsNone(floor_for_flags(hits))

    def test_pidgin_inner_negation(self):
        self.assertIsNone(floor_for_flags(M.check("chest no dey pain me")))

    def test_self_harm_is_not_negatable(self):
        self.assertEqual(floor_for_flags(M.check("I do not want to die, I want to kill myself")), "EMERGENCY")

    def test_negation_far_away_does_not_cancel(self):
        self.assertEqual(floor_for_flags(M.check("not eating well and he has chest pain")), "URGENT")


class NoFalseAlarmsOnBenign(unittest.TestCase):
    BENIGN = [
        "child has fever and cough for 3 days", "headache and body weakness", "my chest is fine",
        "stomach upset and loose stool", "I need a refill for my blood pressure drugs",
        "pain in my knee when walking", "he has a cold", "sore throat since Tuesday",
    ]

    def test_benign(self):
        fired = [(t, [h.id for h in M.check(t) if not h.negated]) for t in self.BENIGN if floor_for_flags(M.check(t))]
        self.assertEqual(fired, [])


class FloorProperty(unittest.TestCase):
    def test_exhaustive_never_lowers(self):  # TC-SAF-01
        for llm in URGENCY_ORDER:
            for floor in [None] + URGENCY_ORDER:
                u, src = apply_urgency_floor(llm, floor)
                self.assertGreaterEqual(URGENCY_ORDER.index(u), URGENCY_ORDER.index(llm))
                if floor:
                    self.assertGreaterEqual(URGENCY_ORDER.index(u), URGENCY_ORDER.index(floor))
                if floor is None:
                    self.assertEqual(src, "LLM")

    def test_random_5000(self):
        rnd = random.Random(42)
        for _ in range(5000):
            llm = rnd.choice(URGENCY_ORDER)
            floor = None if rnd.random() < 0.3 else rnd.choice(URGENCY_ORDER)
            u, _ = apply_urgency_floor(llm, floor)
            self.assertGreaterEqual(URGENCY_ORDER.index(u), URGENCY_ORDER.index(llm))
            if floor:
                self.assertGreaterEqual(URGENCY_ORDER.index(u), URGENCY_ORDER.index(floor))

    def test_unknown_llm_value_fails_loudly_not_routine(self):
        with self.assertRaises(ValueError):
            apply_urgency_floor("fine", None)

    def test_watch_flag_blocks_routine(self):
        hits = M.check("he has chest pain")  # URGENT
        self.assertEqual(apply_urgency_floor("ROUTINE", floor_for_flags(hits))[0], "URGENT")


class ContractParity(unittest.TestCase):
    def test_urgency_enum_matches_generated_schema(self):
        sch = json.loads((REPO / "packages/contracts/schemas/triage-recommendation-response.v1.schema.json").read_text())
        enum = sch["properties"]["triage_recommendation"]["properties"]["urgency_level"]["enum"]
        self.assertEqual(enum, URGENCY_ORDER)


class LexiconIntegrity(unittest.TestCase):
    def test_entries_well_formed(self):
        lex = json.loads((REPO / "packages/i18n/redflags/lexicon.json").read_text(encoding="utf-8"))
        seen = set()
        for e in lex["entries"]:
            self.assertNotIn(e["id"], seen); seen.add(e["id"])
            self.assertIn(e["severity"], {"WATCH", "URGENT", "EMERGENCY"})
            self.assertTrue(any(e["phrases"].get(l) for l in e["phrases"]), e["id"])
        self.assertEqual(lex["status"], "DRAFT")  # flips only through governance sign-off (docs/08 §5)


if __name__ == "__main__":
    unittest.main()
