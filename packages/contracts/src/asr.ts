import { z } from "zod/v4";

export const ASRAttempt = z.object({ provider: z.string(), ok: z.boolean(), error: z.string().optional() });

export const ASRResponse = z.object({
  text: z.string(),
  provider: z.string(),
  model: z.string(),
  latency_ms: z.number().nullable(),
  fallback_used: z.boolean(),
  attempts: z.array(ASRAttempt),
  language_hint: z.string().nullable(),
  detected_language: z.string().nullable().optional(),
  confidence: z.number().min(0).max(1).nullable().optional(),
});
export type ASRResponse = z.infer<typeof ASRResponse>;
