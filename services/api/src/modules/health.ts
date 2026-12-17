import { timingSafeEqual } from "node:crypto";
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
    try {
      // A queue that has stopped draining is a readiness problem (OCR results would never arrive).
      const [row] = await d.unscopedDb.$queryRaw<{ n: bigint }[]>`select count(*)::bigint as n from "jobs" where "status" = 'QUEUED' and "runAt" < (now() AT TIME ZONE 'UTC') - interval '10 minutes'`;
      checks.jobs = Number(row?.n ?? 0) > 0 ? "backlog" : "ok";
    } catch { checks.jobs = "down"; }
    const ok = checks.db === "ok" && checks.engine === "ok";
    res.status(ok ? 200 : 503).json({ status: ok ? "ready" : "degraded", checks });
  }));
  r.get("/config", (_req, res) => {
    res.json({
      languages: ["EN", "HA", "YO", "IG", "PCM", ...(d.cfg.ENABLE_MIXED_LANGUAGE ? ["MIXED"] : [])],
      mixedLanguage: d.cfg.ENABLE_MIXED_LANGUAGE,
      featureFlags: { crossLanguage: d.cfg.FEATURE_CROSS_LANGUAGE, publicPersistence: d.cfg.FEATURE_PUBLIC_PERSISTENCE, copilot: d.cfg.FEATURE_COPILOT },
      limits: { maxUploadBytes: d.cfg.MAX_UPLOAD_BYTES },
      humanCheck: d.human.enabled ? { provider: "turnstile", siteKey: d.human.siteKey } : null,
    });
  });
  /** Prometheus scrape (NFR-09). Off unless METRICS_TOKEN is set; constant-time token check; no PHI in any label. */
  r.get("/metrics", (req, res, next) => {
    const want = d.cfg.METRICS_TOKEN;
    if (!want) return next();                                  // falls through to the 404 handler
    const got = String(req.headers.authorization ?? "").replace(/^Bearer\s+/i, "");
    const a = Buffer.from(got), b = Buffer.from(want);
    if (a.length !== b.length || !timingSafeEqual(a, b)) { res.status(401).json({ error: { code: "AUTH_REQUIRED", message: "Metrics token required", retryable: false } }); return; }
    res.type("text/plain; version=0.0.4").send(d.metrics.render());
  });
  return r;
}
