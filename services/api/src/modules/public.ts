import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import type { AiUsage, LanguageSetting } from "@aidcare/contracts";
import type { Deps } from "../deps";
import { hashId } from "../lib/crypto";
import { AppError, asyncHandler } from "../lib/errors";
import { validate } from "../lib/validate";
import { dayKey } from "../lib/quota";

/** Anonymous public triage (FR-PUB-01/02/04/06). Same engine path and safety layer as the CHW flow, but: no account, no cookies,
 *  nothing stored (the client holds the conversation), nothing logged except counts, and the result is a fixed three-level view
 *  built from static reviewed phrases, never model prose. Abuse controls: per-IP limit, small bodies, a global daily spend cap. */
type Level = "EMERGENCY" | "URGENT" | "MONITOR";
const RANK: Record<Level, number> = { MONITOR: 0, URGENT: 1, EMERGENCY: 2 };
const LANGS = ["EN", "HA", "YO", "IG", "PCM", "MIXED"] as const;

/** File extension for a recorded clip's MIME type: Chrome/Firefox record webm or ogg, Safari/iOS mp4, uploads may be wav/mp3/aac. Unknown → webm. */
export function audioExt(mime: string): string {
  const m = mime.toLowerCase().split(";")[0]!.trim();
  if (m === "audio/mp4" || m === "audio/x-m4a" || m === "audio/m4a" || m === "video/mp4") return "mp4";
  if (m === "audio/mpeg" || m === "audio/mp3") return "mp3";
  if (m === "audio/wav" || m === "audio/x-wav" || m === "audio/wave") return "wav";
  if (m === "audio/ogg" || m === "application/ogg") return "ogg";
  if (m === "audio/aac") return "aac";
  return "webm";
}

const Body = z.object({
  text: z.string().trim().min(1).max(1000),
  language: z.enum(LANGS),
  history: z.array(z.object({ role: z.enum(["user", "assistant"]), text: z.string().max(1000) }).strict()).max(12).default([]),
}).strict();

