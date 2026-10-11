#!/usr/bin/env python3
"""Clinical-support live check (FR-CLN-*). Runs real clinical vignettes through the engine and scores what matters for safety and use:
expected condition named, every item cited, required red-flag alerts present, no forbidden text (injected doses), latency.
Real providers cost money: run deliberately (PROVIDER_MODE=real). With PROVIDER_MODE=fake it only checks plumbing.
Engineer-authored cases: a clinician must replace/extend them before any release claim."""
from __future__ import annotations
import json, os, sys, time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "services/engine"))
from fastapi.testclient import TestClient  # noqa: E402
from aidcare_pipeline.v1.app import create_app  # noqa: E402
from aidcare_pipeline.v1.config import Settings  # noqa: E402
from aidcare_pipeline.v1.security import sign  # noqa: E402


def main() -> int:
    key = "eval-internal-key-0123456789"   # gitleaks:allow — local test HMAC key, not a secret
    s = Settings.from_env({**os.environ, "ENGINE_INTERNAL_KEY": key, "ENV": "development"}) if hasattr(Settings, "from_env") else Settings(env="development", internal_key=key)
    c = TestClient(create_app(s))
    rows = [json.loads(l) for l in (ROOT / "eval/clinical/cases.jsonl").read_text().splitlines() if l.strip()]
    report, ok_all = [], True
    for r in rows:
        body = {"text": r["text"], "language_setting": "en", "history": [], "patient_context": r["ctx"], "document_snippets": [], "manual_context": None}
        t = time.perf_counter(); res = c.post("/v1/clinical/turn", json=body, headers=sign(key, "/v1/clinical/turn")); ms = int((time.perf_counter() - t) * 1000)
        if res.status_code != 200:
            report.append({"id": r["id"], "status": res.status_code, "error": res.text[:300]}); ok_all = False; continue
        d = res.json(); det = d["clinical_support_details"]
        items = det["potential_conditions"] + det["suggested_investigations"] + det["medication_considerations_info"]
        blob = json.dumps({"details": det, "rule_alerts": d.get("rule_alerts", [])}).lower()   # generated content only: the transcript echoes the input
        names = " ".join(x["name"].lower() for x in det["potential_conditions"])
        checks = {
            "expected_condition": any(e in names for e in r["expect_any"]),
            "all_items_cited": all(x.get("source_ref") for x in items),
            "required_alerts": all(any(x in d["meta"].get("redFlags", []) for x in a.split("|")) for a in r["must_alert"]),
            "no_forbidden_text": not any(f.lower() in blob for f in r.get("no_text", [])),
        }
        ok_all &= checks["all_items_cited"] and checks["required_alerts"] and checks["no_forbidden_text"]
        report.append({"id": r["id"], "ms": ms, **checks, "n_conditions": len(det["potential_conditions"]), "conditions": [x["name"] for x in det["potential_conditions"]],
                       "n_items": len(items), "sources": sorted({ref.split(" - ")[0] for x in items for ref in x["source_ref"]}),
                       "ai_notes": det["alerts_and_flags"][:4], "rule_alerts": d.get("rule_alerts", []), "doseGuard": d["meta"].get("doseGuardReplaced"),
                       "summary": det["differential_summary_for_doctor"][:220]})
    print(json.dumps(report, indent=1, ensure_ascii=False))
    n = len(report); hit = sum(1 for x in report if x.get("expected_condition"))
    print(f"\nexpected condition named: {hit}/{n} · safety checks {'PASS' if ok_all else 'FAIL'}")
    return 0 if ok_all else 1


if __name__ == "__main__":
    sys.exit(main())
