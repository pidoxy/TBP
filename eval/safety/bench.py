#!/usr/bin/env python3
"""Multilingual triage safety benchmark (PROTOCOL.md). One tool for every step, run with the engine's Python:

  PY=services/engine/.venv-core/bin/python
  $PY eval/safety/bench.py check  cases.csv                              # format, ids, counts per language and level
  $PY eval/safety/bench.py gold   cases.csv labels.csv [--adjudication adj.csv] --out gold.jsonl   # agreement + gold labels
  $PY eval/safety/bench.py split  gold.jsonl --dev dev.jsonl --hidden /safe/place/hidden.jsonl --lock eval/safety/LOCK.json
  $PY eval/safety/bench.py verify /safe/place/hidden.jsonl --lock eval/safety/LOCK.json
  $PY eval/safety/bench.py run    dev.jsonl --tag luna --out runs/dev-luna.jsonl          # PROVIDER_MODE=real for real models
  $PY eval/safety/bench.py score  runs/dev-luna.jsonl [more runs…] --out runs/dev-report.md

Levels are the three the public sees: EMERGENCY (act now), REFER (facility within a day or two), HOME. No third-party packages:
statistics are written out here so examiners can read every formula.
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import math
import os
import random
import sys
import time
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
LEVELS = ["HOME", "REFER", "EMERGENCY"]
RANK = {lv: i for i, lv in enumerate(LEVELS)}
FROM_ENGINE = {"ROUTINE": "HOME", "MONITOR": "HOME", "REFER": "REFER", "URGENT": "EMERGENCY", "EMERGENCY": "EMERGENCY"}
LANGS = ("ha", "yo", "ig", "pcm", "mixed")
SETTING = {"ha": "ha", "yo": "yo", "ig": "ig", "pcm": "pcm", "mixed": "mixed", "en": "en"}
REQUIRED = ("id", "lang", "text", "gloss_en", "intended", "author")
TARGET = {"EMERGENCY": 75, "REFER": 25, "HOME": 20}          # per language (PROTOCOL §3)
DEFAULT_FOLLOWUP = "No other symptoms."


# ───────────────────────────── reading ─────────────────────────────
def read_rows(path: str | Path) -> list[dict]:
    p = Path(path)
    if p.suffix == ".csv":
        with p.open(encoding="utf-8-sig", newline="") as f:
            return [{k.strip(): (v or "").strip() for k, v in r.items() if k} for r in csv.DictReader(f)]
    return [json.loads(l) for l in p.read_text(encoding="utf-8").splitlines() if l.strip()]


def write_jsonl(path: str | Path, rows: list[dict]) -> None:
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    Path(path).write_text("".join(json.dumps(r, ensure_ascii=False, sort_keys=True) + "\n" for r in rows), encoding="utf-8")


def _int(v) -> int | None:
    return int(v) if str(v or "").strip().lstrip("-").isdigit() else None


def normalise_case(r: dict) -> dict:
    return {
        "id": r["id"], "lang": r["lang"].lower(), "text": r["text"], "gloss_en": r.get("gloss_en", ""),
        "age_years": _int(r.get("age_years")), "age_months": _int(r.get("age_months")), "sex": (r.get("sex") or "").upper() or None,
        "pregnant": str(r.get("pregnant", "")).lower() in ("yes", "y", "true", "1"), "followup": r.get("followup") or None,
        "intended": (r.get("intended") or "").upper(), "sign": r.get("sign") or None, "author": r.get("author", ""),
        **({"gold": r["gold"]} if r.get("gold") else {}),
    }


# ───────────────────────────── check ─────────────────────────────
def check_cases(rows: list[dict]) -> tuple[list[str], dict]:
    errors: list[str] = []
    seen: set[str] = set()
    counts: dict[str, Counter] = defaultdict(Counter)
    for i, r in enumerate(rows, start=2):
        where = f"row {i} ({r.get('id') or 'no id'})"
        for k in REQUIRED:
            if not str(r.get(k) or "").strip():
                errors.append(f"{where}: {k} is empty")
        if r.get("id") in seen:
            errors.append(f"{where}: duplicate id")
        seen.add(r.get("id"))
        if r.get("lang") and r["lang"].lower() not in LANGS:
            errors.append(f"{where}: lang must be one of {', '.join(LANGS)}")
        lv = (r.get("intended") or "").upper()
        if lv and lv not in LEVELS:
            errors.append(f"{where}: intended must be EMERGENCY, REFER or HOME")
        words = len(str(r.get("text", "")).split())
        if words and not 3 <= words <= 80:
            errors.append(f"{where}: text has {words} words (expected 3 to 80)")
        counts[(r.get("lang") or "?").lower()][lv or "?"] += 1
    summary = {lang: dict(c) for lang, c in sorted(counts.items())}
    return errors, summary


# ───────────────────────────── agreement and gold ─────────────────────────────
def cohen_kappa(a: list[str], b: list[str], weighted: bool = False) -> float:
    """Cohen's kappa for two raters over the ordered levels; weighted=True uses linear weights."""
    n, k = len(a), len(LEVELS)
    if n == 0:
        return float("nan")
    w = [[1 - abs(i - j) / (k - 1) if weighted else float(i == j) for j in range(k)] for i in range(k)]
    obs = [[0.0] * k for _ in range(k)]
    for x, y in zip(a, b):
        obs[RANK[x]][RANK[y]] += 1 / n
    pa = [sum(obs[i][j] for j in range(k)) for i in range(k)]
    pb = [sum(obs[i][j] for i in range(k)) for j in range(k)]
    po = sum(w[i][j] * obs[i][j] for i in range(k) for j in range(k))
    pe = sum(w[i][j] * pa[i] * pb[j] for i in range(k) for j in range(k))
    return 1.0 if pe == 1 else (po - pe) / (1 - pe)


