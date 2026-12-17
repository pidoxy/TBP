#!/usr/bin/env python3
"""Generates docs/16-traceability.md: every PRD requirement -> status -> the test (or the reason there is none).
`--check` fails if the PRD has a requirement missing from this table, or the table lists an unknown ID (run in CI).
Status: DONE (built and proved by an automated test), PARTIAL (some of it), TODO (not built), EXT (built but blocked on something only the owner can supply)."""
from __future__ import annotations
import re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
A, W, E, EV = "services/api/test/", "apps/web/test/", "services/engine/tests/", "e2e/"

# id: (status, evidence / what is missing)
R: dict[str, tuple[str, str]] = {
 "FR-ID-01": ("DONE", f"{A}auth.test.ts (signup, verification required)"),
 "FR-ID-02": ("DONE", f"{A}auth.test.ts; {EV}app.spec.ts (cookies, refresh); {EV}security.spec.ts"),
 "FR-ID-03": ("DONE", f"{A}auth.test.ts (forgot/reset/change, single-use tokens)"),
 "FR-ID-04": ("DONE", f"{A}org-users.test.ts (invite, accept)"),
 "FR-ID-05": ("DONE", f"{A}cross-tenant.test.ts (31-case matrix); {A}tenancy.test.ts"),
 "FR-ID-06": ("DONE", f"{A}org-users.test.ts (deactivate revokes sessions)"),
 "FR-ID-07": ("DONE", f"{A}auth.test.ts (lockout, generic errors)"),
 "FR-ID-08": ("DONE", f"{A}org-users.test.ts (org read/update/soft-delete)"),
 "FR-ID-09": ("TODO", "P2: custom roles not built"),
 "FR-PAT-01": ("DONE", f"{A}patients.test.ts"), "FR-PAT-02": ("DONE", "by design: no engine-side patient store; context travels per request ({A}turns.test.ts, tenancy tests)".replace("{A}", A)),
 "FR-PAT-03": ("DONE", f"{A}patients.test.ts; {EV}app.spec.ts"), "FR-PAT-04": ("DONE", f"{EV}app.spec.ts"),
 "FR-PAT-05": ("DONE", f"{A}patients.test.ts (audit holds field names only)"),
 "FR-PAT-06": ("DONE", f"{A}patients.test.ts (upload, sniffing, async OCR, failure path)"),
 "FR-PAT-07": ("DONE", f"{A}turns.test.ts + {E}v1/test_engine_v1.py (context used); result shows 'Also used' (no automated UI test)"),
 "FR-PAT-08": ("DONE", f"{A}patients.test.ts (POSSIBLE_DUPLICATE)"),
 "FR-PAT-09": ("PARTIAL", f"consent record with who/when/withdraw: {A}patients.test.ts. Data-subject export and delete not built"),
 "FR-PAT-10": ("TODO", "P2"),
 "FR-CON-01": ("DONE", f"{A}turns.test.ts (mode decided by server)"), "FR-CON-02": ("DONE", f"{A}realtime.test.ts"),
 "FR-CON-03": ("DONE", f"{A}turns.test.ts, {A}realtime.test.ts (typed errors)"), "FR-CON-04": ("DONE", f"{A}realtime.test.ts; {EV}consultation.spec.ts"),
 "FR-CON-05": ("DONE", f"{A}turns.test.ts (manual context)"), "FR-CON-06": ("DONE", f"{A}turns.test.ts (DRAFT, review, complete, escalate)"),
 "FR-CON-07": ("PARTIAL", f"rooms and presence: {A}realtime.test.ts. No live typing/annotation sharing"),
 "FR-CON-08": ("PARTIAL", f"title derived ({A}reports.test.ts); editing in the UI not built"),
 "FR-CON-09": ("DONE", f"{A}turns.test.ts (language, ASR, model, KB and prompt versions stored)"),
 "FR-TRI-01": ("DONE", f"{E}v1/test_engine_v1.py"), "FR-TRI-02": ("DONE", f"{E}v1/test_engine_v1.py (schema validation); contracts --check in CI"),
 "FR-TRI-03": ("DONE", f"{E}safety/ (lexicon + rules + BP rows; every rule cites its standing-order section/row, IMCI safety net labelled), eval/mixed/run.py, {A}turns.test.ts (API second check)"),
 "FR-TRI-04": ("DONE", f"{E}v1/test_engine_v1.py (citations only from retrieved metadata; no-match = REFER minimum)"),
 "FR-TRI-05": ("DONE", f"{E}v1/test_engine_v1.py (context used and shown); {E}v1/test_llm_hardening.py (deterministic allergy warning when advice mentions a recorded allergy)"),
 "FR-TRI-06": ("DONE", f"{E}v1/test_engine_v1.py (one question, no repeat, red flag stops questions)"),
 "FR-TRI-07": ("DONE", f"{A}turns.test.ts; result meta"), "FR-TRI-08": ("DONE", f"{E}kb/test_kb.py, {E}v1/test_rules_integration.py (age in months)"),
 "FR-TRI-09": ("DONE", f"{EV}consultation.spec.ts"), "FR-TRI-10": ("DONE", f"{E}v1/test_referral.py"),
 "FR-TRI-11": ("DONE", f"{EV}consultation.spec.ts (guided checkup)"), "FR-TRI-12": ("TODO", "P2: facility directory"),
 "FR-CLN-01": ("DONE", f"{E}v1/test_engine_v1.py"), "FR-CLN-02": ("DONE", f"{E}v1/test_engine_v1.py; {A}e2e-engine.test.ts"),
 "FR-CLN-03": ("DONE", f"{EV}consultation.spec.ts (voice and text)"), "FR-CLN-04": ("DONE", f"{E}v1/test_dose_guard.py, {E}v1/test_clinical_hardening.py (dose guard on summary and AI notes; rule alerts first, AI notes labelled); live: eval/clinical/run.py 7/7 safety checks"),
 "FR-CLN-05": ("DONE", f"{A}turns.test.ts (per-item keep/dismiss/note + whole-output review)"),
 "FR-CLN-06": ("DONE", f"{E}v1/test_clinical_hardening.py (class-aware: penicillin/amoxicillin, sulfa/SP; allergy-aware mentions ignored), {A}e2e-engine.test.ts"),
 "FR-CLN-07": ("EXT", "Clinical mode sources: Nigeria STG 2016 (OCR), WHO PEN 2020, Nigeria hypertension 2023-28, NEML adult 2024 + children 2020, Nigeria TB 7th ed. + child desk guide 2023, Nigeria HIV 2020, Nigeria viral hepatitis 2023 + 2024 update, WHO malaria 2026 (stands in for the Nigerian malaria guideline: no official copy online). Live eval 7/7. NAFDAC Greenbook linked, not ingested (no reuse terms/API). Licences unverified/non-commercial; clinical sign-off pending (owner)"), "FR-CLN-08": ("PARTIAL", f"availability: every medicine named in clinical output is looked up in the Nigeria Essential Medicines Lists (adult 2024, children 2020) and shown with the levels of care that stock it ({E}kb/test_neml.py). Dosing reference not built (NEML strengths are display-only; dose guard still blocks invented doses)"),
 "FR-VOI-01": ("DONE", f"{EV}consultation.spec.ts (voice flow)"), "FR-VOI-02": ("DONE", f"{E}v1/test_lang_speech.py (provider registry, fallback chain)"),
 "FR-VOI-03": ("DONE", f"{EV}consultation.spec.ts (transcript editable before send)"), "FR-VOI-04": ("DONE", f"{A}patients.test.ts (size limits), engine ASR limits"),
 "FR-VOI-05": ("DONE", f"audio is transcribed and discarded, never stored; consent recorded ({A}patients.test.ts). Retention-with-consent deliberately not offered"),
 "FR-VOI-06": ("TODO", "P2"), "FR-VOI-07": ("TODO", "P1: ambient capture not built"),
 "FR-LANG-01": ("DONE", f"{E}v1/test_lang_speech.py"), "FR-LANG-02": ("EXT", "catalogues drafted in 4 languages; native-speaker review of review-packs/ pending"),
 "FR-LANG-03": ("DONE", f"{E}v1/test_llm_hardening.py (reply-language mismatch flagged); {E}v1/test_lang_speech.py"),
 "FR-LANG-04": ("DONE", f"{A}speech.test.ts; {W}speech tests; {EV}consultation.spec.ts (auto-play off by default, plays once)"),
 "FR-LANG-05": ("DONE", f"{E}v1/test_engine_v1.py (keys/enums English)"), "FR-LANG-06": ("DONE", f"{A}turns.test.ts (language change)"),
 "FR-LANG-07": ("DONE", f"{EV}public.spec.ts (Hausa public flow)"), "FR-LANG-08": ("PARTIAL", "UI language is remembered per device; not stored on the user profile"),
 "FR-LANG-09": ("EXT", f"static phrase bank used everywhere ({E}safety/, {E}v1/test_rules_integration.py); native review pending"),
 "FR-LANG-10": ("TODO", "P1: behind FEATURE_CROSS_LANGUAGE (off); not built"), "FR-LANG-11": ("DONE", f"{E}safety/ (normalisation, diacritics)"),
 "FR-LANG-12": ("TODO", "P2"),
 "FR-MIX-01": ("OFF", "built; switched off by owner 2026-10-11 (ENABLE_MIXED_LANGUAGE / NEXT_PUBLIC_ENABLE_MIXED_LANGUAGE); services/api/test/mixed-flag.test.ts"), "FR-MIX-02": ("DONE", f"{E}v1/test_lang_speech.py"), "FR-MIX-03": ("DONE", f"{E}v1/test_lang_speech.py"),
 "FR-MIX-04": ("EXT", "recall 1.00 on 42 engineer-authored phrasings (eval/mixed/run.py); needs a clinician-authored unseen set"),
 "FR-MIX-05": ("DONE", f"{E}v1/test_lang_speech.py"), "FR-MIX-06": ("DONE", f"{E}v1/test_engine_v1.py (care note English + original text)"),
 "FR-MIX-07": ("DONE", f"{A}turns.test.ts (LLM down + red flag => rule-only RED; never ROUTINE)"),
 "FR-MIX-08": ("PARTIAL", "red-flag recall and retrieval harnesses in eval/; WER/CER and downstream-preservation harness lives in the challenge benchmark, not wired to CI"),
 "FR-MIX-09": ("PARTIAL", "per-language recall in eval/mixed; no reviewer UI"), "FR-MIX-10": ("TODO", "P1"), "FR-MIX-11": ("TODO", "P2"),
 "FR-PUB-01": ("DONE", f"{EV}public.spec.ts"), "FR-PUB-02": ("DONE", f"{A}public.test.ts (floor can only raise), {E}v1/test_rules_integration.py (public_view)"),
 "FR-PUB-03": ("TODO", "P1: no anonymous-session persistence (FEATURE_PUBLIC_PERSISTENCE off); nothing is stored by design"),
 "FR-PUB-04": ("DONE", f"per-IP limit, 1000-char/12-turn caps, daily spend cap ({A}public.test.ts); Turnstile bot check with a short-lived pass, red flags never blocked ({A}human-check.test.ts, {W}human-check.test.ts; ADR-25)"),
 "FR-PUB-05": ("DONE", f"share/copy text in {EV}public.spec.ts flow (no automated test of the share button itself)"),
 "FR-PUB-06": ("DONE", f"three levels, one decision per screen, <=3 static steps, call button; golden path timed at 25 s on a throttled phone ({EV}public.spec.ts); English public wording Flesch-Kincaid grade 2.8, no sentence above 8 (apps/web/test/reading-level.test.ts). Other languages need native-speaker review (WP-38)"),
 "FR-RPT-01": ("DONE", f"{A}reports.test.ts; {EV}consultation.spec.ts (PDF)"), "FR-RPT-02": ("DONE", f"{A}reports.test.ts (referral note text)"),
 "FR-RPT-03": ("TODO", "P1"), "FR-RPT-04": ("TODO", "P1: record export"),
 "FR-OFF-01": ("DONE", f"installable manifest; service worker caches the emergency page and the /app and /app/sync shells (no patient data in cached HTML); last profile kept so the workspace opens offline ({EV}review-sync.spec.ts, {EV}public.spec.ts)"), "FR-OFF-02": ("PARTIAL", f"queue + ordered replay with Idempotency-Key, dependent ids, failure rules ({W}offline-queue.test.ts; {A}idempotency.test.ts); patient registration works offline and sends on reconnect, Sync screen ({EV}review-sync.spec.ts). Notes and audio are not queued yet"),
 "FR-OFF-03": ("DONE", f"{EV}public.spec.ts (offline: five-language guidance + fallback for any page)"), "FR-OFF-04": ("TODO", "P2"), "FR-OFF-05": ("TODO", "P2"),
 "FR-ADM-01": ("DONE", f"{A}org-users.test.ts"), "FR-ADM-02": ("DONE", f"{A}tenancy.test.ts, {A}patients.test.ts, {EV}app.spec.ts (audit viewer)"),
 "FR-ADM-03": ("DONE", f"{A}turns.test.ts (stats are aggregates only)"), "FR-ADM-04": ("PARTIAL", f"review queue API and clinician screen: list, filter, resolve/dismiss with a note, clinicians only, tenant-scoped, audited ({A}review-queue.test.ts; {EV}review-sync.spec.ts). Rules do not raise flags by themselves yet (e.g. clinician disagreement)"),
 "FR-ADM-05": ("PARTIAL", "plan column exists; no entitlement enforcement (Copilot is a separate tier)"),
 "FR-ADM-06": ("PARTIAL", "clinician decisions and flags are stored; no triage/learning loop"), "FR-ADM-07": ("TODO", "P2"),
 "FR-KB-01": ("DONE", f"{E}kb/test_kb.py (deterministic build; CHW scope = standing orders only), {E}kb/test_nso_layout.py (standing orders indexed row by row, columns kept apart)"), "FR-KB-02": ("DONE", f"{E}v1/test_engine_v1.py (/ready kb check)"),
 "FR-KB-03": ("PARTIAL", "provenance/licence register and verify_sources.py exist; clinical sign-off is the owner's"),
 "FR-KB-04": ("DONE", "eval/retrieval/run.py in CI (hit@3 floors)"), "FR-KB-05": ("TODO", "P2"),
 "FR-KB-06": ("EXT", "register complete; several licences UNVERIFIED (verify_sources.py --profile production fails until resolved)"),
 "FR-SITE-01": ("DONE", f"{EV}app.spec.ts (landing)"), "FR-SITE-02": ("PARTIAL", "analytics is not loaded at all; a consent banner is not built"),
 "NFR-01": ("PARTIAL", "progress states built; p95 latency not measured against real providers"), "NFR-02": ("PARTIAL", "not measured here (benchmark exists in the challenge report)"),
 "NFR-03": ("PARTIAL", "degrades to rule-only + offline guidance (tested); availability not measurable until deployed"),
 "NFR-04": ("DONE", f"{EV} phone project (Pixel 7) and desktop; 44-56 px targets"), "NFR-05": ("DONE", "every page measured in CI against 300 KB gzipped JS (apps/web/scripts/check-bundle.mjs); largest is the consultation screen at 176 KB"),
 "NFR-06": ("PARTIAL", f"axe WCAG 2.1 A/AA on every main screen, phone and desktop, no serious issues ({EV}a11y.spec.ts); non-colour urgency cues, focus handling. Manual screen-reader pass not done"),
 "NFR-07": ("PARTIAL", f"server-side authz ({A}cross-tenant.test.ts), CSP/HSTS ({EV}security.spec.ts), gitleaks in CI. No dependency audit in CI, no ASVS review"),
 "NFR-08": ("PARTIAL", "no PHI in audit/logs (tests); hourly retention.sweep job (services/api/test/jobs.test.ts). Audit-log expiry and org purge not automated; legal alignment needs counsel"),
 "NFR-09": ("PARTIAL", f"request ids, redacted logs, token-protected Prometheus /metrics and jobs readiness ({A}jobs.test.ts); alert rules in deploy/monitoring/alerts.yml checked against the exported metrics ({A}alerts.test.ts); Grafana dashboard deploy/monitoring/grafana (health, AI and safety, cost), checked against the same metrics. Tracing not set up"),
 "NFR-10": ("DONE", f"{A}engine-client.test.ts (timeouts, retry, breaker); idempotency in {A}turns.test.ts"),
 "NFR-11": ("PARTIAL", f"catalogue in use ({W}); the marketing landing page and /emergency copy are in code"),
 "NFR-12": ("DONE", "strict TS, pydantic models, contracts --check, CI typecheck + tests"),
 "NFR-13": ("DONE", "docker compose up --build run end to end 2026-11-27 (postgres, migrate, engine, API healthy; seeded; 1,625 turns in 20 s, 0 errors). services/api/test/dockerfile-sync.test.ts keeps the Dockerfile in step"),
 "NFR-14": ("DONE", f"engine prices every model call per turn; API stores cost per AI message, exports it, admin stats show 30-day cost per triage vs TRIAGE_COST_BUDGET_USD; public daily turn cap plus optional dollar cap ({A}ai-cost.test.ts, {A}public.test.ts). Voice and read-aloud cost still estimated (docs/17)"), "NFR-15": ("DONE", "scripts/load/run.mjs: 50 concurrent users, fake AI at 1.5 s per call, text turn p95 2.5 s, 0 errors (docs/11 §7.2). Re-run on the production host before the pilot"),
 "NFR-16": ("DONE", "Prisma migrations only (packages/database/prisma/migrations); CI applies them"),
}

