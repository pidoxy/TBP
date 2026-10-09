import type { Request } from "express";
import type { User } from "@prisma/client";
import { randomUUID } from "node:crypto";
import type { Config } from "../config";
import type { Audit } from "../lib/audit";
import { hashId, hashPassword, randomToken, sha256, signToken, verifyPassword } from "../lib/crypto";
import { authRequired, conflict, forbidden, invalid } from "../lib/errors";
import type { Mailer } from "../lib/mailer";
import type { UnscopedDb } from "../lib/prisma";
import type { IssuedTokens } from "./cookies";

const MAX_FAILED = 10;
const LOCK_MIN = 15;
const DAY = 86_400_000;
const DUMMY_HASH = "scrypt$32768$8$1$AAAAAAAAAAAAAAAAAAAAAA==$" + Buffer.alloc(64).toString("base64");

export function assertPasswordPolicy(pw: string): void {
  if (pw.length < 10) throw invalid("Password must be at least 10 characters", [{ path: "password", issue: "too short" }]);
  if (pw.length > 128) throw invalid("Password is too long", [{ path: "password", issue: "too long" }]);
  if (/^(.)\1+$/.test(pw)) throw invalid("Password is too weak", [{ path: "password", issue: "repeated character" }]);
}

export const publicUser = (u: Pick<User, "id" | "organizationId" | "email" | "firstName" | "lastName" | "role" | "status" | "preferredLanguage">) => ({
  id: u.id, organizationId: u.organizationId, email: u.email, firstName: u.firstName, lastName: u.lastName,
  role: u.role, status: u.status, preferredLanguage: u.preferredLanguage,
});

