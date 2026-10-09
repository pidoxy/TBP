import json
import tempfile
import unittest
from pathlib import Path

from verify_sources import digest_paths, verify, main

REPO = Path(__file__).resolve().parents[2]


def src(**kw):
    base = {"id": "S1", "title": "t", "kind": "guideline", "publisher": "p", "status": "in-repo", "use": "production", "role": [], "paths": ["a.json"], "licence": "x", "permission": "VERIFIED"}
    base.update(kw); return base


class Verify(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(); self.root = Path(self.tmp.name)
        (self.root / "a.json").write_text("{}")
    def tearDown(self): self.tmp.cleanup()

    def test_ok_when_verified_and_checksum_matches(self):
        reg = {"sources": [src(sha256=digest_paths(self.root, ["a.json"]))]}
        e, w, _ = verify(reg, self.root, "production"); self.assertEqual((e, w), ([], []))

    def test_checksum_change_is_an_error(self):
        reg = {"sources": [src(sha256="0" * 64)]}
        self.assertTrue(any("checksum changed" in x for x in verify(reg, self.root)[0]))

    def test_missing_path_and_missing_fields(self):
        self.assertTrue(any("path missing" in x for x in verify({"sources": [src(paths=["nope.json"])]}, self.root)[0]))
        bad = src(); del bad["licence"]
        self.assertTrue(any("missing fields" in x for x in verify({"sources": [bad]}, self.root)[0]))

    def test_unverified_production_source_warns_in_dev_and_fails_in_production(self):
        reg = {"sources": [src(permission="UNVERIFIED")]}
        e, w, _ = verify(reg, self.root, "dev");        self.assertEqual(e, []); self.assertTrue(w)
        e, w, _ = verify(reg, self.root, "production"); self.assertTrue(any("permission=UNVERIFIED" in x for x in e))

    def test_not_permitted_production_source_blocks_release_but_not_dev(self):
        reg = {"sources": [src(permission="NOT_PERMITTED")]}
        self.assertEqual(verify(reg, self.root, "dev")[0], [])
        self.assertTrue(any("NOT_PERMITTED" in x for x in verify(reg, self.root, "production")[0]))

    def test_planned_sources_do_not_block_but_are_counted(self):
        reg = {"sources": [src(status="planned", paths=[], permission="UNVERIFIED")]}
        e, _, s = verify(reg, self.root, "production"); self.assertEqual(e, []); self.assertEqual(s["planned"], 1)

    def test_duplicate_ids_rejected(self):
        self.assertTrue(any("duplicate" in x for x in verify({"sources": [src(), src()]}, self.root)[0]))

    def test_directory_digest_changes_when_a_file_changes(self):
        (self.root / "d").mkdir(); (self.root / "d" / "x.txt").write_text("1")
        a = digest_paths(self.root, ["d"]); (self.root / "d" / "x.txt").write_text("2")
        self.assertNotEqual(a, digest_paths(self.root, ["d"]))


class RealRegister(unittest.TestCase):
    """TC-KB-05: the committed register is well-formed and its checksums match the files on disk."""
    def test_committed_register_is_consistent(self):
        reg = json.loads((REPO / "data/knowledge/sources.json").read_text(encoding="utf-8"))
        errors, _, _ = verify(reg, REPO, "dev")
        self.assertEqual(errors, [])

    def test_known_blockers_are_flagged_for_production(self):
        """Documents the current truth: production profile must fail until permissions are recorded (HZ-23)."""
        reg = json.loads((REPO / "data/knowledge/sources.json").read_text(encoding="utf-8"))
        errors, _, _ = verify(reg, REPO, "production")
        joined = " ".join(errors)
        self.assertIn("KB-OHCM-EXTRACT", joined); self.assertIn("KB-NSO-CHEW", joined)


if __name__ == "__main__":
    unittest.main()
