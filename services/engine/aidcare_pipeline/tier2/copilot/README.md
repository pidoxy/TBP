# Copilot — Tier 2 (PARKED)

Code from the Feb 2026 Copilot build (scribe → SOAP, shifts, handover, cognitive-load score), moved here by WP-T2-02.
It is **not imported, mounted or tested by Core** and is not expected to run as-is: it was written against the
legacy engine-owned SQLAlchemy models (`database.py`, `copilot_models.py`), which the Core architecture removes (ADR-04).

Starting Tier 2 means re-implementing the data layer in Prisma (`schema/tier2.prisma`) and the engine pieces as stateless
v1 routes behind `FEATURE_COPILOT`. See `docs/12-copilot-tier.md`. Do not wire this into Core.
Note: `admin_router.py` contains a `/seed-demo/` endpoint that must never be reachable in production.
