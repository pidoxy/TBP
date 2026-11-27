import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import type { Request } from "express";
import type { Consultation, Patient } from "@prisma/client";
import type { Deps } from "../deps";
import { AppError, asyncHandler, forbidden, notFound, invalid } from "../lib/errors";
import { validate } from "../lib/validate";
import { idempotent } from "../lib/idempotency";
import { can } from "../rbac";
import { makeTurnService } from "./turns";

const idParam = z.object({ id: z.string().uuid() });
const setting = z.enum(["EN", "HA", "YO", "IG", "PCM", "MIXED"]);
export const turnBody = z.object({
  clientMsgId: z.string().min(8).max(64), text: z.string().min(1).max(8000), inputType: z.enum(["TEXT", "VOICE"]).default("TEXT"),
  manualContext: z.string().max(4000).nullable().optional(),
  asrMeta: z.object({ provider: z.string().optional(), model: z.string().optional(), latencyMs: z.number().optional(), fallbackUsed: z.boolean().optional() }).nullable().optional(),
});

/** Access rule (docs/06 §1.3): CHW → own consultations; CLINICIAN → all in org; ORG_ADMIN → metadata only. */
export async function loadConsultation(d: Deps, who: { auth?: Request["auth"] }, id: string, opts: { messages: boolean }): Promise<Consultation & { patient: Patient }> {
  const auth = who.auth!;
  const c = await d.db.consultation.findFirst({ where: { id, organizationId: auth.orgId }, include: { patient: true } });
  if (!c) throw notFound("Consultation");
  const { role, userId } = auth;
  if (opts.messages) {
    if (!can(role, "consultations.read.messages")) throw forbidden();
    if (role === "CHW" && c.consultantId !== userId) throw notFound("Consultation"); // do not reveal others' cases
  } else if (role === "CHW" && c.consultantId !== userId) throw notFound("Consultation");
  return c;
}

