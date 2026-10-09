/** Consultation report + referral note content (FR-RPT-01/02). Pure functions over a plain model so they are unit-tested without a DB or PDF. */
import PDFDocument from "pdfkit";
import type { TriageRecommendationResponseV1, ClinicalSupportResponseV1 } from "@aidcare/contracts";

export interface ReportModel {
  org: string;
  consultation: { id: string; mode: "TRIAGE" | "CLINICAL"; status: string; startedAt: Date; language: string; title: string };
  patient: { name: string; ageYears: number; gender: string; allergies?: string | null; medications?: string | null; history?: string | null };
  author: string;
  transcript: { role: "PATIENT_OR_CHW" | "AIDCARE"; text: string; at: Date }[];
  triage: { data: TriageRecommendationResponseV1; reviewState: "DRAFT" | "REVIEWED"; at: Date } | null;
  clinical: { data: ClinicalSupportResponseV1; reviewState: "DRAFT" | "REVIEWED"; at: Date } | null;
  generatedAt: Date;
}

const fmt = (d: Date) => d.toISOString().replace("T", " ").slice(0, 16) + " UTC";
const clean = (s: string) => s.replace(/^\s*\d+[.)]\s*/, "").trim();
const DISCLAIMER = "AI-assisted draft based on the National Standing Orders. It supports, and never replaces, the judgement of a trained health worker.";

export function ageYears(dob: Date, now = new Date()): number {
  let a = now.getUTCFullYear() - dob.getUTCFullYear();
  if (now.getUTCMonth() < dob.getUTCMonth() || (now.getUTCMonth() === dob.getUTCMonth() && now.getUTCDate() < dob.getUTCDate())) a--;
  return Math.max(0, a);
}

export function referralNoteText(m: ReportModel): string {
  const L: string[] = [];
  const t = m.triage?.data; const rec = t?.triage_recommendation;
  L.push(`REFERRAL NOTE — ${m.org}`, `Date: ${fmt(m.generatedAt)}`, "");
  L.push(`Patient: ${m.patient.name}, ${m.patient.ageYears} yr, ${m.patient.gender.toLowerCase()}`, `Referred by: ${m.author}`, "");
  if (rec) {
    L.push(`URGENCY: ${rec.urgency_level} (${rec.traffic_light})`);
    if (rec.referral_label) L.push(`GO TO: ${rec.referral_label}`);
    L.push("");
    const complaint = m.transcript.filter((x) => x.role === "PATIENT_OR_CHW").map((x) => x.text).join(" ").slice(0, 700);
    L.push(`Complaint: ${complaint}`);
    const flags = (t?.red_flags ?? []).filter((f) => !f.negated).map((f) => f.id.replace("RF-", "").replaceAll("-", " ").toLowerCase());
    if (flags.length) L.push(`Warning signs: ${[...new Set(flags)].join(", ")}`);
    L.push(`Assessment: ${rec.summary_of_findings}`);
    if (rec.recommended_actions_for_chw.length) L.push("Advice given / before transfer:", ...rec.recommended_actions_for_chw.map((a, i) => `  ${i + 1}. ${clean(a)}`));
    if (rec.key_guideline_references.length) L.push(`Based on: ${rec.key_guideline_references.join("; ")}`);
  } else L.push("No triage result recorded for this consultation yet.");
  const ctx = [m.patient.allergies && `Allergies: ${m.patient.allergies}`, m.patient.medications && `Current medicines: ${m.patient.medications}`, m.patient.history && `History: ${m.patient.history}`].filter(Boolean);
  if (ctx.length) L.push("", ...(ctx as string[]));
  L.push("", `Review: ${m.triage ? (m.triage.reviewState === "REVIEWED" ? "reviewed by a clinician" : "AI draft, not yet reviewed") : "n/a"}`, DISCLAIMER, `Ref: ${m.consultation.id.slice(0, 8)}`);
  return L.join("\n");
}

const COLOURS: Record<string, string> = { GREEN: "#047857", AMBER: "#b45309", RED: "#b91c1c" };

