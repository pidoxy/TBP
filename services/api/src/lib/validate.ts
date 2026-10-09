import type { NextFunction, Request, Response } from "express";
import type { ZodTypeAny, z } from "zod";
import { zodToAppError } from "./errors";

/** Validates and replaces req.body / req.query / req.params with the parsed values. */
export const validate =
  <B extends ZodTypeAny = ZodTypeAny, Q extends ZodTypeAny = ZodTypeAny, P extends ZodTypeAny = ZodTypeAny>(s: { body?: B; query?: Q; params?: P }) =>
  (req: Request, _res: Response, next: NextFunction) => {
    try {
      if (s.body) req.body = s.body.parse(req.body ?? {}) as z.infer<B>;
      if (s.query) Object.defineProperty(req, "query", { value: s.query.parse(req.query), writable: true });
      if (s.params) req.params = s.params.parse(req.params) as Record<string, string>;
      next();
    } catch (e) {
      next(e instanceof Error && e.name === "ZodError" ? zodToAppError(e as never) : e);
    }
  };
