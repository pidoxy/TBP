import type { Deps } from "./deps";
import type { AppError } from "./lib/errors";
import { sweepRetention } from "./lib/retention";

/** Every background job the API runs, registered once at startup. Handlers must be idempotent: a job can run again after a crash. */
export function registerJobs(d: Deps): void {
  const { jobs, unscopedDb: db, engine, storage, events } = d;

  /** OCR for an uploaded patient document (FR-DOC-02). Payload: { documentId }. */
  jobs.register("document.ocr", async (payload, { log }) => {
    const documentId = String(payload.documentId ?? "");
    const doc = await db.patientDocument.findUnique({ where: { id: documentId } });
    if (!doc) return;                                         // deleted before the job ran: nothing to do
    if (doc.status === "COMPLETED" || doc.status === "COMPLETED_EMPTY") return;
    await db.patientDocument.update({ where: { id: doc.id }, data: { status: "PROCESSING" } });
    try {
      const out = await engine.ocr(await storage.get(doc.storageKey), doc.originalFilename, doc.mimeType);
      await db.patientDocument.update({
        where: { id: doc.id },
        data: { status: out.status === "FAILED" ? "FAILED" : out.text.trim() ? "COMPLETED" : "COMPLETED_EMPTY", extractedText: out.text, ocrProvider: out.provider, errorMessage: out.error ?? null, processedAt: new Date() },
      });
    } catch (e) {
      log.warn({ documentId: doc.id, err: (e as Error).message }, "ocr failed");
      await db.patientDocument.update({ where: { id: doc.id }, data: { status: "FAILED", errorMessage: (e as AppError).code ?? "OCR_FAILED", processedAt: new Date() } });
      throw e;                                                 // the queue retries with backoff; the UI already shows "Could not read"
    } finally {
      events.emitToOrg(doc.organizationId, "documentStatus", { documentId: doc.id });
    }
  });

  /** Deletes rows that are past their retention period (PRD §9.3). Payload: {}. */
  jobs.register("retention.sweep", async (_payload, { log }) => { await sweepRetention(db, log); });
  jobs.every("retention.sweep", 60 * 60_000);
}