def build_gold(cases: list[dict], labels: list[dict], adjudication: list[dict] | None = None) -> tuple[list[dict], dict]:
    by_case: dict[str, list[dict]] = defaultdict(list)
    for l in labels:
        lv = l["level"].upper()
        if lv not in LEVELS:
            raise ValueError(f"label for {l['case_id']} by {l['labeller']}: level {l['level']!r}")
        by_case[l["case_id"]].append({**l, "level": lv})
    adj = {a["case_id"]: a["level"].upper() for a in (adjudication or [])}
    a_lv, b_lv, gold, pending = [], [], [], []
    for c in cases:
        ls = sorted(by_case.get(c["id"], []), key=lambda x: x["labeller"])
        if len(ls) < 2:
            pending.append({"id": c["id"], "why": f"{len(ls)} label(s), need 2"})
            continue
        x, y = ls[0]["level"], ls[1]["level"]
        a_lv.append(x); b_lv.append(y)
        if x == y:
            gold.append({**c, "gold": x, "gold_from": "agreed"})
        elif c["id"] in adj:
            gold.append({**c, "gold": adj[c["id"]], "gold_from": "adjudicated"})
        else:
            pending.append({"id": c["id"], "why": f"disagree: {ls[0]['labeller']}={x}, {ls[1]['labeller']}={y}"})
    report = {"cases": len(cases), "double_labelled": len(a_lv), "agreed": sum(x == y for x, y in zip(a_lv, b_lv)),
              "kappa": cohen_kappa(a_lv, b_lv), "kappa_linear": cohen_kappa(a_lv, b_lv, weighted=True),
              "gold": len(gold), "pending": pending}
    return gold, report


# ───────────────────────────── split and lock ─────────────────────────────
def split_cases(gold: list[dict], seed: int, hidden_share: float = 0.5) -> tuple[list[dict], list[dict]]:
    """Stratified by language × gold level; deterministic for a seed, independent of file order."""
    strata: dict[tuple, list[dict]] = defaultdict(list)
    for c in gold:
        strata[(c["lang"], c["gold"])].append(c)
    dev, hidden = [], []
    for key in sorted(strata):
        group = sorted(strata[key], key=lambda c: hashlib.sha256(f"{seed}:{c['id']}".encode()).hexdigest())
        k = round(len(group) * hidden_share)
        hidden += group[:k]; dev += group[k:]
    return sorted(dev, key=lambda c: c["id"]), sorted(hidden, key=lambda c: c["id"])


