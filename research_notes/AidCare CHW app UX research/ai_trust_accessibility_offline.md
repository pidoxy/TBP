# Clinical-AI trust UX, accessibility in harsh conditions, and offline sync UX (AidCare CHW app, 360px low-end Android, outdoors)

Research date: 2026-11-26. Note on method: findings come from web searches and fetched pages. Where a page was fetched in full, it says so. Where a claim comes only from a search snippet or secondary summary, it is marked "(snippet/secondary)". Items marked "(spec, not fetched this session)" are standard WCAG success criteria cited from the W3C spec that I did not re-read in this session. Check them before quoting exact wording.

## Q1. How should AI drafts, confidence, citations/sources and human-in-the-loop review (accept/edit/dismiss) be shown?

### Takeaway
Explanations and confidence scores do not reliably protect clinicians from automation bias, and override rates for interruptive alerts are very high. The safest pattern has four parts:
- Show the AI output as a clearly labelled draft.
- Make its basis directly checkable, for example source-linked evidence in the style of Abridge's "Linked Evidence".
- Use coarse, action-tied confidence categories, or no confidence at all, instead of percentages.
- Make dismissal and correction cheap.
Interruptive alerts should be rare, and only for the truly critical.

### Cited Findings
**Regulation and guidance**
- The FDA's revised final "Clinical Decision Support Software" guidance was issued 6 Jan 2026 and reissued 29 Jan 2026. Commentators say it only covers HCP-facing tools, is silent on AI specifically, and does not address consumer tools such as symptom checkers or chatbots (snippet/secondary). — [FDA guidance page](https://www.fda.gov/regulatory-information/search-fda-guidance-documents/clinical-decision-support-software); [Covington summary](https://www.cov.com/en/news-and-insights/insights/2026/01/5-key-takeaways-from-fdas-revised-clinical-decision-support-cds-software-guidance)
- Statutory Criterion 4: non-device CDS must let the HCP "independently review the basis for recommendations that the software presents", so that the HCP does not rely primarily on the software. The 2026 guidance moves its discussion of "automation bias" under Criterion 4. Software that gives a single recommendation can now qualify as non-device CDS; the 2022 guidance required more than one option. Recommendations needing immediate clinician response are treated as device CDS. — [Cooley, Jan 2026 (fetched)](https://www.cooley.com/news/insight/2026/2026-01-20-automation-bias-and-clinical-practice-fda-makes-incremental-updates-to-clinical-decision-support-software-guidance)
- Faegre Drinker reports that the FDA expects clear, accessible documentation for HCPs about how the software works (snippet/secondary). — [Faegre Drinker](https://www.faegredrinker.com/zh/insights/publications/2026/1/key-updates-in-fdas-2026-general-wellness-and-clinical-decision-support-software-guidance)
- WHO's LMM guidance (18 Jan 2024) has over 40 recommendations. They include designing LMMs transparently for all potential users, with reliable performance on well-defined tasks, and mandatory post-release auditing and impact assessment by independent third parties at scale (snippet/secondary). — [WHO news release](https://www.who.int/news/item/18-01-2024-who-releases-ai-ethics-and-governance-guidance-for-large-multi-modal-models); [WHO publication](https://www.who.int/publications-detail-redirect/9789240084759)

**Evidence on explanations and automation bias**
- In an npj Digital Medicine (2024) eye-tracking study, explanations did not "rescue" physicians during unsafe AI scenarios, and physicians' self-reported usefulness of explanations did not match their behaviour (snippet). — [npj Digit Med 2024, s41746-024-01200-x](https://epub.uni-bayreuth.de/8756/1/s41746-024-01200-x.pdf)
- An npj Digital Medicine (2023) study found the impact of simple feature-importance explanations was low (snippet). — [npj Digit Med 2023, s41746-023-00955-z](https://www.nature.com/articles/s41746-023-00955-z.pdf)
- A JMIR preprint on sepsis risk tools found automation bias at similar rates in explanatory (24%) and exploratory (29%) interfaces. This is a preprint (snippet). — [JMIR preprint](https://preprints.jmir.org/preprint/104490)
- Automation bias also appears under time pressure in computational pathology (arXiv). — [arXiv 2411.00998](https://arxiv.org/pdf/2411.00998)

**Alert fatigue**
- A meta-analysis of 44 studies (preprint) put the pooled drug-drug-interaction alert override rate at 79.8% (95% CI 73.0–86.7%), with a range of 55.4–95.7% (snippet). — [JMIR preprint 88578](https://preprints.jmir.org/preprint/88578)
- A JMIR Med Inform (2020) systematic review of 23 articles found average override rates of 46.2–96.2%. — [JMIR Med Inform 2020](https://medinform.jmir.org/2020/7/e15653/)
- Tailoring alerts to the user's role was the most successful way to reduce alert fatigue. — [Hussain et al. 2019, PMC6748819](https://pmc.ncbi.nlm.nih.gov/articles/PMC6748819)
- A 2026 umbrella review found that alert-fatigue measures (quantity, override rate, acceptance rate) are not consistently defined. — [Ray, Wilson et al. 2026](https://www.metrohealth.org/globalassets/metrohealth-documents/population-health-research-institute/ray-wilson-et-al-2026-alert-fatigue-systematic-review.pdf)

**Google PAIR Guidebook, "Explainability + Trust" chapter (fetched)** — [PAIR](https://pair.withgoogle.com/chapter/explainability-trust/)
- Aim for calibrated trust, not maximum trust.
- For categorical confidence (High/Med/Low), "clearly indicate what action a user should take under each category of confidence".
- Showing N-best alternatives works well when confidence is low, because it prompts users to apply their own judgment.
- Numeric percentages assume users understand probability. Novices may not know whether 80% is high, and a system rarely shows 100%.
- Don't show confidence when it wouldn't change the decision, or when a falsely high score could lead users to accept results without checking.
- Explain the "why" in high-stakes cases. Explain the data sources.
- Accept a short-term loss of trust from signalling possible error, because it reduces over-reliance later.

**Microsoft HAX Guidelines** — [HAX guidelines](https://www.microsoft.com/en-us/haxtoolkit/ai-guidelines/); [Microsoft Research](https://www.microsoft.com/en-us/research/publication/guidelines-for-human-ai-interaction/)
- There are 18 guidelines (Amershi et al., CHI 2019), grouped into: initially, during interaction, when wrong, and over time.
- They were validated with 49 design practitioners against 20 AI products.
- Confirmed by the search: G1 "Make clear what the system can do", efficient dismissal, efficient correction, granular feedback, global controls, and notify users about changes.
- The full list below is from training knowledge (snippet-adjacent). Verify the exact wording before quoting: G2 make clear how well the system does what it does; G10 scope services when in doubt; G11 make clear why the system did what it did; G16 convey the consequences of user actions.

**Vendor UI patterns**
- Abridge "Linked Evidence" lets the user highlight text in the AI note. The source passage in the transcript is then highlighted, and the original audio can be replayed (official support article). — [Abridge support](https://support.abridge.com/hc/en-us/articles/30235128433811-Verify-a-Note-With-Linked-Evidence)
- OpenEvidence links answers to underlying literature. It added "EvidenceGrade", a real-time grading and visualisation of the quality of cited evidence (secondary). — [TechTarget](https://www.techtarget.com/healthtechanalytics/news/366645822/OpenEvidence-adds-real-time-evidence-quality-grading-to-AI); [Fierce Healthcare](https://www.fiercehealthcare.com/ai-and-machine-learning/openevidence-launches-medical-ai-copilot-feature-grades-medical-evidence)
- Glass Health markets evidence-cited differentials and A&P drafts (vendor claim). It argues that without visible citations a clinician can only judge style and plausibility, not provenance (vendor-authored). — [Glass Health](https://glass.health/resources/ai-evidence-based-medicine)

### Inferences
1. **Label every AI output as a draft.** Use a persistent "AI draft – check before use" label plus an icon, not just a colour tint, until the CHW accepts it. After acceptance, keep a small "AI-assisted, reviewed by [name]" provenance tag in the record.
2. **Give three cheap actions on each suggestion card: Accept, Edit, Dismiss.**
   - Each should be one tap with a 48dp target (HAX: efficient dismissal and correction).
   - Dismiss should take an optional one-tap reason, such as "not relevant", "wrong", or "already done". This gives granular feedback without adding friction.
   - Avoid an "Accept all" control for clinical items.
3. **Make the basis checkable, as Criterion 4 and Abridge do.** Each AI statement should link to its input: the symptom the CHW entered or said, the transcript snippet or audio, the guideline section such as Nigeria Standing Orders, WHO IMCI or ETAT, or the rule ID. Show "Based on: fever 3 days, fast breathing (you entered)" in front of the explanation, not buried behind it.
4. **Don't show numeric confidence to CHWs.** At most, use two or three categories tied to actions, for example "Clear guideline match → follow" versus "Uncertain → check with supervisor/refer". When uncertain, show 2–3 alternatives rather than one answer (PAIR N-best).
5. **Explanations are not a safety net**, according to the npj eye-tracking study and the JMIR preprint. Safety must come from deterministic danger-sign rules, forced review of high-risk items, and a referral default, not from explanatory text.
6. **Keep interruptive (modal) alerts for danger signs and red-flag rules only.** Everything else should be inline and non-blocking, given override rates of roughly 50–96%. Tailor alerts by role (CHW vs. supervisor).

### Gaps
- I did not fetch the full FDA 2026 guidance text, so the exact Criterion 4 examples (for example, listing inputs, data sources and limitations) are unverified.
- I found no MHRA-specific 2025–2026 guidance on AI CDS transparency UI in this session. MHRA's AI Airlock and its "Software and AI as a Medical Device" programme exist, but I did not check their content.
- I found nothing primary on how Epic or Nabla display draft acceptance or citations. I also found no study of CHWs specifically, in LMICs, interacting with AI-CDS confidence displays.
- The 2025 npj study on clinician variability in trust in XAI was found, but I could not read its findings.

## Q2. How do you never overstate certainty, word suggestions safely, and show when deterministic rules override the AI?

### Takeaway
LLMs stay overconfident even when prompted to hedge. Certainty therefore has to be controlled by the product (rules, templates, fixed wording, abstention), not by the model's prose. When a deterministic safety rule fires, it should visibly outrank and replace the AI suggestion, with a distinct label.

### Cited Findings
- "When Confidence Fails" (arXiv 2026, preprint) found that prompt-based linguistic uncertainty framing "does not meaningfully improve model behavior". Models fail to lower confidence or abstain even when uncertainty is introduced, and open-weight models show "high rates of unsafe confident errors". — [arXiv 2608.09080](https://arxiv.org/abs/2608.09080)
- A 2026 BioData Mining editorial argues that alignment for helpfulness pushes LLMs toward unwarranted certainty (snippet). — [PMC12874690](https://pmc.ncbi.nlm.nih.gov/articles/PMC12874690)
- A clinical QA calibration benchmark found that reasoning models had better accuracy and uncertainty calibration. — [arXiv 2506.10769](https://arxiv.org/html/2506.10769v3)
- A proposed clinical-reasoning rubric scores responses on three things: confidence proportionate to the evidence, distinguishing established from uncertain or missing information, and appropriately qualified language. — [arXiv 2609.37788](https://arxiv.org/pdf/2609.37788)
- PAIR: a falsely high confidence display can cause users to accept results without checking. Signalling possible error trades short-term trust for less over-reliance. — [PAIR (fetched)](https://pair.withgoogle.com/chapter/explainability-trust/)
- HAX: "scope services when in doubt" and "make clear how well the system can do what it does" (verify wording). — [HAX](https://www.microsoft.com/en-us/haxtoolkit/ai-guidelines/)

### Inferences
1. **Use a controlled vocabulary.** The AI should "suggest", "may", or say "consider"; it should never "diagnose" or say "confirmed".
   - Use "Possible: pneumonia. Check: chest indrawing, breathing rate." rather than "The patient has pneumonia."
   - Use "Refer today" or "Refer now" (rule-driven) rather than "Not serious" (the AI should never downgrade urgency on its own).
   - Leave any reassurance ("can be managed at home") to rule or guideline output, not free LLM text.
2. **Make missing information explicit.** Show a "Not yet checked: temperature, MUAC" chip list. If key inputs are missing, the AI output should say it cannot assess, rather than guess.
3. **Make rule overrides visible.**
   - When a deterministic danger-sign or ETAT/IMCI rule fires, show a separate card labelled "Danger sign rule (WHO/national guideline)" with a rule or shield icon, above or replacing the AI suggestion.
   - Grey out or strike through any conflicting AI text with "Overridden by danger-sign rule".
   - Never let AI output show a lower urgency than the rules.
   - Log both the rule result and the AI result.
4. **Keep hedging out of the prompt alone.** Because prompt hedging fails, post-process the output: classify urgency deterministically, map the AI's text to template phrases, and abstain ("Unsure – consult supervisor") when inputs conflict or the model disagrees with the rules.

### Gaps
- I found no direct study of how CHWs or clinicians react to hedged versus confident LLM wording.
- I found no published UI pattern specifically for "rule overrides AI". The inference above is design reasoning, not sourced practice.

## Q3. Which urgency/severity colour systems are colour-blind safe, and how should shape, icon and word be combined?

### Takeaway
Field triage systems pair colour with a name, number and time target (Manchester Triage System) or a three-tier red/yellow/green scheme (WHO/ICRC/MSF IITT). Red/green alone fails for colour-vision-deficient users. Encode urgency redundantly with colour, word, icon shape and position, which NHS and WCAG guidance requires.

### Cited Findings
- The WHO/ICRC/MSF Interagency Integrated Triage Tool uses three colours: red (high acuity, seen immediately), yellow (moderate, seen soon), green (low, can wait). — [WHO IITT](https://www.who.int/tools/triage)
- The Manchester Triage System has five levels, each with a number, name, colour and maximum wait:

  | Level | Name | Colour | Max wait |
  |---|---|---|---|
  | 1 | Immediate | red | 0 min |
  | 2 | Very urgent | orange | 10 min |
  | 3 | Urgent | yellow | 60 min |
  | 4 | Standard | green | 120 min |
  | 5 | Non-urgent | blue | 240 min |

  (snippet from PMC table). — [PMC3395851 table](https://pmc.ncbi.nlm.nih.gov/articles/PMC3395851/table/T2); [Int J Emerg Med table](https://intjem.biomedcentral.com/articles/10.1186/1865-1380-5-6/tables/2)
- The NHS service manual says to make sure what a colour is "saying" is also available in other ways, and not to rely on colour or position alone. It suggests rewording for people who cannot distinguish colours. — [NHS colour](https://service-manual.nhs.uk/design-system/styles/colour); [NHS accessibility: design](https://service-manual.nhs.uk/accessibility/design)
- The NHS warning callout uses a visually hidden prefix, "Important" by default, before its heading, so the meaning is not carried by styling alone. — [NHS warning callout](https://service-manual.nhs.uk/design-system/components/warning-callout)
- NHS care cards (non-urgent, urgent, emergency) are a three-tier pattern for "where to get care". — [NHS care cards](https://service-manual.nhs.uk/design-system/components/care-cards)
- WCAG SC 1.4.1 Use of Colour (A): colour must not be the only visual means of conveying information (spec, not fetched this session). — [NHS checklist 1.4.1](https://nhsuk.github.io/accessibility-checklist/pages/1.4.1-colour%20not-solely-used-as-visual-means)
- NHS Scotland's Turas design system publishes a "status palette" for data visualisation (not reviewed in detail). — [Turas status palette](https://www.turasdesignsystem.nhs.scot/design/data-visualisation/status-palette/)

### Inferences
1. **Use three CHW-facing tiers that mirror IITT/ETAT and WHO IMCI** (pink/yellow/green in IMCI chart booklets). More levels add cognitive load for CHWs.

   | Tier | Word | Icon | Fill / emphasis |
   |---|---|---|---|
   | Emergency | "EMERGENCY – Refer now" | filled triangle with "!" or octagon | solid dark red fill, white bold text |
   | Urgent | "URGENT – Refer today" | circle with clock | amber/yellow fill, near-black text (not white on yellow) |
   | Routine | "Routine – Treat/advise at home" | check or house | green outline or tint, dark text |

2. **Make each tier distinguishable in greyscale.**
   - Emergency is the darkest and fully filled.
   - Urgent is mid-luminance.
   - Routine is outlined or light.
   This survives deuteranopia/protanopia and sunlight wash-out. Always lead with the word, put the icon next to it, and include the action verb ("Refer now").
3. **Use position as well.** Emergency banners go at the top, full width, and never scroll away. Don't rely on position alone either.
4. **For TalkBack**, give the badge an accessible name such as "Urgency: Emergency. Refer now." Don't expose the colour name.

### Gaps
- I found no source that confirms how Manchester or NEWS2 address colour blindness directly, and I did not fetch NEWS2 chart colour details.
- Tested colour-blind-safe hex values for triage palettes need a separate check with a CVD simulator.

## Q4. What do sunlight readability, high-contrast modes, WCAG 2.2 contrast, touch targets, Material 3 on low-end devices and TalkBack require?

### Takeaway
Direct sunlight crushes effective screen contrast to roughly 1.2–3.3:1 on phones, so WCAG AA (4.5:1) is a floor, not a target. Aim for AAA 7:1+ on clinical text, use bold or larger type, solid fills instead of tints, and 48dp targets with 8dp spacing.

### Cited Findings
**Sunlight and ambient light**
- GSMArena's (2012, discontinued) simulated-sunlight test measured phone contrast ratios of about 1.2 to 3.3. — [GSMArena sunlight test](https://www.gsmarena.com/gsmarena_labs_announces_sunlit_legibility_display_test-news-4105.php)
- A patent reports a phone display's contrast under sunshine below 1.75:1 (old STN display). — [USPTO 7853288](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/7853288)
- A 2026 Waterloo/Guelph paper (GI 2026) found that colour-difference JNDs at L*=95 grew about 60% from the dimmest to the brightest surround. The authors argue mobile contrast guidelines may need surround-aware extensions. — [GI 2026 paper](https://cs.uwaterloo.ca/~dvogel/gi2026/papers/1075b.pdf)

**WCAG 2.2 target size (fetched)** — [W3C Understanding 2.5.8](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)
- SC 2.5.8 Target Size (Minimum, AA): targets must be at least 24×24 CSS px, unless spaced so that 24px circles don't intersect.
- SC 2.5.5 (Enhanced) is 44×44 CSS px, and W3C recommends meeting it for important controls.
- Zooming can't be used to claim compliance.

**WCAG contrast criteria (spec, not fetched this session)** — [W3C WCAG 2.2](https://www.w3.org/TR/WCAG22/)
- 1.4.3 Contrast (Minimum, AA): 4.5:1 for text, 3:1 for large text.
- 1.4.6 Contrast (Enhanced, AAA): 7:1, and 4.5:1 for large text.
- 1.4.11 Non-text Contrast (AA): 3:1 for UI components and graphics.
- 4.1.3 Status Messages (AA): status messages must be programmatically determinable without receiving focus (relevant to sync and "saved" toasts).

**Material and Android**
- Touch targets should be 48×48dp with at least 8dp between targets. A 24dp icon can be padded up to 48dp. — [Material density](https://material.io/design/layout/applying-density.html); [Android touch target size](https://support.google.com/accessibility/android/answer/7101858)
- Text contrast should be at least 4.5:1, and 3:1 for non-text elements against their surfaces. — [Android accessibility foundations](https://developer.android.com/design/ui/mobile/guides/foundations/accessibility)
- Compose sets a 48dp minimum touch size by default. — [Compose API defaults](https://developer.android.com/develop/ui/compose/accessibility/api-defaults?authuser=0)
- SAP Fiori (built on M3 colour roles) offers medium- and high-contrast modes, with high contrast at a 7:1 minimum. This is a third-party implementation, not Google's spec. — [SAP Fiori Android accessibility](https://www.sap.com/design-system/fiori-design-android/v25-11/foundations/accessibility)

### Inferences
1. **Body text and critical labels:** at least 7:1. Use near-black (#111 or similar) on white, or white on a dark fill. Avoid light-grey secondary text for anything clinical; keep 4.5:1 only for truly secondary metadata.
2. **Type:** minimum 16px body and 18–20px for key values, with medium or bold weight. Thin weights disappear in glare.
3. **Default to a light theme with an optional "Outdoor / high-contrast" toggle.** The toggle should make all text pure black, add 2px borders on cards and inputs, replace tinted backgrounds with solid ones, and thicken icons.
   - Respect Android's high-contrast text and font-scale settings.
   - Layouts must survive 200% text at 360px with no horizontal scroll.
4. **Don't rely on hue differences.** Under sunlight, JNDs grow, so avoid encoding meaning in subtle tints such as light-green vs. light-yellow backgrounds.
5. **Touch targets:**
   - At least 48×48dp with 8dp spacing for all controls.
   - Use 56dp for primary actions (Accept, Refer) and thumb-zone placement at the bottom of a 360px screen.
   - Put destructive and benign actions apart (Dismiss not next to Accept), and use an undo snackbar rather than a confirm dialog for dismiss.
6. **TalkBack:**
   - Every icon-only button needs a label.
   - Urgency badges should read their word and action.
   - Sync and "saved offline" messages should use polite live regions (SC 4.1.3).
   - Emergency rule banners can use assertive announcements.
   - Keep a logical focus order: urgency first, then the suggestion, then actions.
7. **Low-end devices:**
   - Avoid heavy blur, shadow-only elevation cues (they wash out in sun), large web fonts and animation.
   - Use system fonts or a single subset font.
   - Respect prefers-reduced-motion.

### Gaps
- I found no study that validates the WCAG 7:1 threshold in full sunlight, or a recommended contrast specifically for outdoor CHW use.
- I did not fetch current m3.material.io contrast-level (standard/medium/high) specs directly.
- I did not research TalkBack usage rates among Nigerian CHWs, or how well local-language TTS is supported.

## Q5. What should offline-first/PWA sync UX look like: status indicators, queued items, conflict states?

### Takeaway
Google's Open Health Stack has CHW-specific sync guidance:
- The primary workflow must work fully offline.
- Show a neutral (not error-styled) status bar only where synced content matters.
- Use progress bars rather than spinners.
- Show contextual "last updated" timestamps.
- Give a "Sync now" option, and write specific, actionable failure messages.
CHT treats offline as the default. Conflict resolution guidance is thin and has to be defined per data type.

### Cited Findings
**Google Open Health Stack "Design Guidelines for Offline & Sync" (fetched)** — [OHS offline-sync guideline](https://developers.google.com/open-health-stack/design/offline-sync-guideline)
- Design CHW apps offline-first, and make sure users can complete their primary workflow offline.
- Tell users how often they need to go online to sync.
- Status bar states:

  | State | Bar colour | Icon and label |
  |---|---|---|
  | Offline | grey, "don't style it as an error" | "offline" |
  | Syncing | light blue | sync icon, "syncing" |
  | Sync complete | light grey | checkmark, "sync complete" |
  | Sync failed | light yellow | failure icon, "sync failed" |

  If a failure is caused by having no connectivity, show "offline" instead of "failed".
- Show the status bar only on screens whose content changes after sync (task list, patient search, patient card).
- Reassure the user with "Updates will be uploaded when the device reconnects".
- Use contextual timestamps, for example "Patient card was last updated today at 12:31pm". Avoid excessive precision for data older than 24 hours, and don't show a timestamp on every field.
- Use percentage progress bars, not spinners, so stalls are visible.
- Treat the initial sync as an onboarding step that states the duration, where to sync, and whether the app must stay open.
- Choose intervals by setting (for example, every 12 hours in community settings, every 15 minutes in facilities). Prioritise current-workflow data such as a record just completed for handoff.
- Put "Sync now" on a manual sync page and on the patient card. Don't let users choose specific data to sync.
- Failure messages should explain what happened and why, give step-by-step fixes, a second set of fixes, and a help contact. Never use "Something went wrong".
- Use a friendly, non-alarmist tone for reminders.

**Community Health Toolkit (CHT)**
- CHT is designed so it "never relies on an internet connection for day to day tasks". It detects a new connection and tries to sync immediately.
- It warns against relying on device connection-status APIs to make sync decisions.
- Its sync states are Unknown, Disabled, InProgress and Success (snippet).
- [CHT offline-first](https://docs.communityhealthtoolkit.org/core/overview/offline-first); [CHT concept](https://docs.communityhealthtoolkit.org/technical-overview/concepts/offline-first/)

**Conflicts**
- General guidance is that no single conflict policy fits all fields; define it per domain or field (secondary). — [DZone](https://dzone.com/articles/offline-first-sync-conflict-resolution)
- Dynamics 365 Field Service resolves conflicts at table level, not field level. — [Microsoft Learn](https://learn.microsoft.com/en-us/dynamics365/field-service/mobile-power-app-system-offline-sync)

### Inferences
1. **Offline AI degradation:**
   - The deterministic danger-sign and triage rules must run on-device offline.
   - LLM drafts that need the server should show "AI suggestion will be added when online. Danger-sign check done on this phone." The CHW must never be blocked.
   - Queued AI requests should show as a "Waiting for connection" chip on that encounter.
2. **Per-record status chip** on encounter or patient cards:
   - "Saved on phone" (neutral icon)
   - "Sending…" (progress)
   - "Sent ✓ 12:31"
   - "Not sent – tap to retry" (amber + icon + word)
   Add a global count, for example "3 visits waiting to send", on home or task screens only.
3. **Show "Saved" immediately on every save**, independent of the network, via a polite live-region announcement.
4. **Conflicts:**
   - Make clinical observations append-only, so each visit is its own record and true conflicts are rare.
   - For editable demographic fields, use last-write-wins plus an audit trail. Only surface a conflict to the user when two people changed the same clinical field: "Changed on another device by [name] at [time] — keep yours / keep theirs".
   - Never silently drop an accepted AI suggestion or a referral.
5. **Freshness of AI outputs:** if a draft was generated with an older guideline or model version, show "Generated [date] — guideline v[x]". This aligns with HAX "notify users about changes".

### Gaps
- I found no CommCare-specific conflict or sync UX documentation in this session, and no CHT documentation of conflict-resolution UI.
- I found no PWA-specific (web.dev) offline-pattern fetch this session. Standard Background Sync and service-worker patterns apply, but were not re-verified.
- I found no evaluation data on which sync indicators CHWs actually understand in Nigerian settings.
