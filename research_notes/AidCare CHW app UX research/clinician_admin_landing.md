# Clinician queues, org admin and audit logs, landing pages and public symptom-checker entry (AidCare redesign)

Research done 2026-11-26. About 18 tool calls. Primary sources (vendor docs, NHS service manual, Ada IFU) are preferred. Where only secondary or self-reported material was found, that is stated.

## Clinician queue: how triage and referral inboxes prioritise escalated cases, show status filters and support fast review

### Takeaway
Real clinical worklists follow one pattern: a single list filtered by worklist type, service or clinician, a priority flag on each row, and a review screen that ends in a small fixed set of outcomes ("accept", "accept and book later", "return with advice") recorded with a comment. For AidCare, a CHW-escalation queue should copy the NHS e-RS outcome model and the OpenMRS priority and status model, with colour-coded priority that is never colour alone.

### Cited Findings
- **NHS e-RS, Referrals for Review worklist.** Clinicians pick a worklist type ("Referrals for Review"), filter by service, specialty, clinician or location, and set Referral Type = "Triage" to show only triage (RAS) referrals. "Hide filters" frees space, and filtering returns results faster — [NHS Digital quick guide for clinicians reviewing RAS referrals](https://nhsd-proxy.openprescribing.net/services/e-referral-service/document-library/quick-guide-for-clinicians-reviewing-ras-referrals)
- **e-RS review screen.** Opening a referral (UBRN) shows a clinical information summary, a "Related Referrals" link at bottom left, and a "Record Triage Outcome" button at bottom right that opens a pop-up: choose an outcome from a drop-down, add comments, optionally attach a file, then Submit — [same guide](https://nhsd-proxy.openprescribing.net/services/e-referral-service/document-library/quick-guide-for-clinicians-reviewing-ras-referrals)
- **e-RS outcomes are a closed set:** "Refer/Book Now", "Accept and refer/book later" (goes to admin's Appointments for Booking worklist with instructions), and "Return to referrer with advice" (comments explain why no appointment is needed and what to do next) — [same guide](https://nhsd-proxy.openprescribing.net/services/e-referral-service/document-library/quick-guide-for-clinicians-reviewing-ras-referrals)
- **e-RS referrer-side lists.** Referrers have status worklists such as "Rejected / Triage Response", "Letter outstanding", "Incomplete" and "Advice and guidance", filterable by referrer or organisation — [NHS England e-RS long read](https://england.nhs.uk/long-read/e-referrals). A returned triage shows with status "Triage Response" — [BNSSG Remedy](https://remedy.bnssg.icb.nhs.uk/adults/advice-guidance-for-gps/ras-on-ereferral)
- **e-RS advice-and-guidance status.** "Referrer to Review Response" tells the GP practice to act. Responses stay on the worklist for up to six months — [NHS Digital A&G for referrers](https://digital.nhs.uk/services/e-referral-service/document-library/advice-and-guidance-for-referrers)
- **e-RS at high volume.** NHS Digital advises filtering by specialty, location or service, with a "Reset all filters" control — [NHS Digital outpatient recovery guidance](https://digital.nhs.uk/services/e-referral-service/guidance-on-how-e-rs-can-support-the-management-of-referrals-during-outpatient-recovery)
- **Epic In Basket.** The In Basket icon gets a coloured background when high-priority messages are waiting. Senders set High or Low priority. Folders are created by message type (e.g. a Results folder) and differ by role, and users can reorder folders — [UMass "Using the In Basket"](https://cms-tenant.umassmed.edu/globalassets/office-of-undergraduate-medical-education-media/ehr-c/using-the-in-basket.pdf); [Hopkins Epic tip](https://medicine-matters.blogs.hopkinsmedicine.org/2019/04/epic-tip-of-the-week-9)
- **Epic results need an explicit close.** The clinician must select "Mark Reviewed" to remove a result from the In Basket — [UMass guide](https://cms-tenant.umassmed.edu/globalassets/office-of-undergraduate-medical-education-media/ehr-c/using-the-in-basket.pdf)
- **Epic coverage rotation.** A family-medicine team set up a rotation where physicians cover colleagues' high-priority categories (high-priority calls and portal messages, refills). All four pilot physicians reported less burnout. This is a small pilot — [Annals of Family Medicine 2024](https://www.annfammed.org/content/22/3/260)
- **OpenMRS O3 Service Queues.** Each queue entry has a priority (spec examples: Urgent, Expedited, Normal), a status (e.g. Waiting, "Waiting for Admission", Transfer) and a start timestamp. Statuses can be global or per queue — [OpenMRS Queues App Functional Spec](https://openmrs.atlassian.net/wiki/x/xA2bAQ)
- **OpenMRS emergency setting.** The app has an `emergencyPriorityConcept` setting and a default waiting status. Changing priority or status in the UI moves the patient's position in the queue — [esm-service-queues-app README](https://raw.githubusercontent.com/openmrs/openmrs-esm-patient-management/HEAD/packages/esm-service-queues-app/README.md)
- **KenyaEMR 3.x (O3-based, African deployment).** The queue shows colour-coded priority flags per patient so staff can spot urgent cases — [KenyaEMR Service Queues SOP, March 2024](https://kenyahmis.org/wp-content/uploads/2024/04/SOP-KenyaEMR3.x-Service-Queues_March-2024-Final-1.pdf)
- **OpenMRS localisation gap.** A planning page notes priorities and statuses were hard-coded in English, with a plan to load them from the backend (O3-2686). Whether this shipped is unconfirmed — [OpenMRS Service Queues Improvements](https://openmrs.atlassian.net/wiki/spaces/projects/pages/381026394)

### Inferences
- **Queue layout:** one table or list, default sort by priority (Emergency > Urgent > Routine) then by wait time, oldest first. Status tabs could be "Needs review", "Awaiting CHW", "Closed" (or New / In review / Returned to CHW / Referred / Closed), with filters for facility (PHC), CHW, urgency and date. Include a visible "Reset filters" and a collapsible filter bar (e-RS "Hide filters").
- **Each row shows:** urgency badge (colour plus text label), age and sex, presenting complaint, red-flag chips, submitting CHW and PHC, time since escalation, and AI-suggested level against the CHW's level when they differ.
- **Review screen:** a two-column summary. Left: CHW intake, vitals, transcript or audio. Right: AI suggestion with reasoning and guideline reference. Put a sticky "Record outcome" action at bottom right (e-RS) with a closed set of outcomes: Agree and advise CHW / Refer to facility now / Return to CHW with advice / Escalate to emergency. Make a comment required for return and override outcomes.
- **Close explicitly:** require a "Mark reviewed" action (Epic) so nothing leaves the queue silently. Log every outcome to the audit log.
- **Coverage:** offer a "covering for" or shared-queue mode per facility (Epic rotation), since Nigerian PHC clinicians are few.
- **Localisation:** keep status and priority labels in data, not code, so Hausa, Yoruba, Igbo and Pidgin labels work. OpenMRS shows the cost of hard-coding.

### Gaps
- No public UI documentation found for Halo, Hospify, Jiva or Helium Health clinician queues. Helium Health is described in secondary sources as an EMR or HMS used by 230–300+ facilities, with inconsistent figures ([Techpoint](https://techpoint.africa/2019/08/13/helium-health-feature/), [MIT Solve](https://solve.mit.edu/solutions/28661)), but no screens. Mobbin or Page Flows were not accessed (login-gated).
- e-RS row columns and urgent / 2WW / routine display were not documented in the guide fetched.
- Epic's exact visual treatment comes only from institutional training PDFs, and it varies by organisation and version.

## Admin: team invites with roles, role explanations, deactivation, and append-only audit logs (filters, density, export)

### Takeaway
Best practice: invite by email in bulk with role(s) chosen at invite time, plus an inline role explanation and a link to a permissions table. Invites expire, and pending invites appear as a filter. Deactivation means "suspend": access is lost immediately, but the person stays visible and filterable. Audit logs are read-only lists of actor, action, target, time and location, with structured filters (action, actor, date range) and CSV/JSON export that respects the active filters. Exports are themselves audited.

### Cited Findings
- **Stripe invite flow.** Team tab, then "Add member". Enter one or more emails separated by space or comma so they all get the same roles. Select roles (users can hold several), with a pointer to review what each role can and can't do and to "Grant the lowest permission required". Review, then "Send invites" — [Stripe docs: Start a team](https://docs.stripe.com/get-started/account/teams)
- **Stripe invites expire** after 10 days. Roles are edited later from the row overflow menu (⋯ → Edit) — [Stripe docs](https://docs.stripe.com/get-started/account/teams)
- **Stripe Security history** logs team members' activity for the past 180 days — [Stripe docs](https://docs.stripe.com/get-started/account/teams)
- **Stripe role limits.** An access-management admin role can invite, edit and remove members but can't grant Administrator or Super Administrator. Stripe warns that invite-capable roles are an attack path if an account is compromised — [Stripe User roles](https://docs.stripe.com/get-started/account/teams/roles) (via search summary; full table not fetched)
- **Linear roles.** Workspace owner (Enterprise: billing, security, audit logs, exports), Admin, Team owner, Member (no workspace admin pages), Guest (only the teams they are added to) — [Linear docs: Members and roles](https://linear.app/docs/members-roles)
- **Linear suspension.** Settings > Administration > Members, then row ⋯ → "Suspend user...". Suspended users lose all access at once and drop off the next billing cycle, but stay visible in the list under a "Suspended" filter. There are also "Pending invites" and left-the-workspace filters — [Linear docs](https://linear.app/docs/members-roles)
- **GitHub org audit log.** Owner-only. There is no free text. Users combine qualifiers: `operation` (access, authentication, create, modify, remove, restore, transfer), `action` (category or exact event, `-` to exclude), `actor`, `repo`, `created` (date ranges with `>=`, `..`) and `country` — [GitHub Docs: Reviewing the audit log](https://docs.github.com/en/organizations/keeping-your-organization-secure/managing-security-settings-for-your-organization/reviewing-the-audit-log-for-your-organization)
- **GitHub entry fields:** organization, actor, affected user, repository, action, country, date and time — [GitHub Docs](https://docs.github.com/en/organizations/keeping-your-organization-secure/managing-security-settings-for-your-organization/reviewing-the-audit-log-for-your-organization)
- **GitHub export and retention.** An Export dropdown gives JSON or CSV and applies current filters, with limits of 100 MB compressed or 10 minutes. Retention is 180 days, but the UI shows only the last 3 months unless you use `created` — [GitHub Docs](https://docs.github.com/en/organizations/keeping-your-organization-secure/managing-security-settings-for-your-organization/reviewing-the-audit-log-for-your-organization)
- **Vercel audit log.** Team Settings > Security & Privacy > Audit Log (Enterprise). Choose a timeframe, then "Export CSV". The file is emailed to the requesting owner rather than downloaded. Export requests and downloads are logged (`auditlog.export.requested`, `auditlog.export.downloaded`) — [Vercel docs: Audit log](https://vercel.com/docs/audit-log). The link lifetime is given as 24 hours in one source, while a community guide just says "expires" — [Vercel Academy](https://vercel.com/academy/optimize-your-vercel-account/audit-logs)
- **Vercel streaming.** Audit Log Drains stream to a SIEM, with filtering done at the destination — [Vercel drains reference](https://vercel.com/docs/drains/reference/audit-logs)

### Inferences
- **Invite modal:** multi-email field, then role radio cards. Each card gives a one-line plain-language explanation: CHW "submits cases, sees own patients"; Clinician "reviews escalations for assigned PHCs"; Org admin "manages team, facilities, audit log". Add a "Compare roles" link to a permission table, and default to the least-privileged role (Stripe). Optionally scope by facility.
- **Members table:** columns for name, role, facility, status (Active / Pending / Suspended), last active, and ⋯ menu. Tabs or filters for All / Pending invites / Suspended. Use "Deactivate", not delete, for clinical accountability. Deactivation is reversible and keeps the person's history in the audit log (Linear). Pending invites get "Resend" and "Revoke", and expiry is shown (Stripe: 10 days).
- **Audit log:** a dense read-only table (one line per event; use monospace only for IDs) with columns time (local WAT plus relative time), actor (with role), action (verb chip such as created / modified / reviewed / exported / signed-in), target (patient case ID, user), and facility or IP. Include filter chips for action category, actor, and a date-range preset (24h / 7d / 30d / custom). Export to CSV with the active filters. Log the export itself (Vercel), and state the retention period on the page (GitHub shows 180 days).
- **No edit or delete affordance** anywhere in the audit view, and the page should say "append-only" in its subtitle. Viewing patient-level entries should itself be logged, which matters under the Nigeria Data Protection Act (not verified here).
- **Restrict invite rights** to the admin role and warn that invite-capable roles are sensitive (Stripe).

### Gaps
- Retool's audit log and the Atlassian / GitHub Primer data-table density guidance were not fetched.
- Stripe's full per-role permission table and Vercel's CSV column list were not retrieved.
- No Nigerian B2B health admin console screens were found.

## Landing pages for health AI and health tech in Africa and globally: structure, trust signals, honest-limits messaging, CTAs

### Takeaway
Global health-AI landing pages (Abridge, Hippocratic AI) lead with a short value headline and a sales CTA ("Contact Us" or "Book A Meeting"). Below that come customer logos with outcome stats, a workflow explainer, research or validation evidence, then press and awards. Hippocratic AI stands out for explicit honest-limits copy: what its agents will not do. AidCare should borrow that limits block and put it near the top, since it serves CHWs and the public, not just enterprise buyers.

### Cited Findings
- **Abridge.** Hero "For every moment of care", with a subhead claiming 300+ health systems and CTAs "Contact Us" and "Customer Stories". A logo ribbon carries outcome stats (e.g. 78% less cognitive load). Then an impact stat (53M+ conversations a year), customer press carousel, three outcome metrics tied to named customers (e.g. "86% reduction in documentation effort", Reid Health), and a workflow strip of Pre-visit / Mid-encounter / Post-visit cards. Then research (whitepaper "Toward Hallucination-Free AI-Generated Clinical Notes"), awards (Best in KLAS 2025 and 2026), a video testimonial, and news. No security or compliance badges were visible in the fetched content — [abridge.com](https://www.abridge.com)
- **Hippocratic AI.** Hero "Safest Clinical Voice AI for Healthcare", with CTAs "Book A Meeting" and "Login" and a popup of de-identified sample patient calls. Stats include 323M+ interactions, "zero incidents of harm" and 31K+ patients escalated to nursing care. About 49 customer logos, testimonials, and a clinical validation section (7.7K US licensed clinicians, 775K test calls, bar chart of correct advice and harm levels). Funding raised, then a footer with HIPAA and SOC badges — [hippocraticai.com](https://www.hippocraticai.com)
- **Hippocratic AI limits copy.** "Our AI agents do not diagnose or prescribe". It will "only create AI agents in areas we believe generative AI can safely handle", and excludes prescribing, diagnosing, hospice, mental health disorders and children under two — [hippocraticai.com](https://www.hippocraticai.com). Caution: the safety stats are self-reported, with no independent auditor named.
- **Escalation as a selling point.** Hippocratic AI lists "Escalation" as a hero tag and counts escalations to nurses as a headline stat — [hippocraticai.com](https://www.hippocraticai.com)
- **Ada (enterprise).** States it is not a substitute for a healthcare professional and does not give a final diagnosis — [Ada enterprise](https://about.ada.com/enterprise/)
- **Helium Health (Nigeria)** describes itself as "Africa's #1 healthcare technology provider" or the #1 hospital software in West Africa (self-claimed). Facility counts are inconsistent across sources (230 vs 300+, Nigeria, Ghana, Liberia) — [MIT Solve](https://solve.mit.edu/solutions/28661); [Techpoint](https://techpoint.africa/2019/08/13/helium-health-feature/)
- **Nigerian trust is earned through scale proof.** Early on, Helium founders said hospitals told them to come back once they had 5 or 10 hospitals, and an administrator was hesitant "to trust our youth" — [Techpoint](https://techpoint.africa/2019/08/13/helium-health-feature/)
- **Reliance Health.** reliancehealth.com redirected to a GoDaddy domain-for-sale page when fetched on 2026-11-26, so the brand may have moved domains or rebranded. Not verified — (fetch result, no citable page)

### Inferences
- **Recommended AidCare landing order:**
  1. Hero: plain headline, an audience switcher ("I'm a health worker / I run a clinic or programme / I need health advice now"), and a persistent emergency strip "Emergency? Call 112 (or 767 in Lagos)".
  2. "What AidCare does / does not do": a limits block in the Hippocratic AI style. It supports decisions and does not diagnose or prescribe, and a clinician reviews escalations.
  3. A workflow strip (Abridge-style three cards): CHW intake in your language → AI triage with guideline citation → clinician review and referral.
  4. Evidence: benchmark results, pilot PHCs, partners. Name real Nigerian partners only. Nigerian buyers want proof of existing deployments (Helium's anecdote).
  5. Languages and voice (English, Pidgin, Hausa, Yoruba, Igbo, code-switching), plus data protection and privacy.
  6. CTAs: "Request a pilot" (B2B) and "Check symptoms" (public), with the sign-in link secondary.
- **Avoid unverifiable superlatives** ("safest", "#1") and "zero harm" claims unless independently audited. Stats should name their source and date, as Abridge ties each metric to a named customer.

### Gaps
- mPharma, Infermedica, and current Reliance Health and Helium Health homepages were not fetched. No layout detail is available for African sites beyond the secondary claims above.
- No Nigerian regulator trust badge (e.g. NAFDAC SaMD, NHIA, NDPC) pattern was found or verified.

## Public symptom checker entry: disclaimers, consent, emergency call buttons (Nigeria 112/767), result levels (NHS 111 online, Ada)

### Takeaway
Proven public symptom checkers show "no diagnosis, not for emergencies" up front, let you answer for someone else, and map results to a small set of action-first dispositions. Emergency findings interrupt the flow (Ada's "roadblock") rather than waiting for the end. The NHS care-card pattern gives a clear 3-tier visual language (blue non-urgent, red urgent, red and dark grey emergency) whose headings are imperative actions ("Call 999 or go to A&E now if:"). For Nigeria, the emergency action should be tap-to-call 112, with 767 for Lagos.

### Cited Findings
- **NHS 111 online entry.** England only, ages 5 and over, uses the same clinical system as the 111 phone line. You can answer for someone else and don't need to identify yourself unless referred. You are asked for location to find services, then choose one main symptom (about 120 topics). It "won't give a diagnosis" and is not a GP substitute — [NHS: How NHS 111 online works](https://www.nhs.uk/nhs-services/urgent-and-emergency-care-services/when-to-use-111/how-nhs-111-online-works)
- **NHS 111 online outcomes:** nurse callback (with a timeframe), urgent care referral (UTC, out-of-hours GP, A&E, specialist), contact your GP, dentist or optician, pharmacist, or self-care — [NHS](https://www.nhs.uk/nhs-services/urgent-and-emergency-care-services/when-to-use-111/how-nhs-111-online-works). "Disposition" = the assessment of the care you need and the steps to take — [GDS service assessment](https://gov.uk/service-standard-reports/nhs-111-online-live-assessment)
- **Evidence caution.** One BMJ Open analysis found online contacts slightly increased ambulance referrals or 999 advice (IRR 1.067 per 1000 contacts) — [BMJ Open via DOAJ](https://doaj.org/article/3ad425cfe0b44b1695a9ea1dd6887ef6). An NIHR summary found no evidence that symptom checkers are unsafe, but on only six small studies (weak confidence) — [NIHR Evidence](https://evidence.nihr.ac.uk/?p=39321)
- **Ada Assess's eight advice levels:** Manage at home / Manage at home with pharmacy option / Not urgent, routine appointment / Not urgent, see a doctor within 2–3 days / Prompt assessment within hours / Urgent care may be needed / Emergency care may be needed (go to ED) / Emergency care may be needed, call an ambulance. Per-condition labels collapse to three: "Can usually be managed at home", "Seek Medical Advice", "Seek emergency care" — [Ada Assess IFU](https://ada.com/ifu/ada-assess/)
- **Ada roadblock.** For situations such as suicidal ideation or chest pain suggesting a heart attack, the assessment stops immediately and tells the user it is serious and needs attention now. The user can choose to continue — [Ada IFU](https://ada.com/ifu/ada-assess/)
- **Ada consent and age.** Not for emergencies ("contact your local medical emergency services"). Designed for ages 16+, and guardians can assess under-16s. Separate consent is asked before sharing a report with a provider (Handover). Reports list present and absent findings, likely conditions and advice level, and can be downloaded as PDF — [Ada IFU](https://ada.com/ifu/ada-assess/)
- **Infermedica triage levels (API):** `emergency_ambulance`, `emergency`, `consultation_24`, `consultation`, and `self_care`. Some versions say `self_care_sufficient` or `diagnosis_unknown` — [Infermedica developer docs](https://developer.infermedica.com/docs/v3/triage); [Azure Health Bot docs](https://learn.microsoft.com/en-us/azure/health-bot/bot_docs/triage_configurations_outcomes)
- **NHS care cards.** Non-urgent is blue (see GP or pharmacist). Urgent is red (act quickly, not an emergency: urgent GP, 111). Emergency is red and dark grey (call 999, go to A&E) and is for emergencies only, with at most one action link (find nearest A&E). Headings are one clear call to action, e.g. "Call 999 or go to A&E now if:", followed by short bullets. Don't rely on colour alone. Order multiple cards by likelihood and seriousness — [NHS service manual: Help users decide when and where to get care](https://service-manual.nhs.uk/design-system/patterns/help-users-decide-when-and-where-to-get-care)
- **NHS warning callout.** Don't use it to tell users to get medical help (use care cards instead), and use at most two per page — [NHS service manual: Warning callout](https://service-manual.nhs.uk/design-system/components/warning-callout)
- **Nigeria 112.** NEMSAS (National Emergency Medical Service and Ambulance System) promotes 112 for medical emergencies and released state numbers — [Voice of Nigeria](https://von.gov.ng/nemsas-reaffirms-112-emergency-medical-line/); [Premium Times](https://www.premiumtimesng.com/health/health-news/904036-fg-urges-nigerians-to-dial-112-for-medical-emergencies-releases-state-numbers.html). One report says the National Economic Council approved 112 as the national emergency number on 30 April 2026 (single source, unverified) — [search result summary; see Pulse directory](https://www.pulse.ng/story/nigeria-emergency-numbers-state-directory-2026062213515128457)
- **Lagos 767 and 112.** In 2026 the Lagos government urged residents to use 767 and 112, toll-free lines to the Command and Control Centre covering ambulance, fire and emergency management — [Gazette NG](https://gazettengr.com/lagos-govt-urges-residents-to-use-emergency-lines-767-112/). The 3-digit shortcodes are toll-free, while 11-digit state mobile numbers cost normal rates — [Pulse NG state directory](https://www.pulse.ng/story/nigeria-emergency-numbers-state-directory-2026062213515128457)
- **Nuisance calls.** Lagos's emergency centre reportedly received about 12 million nuisance calls in 2025 — [Gazette NG](https://gazettengr.com/lagos-emergency-centre-received-12-million-nuisance-calls-in-2025-official/)

### Inferences
- **Entry screen order:**
  1. An emergency strip at the very top, before any question: "If someone is not breathing, unconscious, bleeding heavily, having a seizure or chest pain: call 112 now". Use a big `tel:112` button, and add a `tel:767` button when location or state is Lagos.
  2. "Who is this for? Me / someone else" (NHS).
  3. Age band (Ada is 16+ with guardian; NHS is 5+). Decide AidCare's floor, since child cases need CHW routing.
  4. A short plain-language disclaimer: "AidCare gives guidance, not a diagnosis. It can be wrong." Add a consent checkbox only for storing or sharing data, with sharing asked separately (Ada Handover).
  5. Main symptom, by voice or text, in the chosen language.
- **Red-flag roadblock:** stop the flow on red-flag answers and show the emergency card immediately (Ada), with an option to continue.
- **Results:** 4 tiers is enough for the public, mapped from Ada and Infermedica internally: Emergency, call 112 now / Go to a hospital or PHC today / See a health worker within 2–3 days / Self-care at home, with warning signs. Each uses an NHS-style care card with an imperative heading, bullets of "go sooner if…" signs, and a text label alongside the colour. Show the emergency card first when present.
- **Nigeria specifics:** show state-specific numbers as a secondary, expandable list. Note that 3-digit codes are toll-free, which matters for low-airtime users. Say the line may be busy and suggest the nearest PHC or hospital as a fallback. Don't over-trigger 112 for low-acuity cases, given the evidence that online triage raises ambulance advice and the nuisance-call strain.

### Gaps
- Exact NHS 111 online emergency-screen copy and the order of its first questions were not documented on the page fetched.
- No published Nigerian symptom-checker UI was found for comparison.
- Reliability and coverage of 112 outside Lagos and FCT were not verified, and sources disagree on dates.

## Onboarding checklists for B2B org setup

### Takeaway
B2B setup checklists are short "getting started" lists with ticks and a progress bar. They are tied to one clear activation event (Stripe's is a successful test payment). For AidCare an org admin's activation event could be "first CHW case reviewed by a clinician".

### Cited Findings
- **Pattern definition.** A short "getting started" list of setup steps, usually with a progress bar and a tick per completed task, described as one of the highest-leverage screens — [SaaSUI: onboarding checklist UX patterns](https://www.saasui.design/blog/saas-onboarding-checklist-ux-patterns)
- **Progress matters.** Missing progress feedback is cited as a quiet cause of onboarding abandonment — [SaaSUI](https://www.saasui.design/blog/saas-onboarding-checklist-ux-patterns) (opinion piece)
- **Stripe activation.** The activation event is a successful test payment, reached through test mode and tutorial-like docs — [Appcues: SaaS onboarding examples](https://appcues.com/blog/saas-user-onboarding)
- **Multi-step progress bars** (e.g. Sign up → Data sync → Details → Finish) show how much setup remains — [Appcues](https://appcues.com/blog/saas-user-onboarding)
- **Example galleries** exist for onboarding checklist screens — [SaaSFrame onboarding checklist patterns](https://www.saasframe.io/patterns/onboarding-checklist?fefca4bb_page=1)

### Inferences
- **Suggested AidCare org checklist (5–6 items):** Add your facilities (PHCs) → Invite clinicians → Invite CHWs → Choose languages → Run a practice case (sandbox patient, like Stripe test mode) → First real escalation reviewed. Show a progress bar, let users dismiss it, and keep it reachable from the admin home.
- **Practice case** makes a good activation step. It mirrors Stripe's test mode and the existing AidCare "practice desk" idea, without real patient data.

### Gaps
- Vercel's and Linear's own onboarding checklists were not documented in sources found. The evidence is mostly vendor-blog opinion (Appcues, SaaSUI), not controlled studies.
