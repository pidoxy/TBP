import { Router } from "express";
import { z } from "zod";
import type { Deps } from "../deps";
import { asyncHandler, notFound } from "../lib/errors";
import { idempotent } from "../lib/idempotency";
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
    const since = new Date(Date.now() - 30 * 86_400_000);
    const ai = (mode: "TRIAGE" | "CLINICAL") => db.chat.aggregate({
      where: { organizationId: org, sender: "SYSTEM", createdAt: { gte: since }, consultation: { mode } },
      _sum: { aiCostMicroUsd: true, aiInputTokens: true, aiOutputTokens: true },
    });
    const [byStatus, byUrgency, byLang, users, patients, triageCost, clinicalCost, triagesDone] = await Promise.all([
      db.consultation.groupBy({ by: ["status"], where: { organizationId: org }, _count: { _all: true } }),
      db.chat.groupBy({ by: ["urgencyLevel"], where: { organizationId: org, urgencyLevel: { not: null } }, _count: { _all: true } }),
      db.consultation.groupBy({ by: ["languageSetting"], where: { organizationId: org }, _count: { _all: true } }),
      db.user.count({ where: { organizationId: org, status: "ACTIVE" } }),
      db.patient.count({ where: { organizationId: org, isActive: true } }),
      ai("TRIAGE"), ai("CLINICAL"),
      // completed AI triages (a result with an urgency, not a rule-only fallback, which costs nothing)
      db.chat.count({ where: { organizationId: org, sender: "SYSTEM", createdAt: { gte: since }, urgencyLevel: { not: null }, aiCostMicroUsd: { not: null }, consultation: { mode: "TRIAGE" } } }),
    ]);
    const usd = (micro: number | null | undefined) => Math.round(micro ?? 0) / 1_000_000;
    const triageUsd = usd(triageCost._sum.aiCostMicroUsd);
    const perTriageUsd = triagesDone ? Math.round((triageUsd / triagesDone) * 1_000_000) / 1_000_000 : null;
    res.json({
      users, patients,
      consultationsByStatus: Object.fromEntries(byStatus.map((x) => [x.status, x._count._all])),
      urgencyMix: Object.fromEntries(byUrgency.map((x) => [x.urgencyLevel, x._count._all])),
      languageMix: Object.fromEntries(byLang.map((x) => [x.languageSetting, x._count._all])),
      // NFR-14: model cost over the last 30 days. Follow-up questions are counted in the triage they belong to.
      aiCost: {
        days: 30, triages: triagesDone, triageUsd, clinicalUsd: usd(clinicalCost._sum.aiCostMicroUsd), perTriageUsd,
        budgetPerTriageUsd: d.cfg.TRIAGE_COST_BUDGET_USD, overBudget: perTriageUsd !== null && perTriageUsd > d.cfg.TRIAGE_COST_BUDGET_USD,
        tokens: { input: (triageCost._sum.aiInputTokens ?? 0) + (clinicalCost._sum.aiInputTokens ?? 0), output: (triageCost._sum.aiOutputTokens ?? 0) + (clinicalCost._sum.aiOutputTokens ?? 0) },
      },
    });
  }));
  /** Review queue (FR-ADM-04): flags raised by staff or by the safety rules, oldest open first, with enough of the message to judge it.
   *  Clinicians only — the excerpt is clinical content. Resolving is audited; the flagged message itself is never changed here. */
  const excerptOf = (c: { sender: string; userMessage: string | null; triageData: unknown; clinicalData: unknown }) => {
    type Rec = { triage_recommendation?: { summary_of_findings?: string } };
    const t = c.triageData as (Rec & { result?: Rec; next_question?: string }) | null;   // stored as { status, result } or { status: "ASKING", next_question }
    const k = c.clinicalData as { clinical_support_details?: { differential_summary_for_doctor?: string } } | null;
    const text = c.sender === "USER" ? c.userMessage : (t?.result?.triage_recommendation?.summary_of_findings ?? t?.triage_recommendation?.summary_of_findings ?? t?.next_question ?? k?.clinical_support_details?.differential_summary_for_doctor ?? null);
    return text ? text.slice(0, 200) : null;
  };
  r.get("/admin/review-queue", mw.authenticate, mw.requirePerm("review.queue.read"),
    validate({ query: z.object({ status: z.enum(["OPEN", "RESOLVED", "DISMISSED"]).default("OPEN"), reason: z.enum(["INCORRECT", "UNSAFE", "MISSED_RED_FLAG", "BAD_TRANSLATION", "BAD_TRANSCRIPT", "OTHER"]).optional(), cursor: z.string().uuid().optional(), limit: z.coerce.number().int().min(1).max(100).default(25) }) }),
    asyncHandler(async (req, res) => {
      const q = req.query as unknown as { status: "OPEN" | "RESOLVED" | "DISMISSED"; reason?: string; cursor?: string; limit: number };
      const org = req.auth!.orgId;
      const rows = await db.reviewFlag.findMany({
        where: { organizationId: org, status: q.status, ...(q.reason ? { reason: q.reason as never } : {}) },
        orderBy: [{ createdAt: q.status === "OPEN" ? "asc" : "desc" }, { id: "asc" }], take: q.limit + 1, ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
        include: { chat: { select: { id: true, consultationId: true, sender: true, userMessage: true, triageData: true, clinicalData: true, urgencyLevel: true, urgencySource: true, reviewState: true, createdAt: true } } },
      });
      const page = rows.slice(0, q.limit);
      const ids = [...new Set(page.flatMap((f) => [f.raisedById, f.resolvedById]).filter((x): x is string => !!x))];
      const users = ids.length ? await db.user.findMany({ where: { organizationId: org, id: { in: ids } }, select: { id: true, firstName: true, lastName: true } }) : [];
      const names = new Map(users.map((u) => [u.id, `${u.firstName} ${u.lastName}`]));
      const open = await db.reviewFlag.count({ where: { organizationId: org, status: "OPEN" } });
      res.json({
        openCount: open,
        items: page.map((f) => ({
          id: f.id, reason: f.reason, note: f.note, status: f.status, createdAt: f.createdAt, resolution: f.resolution, resolvedAt: f.resolvedAt,
          raisedBy: f.raisedById ? { id: f.raisedById, name: names.get(f.raisedById) ?? null } : null,     // null = raised by the safety rules
          resolvedBy: f.resolvedById ? { id: f.resolvedById, name: names.get(f.resolvedById) ?? null } : null,
          message: { id: f.chat.id, consultationId: f.chat.consultationId, sender: f.chat.sender, urgencyLevel: f.chat.urgencyLevel, urgencySource: f.chat.urgencySource, reviewState: f.chat.reviewState, createdAt: f.chat.createdAt, excerpt: excerptOf(f.chat) },
        })),
        nextCursor: rows.length > q.limit ? page[page.length - 1]!.id : null,
      });
    }));

  r.patch("/admin/review-queue/:id", mw.authenticate, mw.csrf, mw.requirePerm("review.queue.resolve"),
    validate({ params: z.object({ id: z.string().uuid() }), body: z.object({ status: z.enum(["RESOLVED", "DISMISSED"]), resolution: z.string().trim().min(3).max(2000) }).strict() }),
    idempotent(db, "review.resolve"),
    asyncHandler(async (req, res) => {
      const org = req.auth!.orgId;
      const f = await db.reviewFlag.findFirst({ where: { id: req.params.id as string, organizationId: org } });
      if (!f) throw notFound("Flag");
      const u = await db.reviewFlag.update({ where: { id: f.id, organizationId: org }, data: { status: req.body.status, resolution: req.body.resolution, resolvedById: req.auth!.userId, resolvedAt: new Date() } });
      await d.audit(req, { action: "flag.resolve", entityType: "review_flag", entityId: f.id, metadata: { status: req.body.status, reason: f.reason } });
      res.json({ id: u.id, status: u.status, resolvedAt: u.resolvedAt });
    }));
  return r;
}
