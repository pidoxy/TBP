-- CHW cadre + scope of practice (CHPRBN National Standing Orders, 2024): drives the engine scope-of-practice gate (FR-SCOPE-01).
-- Nullable: non-CHW roles (ORG_ADMIN, CLINICIAN) and existing users have no cadre.

-- CreateEnum
CREATE TYPE "cadre" AS ENUM ('JCHEW', 'CHEW', 'CHO');

-- AlterTable
ALTER TABLE "users" ADD COLUMN "cadre" "cadre",
ADD COLUMN "chprbnRegNo" TEXT;
