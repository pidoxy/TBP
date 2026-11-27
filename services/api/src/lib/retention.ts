import type { Logger } from "./logger";
import type { UnscopedDb } from "./prisma";

/**
 * Retention sweep (PRD §9.3, docs/08 §6). Runs as the recurring job "retention.sweep" on one instance per slot.
 * It only deletes rows that are past their purpose; patient and consultation records are kept with the patient record and are
 * never touched here. Audit logs (24 months) are append-only at database level, so their expiry is a separate, privileged
 * operation and not part of this sweep.
 */
export const RETENTION = {
  publicSessionDays: 30,          // enforced by expiresAt, set to 30 days when the session is written
  endedSessionDays: 7,            // refresh-token rows after expiry or revocation (kept briefly for reuse detection)
  usedTokenDays: 7,               // email verification / reset tokens after use or expiry
  expiredInviteDays: 30,
  rateCounterDays: 2,
  idempotencyHours: 24,
  doneJobDays: 7,
  failedJobDays: 30,
} as const;

export type SweepResult = Record<string, number>;

export async function sweepRetention(db: UnscopedDb, log: Logger, now = new Date()): Promise<SweepResult> {
  const ago = (ms: number) => new Date(now.getTime() - ms);
  const day = 86_400_000;
  const [publicSessions, sessions, tokens, invites, counters, idempotency, doneJobs, failedJobs] = await Promise.all([
    db.publicTriageSession.deleteMany({ where: { expiresAt: { lt: now } } }),
    db.session.deleteMany({ where: { OR: [{ expiresAt: { lt: ago(RETENTION.endedSessionDays * day) } }, { revokedAt: { lt: ago(RETENTION.endedSessionDays * day) } }] } }),
    db.emailToken.deleteMany({ where: { OR: [{ expiresAt: { lt: ago(RETENTION.usedTokenDays * day) } }, { usedAt: { lt: ago(RETENTION.usedTokenDays * day) } }] } }),
    db.invite.deleteMany({ where: { acceptedAt: null, expiresAt: { lt: ago(RETENTION.expiredInviteDays * day) } } }),
    db.rateCounter.deleteMany({ where: { windowStart: { lt: ago(RETENTION.rateCounterDays * day) } } }),
    db.idempotencyKey.deleteMany({ where: { createdAt: { lt: ago(RETENTION.idempotencyHours * 3_600_000) } } }),
    db.job.deleteMany({ where: { status: "DONE", finishedAt: { lt: ago(RETENTION.doneJobDays * day) } } }),
    db.job.deleteMany({ where: { status: "FAILED", finishedAt: { lt: ago(RETENTION.failedJobDays * day) } } }),
  ]);
  const out: SweepResult = {
    publicSessions: publicSessions.count, sessions: sessions.count, emailTokens: tokens.count, invites: invites.count,
    rateCounters: counters.count, idempotencyKeys: idempotency.count, doneJobs: doneJobs.count, failedJobs: failedJobs.count,
  };
  log.info({ kind: "retention.sweep", ...out }, "retention sweep");
  return out;
}