export function reportPdf(m: ReportModel): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 48, info: { Title: `AidCare consultation report ${m.consultation.id.slice(0, 8)}`, Author: "AidCare" } });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c)); doc.on("end", () => resolve(Buffer.concat(chunks))); doc.on("error", reject);
    const h = (s: string) => { doc.moveDown(0.8).font("Helvetica-Bold").fontSize(12).fillColor("#0f172a").text(s).moveDown(0.2).font("Helvetica").fontSize(10).fillColor("#111827"); };
    const p = (s: string) => doc.text(s, { align: "left" });

    doc.font("Helvetica-Bold").fontSize(18).fillColor("#0f172a").text("AidCare — consultation report");
    doc.font("Helvetica").fontSize(10).fillColor("#475569").text(`${m.org} · generated ${fmt(m.generatedAt)} · ref ${m.consultation.id.slice(0, 8)}`);
    h("Patient and consultation");
    p(`${m.patient.name}, ${m.patient.ageYears} yr, ${m.patient.gender.toLowerCase()}`);
    p(`${m.consultation.mode === "TRIAGE" ? "CHW triage" : "Clinical support"} · started ${fmt(m.consultation.startedAt)} · language ${m.consultation.language.toLowerCase()} · status ${m.consultation.status.toLowerCase()}`);
    p(`Health worker: ${m.author}`);
    if (m.patient.allergies) p(`Allergies: ${m.patient.allergies}`);
    if (m.patient.medications) p(`Current medicines: ${m.patient.medications}`);

    const rec = m.triage?.data.triage_recommendation;
    if (m.triage && rec) {
      h("Triage result");
      doc.font("Helvetica-Bold").fontSize(13).fillColor(COLOURS[rec.traffic_light] ?? "#111827").text(`${rec.urgency_level} (${rec.traffic_light})`).fillColor("#111827").font("Helvetica").fontSize(10);
      if (rec.referral_label) p(`Go to: ${rec.referral_label}`);
      p(rec.summary_of_findings);
      const flags = m.triage.data.red_flags.filter((f) => !f.negated).map((f) => f.id.replace("RF-", "").replaceAll("-", " ").toLowerCase());
      if (flags.length) p(`Warning signs: ${[...new Set(flags)].join(", ")}`);
      if (rec.recommended_actions_for_chw.length) { doc.moveDown(0.3).font("Helvetica-Bold").text("What to do").font("Helvetica"); rec.recommended_actions_for_chw.forEach((a, i) => p(`${i + 1}. ${clean(a)}`)); }
      if (rec.key_guideline_references.length) p(`Based on: ${rec.key_guideline_references.join("; ")}`);
      else p("No matching standing order was found.");
      p(`Urgency determined by: ${rec.urgency_source === "LLM" ? "AI assessment" : rec.urgency_source === "RULE" ? "safety rules" : "AI assessment and safety rules"}`);
      p(`Review: ${m.triage.reviewState === "REVIEWED" ? "reviewed by a clinician" : "AI draft, not yet reviewed"}`);
    }
    const cs = m.clinical?.data.clinical_support_details;
    if (m.clinical && cs) {
      h("Clinical support");
      if (cs.alerts_and_flags.length) p(`Alerts: ${cs.alerts_and_flags.join("; ")}`);
      cs.potential_conditions.forEach((c) => p(`• ${c.name} — ${c.reasoning}`));
      if (cs.suggested_investigations.length) p(`Investigations: ${cs.suggested_investigations.map((i) => i.test).join(", ")}`);
      p(cs.differential_summary_for_doctor);
      p(`Review: ${m.clinical.reviewState === "REVIEWED" ? "reviewed by a clinician" : "AI draft, not yet reviewed"}`);
    }
    h("Conversation");
    for (const x of m.transcript) {
      doc.font("Helvetica-Bold").text(`${x.role === "AIDCARE" ? "AidCare" : "Health worker / patient"} · ${fmt(x.at)}`).font("Helvetica");
      p(x.text); doc.moveDown(0.3);
    }
    doc.moveDown(0.8).fontSize(8).fillColor("#64748b").text(DISCLAIMER);
    doc.end();
  });
}
