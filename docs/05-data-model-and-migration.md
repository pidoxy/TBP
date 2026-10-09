# 05 — Data Model and Migration

**Rule (ADR-04):** `packages/database/prisma/schema.prisma` is the **only** definition of domain tables. The Engine owns none and reads none. Every change is a Prisma migration.
**Scope:** Core tables only. Tier-2 (Copilot) tables are added by their own migrations when Tier 2 starts ([12](12-copilot-tier.md)).

---

## 1. Entity overview

```
Organization 1─* User 1─* Session
     │              └─* Invite (by org)
     │1
     └─* Patient 1─* PatientDocument
            │1                   
            └─* Consultation 1─* Chat(message) ─* ReviewFlag
                     └─(optional patient: public/anonymous consultations)
PublicTriageSession (no org, no patient, TTL)
AuditLog (append-only, org-scoped)
```

Differences from the current `schema.prisma` are marked **Δ**.

---

## 2. Target Prisma schema (Core)

```prisma
generator client { provider = "prisma-client-js" }
datasource db { provider = "postgresql"; url = env("DATABASE_URL") }

// ───────── Tenancy & identity ─────────
model Organization {
  id          String    @id @default(uuid()) @db.Uuid
  name        String
  description String?
  plan        OrgPlan   @default(CORE)              // Δ entitlement (FR-ADM-05)
  status      OrgStatus @default(ACTIVE)            // Δ
  deletedAt   DateTime?                             // Δ soft delete
  createdAt   DateTime  @default(now())
  updatedAt   DateTime  @updatedAt
  users       User[]
  patients    Patient[]
  invites     Invite[]
  auditLogs   AuditLog[]
  @@map("organizations")
}

model User {
  id                String        @id @default(uuid()) @db.Uuid
  organizationId    String        @db.Uuid
  organization      Organization  @relation(fields: [organizationId], references: [id])
  email             String        @unique                // stored lower-case
  passwordHash      String
  firstName         String
  lastName          String
  role              UserRole
  status            UserStatus    @default(ACTIVE)       // Δ deactivate
  emailVerifiedAt   DateTime?                            // Δ
  preferredLanguage LanguageCode?                        // Δ FR-LANG-08
  failedLogins      Int           @default(0)            // Δ lockout
  lockedUntil       DateTime?                            // Δ
  passwordChangedAt DateTime?
  lastLoginAt       DateTime?
  createdAt         DateTime      @default(now())
  updatedAt         DateTime      @updatedAt
  sessions          Session[]
  consultations     Consultation[] @relation("ConsultantConsultations")
  @@index([organizationId, role])
  @@map("users")
}

model Session {                       // Δ refresh-token rotation / revocation
  id          String   @id @default(uuid()) @db.Uuid
  userId      String   @db.Uuid
  user        User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  tokenHash   String   @unique
  userAgent   String?
  ipHash      String?
  createdAt   DateTime @default(now())
  expiresAt   DateTime
  revokedAt   DateTime?
  @@index([userId])
  @@map("sessions")
}

model Invite {                        // Δ replaces ad-hoc onboarding + PWA token flow
  id             String       @id @default(uuid()) @db.Uuid
  organizationId String       @db.Uuid
  organization   Organization @relation(fields: [organizationId], references: [id])
  email          String
  role           UserRole
  tokenHash      String       @unique
  invitedById    String       @db.Uuid
  expiresAt      DateTime
  acceptedAt     DateTime?
  createdAt      DateTime     @default(now())
  @@index([organizationId, email])
  @@map("invites")
}

model PasswordReset {                 // single-use
  id        String   @id @default(uuid()) @db.Uuid
  userId    String   @db.Uuid
  tokenHash String   @unique
  expiresAt DateTime
  usedAt    DateTime?
  @@map("password_resets")
}

// ───────── Patients ─────────
model Patient {
  id                    String    @id @default(uuid()) @db.Uuid     // same id everywhere
  organizationId        String    @db.Uuid
  organization          Organization @relation(fields: [organizationId], references: [id])
  firstName             String
  lastName              String
  dateOfBirth           DateTime
  gender                Gender
  phoneNumber           String?
  address               String?               // Δ from Engine
  emergencyContactName  String?               // Δ
  emergencyContactPhone String?               // Δ
  medicalHistory        String?               // Δ
  allergies             String?               // Δ
  currentMedications    String?               // Δ
  preferredLanguage     LanguageCode?         // Δ
  consentDataUse        Boolean   @default(false)   // Δ FR-PAT-09
  consentAudioRetention Boolean   @default(false)   // Δ
  consentRecordedAt     DateTime?
  isActive              Boolean   @default(true)
  createdAt             DateTime  @default(now())
  updatedAt             DateTime  @updatedAt
  documents             PatientDocument[]
  consultations         Consultation[]
  @@index([organizationId, lastName, firstName])
  @@index([organizationId, phoneNumber])
  @@map("patients")
}

model PatientDocument {
  id               String           @id @default(uuid()) @db.Uuid
  patientId        String           @db.Uuid
  patient          Patient          @relation(fields: [patientId], references: [id], onDelete: Cascade)
  consultationId   String?          @db.Uuid
  originalFilename String
  mimeType         String
  sizeBytes        Int
  storageKey       String                         // object-storage key (not a local path)  Δ
  status           DocumentStatus   @default(QUEUED)  // Δ enum (was free string)
  extractedText    String?
  ocrProvider      String?
  errorMessage     String?
  uploadedById     String           @db.Uuid
  uploadedAt       DateTime         @default(now())
  processedAt      DateTime?
  @@index([patientId, uploadedAt(sort: Desc)])
  @@index([status])
  @@map("patient_documents")
}

// ───────── Consultations ─────────
model Consultation {
  id               String           @id @default(uuid()) @db.Uuid
  organizationId   String           @db.Uuid             // Δ denormalised for tenancy filters
  patientId        String?          @db.Uuid              // null only for org-less/public flows (not stored here; see PublicTriageSession)
  patient          Patient?         @relation(fields: [patientId], references: [id])
  consultantId     String?          @db.Uuid
  consultant       User?            @relation("ConsultantConsultations", fields: [consultantId], references: [id])
  title            String           @default("New consultation")
  mode             ConsultationMode                          // TRIAGE | CLINICAL
  languageSetting  LanguageSetting  @default(EN)             // Δ EN|HA|YO|IG|PCM|MIXED
  status           ConsultationStatus @default(ACTIVE)       // Δ ACTIVE|ESCALATED|COMPLETED
  escalatedAt      DateTime?
  startedAt        DateTime         @default(now())
  endedAt          DateTime?
  createdAt        DateTime         @default(now())
  updatedAt        DateTime         @updatedAt
  messages         Chat[]
  @@index([organizationId, status, updatedAt(sort: Desc)])
  @@index([patientId, createdAt(sort: Desc)])
  @@map("consultations")
}

model Chat {
  id              String          @id @default(uuid()) @db.Uuid
  consultationId  String          @db.Uuid
  consultation    Consultation    @relation(fields: [consultationId], references: [id], onDelete: Cascade)
  clientMsgId     String?                                   // Δ idempotency
  sender          ChatSender                                // USER | SYSTEM
  authorId        String?         @db.Uuid                  // Δ who typed it (USER)
  inputType       InputType       @default(TEXT)            // Δ TEXT | VOICE
  userMessage     String?                                   // original text, verbatim (mixed language preserved)
  manualContext   String?                                   // Δ stored (BD-01 fix)
  language        LanguageCode?                             // language of this turn if declared
  dominantLanguage LanguageCode?                            // Δ detected for MIXED
  triageData      Json?                                     // schema v1 (06)
  clinicalData    Json?
  urgencyLevel    UrgencyLevel?                             // Δ denormalised for lists/filters
  trafficLight    TrafficLight?                             // Δ
  urgencySource   UrgencySource?                            // Δ LLM | RULE | BOTH
  reviewState     ReviewState     @default(DRAFT)           // Δ DRAFT | REVIEWED
  reviewedById    String?         @db.Uuid
  reviewedAt      DateTime?
  reviewNote      String?
  translations    Json?                                     // Δ { "en": "...", "ha": "..." }
  asrProvider     String?                                   // Δ
  asrModel        String?
  asrLatencyMs    Int?
  asrFallbackUsed Boolean         @default(false)
  llmModel        String?                                   // Δ
  promptVersion   String?
  kbVersion       String?
  engineLatencyMs Int?
  createdAt       DateTime        @default(now())
  flags           ReviewFlag[]
  @@unique([consultationId, clientMsgId])
  @@index([consultationId, createdAt])
  @@index([urgencyLevel])
  @@map("chats")
}

model ReviewFlag {                    // Δ safety review queue (FR-ADM-04)
  id           String       @id @default(uuid()) @db.Uuid
  chatId       String       @db.Uuid
  chat         Chat         @relation(fields: [chatId], references: [id], onDelete: Cascade)
  reason       FlagReason
  note         String?
  raisedById   String?      @db.Uuid
  status       FlagStatus   @default(OPEN)
  resolution   String?
  resolvedById String?      @db.Uuid
  createdAt    DateTime     @default(now())
  resolvedAt   DateTime?
  @@index([status, createdAt])
  @@map("review_flags")
}

// ───────── Public triage (no account, no org) ─────────
model PublicTriageSession {           // Δ
  id              String           @id @default(uuid()) @db.Uuid
  languageSetting LanguageSetting
  transcript      String?
  result          Json?
  urgencyLevel    UrgencyLevel?
  deviceHash      String?
  createdAt       DateTime         @default(now())
  expiresAt       DateTime                           // retention sweep
  @@index([expiresAt])
  @@map("public_triage_sessions")
}

// ───────── Audit ─────────
model AuditLog {                      // Δ append-only (no UPDATE/DELETE grants)
  id             String        @id @default(uuid()) @db.Uuid
  organizationId String?       @db.Uuid
  actorId        String?       @db.Uuid
  action         String                              // e.g. patient.view, auth.login.failed
  entityType     String?
  entityId       String?
  metadata       Json?                                // never PHI values
  ipHash         String?
  userAgent      String?
  createdAt      DateTime      @default(now())
  @@index([organizationId, createdAt(sort: Desc)])
  @@index([actorId, createdAt(sort: Desc)])
  @@map("audit_logs")
}

// ───────── Enums ─────────
enum UserRole { ORG_ADMIN CLINICIAN CHW }               // Δ renamed from ORGANIZATION/CONSULTANT/COMMUNITY_HEALTH_WORKER
enum UserStatus { ACTIVE DEACTIVATED PENDING }
enum OrgPlan { CORE COPILOT }
enum OrgStatus { ACTIVE SUSPENDED }
enum Gender { MALE FEMALE OTHER PREFER_NOT_TO_SAY }
enum ConsultationMode { TRIAGE CLINICAL }               // Δ renamed from CHW_TRIAGE/CLINICAL_SUPPORT
enum ConsultationStatus { ACTIVE ESCALATED COMPLETED }
enum ChatSender { USER SYSTEM }
enum InputType { TEXT VOICE }
enum LanguageCode { EN HA YO IG PCM }
enum LanguageSetting { EN HA YO IG PCM MIXED }
enum UrgencyLevel { ROUTINE MONITOR REFER URGENT EMERGENCY }
enum TrafficLight { GREEN AMBER RED }
enum UrgencySource { LLM RULE BOTH }
enum ReviewState { DRAFT REVIEWED }
enum DocumentStatus { QUEUED PROCESSING COMPLETED COMPLETED_EMPTY FAILED }
enum FlagReason { INCORRECT UNSAFE MISSED_RED_FLAG BAD_TRANSLATION BAD_TRANSCRIPT OTHER }
enum FlagStatus { OPEN RESOLVED DISMISSED }
```

