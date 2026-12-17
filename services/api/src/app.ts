import { randomUUID } from "node:crypto";
import cors from "cors";
import express, { type Express } from "express";
import helmet from "helmet";
import { pinoHttp } from "pino-http";
import type { Deps } from "./deps";
import { authRoutes } from "./auth/routes";
import { errorMiddleware, notFound } from "./lib/errors";
import { adminRoutes } from "./modules/admin";
import { consultationRoutes } from "./modules/consultations";
import { reportRoutes } from "./modules/reports";
import { publicRoutes } from "./modules/public";
import { speechRoutes } from "./modules/speech";
import { healthRoutes } from "./modules/health";
import { orgUserRoutes } from "./modules/org-users";
import { patientRoutes } from "./modules/patients";

export function createApp(d: Deps): Express {
  const app = express();
  app.set("trust proxy", 1);
  app.disable("x-powered-by");
  app.use((req, _res, next) => { const h = req.headers["x-request-id"]?.toString(); req.id = h && /^[\w-]{8,64}$/.test(h) ? h : randomUUID(); next(); });
  app.use(pinoHttp({
    logger: d.log, genReqId: (req) => (req as express.Request).id,
    serializers: { req: (r) => ({ id: r.id, method: r.method, url: String(r.url).split("?")[0] }), res: (r) => ({ statusCode: r.statusCode }) },
    customProps: (req) => ({ orgId: (req as express.Request).auth?.orgId, userId: (req as express.Request).auth?.userId }),
    autoLogging: { ignore: (req) => req.url === "/health" },
  }));
  // Latency per route template (never the raw URL: ids would explode label cardinality and could identify a record).
  app.use((req, res, next) => {
    const t = Date.now();
    res.on("finish", () => { const route = req.route?.path ? `${req.baseUrl}${req.route.path}` : "unmatched"; if (route !== "/health") d.metrics.httpRequest(req.method, route, res.statusCode, Date.now() - t); });
    next();
  });
  app.use(helmet({ crossOriginResourcePolicy: { policy: "same-site" } }));
  app.use(cors({ origin: d.cfg.corsOrigins, credentials: true, allowedHeaders: ["content-type", "x-csrf-token", "x-request-id", "idempotency-key", "authorization", "x-human-pass"] }));
  app.use((_req, res, next) => { res.setHeader("Cache-Control", "no-store"); next(); }); // PHI responses must not be cached
  app.use(express.json({ limit: "256kb" }));
  app.use((req, _res, next) => { req.log = req.log ?? d.log; next(); });

  app.use(healthRoutes(d));
  const api = express.Router();
  api.use(healthRoutes(d));
  api.use("/auth", authRoutes(d));
  api.use(orgUserRoutes(d));
  api.use(patientRoutes(d));
  api.use(consultationRoutes(d));
  api.use(reportRoutes(d));
  api.use(speechRoutes(d));
  api.use(publicRoutes(d));
  api.use(adminRoutes(d));
  app.use("/api/v1", api);

  app.use((_req, _res, next) => next(notFound("Route")));
  app.use(errorMiddleware(d.log));
  return app;
}
