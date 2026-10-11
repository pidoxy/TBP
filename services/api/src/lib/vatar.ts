import { createHmac, timingSafeEqual } from "node:crypto";
import type { Config } from "../config";

/** Vatar Games API (Lagos Life). Docs: https://lagoslife.app/developers/docs
 *  A purchase is real only when this API says so: never trust the game's "paid". The secret is server-side only. */
export interface VatarSession { playerId: string; name: string; gameId: string; exp: number; mode: "live" | "test" }
export interface VatarPurchase { id: string; productId: string; playerId: string; amount: number; currency: string; status: "paid" | "delivered" | "refunded"; mode: "live" | "test" }

export class VatarError extends Error {
  constructor(readonly status: number, readonly code: string) { super(`vatar ${status} ${code}`); }
}

export interface VatarClient {
  readonly configured: boolean;
  verifySession(session: string): Promise<VatarSession>;
  getPurchase(id: string): Promise<VatarPurchase>;
  deliver(id: string): Promise<void>;
}

export function makeVatarClient(cfg: Pick<Config, "VATAR_API_BASE" | "VATAR_SECRET">, fetchImpl: typeof fetch = fetch): VatarClient {
  const base = cfg.VATAR_API_BASE.replace(/\/$/, "");
  async function call<T>(path: string, body?: unknown): Promise<T> {
    if (!cfg.VATAR_SECRET) throw new VatarError(503, "not_configured");
    const r = await fetchImpl(base + path, {
      method: body === undefined ? "GET" : "POST",
      headers: { Authorization: `Bearer ${cfg.VATAR_SECRET}`, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
    const j = (await r.json().catch(() => ({}))) as { error?: string } & T;
    if (!r.ok) throw new VatarError(r.status, j.error ?? "error");
    return j;
  }
  return {
    configured: Boolean(cfg.VATAR_SECRET),
    verifySession: (session) => call<VatarSession>("/session/verify", { session }),
    getPurchase: (id) => call<VatarPurchase>(`/purchases/${encodeURIComponent(id)}`),
    deliver: async (id) => { await call(`/purchases/${encodeURIComponent(id)}/deliver`, {}); },
  };
}

/** X-Vatar-Signature: "sha256=" + hex HMAC-SHA256 of the raw body with the webhook signing secret, compared in constant time. */
export function webhookSignatureOk(raw: Buffer, header: string | undefined, secret: string | undefined): boolean {
  if (!secret || !header) return false;
  const want = Buffer.from("sha256=" + createHmac("sha256", secret).update(raw).digest("hex"));
  const got = Buffer.from(header);
  return want.length === got.length && timingSafeEqual(want, got);
}
