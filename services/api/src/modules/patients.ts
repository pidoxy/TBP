import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import type { Deps } from "../deps";
import { asyncHandler, invalid, notFound, AppError } from "../lib/errors";
import { idempotent } from "../lib/idempotency";
import { validate } from "../lib/validate";

const idParam = z.object({ id: z.string().uuid() });
const dob = z.coerce.date().refine((d) => d <= new Date(), "Date of birth cannot be in the future").refine((d) => d.getUTCFullYear() > 1900, "Invalid date of birth");
const gender = z.enum(["MALE", "FEMALE", "OTHER", "PREFER_NOT_TO_SAY"]);
const lang = z.enum(["EN", "HA", "YO", "IG", "PCM"]);
const text = (n: number) => z.string().max(n);

const PatientBody = z.object({
  firstName: z.string().min(1).max(80), lastName: z.string().min(1).max(80), dateOfBirth: dob, gender,
  phoneNumber: text(30).nullable().optional(), address: text(300).nullable().optional(),
  emergencyContactName: text(120).nullable().optional(), emergencyContactPhone: text(30).nullable().optional(),
  medicalHistory: text(4000).nullable().optional(), allergies: text(1000).nullable().optional(), currentMedications: text(2000).nullable().optional(),
  preferredLanguage: lang.nullable().optional(),
  consentDataUse: z.boolean().optional(), consentAudioRetention: z.boolean().optional(),
}).strict();

const ALLOWED_DOC_MIME = new Set(["application/pdf", "image/jpeg", "image/png"]);
const CONSENT_VERSION = "ndpa-2026-12";   // bump when the consent notice (purpose/lawful basis) changes

