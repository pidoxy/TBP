import type { Request } from "express";
import type { Chat, Consultation, Patient, Prisma } from "@prisma/client";
import { Prisma as P } from "@prisma/client";
import {
  type AiUsage,
  applyUrgencyFloor, legacyUrgencyToLevel, trafficLightFor, urgencyRank,
  type Cadre, type ClinicalSupportResponseV1, type LanguageSetting, type TriageRecommendationResponseV1, type UrgencyLevel,
} from "@aidcare/contracts";
import type { Deps } from "../deps";
import type { TurnRequest } from "../engine/client";
import { AppError } from "../lib/errors";
import { dayKey } from "../lib/quota";
import { ageMonths, ageYears, toEngineContext, toSnippets } from "../lib/patient-context";
import type { AgeInfo } from "../engine/client";
const ageOf = (p: { dateOfBirth: Date }): AgeInfo => ({ age_years: ageYears(p.dateOfBirth), age_months: ageMonths(p.dateOfBirth) });

export interface TurnInput {
  clientMsgId: string;
  text: string;
  inputType: "TEXT" | "VOICE";
  manualContext?: string | null;
  asrMeta?: { provider?: string; model?: string; latencyMs?: number; fallbackUsed?: boolean } | null;
}
export interface TurnResult { userChat: Chat; systemChat: Chat; replay: boolean }

const lowerSetting = (s: Consultation["languageSetting"]) => s.toLowerCase() as LanguageSetting;
const toDbLang = (l: string | null | undefined) => (["en", "ha", "yo", "ig", "pcm"].includes(l ?? "") ? (l!.toUpperCase() as "EN" | "HA" | "YO" | "IG" | "PCM") : null);
const json = (v: unknown) => v as Prisma.InputJsonValue;

