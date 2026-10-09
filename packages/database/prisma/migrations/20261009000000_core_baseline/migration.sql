-- CreateEnum
CREATE TYPE "user_role" AS ENUM ('ORG_ADMIN', 'CLINICIAN', 'CHW');

-- CreateEnum
CREATE TYPE "user_status" AS ENUM ('ACTIVE', 'DEACTIVATED', 'PENDING');

-- CreateEnum
CREATE TYPE "org_plan" AS ENUM ('CORE', 'COPILOT');

-- CreateEnum
CREATE TYPE "org_status" AS ENUM ('ACTIVE', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "email_token_purpose" AS ENUM ('VERIFY_EMAIL', 'RESET_PASSWORD');

-- CreateEnum
CREATE TYPE "gender" AS ENUM ('MALE', 'FEMALE', 'OTHER', 'PREFER_NOT_TO_SAY');

-- CreateEnum
CREATE TYPE "consultation_mode" AS ENUM ('TRIAGE', 'CLINICAL');

-- CreateEnum
CREATE TYPE "consultation_status" AS ENUM ('ACTIVE', 'ESCALATED', 'COMPLETED');

-- CreateEnum
CREATE TYPE "chat_sender" AS ENUM ('USER', 'SYSTEM');

-- CreateEnum
CREATE TYPE "input_type" AS ENUM ('TEXT', 'VOICE');

-- CreateEnum
CREATE TYPE "language_code" AS ENUM ('EN', 'HA', 'YO', 'IG', 'PCM');

-- CreateEnum
CREATE TYPE "language_setting" AS ENUM ('EN', 'HA', 'YO', 'IG', 'PCM', 'MIXED');

-- CreateEnum
CREATE TYPE "urgency_level" AS ENUM ('ROUTINE', 'MONITOR', 'REFER', 'URGENT', 'EMERGENCY');

-- CreateEnum
CREATE TYPE "traffic_light" AS ENUM ('GREEN', 'AMBER', 'RED');

-- CreateEnum
CREATE TYPE "urgency_source" AS ENUM ('LLM', 'RULE', 'BOTH');

-- CreateEnum
CREATE TYPE "review_state" AS ENUM ('DRAFT', 'REVIEWED');

-- CreateEnum
CREATE TYPE "document_status" AS ENUM ('QUEUED', 'PROCESSING', 'COMPLETED', 'COMPLETED_EMPTY', 'FAILED');

-- CreateEnum
CREATE TYPE "flag_reason" AS ENUM ('INCORRECT', 'UNSAFE', 'MISSED_RED_FLAG', 'BAD_TRANSLATION', 'BAD_TRANSCRIPT', 'OTHER');

-- CreateEnum
CREATE TYPE "flag_status" AS ENUM ('OPEN', 'RESOLVED', 'DISMISSED');

-- CreateTable
CREATE TABLE "organizations" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "plan" "org_plan" NOT NULL DEFAULT 'CORE',
    "status" "org_status" NOT NULL DEFAULT 'ACTIVE',
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "organizations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "role" "user_role" NOT NULL,
    "status" "user_status" NOT NULL DEFAULT 'PENDING',
    "emailVerifiedAt" TIMESTAMP(3),
    "preferredLanguage" "language_code",
    "failedLogins" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMP(3),
    "passwordChangedAt" TIMESTAMP(3),
    "lastLoginAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sessions" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "familyId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "userAgent" TEXT,
    "ipHash" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "replacedBy" UUID,

    CONSTRAINT "sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "email_tokens" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "purpose" "email_token_purpose" NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "email_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invites" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "role" "user_role" NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "invitedById" UUID NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "acceptedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invites_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patients" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "dateOfBirth" TIMESTAMP(3) NOT NULL,
    "gender" "gender" NOT NULL,
    "phoneNumber" TEXT,
    "address" TEXT,
    "emergencyContactName" TEXT,
    "emergencyContactPhone" TEXT,
    "medicalHistory" TEXT,
    "allergies" TEXT,
    "currentMedications" TEXT,
    "preferredLanguage" "language_code",
    "consentDataUse" BOOLEAN NOT NULL DEFAULT false,
    "consentAudioRetention" BOOLEAN NOT NULL DEFAULT false,
    "consentRecordedAt" TIMESTAMP(3),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "patients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patient_documents" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "consultationId" UUID,
    "originalFilename" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "storageKey" TEXT NOT NULL,
    "status" "document_status" NOT NULL DEFAULT 'QUEUED',
    "extractedText" TEXT,
    "ocrProvider" TEXT,
    "errorMessage" TEXT,
    "uploadedById" UUID NOT NULL,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMP(3),

    CONSTRAINT "patient_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "consultations" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "consultantId" UUID,
    "title" TEXT NOT NULL DEFAULT 'New consultation',
    "mode" "consultation_mode" NOT NULL,
    "languageSetting" "language_setting" NOT NULL DEFAULT 'EN',
    "status" "consultation_status" NOT NULL DEFAULT 'ACTIVE',
    "escalatedAt" TIMESTAMP(3),
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "consultations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chats" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "consultationId" UUID NOT NULL,
    "clientMsgId" TEXT,
    "sender" "chat_sender" NOT NULL,
    "authorId" UUID,
    "inputType" "input_type" NOT NULL DEFAULT 'TEXT',
    "userMessage" TEXT,
    "manualContext" TEXT,
    "language" "language_code",
    "dominantLanguage" "language_code",
    "triageData" JSONB,
    "clinicalData" JSONB,
    "urgencyLevel" "urgency_level",
    "trafficLight" "traffic_light",
    "urgencySource" "urgency_source",
    "reviewState" "review_state" NOT NULL DEFAULT 'DRAFT',
    "reviewedById" UUID,
    "reviewedAt" TIMESTAMP(3),
    "reviewNote" TEXT,
    "translations" JSONB,
    "asrProvider" TEXT,
    "asrModel" TEXT,
    "asrLatencyMs" INTEGER,
    "asrFallbackUsed" BOOLEAN NOT NULL DEFAULT false,
    "llmModel" TEXT,
    "promptVersion" TEXT,
    "kbVersion" TEXT,
    "engineLatencyMs" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chats_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "review_flags" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "chatId" UUID NOT NULL,
    "reason" "flag_reason" NOT NULL,
    "note" TEXT,
    "raisedById" UUID,
    "status" "flag_status" NOT NULL DEFAULT 'OPEN',
    "resolution" TEXT,
    "resolvedById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),

    CONSTRAINT "review_flags_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public_triage_sessions" (
    "id" UUID NOT NULL,
    "languageSetting" "language_setting" NOT NULL,
    "transcript" TEXT,
    "result" JSONB,
    "urgencyLevel" "urgency_level",
    "deviceHash" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "public_triage_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "organizationId" UUID,
    "actorId" UUID,
    "action" TEXT NOT NULL,
    "entityType" TEXT,
    "entityId" TEXT,
    "metadata" JSONB,
    "ipHash" TEXT,
    "userAgent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "users_organizationId_role_idx" ON "users"("organizationId", "role");

-- CreateIndex
CREATE UNIQUE INDEX "sessions_tokenHash_key" ON "sessions"("tokenHash");

-- CreateIndex
CREATE INDEX "sessions_userId_idx" ON "sessions"("userId");

-- CreateIndex
CREATE INDEX "sessions_familyId_idx" ON "sessions"("familyId");

-- CreateIndex
CREATE UNIQUE INDEX "email_tokens_tokenHash_key" ON "email_tokens"("tokenHash");

-- CreateIndex
CREATE INDEX "email_tokens_userId_purpose_idx" ON "email_tokens"("userId", "purpose");

-- CreateIndex
CREATE UNIQUE INDEX "invites_tokenHash_key" ON "invites"("tokenHash");

-- CreateIndex
CREATE INDEX "invites_organizationId_email_idx" ON "invites"("organizationId", "email");

-- CreateIndex
CREATE INDEX "patients_organizationId_lastName_firstName_idx" ON "patients"("organizationId", "lastName", "firstName");

-- CreateIndex
CREATE INDEX "patients_organizationId_phoneNumber_idx" ON "patients"("organizationId", "phoneNumber");

-- CreateIndex
CREATE INDEX "patient_documents_patientId_uploadedAt_idx" ON "patient_documents"("patientId", "uploadedAt" DESC);

-- CreateIndex
CREATE INDEX "patient_documents_organizationId_status_idx" ON "patient_documents"("organizationId", "status");

-- CreateIndex
CREATE INDEX "consultations_organizationId_status_updatedAt_idx" ON "consultations"("organizationId", "status", "updatedAt" DESC);

-- CreateIndex
CREATE INDEX "consultations_patientId_createdAt_idx" ON "consultations"("patientId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "chats_consultationId_createdAt_idx" ON "chats"("consultationId", "createdAt");

-- CreateIndex
CREATE INDEX "chats_organizationId_urgencyLevel_idx" ON "chats"("organizationId", "urgencyLevel");

-- CreateIndex
CREATE UNIQUE INDEX "chats_consultationId_clientMsgId_sender_key" ON "chats"("consultationId", "clientMsgId", "sender");

-- CreateIndex
CREATE INDEX "review_flags_status_createdAt_idx" ON "review_flags"("status", "createdAt");

-- CreateIndex
CREATE INDEX "public_triage_sessions_expiresAt_idx" ON "public_triage_sessions"("expiresAt");

-- CreateIndex
CREATE INDEX "audit_logs_organizationId_createdAt_idx" ON "audit_logs"("organizationId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "audit_logs_actorId_createdAt_idx" ON "audit_logs"("actorId", "createdAt" DESC);

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "email_tokens" ADD CONSTRAINT "email_tokens_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invites" ADD CONSTRAINT "invites_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patients" ADD CONSTRAINT "patients_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_documents" ADD CONSTRAINT "patient_documents_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consultations" ADD CONSTRAINT "consultations_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consultations" ADD CONSTRAINT "consultations_consultantId_fkey" FOREIGN KEY ("consultantId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chats" ADD CONSTRAINT "chats_consultationId_fkey" FOREIGN KEY ("consultationId") REFERENCES "consultations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_flags" ADD CONSTRAINT "review_flags_chatId_fkey" FOREIGN KEY ("chatId") REFERENCES "chats"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- ─────────────────────────────────────────────────────────────
-- Audit log is append-only (FR-ADM-02, TC-ADM-02): block UPDATE and DELETE at the database level.
-- The retention sweep may DELETE only inside a transaction that sets: SET LOCAL aidcare.audit_purge = 'on';
-- ─────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION aidcare_audit_log_guard() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' AND current_setting('aidcare.audit_purge', true) = 'on' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'audit_logs is append-only (% blocked)', TG_OP USING ERRCODE = 'insufficient_privilege';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER audit_logs_append_only
  BEFORE UPDATE OR DELETE ON "audit_logs"
  FOR EACH ROW EXECUTE FUNCTION aidcare_audit_log_guard();
