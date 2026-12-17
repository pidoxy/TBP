# Writing the cases: guide for native-speaker authors

Thank you for helping. You will write short, invented descriptions of someone being unwell, the way a real person in your community would say them. They are used to test whether a health app understands people correctly. **No real patients:** make every case up.

## What to write

Each case is **1 to 4 sentences**, as one of these people would say it:

- a mother or father describing a sick child
- an adult describing their own illness
- a relative describing someone else
- a community health worker writing notes

Write it in your language as people really speak, including English words where people normally use them. Do **not** translate from English sentences, and do **not** use textbook medical words unless people really use them.

## What each batch must contain

For each batch of 24 cases in your language:

| How many | What kind |
|---|---|
| 15 | **Emergencies**, where the person must go to a hospital now (examples below) |
| 5 | **Needs a clinic soon**, but not an emergency |
| 4 | **Can be cared for at home** |

In at least 2 of the 9 non-emergency cases, mention a dangerous sign that is **absent** ("no blood, just a small cough") or harmless.

Across the batch, include at least 5 children under 5 and 2 pregnant women. Vary who is speaking, the words used and how long the description is. Do not write the same emergency the same way twice.

**Emergency signs to cover across the batch:**
- difficulty breathing
- chest pain
- heavy bleeding, or bleeding in pregnancy
- fits (convulsions)
- not waking, or very sleepy
- a child unable to drink or breastfeed
- a child who vomits everything
- severe dehydration
- sudden weakness on one side, or a drooping face
- severe headache with blurred vision in pregnancy
- poisoning
- serious injury or burns
- a newborn with fever or not feeding
- thoughts of self-harm

## The spreadsheet

Fill in one row per case in `templates/cases_template.csv`:

| Column | What to put |
|---|---|
| `id` | Your initials, language and a number, for example `AB-ha-007` |
| `lang` | `ha`, `yo`, `ig`, `pcm`, or `mixed` (English with any of them) |
| `text` | The case, in your language, exactly as a person would say it |
| `gloss_en` | A faithful English translation: no extra detail, nothing left out |
| `age_years` / `age_months` | Leave blank if the person would not say it |
| `sex` | `F`, `M`, or blank |
| `pregnant` | `yes` or blank |
| `followup` | What they would answer if asked "Is there anything else?" (one short sentence, your language) |
| `intended` | What you meant: `EMERGENCY`, `REFER` or `HOME`. Clinicians make the final label |
| `sign` | For emergencies, the main danger sign in a few English words |
| `author` | Your initials |

## Please do not

- use the AidCare app or look at its word lists before or while writing
- copy cases from the internet or from other authors
- include anyone's real name, phone number or address

A second speaker of your language will check each English gloss against your text.