### 2.1 Mapping urgency
| Enum | Traffic light | Typical baseline string (for importing/rendering old data) |
|---|---|---|
| `ROUTINE` | GREEN | "Routine Care" |
| `MONITOR` | GREEN | "Monitor at Home" |
| `REFER` | AMBER | "Refer to Clinic for Assessment" |
| `URGENT` | RED | "Urgent Referral to Higher Facility/Hospital" |
| `EMERGENCY` | RED | "Immediate Emergency Referral" |

Render rule for legacy messages: if `urgencyLevel` is null, derive it by case-insensitive match on the string table above; otherwise show the raw string.

### 2.2 Database constraints and conventions
- UUID primary keys everywhere (fixes BD-19). Consider UUIDv7 for index locality (decision deferred; not a requirement).
- `@@map` snake_case table names; migrations only through Prisma.
- Every query path for tenant data includes `organizationId`; helper `scopedPrisma(orgId)` wraps `findMany/findFirst/update/delete` and **throws** if a model with `organizationId` is queried without it.
- `AuditLog`: DB role used by the API has `INSERT, SELECT` only on `audit_logs`.
- Optional defence in depth (P1): Postgres **row-level security** on tenant tables with `SET LOCAL app.org_id` per request.
- Soft deletes only for `Organization`; patient/consultation deletion follows the retention workflow in [08 §7](08-safety-privacy-governance.md).

