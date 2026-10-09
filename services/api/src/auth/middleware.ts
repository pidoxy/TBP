import type { NextFunction, Request, Response } from "express";
import type { Config } from "../config";
import { safeEqual, verifyToken } from "../lib/crypto";
import { authRequired, forbidden } from "../lib/errors";
import type { UnscopedDb } from "../lib/prisma";
import { can, type Permission } from "../rbac";
import { cookieNames } from "./cookies";

export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (header ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

/** Resolves the caller from a signed access token. Role/org/status come from the DB on every request, so
 *  role changes and deactivation take effect immediately (TC-ID-10); the token carries only sub + session id. */
export async function resolveAuth(cfg: Config, db: UnscopedDb, accessToken: string | undefined) {
  if (!accessToken) return null;
  const p = verifyToken<{ sub: string; sid: string }>(accessToken, cfg.SESSION_SECRET);
  if (!p) return null;
  const session = await db.session.findUnique({ where: { id: p.sid }, include: { user: true } });
  if (!session || session.revokedAt || session.expiresAt < new Date() || session.userId !== p.sub) return null;
  const u = session.user;
  if (u.status !== "ACTIVE") return null;
  return { userId: u.id, orgId: u.organizationId, role: u.role, sessionId: session.id, user: u };
}

export function makeAuthMiddleware(cfg: Config, db: UnscopedDb) {
  const names = cookieNames(cfg);

  const authenticate = async (req: Request, _res: Response, next: NextFunction) => {
    try {
      const bearer = req.headers.authorization?.startsWith("Bearer ") ? req.headers.authorization.slice(7) : undefined;
      const cookies = parseCookies(req.headers.cookie);
      const r = await resolveAuth(cfg, db, bearer ?? cookies[names.access]);
      if (!r) return next(authRequired());
      req.auth = { userId: r.userId, orgId: r.orgId, role: r.role, sessionId: r.sessionId };
      (req as Request & { authUser?: typeof r.user }).authUser = r.user;
      next();
    } catch (e) { next(e); }
  };

  /** Double-submit CSRF for cookie-authenticated unsafe requests (Bearer clients are exempt). */
  const csrf = (req: Request, _res: Response, next: NextFunction) => {
    if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
    if (req.headers.authorization?.startsWith("Bearer ")) return next();
    const cookies = parseCookies(req.headers.cookie);
    if (!cookies[names.access] && !cookies[names.refresh]) return next(); // unauthenticated endpoints
    const header = req.headers["x-csrf-token"]?.toString();
    const cookie = cookies[names.csrf];
    if (!header || !cookie || !safeEqual(header, cookie)) return next(forbidden("CSRF token missing or invalid"));
    next();
  };

  const requirePerm = (...perms: Permission[]) => (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth) return next(authRequired());
    if (!perms.every((p) => can(req.auth!.role, p))) return next(forbidden());
    next();
  };

  return { authenticate, csrf, requirePerm, names };
}
export type AuthMiddleware = ReturnType<typeof makeAuthMiddleware>;
