import { Router, type Request, type Response, type NextFunction } from "express";
import { z } from "zod";
import type { Deps } from "../deps";
import { AppError, asyncHandler } from "../lib/errors";
import { validate } from "../lib/validate";
import { VatarError, webhookSignatureOk } from "../lib/vatar";

/** AidCare Community Health Centre inside Lagos Life (Vatar Games SDK). The game itself runs in the browser (apps/web /chc);
 *  this server does what the platform requires a game's server to do, plus anonymous counts for testing:
 *   - who is playing: the player's short-lived session is checked with Vatar (we only ever see a per-game pseudonym and a name);
 *   - purchases: checked with Vatar before anything is unlocked, recorded once per purchase, then marked delivered;
 *   - testing: anonymous per-case counts (plays, correct answers, "does this sound right?") with no player ids.
 *  No accounts, no cookies, no health data about real people: every patient in the game is fictional. */
export const CHC_PRODUCTS = new Set(["health_officer_course"]);
const LANGS = ["en", "pcm", "ha", "yo", "ig"] as const;
const DESKS = ["avatar", "shift"] as const;

const SessionBody = z.object({ session: z.string().min(10).max(4096) }).strict();
const ClaimBody = z.object({ session: z.string().min(10).max(4096), purchaseId: z.string().min(4).max(128) }).strict();
const EventsBody = z.object({
  events: z.array(z.object({
    caseId: z.string().regex(/^[a-z0-9-]{3,48}$/), lang: z.enum(LANGS), desk: z.enum(DESKS),
    correct: z.boolean().optional(), sounds: z.enum(["ok", "off"]).optional(),
  }).strict()).min(1).max(30),
}).strict();

function vatarError(e: unknown): never {
  if (e instanceof VatarError) {
    if (e.code === "not_configured") throw new AppError("SERVICE_UNAVAILABLE", "Lagos Life is not connected yet");
    if (e.status === 401 || e.status === 403) throw new AppError("AUTH_REQUIRED", "Your Lagos Life session has expired. Close and reopen the game.");
    if (e.status === 404) throw new AppError("NOT_FOUND", "Purchase not found");
    if (e.status === 429) throw new AppError("RATE_LIMITED", "Too many requests. Try again shortly.");
    throw new AppError("UPSTREAM_FAILED", "Lagos Life did not answer. Try again.");
  }
  throw e;
}