export function patientRoutes(d: Deps): Router {
  const r = Router();
  const { db, mw, audit, storage, cfg } = d;
  const a = mw.authenticate;
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: cfg.MAX_UPLOAD_BYTES, files: 1 } });

  const view = (p: Awaited<ReturnType<typeof db.patient.findFirst>> & object) => ({ ...p });

  r.post("/patients", a, mw.csrf, mw.requirePerm("patients.create"), validate({ body: PatientBody }), idempotent(db, "patients.create"), asyncHandler(async (req, res) => {
    const b = req.body as z.infer<typeof PatientBody>;
    const dup = await db.patient.findMany({
      where: { organizationId: req.auth!.orgId, lastName: { equals: b.lastName, mode: "insensitive" }, firstName: { equals: b.firstName, mode: "insensitive" }, dateOfBirth: b.dateOfBirth },
      select: { id: true }, take: 3,
    });
    const who = b.consentDataUse ? await db.user.findFirst({ where: { id: req.auth!.userId, organizationId: req.auth!.orgId }, select: { firstName: true, lastName: true } }) : null;
    const p = await db.patient.create({
      data: { ...b, organizationId: req.auth!.orgId, consentRecordedAt: b.consentDataUse ? new Date() : null, consentRecordedById: b.consentDataUse ? req.auth!.userId : null, consentRecordedByName: who ? `${who.firstName} ${who.lastName}` : null, consentVersion: b.consentDataUse ? CONSENT_VERSION : null },
    });
    await audit(req, { action: "patient.create", entityType: "patient", entityId: p.id });
    res.status(201).json({ ...view(p), warnings: dup.length ? [{ code: "POSSIBLE_DUPLICATE", patientIds: dup.map((x) => x.id) }] : [] });
  }));

  /** FR-VOI-05: record (or withdraw) consent to data use, stamped with who and when. Audio is never retained, so there is no audio toggle:
   *  voice is transcribed and discarded (docs/08). Withdrawal clears the stamp but keeps the audit trail. */
  r.put("/patients/:id/consent", a, mw.csrf, mw.requirePerm("patients.update"), validate({ params: idParam, body: z.object({ dataUse: z.boolean() }).strict() }), asyncHandler(async (req, res) => {
    const existing = await db.patient.findFirst({ where: { id: (req.params.id as string), organizationId: req.auth!.orgId }, select: { id: true } });
    if (!existing) throw notFound("Patient");
    const { dataUse } = req.body as { dataUse: boolean };
    const who = dataUse ? await db.user.findFirst({ where: { id: req.auth!.userId, organizationId: req.auth!.orgId }, select: { firstName: true, lastName: true } }) : null;
    const p = await db.patient.update({
      where: { id: existing.id, organizationId: req.auth!.orgId },
      data: { consentDataUse: dataUse, consentRecordedAt: dataUse ? new Date() : null, consentRecordedById: dataUse ? req.auth!.userId : null, consentRecordedByName: who ? `${who.firstName} ${who.lastName}` : null, consentVersion: dataUse ? CONSENT_VERSION : null },
    });
    await audit(req, { action: dataUse ? "patient.consent.record" : "patient.consent.withdraw", entityType: "patient", entityId: p.id });
    res.json(view(p));
  }));

  r.get("/patients", a, mw.requirePerm("patients.read"),
    validate({ query: z.object({ q: z.string().max(100).optional(), cursor: z.string().uuid().optional(), limit: z.coerce.number().int().min(1).max(100).default(25) }) }),
    asyncHandler(async (req, res) => {
      const { q, cursor, limit } = req.query as unknown as { q?: string; cursor?: string; limit: number };
      const where = {
        organizationId: req.auth!.orgId, isActive: true,
        ...(q ? { OR: [{ firstName: { contains: q, mode: "insensitive" as const } }, { lastName: { contains: q, mode: "insensitive" as const } }, { phoneNumber: { contains: q } }] } : {}),
      };
      const rows = await db.patient.findMany({ where, orderBy: [{ lastName: "asc" }, { firstName: "asc" }, { id: "asc" }], take: limit + 1, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}) });
      const page = rows.slice(0, limit);
      const last = await db.consultation.findMany({
        where: { organizationId: req.auth!.orgId, patientId: { in: page.map((p) => p.id) } },
        orderBy: { createdAt: "desc" }, include: { messages: { where: { organizationId: req.auth!.orgId, urgencyLevel: { not: null } }, orderBy: { createdAt: "desc" }, take: 1, select: { urgencyLevel: true } } },
      });
      const lastBy = new Map<string, (typeof last)[number]>();
      for (const c of last) if (!lastBy.has(c.patientId)) lastBy.set(c.patientId, c);
      await audit(req, { action: "patient.list", metadata: { count: page.length } });
      res.json({
        items: page.map((p) => ({ ...view(p), lastConsultation: lastBy.has(p.id) ? { id: lastBy.get(p.id)!.id, at: lastBy.get(p.id)!.createdAt, urgencyLevel: lastBy.get(p.id)!.messages[0]?.urgencyLevel ?? null } : null })),
        nextCursor: rows.length > limit ? page[page.length - 1]!.id : null,
      });
    }));

  r.get("/patients/:id", a, mw.requirePerm("patients.read"), validate({ params: idParam }), asyncHandler(async (req, res) => {
    const p = await db.patient.findFirst({ where: { id: (req.params.id as string), organizationId: req.auth!.orgId } });
    if (!p) throw notFound("Patient");
    await audit(req, { action: "patient.view", entityType: "patient", entityId: p.id });
    res.json(view(p));
  }));

  r.patch("/patients/:id", a, mw.csrf, mw.requirePerm("patients.update"), validate({ params: idParam, body: PatientBody.partial() }), asyncHandler(async (req, res) => {
    const existing = await db.patient.findFirst({ where: { id: (req.params.id as string), organizationId: req.auth!.orgId } });
    if (!existing) throw notFound("Patient");
    const p = await db.patient.update({ where: { id: existing.id, organizationId: req.auth!.orgId }, data: req.body });
    await audit(req, { action: "patient.update", entityType: "patient", entityId: p.id, metadata: { fields: Object.keys(req.body) } });
    res.json(view(p));
  }));

  r.get("/patients/:id/consultations", a, mw.requirePerm("consultations.read.metadata"), validate({ params: idParam }), asyncHandler(async (req, res) => {
    const p = await db.patient.findFirst({ where: { id: (req.params.id as string), organizationId: req.auth!.orgId }, select: { id: true } });
    if (!p) throw notFound("Patient");
    const own = req.auth!.role === "CHW" ? { consultantId: req.auth!.userId } : {};
    const items = await db.consultation.findMany({ where: { organizationId: req.auth!.orgId, patientId: p.id, ...own }, orderBy: { createdAt: "desc" } });
    res.json({ items });
  }));

  // ── Documents ──
  r.post("/patients/:id/documents", a, mw.csrf, mw.requirePerm("documents.upload"), validate({ params: idParam }), upload.single("file"), idempotent(db, "documents.upload"), asyncHandler(async (req, res) => {
    const p = await db.patient.findFirst({ where: { id: (req.params.id as string), organizationId: req.auth!.orgId }, select: { id: true } });
    if (!p) throw notFound("Patient");
    const f = req.file;
    if (!f) throw invalid("file is required");
    // Sniff the real type from magic bytes; never trust the client-declared MIME.
    const mime = sniffMime(f.buffer);
    if (!mime || !ALLOWED_DOC_MIME.has(mime)) throw new AppError("UNSUPPORTED_MEDIA", "Only PDF, JPEG and PNG files are accepted");
    const safeName = f.originalname.replace(/[^\w.\- ]+/g, "_").slice(0, 120) || "document";
    const doc = await db.patientDocument.create({
      data: { organizationId: req.auth!.orgId, patientId: p.id, originalFilename: safeName, mimeType: mime, sizeBytes: f.size, storageKey: "pending", uploadedById: req.auth!.userId },
    });
    const key = `${req.auth!.orgId}/${p.id}/${doc.id}`;
    await storage.put(key, f.buffer);
    await db.patientDocument.update({ where: { id: doc.id, organizationId: req.auth!.orgId }, data: { storageKey: key } });
    await audit(req, { action: "document.upload", entityType: "document", entityId: doc.id, metadata: { mime, sizeBytes: f.size } });
    await d.jobs.enqueue("document.ocr", { documentId: doc.id });   // durable: survives a restart or deploy (ADR-12)
    res.status(202).json({ documentId: doc.id, status: "QUEUED" });
  }));

  r.get("/patients/:id/documents", a, mw.requirePerm("documents.read"), validate({ params: idParam }), asyncHandler(async (req, res) => {
    if (!(await db.patient.findFirst({ where: { id: req.params.id as string, organizationId: req.auth!.orgId }, select: { id: true } }))) throw notFound("Patient");
    const items = await db.patientDocument.findMany({ where: { organizationId: req.auth!.orgId, patientId: (req.params.id as string) }, orderBy: { uploadedAt: "desc" } });
    await audit(req, { action: "document.list", entityType: "patient", entityId: (req.params.id as string) });
    res.json({ items: items.map(({ extractedText, storageKey, ...rest }) => ({ ...rest, hasText: !!extractedText })) });
  }));

  // ── Data-subject rights (NDPA 2023, docs/08 §7.4) ──
  /** Right of access + portability (FR-PAT-09): the patient's full record as a machine-readable JSON bundle.
   *  Document blobs are not inlined; their metadata is, so the export stays reviewable and is not itself a data dump. */
  r.get("/patients/:id/export", a, mw.requirePerm("patients.export"), validate({ params: idParam }), asyncHandler(async (req, res) => {
    const orgId = req.auth!.orgId;
    const p = await db.patient.findFirst({ where: { id: (req.params.id as string), organizationId: orgId } });
    if (!p) throw notFound("Patient");
    const consultations = await db.consultation.findMany({
      where: { organizationId: orgId, patientId: p.id }, orderBy: { createdAt: "asc" },
      include: { messages: { where: { organizationId: orgId }, orderBy: { createdAt: "asc" } } },
    });
    const documents = await db.patientDocument.findMany({ where: { organizationId: orgId, patientId: p.id }, orderBy: { uploadedAt: "asc" } });
    await audit(req, { action: "patient.export", entityType: "patient", entityId: p.id, metadata: { consultations: consultations.length, documents: documents.length } });
    const bundle = {
      generatedAt: new Date().toISOString(),
      right: "access_and_portability",
      patient: p,
      consultations,
      documents: documents.map(({ storageKey, extractedText, ...rest }) => ({ ...rest, hasExtractedText: !!extractedText })),
    };
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Content-Disposition", `attachment; filename="patient-${p.id}-export.json"`);
    res.status(200).send(JSON.stringify(bundle, null, 2));
  }));

  /** Right to erasure (FR-PAT-09): irreversibly delete the patient and all derived records. Document blobs go first
   *  (external, irreversible), then the DB rows in one transaction; cascades clear chats, flags and document rows.
   *  The audit trail keeps only identifiers and counts — never the erased content (docs/08 §7.4). */
  r.delete("/patients/:id", a, mw.csrf, mw.requirePerm("patients.erase"), validate({ params: idParam }), asyncHandler(async (req, res) => {
    const orgId = req.auth!.orgId;
    const p = await db.patient.findFirst({ where: { id: (req.params.id as string), organizationId: orgId }, select: { id: true } });
    if (!p) throw notFound("Patient");
    const docs = await db.patientDocument.findMany({ where: { organizationId: orgId, patientId: p.id }, select: { storageKey: true } });
    for (const doc of docs) {
      try { await storage.delete(doc.storageKey); }
      catch (e) { d.log.warn({ err: (e as Error).message, key: doc.storageKey }, "erase: document blob delete failed"); }
    }
    const counts = await db.$transaction(async (tx) => {
      const cons = await tx.consultation.deleteMany({ where: { organizationId: orgId, patientId: p.id } });   // cascades chats → review flags
      await tx.patient.delete({ where: { id: p.id, organizationId: orgId } });                                 // cascades patient documents
      return { consultations: cons.count, documents: docs.length };
    });
    await audit(req, { action: "patient.erase", entityType: "patient", entityId: p.id, metadata: { right: "erasure", ...counts } });
    res.status(204).end();
  }));

  r.delete("/documents/:id", a, mw.csrf, mw.requirePerm("documents.upload"), validate({ params: idParam }), asyncHandler(async (req, res) => {
    const doc = await db.patientDocument.findFirst({ where: { id: (req.params.id as string), organizationId: req.auth!.orgId } });
    if (!doc) throw notFound("Document");
    await storage.delete(doc.storageKey);
    await db.patientDocument.deleteMany({ where: { id: doc.id, organizationId: req.auth!.orgId } });
    await audit(req, { action: "document.delete", entityType: "document", entityId: doc.id });
    res.status(204).end();
  }));

  return r;
}

function sniffMime(b: Buffer): string | null {
  if (b.length >= 5 && b.subarray(0, 5).toString("latin1") === "%PDF-") return "application/pdf";
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  return null;
}
