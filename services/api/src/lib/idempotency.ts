import { createHash } from "node:crypto";
import type { NextFunction, Request, RequestHandler, Response } from "express";
import { Prisma } from "@prisma/client";
import type { Db } from "./prisma";
import { AppError } from "./errors";

/**
 * Idempotency-Key for creating POSTs (docs/06 §1, FR-OFF-02). The offline queue on a phone sends each queued request with a key
 * and may send it again when a reply was lost. The first successful response is stored for 24 hours, per user and key:
 *
 *   same key + same request, first call finished  → the stored response is replayed (header `Idempotent-Replayed: true`)
 *   same key + same request, first call running   → 409 CONFLICT, retryable
 *   same key + different request                  → 422 VALIDATION_FAILED (a client bug; never silently merged)
 *   first call failed (4xx/5xx)                    → the key is released, so a corrected retry can use it again
 *
 * The header is optional: requests without it behave exactly as before. Place after authentication, validation and any
 * multipart parser, so the hash covers the parsed body (and the uploaded file's bytes).
 */
const KEY = /^[\w-]{8,128}$/;

export function idempotent(db: Db, scope: string): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = req.header("idempotency-key");
    if (!key) return next();
    if (!KEY.test(key)) return next(new AppError("VALIDATION_FAILED", "Idempotency-Key must be 8–128 letters, digits, '-' or '_'"));
    const auth = req.auth;
    if (!auth) return next(new AppError("AUTH_REQUIRED", "Sign in required"));

    const h = createHash("sha256").update(scope).update("\n").update(req.originalUrl.split("?")[0]!).update("\n").update(JSON.stringify(req.body ?? {}));
    const file = (req as Request & { file?: { buffer: Buffer } }).file;
    if (file?.buffer) h.update(file.buffer);
    const requestHash = h.digest("hex");
    const id = { userId_key: { userId: auth.userId, key } };

    void (async () => {
      const created = await db.idempotencyKey.createMany({ data: [{ userId: auth.userId, key, organizationId: auth.orgId, scope, requestHash }], skipDuplicates: true });
      if (created.count === 0) {
        const prior = await db.idempotencyKey.findUnique({ where: id });
        if (!prior) throw new AppError("CONFLICT", "Request is being processed; retry shortly", undefined, true);
        if (prior.requestHash !== requestHash || prior.scope !== scope) throw new AppError("VALIDATION_FAILED", "Idempotency-Key was already used for a different request");
        if (prior.statusCode == null) throw new AppError("CONFLICT", "The first request with this Idempotency-Key is still running; retry shortly", undefined, true);
        res.setHeader("Idempotent-Replayed", "true");
        res.status(prior.statusCode).json(prior.responseBody ?? null);
        return;
      }
      // First call. The outcome is written BEFORE the reply leaves, so a retry that races the reply already sees it:
      // success → stored for replay; failure → key released so a corrected retry can reuse it.
      let handled = false;
      const settle = (status: number, body: unknown) => {
        handled = true;
        const ok = status >= 200 && status < 300;
        return (ok
          ? db.idempotencyKey.update({ where: id, data: { statusCode: status, responseBody: body === undefined || body === null ? Prisma.JsonNull : (body as Prisma.InputJsonValue) } })
          : db.idempotencyKey.delete({ where: id })
        ).then(() => undefined, (e: Error) => req.log?.warn({ err: e.message }, "idempotency record update failed"));
      };
      const json = res.json.bind(res);
      res.json = ((b: unknown) => { void settle(res.statusCode, b).finally(() => json(b)); return res; }) as Response["json"];
      res.on("finish", () => { if (!handled) void settle(res.statusCode, null); });   // replies sent without a JSON body (e.g. 204)
      next();
    })().catch(next);
  };
}
