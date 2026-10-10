import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import type { Deps } from "../deps";
import { asyncHandler, authRequired } from "../lib/errors";
import { validate } from "../lib/validate";
import { clearAuthCookies, cookieNames, setAuthCookies } from "./cookies";
import { parseCookies } from "./middleware";
import { publicUser } from "./service";
import { permissionsFor } from "../rbac";

const email = z.string().email().max(254);
const password = z.string().min(1).max(128);

export function authRoutes(d: Deps): Router {
  const r = Router();
  const { cfg, auth, mw, db } = d;
  const names = cookieNames(cfg);
  const limit = (windowMs: number, max: number, key?: (req: import("express").Request) => string) =>
    cfg.RATE_LIMIT_ENABLED
      ? rateLimit({
          windowMs, limit: max, standardHeaders: true, legacyHeaders: false,
          keyGenerator: key ?? ((req) => req.ip ?? "unknown"),
          handler: (_req, res) => { res.status(429).json({ error: { code: "RATE_LIMITED", message: "Too many requests", retryable: true } }); },
        })
      : (_q: unknown, _s: unknown, n: () => void) => n();

  r.post("/signup-org", limit(3_600_000, 5),
    validate({ body: z.object({ orgName: z.string().min(2).max(120), adminFirstName: z.string().min(1).max(80), adminLastName: z.string().min(1).max(80), email, password }) }),
    asyncHandler(async (req, res) => { res.status(201).json(await auth.signupOrg(req, req.body)); }));

  r.post("/verify-email", validate({ body: z.object({ token: z.string().min(10) }) }),
    asyncHandler(async (req, res) => { await auth.verifyEmail(req, req.body.token); res.status(204).end(); }));

  r.post("/login", limit(15 * 60_000, 30, (req) => `${req.ip}|${String(req.body?.email ?? "").toLowerCase()}`),
    validate({ body: z.object({ email, password }) }),
    asyncHandler(async (req, res) => {
      const { user, tokens } = await auth.login(req, req.body.email, req.body.password);
      setAuthCookies(res, cfg, tokens);
      res.json({ user, csrfToken: tokens.csrfToken });   // cross-subdomain: the web app cannot read this host's cookie, so it is also returned
    }));

  r.post("/refresh", mw.csrf, asyncHandler(async (req, res) => {
    const rt = parseCookies(req.headers.cookie)[names.refresh];
    if (!rt) throw authRequired("Session expired");
    const { user, tokens } = await auth.refresh(req, rt);
    setAuthCookies(res, cfg, tokens);
    res.json({ user, csrfToken: tokens.csrfToken });
  }));

  r.post("/logout", mw.csrf, asyncHandler(async (req, res) => {
    const rt = parseCookies(req.headers.cookie)[names.refresh];
    if (rt) {
      const s = await d.unscopedDb.session.findUnique({ where: { tokenHash: (await import("../lib/crypto")).sha256(rt) } });
      if (s) { req.auth = req.auth ?? undefined; await auth.logout(req, s.id); }
    }
    clearAuthCookies(res, cfg);
    res.status(204).end();
  }));

  r.post("/forgot-password", limit(3_600_000, 10), validate({ body: z.object({ email }) }),
    asyncHandler(async (req, res) => { await auth.forgotPassword(req, req.body.email); res.status(202).json({ accepted: true }); }));

  r.post("/reset-password", limit(3_600_000, 20), validate({ body: z.object({ token: z.string().min(10), password }) }),
    asyncHandler(async (req, res) => { await auth.resetPassword(req, req.body.token, req.body.password); res.status(204).end(); }));

  r.post("/change-password", mw.authenticate, mw.csrf, validate({ body: z.object({ current: password, next: password }) }),
    asyncHandler(async (req, res) => { await auth.changePassword(req, req.auth!.userId, req.auth!.sessionId, req.body.current, req.body.next); res.status(204).end(); }));

  r.post("/accept-invite", limit(3_600_000, 20),
    validate({ body: z.object({ token: z.string().min(10), firstName: z.string().min(1).max(80), lastName: z.string().min(1).max(80), password }) }),
    asyncHandler(async (req, res) => {
      const { user, tokens } = await auth.acceptInvite(req, req.body.token, req.body);
      // New browser session only for the invitee; an admin's existing cookies on this client are replaced
      // only if this request came from that same browser (which a real invitee's will not).
      setAuthCookies(res, cfg, tokens);
      res.status(201).json({ user, csrfToken: tokens.csrfToken });
    }));

  r.get("/me", mw.authenticate, asyncHandler(async (req, res) => {
    const user = await db.user.findFirst({ where: { id: req.auth!.userId, organizationId: req.auth!.orgId } });
    if (!user) throw authRequired();
    const org = await d.unscopedDb.organization.findUnique({ where: { id: req.auth!.orgId } });
    res.json({
      user: publicUser(user),
      organization: org && { id: org.id, name: org.name, plan: org.plan },
      csrfToken: parseCookies(req.headers.cookie)[names.csrf] ?? null,
      permissions: permissionsFor(user.role),
      featureFlags: { crossLanguage: cfg.FEATURE_CROSS_LANGUAGE, publicPersistence: cfg.FEATURE_PUBLIC_PERSISTENCE },
    });
  }));

  return r;
}
