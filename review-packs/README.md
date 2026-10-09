# Native-speaker and clinician review packs (WP-38)

One CSV per language (`ha`, `yo`, `ig`, `pcm`). Every row is a **machine-drafted** string that is not yet approved for use with patients.

| Column | Meaning |
|---|---|
| `area` | `ui` screen text · `safety-phrase` fixed emergency/referral text (highest priority) · `red-flag-phrase` words that trigger the emergency rules |
| `english` | The English source (for red-flag phrases: the condition) |
| `draft` | The current draft in this language |
| `verdict` | Reviewer fills: `OK`, `FIX` or `UNSURE` |
| `corrected` | Reviewer's wording if `FIX` |
| `notes` | Anything else (dialect, tone, danger of misunderstanding) |

**Reviewers:** please be strict on `safety-phrase` rows — a wrong word there can send someone the wrong way. For `red-flag-phrase` rows also add phrases a real patient or CHW would say that are **missing**, in everyday and code-switched speech.
**Clinicians:** confirm each red-flag condition and the urgency each phrase implies.

Regenerate after any change: `python scripts/i18n/export_review_pack.py` (CI runs `--check`). Approved rows are applied by editing the catalogues and flipping `reviewed` in `packages/i18n/redflags/phrasebank.json` through the governance process in docs/08.