export function chcRoutes(d: Deps): Router {
  const r = Router();
  const { cfg, unscopedDb: db, vatar, quota, log } = d;
  const enabled = (_q: Request, _s: Response, n: NextFunction) => (cfg.CHC_ENABLED ? n() : n(new AppError("NOT_FOUND", "Not available")));
  const perIp = (limit: number) => async (req: Request, _res: Response, next: NextFunction) => {
    if (!cfg.RATE_LIMIT_ENABLED) return next();
    try { (await quota.hit(`chc:${req.path}:${req.ip ?? "unknown"}`, 10 * 60_000)) > limit ? next(new AppError("RATE_LIMITED", "Too many requests. Wait a few minutes.")) : next(); }
    catch (e) { next(e); }
  };
  const owned = async (playerId: string) => (await db.chcEntitlement.findMany({ where: { playerId }, select: { productId: true } })).map((x) => x.productId);

  // Who is playing, and what they already own (a reinstall or a new phone keeps the course).
  r.post("/chc/session", enabled, perIp(120), validate({ body: SessionBody }), asyncHandler(async (req, res) => {
    const s = await vatar.verifySession(req.body.session).catch(vatarError);
    res.json({ player: { name: s.name }, mode: s.mode, owned: await owned(s.playerId) });
  }));

  // A purchase the game reports: real only when Vatar says it is paid, for this player, for a product we sell.
  r.post("/chc/claim", enabled, perIp(60), validate({ body: ClaimBody }), asyncHandler(async (req, res) => {
    const s = await vatar.verifySession(req.body.session).catch(vatarError);
    const p = await vatar.getPurchase(req.body.purchaseId).catch(vatarError);
    if (p.playerId !== s.playerId) throw new AppError("FORBIDDEN", "That purchase belongs to someone else");
    if (p.status === "refunded") throw new AppError("CONFLICT", "That purchase was refunded");
    if (!CHC_PRODUCTS.has(p.productId)) throw new AppError("NOT_FOUND", "Unknown product");
    await db.chcEntitlement.upsert({ where: { purchaseId: p.id }, create: { purchaseId: p.id, playerId: p.playerId, productId: p.productId, mode: p.mode }, update: {} });
    if (p.status === "paid") await vatar.deliver(p.id).catch(vatarError);
    log.info({ product: p.productId, mode: p.mode }, "chc purchase delivered");
    res.json({ owned: await owned(s.playerId) });
  }));

  // Anonymous testing counts. Fictional cases only; nothing identifies the player.
  r.post("/chc/events", enabled, perIp(300), validate({ body: EventsBody }), asyncHandler(async (req, res) => {
    for (const e of (req.body as z.infer<typeof EventsBody>).events) {
      const inc = { plays: e.correct === undefined ? 0 : 1, correct: e.correct ? 1 : 0, soundsOk: e.sounds === "ok" ? 1 : 0, soundsOff: e.sounds === "off" ? 1 : 0 };
      await db.chcCaseStat.upsert({
        where: { caseId_lang_desk: { caseId: e.caseId, lang: e.lang, desk: e.desk } },
        create: { caseId: e.caseId, lang: e.lang, desk: e.desk, ...inc },
        update: { plays: { increment: inc.plays }, correct: { increment: inc.correct }, soundsOk: { increment: inc.soundsOk }, soundsOff: { increment: inc.soundsOff } },
      });
    }
    res.status(204).end();
  }));

  // Aggregates for the testing dashboard (counts only).
  r.get("/chc/stats", enabled, perIp(120), asyncHandler(async (_req, res) => {
    const rows = await db.chcCaseStat.findMany({ orderBy: [{ caseId: "asc" }, { lang: "asc" }] });
    const total = rows.reduce((a, x) => ({ plays: a.plays + x.plays, correct: a.correct + x.correct, soundsOk: a.soundsOk + x.soundsOk, soundsOff: a.soundsOff + x.soundsOff }), { plays: 0, correct: 0, soundsOk: 0, soundsOff: 0 });
    res.json({ total, rows });
  }));
  return r;
}

/** Vatar's purchase.paid webhook. Mounted before express.json (the signature is over the raw body). It is a nudge, not proof:
 *  the purchase is re-checked with the API before it is recorded and delivered. Non-2xx answers make Vatar retry. */
export function chcWebhook(d: Deps) {
  const { cfg, unscopedDb: db, vatar, log } = d;
  return async (req: Request, res: Response) => {
    if (!cfg.CHC_ENABLED) return res.status(404).end();
    const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    if (!webhookSignatureOk(raw, req.header("x-vatar-signature"), cfg.VATAR_WEBHOOK_SECRET)) return res.status(401).end();
    let evt: { type?: string; data?: { purchaseId?: string } };
    try { evt = JSON.parse(raw.toString("utf8")); } catch { return res.status(400).end(); }
    if (evt.type !== "purchase.paid" || !evt.data?.purchaseId) return res.status(200).end();
    try {
      const p = await vatar.getPurchase(evt.data.purchaseId);
      if (p.status === "paid" && CHC_PRODUCTS.has(p.productId)) {
        await db.chcEntitlement.upsert({ where: { purchaseId: p.id }, create: { purchaseId: p.id, playerId: p.playerId, productId: p.productId, mode: p.mode }, update: {} });
        await vatar.deliver(p.id);
      }
      return res.status(200).end();
    } catch (e) {
      log.warn({ err: (e as Error).message }, "chc webhook: purchase check failed; Vatar will retry");
      return res.status(503).end();
    }
  };
}
