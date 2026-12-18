# Runbooks

Operational procedures for running AidCare safely in the pilot and beyond. Referenced from [08 §6 Incident management](../08-safety-privacy-governance.md) and the [21 Pilot-readiness checklist](../21-pilot-readiness-checklist.md).

| Runbook | Covers |
|---|---|
| [breach-response](breach-response.md) | Personal-data breach / exposure (S2): contain, assess, notify the NDPC within 72 h, notify affected individuals, close out. |

Incident logs live under `runbooks/incidents/<date>-<slug>.md` (one per incident; gitignored if they would contain sensitive detail — reference records by id, never paste PHI).

**To add:** service-outage / degradation (S3), key rotation, backup & restore drill, on-call escalation.
