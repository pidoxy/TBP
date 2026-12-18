/** Demo data: a handful of FICTIONAL patients for a live CHW triage demo, on top of dev-seed (Demo Clinic + the three users + Amina Bello).
 *  Ages are chosen so the common frontline cases are all covered: infant, child, pregnancy, adult, older adult. Idempotent; refuses to run in production.
 *  Run after dev-seed:  tsx scripts/dev-seed.ts && tsx scripts/demo-patients.ts  (scripts/demo.sh does both). */
import { PrismaClient } from "@prisma/client";

if (process.env.NODE_ENV === "production") throw new Error("demo-patients refuses to run in production");
const db = new PrismaClient();

const PATIENTS = [
  { firstName: "Ibrahim", lastName: "Musa", dateOfBirth: "2024-09-10", gender: "MALE", medicalHistory: null, allergies: null, currentMedications: null },
  { firstName: "Ngozi", lastName: "Eze", dateOfBirth: "1998-05-14", gender: "FEMALE", medicalHistory: "8 months pregnant, second pregnancy", allergies: null, currentMedications: "Folic acid, iron" },
  { firstName: "Fatima", lastName: "Yusuf", dateOfBirth: "1992-08-21", gender: "FEMALE", medicalHistory: null, allergies: null, currentMedications: null },
  { firstName: "Segun", lastName: "Adeyemi", dateOfBirth: "1964-02-02", gender: "MALE", medicalHistory: "High blood pressure", allergies: null, currentMedications: "Amlodipine 5 mg daily" },
] as const;

async function main() {
  const org = await db.organization.findFirst({ where: { name: "Demo Clinic" } });
  if (!org) throw new Error("Demo Clinic not found: run scripts/dev-seed.ts first");
  let added = 0;
  for (const p of PATIENTS) {
    if (await db.patient.findFirst({ where: { organizationId: org.id, firstName: p.firstName, lastName: p.lastName } })) continue;
    await db.patient.create({ data: {
      organizationId: org.id, ...p, dateOfBirth: new Date(p.dateOfBirth),
      consentDataUse: true, consentRecordedAt: new Date(), consentRecordedByName: "Chiamaka Demo", consentVersion: "ndpa-2026-12",
    } });
    added++;
  }
  console.log(`demo patients: ${added} added, ${PATIENTS.length - added} already there (all fictional)`);
}
main().finally(() => db.$disconnect());