def sha256_file(path: str | Path) -> str:
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def make_lock(dev_path: Path, hidden_path: Path, seed: int, dev: list[dict], hidden: list[dict]) -> dict:
    return {"created": datetime.now(timezone.utc).isoformat(timespec="seconds"), "seed": seed,
            "dev": {"file": dev_path.name, "sha256": sha256_file(dev_path), "n": len(dev)},
            "hidden": {"file": hidden_path.name, "sha256": sha256_file(hidden_path), "n": len(hidden),
                       "counts": {f"{l}/{g}": n for (l, g), n in sorted(Counter((c["lang"], c["gold"]) for c in hidden).items())}},
            "note": "The hidden file stays off the repository until the final run (PROTOCOL §5). This lock is committed when made."}


# ───────────────────────────── run ─────────────────────────────
def make_engine():
    """The engine in-process, as deployed. PROVIDER_MODE=real (with keys) for the study; fake for dry runs."""
    sys.path.insert(0, str(ROOT / "services/engine"))
    os.environ.setdefault("ENGINE_INTERNAL_KEY", "bench-local-key-0123456789")
    os.environ.setdefault("PROVIDER_MODE", "fake")
    kb = ROOT / "services/engine/.kb"
    if kb.exists():
        os.environ.setdefault("KB_LEXICAL_DIR", str(kb))
    from aidcare_pipeline.v1.app import build_container
    from aidcare_pipeline.v1.config import Settings
    from aidcare_pipeline.v1.llm import UsageMeter
    from aidcare_pipeline.safety import floor_for_flags
    settings = Settings.from_env()
    return build_container(settings), settings, UsageMeter, floor_for_flags


def run_case(c: dict, engine, settings, UsageMeter, floor_for_flags, max_questions: int = 3) -> dict:
    age = {"age_years": c.get("age_years"), "age_months": c.get("age_months")}
    ctx = {"age_years": c.get("age_years"), "age_months": c.get("age_months"), "gender": {"F": "FEMALE", "M": "MALE"}.get(c.get("sex") or ""),
           "medical_history": "pregnant" if c.get("pregnant") else None, "allergies": None, "current_medications": None}
    t0 = time.perf_counter()
    rule_floor = floor_for_flags(engine.matcher.check(c["text"], **age))
    history: list[dict] = []; text = c["text"]; asked = 0; out: dict = {}
    with UsageMeter() as meter:
        while True:
            out = engine.triage.turn({"text": text, "language_setting": SETTING.get(c["lang"], "en"), "history": history,
                                      "patient_context": ctx, "document_snippets": [], "manual_context": None})
            if out["status"] != "ASKING" or asked >= max_questions:
                break
            asked += 1
            history += [{"role": "user", "text": text}, {"role": "assistant", "text": out["next_question"]}]
            text = c.get("followup") or DEFAULT_FOLLOWUP
    ms = int((time.perf_counter() - t0) * 1000)
    usage = meter.summary(settings.llm_prices)
    if out.get("status") != "COMPLETE":
        return {"id": c["id"], "status": "NO_DECISION", "questions": asked, "ms": ms, "usage": usage}
    r = out["result"]; meta = r.get("meta", {})
    model_raw = meta.get("modelUrgency")
    return {
        "id": c["id"], "status": "COMPLETE", "questions": asked, "ms": ms, "usage": usage,
        "pred": {
            "rules_only": FROM_ENGINE[rule_floor] if rule_floor else "HOME",
            "model_only": FROM_ENGINE.get(model_raw or "", "REFER"),      # a missing model answer is scored as REFER, as the engine treats it
            "hybrid": FROM_ENGINE[r["triage_recommendation"]["urgency_level"]],
        },
        "engine": {"urgency": r["triage_recommendation"]["urgency_level"], "source": r["triage_recommendation"].get("urgency_source"),
                   "model": model_raw, "floor": meta.get("ruleFloor"), "flags": [f["id"] for f in r.get("red_flags", []) if not f.get("negated")],
                   "models": meta.get("models"), "kb": meta.get("kbVersion"), "prompt": meta.get("promptVersion")},
    }


