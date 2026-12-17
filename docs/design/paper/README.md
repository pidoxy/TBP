# Paper boards (superseded 2026-12-16)

The app now follows the AidCare Figma file `vICXi8CiQtZF78ytHlLkoh`; see the change history in `docs/13-decision-log.md`. These boards are kept only as a record.

Imported 2026-10-13 from the native Paper **Copy as React CSS** command. MCP code export was quota-limited. No styles were estimated from screenshots and no local-prototype screens were substituted.

Open `/design/paper` in the web app. The six native React exports live in `apps/web/components/paper/exports/`. They are preserved byte-for-byte; `manifest.json` records SHA-256 hashes, Paper links, and widths. `tokens.json` contains all 29 tokens read from Paper. The wrapper scopes those variables so the existing application theme cannot override the imported values. Mobile boards retain their authored 390 px width; documentation boards retain 1440 px. Narrow viewports scroll horizontally instead of scaling or changing the source design.

## Inventory

- M01 CHW dashboard — complete
- M02 Find a patient — complete
- M03 Register patient — complete
- F01 Tokens and controls — complete
- W01 Low-fidelity journey layouts — complete
- R01 Evidence and design decisions — complete
- M04 Patient record — empty in Paper, not imported as a completed screen
- Clinician Desktop, Public Triage, Supporting Screens — no completed artboards in Paper

## Continue from this design

These are editable React design references, not live clinical workflows. Preserve the exports as a baseline; derive semantic, data-bound components from them when integrating the real patient and consultation flows. Use the recorded spacing, typography, colors, borders, SVGs, and content hierarchy. Keep synthetic data and prototype annotations out of live patient screens. The existing 69-screen local companion is a separate draft, not the approved Paper source.

Paper explicitly exports most text as `system-ui, sans-serif` even though the root font token is Inter. The imports retain those exact per-node font values.