export function consultationRoutes(d: Deps): Router {
  const r = Router();
  const { db, mw, audit, engine, cfg, events } = d;
  const a = mw.authenticate;
  const turns = makeTurnService(d);
  // New MIXED settings are refused while the feature is off; a consultation already set to MIXED keeps it.
  const mixedOff = (v?: string) => { if (v === "MIXED" && !cfg.ENABLE_MIXED_LANGUAGE) throw invalid("Mixed language is not available yet; choose one language", [{ path: "languageSetting", issue: "disabled" }]); };
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: cfg.MAX_UPLOAD_BYTES, files: 1 } });

  r.post("/consultations", a, mw.csrf, validate({ body: z.object({ patientId: z.string().uuid(), mode: z.enum(["TRIAGE", "CLINICAL"]), languageSetting: setting.default("EN") }) }),
    idempotent(db, "consultations.create"),
    asyncHandler(async (req, res) => {
      mixedOff(req.body.languageSetting);
      const perm = req.body.mode === "TRIAGE" ? "consultations.create.triage" : "consultations.create.clinical";
      if (!can(req.auth!.role, perm)) throw forbidden(`Your role cannot start a ${req.body.mode.toLowerCase()} consultation`);
      const patient = await db.patient.findFirst({ where: { id: req.body.patientId, organizationId: req.auth!.orgId } });
      if (!patient) throw notFound("Patient");
      const c = await db.consultation.create({
        data: { organizationId: req.auth!.orgId, patientId: patient.id, consultantId: req.auth!.userId, mode: req.body.mode, languageSetting: req.body.languageSetting },
      });
      await audit(req, { action: "consultation.create", entityType: "consultation", entityId: c.id, metadata: { mode: c.mode, language: c.languageSetting } });
      res.status(201).json(c);
    }));

  r.get("/consultations", a, mw.requirePerm("consultations.read.metadata"),
    validate({ query: z.object({ status: z.enum(["ACTIVE", "ESCALATED", "COMPLETED"]).optional(), mine: z.enum(["true", "false"]).optional(), cursor: z.string().uuid().optional(), limit: z.coerce.number().int().min(1).max(100).default(25) }) }),
    asyncHandler(async (req, res) => {
      const q = req.query as unknown as { status?: "ACTIVE" | "ESCALATED" | "COMPLETED"; mine?: string; cursor?: string; limit: number };
      const mineOnly = req.auth!.role === "CHW" || q.mine === "true";
      const rows = await db.consultation.findMany({
        where: { organizationId: req.auth!.orgId, ...(q.status ? { status: q.status } : {}), ...(mineOnly ? { consultantId: req.auth!.userId } : {}) },
        orderBy: [{ updatedAt: "desc" }, { id: "asc" }], take: q.limit + 1, ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
        include: {
          patient: { select: { id: true, firstName: true, lastName: true } },
          // Message-derived hints (urgency, preview) only for roles that may read messages — org admins stay metadata-only.
          ...(can(req.auth!.role, "consultations.read.messages") ? { messages: { orderBy: { createdAt: "desc" as const }, take: 8, select: { sender: true, urgencyLevel: true, userMessage: true, triageData: true, authorId: true } } } : {}),
        },
      });
      const page = rows.slice(0, q.limit).map(({ messages, ...c }: any) => {
        if (!messages) return c;
        const lastUrgency = messages.find((m: any) => m.urgencyLevel)?.urgencyLevel ?? null;
        const um = [...messages].reverse().find((m: any) => m.sender === "USER")?.userMessage as string | null | undefined;   // earliest of the recent messages = the complaint, not the last answer
        const asking = messages[0]?.sender === "SYSTEM" && messages[0]?.triageData?.status === "ASKING";
        return { ...c, lastUrgency, preview: um ? um.slice(0, 90) : null, awaitingAnswer: !!asking };
      });
      res.json({ items: page, nextCursor: rows.length > q.limit ? page[page.length - 1]!.id : null });
    }));

  r.get("/consultations/:id", a, mw.requirePerm("consultations.read.metadata"), validate({ params: idParam }), asyncHandler(async (req, res) => {
    const { patient, ...c } = await loadConsultation(d, req, (req.params.id as string), { messages: false });
    res.json({ ...c, patientId: patient.id });
  }));

  r.get("/consultations/:id/messages", a, validate({ params: idParam, query: z.object({ cursor: z.string().uuid().optional(), limit: z.coerce.number().int().min(1).max(200).default(100) }) }), asyncHandler(async (req, res) => {
    const c = await loadConsultation(d, req, (req.params.id as string), { messages: true });
    const q = req.query as unknown as { cursor?: string; limit: number };
    const rows = await db.chat.findMany({ where: { organizationId: req.auth!.orgId, consultationId: c.id }, orderBy: { createdAt: "asc" }, take: q.limit + 1, ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}) });
    const page = rows.slice(0, q.limit);
    await audit(req, { action: "consultation.messages.read", entityType: "consultation", entityId: c.id });
    res.json({ items: page, nextCursor: rows.length > q.limit ? page[page.length - 1]!.id : null });
  }));

  r.patch("/consultations/:id", a, mw.csrf, validate({ params: idParam, body: z.object({ title: z.string().min(1).max(160).optional(), languageSetting: setting.optional() }).strict() }), asyncHandler(async (req, res) => {
    const c = await loadConsultation(d, req, (req.params.id as string), { messages: true });
    if (c.status === "COMPLETED") throw new AppError("CONFLICT", "Consultation is completed");
    if (req.body.languageSetting !== c.languageSetting) mixedOff(req.body.languageSetting);
    const u = await db.consultation.update({ where: { id: c.id, organizationId: req.auth!.orgId }, data: req.body });
    await audit(req, { action: "consultation.update", entityType: "consultation", entityId: c.id, metadata: { fields: Object.keys(req.body) } });
    events.emitToRoom(c.id, "consultationUpdated", { id: c.id, languageSetting: u.languageSetting, title: u.title });
    res.json(u);
  }));

  r.post("/consultations/:id/escalate", a, mw.csrf, mw.requirePerm("consultations.escalate"), validate({ params: idParam }), asyncHandler(async (req, res) => {
    const c = await loadConsultation(d, req, (req.params.id as string), { messages: true });
    const u = await db.consultation.update({ where: { id: c.id, organizationId: req.auth!.orgId }, data: { status: "ESCALATED", escalatedAt: new Date() } });
    await audit(req, { action: "consultation.escalate", entityType: "consultation", entityId: c.id });
    const payload = { consultationId: c.id, by: req.auth!.userId, at: u.escalatedAt };
    events.emitToRoom(c.id, "escalated", payload); events.emitToClinicians(req.auth!.orgId, "escalated", payload);
    res.json(u);
  }));

  r.post("/consultations/:id/complete", a, mw.csrf, validate({ params: idParam }), asyncHandler(async (req, res) => {
    const c = await loadConsultation(d, req, (req.params.id as string), { messages: true });
    const u = await db.consultation.update({ where: { id: c.id, organizationId: req.auth!.orgId }, data: { status: "COMPLETED", endedAt: new Date() } });
    await audit(req, { action: "consultation.complete", entityType: "consultation", entityId: c.id });
    res.json(u);
  }));

  // REST equivalent of the socket `turn` event (used by offline replay).
  r.post("/consultations/:id/turns", a, mw.csrf, validate({ params: idParam, body: turnBody }), asyncHandler(async (req, res) => {
    const c = await loadConsultation(d, req, (req.params.id as string), { messages: true });
    if (c.status === "COMPLETED") throw new AppError("CONFLICT", "Consultation is completed");
    if (!can(req.auth!.role, c.mode === "TRIAGE" ? "consultations.create.triage" : "consultations.create.clinical")) throw forbidden();
    const out = await turns.processTurn(req, c, req.body);
    res.status(out.replay ? 200 : 201).json({ message: out.userChat, response: out.systemChat, replay: out.replay });
  }));

  r.post("/consultations/:id/audio", a, mw.csrf, validate({ params: idParam }), upload.single("audio"), asyncHandler(async (req, res) => {
    const c = await loadConsultation(d, req, (req.params.id as string), { messages: true });
    if (!req.file) throw invalid("audio is required");
    const language = c.languageSetting === "MIXED" ? "auto" : c.languageSetting.toLowerCase();
    // Audio is transcribed and discarded here; retention requires patient consent and is added with WP-45.
    const asr = await engine.asr(req.file.buffer, req.file.originalname || "audio.webm", req.file.mimetype || "audio/webm", language, String(req.id));
    if (!asr.text.trim()) throw new AppError("ASR_EMPTY", "No speech was recognised");
    await audit(req, { action: "consultation.audio", entityType: "consultation", entityId: c.id, metadata: { provider: asr.provider, fallbackUsed: asr.fallback_used, latencyMs: asr.latency_ms } });
    res.json({ transcript: asr.text, asr: { provider: asr.provider, model: asr.model, latencyMs: asr.latency_ms, fallbackUsed: asr.fallback_used } });
  }));

  // ── Review & flags ──
  r.post("/messages/:id/review", a, mw.csrf, mw.requirePerm("messages.review"),
    validate({ params: idParam, body: z.object({ action: z.enum(["ACCEPT", "EDIT", "DISMISS"]), note: z.string().max(2000).optional(), edits: z.record(z.string(), z.unknown()).optional(),
      // FR-CLN-05: a decision (and optional note) on each item of the output, keyed like "conditions:0", "investigations:2", "medications:1"
      items: z.array(z.object({ key: z.string().regex(/^(conditions|investigations|medications):\d{1,2}$/), decision: z.enum(["KEEP", "DISMISS"]), note: z.string().max(500).optional() }).strict()).max(40).optional() }) }),
    asyncHandler(async (req, res) => {
      const m = await db.chat.findFirst({ where: { id: (req.params.id as string), organizationId: req.auth!.orgId, sender: "SYSTEM" } });
      if (!m) throw notFound("Message");
      await loadConsultation(d, req, m.consultationId, { messages: true });
      const u = await db.chat.update({
        where: { id: m.id, organizationId: req.auth!.orgId },
        data: { reviewState: "REVIEWED", reviewedById: req.auth!.userId, reviewedAt: new Date(), reviewNote: JSON.stringify({ action: req.body.action, note: req.body.note, edits: req.body.edits, items: req.body.items }) },
      });
      await audit(req, { action: "message.review", entityType: "message", entityId: m.id, metadata: { action: req.body.action, itemCount: req.body.items?.length ?? 0 } });
      events.emitToRoom(m.consultationId, "messageReviewed", { chatId: m.id, reviewState: "REVIEWED", by: req.auth!.userId });
      res.json(u);
    }));

  r.post("/messages/:id/flag", a, mw.csrf, mw.requirePerm("messages.flag"),
    validate({ params: idParam, body: z.object({ reason: z.enum(["INCORRECT", "UNSAFE", "MISSED_RED_FLAG", "BAD_TRANSLATION", "BAD_TRANSCRIPT", "OTHER"]), note: z.string().max(2000).optional() }) }),
    idempotent(db, "messages.flag"),
    asyncHandler(async (req, res) => {
      const m = await db.chat.findFirst({ where: { id: (req.params.id as string), organizationId: req.auth!.orgId } });
      if (!m) throw notFound("Message");
      const f = await db.reviewFlag.create({ data: { organizationId: req.auth!.orgId, chatId: m.id, reason: req.body.reason, note: req.body.note, raisedById: req.auth!.userId } });
      await audit(req, { action: "message.flag", entityType: "message", entityId: m.id, metadata: { reason: req.body.reason } });
      res.status(201).json({ id: f.id });
    }));

  return r;
}