---

## 3. Data classification

| Class | Fields | Handling |
|---|---|---|
| **Direct identifiers** | patient names, phone, address, emergency contact, user email | Encrypt at rest (platform); never logged; masked in UI lists where not needed |
| **Health data** | history, allergies, meds, transcripts, AI outputs, documents | Tenant-scoped; access audited; excluded from analytics; retention schedule |
| **Operational** | timestamps, latency, provider names, urgency enum | Safe for metrics |
| **Credentials** | password hashes, token hashes | Hash only (argon2id/bcrypt); no plaintext anywhere |
| **Audio** | raw recordings | Default: deleted after transcription; retained only with consent flag |

Optional P1: application-level field encryption for `Patient` direct identifiers (KMS-managed key) if the host DB's at-rest encryption is judged insufficient by counsel.

---

## 4. Retention defaults (proposed; confirm per OQ-10)

| Data | Default |
|---|---|
| Raw audio | 0 h (delete after transcription); 30 d if consent |
| Transcripts and AI outputs in consultations | Life of patient record per org policy |
| Public triage sessions | 30 d (configurable), then deleted |
| Audit logs | 24 months |
| Sessions | 30 d idle; revoked tokens kept 90 d |
| Password reset / invites | 7 d after expiry |
| Soft-deleted org | 30 d, then purge |

