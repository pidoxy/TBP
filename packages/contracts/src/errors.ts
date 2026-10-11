import { z } from "zod/v4";

export const ErrorCode = z.enum([
  "AUTH_REQUIRED", "FORBIDDEN", "NOT_FOUND", "VALIDATION_FAILED", "CONFLICT", "RATE_LIMITED",
  "PAYLOAD_TOO_LARGE", "UNSUPPORTED_MEDIA", "ENGINE_UNAVAILABLE", "ENGINE_TIMEOUT", "SERVICE_UNAVAILABLE", "UPSTREAM_FAILED",
  "ASR_FAILED", "ASR_EMPTY", "TTS_FAILED", "LLM_FAILED", "KB_UNAVAILABLE",
]);
export type ErrorCode = z.infer<typeof ErrorCode>;

export const ErrorEnvelope = z.object({
  error: z.object({
    code: ErrorCode,
    message: z.string(),
    details: z.array(z.object({ path: z.string(), issue: z.string() })).optional(),
    requestId: z.string().optional(),
    retryable: z.boolean(),
  }),
});
export type ErrorEnvelope = z.infer<typeof ErrorEnvelope>;

/** Socket `errorMessage` event (EV-S2C-05). */
export const SocketErrorMessage = z.object({
  clientMsgId: z.string(),
  code: ErrorCode,
  message: z.string(),
  retryable: z.boolean(),
});
