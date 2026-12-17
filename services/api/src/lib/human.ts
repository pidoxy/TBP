import { createHmac, timingSafeEqual } from "node:crypto";
import type { Config } from "../config";

/**
 * Bot protection for public triage (FR-PUB-04). Off unless TURNSTILE_SECRET_KEY is set.
 *
 * The browser solves one Cloudflare Turnstile challenge and swaps its single-use token for a short-lived "human pass"
 * (POST /public/human). The pass is an HMAC, not a cookie and not stored: public triage keeps nothing about the caller. It is sent
 * as the `x-human-pass` header on each triage turn and voice clip, so a conversation needs one challenge, not one per turn.
 * Per-IP limits and the daily spend cap still apply on top. A missing pass never blocks a red flag: the route answers with the
 * deterministic safety check (no AI cost) instead.
 */
export interface HumanCheck {
  enabled: boolean;
  siteKey: string | null;
  verifyToken(token: string, ip: string | undefined): Promise<boolean>;
  issuePass(now?: number): { pass: string; expiresAt: string };
  checkPass(pass: string | undefined, now?: number): boolean;
}

type Verify = (token: string, ip: string | undefined) => Promise<boolean>;

export function makeHumanCheck(cfg: Pick<Config, "TURNSTILE_SECRET_KEY" | "TURNSTILE_SITE_KEY" | "SESSION_SECRET" | "PUBLIC_HUMAN_PASS_MIN">, verify?: Verify): HumanCheck {
  const secret = cfg.TURNSTILE_SECRET_KEY;
  const key = createHmac("sha256", cfg.SESSION_SECRET).update("aidcare.public.human-pass.v1").digest();
  const sign = (exp: number) => createHmac("sha256", key).update(String(exp)).digest("base64url");
  const ttl = cfg.PUBLIC_HUMAN_PASS_MIN * 60_000;

  const siteverify: Verify = async (token, ip) => {
    const body = new URLSearchParams({ secret: secret!, response: token, ...(ip ? { remoteip: ip } : {}) });
    const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body, signal: AbortSignal.timeout(5000) });
    if (!r.ok) return false;
    return ((await r.json()) as { success?: boolean }).success === true;
  };

  return {
    enabled: !!secret,
    siteKey: secret ? cfg.TURNSTILE_SITE_KEY ?? null : null,
    async verifyToken(token, ip) {
      if (!secret || !token || token.length > 2048) return false;
      try { return await (verify ?? siteverify)(token, ip); } catch { return false; }
    },
    issuePass(now = Date.now()) {
      const exp = now + ttl;
      return { pass: `${exp}.${sign(exp)}`, expiresAt: new Date(exp).toISOString() };
    },
    checkPass(pass, now = Date.now()) {
      if (!secret) return true;
      const m = /^(\d{13})\.([\w-]{43})$/.exec(pass ?? "");
      if (!m) return false;
      const exp = Number(m[1]);
      if (exp <= now || exp > now + ttl) return false;
      const a = Buffer.from(m[2]!); const b = Buffer.from(sign(exp));
      return a.length === b.length && timingSafeEqual(a, b);
    },
  };
}
