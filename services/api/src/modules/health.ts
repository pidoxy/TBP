import { Router } from "express";
import type { Deps } from "../deps";
import { asyncHandler } from "../lib/errors";

export function healthRoutes(d: Deps): Router {
  const r = Router();
  /** Liveness: no dependencies (docs/11 §6 — Railway killed instances whose health check waited on the DB). */
  r.get("/health", (_req, res) => { res.json({ status: "ok" }); });
  r.get("/ready", asyncHandler(async (_req, res) => {
    const checks: Record<string, unknown> = {};
    try { await d.unscopedDb.$queryRaw`select 1`; checks.db = "ok"; } catch { checks.db = "down"; }
    const e = await d.engine.ready();
    checks.engine = e.ok ? "ok" : "down";
    const ok = checks.db === "ok" && checks.engine === "ok";
    res.status(ok ? 200 : 503).json({ status: ok ? "ready" : "degraded", checks });
  }));
  r.get("/config", (_req, res) => {
    res.json({
      languages: ["EN", "HA", "YO", "IG", "PCM", ...(d.cfg.ENABLE_MIXED_LANGUAGE ? ["MIXED"] : [])],
      mixedLanguage: d.cfg.ENABLE_MIXED_LANGUAGE,
      featureFlags: { crossLanguage: d.cfg.FEATURE_CROSS_LANGUAGE, publicPersistence: d.cfg.FEATURE_PUBLIC_PERSISTENCE },
      limits: { maxUploadBytes: d.cfg.MAX_UPLOAD_BYTES },
    });
  });
  return r;
}