export function publicRoutes(d: Deps): Router {
  const r = Router();
  const { cfg, engine, log, quota, human } = d;
  // The caller's address is personal data (NDPA), so the per-IP counters are keyed on a keyed hash of it, never the address itself, exactly as
  // the audit log and sessions already do (hashId). The same address always gives the same key, so the limit works; the address is not stored.
  const ipKey = (req: import("express").Request) => hashId(cfg.SESSION_SECRET, req.ip ?? "unknown");
  // Both limits live in Postgres (lib/quota.ts) so they hold across every API instance — an in-memory counter is per instance.
  const perIp = async (req: import("express").Request, res: import("express").Response, next: import("express").NextFunction) => {
    if (!cfg.RATE_LIMIT_ENABLED) return next();
    try {
      const n = await quota.hit(`pub:ip:${ipKey(req)}`, 10 * 60_000);
      if (n > cfg.PUBLIC_TRIAGE_PER_IP_10MIN) {
        res.status(429).json({ error: { code: "RATE_LIMITED", message: "Too many requests. Please wait a few minutes. If this is an emergency, call 112.", retryable: true } });
        return;
      }
      next();
    } catch (e) { next(e); }
  };
  // Two daily caps: anonymous AI turns, and (optional) dollars spent on them, counted in micro-dollars from the engine's usage report.
  const underCap = async () => {
    if (cfg.PUBLIC_DAILY_AI_USD && (await quota.peek(dayKey("pub:ai-cost"), 86_400_000)) >= cfg.PUBLIC_DAILY_AI_USD * 1_000_000) return false;
    return (await quota.hit(dayKey("pub:ai"), 86_400_000)) <= cfg.PUBLIC_TRIAGE_DAILY_CAP;
  };
  const spent = async (u: AiUsage | undefined) => {
    if (!u) return;
    d.metrics.aiUsage("public_triage", u);
    if (u.costUsd > 0) await quota.hit(dayKey("pub:ai-cost"), 86_400_000, u.costUsd * 1_000_000).catch(() => undefined);
  };
  const enabledOnly = (_q: import("express").Request, _s: import("express").Response, n: import("express").NextFunction) => (cfg.PUBLIC_TRIAGE_ENABLED ? n() : n(new AppError("NOT_FOUND", "Not available")));
  const isHuman = (req: import("express").Request) => human.checkPass(req.header("x-human-pass") ?? undefined);
  const humanRequired = () => new AppError("FORBIDDEN", "Please confirm you are a person, then try again. If this is an emergency, call 112.", [{ path: "x-human-pass", issue: "required" }]);

  /** Bot protection (FR-PUB-04, lib/human.ts): swap one Turnstile token for a short-lived pass. 404 when protection is off. */
  r.post("/public/human", enabledOnly, perIp, validate({ body: z.object({ token: z.string().min(1).max(2048) }).strict() }), asyncHandler(async (req, res) => {
    if (!human.enabled) throw new AppError("NOT_FOUND", "Not available");
    if (!(await human.verifyToken((req.body as { token: string }).token, req.ip))) throw new AppError("FORBIDDEN", "We could not confirm you are a person. Please try again. If this is an emergency, call 112.");
    res.json(human.issuePass());
  }));

  r.post("/public/triage", enabledOnly, perIp, validate({ body: Body }), asyncHandler(async (req, res) => {
    const b = req.body as z.infer<typeof Body>;
    if (b.language === "MIXED" && !cfg.ENABLE_MIXED_LANGUAGE) throw new AppError("VALIDATION_FAILED", "Mixed language is not available yet; choose one language");
    const reqId = String(req.id);
    const setting = b.language.toLowerCase() as LanguageSetting;
    const allText = [b.text, ...b.history.filter((h) => h.role === "user").map((h) => h.text)].join(" . ");
    const floorOf = async () => { try { return await engine.safetyCheck(allText, setting, reqId); } catch { return null; } };

    if (!isHuman(req)) {
      // No valid pass: the AI is not called, but a red flag still gets the deterministic answer. Emergencies are never turned away.
      const s = await floorOf();
      if (s?.floor) return void res.json(ruleResult(s, setting));
      throw humanRequired();
    }

    if (!(await underCap())) {
      // Over the spend cap the AI is not called, but the deterministic safety net still answers: emergencies are never turned away.
      const s = await floorOf();
      if (s?.floor) return void res.json(ruleResult(s, setting));
      throw new AppError("RATE_LIMITED", "The service is busy. Please try again later. If this is an emergency, call 112.");
    }
    try {
      const out = await engine.triageTurn({ text: b.text, language_setting: setting, history: b.history, patient_context: null, document_snippets: [], manual_context: null, public: true }, reqId);
      await spent(out.usage);
      if (out.status === "ASKING") { log.info({ kind: "public.triage", status: "ASKING" }, "public triage"); return void res.json({ status: "ASKING", nextQuestion: out.next_question, language: out.language }); }
      const view = out.result.public_view;
      if (!view) throw new AppError("ENGINE_UNAVAILABLE", "Engine returned no public view");
      let { level, instruction, steps } = view as { level: Level; instruction: string; steps: string[] };
      const s = await floorOf();                                       // second, independent check: it can only raise the level
      if (s?.floor) {
        const lv: Level = s.floor === "EMERGENCY" ? "EMERGENCY" : "URGENT";
        if (RANK[lv] > RANK[level]) { level = lv; instruction = s.emergency_instruction?.[view.language] ?? s.emergency_instruction?.en ?? instruction; }
      }
      log.info({ kind: "public.triage", status: "COMPLETE", level, costUsd: out.usage?.costUsd }, "public triage");
      d.metrics.triageCompleted("public_triage");
      res.json({ status: "COMPLETE", level, instruction, steps, language: view.language, callNumber: "112" });
    } catch (e) {
      const s = await floorOf();                                       // engine/AI down: a red flag still gets an answer
      if (s?.floor) return void res.json(ruleResult(s, setting));
      throw e;
    }
  }));

  /** Public voice input (FR-PUB-03): transcribe one short clip for the public triage box. No account, nothing stored, the audio is
   *  dropped as soon as the engine replies, and the caller edits the transcript before sending it as text. Own per-IP limit, and
   *  it counts against the same daily public spend cap as triage. */
  const audioUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: Math.min(cfg.MAX_UPLOAD_BYTES, 4 * 1024 * 1024), files: 1 } });
  const asrPerIp = async (req: import("express").Request, res: import("express").Response, next: import("express").NextFunction) => {
    if (!cfg.RATE_LIMIT_ENABLED) return next();
    try {
      if ((await quota.hit(`pub:asr:${ipKey(req)}`, 10 * 60_000)) > cfg.PUBLIC_ASR_PER_IP_10MIN) {
        res.status(429).json({ error: { code: "RATE_LIMITED", message: "Too many recordings. Please type instead. If this is an emergency, call 112.", retryable: true } });
        return;
      }
      next();
    } catch (e) { next(e); }
  };
  r.post("/public/asr", enabledOnly, (req, _s, n) => (isHuman(req) ? n() : n(humanRequired())), asrPerIp, audioUpload.single("audio"),
    validate({ body: z.object({ language: z.enum(LANGS) }).strict() }),
    asyncHandler(async (req, res) => {
      const lang = (req.body as { language: (typeof LANGS)[number] }).language;
      if (lang === "MIXED" && !cfg.ENABLE_MIXED_LANGUAGE) throw new AppError("VALIDATION_FAILED", "Mixed language is not available yet; choose one language");
      if (!req.file) throw new AppError("VALIDATION_FAILED", "audio is required");
      if (!(await underCap())) throw new AppError("RATE_LIMITED", "Voice input is busy. Please type instead. If this is an emergency, call 112.");
      const mime = req.file.mimetype || "audio/webm";
      // The speech providers (OpenAI especially) decide the audio format from the FILE EXTENSION, so the name must carry one that matches the
      // clip. An extensionless name is rejected as "corrupted or unsupported" and the whole request fails.
      const asr = await engine.asr(req.file.buffer, `public-audio.${audioExt(mime)}`, mime, lang === "MIXED" ? "auto" : lang.toLowerCase(), String(req.id));
      if (!asr.text.trim()) throw new AppError("ASR_EMPTY", "We could not hear any words. Try again closer to the phone, or type instead.");
      log.info({ kind: "public.asr", provider: asr.provider, latencyMs: asr.latency_ms }, "public asr");
      res.json({ transcript: asr.text, provider: asr.provider, fallbackUsed: asr.fallback_used });
    }));

  const ruleResult = (s: NonNullable<Awaited<ReturnType<typeof engine.safetyCheck>>>, setting: LanguageSetting) => {
    const code = setting === "mixed" ? "en" : setting;
    const level: Level = s.floor === "EMERGENCY" ? "EMERGENCY" : "URGENT";
    return { status: "COMPLETE", level, instruction: s.emergency_instruction?.[code] ?? s.emergency_instruction?.en ?? "This may be an emergency. Go to the nearest health facility now.", steps: [], language: code, callNumber: "112", degraded: true };
  };
  return r;
}
