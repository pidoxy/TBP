import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import type { LanguageSetting } from "@aidcare/contracts";
import type { Deps } from "../deps";
import { AppError, asyncHandler } from "../lib/errors";
import { validate } from "../lib/validate";

/** Anonymous public triage (FR-PUB-01/02/04/06). Same engine path and safety layer as the CHW flow, but: no account, no cookies,
 *  nothing stored (the client holds the conversation), nothing logged except counts, and the result is a fixed three-level view
 *  built from static reviewed phrases, never model prose. Abuse controls: per-IP limit, small bodies, a global daily spend cap. */
type Level = "EMERGENCY" | "URGENT" | "MONITOR";
const RANK: Record<Level, number> = { MONITOR: 0, URGENT: 1, EMERGENCY: 2 };
const LANGS = ["EN", "HA", "YO", "IG", "PCM", "MIXED"] as const;

const Body = z.object({
  text: z.string().trim().min(1).max(1000),
  language: z.enum(LANGS),
  history: z.array(z.object({ role: z.enum(["user", "assistant"]), text: z.string().max(1000) }).strict()).max(12).default([]),
}).strict();

export function publicRoutes(d: Deps): Router {
  const r = Router();
  const { cfg, engine, log } = d;
  let day = ""; let used = 0;
  const underCap = () => {
    const today = new Date().toISOString().slice(0, 10);
    if (today !== day) { day = today; used = 0; }
    return used < cfg.PUBLIC_TRIAGE_DAILY_CAP;
  };
  const perIp = cfg.RATE_LIMIT_ENABLED
    ? rateLimit({
        windowMs: 10 * 60_000, limit: cfg.PUBLIC_TRIAGE_PER_IP_10MIN, standardHeaders: true, legacyHeaders: false,
        handler: (_q, res) => { res.status(429).json({ error: { code: "RATE_LIMITED", message: "Too many requests. Please wait a few minutes. If this is an emergency, call 112.", retryable: true } }); },
      })
    : (_q: unknown, _s: unknown, n: () => void) => n();

  r.post("/public/triage", (_q, _s, n) => (cfg.PUBLIC_TRIAGE_ENABLED ? n() : n(new AppError("NOT_FOUND", "Not available"))), perIp, validate({ body: Body }), asyncHandler(async (req, res) => {
    const b = req.body as z.infer<typeof Body>;
    const reqId = String(req.id);
    const setting = b.language.toLowerCase() as LanguageSetting;
    const allText = [b.text, ...b.history.filter((h) => h.role === "user").map((h) => h.text)].join(" . ");
    const floorOf = async () => { try { return await engine.safetyCheck(allText, setting, reqId); } catch { return null; } };

    if (!underCap()) {
      // Over the spend cap the AI is not called, but the deterministic safety net still answers: emergencies are never turned away.
      const s = await floorOf();
      if (s?.floor) return void res.json(ruleResult(s, setting));
      throw new AppError("RATE_LIMITED", "The service is busy. Please try again later. If this is an emergency, call 112.");
    }
    used++;
    try {
      const out = await engine.triageTurn({ text: b.text, language_setting: setting, history: b.history, patient_context: null, document_snippets: [], manual_context: null, public: true }, reqId);
      if (out.status === "ASKING") { log.info({ kind: "public.triage", status: "ASKING" }, "public triage"); return void res.json({ status: "ASKING", nextQuestion: out.next_question, language: out.language }); }
      const view = out.result.public_view;
      if (!view) throw new AppError("ENGINE_UNAVAILABLE", "Engine returned no public view");
      let { level, instruction, steps } = view as { level: Level; instruction: string; steps: string[] };
      const s = await floorOf();                                       // second, independent check: it can only raise the level
      if (s?.floor) {
        const lv: Level = s.floor === "EMERGENCY" ? "EMERGENCY" : "URGENT";
        if (RANK[lv] > RANK[level]) { level = lv; instruction = s.emergency_instruction?.[view.language] ?? s.emergency_instruction?.en ?? instruction; }
      }
      log.info({ kind: "public.triage", status: "COMPLETE", level }, "public triage");
      res.json({ status: "COMPLETE", level, instruction, steps, language: view.language, callNumber: "112" });
    } catch (e) {
      const s = await floorOf();                                       // engine/AI down: a red flag still gets an answer
      if (s?.floor) return void res.json(ruleResult(s, setting));
      throw e;
    }
  }));

  const ruleResult = (s: NonNullable<Awaited<ReturnType<typeof engine.safetyCheck>>>, setting: LanguageSetting) => {
    const code = setting === "mixed" ? "en" : setting;
    const level: Level = s.floor === "EMERGENCY" ? "EMERGENCY" : "URGENT";
    return { status: "COMPLETE", level, instruction: s.emergency_instruction?.[code] ?? s.emergency_instruction?.en ?? "This may be an emergency. Go to the nearest health facility now.", steps: [], language: code, callNumber: "112", degraded: true };
  };
  return r;
}
