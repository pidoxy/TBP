# Frontline community-health and digital-triage app UX patterns (for the AidCare redesign)

Scope: screen-level patterns from CHT/Medic, CommCare, ePOCT+/ALMANACH/IeDA, D-tree, Living Goods, Simprints, Ada, and NHS 111 / the NHS design system, plus evaluation findings. The context is Nigerian CHWs on low-end Android at 360px width. Research date: 2026-11-26. About 17 tool calls were made. The medRxiv full text for the ePOCT+ DYNAMIC trial returned 403, so those figures come from search snippets only.

## How do CHT/Medic, CommCare, ePOCT+/ALMANACH/IeDA, D-tree, Living Goods, Simprints, Noora structure assessment forms and danger-sign screens?

### Takeaway
The mature CHW tools share one pattern. Questions are grouped into short, labelled batches ("Danger Signs" is its own group). Choices use vertical radio lists. Danger signs are checked first, at every visit. The visit ends on a summary page with a fixed order: patient, visit, signs, referral warnings, treatment, follow-up, then Submit. Red is reserved for danger signs and referral. Strictly linear "all steps in order" flows cause friction under heavy patient load, and workers skip effortful measurements (vital signs) even when the tool asks for them.

### Cited Findings
- **CHT form guidance.** Group related questions because "users think in batches". Example groups are "Visit Details" and "Danger Signs". Order questions as a conversation would flow, and ask only what is required. — [CHT Best Practices](https://docs.communityhealthtoolkit.org/design/best-practices/)
- **CHT input rules.**
  - Stack radio buttons and checkboxes vertically in one column.
  - Use radios for lists under seven options and dropdowns only for longer lists.
  - Put no placeholder or helper text inside fields, because a filled-looking field may be skipped by mistake.
  - Match the field length to the expected answer.
  - Add images where they help explain a question.
  - Keep form titles to about 40 characters, with no patient name and no generic words like "Visit".
  — [CHT Best Practices](https://docs.communityhealthtoolkit.org/design/best-practices/)
- **CHT summary page.** Fixed section order: Patient details, visit information, signs and symptoms, referral warnings, diagnosis and treatment, healthy tips, follow-ups, then the Submit button. The form is not submitted until the user scrolls to the end and taps Submit, and a reminder about this sits at the top. A section header shows only when the section has content. — [CHT Best Practices](https://docs.communityhealthtoolkit.org/design/best-practices/)
- **CHT colour coding.** Use bright red "only to call out important things like warnings and danger signs". Section headers are 18px bold, each with its own white icon on the left. Suggested header colours are yellow #e2b100 (patient details), blue #6b9acd (visit information), lime #b5bd21 (child health), red #e00900 (warnings) and green #75b2b2 (follow-up). The principle is "use color to add meaning, not decoration". — [CHT Best Practices](https://docs.communityhealthtoolkit.org/design/best-practices/)
- **CHT icon library.** More than 60 free workflow icons (ANC, PNC, iCCM, immunization), plus hierarchy icons for hospital, CHW area, facility, family and person. — [CHT Best Practices](https://docs.communityhealthtoolkit.org/design/best-practices/); [CHT Design System](https://docs.communityhealthtoolkit.org/design)
- **Living Goods Smart Health (built on CHT).** The home screen is "a smart task list". Each task carries patient or family context, a due date and "a step-by-step guide for the action". Workflows include high-risk pregnancy screening. The design came from field visits and co-design with CHWs in Uganda. These sources are self-published by Medic and Living Goods. — [Medic](https://medic.org/stories/we-built-the-mobile-app-that-health-workers-deserve/); [Living Goods](https://livinggoods.org/what-we-do/digitalhealth/)
- **Smart Health scope.** The app organises tasks, guides diagnostic assessments and helps determine medicines and doses. — [Gavi](https://gavi.org/vaccineswork/how-technology-helps-health-workers-deliver-essential-care-developing-countries)
- **D-tree Jamii ni Afya (Zanzibar, national scale since 2018).** The app prompts CHWs to check danger signs at every antenatal and postnatal visit. It automatically schedules a follow-up visit at a set time after a referral. It also plays recorded ministry health dialogues that the CHW then discusses with the client. — [JMIR Med Inform 2023](https://medinform.jmir.org/2023/1/e48097); [D-tree brief](https://www.d-tree.org/wp-content/uploads/2022/05/Jamii-ni-Afya-Program-Brief-_-Final.pdf)
- **D-tree referral level.** CHVs refer to the appropriate level of facility depending on how severe the danger sign is. — [D-tree](https://www.d-tree.org/how-caregivers-are-changing-the-path-of-children-in-zanzibar/)
- **IeDA/REC eIMCI (Burkina Faso, 21 health workers, 10 facilities) is strictly linear.** Staff must finish all questions for one symptom before moving to the next, and "you are obligated to follow all the steps in order until the end". Paper allowed skipping and returning. Most staff found the order logical; two wanted it to follow their usual consultation sequence. — [Burkina Faso eIMCI qualitative study, PMC6489291](https://pmc.ncbi.nlm.nih.gov/articles/PMC6489291/)
- **IeDA danger-sign wording.** Caregivers found some phrases hard to understand, including "vomits everything" and "convulsion". The rule that fever above 37.5 °C in infants under 2 months triggers referral led to perceived over-referral. — [PMC6489291](https://pmc.ncbi.nlm.nih.gov/articles/PMC6489291/)
- **ePOCT+ design process.** The tool was built on IMCI and refined through clinician interviews, observation of consultations and a Delphi survey of 30 Tanzanian health workers. The authors cite poor usability of earlier decision-support tools as a reason for the redesign. — [medRxiv 2022](https://medrxiv.org/content/10.1101/2022.09.02.22279524v1.full-text)
- **ePOCT+ data from Rwanda (20,085 consultations, 16 health centres).** Effortful measurements were often missing: respiratory rate (43%), heart rate (37%) and SpO2 (33%). The authors attribute this to clinicians underestimating these signs under heavy patient load. These figures come from a search snippet; I could not open the source. — [data.unisante.ch](https://data.unisante.ch/catalog/58)
- **ePOCT+ acceptance study (Tanzania and Rwanda).** Interviews asked whether some pathways require "additional questions, which may prolong the consultation". I did not find the final result. — [Research Square supplement](https://assets-eu.researchsquare.com/files/rs-7753943/v1/30c354cbcc788fdc1e8a6dd0.docx)
- **Fingerprint identification in a Uganda TB household study.** Success rates declined over time. CHWs found the technology acceptable in principle, but their intent to use it was tempered by its perceived inconsistency. — [PMC6265600](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC6265600/)
- **Patient identity management challenges.** An OpenHIE document lists community acceptability, people bypassing the duplicate flag, and time-consuming record adjudication. — [OpenHIE DUC](https://wiki.ohie.org/download/attachments/125337725/DUC%20Patient%20Identity%20Management%20Aug%202022.pdf?api=v2)

### Inferences
- For AidCare's guided question screen, the evidence favours "one batch per screen" over strictly one question per screen. Each screen holds a short labelled group (for example "Danger signs", 3–6 yes/no items as vertical full-width toggles). Grouping follows CHT guidance, while forced one-by-one linear stepping drew complaints in Burkina Faso. One question per screen still suits single high-stakes items, voice-first input and low-literacy users.
- Danger signs should be the first screen of every assessment, as in D-tree and IMCI. Any positive danger sign should short-circuit to the referral result instead of continuing the full interview (compare Ada's "roadblock" below).
- Worker-facing wording needs plain local-language phrasing, with an example or picture for terms like "convulsion" and "vomits everything". AidCare's Pidgin, Hausa, Yoruba and Igbo strings should be tested with caregivers, not only CHWs.
- Effortful vitals get skipped. Mark them optional with "not measured" as an explicit choice, and state on the result how missing vitals affect confidence. Do not hard-block on them; that only invites fake values.
- Show a back or edit affordance on each step, plus a summary review before submit, to restore the paper-style "go back" flexibility that IeDA lacked.

### Gaps
- I found no published screen specs or usability data for Noora Health's digital tools, or for CommCare's form-level UI (question-list vs one-per-screen modes) within this budget.
- I found no ePOCT+ screen-level UX study (layout, time per screen). The DYNAMIC trial full text was blocked (403).
- I found no Simprints-specific duplicate-rate figures.

## How do Ada, Babylon/eMed, K Health, Infermedica, NHS 111 online present results, urgency levels and "where to go"?

### Takeaway
Consumer triage tools collapse many internal urgency levels into three user-facing tiers: home care, see a clinician (with a time window), and emergency. Each tier carries one explicit action heading ("Call 999 if:", "See a doctor within the next few hours"), not colour alone. Emergencies interrupt the flow immediately, and the emergency card carries no extra links.

### Cited Findings
- **Ada advice levels.** Ada has 8 internal advice levels, each with its own text. Per-condition advice collapses to 3 labels: "Can usually be managed at home", "Seek Medical Advice" and "Seek emergency care". The texts include time windows, for example "See a doctor within the next few hours", "within 2-3 days" or "a routine appointment is probably fine". The top level says the safest option is to call an ambulance. Each text includes safety-net wording such as "sooner if symptoms worsen or new symptoms appear". — [Ada Assess IFU](https://ada.com/ifu/ada-assess/)
- **Ada report structure.** The report lists present and absent findings, the likely conditions with an estimated likelihood each, an overall advice level and a per-condition advice level. It offers PDF download and an optional clinician handover with consent. — [Ada Assess IFU](https://ada.com/ifu/ada-assess/)
- **Ada roadblock.** For red flags such as suicidal ideation or heart-attack-like chest pain, a "roadblock" stops the assessment and tells the user to seek care now. The user can still choose to continue. — [Ada Assess IFU](https://ada.com/ifu/ada-assess/)
- **Ada urgency accuracy.** Urgency advice matched the vignette gold standard exactly in 63% of cases, and the 8 levels map onto standard triage categories. — [medRxiv 2020](https://www.medrxiv.org/content/10.1101/2020.06.16.20132845.full.pdf)
- **NHS care cards.** Three tiers:
  - Non-urgent (blue): contact a GP or pharmacist.
  - Urgent (red): act quickly but not an emergency, such as an urgent GP appointment, 111 or a walk-in centre.
  - Emergency (red and dark grey): call 999 and/or go to A&E. It may carry one action link to find the nearest A&E and no other links.
  — [NHS pattern: help users decide when and where to get care](https://service-manual.nhs.uk/design-system/patterns/help-users-decide-when-and-where-to-get-care); [NHS care cards](https://service-manual.nhs.uk/design-system/components/care-cards)
- **NHS card headings.** Use one clear call to action as the heading ("Speak to a GP if:", "Call 111 if:") followed by bullets. Do not rely on colour, because the heading must say what to do. Each heading carries hidden urgency text for screen readers. Bullets are short and specific ("a child aged 5 years or younger", not "a young child"). Urgent cards may end with a catch-all bullet. Signpost one service in the heading, or at most two. — [NHS pattern](https://service-manual.nhs.uk/design-system/patterns/help-users-decide-when-and-where-to-get-care)
- **NHS multiple cards.** Order adjacent cards by likelihood and seriousness: a head-injury page starts with the emergency card, a headache page with the non-urgent card. Users overlook text placed between components. Do not use care cards on question pages; use an interruption page for "get help now". — [NHS pattern](https://service-manual.nhs.uk/design-system/patterns/help-users-decide-when-and-where-to-get-care)
- **NHS card testing.** In testing, a single call-to-action heading made scanning users stop, read the card and understand what to do. The cards were retested in 2026 and the guidance updated. — [NHS pattern](https://service-manual.nhs.uk/design-system/patterns/help-users-decide-when-and-where-to-get-care)
- **NHS 111 online dispositions.** The "disposition" (end-of-triage page) states the care needed and the next steps. For some dispositions it is replaced by a recommended local service from the Directory of Services. An emergency disposition goes straight to the Call 999 screen with no service search. — [111 online DoS Profiling Guide](https://111online.github.io/nhs111-resources/files/111%20online%20DoS%20Profiling%20Guide%20V2.0.pdf)
- **NHS 111 online scale.** In 2024–25, 9% of completed triages (704,600 users, about 1,900 a day) were told to call an ambulance. — [NHS England flow diagram 2024-25](https://www.england.nhs.uk/statistics/wp-content/uploads/sites/2/2025/05/111-online-flow-diagram-2024-25.pdf)
- **NHS 111 online assessments.** The team changed how the 999 instructions are presented after usability testing, which included users with accessibility needs and favoured in-context research. A beta reassessment asked for more research on users' reactions to their disposition and whether people with impairments can follow its steps. — [GOV.UK live assessment](https://gov.uk/service-standard-reports/nhs-111-online-live-assessment); [Beta reassessment](https://www.gov.uk/service-standard-reports/111-online-get-urgent-help-with-111-online-beta-reassessment)

### Inferences
- **AidCare result card.** Use three tiers in a CHW-relevant vocabulary: "Refer now (emergency)", "Refer to PHC today / within 24h" and "Treat and follow up at home". The heading is the action itself ("Take to General Hospital now if:"), with colour and icon as reinforcement only. Reasons appear as short bullets, and every tier carries a safety-net line ("Come back / refer if ...").
- **Emergency tier.** It should interrupt the flow as soon as a danger sign is captured, as Ada's roadblock and the NHS 999 screen do. It shows one primary action (call or transport and referral note) and no secondary links. The CHW may continue documenting, but only after the emergency action is shown.
- **Uncertainty.** Showing condition likelihoods (as Ada does) is lower priority for CHWs than the disposition and actions. IeDA staff found negative classification labels like "Fever: no malaria" unclear, so state what to do rather than what it is not.

### Gaps
- I did not research Babylon/eMed, K Health or Infermedica result-screen specifics within budget. Babylon's consumer app is defunct (Babylon entered administration in 2023), so its patterns are of historical value only. That is from background knowledge and was not re-verified here.
- I found no published usability data on Ada's result screen layout (colour, order).

## What did usability studies and evaluations find (CHW errors, time-to-complete, adherence, readability)?

### Takeaway
Speed and device reliability dominate CHW satisfaction. Digital decision support modestly improves prescribing but often does not make workers complete the full assessment. Colour-only urgency cues fail with CHWs. Duplicate paper reporting and missing offline or power resilience erode use.

### Cited Findings
- **IeDA/REC, Burkina Faso.**
  - Slowness was the main barrier: all participants raised it, about 35 mentions, and it lengthened caregiver waiting time.
  - Opinions on consultation length were split (7 interviews and 2 focus groups said longer, 4 interviews and 2 focus groups said shorter). Focus groups concluded the tool was faster than well-run paper IMCI but slower than routine care.
  - Uptake fell during emergencies, staffing shortages and peak attendance.
  - Duplicate paper registers doubled the workload.
  - Tool classifications did not match register categories.
  - Power cuts stopped work, and staff feared data loss.
  - The 2-day training was judged too short.
  — [PMC6489291](https://pmc.ncbi.nlm.nih.gov/articles/PMC6489291/)
- **Burkina Faso perceived impact.** Health workers saw antibiotic prescribing and guideline adherence improving. — [BMC Public Health 2019](https://bmcpublichealth.biomedcentral.com/track/pdf/10.1186/s12889-019-6692-6)
- **ALMANACH, Tanzania.** Health workers rated it positively; most said it simplified work and reduced antibiotic prescribing. Health-system constraints shaped uptake. — [PMC4396573](https://pmc.ncbi.nlm.nih.gov/articles/PMC4396573)
- **DYNAMIC Tanzania cluster trial (ePOCT+, 2024 preprint).** The digital tool only slightly raised the proportion of 14 key IMCI symptoms and signs assessed, and most were still assessed infrequently. Antibiotic prescribing fell and became more appropriate. The authors call for new approaches to clinician motivation and work environment. These findings come from a search snippet; the full text was blocked. — [medRxiv 2024](https://medrxiv.org/content/10.1101/2024.04.05.24305394v1.full-text)
- **Medic and YUX task-list study (12 CHWs and supervisors, Kenya and Zanzibar, Oct–Nov 2025).**
  - CHWs prioritise real community emergencies first, then clinical danger signs, then scheduled app tasks, a hierarchy the app did not capture.
  - Colour alone failed: some did not understand a red indicator until asked to focus on it.
  - The winning prototype used red priority indicators, which CHWs read as "today".
  - Refinements paired colour with typography, raised contrast and fixed language barriers and accessibility issues in filter menus.
  — [Medic, Dec 2025](https://medic.org/stories/colors-cues-and-co-creation-designing-task-lists-ui-for-real-world-chw-priorities/)
- **CommCare, Bihar.** Each extra point of CommCare proficiency score was associated with about +0.5 in care quality score. — [JMIR mHealth 2015](https://mhealth.jmir.org/2015/2/e61)
- **CommCare hypertension app, Guatemala.** Mean SUS scores were above 70, and training was flagged as a concern. — [JMIR Formative 2026](https://formative.jmir.org/2026/1/e75471)
- **CHW usability instrument, Rwanda.** A 22-item CHW mHealth Usability and Acceptability Assessment Tool was developed. It is a candidate instrument for AidCare field tests. — [JMIR mHealth 2026](https://mhealth.jmir.org/2026/1/e64916/)
- **CHWs in São Paulo.** Usability was measured by scored data-entry errors. User dissatisfaction was judged possibly a bigger barrier than the errors themselves. — [PMC4464193](https://pmc.ncbi.nlm.nih.gov/articles/PMC4464193)
- **Kenya community health volunteers.** First-time phone users were anxious at first, and confidence grew over time. — [JMIR mHealth 2017](https://mhealth.jmir.org/2017/12/e182)
- **South Africa ward-based outreach teams.** When an mHealth app (household profiling, enrolment, referral) ended, CHWs reverted to paper and were upset. — [PMC8789095](https://pmc.ncbi.nlm.nih.gov/articles/PMC8789095)
- **Ethiopia eCHIS.** Health worker education level was a constraint on uptake. — [PMC10282640](https://pmc.ncbi.nlm.nih.gov/articles/PMC10282640)

### Inferences
- Perceived speed is the top UX metric for AidCare. Every screen should render offline-first. The LLM result should stream or show a deterministic rules-based danger-sign result immediately, while the AI explanation loads.
- If AidCare's output does not map onto the Nigerian NHMIS/PHC register categories, CHWs will double-document. Use register-aligned classification labels and an export or print view.
- Do not expect the tool alone to enforce full assessments. Make the minimum safe set (danger signs) mandatory and fast, and keep the rest optional.
- Field-test with the Rwanda 22-item tool or SUS, and log time per screen and skipped items.

### Gaps
- I found no quantitative per-screen time-to-complete or error-rate data for CHT or CommCare forms.
- I found no readability (grade-level) studies of CHW app content.

## Patterns for patient search, registration, household lists and task queues on low-end phones

### Takeaway
CHT-style apps organise people in a place hierarchy (area, household, person). The home screen is a prioritised, due-date-sorted task list, and person profiles show condition cards rather than raw history. Biometric identification helps deduplication but is unreliable in the field and adds adjudication work.

### Cited Findings
- **CHT task rows.** Each row shows a task-type icon, the person or family name in bold, the task title and days remaining in the top right. Overdue dates are red, rows are sorted by due date, and a completed task becomes a report with the same icon and title. — [CHT Best Practices](https://docs.communityhealthtoolkit.org/design/best-practices/)
- **CHT condition cards.** These surface key computed or submitted information on a person or household profile. Card titles name the condition (and "Past Pregnancies" for history), labels stay on one line, and fields update as data arrives. Cards are shown or hidden at the right time (for example, until treatment is complete). Several past conditions are summarised into one card, because "more info isn't necessarily better". Icons are 30×30px. — [CHT Best Practices](https://docs.communityhealthtoolkit.org/design/best-practices/); [CHT condition cards](https://docs.communityhealthtoolkit.org/building/condition-cards/)
- **CHT core framework.** Features include person and family profiles, care follow-up tasks, and a Targets tab and dashboards for CHW and supervisor performance. — [CHT core framework PDF](https://static1.squarespace.com/static/5bd25eea65a707ad54c1e8ca/t/5db502b9628b613d418ce7be/1572143837269/Core+Framework+Overview.pdf); [CHT Targets](https://docs.communityhealthtoolkit.org/apps/features/supervision/)
- **Task filtering.** The Medic 2025 prototype added filter by priority or due date and sort by "Due Today/Overdue". — [Medic, Dec 2025](https://medic.org/stories/colors-cues-and-co-creation-designing-task-lists-ui-for-real-world-chw-priorities/)
- **Living Goods registration.** Living Goods merged its separate household-registration apps into one Smart Health app with automated care workflows and dashboards. — [Medic](https://medic.org/stories/we-built-the-mobile-app-that-health-workers-deserve/)
- **Fingerprint matching, Kenya HIV clinic.** Prior users of fingerprint systems had higher odds of accepting the technology (OR 3.57). — [PMC4356282 / related](https://pmc.ncbi.nlm.nih.gov/articles/PMC4356282); see also [PMC6265600](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC6265600/)

### Inferences (actionable per screen, 360px)
- **Patient list / home.**
  - Default to a task queue, not an alphabetical list.
  - Group by "Refer now / Due today / Overdue / This week". Each group has a text label plus colour, because colour alone failed in the Medic study.
  - Each row is one line: icon, bold name, task title, and right-aligned "2 days overdue". Tap target is at least 48px.
  - A search bar is pinned on top. Search by name, phone or household head, with fuzzy matching for spelling variants of Nigerian names.
  - A household grouping toggle lets workers expand a household into its members.
- **Registration.** Ask the minimum fields (name, sex, age or DOB with an "estimated age" option, household, phone). Before creating a record, run a duplicate check showing likely matches. Avoid making biometrics mandatory, given Uganda's field reliability data.
- **Patient record.**
  - Header: name, age, sex, household and village.
  - Then active condition cards: current referral status, pregnancy, last triage result with its urgency tier.
  - Then a single primary "New assessment" action.
  - Then collapsed history.
  - Show a pending referral follow-up as a task, as D-tree auto-schedules it.
- **Guided question.**
  - One short labelled group per screen, with a progress indicator ("Step 2 of 5: Danger signs").
  - Large vertical yes/no/"not sure" buttons and an optional picture.
  - A speaker icon reads the question aloud in the selected language.
  - Back is always available. No placeholder text inside inputs. Danger signs come first.
- **Result card.**
  - Action-first heading, with colour plus icon plus text tier label (as NHS hides urgency text for screen readers; AidCare should make it visible).
  - 3–5 bullet reasons, safety-net "refer if" bullets and treatment or dose steps.
  - Emergency results show only one primary action.
  - Order is disposition first, then reasons, then treatment, then follow-up date, matching the CHT summary order.
- **Referral.**
  - A generated referral slip with the destination facility level, danger signs found, vitals, treatment given and time.
  - Share via WhatsApp/SMS/print.
  - An automatic follow-up task 24–48h later to confirm the patient reached the facility, mirroring D-tree.
  - Show status on the patient record (Referred, Arrived, Outcome).

### Gaps
- I found no Nigeria-specific CHW app UX evaluations (for example, of state eCHIS or CommCare deployments in Nigeria) in this budget.
- I found no published data on fuzzy-name search performance, or on how CHWs search records (by name, phone or household), in CHT or CommCare.
- I could not confirm whether CHT forms default to one-question-per-page. The best-practices page gives no rule on the number of questions per screen.