A nightly job enforces these and writes an audit entry of counts only.

---

## 5. Source-to-target mapping

### 5.1 Backend (Mongo) → Prisma
| Mongo collection.field | Prisma | Notes |
|---|---|---|
| `organizations.name/description/createdBy` | `Organization.name/description` | `createdBy` dropped (derive from first ORG_ADMIN) |
| `users.firstName,lastName,email,active,password,role,passwordChangedAt` | `User.*` | `active` → `status`; passwords are bcrypt: **import hash as-is** (compatible if algorithm retained or rehash-on-login) |
| `users.role: consultant/organization/chw` | `CLINICIAN/ORG_ADMIN/CHW` | |
| `roles` (unused) | — | dropped |
| `patients._id (uuid string)` | `Patient.id` | already UUID: preserved |
| `patients.firstName,lastName,phoneNumber,dateOfBirth,gender,organization,isActive` | same | gender lower-snake → enum upper |
| `consultations._id (ObjectId)` | `Consultation.id` (new uuid) | keep `legacyId` in a temp mapping table |
| `consultations.consultant,patient,title,isActive` | `consultantId,patientId,title,status` | `isActive=false` → COMPLETED |
| `chats.sender,userMessage,triageData,clinicalData,createdAt` | `Chat.*` | derive `urgencyLevel` from `triageData.triage_recommendation.urgency_level` |

