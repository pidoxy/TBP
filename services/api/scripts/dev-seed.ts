/** Local development seed: a demo organisation with a verified admin, clinician and CHW, plus one patient.
 *  Refuses to run in production. Idempotent. The shared dev password is DEV_SEED_PASSWORD (default below) — never use it anywhere real. */
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/lib/crypto";

if (process.env.NODE_ENV === "production") throw new Error("dev-seed refuses to run in production");
export const DEV_PASSWORD = process.env.DEV_SEED_PASSWORD ?? "Dev-Seed-Passw0rd!";
const db = new PrismaClient();

async function main() {
  let org = await db.organization.findFirst({ where: { name: "Demo Clinic" } });
  org ??= await db.organization.create({ data: { name: "Demo Clinic" } });
  const passwordHash = await hashPassword(DEV_PASSWORD);
  for (const [email, role, first] of [["admin@demo.aidcare.test", "ORG_ADMIN", "Ada"], ["clinician@demo.aidcare.test", "CLINICIAN", "Chidi"], ["chw@demo.aidcare.test", "CHW", "Chiamaka"]] as const) {
    await db.user.upsert({
      where: { email }, update: { passwordHash, status: "ACTIVE", emailVerifiedAt: new Date(), failedLogins: 0, lockedUntil: null },
      create: { organizationId: org.id, email, passwordHash, firstName: first, lastName: "Demo", role, status: "ACTIVE", emailVerifiedAt: new Date() },
    });
  }
  if (!(await db.patient.findFirst({ where: { organizationId: org.id } }))) {
    await db.patient.create({ data: { organizationId: org.id, firstName: "Amina", lastName: "Bello", dateOfBirth: new Date("2021-03-04"), gender: "FEMALE", allergies: "penicillin", consentDataUse: true, consentRecordedAt: new Date() } });
  }
  console.log("seeded Demo Clinic: admin@, clinician@, chw@ demo.aidcare.test (password: see DEV_SEED_PASSWORD / scripts/dev-seed.ts)");
}
main().finally(() => db.$disconnect());
