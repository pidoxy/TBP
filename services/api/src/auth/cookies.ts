import type { CookieOptions, Response } from "express";
import type { Config } from "../config";

export interface CookieNames { access: string; refresh: string; csrf: string }

/** `__Host-` prefix (host-only, Secure, Path=/) is used whenever cookies are Secure (docs/11 §11). */
export function cookieNames(cfg: Config): CookieNames {
  const p = cfg.cookieSecure ? "__Host-" : "";
  return { access: `${p}aid_at`, refresh: `${p}aid_rt`, csrf: `${p}aid_csrf` };
}

export interface IssuedTokens { accessToken: string; refreshToken: string; csrfToken: string }

export function setAuthCookies(res: Response, cfg: Config, t: IssuedTokens): void {
  const n = cookieNames(cfg);
  const base: CookieOptions = { secure: cfg.cookieSecure, sameSite: "lax", path: "/" };
  res.cookie(n.access, t.accessToken, { ...base, httpOnly: true, maxAge: cfg.ACCESS_TTL_MIN * 60_000 });
  res.cookie(n.refresh, t.refreshToken, { ...base, httpOnly: true, maxAge: cfg.REFRESH_TTL_DAYS * 86_400_000 });
  // Readable by the web app so it can echo it in X-CSRF-Token (double-submit).
  res.cookie(n.csrf, t.csrfToken, { ...base, httpOnly: false, maxAge: cfg.REFRESH_TTL_DAYS * 86_400_000 });
}

export function clearAuthCookies(res: Response, cfg: Config): void {
  const n = cookieNames(cfg);
  for (const name of [n.access, n.refresh, n.csrf]) res.clearCookie(name, { secure: cfg.cookieSecure, sameSite: "lax", path: "/" });
}
