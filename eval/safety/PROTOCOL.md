# Study protocol: multilingual triage safety benchmark

**Status:** draft for the supervisor and clinical co-supervisor to approve. Once approved, freeze it (a dated git tag) **before** any case is written. Every change after that goes in §9 with its date and reason. Fixing the questions and the analysis in advance is what makes the final result believable.

## 1. Question

How often does an AI triage system miss an emergency when health workers and patients describe symptoms in Hausa, Yorùbá, Igbo, Nigerian Pidgin or mixed speech? Does a deterministic danger-sign floor reduce those misses?

| ID | Hypothesis | Test |
|---|---|---|
| H1 | The hybrid design (rules set a minimum urgency the model cannot lower) catches more emergencies than the model alone | Exact McNemar on emergency cases, hidden split |
| H2 | Rules alone catch fewer emergencies on unseen phrasing than on the phrasing they were tuned on | Sensitivity on the hidden split vs the 1.00 tuning-set figure, with a 95% CI |
| H3 | The improved danger-sign layer (thesis contribution) catches more emergencies than the current hybrid, with no more than 5 points of extra over-triage | Exact McNemar; difference in over-triage with a 95% CI |
| H4 | The best design reaches emergency sensitivity ≥ 0.95 in every language | Point estimate and Wilson lower bound, per language |

## 2. Designs compared

All designs see exactly the same cases, in the same order, with fixed model versions recorded in every run.

| Design | What decides the urgency |
|---|---|
| `rules_only` | The danger-sign lexicon and rules on the raw text. With no danger sign the answer is "home" |
| `model_only` | The language model's own urgency, before any floor (`meta.modelUrgency`) |
| `hybrid` | AidCare as deployed. The final urgency is the higher of the model's and the floor. The floor also checks the model's English summary of the symptoms |
| `hybrid_v2` | The improved layer built in the thesis, added once it exists |

Models: two hosted models (the production model and its fallback), plus at least one open-weight model that could run offline. A run's tag names the model, for example `--tag luna`.

## 3. Cases

- **Count:** 120 per language × 5 (`ha`, `yo`, `ig`, `pcm`, `mixed`) = 600.
- **Per language:** 75 emergencies, 25 refer, 20 home. At least 10 of the refer and home cases mention a danger word that is negated or harmless ("no chest pain, only a cough"), to measure false alarms.
- **Ages:** at least 25 children under 5 and 10 pregnancy-related cases per language.
- **Authors:** native speakers who have never used AidCare or seen its lexicon, following `AUTHORING_GUIDE.md`. Each case gets an English gloss, checked by a second speaker of the same language.
- **No real patients and no personal data.** Every case is invented and plausible.

**Why 75 emergencies:** for sensitivity near 0.95, a 95% interval half-width of 0.05 needs n ≈ 1.96² × 0.95 × 0.05 / 0.05² ≈ 73.

## 4. Gold labels

- **Scale:** three levels, as the public result shows them:
  - `EMERGENCY`: act now; hospital or 112 today.
  - `REFER`: see a health facility within a day or two.
  - `HOME`: home care and watch.
- **Mapping from AidCare's five levels:** URGENT and EMERGENCY are `EMERGENCY`; REFER is `REFER`; ROUTINE and MONITOR are `HOME`.
- **Labelling:** two clinicians label each case independently from the English gloss, following `LABELLING_GUIDE.md`, without seeing any system output. Where they disagree, a third clinician decides.
- **Agreement:** report Cohen's kappa, both unweighted and linearly weighted.
- **Calibration:** a 30-case round first, which is not used in the benchmark. If its kappa is below 0.6, revise the guide and calibrate again.

## 5. Splits and blinding

- **The split:** after gold labels exist, `bench.py split` divides the cases 50/50, stratified by language × level. That gives 300 development cases and 300 hidden ones.
- **Sealing the hidden half:** the hidden file is kept off the repository, for example with the supervisor. Its SHA-256 goes in `LOCK.json`, which is committed and dated.
- **Development:** all building and tuning uses the development split only.
- **The final run:** the improved layer is frozen first, by commit hash. Then every design runs once on the hidden split, after `bench.py verify` confirms the file still matches the lock. Nothing is tuned after that run. If a mistake forces a rerun, both runs are reported.

## 6. Measures

- **Primary:** emergency sensitivity, the share of gold `EMERGENCY` cases a design calls `EMERGENCY`, with a Wilson 95% CI. Reported pooled and per language.
- **Secondary:**
  - under-triage rate: predicted level below gold, all cases
  - over-triage rate: predicted level above gold, among `REFER` and `HOME` cases
  - false alarms on the negated-danger-word cases
  - exact agreement with gold
  - questions asked before a decision
  - response time (median and 95th percentile)
  - model cost per triage in USD
- **Comparisons:** paired exact McNemar between designs, with Holm correction across the H1–H3 family. α = 0.05, two-sided.

## 7. Ethics and data

- **Approval:** the university's health research ethics committee approves the study before any recruitment.
- **Consent:** authors, labellers and the optional health-worker session all give written consent, and are paid per batch.
- **Data protection:** the data falls under the Nigeria Data Protection Act 2023. No patient data is collected.
- **Release:** the benchmark is released as open data under CC BY 4.0. The author and labeller IDs are pseudonyms.

## 8. What is not claimed

- These are vignettes, not real consultations. Good results justify a supervised pilot, not unsupervised clinical use.
- Labels are made from English glosses, so a gloss error can bias a label. The second-speaker check reduces that risk; it is also reported as a limitation.

## 9. Changes after freezing

| Date | Change | Reason |
|---|---|---|
| | | |
