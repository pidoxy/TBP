import type { Server as HttpServer } from "node:http";
import { randomUUID } from "node:crypto";
import type { Request } from "express";
import { Server, type Socket } from "socket.io";
import { z } from "zod";
import type { Deps } from "../deps";
import { parseCookies, resolveAuth } from "../auth/middleware";
import { verifyToken } from "../lib/crypto";
import { cookieNames } from "../auth/cookies";
import { AppError, forbidden } from "../lib/errors";
import { can } from "../rbac";
import { loadConsultation, turnBody } from "../modules/consultations";
import { makeTurnService } from "../modules/turns";

type Auth = NonNullable<Request["auth"]>;
interface SData { auth: Auth; accessToken: string | undefined; lastActive: number }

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
      (socket.data as SData) = { auth: { userId: a.userId, orgId: a.orgId, role: a.role, sessionId: a.sessionId }, accessToken: token, lastActive: Date.now() };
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

  // Deduped by userId, so two browser tabs of one person count as one participant in the shared room.
  const presenceList = (room: string, excludeSocketId?: string) => {
    const seen = new Map<string, { userId: string; role: Auth["role"] }>();
    for (const id of ns.adapter.rooms.get(room) ?? []) {
      if (id === excludeSocketId) continue;
      const sd = ns.sockets.get(id)?.data as SData | undefined;
      if (sd) seen.set(sd.auth.userId, { userId: sd.auth.userId, role: sd.auth.role });
    }
    return [...seen.values()];
  };
  const emitPresence = (room: string, excludeSocketId?: string) =>
    ns.to(room).emit("presence", { consultationId: room.slice(2), participants: presenceList(room, excludeSocketId) });

  ns.on("connection", (socket) => {
    const { auth } = socket.data as SData;
    void socket.join(`org:${auth.orgId}`);
    void socket.join(`user:${auth.userId}`);
    if (auth.role === "CLINICIAN") void socket.join(`clinicians:${auth.orgId}`);
    socket.emit("info", { message: "connected" });
    // Any message from the client counts as activity; "active" is the client's lightweight heartbeat while a person is using the page.
    socket.onAny(() => { (socket.data as SData).lastActive = Date.now(); });
    socket.on("active", () => { /* recorded by onAny */ });

    socket.on("join", async (raw: unknown) => {
      const p = idOnly.safeParse(raw);
      if (!p.success) return fail(socket, undefined, new AppError("VALIDATION_FAILED", "consultationId required"));
      try {
        const c = await loadConsultation(d, { auth }, p.data.consultationId, { messages: true });
        await socket.join(`c:${c.id}`);
        const recent = await db.chat.findMany({ where: { organizationId: auth.orgId, consultationId: c.id }, orderBy: { createdAt: "desc" }, take: 50 });
        const { patient: _p, ...meta } = c;
        socket.emit("joined", { consultation: meta, recentMessages: recent.reverse(), participants: presenceList(`c:${c.id}`) });
        socket.to(`c:${c.id}`).emit("participantJoined", { user: { id: auth.userId, role: auth.role } });
        emitPresence(`c:${c.id}`);   // authoritative deduped roster to the whole room
        // A clinician (or anyone) joining a case they do not own is an access event worth recording (NHA s.29, docs/08).
        if (c.consultantId !== auth.userId) await audit(pseudoReq(socket, auth), { action: "consultation.join", entityType: "consultation", entityId: c.id, metadata: { role: auth.role } });
      } catch (e) { fail(socket, undefined, e instanceof AppError && e.code === "FORBIDDEN" ? e : new AppError("NOT_FOUND", "Consultation not found")); }
    });

    socket.on("leave", async (raw: unknown) => {
      const p = idOnly.safeParse(raw); if (!p.success) return;
      await socket.leave(`c:${p.data.consultationId}`);
      socket.to(`c:${p.data.consultationId}`).emit("participantLeft", { user: { id: auth.userId } });
      emitPresence(`c:${p.data.consultationId}`);
    });

    // Ephemeral typing indicator for the shared room (never stored); only members of the room, never echoed to the sender.
    socket.on("typing", (raw: unknown) => {
      const p = idOnly.extend({ isTyping: z.boolean() }).safeParse(raw);
      if (!p.success || !socket.rooms.has(`c:${p.data.consultationId}`)) return;
      socket.to(`c:${p.data.consultationId}`).emit("typing", { user: { id: auth.userId, role: auth.role }, isTyping: p.data.isTyping });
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
        if (p.data.languageSetting === "MIXED" && c.languageSetting !== "MIXED" && !d.cfg.ENABLE_MIXED_LANGUAGE) throw new AppError("VALIDATION_FAILED", "Mixed language is not available yet; choose one language");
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
      for (const room of socket.rooms) if (room.startsWith("c:")) {
        socket.to(room).emit("participantLeft", { user: { id: auth.userId } });
        socket.to(room).emit("presence", { consultationId: room.slice(2), participants: presenceList(room, socket.id) });
      }
    });
  });

  events.setSink({
    org: (o, e, p) => ns.to(`org:${o}`).emit(e, p),
    room: (c, e, p) => ns.to(`c:${c}`).emit(e, p),
    clinicians: (o, e, p) => ns.to(`clinicians:${o}`).emit(e, p),
    disconnectUser: (u) => ns.in(`user:${u}`).disconnectSockets(true),
  });

  // One sweep for every socket on this instance (cost and load must stay flat as users grow):
  //  - idle sockets are dropped: an open socket keeps a Cloud Run instance billed, and the browser reconnects when the person is back;
  //  - expired tokens are dropped locally (no database call);
  //  - revoked sessions / deactivated users are found with ONE batched query, not one query per socket (TC-ID-10).
  const idleMs = cfg.WS_IDLE_MINUTES * 60_000;
  const sweep = setInterval(async () => {
    const live = [...ns.sockets.values()];
    if (!live.length) return;
    const now = Date.now(); const bySession = new Map<string, Socket[]>();
    for (const s of live) {
      const sd = s.data as SData;
      if (now - sd.lastActive > idleMs) { s.emit("idle", {}); s.disconnect(true); continue; }
      if (!verifyToken(sd.accessToken ?? "", cfg.SESSION_SECRET)) { s.disconnect(true); continue; }
      const list = bySession.get(sd.auth.sessionId) ?? []; list.push(s); bySession.set(sd.auth.sessionId, list);
    }
    if (!bySession.size) return;
    try {
      const ok = await d.unscopedDb.session.findMany({
        where: { id: { in: [...bySession.keys()] }, revokedAt: null, expiresAt: { gt: new Date() }, user: { status: "ACTIVE" } }, select: { id: true },
      });
      const valid = new Set(ok.map((x) => x.id));
      for (const [sid, socks] of bySession) if (!valid.has(sid)) socks.forEach((s) => s.disconnect(true));
    } catch (e) { log.warn({ err: (e as Error).message }, "socket sweep failed"); }
  }, cfg.WS_SWEEP_SECONDS * 1000);
  sweep.unref();
  io.engine.on("close", () => clearInterval(sweep));
  return io;
}
