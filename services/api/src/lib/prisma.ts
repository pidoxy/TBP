import { PrismaClient } from "@prisma/client";

/**
 * Tenant guard (TC-SEC-02, ADR-04/HZ-09): every query on a tenant model must carry `organizationId`
 * in its top-level `where` (or inside AND), and creates must set it. Violations THROW instead of leaking data.
 * The un-guarded client is exported only as `unscopedDb` and may be imported only by allow-listed modules
 * (checked by test/tenancy.test.ts).
 */
const TENANT_MODELS = new Set(["Patient", "PatientDocument", "Consultation", "Chat", "ReviewFlag", "Invite", "AuditLog", "User"]);
const NEEDS_WHERE = new Set([
  "findMany", "findFirst", "findFirstOrThrow", "findUnique", "findUniqueOrThrow", "count", "aggregate", "groupBy",
  "update", "updateMany", "delete", "deleteMany", "upsert",
]);

export class TenantGuardError extends Error {}

export function hasOrgFilter(where: unknown): boolean {
  if (!where || typeof where !== "object") return false;
  const w = where as Record<string, unknown>;
  if (w.organizationId !== undefined && w.organizationId !== null) return true;
  const and = w.AND;
  if (Array.isArray(and)) return and.some(hasOrgFilter);
  return and ? hasOrgFilter(and) : false;
}

export function makeDb(url?: string) {
  const base = new PrismaClient(url ? { datasources: { db: { url } } } : undefined);
  const guarded = base.$extends({
    name: "tenant-guard",
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          if (TENANT_MODELS.has(model)) {
            const a = args as { where?: unknown; data?: Record<string, unknown> | Record<string, unknown>[] };
            if (NEEDS_WHERE.has(operation) && !hasOrgFilter(a.where)) {
              throw new TenantGuardError(`${model}.${operation} without organizationId in where`);
            }
            if (operation === "create" || operation === "createMany") {
              const rows = Array.isArray(a.data) ? a.data : [a.data ?? {}];
              if (model !== "AuditLog" && rows.some((r) => !r.organizationId)) {
                throw new TenantGuardError(`${model}.${operation} without organizationId in data`);
              }
            }
          }
          return query(args);
        },
      },
    },
  });
  return { db: guarded, unscopedDb: base };
}

export type Db = ReturnType<typeof makeDb>["db"];
export type UnscopedDb = ReturnType<typeof makeDb>["unscopedDb"];
