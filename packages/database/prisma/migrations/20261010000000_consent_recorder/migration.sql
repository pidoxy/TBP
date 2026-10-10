-- FR-VOI-05: who recorded the patient's consent (name kept so the record survives account removal)
ALTER TABLE "patients" ADD COLUMN "consentRecordedById" UUID,
ADD COLUMN "consentRecordedByName" TEXT;
