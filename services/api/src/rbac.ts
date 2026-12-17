import type { UserRole } from "@prisma/client";

/** Permission matrix (docs/06 §1.3). Server-enforced; the client is never trusted. */
export const PERMISSIONS = [
  "org.read", "org.update", "users.list", "users.invite", "users.manage",
  "patients.create", "patients.update", "patients.read",
  "documents.upload", "documents.read",
  "consultations.create.triage", "consultations.create.clinical", "consultations.read.metadata", "consultations.read.messages",
  "consultations.escalate", "messages.review", "messages.flag",
  "reports.generate", "admin.audit.read", "admin.stats.read",
  "review.queue.read", "review.queue.resolve",
  "patients.export", "patients.erase",   // NDPA data-subject rights (docs/08 §7.4)
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const CLINICAL_COMMON: Permission[] = [
  "org.read", "patients.create", "patients.update", "patients.read", "documents.upload", "documents.read",
  "consultations.read.metadata", "consultations.read.messages", "consultations.escalate", "messages.flag", "reports.generate",
];

export const ROLE_PERMISSIONS: Record<UserRole, ReadonlySet<Permission>> = {
  ORG_ADMIN: new Set<Permission>([
    "org.read", "org.update", "users.list", "users.invite", "users.manage",
    "patients.create", "patients.update", "patients.read", "documents.upload", "documents.read",
    "consultations.read.metadata", "messages.flag", "reports.generate", "admin.audit.read", "admin.stats.read",
    "patients.export", "patients.erase",   // the org admin fulfils data-subject requests (access/portability + erasure)
  ]),
  CLINICIAN: new Set<Permission>([
    ...CLINICAL_COMMON, "users.list", "consultations.create.triage", "consultations.create.clinical", "messages.review",
    "patients.export",   // a clinician can produce a patient's data-access export
    "review.queue.read", "review.queue.resolve",   // flags are clinical content, so only clinicians work the queue (FR-ADM-04)
  ]),
  CHW: new Set<Permission>([...CLINICAL_COMMON, "consultations.create.triage"]),
};

export const can = (role: UserRole, p: Permission): boolean => ROLE_PERMISSIONS[role].has(p);
export const permissionsFor = (role: UserRole): Permission[] => [...ROLE_PERMISSIONS[role]];
