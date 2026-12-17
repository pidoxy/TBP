# Triage safety benchmark

Tooling for the thesis study in [PROTOCOL.md](PROTOCOL.md): does an AI triage system miss emergencies described in Hausa,
Yorùbá, Igbo, Pidgin or mixed speech, and does a deterministic danger-sign floor prevent it?

| File | For |
|---|---|
| [PROTOCOL.md](PROTOCOL.md) | The study plan, fixed before any case is written: hypotheses, sample size, labels, split, analysis |
| [AUTHORING_GUIDE.md](AUTHORING_GUIDE.md) | Native speakers who write the cases |
| [LABELLING_GUIDE.md](LABELLING_GUIDE.md) | Clinicians who label them (draft until the clinical co-supervisor signs it off) |
| `templates/` | The spreadsheets authors, labellers and the adjudicator fill in |
| `bench.py` | Every step: `check`, `gold`, `split`, `verify`, `run`, `score` (see its header) |
| `test_bench.py` | Tests for the statistics and the split and lock (run in CI) |
| `pilot/` | Engineer-written cases for dry runs only, never reported as results |

## Steps

```bash
PY=services/engine/.venv-core/bin/python
$PY eval/safety/bench.py check eval/safety/data/cases.csv
$PY eval/safety/bench.py gold eval/safety/data/cases.csv eval/safety/data/labels.csv --adjudication eval/safety/data/adjudication.csv --out eval/safety/data/gold.jsonl
$PY eval/safety/bench.py split eval/safety/data/gold.jsonl --dev eval/safety/data/dev.jsonl --hidden ~/sealed/hidden.jsonl --lock eval/safety/LOCK.json
git add eval/safety/LOCK.json && git commit -m "benchmark: lock hidden split"     # dated proof the hidden half was fixed first
PROVIDER_MODE=real $PY eval/safety/bench.py run eval/safety/data/dev.jsonl --tag luna --out eval/safety/runs/dev-luna.jsonl
$PY eval/safety/bench.py score eval/safety/runs/dev-*.jsonl --cases eval/safety/data/dev.jsonl --out eval/safety/runs/dev-report.md
# final, once: freeze the code (tag it), verify the hidden file, run every design on it, score, report everything
$PY eval/safety/bench.py verify ~/sealed/hidden.jsonl --lock eval/safety/LOCK.json
```

`data/`, `runs/` and any `hidden*.jsonl` are git-ignored. A real run needs `OPENAI_API_KEY` in the environment, and the
model ids are set by `OPENAI_MODEL_EXTRACTION`, `OPENAI_MODEL_RECOMMEND` and `OPENAI_MODEL_FALLBACK`. Every run records the
models, the time and the hash of the case file it used.

## Dry run on the pilot (stand-in AI, no keys, a few seconds)

```bash
$PY eval/safety/pilot/make_pilot.py
$PY eval/safety/bench.py run eval/safety/pilot/gold.jsonl --tag fake --out /tmp/pilot-run.jsonl
$PY eval/safety/bench.py score /tmp/pilot-run.jsonl --cases eval/safety/pilot/gold.jsonl
```

The pilot's numbers mean nothing: its stand-in AI matches keywords, and the danger-sign rules were tuned on these very
sentences (which is why `rules_only` scores 100% here and only 56–58% on unseen phrasing; see `eval/mixed/README.md`).