### 5.2 Engine (SQL) → Prisma
| Engine table.field | Prisma | Notes |
|---|---|---|
| `patients.patient_uuid` | `Patient.id` | join key to Mongo `patients._id` |
| `patients.address,emergency_contact*,medical_history,allergies,current_medications` | `Patient.*` | **the Engine's values win** for these (Backend never stored them) |
| `patient_documents.*` | `PatientDocument.*` | `storage_path` (local) → upload to object storage, set `storageKey`; `processing_status` → enum |
| `consultation_sessions.*` | merged into `Chat.triageData/clinicalData` (already embedded: `session_uuid`) | `audio_file_path` dropped |
| `copilot_*` | out of scope (Tier 2) | |

### 5.3 Migration algorithm (only if OQ-01 = yes)
1. Freeze writes (maintenance window) on old Backend and Engine.
2. Export Mongo (`mongoexport`) and Engine tables (`pg_dump --data-only` or CSV).
3. Run `scripts/migrate/legacy_to_core.ts` in a transaction on a **Neon/Postgres branch**:
   a. create orgs, users (preserve emails/hashes, set `emailVerifiedAt=now()` flagged `legacy`), patients;
   b. merge Engine patient fields by `patient_uuid`;
   c. create consultations with a mapping table `legacy_consultation_map(oldObjectId,newId)`;
   d. insert chats in chronological order; compute denormalised fields;
   e. move documents to object storage; set status;
4. Verify with counts and checksum report (per org: users, patients, consultations, chats, documents).
5. Run the parity acceptance script ([02 §4](02-baseline-specification.md)) against the migrated branch.
6. Promote; keep legacy exports encrypted for 90 days, then delete.
If OQ-01 = no, skip migration and seed demo data only (§7).

---

## 6. Migration history policy

The repository contains Prisma migrations that were **never applied to any database** (`20260608000000_add_consultation_language` and the Mar 30 init). Because no database depends on them:
1. Archive existing migration folders under `packages/database/prisma/migrations_archive/` (git history retains them).
2. Generate a single `0001_core_baseline` from the target schema above.
3. From then on, forward-only migrations; each PR with a schema change includes a migration and passes `prisma migrate diff --exit-code` in CI.
4. Environment promotion: dev DB → preview DB branch per PR (Neon branching if adopted) → staging → production.

---

## 7. Seed data (non-PHI, synthetic)

`packages/database/seed.ts` creates:
- Org "Demo Clinic" (plan CORE), users `admin@demo.test`, `clinician@demo.test`, `chw@demo.test` with a **generated** password written to a git-ignored file (never committed or echoed);
- 5 synthetic patients covering newborn, child, adult, maternal, geriatric;
- 1 consultation per mode with canned AI outputs for UI development;
- Golden eval fixtures are separate (in `eval/`).

---

## 8. Indexing and performance notes

| Query | Index |
|---|---|
| Patient list by org + search | `(organizationId, lastName, firstName)`; trigram index on name for search (P1) |
| Clinician queue (escalated, newest) | `(organizationId, status, updatedAt desc)` |
| Consultation history | `(patientId, createdAt desc)` |
| Messages in a consultation | `(consultationId, createdAt)` |
| Idempotent writes | `unique(consultationId, clientMsgId)` |
| Retention sweeps | `public_triage_sessions(expiresAt)`, `sessions(expiresAt)` |
| Review queue | `review_flags(status, createdAt)` |

JSONB payloads (`triageData`, `clinicalData`) are validated against contracts on write; no queries inside JSON except via denormalised columns.
