# Runbook — Personal-data breach response (NDPA 72-hour)

**Status:** Draft runbook for adoption before the pilot. **Not legal advice**; the notification wording and the "is it notifiable" judgement are **[counsel]**/**[DPO]** decisions. This runbook makes sure the facts and the clock are handled correctly so those decisions can be made in time.
**Applies to:** an **S2 incident** — personal-data breach or exposure ([08 §6](../08-safety-privacy-governance.md)): cross-tenant leak, secret/credential exposure, lost/stolen access, unauthorised disclosure to a provider, or any confirmed loss of integrity/availability of patient data.
**Legal frame:** NDPA 2023 breach-notification duty — notify the **NDPC without undue delay and within 72 hours** of becoming aware; notify **affected data subjects** where the breach is likely to result in high risk to their rights **[counsel]**.
**Linked:** [19 DPIA](../19-dpia.md), [20 Processor register](../20-processor-register.md), [08 §6 Incident management](../08-safety-privacy-governance.md).

---

## 0. Roles (fill in before pilot — OQ-03)

| Role | Name | Contact |
|---|---|---|
| Incident lead (Engineering) | **TBD** | |
| Data Protection Owner / DPO | **TBD** | |
| Security owner | **TBD** | |
| Pilot-site controller contact | **TBD** | |
| Legal counsel | **TBD** | |

The **clock starts when anyone on the team becomes aware** of a likely breach — not when it is confirmed. Start the timeline immediately; investigate in parallel.

---

## 1. First 60 minutes — contain and record

1. **Declare.** Anyone may declare. Post in the incident channel; name an incident lead.
2. **Start the log.** Open `docs/runbooks/incidents/<date>-<slug>.md` (or the tracker) and record, with timestamps: who became aware, when, how; what is known; every action taken. This log is the evidence base for the 72 h assessment — keep it factual.
3. **Contain** (do the applicable ones first, before deeper investigation):
   - Secret/key exposed → **rotate it now** (provider keys, `ENGINE_INTERNAL_KEY`, DB creds, session secret) and invalidate sessions if needed.
   - Account compromised → revoke sessions/refresh tokens; force reset.
   - Cross-tenant leak via a bug → disable the affected route/feature (feature flag or deploy) to stop ongoing exposure.
   - Provider mis-send → stop the integration (disable the row in [20]); request deletion from the provider.
4. **Preserve evidence.** Capture audit-log entries, request ids, logs and timestamps **before** they age out. The audit log stores actor, action, entity id and ip **hash** (no PHI) — enough to scope who/what, not to re-expose content.
5. **Do not** email patient PHI around while investigating; reference records by id.

---

## 2. Within 24 hours — assess scope and risk

Answer, in the incident log:

- **What data?** Categories and sensitivity (health data = high). Direct identifiers involved?
- **Whose data, and how many** data subjects / records? Which tenant(s)? Any **children**?
- **Confidentiality / integrity / availability** — which was lost?
- **Cause** — bug, misconfiguration, credential theft, provider, insider, lost device.
- **Status** — contained? ongoing? recurrence risk?
- **Likely consequences** to individuals — identity exposure, stigma (health data), safety.

From this, the **DPO + counsel** decide two questions:
1. **Is it notifiable to the NDPC?** (A breach unlikely to result in risk may not be — document the reasoning either way.)
2. **Must affected individuals be told?** (Required where high risk to their rights.)

Default posture: **when in doubt, notify** within the 72 h window. Record the decision and who made it.

---

## 3. Within 72 hours — notify the NDPC (if notifiable)

Prepare the notification (**[DPO]/[counsel]** own the content). It should cover, as far as known:

- nature of the breach; categories and **approximate numbers** of data subjects and records;
- name and contact of the DPO / contact point;
- likely consequences;
- measures taken or proposed to address it and to mitigate harm;
- if full facts are not yet known, send **what is known within 72 h** and follow up (phased notification is allowed).

If the breach happened at or via a **sub-processor** ([20]), coordinate: as processor we notify the affected **controllers (pilot sites) without undue delay**; the controller notifies the NDPC. Clarify per contract **[counsel]**.

Record the submission time and reference.

---

## 4. Notify affected individuals (if high risk)

Through the pilot-site controller where appropriate. In clear, plain language: what happened, likely consequences, what we are doing, what they can do, and the DPO contact and NDPC complaint route. Health data raises the likelihood that this step is required **[counsel]**.

---

## 5. After — close out (≤ 5 business days for RCA)

1. **Root-cause analysis** — what failed, why, how contamination spread.
2. **Fix** — ship the correction; **add a regression test** (e.g. extend the cross-tenant or redaction suite) so the same breach cannot recur silently.
3. **Update** the DPIA risk table ([19 §4]) and, if a provider was involved, the processor register ([20]).
4. **Lessons** — update this runbook; schedule the next drill.

---

## 6. Pre-pilot drill (required gate, [21])

Run one tabletop drill before the pilot using a realistic scenario (suggested: *"a deploy introduced a query missing the tenant filter; Org B's clinician saw one of Org A's patients for 20 minutes"*). Walk the timeline end to end, fill in the role contacts, and confirm the team can produce a defensible 72 h assessment from the audit log. Record the drill date in the checklist.
