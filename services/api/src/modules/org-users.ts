import { Router } from "express";
import { z } from "zod";
import type { Deps } from "../deps";
import { randomToken, sha256 } from "../lib/crypto";
import { asyncHandler, conflict, forbidden, notFound } from "../lib/errors";
import { inviteEmail } from "../lib/emails";
import { validate } from "../lib/validate";
import { publicUser } from "../auth/service";

const idParam = z.object({ id: z.string().uuid() });
const role = z.enum(["ORG_ADMIN", "CLINICIAN", "CHW"]);

export function orgUserRoutes(d: Deps): Router {
  const r = Router();
  const { db, unscopedDb, mw, audit, mailer, cfg } = d;
  const auth = mw.authenticate;

  // ── Organisation ──
  r.get("/org", auth, mw.requirePerm("org.read"), asyncHandler(async (req, res) => {
    const org = await unscopedDb.organization.findFirst({ where: { id: req.auth!.orgId, deletedAt: null } });
    if (!org) throw notFound("Organisation");
    res.json({ id: org.id, name: org.name, description: org.description, plan: org.plan, status: org.status, createdAt: org.createdAt });
  }));

  r.patch("/org", auth, mw.csrf, mw.requirePerm("org.update"),
    validate({ body: z.object({ name: z.string().min(2).max(120).optional(), description: z.string().max(500).nullable().optional() }).strict() }),
    asyncHandler(async (req, res) => {
      const org = await unscopedDb.organization.update({ where: { id: req.auth!.orgId }, data: req.body });
      await audit(req, { action: "org.update", entityType: "organization", entityId: org.id, metadata: { fields: Object.keys(req.body) } });
      res.json({ id: org.id, name: org.name, description: org.description });
    }));

  r.delete("/org", auth, mw.csrf, mw.requirePerm("org.update"), asyncHandler(async (req, res) => {
    await unscopedDb.organization.update({ where: { id: req.auth!.orgId }, data: { deletedAt: new Date(), status: "SUSPENDED" } });
    await unscopedDb.session.updateMany({ where: { user: { organizationId: req.auth!.orgId }, revokedAt: null }, data: { revokedAt: new Date() } });
    await audit(req, { action: "org.delete", entityType: "organization", entityId: req.auth!.orgId });
    res.status(204).end();
  }));

  // ── Users ──
  r.get("/users", auth, mw.requirePerm("users.list"),
    validate({ query: z.object({ role: role.optional(), status: z.enum(["ACTIVE", "DEACTIVATED", "PENDING"]).optional() }) }),
    asyncHandler(async (req, res) => {
      const q = req.query as { role?: "ORG_ADMIN" | "CLINICIAN" | "CHW"; status?: "ACTIVE" | "DEACTIVATED" | "PENDING" };
      const users = await db.user.findMany({ where: { organizationId: req.auth!.orgId, ...q }, orderBy: { createdAt: "asc" } });
      const full = req.auth!.role === "ORG_ADMIN";
      res.json({ items: users.map((u) => full ? { ...publicUser(u), lastLoginAt: u.lastLoginAt } : { id: u.id, firstName: u.firstName, lastName: u.lastName, role: u.role }), nextCursor: null });
    }));

  r.post("/users/invite", auth, mw.csrf, mw.requirePerm("users.invite"),
    validate({ body: z.object({ email: z.string().email().max(254), role }) }),
    asyncHandler(async (req, res) => {
      const email = req.body.email.toLowerCase();
      if (await unscopedDb.user.findUnique({ where: { email } })) throw conflict("A user with this email already exists");
      const token = randomToken(32);
      const invite = await db.invite.create({
        data: { organizationId: req.auth!.orgId, email, role: req.body.role, tokenHash: sha256(token), invitedById: req.auth!.userId, expiresAt: new Date(Date.now() + 7 * 86_400_000) },
      });
      const [inviter, orgRow] = await Promise.all([db.user.findFirst({ where: { id: req.auth!.userId, organizationId: req.auth!.orgId } }), db.organization.findFirst({ where: { id: req.auth!.orgId } })]);
      await mailer.send({ to: email, ...inviteEmail({ inviter: inviter ? `${inviter.firstName} ${inviter.lastName}` : undefined, org: orgRow?.name, role: req.body.role, link: `${cfg.APP_BASE_URL}/accept-invite?token=${encodeURIComponent(token)}`, days: 7 }) });
      await audit(req, { action: "user.invite", entityType: "invite", entityId: invite.id, metadata: { role: req.body.role } });
      res.status(201).json({ inviteId: invite.id });
    }));

  r.get("/users/invites", auth, mw.requirePerm("users.invite"), asyncHandler(async (req, res) => {
    const items = await db.invite.findMany({ where: { organizationId: req.auth!.orgId, acceptedAt: null, expiresAt: { gt: new Date() } }, orderBy: { createdAt: "desc" } });
    res.json({ items: items.map((i) => ({ id: i.id, email: i.email, role: i.role, expiresAt: i.expiresAt, createdAt: i.createdAt })) });
  }));

  r.delete("/users/invites/:id", auth, mw.csrf, mw.requirePerm("users.invite"), validate({ params: idParam }), asyncHandler(async (req, res) => {
    const n = await db.invite.deleteMany({ where: { id: (req.params.id as string), organizationId: req.auth!.orgId } });
    if (n.count === 0) throw notFound("Invite");
    await audit(req, { action: "user.invite.revoked", entityType: "invite", entityId: (req.params.id as string) });
    res.status(204).end();
  }));

  r.patch("/users/:id", auth, mw.csrf, mw.requirePerm("users.manage"), validate({
    params: idParam, body: z.object({ role: role.optional(), status: z.enum(["ACTIVE", "DEACTIVATED"]).optional() }).strict(),
  }), asyncHandler(async (req, res) => {
    const target = await db.user.findFirst({ where: { id: (req.params.id as string), organizationId: req.auth!.orgId } });
    if (!target) throw notFound("User");
    if (target.id === req.auth!.userId) throw forbidden("You cannot change your own role or status");
    const demoting = target.role === "ORG_ADMIN" && ((req.body.role && req.body.role !== "ORG_ADMIN") || req.body.status === "DEACTIVATED");
    if (demoting) {
      const admins = await db.user.count({ where: { organizationId: req.auth!.orgId, role: "ORG_ADMIN", status: "ACTIVE" } });
      if (admins <= 1) throw conflict("The organisation must keep at least one active admin");
    }
    const updated = await db.user.update({ where: { id: target.id, organizationId: req.auth!.orgId }, data: req.body });
    // Session revocation makes deactivation / role change effective immediately (TC-ID-10).
    await unscopedDb.session.updateMany({ where: { userId: target.id, revokedAt: null }, data: { revokedAt: new Date() } });
    d.events.disconnectUser(target.id);
    await audit(req, { action: req.body.status === "DEACTIVATED" ? "user.deactivate" : "user.update", entityType: "user", entityId: target.id, metadata: { fields: Object.keys(req.body) } });
    res.json(publicUser(updated));
  }));

  return r;
}
