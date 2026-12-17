-- NDPA data-subject rights (docs/08 §9): record the consent-notice version in force when consent was captured.
ALTER TABLE "patients" ADD COLUMN "consentVersion" TEXT;
