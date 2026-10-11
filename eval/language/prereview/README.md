# Native-speaker review of the drafted local-language text

AidCare's Hausa, Yoruba, Igbo and Pidgin text was drafted by engineers with machine help. None of it is approved until a native
speaker has checked it (OQ-09), and the red-flag phrases also need the clinical governor (OQ-03).

`review.csv` is the worklist. It was pre-sorted automatically by `eval/language/prereview.py`. Two AI models that are **not**
the production model back-translated every string and judged its meaning, and some free checks were added on top. The machine
only decides the **order**. It approves nothing.

## Current status (2026-10-11)

This first worklist is **interim**. Only one reviewer model (gpt-5.5) ran, and it ran out of API credit at 761 of 882 strings;
the rest show as "unknown" (P2). It was also shown only the first few English phrases of each flag, so some P1 rows are false
alarms. For example, "vomiting blood" under acute abdomen is correct; the reviewer just didn't see that phrase. The tool is fixed.
Once credit is added, run:

    python eval/language/prereview.py --recheck P1,P2     # re-asks only the flagged rows, with the full English lists
    python eval/language/prereview.py                     # second reviewer model (gpt-6.1-sol) and the remaining strings

Real problems already visible (for the native speakers to confirm):

- **Igbo:** "obara na ari obara" and "nwanyi di ime na-ari obara" use the wrong verb for bleeding. "o dara n ihu" means "fell
  forward", not unconscious. "obi na-awa m" reads as heartbreak.
- **Yoruba:** "mi ko le jade" can mean "I can't go out". "ijapoo okan" and "enu re ko ni apa kan" are unnatural.
  "aboyun n eje" has no verb. "ejo ge" ("snake cut") is not how people say "a snake bit".
- **Pidgin:** "heart dey do me" is vague (palpitations or anxiety, not chest pain).

## What the columns mean

| Column | Meaning |
|---|---|
| `priority` | **P1** a model thinks a safety string means something else; **P2** a safety string is ambiguous, the models disagree, or it is a very short trigger; **P3** an interface label to check; **P4** both models agree it is fine (still needs a quick look) |
| `kind` | `detect`: words we listen for to raise an emergency flag. `say`: a sentence shown or spoken to a patient. `ui`: a button or label |
| `text` | the drafted string |
| `english_meaning_intended` | what it is supposed to mean |
| `back_translation_1/2` | what each model thinks it literally says |
| `issue`, `model_suggestion` | the model's concern and proposed wording (often useful, sometimes wrong) |

## What to fill in

Fill in `reviewer_ok (Y/N)` for every row. Where it is N, also fill in `reviewer_correction`, `reviewer_name` and any
`reviewer_notes`. Work from P1 down.

For `detect` rows, please also answer in `reviewer_notes`:

- Would people really say it this way, including in their dialect?
- Could the phrase come up in normal talk that is **not** about this danger sign? If so, it would cause a false alarm.
- What other common ways of saying it are missing? Those emergencies would be missed.

`detect` phrases are matched with tone marks removed, so write them the way people type on a phone. `say` and `ui` text needs
the correct tone marks and subdots.

## After review

An engineer applies the corrections to `packages/i18n/redflags/*.json` and `apps/web/lib/catalogues/*.ts` and re-runs the
red-flag tests and `eval/language/run.py`. Each file's `reviewed` / `status` flag is set only after both native-speaker and
clinical sign-off. To re-sort after edits, run `python eval/language/prereview.py`. It only re-checks strings that changed.
