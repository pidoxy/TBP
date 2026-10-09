#!/usr/bin/env python3
"""Verify the knowledge/training source register (FR-KB-06, HZ-23, TC-KB-05). Stdlib only.

  python scripts/knowledge/verify_sources.py                    # dev profile: structure, files, checksums; warns on unverified licences
  python scripts/knowledge/verify_sources.py --profile production   # release gate: also FAILS if any in-repo source with use=production is not VERIFIED
  python scripts/knowledge/verify_sources.py --update           # (re)write sha256 for in-repo sources
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path

REQUIRED = ["id", "title", "kind", "publisher", "status", "use", "role", "paths", "licence", "permission"]
STATUS = {"in-repo", "local-only", "planned", "excluded"}   # local-only: derived extract kept out of git (data/knowledge/raw); checksum verified when present
USE = {"production", "evaluation", "reference", "none"}
PERMISSION = {"VERIFIED", "UNVERIFIED", "NOT_PERMITTED", "N/A"}


def digest_paths(root: Path, paths: list[str]) -> str | None:
    h = hashlib.sha256()
    files: list[Path] = []
    for p in sorted(paths):
        fp = root / p
        if not fp.exists():
            return None
        files += sorted(x for x in fp.rglob("*") if x.is_file()) if fp.is_dir() else [fp]
    for f in files:
        h.update(str(f.relative_to(root)).encode()); h.update(b"\0")
        with open(f, "rb") as fh:
            for chunk in iter(lambda: fh.read(1 << 20), b""):
                h.update(chunk)
        h.update(b"\0")
    return h.hexdigest()


def verify(register: dict, root: Path, profile: str = "dev", update: bool = False) -> tuple[list[str], list[str], dict]:
    errors: list[str] = []; warnings: list[str] = []
    seen: set[str] = set()
    for s in register.get("sources", []):
        sid = s.get("id", "<missing id>")
        miss = [k for k in REQUIRED if k not in s]
        if miss: errors.append(f"{sid}: missing fields {miss}"); continue
        if sid in seen: errors.append(f"{sid}: duplicate id")
        seen.add(sid)
        if s["status"] not in STATUS: errors.append(f"{sid}: bad status {s['status']!r}")
        if s["use"] not in USE: errors.append(f"{sid}: bad use {s['use']!r}")
        if s["permission"] not in PERMISSION: errors.append(f"{sid}: bad permission {s['permission']!r}")
        if s["status"] == "in-repo":
            if not s["paths"]: errors.append(f"{sid}: in-repo source has no paths"); continue
            d = digest_paths(root, s["paths"])
            if d is None: errors.append(f"{sid}: path missing: {s['paths']}"); continue
            if update: s["sha256"] = d
            elif s.get("sha256") and s["sha256"] != d: errors.append(f"{sid}: checksum changed (re-verify provenance, then run --update)")
            elif not s.get("sha256"): warnings.append(f"{sid}: no checksum recorded (run --update)")
        elif s["status"] == "local-only":
            d = digest_paths(root, s["paths"]) if s["paths"] else None
            if d is None: warnings.append(f"{sid}: local-only extract not present on this machine (KB falls back to the summary index)")
            elif update: s["sha256"] = d
            elif s.get("sha256") and s["sha256"] != d: errors.append(f"{sid}: checksum changed (re-extract and run --update)")
        elif s["paths"]:
            warnings.append(f"{sid}: status {s['status']} but paths listed")
        prod_in_repo = s["use"] == "production" and s["status"] in ("in-repo", "local-only")
        if prod_in_repo and s["permission"] != "VERIFIED":
            msg = f"{sid}: in-repo and use=production but permission={s['permission']} — {s.get('action', 'record permission')}"
            (errors if profile == "production" else warnings).append(msg)
        if s["permission"] == "NOT_PERMITTED" and s["use"] == "production":
            msg = f"{sid}: NOT_PERMITTED but use=production — remove from the production index (HZ-23)"
            (errors if profile == "production" else warnings).append(msg)
    summary = {
        "total": len(seen),
        "in_repo": sum(1 for s in register["sources"] if s.get("status") == "in-repo"),
        "local_only": sum(1 for s in register["sources"] if s.get("status") == "local-only"),
        "planned": sum(1 for s in register["sources"] if s.get("status") == "planned"),
        "production_verified": sum(1 for s in register["sources"] if s.get("use") == "production" and s.get("permission") == "VERIFIED"),
        "production_total": sum(1 for s in register["sources"] if s.get("use") == "production"),
    }
    return errors, warnings, summary


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--register", default="data/knowledge/sources.json")
    ap.add_argument("--root", default=".")
    ap.add_argument("--profile", choices=["dev", "production"], default="dev")
    ap.add_argument("--update", action="store_true")
    a = ap.parse_args(argv)
    root = Path(a.root).resolve(); reg_path = root / a.register
    reg = json.loads(reg_path.read_text(encoding="utf-8"))
    errors, warnings, summary = verify(reg, root, a.profile, a.update)
    if a.update and not errors:
        reg_path.write_text(json.dumps(reg, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    for w in warnings: print(f"WARN  {w}")
    for e in errors: print(f"ERROR {e}")
    print(f"[{a.profile}] {summary['total']} sources ({summary['in_repo']} in repo, {summary['planned']} planned); "
          f"production sources verified: {summary['production_verified']}/{summary['production_total']}")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