def prd_ids() -> list[str]:
    txt = (ROOT / "docs/01-PRD.md").read_text(encoding="utf-8")
    return list(dict.fromkeys(re.findall(r"^\| ((?:FR-[A-Z]+-\d+)|(?:NFR-\d+)) \|", txt, re.M)))

def prd_rows() -> dict[str, tuple[str, str]]:
    out = {}
    for line in (ROOT / "docs/01-PRD.md").read_text(encoding="utf-8").splitlines():
        m = re.match(r"^\| ((?:FR-[A-Z]+-\d+)|(?:NFR-\d+)) \| (.*)$", line)
        if not m: continue
        cells = [c.strip() for c in m.group(2).split("|")]
        pr = next((c for c in cells if re.fullmatch(r"P[0-3]", c)), "-")
        out[m.group(1)] = (pr, re.sub(r"\*\*|`", "", cells[0])[:110])
    return out

LABEL = {"DONE": "Done", "PARTIAL": "Partial", "TODO": "Not started", "EXT": "Built, needs owner", "OFF": "Built, switched off"}

def render() -> str:
    rows = prd_rows(); ids = prd_ids()
    cnt: dict[str, int] = {}; p0: dict[str, int] = {}
    for i in ids:
        s = R[i][0]; cnt[s] = cnt.get(s, 0) + 1
        if rows[i][0] == "P0" or i.startswith("NFR"): p0[s] = p0.get(s, 0) + 1
    out = ["# 16 — Traceability matrix", "",
           "Generated by `python scripts/docs/traceability.py` (CI runs `--check`: a PRD requirement missing here fails the build). Status is what is **proved by a test today**, not what is planned.", "",
           f"**{len(ids)} requirements:** " + ", ".join(f"{LABEL[k]} {cnt.get(k, 0)}" for k in LABEL) + ".  ",
           f"**P0 and NFR only:** " + ", ".join(f"{LABEL[k]} {p0.get(k, 0)}" for k in LABEL) + ".", "",
           "Status key: **Done** = built and covered by an automated test (or a design property, stated) · **Partial** = part built · **Not started** · **Built, needs owner** = code is done; the remaining step is something only the owner can supply (native-speaker/clinician review, licences, accounts).", "",
           "| ID | Pri | Requirement | Status | Proof / what is missing |", "|---|---|---|---|---|"]
    for i in ids:
        pr, text = rows[i]; s, ev = R[i]
        out.append(f"| {i} | {pr} | {text.replace('|', '/')} | {LABEL[s]} | {ev.replace('|', '/')} |")
    return "\n".join(out) + "\n"

def main() -> int:
    ids = set(prd_ids()); known = set(R)
    if ids - known or known - ids:
        print("PRD vs matrix mismatch. Missing:", sorted(ids - known), "Unknown:", sorted(known - ids)); return 1
    target = ROOT / "docs/16-traceability.md"; text = render()
    if "--check" in sys.argv:
        if not target.exists() or target.read_text(encoding="utf-8") != text: print("docs/16-traceability.md is stale: run python scripts/docs/traceability.py"); return 1
        print("traceability matrix up to date"); return 0
    target.write_text(text, encoding="utf-8"); print(f"wrote {target.relative_to(ROOT)}: {len(ids)} requirements"); return 0

if __name__ == "__main__": sys.exit(main())
