# Mixed-language red-flag evaluation (FR-MIX-04, WP-43)

`python eval/mixed/run.py` scores the deterministic red-flag matcher on code-switched utterances (English + Pidgin / Hausa / Yorùbá / Igbo).

| File | Purpose |
|---|---|
| `gold.jsonl` | 42 positives + 12 negatives (negated or benign) used while building the lexicon |
| `heldout.jsonl`, `heldout2.jsonl` | Written **before** each tuning round to measure unseen phrasing. They have since been used to add phrases, so they are now regression sets, not fair tests |

**Honest history (2026-10-09):** gold 0.88 → tuned 1.00. Unseen set 1: **0.58**. Unseen set 2 (after the first tuning round): **0.56**. A phrase lexicon does not generalise; it is a safety net under the LLM, not a substitute for it. All labels are engineer-authored. Release gate: a clinician- and native-speaker-authored set (≥ 30 per language, unseen by developers) with recall ≥ 0.95 on emergencies, and the lexicon reviewed by the same people (WP-38/43).
