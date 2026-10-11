import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import type { ErrorCode } from "@aidcare/contracts";

const HTTP: Record<ErrorCode, number> = {
  AUTH_REQUIRED: 401, FORBIDDEN: 403, NOT_FOUND: 404, VALIDATION_FAILED: 422, CONFLICT: 409, RATE_LIMITED: 429,
  PAYLOAD_TOO_LARGE: 413, UNSUPPORTED_MEDIA: 415, ENGINE_UNAVAILABLE: 503, ENGINE_TIMEOUT: 504,
  ASR_FAILED: 502, ASR_EMPTY: 422, TTS_FAILED: 502, LLM_FAILED: 502, KB_UNAVAILABLE: 503,
  SERVICE_UNAVAILABLE: 503, UPSTREAM_FAILED: 502,
};
const RETRYABLE = new Set<ErrorCode>(["ENGINE_UNAVAILABLE", "ENGINE_TIMEOUT", "LLM_FAILED", "ASR_FAILED", "TTS_FAILED", "KB_UNAVAILABLE", "RATE_LIMITED", "UPSTREAM_FAILED"]);

export class AppError extends Error {
  readonly status: number;
  readonly retryable: boolean;
  constructor(readonly code: ErrorCode, message: string, readonly details?: { path: string; issue: string }[], retryable?: boolean) {
    super(message);
    this.status = HTTP[code];
    this.retryable = retryable ?? RETRYABLE.has(code);
  }
}

export const authRequired = (m = "Authentication required") => new AppError("AUTH_REQUIRED", m);
export const forbidden = (m = "You do not have access to this resource") => new AppError("FORBIDDEN", m);
/** Also used for cross-tenant ids so existence is never leaked. */
export const notFound = (what = "Resource") => new AppError("NOT_FOUND", `${what} not found`);
export const conflict = (m: string) => new AppError("CONFLICT", m);
export const invalid = (m: string, details?: { path: string; issue: string }[]) => new AppError("VALIDATION_FAILED", m, details);

export function zodToAppError(e: ZodError): AppError {
  return invalid("Validation failed", e.issues.map((i) => ({ path: i.path.join("."), issue: i.message })));
}

export function toEnvelope(err: AppError, requestId?: string) {
  return { error: { code: err.code, message: err.message, details: err.details, requestId, retryable: err.retryable } };
}

export const asyncHandler =
  <T extends Request = Request>(fn: (req: T, res: Response, next: NextFunction) => Promise<unknown>) =>
  (req: T, res: Response, next: NextFunction) => { fn(req, res, next).catch(next); };

export function errorMiddleware(log: { error: (o: object, m?: string) => void }) {
  return (err: unknown, req: Request, res: Response, _next: NextFunction) => {
    let e: AppError;
    if (err instanceof AppError) e = err;
    else if (err instanceof ZodError) e = zodToAppError(err);
    else if ((err as { code?: string })?.code === "LIMIT_FILE_SIZE") e = new AppError("PAYLOAD_TOO_LARGE", "File too large");
    else if ((err as { type?: string })?.type === "entity.too.large") e = new AppError("PAYLOAD_TOO_LARGE", "Request body too large");
    else if ((err as { type?: string })?.type === "entity.parse.failed") e = invalid("Malformed JSON body");
    else {
      log.error({ err: { message: (err as Error)?.message, stack: (err as Error)?.stack }, requestId: String(req.id) }, "unhandled error");
      res.status(500).json({ error: { code: "INTERNAL", message: "Internal server error", requestId: String(req.id), retryable: false } });
      return;
    }
    res.status(e.status).json(toEnvelope(e, String(req.id)));
  };
}