export function makeAuthService(deps: { cfg: Config; db: UnscopedDb; audit: Audit; mailer: Mailer }) {
  const { cfg, db, audit, mailer } = deps;
  const link = (path: string, token: string) => `${cfg.APP_BASE_URL}${path}?token=${encodeURIComponent(token)}`;

  async function issueSession(user: Pick<User, "id">, req: Request, familyId: string = randomUUID()): Promise<IssuedTokens & { sessionId: string }> {
    const refreshToken = randomToken(48);
    const session = await db.session.create({
      data: {
        userId: user.id, familyId, tokenHash: sha256(refreshToken),
        userAgent: req.headers["user-agent"]?.toString().slice(0, 200),
        ipHash: req.ip ? hashId(cfg.SESSION_SECRET, req.ip) : null,
        expiresAt: new Date(Date.now() + cfg.REFRESH_TTL_DAYS * DAY),
      },
    });
    const accessToken = signToken({ sub: user.id, sid: session.id }, cfg.SESSION_SECRET, cfg.ACCESS_TTL_MIN * 60);
    return { accessToken, refreshToken, csrfToken: randomToken(24), sessionId: session.id };
  }

  async function newEmailToken(userId: string, purpose: "VERIFY_EMAIL" | "RESET_PASSWORD", ttlMs: number): Promise<string> {
    const token = randomToken(32);
    await db.emailToken.create({ data: { userId, purpose, tokenHash: sha256(token), expiresAt: new Date(Date.now() + ttlMs) } });
    return token;
  }

  async function consumeEmailToken(token: string, purpose: "VERIFY_EMAIL" | "RESET_PASSWORD") {
    const row = await db.emailToken.findUnique({ where: { tokenHash: sha256(token) } });
    if (!row || row.purpose !== purpose || row.usedAt || row.expiresAt < new Date()) throw invalid("Token is invalid or expired");
    // Single use, atomically.
    const res = await db.emailToken.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date() } });
    if (res.count !== 1) throw invalid("Token is invalid or expired");
    return row;
  }

  return {
    issueSession,

    async signupOrg(req: Request, b: { orgName: string; adminFirstName: string; adminLastName: string; email: string; password: string }) {
      assertPasswordPolicy(b.password);
      const email = b.email.trim().toLowerCase();
      const existing = await db.user.findUnique({ where: { email } });
      if (existing) {
        // Do not reveal registration state; the response is identical.
        await audit(req, { action: "auth.signup.duplicate", organizationId: existing.organizationId });
        return { pendingVerification: true };
      }
      const passwordHash = await hashPassword(b.password);
      const user = await db.$transaction(async (tx) => {
        const org = await tx.organization.create({ data: { name: b.orgName.trim() } });
        return tx.user.create({
          data: {
            organizationId: org.id, email, passwordHash, firstName: b.adminFirstName.trim(), lastName: b.adminLastName.trim(),
            role: "ORG_ADMIN", status: "PENDING", passwordChangedAt: new Date(),
          },
        });
      });
      const token = await newEmailToken(user.id, "VERIFY_EMAIL", 2 * DAY);
      await mailer.send({ to: email, subject: "Verify your AidCare account", text: `Welcome to AidCare.\nVerify your email: ${link("/verify-email", token)}\nThis link expires in 48 hours.` });
      await audit(req, { action: "auth.signup", organizationId: user.organizationId, actorId: user.id, entityType: "organization", entityId: user.organizationId });
      return { pendingVerification: true };
    },

    async verifyEmail(req: Request, token: string) {
      const row = await consumeEmailToken(token, "VERIFY_EMAIL");
      const user = await db.user.update({ where: { id: row.userId }, data: { emailVerifiedAt: new Date(), status: "ACTIVE" } });
      await audit(req, { action: "auth.email.verified", organizationId: user.organizationId, actorId: user.id });
    },

    async login(req: Request, emailRaw: string, password: string) {
      const email = emailRaw.trim().toLowerCase();
      const user = await db.user.findUnique({ where: { email } });
      if (!user) {
        await verifyPassword(password, DUMMY_HASH); // equalise timing
        await audit(req, { action: "auth.login.failed", metadata: { reason: "unknown" } });
        throw authRequired("Invalid email or password");
      }
      if (user.lockedUntil && user.lockedUntil > new Date()) {
        await audit(req, { action: "auth.login.locked", organizationId: user.organizationId, actorId: user.id });
        throw authRequired("Invalid email or password");
      }
      const ok = await verifyPassword(password, user.passwordHash);
      if (!ok) {
        const failed = user.failedLogins + 1;
        await db.user.update({
          where: { id: user.id },
          data: failed >= MAX_FAILED ? { failedLogins: 0, lockedUntil: new Date(Date.now() + LOCK_MIN * 60_000) } : { failedLogins: failed },
        });
        await audit(req, { action: "auth.login.failed", organizationId: user.organizationId, actorId: user.id, metadata: { reason: "password", locked: failed >= MAX_FAILED } });
        throw authRequired("Invalid email or password");
      }
      if (user.status === "DEACTIVATED") throw forbidden("Account is deactivated");
      if (user.status === "PENDING" || !user.emailVerifiedAt) throw forbidden("Email address is not verified");
      await db.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null, lastLoginAt: new Date() } });
      const tokens = await issueSession(user, req);
      await audit(req, { action: "auth.login", organizationId: user.organizationId, actorId: user.id });
      return { user: publicUser(user), tokens };
    },

    /** Refresh-token rotation with reuse detection (TC-SEC-05): presenting a rotated/revoked token revokes the whole family. */
    async refresh(req: Request, refreshToken: string) {
      const s = await db.session.findUnique({ where: { tokenHash: sha256(refreshToken) } });
      if (!s) throw authRequired("Session expired");
      if (s.revokedAt) {
        if (s.replacedBy) { // reuse of an already-rotated token ⇒ treat as theft
          await db.session.updateMany({ where: { familyId: s.familyId, revokedAt: null }, data: { revokedAt: new Date() } });
          await audit(req, { action: "auth.refresh.reuse_detected", actorId: s.userId, metadata: { familyId: s.familyId } });
        }
        throw authRequired("Session expired");
      }
      if (s.expiresAt < new Date()) throw authRequired("Session expired");
      const user = await db.user.findUnique({ where: { id: s.userId } });
      if (!user || user.status !== "ACTIVE") throw authRequired("Session expired");
      const next = await issueSession(user, req, s.familyId);
      await db.session.update({ where: { id: s.id }, data: { revokedAt: new Date(), replacedBy: next.sessionId } });
      return { user: publicUser(user), tokens: next };
    },

    async logout(req: Request, sessionId: string) {
      await db.session.updateMany({ where: { id: sessionId, revokedAt: null }, data: { revokedAt: new Date() } });
      await audit(req, { action: "auth.logout" });
    },

    async forgotPassword(req: Request, emailRaw: string) {
      const user = await db.user.findUnique({ where: { email: emailRaw.trim().toLowerCase() } });
      if (user && user.status === "ACTIVE") {
        const token = await newEmailToken(user.id, "RESET_PASSWORD", 60 * 60_000);
        await mailer.send({ to: user.email, subject: "Reset your AidCare password", text: `Reset your password: ${link("/reset-password", token)}\nThis link expires in 1 hour. If you did not ask for this, ignore this email.` });
        await audit(req, { action: "auth.password.reset_requested", organizationId: user.organizationId, actorId: user.id });
      }
    },

    async resetPassword(req: Request, token: string, newPassword: string) {
      assertPasswordPolicy(newPassword);
      const row = await consumeEmailToken(token, "RESET_PASSWORD");
      const user = await db.user.update({ where: { id: row.userId }, data: { passwordHash: await hashPassword(newPassword), passwordChangedAt: new Date(), failedLogins: 0, lockedUntil: null } });
      await db.session.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } });
      await audit(req, { action: "auth.password.reset", organizationId: user.organizationId, actorId: user.id });
    },

    async changePassword(req: Request, userId: string, sessionId: string, current: string, next: string) {
      assertPasswordPolicy(next);
      const user = await db.user.findUnique({ where: { id: userId } });
      if (!user || !(await verifyPassword(current, user.passwordHash))) throw authRequired("Current password is incorrect");
      await db.user.update({ where: { id: userId }, data: { passwordHash: await hashPassword(next), passwordChangedAt: new Date() } });
      await db.session.updateMany({ where: { userId, revokedAt: null, id: { not: sessionId } }, data: { revokedAt: new Date() } });
      await audit(req, { action: "auth.password.changed" });
    },

    /** Creates the invited user without touching any existing session (BD-20). */
    async acceptInvite(req: Request, token: string, b: { firstName: string; lastName: string; password: string }) {
      assertPasswordPolicy(b.password);
      const invite = await db.invite.findUnique({ where: { tokenHash: sha256(token) } });
      if (!invite || invite.acceptedAt || invite.expiresAt < new Date()) throw invalid("Invitation is invalid or expired");
      const email = invite.email.toLowerCase();
      if (await db.user.findUnique({ where: { email } })) throw conflict("An account with this email already exists");
      const passwordHash = await hashPassword(b.password);
      const claimed = await db.invite.updateMany({ where: { id: invite.id, acceptedAt: null }, data: { acceptedAt: new Date() } });
      if (claimed.count !== 1) throw invalid("Invitation is invalid or expired");
      const user = await db.user.create({
        data: {
          organizationId: invite.organizationId, email, passwordHash, firstName: b.firstName.trim(), lastName: b.lastName.trim(),
          role: invite.role, status: "ACTIVE", emailVerifiedAt: new Date(), passwordChangedAt: new Date(),
        },
      });
      const tokens = await issueSession(user, req);
      await audit(req, { action: "auth.invite.accepted", organizationId: user.organizationId, actorId: user.id, entityType: "invite", entityId: invite.id });
      return { user: publicUser(user), tokens };
    },

    async newEmailToken(userId: string, purpose: "VERIFY_EMAIL" | "RESET_PASSWORD", ttlMs: number) { return newEmailToken(userId, purpose, ttlMs); },
  };
}
export type AuthService = ReturnType<typeof makeAuthService>;