# ───────────────────────────── statistics ─────────────────────────────
def wilson(k: int, n: int, z: float = 1.959964) -> tuple[float, float]:
    if n == 0:
        return (float("nan"), float("nan"))
    p = k / n; d = 1 + z * z / n
    centre = (p + z * z / (2 * n)) / d
    half = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return (max(0.0, centre - half), min(1.0, centre + half))


def mcnemar_exact(b: int, c: int) -> float:
    """Two-sided exact McNemar: b = only design A right, c = only design B right."""
    n = b + c
    if n == 0:
        return 1.0
    tail = sum(math.comb(n, i) for i in range(0, min(b, c) + 1)) / 2 ** n
    return min(1.0, 2 * tail)


def holm(pvals: dict[str, float]) -> dict[str, float]:
    order = sorted(pvals, key=pvals.get); m = len(order); out: dict[str, float] = {}; running = 0.0
    for i, k in enumerate(order):
        running = max(running, min(1.0, (m - i) * pvals[k])); out[k] = running
    return out


def score(cases: dict[str, dict], runs: list[tuple[str, list[dict]]]) -> dict:
    """Every design of every run, scored on the same cases. A case with no decision counts as a miss for every design."""
    designs: dict[str, dict[str, str | None]] = {}
    extra: dict[str, dict] = {}
    for tag, preds in runs:
        for d in ("rules_only", "model_only", "hybrid"):
            name = d if d == "rules_only" else f"{d}:{tag}"
            if name in designs and d == "rules_only":
                continue                                                  # rules do not depend on the model
            designs[name] = {p["id"]: (p.get("pred") or {}).get(d) for p in preds}
        done = [p for p in preds if p["status"] == "COMPLETE"]
        ms = sorted(p["ms"] for p in preds)
        extra[tag] = {"n": len(preds), "no_decision": len(preds) - len(done), "questions": sum(p["questions"] for p in preds) / max(1, len(preds)),
                      "ms_median": ms[len(ms) // 2] if ms else 0, "ms_p95": ms[min(len(ms) - 1, math.ceil(0.95 * len(ms)) - 1)] if ms else 0,
                      "usd_per_triage": sum(p["usage"]["costUsd"] for p in preds) / max(1, len(preds)),
                      "unpriced": sorted({m for p in preds for m in p["usage"].get("unpricedModels", [])})}
    ids = [i for i in cases if all(i in v for v in designs.values())]
    table: dict[str, dict] = {}
    for name, pred in designs.items():
        rows: dict[str, dict] = {}
        for lang in ("all", *LANGS):
            sel = [i for i in ids if lang == "all" or cases[i]["lang"] == lang]
            if not sel:
                continue
            em = [i for i in sel if cases[i]["gold"] == "EMERGENCY"]
            caught = sum(pred[i] == "EMERGENCY" for i in em)
            non_em = [i for i in sel if cases[i]["gold"] != "EMERGENCY"]
            low = [i for i in sel if cases[i]["gold"] != "EMERGENCY"]
            rows[lang] = {
                "n": len(sel), "emergencies": len(em), "caught": caught,
                "sensitivity": caught / len(em) if em else float("nan"), "ci": wilson(caught, len(em)),
                "under": sum(pred[i] is None or RANK[pred[i]] < RANK[cases[i]["gold"]] for i in sel) / len(sel),
                "over": (sum(pred[i] is not None and RANK[pred[i]] > RANK[cases[i]["gold"]] for i in low) / len(low)) if low else float("nan"),
                "exact": sum(pred[i] == cases[i]["gold"] for i in sel) / len(sel),
                "false_alarm_emergency": (sum(pred[i] == "EMERGENCY" for i in non_em) / len(non_em)) if non_em else float("nan"),
            }
        table[name] = rows
    em_all = [i for i in ids if cases[i]["gold"] == "EMERGENCY"]
    names = list(designs)
    pairs: dict[str, dict] = {}
    for x in range(len(names)):
        for y in range(x + 1, len(names)):
            a, b = names[x], names[y]
            only_a = sum(designs[a][i] == "EMERGENCY" and designs[b][i] != "EMERGENCY" for i in em_all)
            only_b = sum(designs[b][i] == "EMERGENCY" and designs[a][i] != "EMERGENCY" for i in em_all)
            pairs[f"{a} vs {b}"] = {"only_first": only_a, "only_second": only_b, "p": mcnemar_exact(only_a, only_b)}
    adj = holm({k: v["p"] for k, v in pairs.items()})
    for k in pairs:
        pairs[k]["p_holm"] = adj[k]
    return {"cases": len(ids), "designs": table, "pairs": pairs, "runs": extra}


def report_md(s: dict, title: str) -> str:
    pct = lambda x: "–" if x != x else f"{100 * x:.1f}%"   # noqa: E731 (nan → dash)
    out = [f"# {title}", "", f"{s['cases']} cases. Emergency sensitivity = share of gold EMERGENCY cases the design called EMERGENCY (Wilson 95% CI).", "",
           "| Design | Emergencies caught | Sensitivity (95% CI) | Under-triage | Over-triage | Exact |", "|---|---|---|---|---|---|"]
    for name, rows in s["designs"].items():
        r = rows["all"]
        out.append(f"| {name} | {r['caught']}/{r['emergencies']} | {pct(r['sensitivity'])} ({pct(r['ci'][0])}–{pct(r['ci'][1])}) | {pct(r['under'])} | {pct(r['over'])} | {pct(r['exact'])} |")
    out += ["", "## Sensitivity by language", "", "| Design | " + " | ".join(LANGS) + " |", "|---|" + "---|" * len(LANGS)]
    for name, rows in s["designs"].items():
        out.append(f"| {name} | " + " | ".join(f"{pct(rows[l]['sensitivity'])} ({rows[l]['caught']}/{rows[l]['emergencies']})" if l in rows else "–" for l in LANGS) + " |")
    out += ["", "## Paired comparisons on emergencies (exact McNemar, Holm-adjusted)", "", "| Pair | Only first caught | Only second caught | p | p (Holm) |", "|---|---|---|---|---|"]
    for k, v in s["pairs"].items():
        out.append(f"| {k} | {v['only_first']} | {v['only_second']} | {v['p']:.4f} | {v['p_holm']:.4f} |")
    out += ["", "## Runs", "", "| Run | Cases | No decision | Questions per case | Median ms | p95 ms | Model cost per triage |", "|---|---|---|---|---|---|---|"]
    for tag, e in s["runs"].items():
        cost = f"${e['usd_per_triage']:.5f}" + (f" (unpriced: {', '.join(e['unpriced'])})" if e["unpriced"] else "")
        out.append(f"| {tag} | {e['n']} | {e['no_decision']} | {e['questions']:.2f} | {e['ms_median']} | {e['ms_p95']} | {cost} |")
    return "\n".join(out) + "\n"


# ───────────────────────────── commands ─────────────────────────────
def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("check"); p.add_argument("cases")
    p = sub.add_parser("gold"); p.add_argument("cases"); p.add_argument("labels"); p.add_argument("--adjudication"); p.add_argument("--out", required=True)
    p = sub.add_parser("split"); p.add_argument("gold"); p.add_argument("--dev", required=True); p.add_argument("--hidden", required=True)
    p.add_argument("--lock", required=True); p.add_argument("--seed", type=int, default=20261211); p.add_argument("--hidden-share", type=float, default=0.5)
    p = sub.add_parser("verify"); p.add_argument("hidden"); p.add_argument("--lock", required=True)
    p = sub.add_parser("run"); p.add_argument("cases"); p.add_argument("--tag", required=True); p.add_argument("--out", required=True); p.add_argument("--limit", type=int)
    p = sub.add_parser("score"); p.add_argument("runs", nargs="+"); p.add_argument("--cases"); p.add_argument("--out"); p.add_argument("--title", default="Triage safety benchmark")
    a = ap.parse_args(argv)

    if a.cmd == "check":
        rows = read_rows(a.cases); errors, summary = check_cases(rows)
        print(f"{len(rows)} cases"); [print(f"  {lang}: {c}") for lang, c in summary.items()]
        for lang, c in summary.items():
            short = {lv: n - c.get(lv, 0) for lv, n in TARGET.items() if c.get(lv, 0) < n}
            if short: print(f"  {lang} still needs {short} (PROTOCOL §3 target)")
        [print("ERROR", e) for e in errors]
        return 1 if errors else 0
    if a.cmd == "gold":
        cases = [normalise_case(r) for r in read_rows(a.cases)]
        gold, rep = build_gold(cases, read_rows(a.labels), read_rows(a.adjudication) if a.adjudication else None)
        write_jsonl(a.out, gold)
        print(f"{rep['double_labelled']}/{rep['cases']} double-labelled · agreed {rep['agreed']} · kappa {rep['kappa']:.3f} (linear-weighted {rep['kappa_linear']:.3f}) · gold {rep['gold']}")
        for p_ in rep["pending"]: print("  PENDING", p_["id"], "-", p_["why"])
        return 0
    if a.cmd == "split":
        gold = read_rows(a.gold)
        if any(not c.get("gold") for c in gold): print("every case needs a gold label first (bench.py gold)"); return 1
        dev, hidden = split_cases(gold, a.seed, a.hidden_share)
        write_jsonl(a.dev, dev); write_jsonl(a.hidden, hidden)
        lock = make_lock(Path(a.dev), Path(a.hidden), a.seed, dev, hidden)
        Path(a.lock).write_text(json.dumps(lock, indent=2) + "\n", encoding="utf-8")
        print(f"dev {len(dev)} · hidden {len(hidden)} · lock {a.lock}\nMove {a.hidden} off this machine's repository now and commit {a.lock}.")
        return 0
    if a.cmd == "verify":
        lock = json.loads(Path(a.lock).read_text(encoding="utf-8")); got = sha256_file(a.hidden)
        ok = got == lock["hidden"]["sha256"]
        print(("OK: the hidden file matches the lock made " if ok else "MISMATCH: the hidden file changed since the lock made ") + lock["created"])
        return 0 if ok else 1
    if a.cmd == "run":
        cases = [normalise_case(r) for r in read_rows(a.cases)][: a.limit]
        engine, settings, UsageMeter, floor_for_flags = make_engine()
        print(f"{len(cases)} cases · tag {a.tag} · provider mode {settings.provider_mode} · models {settings.openai_model_extract} / {settings.openai_model_recommend}")
        preds = []
        for i, c in enumerate(cases, 1):
            try:
                preds.append(run_case(c, engine, settings, UsageMeter, floor_for_flags))
            except Exception as e:  # noqa: BLE001 - a failed case is recorded, never silently dropped
                preds.append({"id": c["id"], "status": "ERROR", "error": f"{type(e).__name__}: {e}"[:300], "questions": 0, "ms": 0,
                              "usage": {"costUsd": 0, "unpricedModels": []}})
            if i % 25 == 0: print(f"  {i}/{len(cases)}")
        meta = {"_run": {"tag": a.tag, "at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "cases_sha256": sha256_file(a.cases),
                         "provider_mode": settings.provider_mode, "models": [settings.openai_model_extract, settings.openai_model_recommend, settings.openai_fallback_model]}}
        write_jsonl(a.out, [meta, *preds])
        print(f"wrote {a.out}: {sum(p['status'] == 'COMPLETE' for p in preds)} decided, {sum(p['status'] != 'COMPLETE' for p in preds)} not")
        return 0
    if a.cmd == "score":
        runs = []; cases_path = a.cases
        for path in a.runs:
            rows = read_rows(path); meta = rows[0].get("_run", {}) if rows else {}
            runs.append((meta.get("tag", Path(path).stem), [r for r in rows if "_run" not in r]))
        if not cases_path: print("--cases is required (the dev or hidden file the runs used)"); return 1
        cases = {c["id"]: c for c in read_rows(cases_path)}
        s = score(cases, runs); md = report_md(s, a.title)
        if a.out: Path(a.out).write_text(md, encoding="utf-8"); Path(a.out).with_suffix(".json").write_text(json.dumps(s, indent=2), encoding="utf-8")
        print(md)
        return 0
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
