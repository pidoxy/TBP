import { pino } from "pino";

/** Fields that can carry PHI/credentials are redacted everywhere (NFR-08, TC-PRIV-01). */
export const REDACT_PATHS = [
  "password", "newPassword", "currentPassword", "token", "refreshToken", "authorization", "cookie",
  "req.headers.authorization", "req.headers.cookie", "res.headers['set-cookie']",
  "text", "transcript", "userMessage", "manualContext", "message",
  "firstName", "lastName", "phoneNumber", "phone", "address", "email", "dateOfBirth",
  "medicalHistory", "allergies", "currentMedications", "extractedText",
  "*.password", "*.token", "*.text", "*.transcript", "*.userMessage", "*.firstName", "*.lastName", "*.email",
];

export function makeLogger(level = "info", dest?: NodeJS.WritableStream) {
  const opts = { level, redact: { paths: REDACT_PATHS, censor: "[redacted]" }, base: { svc: "api" } };
  return dest ? pino(opts, dest as never) : pino(opts);
}
export type Logger = ReturnType<typeof makeLogger>;
