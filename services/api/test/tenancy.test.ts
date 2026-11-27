import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { hasOrgFilter, makeDb, TenantGuardError } from "../src/lib/prisma";

const URL = process.env.DATABASE_URL!;

describe("tenant guard (TC-SEC-02)", () => {
  it("hasOrgFilter only trusts top-level or AND filters, never OR/NOT", () => {
    expect(hasOrgFilter({ organizationId: "x" })).toBe(true);
    expect(hasOrgFilter({ AND: [{ id: "1" }, { organizationId: "x" }] })).toBe(true);
    expect(hasOrgFilter({ OR: [{ organizationId: "x" }, { id: "1" }] })).toBe(false);
    expect(hasOrgFilter({ NOT: { organizationId: "x" } })).toBe(false);
    expect(hasOrgFilter({ organizationId: undefined })).toBe(false);
    expect(hasOrgFilter(undefined)).toBe(false);
  });

  it("throws when a tenant model is queried without organizationId", async () => {
    const { db, unscopedDb } = makeDb(URL);
    try {
      await expect(db.patient.findMany({ where: {} })).rejects.toBeInstanceOf(TenantGuardError);
      await expect(db.patient.findMany({} as never)).rejects.toBeInstanceOf(TenantGuardError);
      await expect(db.consultation.findFirst({ where: { id: "00000000-0000-0000-0000-000000000000" } })).rejects.toBeInstanceOf(TenantGuardError);
      await expect(db.chat.deleteMany({ where: { consultationId: "00000000-0000-0000-0000-000000000000" } })).rejects.toBeInstanceOf(TenantGuardError);
      await expect(db.patient.create({ data: { firstName: "a", lastName: "b", dateOfBirth: new Date(), gender: "MALE" } as never })).rejects.toBeInstanceOf(TenantGuardError);
      // With a filter it is allowed (returns nothing for a random org):
      await expect(db.patient.findMany({ where: { organizationId: "00000000-0000-0000-0000-000000000000" } })).resolves.toEqual([]);
    } finally { await unscopedDb.$disconnect(); }
  });
});

describe("unscoped client is confined to allow-listed modules", () => {
  const ALLOWED = new Set([
    "auth/middleware.ts", "auth/routes.ts", "auth/service.ts", "lib/audit.ts", "lib/prisma.ts", "bootstrap.ts", "deps.ts",
    "modules/health.ts", "modules/org-users.ts", "lib/quota.ts", "modules/patients.ts", "modules/turns.ts", "realtime/ws.ts", "index.ts",
    "jobs.ts",   // background jobs act across tenants by id (document.ocr, retention.sweep)
  ]);
  const walk = (dir: string): string[] => readdirSync(dir).flatMap((f) => { const p = path.join(dir, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
  it("only allow-listed files reference unscopedDb", () => {
    const root = path.resolve(__dirname, "../src");
    const offenders = walk(root).filter((f) => f.endsWith(".ts") && readFileSync(f, "utf8").includes("unscopedDb")).map((f) => path.relative(root, f)).filter((f) => !ALLOWED.has(f));
    expect(offenders).toEqual([]);
  });
});
