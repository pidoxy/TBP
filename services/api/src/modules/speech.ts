import { Router } from "express";
import { z } from "zod";
import type { Deps } from "../deps";
import { asyncHandler, invalid, notFound } from "../lib/errors";
import { validate } from "../lib/validate";
import { loadConsultation } from "./consultations";

/** WP-37: read a result aloud. Only text the engine produced and we stored is ever spoken — the client cannot supply text,
 *  so this cannot be used as a free text-to-speech proxy. */
export function speechRoutes(d: Deps): Router {
  const r = Router();
  const { db, mw, audit, engine } = d;
  r.post("/messages/:id/speech", mw.authenticate, mw.csrf, mw.requirePerm("consultations.read.messages"), validate({ params: z.object({ id: z.string().uuid() }) }), asyncHandler(async (req, res) => {
    const chat = await db.chat.findFirst({ where: { id: req.params.id as string, organizationId: req.auth!.orgId } });
    if (!chat) throw notFound("Message");
    const c = await loadConsultation(d, req, chat.consultationId, { messages: true });   // same access rule as reading the message
    const td = chat.triageData as { result?: { language?: string; triage_recommendation?: { spoken_text?: string } } } | null;
    const text = td?.result?.triage_recommendation?.spoken_text;
    if (!text) throw invalid("This message has nothing to read aloud");
    const language = td?.result?.language ?? "en";
    const sp = await engine.tts(text, language, String(req.id));
    await audit(req, { action: "message.speech", entityType: "consultation", entityId: c.id, metadata: { language, provider: sp.provider } });
    res.set({ "Content-Type": sp.mime, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" }).send(sp.audio);
  }));
  return r;
}
