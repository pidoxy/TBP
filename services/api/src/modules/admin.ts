import { Router } from "express";
import { z } from "zod";
import type { Deps } from "../deps";
import { asyncHandler } from "../lib/errors";
import { validate } from "../lib/validate";

export function adminRoutes(d: Deps): Router {
  const r = Router();
  const { db, mw } = d;
  r.get("/admin/audit", mw.authenticate, mw.requirePerm("admin.audit.read"),
    validate({ query: z.object({ actor: z.string().uuid().optional(), action: z.string().max(80).optional(), cursor: z.string().uuid().optional(), limit: z.coerce.number().int().min(1).max(200).default(50) }) }),
    asyncHandler(async (req, res) => {
      const q = req.query as unknown as { actor?: string; action?: string; cursor?: string; limit: number };
      const rows = await db.auditLog.findMany({
        where: { organizationId: req.auth!.orgId, ...(q.actor ? { actorId: q.actor } : {}), ...(q.action ? { action: { startsWith: q.action } } : {}) },
        orderBy: [{ createdAt: "desc" }, { id: "asc" }], take: q.limit + 1, ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
      });
      const page = rows.slice(0, q.limit);
      // Names help an admin read the log; they come from the same organisation only.
      const ids = [...new Set(page.map((x) => x.actorId).filter((x): x is string => !!x))];
      const users = ids.length ? await db.user.findMany({ where: { organizationId: req.auth!.orgId, id: { in: ids } }, select: { id: true, firstName: true, lastName: true } }) : [];
      const names = new Map(users.map((u) => [u.id, `${u.firstName} ${u.lastName}`]));
      res.json({ items: page.map((x) => ({ ...x, actorName: x.actorId ? (names.get(x.actorId) ?? null) : null })), nextCursor: rows.length > q.limit ? page[page.length - 1]!.id : null });
    }));

  /** Aggregates only — no patient identifiers (TC-ADM-03). */
  r.get("/admin/stats", mw.authenticate, mw.requirePerm("admin.stats.read"), asyncHandler(async (req, res) => {
    const org = req.auth!.orgId;
    const [byStatus, byUrgency, byLang, users, patients] = await Promise.all([
      db.consultation.groupBy({ by: ["status"], where: { organizationId: org }, _count: { _all: true } }),
      db.chat.groupBy({ by: ["urgencyLevel"], where: { organizationId: org, urgencyLevel: { not: null } }, _count: { _all: true } }),
      db.consultation.groupBy({ by: ["languageSetting"], where: { organizationId: org }, _count: { _all: true } }),
      db.user.count({ where: { organizationId: org, status: "ACTIVE" } }),
      db.patient.count({ where: { organizationId: org, isActive: true } }),
    ]);
    res.json({
      users, patients,
      consultationsByStatus: Object.fromEntries(byStatus.map((x) => [x.status, x._count._all])),
      urgencyMix: Object.fromEntries(byUrgency.map((x) => [x.urgencyLevel, x._count._all])),
      languageMix: Object.fromEntries(byLang.map((x) => [x.languageSetting, x._count._all])),
    });
  }));
  return r;
}
