import type { Server as HttpServer } from "node:http";
import { randomUUID } from "node:crypto";
import type { Request } from "express";
import { Server, type Socket } from "socket.io";
import { z } from "zod";
import type { Deps } from "../deps";
import { parseCookies, resolveAuth } from "../auth/middleware";
import { cookieNames } from "../auth/cookies";
import { AppError, forbidden } from "../lib/errors";
import { can } from "../rbac";
import { loadConsultation, turnBody } from "../modules/consultations";
import { makeTurnService } from "../modules/turns";

type Auth = NonNullable<Request["auth"]>;
interface SData { auth: Auth; accessToken: string | undefined }

const turnEvent = turnBody.extend({ consultationId: z.string().uuid() });
const idOnly = z.object({ consultationId: z.string().uuid() });

export function attachRealtime(http: HttpServer, d: Deps): Server {
  const { cfg, log, events, db, audit } = d;
  const io = new Server(http, { path: "/socket.io/", cors: { origin: cfg.corsOrigins, credentials: true }, pingTimeout: 60_000, pingInterval: 25_000 });
  const ns = io.of("/ws");
  const turns = makeTurnService(d);
  const names = cookieNames(cfg);

  // Authentication by cookie or Bearer in handshake.auth — NEVER a token in the URL query (FR-ID-02, BD-16).
  ns.use(async (socket, next) => {
    try {
      const origin = socket.handshake.headers.origin;
      if (origin && !cfg.corsOrigins.includes(origin)) return next(new Error("origin_not_allowed"));
      const token = (socket.handshake.auth?.token as string | undefined) ?? parseCookies(socket.handshake.headers.cookie)[names.access];
      const a = await resolveAuth(cfg, d.unscopedDb, token);
      if (!a) return next(new Error("AUTH_REQUIRED"));
      (socket.data as SData) = { auth: { userId: a.userId, orgId: a.orgId, role: a.role, sessionId: a.sessionId }, accessToken: token };
      next();
    } catch { next(new Error("AUTH_REQUIRED")); }
  });

  const pseudoReq = (socket: Socket, auth: Auth): Request =>
    ({ id: randomUUID(), auth, log, ip: socket.handshake.address, headers: socket.handshake.headers, socket: { remoteAddress: socket.handshake.address } }) as unknown as Request;

  const fail = (socket: Socket, clientMsgId: string | undefined, e: unknown) => {
    const ae = e instanceof AppError ? e : new AppError("LLM_FAILED", "Something went wrong", undefined, true);
    if (!(e instanceof AppError)) log.error({ err: (e as Error)?.message }, "socket handler error");
    socket.emit("errorMessage", { clientMsgId: clientMsgId ?? "n/a", code: ae.code, message: ae.message, retryable: ae.retryable });
  };

  const participants = (room: string) => [...(ns.adapter.rooms.get(room) ?? [])].map((id) => ns.sockets.get(id)?.data as SData | undefined).filter(Boolean).map((s) => ({ userId: s!.auth.userId, role: s!.auth.role }));

  ns.on("connection", (socket) => {
    const { auth } = socket.data as SData;
    void socket.join(`org:${auth.orgId}`);
    void socket.join(`user:${auth.userId}`);
    if (auth.role === "CLINICIAN") void socket.join(`clinicians:${auth.orgId}`);
    socket.emit("info", { message: "connected" });

    socket.on("join", async (raw: unknown) => {
      const p = idOnly.safeParse(raw);
      if (!p.success) return fail(socket, undefined, new AppError("VALIDATION_FAILED", "consultationId required"));
      try {
        const c = await loadConsultation(d, { auth }, p.data.consultationId, { messages: true });
        await socket.join(`c:${c.id}`);
        const recent = await db.chat.findMany({ where: { organizationId: auth.orgId, consultationId: c.id }, orderBy: { createdAt: "desc" }, take: 50 });
        const { patient: _p, ...meta } = c;
        socket.emit("joined", { consultation: meta, recentMessages: recent.reverse(), participants: participants(`c:${c.id}`) });
        socket.to(`c:${c.id}`).emit("participantJoined", { user: { id: auth.userId, role: auth.role } });
      } catch (e) { fail(socket, undefined, e instanceof AppError && e.code === "FORBIDDEN" ? e : new AppError("NOT_FOUND", "Consultation not found")); }
    });

    socket.on("leave", async (raw: unknown) => {
      const p = idOnly.safeParse(raw); if (!p.success) return;
      await socket.leave(`c:${p.data.consultationId}`);
      socket.to(`c:${p.data.consultationId}`).emit("participantLeft", { user: { id: auth.userId } });
    });

    socket.on("turn", async (raw: unknown) => {
      const p = turnEvent.safeParse(raw);
      const cm = (raw as { clientMsgId?: string } | null)?.clientMsgId;
      if (!p.success) return fail(socket, cm, new AppError("VALIDATION_FAILED", "Invalid turn payload"));
      try {
        if (!socket.rooms.has(`c:${p.data.consultationId}`)) throw forbidden("Join the consultation first");
        const c = await loadConsultation(d, { auth }, p.data.consultationId, { messages: true });
        if (c.status === "COMPLETED") throw new AppError("CONFLICT", "Consultation is completed");
        if (!can(auth.role, c.mode === "TRIAGE" ? "consultations.create.triage" : "consultations.create.clinical")) throw forbidden();
        await turns.processTurn(pseudoReq(socket, auth), c, p.data); // emits message → processing → response to the room
      } catch (e) { fail(socket, p.data.clientMsgId, e); }
    });

    socket.on("setLanguage", async (raw: unknown) => {
      const p = idOnly.extend({ languageSetting: z.enum(["EN", "HA", "YO", "IG", "PCM", "MIXED"]) }).safeParse(raw);
      if (!p.success) return fail(socket, undefined, new AppError("VALIDATION_FAILED", "Invalid payload"));
      try {
        const c = await loadConsultation(d, { auth }, p.data.consultationId, { messages: true });
        const u = await db.consultation.update({ where: { id: c.id, organizationId: auth.orgId }, data: { languageSetting: p.data.languageSetting } });
        await audit(pseudoReq(socket, auth), { action: "consultation.update", entityType: "consultation", entityId: c.id, metadata: { fields: ["languageSetting"] } });
        ns.to(`c:${c.id}`).emit("consultationUpdated", { id: c.id, languageSetting: u.languageSetting, title: u.title });
      } catch (e) { fail(socket, undefined, e); }
    });

    socket.on("escalate", async (raw: unknown) => {
      const p = idOnly.safeParse(raw); if (!p.success) return;
      try {
        if (!can(auth.role, "consultations.escalate")) throw forbidden();
        const c = await loadConsultation(d, { auth }, p.data.consultationId, { messages: true });
        const u = await db.consultation.update({ where: { id: c.id, organizationId: auth.orgId }, data: { status: "ESCALATED", escalatedAt: new Date() } });
        await audit(pseudoReq(socket, auth), { action: "consultation.escalate", entityType: "consultation", entityId: c.id });
        const payload = { consultationId: c.id, by: auth.userId, at: u.escalatedAt };
        ns.to(`c:${c.id}`).emit("escalated", payload); ns.to(`clinicians:${auth.orgId}`).emit("escalated", payload);
      } catch (e) { fail(socket, undefined, e); }
    });

    socket.on("disconnecting", () => {
      for (const room of socket.rooms) if (room.startsWith("c:")) socket.to(room).emit("participantLeft", { user: { id: auth.userId } });
    });
  });

  events.setSink({
    org: (o, e, p) => ns.to(`org:${o}`).emit(e, p),
    room: (c, e, p) => ns.to(`c:${c}`).emit(e, p),
    clinicians: (o, e, p) => ns.to(`clinicians:${o}`).emit(e, p),
    disconnectUser: (u) => ns.in(`user:${u}`).disconnectSockets(true),
  });

  // Sessions can be revoked (deactivation, password reset, logout elsewhere): drop dead sockets within ~5 s (TC-ID-10).
  const sweep = setInterval(async () => {
    for (const s of ns.sockets.values()) {
      const sd = s.data as SData;
      const ok = await resolveAuth(cfg, d.unscopedDb, sd.accessToken).catch(() => null);
      if (!ok) s.disconnect(true);
    }
  }, 5_000);
  sweep.unref();
  io.engine.on("close", () => clearInterval(sweep));
  return io;
}
