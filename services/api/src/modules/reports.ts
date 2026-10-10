import { Router } from "express";
import { z } from "zod";
import type { ClinicalSupportResponseV1, TriageRecommendationResponseV1 } from "@aidcare/contracts";
import type { Deps } from "../deps";
import { asyncHandler } from "../lib/errors";
import { validate } from "../lib/validate";
import { ageYears, referralNoteText, reportPdf, type ReportModel } from "../lib/report";
import { loadConsultation } from "./consultations";

export function reportRoutes(d: Deps): Router {
  const r = Router();
  const { db, mw, audit } = d;
  const idParam = z.object({ id: z.string().uuid() });

  async function model(req: Parameters<typeof loadConsultation>[1], id: string): Promise<ReportModel> {
    const c = await loadConsultation(d, req, id, { messages: true });
    const org = await db.organization.findFirst({ where: { id: c.organizationId } });
    const author = c.consultantId ? await db.user.findFirst({ where: { id: c.consultantId, organizationId: c.organizationId } }) : null;
    const rows = await db.chat.findMany({ where: { organizationId: c.organizationId, consultationId: c.id }, orderBy: { createdAt: "asc" }, take: 500 });
    const sys = rows.filter((x) => x.sender === "SYSTEM");
    type TD = { status?: string; next_question?: string; result?: TriageRecommendationResponseV1; triage_recommendation?: unknown };
    const unwrap = (x: (typeof rows)[number]): TriageRecommendationResponseV1 | null => { const t = x.triageData as TD | null; return (t?.result ?? (t?.triage_recommendation ? (t as unknown as TriageRecommendationResponseV1) : null)) ?? null; };
    const lastTriage = [...sys].reverse().find((x) => unwrap(x));
    const lastClin = [...sys].reverse().find((x) => x.clinicalData);
    const text = (x: (typeof rows)[number]) => {
      if (x.sender !== "SYSTEM") return x.userMessage ?? "";
      const t = x.triageData as TD | null; if (t?.next_question) return t.next_question;
      const res = unwrap(x); if (res) return res.triage_recommendation.summary_of_findings;
      const cd = x.clinicalData as { clinical_support_details?: { differential_summary_for_doctor?: string } } | null;
      return cd?.clinical_support_details?.differential_summary_for_doctor ?? "";
    };
    return {
      org: org?.name ?? "AidCare", generatedAt: new Date(),
      consultation: { id: c.id, mode: c.mode, status: c.status, startedAt: c.startedAt, language: c.languageSetting, title: c.title },
      patient: { name: `${c.patient.firstName} ${c.patient.lastName}`, ageYears: ageYears(c.patient.dateOfBirth), gender: c.patient.gender, allergies: c.patient.allergies, medications: c.patient.currentMedications, history: c.patient.medicalHistory },
      author: author ? `${author.firstName} ${author.lastName}` : "—",
      transcript: rows.map((x) => ({ role: x.sender === "SYSTEM" ? "AIDCARE" as const : "PATIENT_OR_CHW" as const, text: text(x), at: x.createdAt, voice: x.inputType === "VOICE" })).filter((x) => x.text),
      triage: lastTriage ? { data: unwrap(lastTriage)!, reviewState: lastTriage.reviewState, at: lastTriage.createdAt } : null,
      clinical: lastClin ? { data: lastClin.clinicalData as unknown as ClinicalSupportResponseV1, reviewState: lastClin.reviewState, at: lastClin.createdAt } : null,
    };
  }

  r.get("/consultations/:id/referral-note", mw.authenticate, mw.requirePerm("reports.generate"), validate({ params: idParam }), asyncHandler(async (req, res) => {
    const m = await model(req, req.params.id as string);
    await audit(req, { action: "report.referral_note", entityType: "consultation", entityId: m.consultation.id });
    res.type("text/plain; charset=utf-8").set("Cache-Control", "no-store").send(referralNoteText(m));
  }));

  r.get("/consultations/:id/report.pdf", mw.authenticate, mw.requirePerm("reports.generate"), validate({ params: idParam }), asyncHandler(async (req, res) => {
    const m = await model(req, req.params.id as string);
    const pdf = await reportPdf(m);
    await audit(req, { action: "report.pdf", entityType: "consultation", entityId: m.consultation.id });
    res.set({ "Content-Type": "application/pdf", "Cache-Control": "no-store", "Content-Disposition": `attachment; filename="aidcare-report-${m.consultation.id.slice(0, 8)}.pdf"` }).send(pdf);
  }));
  return r;
}
