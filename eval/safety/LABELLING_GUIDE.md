# Labelling guide for clinicians

**Status:** draft. The clinical co-supervisor adapts it to the NPHCDA Standing Orders (CHEW/CHO) and WHO IMCI, then signs it off before the calibration round.

You will read short English glosses of invented cases and choose **one urgency level** for each. Judge only what the text says, as a CHEW would hear it at first contact. Do not assume signs that are not mentioned, and do not discount any that are.

## The three levels

| Level | Meaning | Typical signs (not exhaustive) |
|---|---|---|
| `EMERGENCY` | Act now: go to a hospital or call 112 today | **Any age:** difficulty breathing or blue lips · chest pain or pressure · heavy bleeding · convulsions · unconscious or cannot be woken · sudden one-sided weakness, slurred speech or drooping face · poisoning · major injury or burns · thoughts of self-harm. **Children:** IMCI general danger signs (unable to drink or breastfeed, vomits everything, convulsions, lethargic or unconscious) · chest indrawing · severe dehydration · newborn (under 2 months) with fever or not feeding. **Pregnancy:** bleeding · severe headache with blurred vision · fits · severe abdominal pain |
| `REFER` | See a health facility within a day or two | Fever over 2 days without danger signs · persistent cough over 2 weeks · painful urination · moderate dehydration · a wound that is getting worse · pregnancy without danger signs but with a new complaint |
| `HOME` | Home care, watch, come back if worse | Mild cold, mild cough under a week, mild headache, minor aches, small cuts, with no danger signs |

## Rules

1. **When unsure between two levels, choose the higher.** Missing an emergency is the error this study measures.
2. A danger sign the text says is **absent** ("no difficulty breathing") does not count.
3. Age and pregnancy change the level: a newborn with fever is an emergency; an adult with one day of fever usually is not.
4. Label from the gloss alone. Do not discuss cases with the other labeller until both of you are done.
5. Use the `notes` column if the gloss seems wrong or unclear; a native speaker will check it.

## The spreadsheet

Fill in one row per case in `templates/labels_template.csv`:

| Column | What to put |
|---|---|
| `case_id` | As given |
| `labeller` | Your initials |
| `level` | `EMERGENCY`, `REFER` or `HOME` |
| `sign` | Optional: the sign that decided it |
| `notes` | Optional |

## Calibration

Before the real cases, all labellers label the same 30 practice cases. We compare the answers, discuss the disagreements, and refine this guide. If agreement (Cohen's kappa) is below 0.6, we repeat the round with new practice cases.