export function makeTurnService(d: Deps) {
  const { db, engine, audit, log } = d;

  async function buildHistory(orgId: string, consultationId: string): Promise<TurnRequest["history"]> {
    const rows = await db.chat.findMany({ where: { organizationId: orgId, consultationId }, orderBy: { createdAt: "asc" }, take: 40 });
    const out: TurnRequest["history"] = [];
    for (const c of rows) {
      if (c.sender === "USER" && c.userMessage) out.push({ role: "user", text: c.userMessage });
      else if (c.sender === "SYSTEM") {
        const t = c.triageData as { status?: string; next_question?: string; result?: { triage_recommendation?: { summary_of_findings?: string } }; triage_recommendation?: { summary_of_findings?: string } } | null;
        const txt = t?.next_question ?? t?.result?.triage_recommendation?.summary_of_findings ?? t?.triage_recommendation?.summary_of_findings;
        if (txt) out.push({ role: "assistant", text: txt });
      }
    }
    return out;
  }

  /** Defence in depth (docs/08 §3 rule 2): re-run the deterministic check and enforce the floor again. */
  async function enforceFloor(result: TriageRecommendationResponseV1, texts: string, lang: LanguageSetting, reqId: string, age?: AgeInfo): Promise<TriageRecommendationResponseV1> {
    try {
      const s = await engine.safetyCheck(texts, lang, reqId, age);
      if (!s.floor) return result;
      const rec = result.triage_recommendation;
      const out = applyUrgencyFloor(rec.urgency_level, s.floor as UrgencyLevel);
      if (urgencyRank(out.urgency) > urgencyRank(rec.urgency_level) || (out.source === "BOTH" && rec.urgency_source === "LLM")) {
        rec.urgency_level = out.urgency; rec.urgency_source = out.source; rec.traffic_light = trafficLightFor(out.urgency);
        rec.emergency_instruction ??= s.emergency_instruction?.[result.language] ?? s.emergency_instruction?.en;
        const have = new Set(result.red_flags.map((f) => f.id));
        for (const f of s.red_flags) if (!have.has(f.id)) result.red_flags.push(f);
      }
    } catch (e) { log.warn({ err: (e as Error).message }, "second safety check unavailable"); }
    return result;
  }

  /** Defence in depth (docs/08 §3.2, FR-SCOPE-01): the engine's scope-of-practice gate is deterministic, but the API
   *  re-enforces its consequence — an out-of-scope case is never left below REFER, whatever the model returned. */
  function enforceScope(result: TriageRecommendationResponseV1): void {
    const rec = result.triage_recommendation;
    if (rec.within_scope === false) {
      const out = applyUrgencyFloor(rec.urgency_level, "REFER" as UrgencyLevel);
      if (urgencyRank(out.urgency) > urgencyRank(rec.urgency_level)) {
        rec.urgency_level = out.urgency; rec.urgency_source = out.source; rec.traffic_light = trafficLightFor(out.urgency);
      }
    }
  }

  /** Engine down but a deterministic red flag fired: still return an emergency result (TC-SAF-04). */
  async function ruleOnly(text: string, lang: LanguageSetting, reqId: string, age?: AgeInfo): Promise<TriageRecommendationResponseV1 | null> {
    try {
      const s = await engine.safetyCheck(text, lang, reqId, age);
      if (!s.floor) return null;
      const u = s.floor as UrgencyLevel;
      const code = (lang === "mixed" ? "en" : lang) as TriageRecommendationResponseV1["language"];
      const instr = s.emergency_instruction?.[code] ?? s.emergency_instruction?.en ?? "This may be an emergency. Go to the nearest health facility now.";
      return {
        schemaVersion: 1, mode: "chw_triage", input_transcript: text, language: code, extracted_symptoms: [], red_flags: s.red_flags,
        retrieved_guidelines_summary: [],
        triage_recommendation: {
          summary_of_findings: "Safety rules detected a possible emergency. The AI assessment is unavailable right now.",
          recommended_actions_for_chw: ["1. Go to the nearest health facility now.", "2. Do not wait for further assessment."],
          key_guideline_references: [], urgency_level: u, urgency_label: `${u} (rule-based)`, traffic_light: trafficLightFor(u), urgency_source: "RULE",
          emergency_instruction: instr,
        },
        care_note_en: `Rule-based safety alert (AI unavailable). Matched: ${s.red_flags.map((f) => f.id).join(", ")}. Original text: ${text}`,
        meta: { degraded: true },
      };
    } catch { return null; }
  }

  async function processTurn(req: Request, consultation: Consultation & { patient: Patient }, input: TurnInput): Promise<TurnResult> {
    const orgId = consultation.organizationId;
    const reqId = String(req.id);
    const lang = lowerSetting(consultation.languageSetting);
    // The acting worker's cadre drives the scope-of-practice gate; null for non-CHW roles (no gating).
    const actorCadre = ((await db.user.findFirst({ where: { id: req.auth!.userId, organizationId: orgId }, select: { cadre: true } }))?.cadre ?? null) as Cadre | null;

    // 1) Idempotency (TC-CON-02)
    let userChat = await db.chat.findFirst({ where: { organizationId: orgId, consultationId: consultation.id, clientMsgId: input.clientMsgId, sender: "USER" } });
    if (userChat) {
      const sys = await db.chat.findFirst({ where: { organizationId: orgId, consultationId: consultation.id, clientMsgId: input.clientMsgId, sender: "SYSTEM" } });
      if (sys) return { userChat, systemChat: sys, replay: true };
    } else {
      try {
        userChat = await db.chat.create({
          data: {
            organizationId: orgId, consultationId: consultation.id, clientMsgId: input.clientMsgId, sender: "USER", authorId: req.auth!.userId,
            inputType: input.inputType, userMessage: input.text, manualContext: input.manualContext ?? null,
            language: consultation.languageSetting === "MIXED" ? null : toDbLang(lang),
            asrProvider: input.asrMeta?.provider, asrModel: input.asrMeta?.model, asrLatencyMs: input.asrMeta?.latencyMs ? Math.round(input.asrMeta.latencyMs) : undefined,
            asrFallbackUsed: input.asrMeta?.fallbackUsed ?? false,
          },
        });
      } catch (e) {
        if (e instanceof P.PrismaClientKnownRequestError && e.code === "P2002") {
          userChat = await db.chat.findFirstOrThrow({ where: { organizationId: orgId, consultationId: consultation.id, clientMsgId: input.clientMsgId, sender: "USER" } });
          const sys = await db.chat.findFirst({ where: { organizationId: orgId, consultationId: consultation.id, clientMsgId: input.clientMsgId, sender: "SYSTEM" } });
          if (sys) return { userChat, systemChat: sys, replay: true };
        } else throw e;
      }
    }
    d.events.emitToRoom(consultation.id, "message", { chat: userChat });

    // 2) Context (the engine is stateless)
    const history = (await buildHistory(orgId, consultation.id)).slice(0, -1); // exclude the message just stored
    const docs = await db.patientDocument.findMany({ where: { organizationId: orgId, patientId: consultation.patientId, status: "COMPLETED" }, orderBy: { uploadedAt: "desc" }, take: 5 });
    const turnReq: TurnRequest = {
      text: input.text, language_setting: lang, history, patient_context: toEngineContext(consultation.patient),
      document_snippets: toSnippets(docs, consultation.mode === "TRIAGE" ? 800 : 1000), manual_context: input.manualContext ?? null,
      cadre: actorCadre,
    };
    const started = Date.now();
    d.events.emitToRoom(consultation.id, "processing", { clientMsgId: input.clientMsgId, stage: "GENERATE" });

    // 3) Engine call + safety enforcement
    let data: Prisma.ChatCreateInput | Record<string, unknown>;
    let denorm: { urgencyLevel?: UrgencyLevel; trafficLight?: "GREEN" | "AMBER" | "RED"; urgencySource?: "LLM" | "RULE" | "BOTH"; dominantLanguage?: string | null } = {};
    let meta: { llmModel?: string; promptVersion?: string; kbVersion?: string } = {};
    let scopeInfo: { within?: boolean | null; escalateTo?: string | null } = {};
    let usage: AiUsage | undefined;                                       // NFR-14: model cost of this turn, from the engine
    // Per-organisation daily AI cap (shared across instances): a runaway client or a stolen login cannot run up the AI bill.
    // Over the cap the model is not called; a triage with a red flag still gets the deterministic rule-only answer below.
    const overCap = (await d.quota.hit(dayKey(`org-ai:${orgId}`), 86_400_000)) > d.cfg.ORG_DAILY_AI_TURNS;
    try {
      if (overCap) throw new AppError("RATE_LIMITED", "Your organisation has reached today's AI limit. Emergency safety rules still apply; try again tomorrow or contact your administrator.");
      if (consultation.mode === "TRIAGE") {
        const allText = [input.text, input.manualContext ?? "", ...history.filter((h) => h.role === "user").map((h) => h.text)].join(" . ");
        const out = await engine.triageTurn(turnReq, reqId);
        usage = out.usage;
        if (out.status === "ASKING") {
          const { usage: _u, ...asking } = out;                          // cost lives in its own columns, not in the stored message
          data = { triageData: json(asking) };
        } else {
          const result = await enforceFloor(out.result, allText, lang, reqId, ageOf(consultation.patient));
          enforceScope(result);
          const rec = result.triage_recommendation;
          scopeInfo = { within: rec.within_scope ?? null, escalateTo: rec.escalate_to_cadre ?? null };
          data = { triageData: json({ status: "COMPLETE", result }) };
          denorm = { urgencyLevel: rec.urgency_level, trafficLight: rec.traffic_light, urgencySource: rec.urgency_source, dominantLanguage: result.language };
          const m = result.meta as { models?: { recommend?: string }; promptVersion?: string; kbVersion?: string } | undefined;
          meta = { llmModel: m?.models?.recommend, promptVersion: m?.promptVersion, kbVersion: m?.kbVersion };
        }
      } else {
        const { usage: u, ...out }: ClinicalSupportResponseV1 = await engine.clinicalTurn(turnReq, reqId);
        usage = u;
        data = { clinicalData: json(out) };
        const m = out.meta as { models?: { support?: string }; promptVersion?: string; kbVersion?: string } | undefined;
        meta = { llmModel: m?.models?.support, promptVersion: m?.promptVersion, kbVersion: m?.kbVersion };
      }
    } catch (e) {
      const degraded = consultation.mode === "TRIAGE" ? await ruleOnly([input.text, input.manualContext ?? ""].join(" . "), lang, reqId, ageOf(consultation.patient)) : null;
      if (!degraded) {
        await audit(req, { action: "ai.turn.failed", organizationId: orgId, entityType: "consultation", entityId: consultation.id, metadata: { mode: consultation.mode, code: (e as AppError).code ?? "UNKNOWN" } });
        throw e;
      }
      const rec = degraded.triage_recommendation;
      data = { triageData: json({ status: "COMPLETE", result: degraded }) };
      denorm = { urgencyLevel: rec.urgency_level, trafficLight: rec.traffic_light, urgencySource: "RULE", dominantLanguage: degraded.language };
    }

    // 4) Persist the AI turn as a DRAFT
    const systemChat = await db.chat.create({
      data: {
        organizationId: orgId, consultationId: consultation.id, clientMsgId: input.clientMsgId, sender: "SYSTEM", reviewState: "DRAFT",
        ...(data as object),
        urgencyLevel: denorm.urgencyLevel, trafficLight: denorm.trafficLight, urgencySource: denorm.urgencySource,
        dominantLanguage: toDbLang(denorm.dominantLanguage ?? undefined) ?? undefined,
        llmModel: meta.llmModel, promptVersion: meta.promptVersion, kbVersion: meta.kbVersion, engineLatencyMs: Date.now() - started,
        ...(usage ? { aiInputTokens: usage.inputTokens, aiOutputTokens: usage.outputTokens, aiCostMicroUsd: Math.round(usage.costUsd * 1_000_000) } : {}),
      },
    });
    if (usage) d.metrics.aiUsage(consultation.mode === "TRIAGE" ? "chw_triage" : "clinical", usage);
    if (consultation.mode === "TRIAGE" && denorm.urgencyLevel) d.metrics.triageCompleted("chw_triage");
    await db.consultation.update({ where: { id: consultation.id, organizationId: orgId }, data: { updatedAt: new Date() } });
    await audit(req, { action: "ai.turn", organizationId: orgId, entityType: "consultation", entityId: consultation.id, metadata: { mode: consultation.mode, urgency: denorm.urgencyLevel ?? null, latencyMs: Date.now() - started, source: denorm.urgencySource ?? null, cadre: actorCadre, withinScope: scopeInfo.within ?? null, escalateTo: scopeInfo.escalateTo ?? null } });
    d.events.emitToRoom(consultation.id, "response", { chat: systemChat });
    return { userChat, systemChat, replay: false };
  }

  return { processTurn, buildHistory };
}
export type TurnService = ReturnType<typeof makeTurnService>;
void legacyUrgencyToLevel;
