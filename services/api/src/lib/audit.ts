import type { Request } from "express";
import type { Prisma } from "@prisma/client";
import { hashId } from "./crypto";
import type { UnscopedDb } from "./prisma";

/** Append-only audit writer (FR-ADM-02). Metadata must never contain PHI values — field NAMES only. */
export interface AuditEvent {
  action: string;                // e.g. patient.view, auth.login.failed
  organizationId?: string | null;
  actorId?: string | null;
  entityType?: string;
  entityId?: string;
  metadata?: Record<string, unknown>;
}

export function makeAudit(db: UnscopedDb, secret: string) {
  return async function audit(req: Request | null, ev: AuditEvent): Promise<void> {
    const ip = req?.ip ?? req?.socket?.remoteAddress;
    try {
      await db.auditLog.create({
        data: {
          organizationId: ev.organizationId ?? req?.auth?.orgId ?? null,
          actorId: ev.actorId ?? req?.auth?.userId ?? null,
          action: ev.action,
          entityType: ev.entityType,
          entityId: ev.entityId,
          metadata: (ev.metadata ?? undefined) as Prisma.InputJsonValue | undefined,
          ipHash: ip ? hashId(secret, ip) : null,
          userAgent: req?.headers["user-agent"]?.toString().slice(0, 200),
        },
      });
    } catch (err) {
      // Auditing must not break the request, but a failure is an operational alert.
      req?.log?.error({ err: (err as Error).message, action: ev.action }, "audit write failed");
    }
  };
}
export type Audit = ReturnType<typeof makeAudit>;
