"""Mixed-language red-flag recall regression (FR-MIX-04, WP-43). Labels are engineer-authored (DRAFT) — they guard against regressions;
they do NOT prove clinical recall. Before this was tuned, fresh unseen sets scored 0.58 and 0.56: see docs/10 and eval/mixed/README.md."""
import importlib.util
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
_spec = importlib.util.spec_from_file_location("eval_mixed_run", ROOT / "eval" / "mixed" / "run.py")   # by path: eval/retrieval/run.py has the same module name
_mod = importlib.util.module_from_spec(_spec); _spec.loader.exec_module(_mod)  # type: ignore[union-attr]
evaluate = _mod.evaluate


class MixedRecall(unittest.TestCase):
    def test_floors(self):
        for name in ("gold", "heldout", "heldout2"):
            r = evaluate(ROOT / "eval" / "mixed" / f"{name}.jsonl")
            self.assertGreaterEqual(r["recall"], 0.95, f"{name}: recall {r['recall']:.2f}, misses {r['misses']}")
            self.assertEqual(r["false_alarms"], [], f"{name}: negated/benign text raised a flag")

    def test_every_flag_has_a_code_switched_example(self):
        r = evaluate(ROOT / "eval" / "mixed" / "gold.jsonl")
        self.assertEqual(set(r["per_flag"]), {"RF-BREATHING", "RF-CHEST-PAIN", "RF-SEIZURE", "RF-UNCONSCIOUS", "RF-BLEEDING", "RF-STROKE", "RF-POISONING", "RF-SELF-HARM", "RF-OBSTETRIC"})


if __name__ == "__main__":
    unittest.main()
