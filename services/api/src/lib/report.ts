/** Consultation report + referral note content (FR-RPT-01/02), per the v2 print design. Pure functions over a plain model so they are unit-tested
 *  without a DB. Urgency is a shape and a word on paper — colour is extra — so photocopies and greyscale prints stay readable. */
import { existsSync } from "node:fs";
import { join } from "node:path";
import PDFDocument from "pdfkit";
import type { ClinicalSupportResponseV1, TriageRecommendationResponseV1 } from "@aidcare/contracts";

export interface ReportModel {
  org: string;
  consultation: { id: string; mode: "TRIAGE" | "CLINICAL"; status: string; startedAt: Date; language: string; title: string };
  patient: { name: string; ageYears: number; gender: string; allergies?: string | null; medications?: string | null; history?: string | null };
  author: string;
  transcript: { role: "PATIENT_OR_CHW" | "AIDCARE"; text: string; at: Date; voice?: boolean }[];
  triage: { data: TriageRecommendationResponseV1; reviewState: "DRAFT" | "REVIEWED"; at: Date } | null;
  clinical: { data: ClinicalSupportResponseV1; reviewState: "DRAFT" | "REVIEWED"; at: Date } | null;
  generatedAt: Date;
}

const utc = (d: Date) => d.toISOString().replace("T", " ").slice(0, 16) + " UTC";
const dayUtc = (d: Date) => `${d.getUTCDate()} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getUTCMonth()]} ${d.getUTCFullYear()}, ${d.toISOString().slice(11, 16)} UTC`;
const clean = (s: string) => s.replace(/^\s*\d+[.)]\s*/, "").trim();
const DISCLAIMER = "AI-assisted draft based on the National Standing Orders. It supports, and never replaces, the judgement of a trained health worker. No diagnosis is stated.";
const DEST: Record<string, string> = { HOME: "Care at home", LOCAL_CLINIC: "Primary health centre", DISTRICT_HOSPITAL: "General or district hospital", SPECIALISED_FACILITY: "Specialist hospital" };
const dest = (level?: string, fallback?: string) => (level ? DEST[level] : undefined) ?? fallback ?? "";
type Level = "ACT" | "REFER" | "OK";
const levelOf = (u: string): Level => (u === "URGENT" || u === "EMERGENCY" ? "ACT" : u === "REFER" ? "REFER" : "OK");
const wordOf = (u: string) => (u === "URGENT" || u === "EMERGENCY" ? `ACT NOW · ${u}` : u === "REFER" ? "REFER · SEE A HEALTH WORKER SOON" : `${u} · LOWER URGENCY`);
const EMOJI: Record<Level, string> = { ACT: "🔴", REFER: "🟡", OK: "🟢" };
const flagNames = (t?: TriageRecommendationResponseV1) => [...new Set((t?.red_flags ?? []).filter((f) => !f.negated).map((f) => f.id.replace("RF-", "").replaceAll("-", " ").toLowerCase()))];

export function ageYears(dob: Date, now = new Date()): number {
  let a = now.getUTCFullYear() - dob.getUTCFullYear();
  if (now.getUTCMonth() < dob.getUTCMonth() || (now.getUTCMonth() === dob.getUTCMonth() && now.getUTCDate() < dob.getUTCDate())) a--;
  return Math.max(0, a);
}

/** WhatsApp-pasteable referral note: bold/italic markers only, no tables, under 900 characters. Line 1 = urgency word with a colour dot as a redundant cue. */
export function referralNoteText(m: ReportModel): string {
  const t = m.triage?.data; const rec = t?.triage_recommendation;
  if (!rec) return `*Referral note*\n*Patient:* ${m.patient.name}, ${m.patient.ageYears} yr\nNo triage result recorded for this consultation yet.\nFrom: ${m.author}, ${m.org}\n${dayUtc(m.generatedAt)} · ref ${m.consultation.id.slice(0, 8)}`;
  const lvl = levelOf(rec.urgency_level); const said = m.transcript.filter((x) => x.role === "PATIENT_OR_CHW").map((x) => x.text).join(" ");
  const flags = flagNames(t); const steps = rec.recommended_actions_for_chw.slice(0, 3).map(clean);
  const sex = m.patient.gender === "FEMALE" ? "F" : m.patient.gender === "MALE" ? "M" : "—";
  const build = (saidMax: number) => [
    `${EMOJI[lvl]} *${wordOf(rec.urgency_level)}*`,
    ...(lvl !== "OK" && (rec.referral_level || rec.referral_label) ? [`*Go to: ${dest(rec.referral_level, rec.referral_label)}*`] : []),
    `*Patient:* ${m.patient.name}, ${m.patient.ageYears} yr, ${sex}`,
    ...(m.patient.allergies ? [`*ALLERGY: ${m.patient.allergies}*`] : []),
    `*Said:* ${said.length > saidMax ? `${said.slice(0, saidMax - 1)}…` : said}`,
    ...(flags.length ? [`*Warning signs:* ${flags.join(", ")}`] : []),
    ...(steps.length ? ["*Before transfer:*", ...steps.map((s, i) => `${i + 1}. ${s}`)] : []),
    ...(rec.key_guideline_references.length ? [`Source: ${rec.key_guideline_references[0]}`] : []),
    `From: ${m.author}, ${m.org}`,
    `${dayUtc(m.generatedAt)} · ref ${m.consultation.id.slice(0, 8)}`,
    `_${m.triage?.reviewState === "REVIEWED" ? "Reviewed by a clinician." : "AI draft, not reviewed."} Supports, never replaces, a health worker's judgement._`,
  ].join("\n");
  let out = build(220); if (out.length > 900) out = build(120); if (out.length > 900) out = build(60);
  return out;
}

/** Fonts live in services/api/assets/fonts. Source layout (src/lib) and the bundle (dist/) are both one or two levels below it. */
function fonts() {
  const dir = [join(__dirname, "../assets/fonts"), join(__dirname, "../../assets/fonts")].find((d) => existsSync(join(d, "NotoSans_400Regular.ttf")));
  if (!dir) throw new Error("PDF fonts not found (services/api/assets/fonts)");
  return { regular: join(dir, "NotoSans_400Regular.ttf"), semi: join(dir, "NotoSans_600SemiBold.ttf"), bold: join(dir, "NotoSans_700Bold.ttf") };
}

const INK = "#232136", MUTED = "#5C5B6E", LINE = "#D9D8E4", BRAND = "#065F46", ACT = "#B42318", REFER = "#F0B429", OK = "#14532D";

export function reportPdf(m: ReportModel): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const F = fonts();
    const doc = new PDFDocument({ size: "A4", margin: 40, bufferPages: true, info: { Title: `AidCare consultation report ${m.consultation.id.slice(0, 8)}`, Author: "AidCare" } });
    doc.registerFont("R", F.regular); doc.registerFont("S", F.semi); doc.registerFont("B", F.bold);
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c)); doc.on("end", () => resolve(Buffer.concat(chunks))); doc.on("error", reject);
    const L = 40, W = doc.page.width - 80;
    const ref = m.consultation.id.slice(0, 8);
    const label = (s: string, x: number, y: number, w: number) => doc.font("B").fontSize(8).fillColor(MUTED).text(s, x, y, { width: w, characterSpacing: 0.6 });
    const room = (h: number) => { if (doc.y + h > doc.page.height - 70) doc.addPage(); };
    const h2 = (s: string) => { room(40); doc.moveDown(0.7); label(s.toUpperCase(), L, doc.y, W); doc.moveDown(0.15); doc.font("R").fontSize(10.5).fillColor(INK); };

    // Header
    doc.roundedRect(L, 40, 28, 28, 6).fill(BRAND); doc.font("B").fontSize(16).fillColor("#FFFFFF").text("A", L, 46, { width: 28, align: "center" });
    doc.font("B").fontSize(19).fillColor(INK).text("Consultation report", L + 40, 40); doc.font("R").fontSize(9.5).fillColor(MUTED).text(m.org, L + 40, 62);
    doc.font("R").fontSize(8.5).fillColor(MUTED).text(`Ref ${ref}\nGenerated ${utc(m.generatedAt)}`, L, 42, { width: W, align: "right" });
    doc.moveTo(L, 84).lineTo(L + W, 84).lineWidth(1).strokeColor(LINE).stroke();

    // Info grid
    const colW = W / 4; let y = 94;
    const cells: [string, string, string, string?][] = [
      ["PATIENT", m.patient.name, `${m.patient.ageYears} y · ${m.patient.gender.charAt(0)}${m.patient.gender.slice(1).toLowerCase()}`],
      ["HEALTH WORKER", m.author, ""],
      ["CONSULTATION", m.consultation.mode === "TRIAGE" ? "CHW triage" : "Clinical support", `Started ${utc(m.consultation.startedAt).slice(11)} · ${m.consultation.language.toLowerCase()}`],
      ["ALLERGY", m.patient.allergies || "None recorded", "", m.patient.allergies ? ACT : undefined],
    ];
    cells.forEach(([k, v, sub, colour], i) => { const x = L + i * colW; label(k, x, y, colW - 8); doc.font("B").fontSize(11.5).fillColor(colour ?? INK).text(v, x, y + 12, { width: colW - 8 }); if (sub) doc.font("R").fontSize(9).fillColor(MUTED).text(sub, x, doc.y, { width: colW - 8 }); });
    doc.y = y + 52;

    // Urgency
    const t = m.triage?.data; const rec = t?.triage_recommendation;
    if (m.triage && rec) {
      const lvl = levelOf(rec.urgency_level); const top = doc.y + 6; const h = 46;
      const fill = lvl === "ACT" ? ACT : lvl === "REFER" ? REFER : "#E2F3E8"; const on = lvl === "ACT" ? "#FFFFFF" : lvl === "REFER" ? "#2B1D00" : OK;
      doc.roundedRect(L, top, W, h, 8).fill(fill);
      if (lvl === "OK") doc.roundedRect(L, top, W, h, 8).lineWidth(1.5).strokeColor("#1E7A4C").stroke();
      const cx = L + 28, cy = top + h / 2; doc.fillColor(on).strokeColor(on).lineWidth(2);
      if (lvl === "ACT") { const r = 13, k = r * 0.41; doc.polygon([cx - k, cy - r], [cx + k, cy - r], [cx + r, cy - k], [cx + r, cy + k], [cx + k, cy + r], [cx - k, cy + r], [cx - r, cy + k], [cx - r, cy - k]).fill(on); doc.font("B").fontSize(15).fillColor(fill).text("!", cx - 8, cy - 9, { width: 16, align: "center" }); }
      else if (lvl === "REFER") { doc.polygon([cx, cy - 13], [cx + 14, cy + 11], [cx - 14, cy + 11]).fill(on); doc.font("B").fontSize(14).fillColor(fill).text("!", cx - 8, cy - 7, { width: 16, align: "center" }); }
      else { doc.circle(cx, cy, 13).lineWidth(2).stroke(on); doc.moveTo(cx - 6, cy).lineTo(cx - 1.5, cy + 5).lineTo(cx + 7, cy - 5).lineWidth(2.4).stroke(on); }
      doc.font("B").fontSize(15).fillColor(on).text(wordOf(rec.urgency_level), L + 54, top + 9, { width: W - 190 });
      doc.font("R").fontSize(9).fillColor(on).text(lvl === "ACT" ? "Highest level · transfer without delay" : lvl === "REFER" ? "See a health worker soon" : "Lower urgency", L + 54, top + 28, { width: W - 190 });
      doc.roundedRect(L + W - 128, top + 11, 118, 24, 12).dash(2, { space: 2 }).lineWidth(1.2).strokeColor(on).stroke().undash();
      doc.font("S").fontSize(8).fillColor(on).text(m.triage.reviewState === "REVIEWED" ? "Reviewed by a clinician" : "AI draft, not yet reviewed", L + W - 128, top + 19.5, { width: 118, align: "center" });
      doc.y = top + h + 8; doc.fillColor(INK);

      const destName = dest(rec.referral_level, rec.referral_label);
      if (lvl !== "OK" && destName) { label("GO TO", L, doc.y, W); doc.font("B").fontSize(13).fillColor(INK).text(destName, L, doc.y + 2, { width: W }); }
      if (rec.emergency_instruction) { h2("Official guidance (fixed text)"); doc.rect(L, doc.y - 2, W, 0).stroke(); doc.font("B").fontSize(10.5).text(rec.emergency_instruction, L, doc.y, { width: W }); }
      h2("Reported"); doc.text(rec.summary_of_findings, L, doc.y, { width: W });
      const flags = flagNames(t); if (flags.length) { h2("Warning signs"); doc.text(flags.join(", "), L, doc.y, { width: W }); }
      if (rec.recommended_actions_for_chw.length) { h2("What to do"); rec.recommended_actions_for_chw.forEach((a, i) => { room(20); const yy = doc.y; doc.font("B").fontSize(10.5).fillColor(BRAND).text(`${i + 1}.`, L, yy, { width: 18 }); doc.font("R").fillColor(INK).text(clean(a), L + 20, yy, { width: W - 20 }); doc.moveDown(0.15); }); }
      h2("Based on"); doc.text(rec.key_guideline_references.length ? rec.key_guideline_references.join("; ") : "No matching standing order was found.", L, doc.y, { width: W });
      h2("Urgency set by"); doc.text(rec.urgency_source === "LLM" ? "AI assessment" : rec.urgency_source === "RULE" ? "Safety rules (they raised the level)" : "AI assessment and safety rules", L, doc.y, { width: W });
      h2("Review"); doc.text(m.triage.reviewState === "REVIEWED" ? "Reviewed by a clinician" : "AI draft, not yet reviewed by a clinician", L, doc.y, { width: W });
    }
    const cs = m.clinical?.data.clinical_support_details;
    if (m.clinical && cs) {
      h2("Clinical support (AI draft)"); const rule = m.clinical.data.rule_alerts ?? [];
      if (rule.length) doc.font("B").text(`Safety alerts: ${rule.join("; ")}`, L, doc.y, { width: W }).font("R");
      if (cs.alerts_and_flags.length) doc.text(`AI notes (check before acting): ${cs.alerts_and_flags.join("; ")}`, L, doc.y, { width: W });
      cs.potential_conditions.forEach((c) => { room(24); doc.text(`• ${c.name} — ${c.reasoning}`, L, doc.y, { width: W }); });
      if (cs.suggested_investigations.length) doc.text(`Investigations: ${cs.suggested_investigations.map((i) => i.test).join(", ")}`, L, doc.y, { width: W });
      doc.text(cs.differential_summary_for_doctor, L, doc.y, { width: W });
      doc.text(`Review: ${m.clinical.reviewState === "REVIEWED" ? "reviewed by a clinician" : "AI draft, not yet reviewed"}`, L, doc.y, { width: W });
    }

    h2("Conversation");
    for (const x of m.transcript) {
      room(36); doc.font("B").fontSize(9).fillColor(MUTED).text(`${x.role === "AIDCARE" ? "AidCare" : "Health worker"}   ${utc(x.at).slice(11)}${x.voice ? " · voice" : ""}`, L, doc.y, { width: W });
      doc.font("R").fontSize(10).fillColor(INK).text(x.text, L, doc.y, { width: W }); doc.moveDown(0.35);
    }

    // Footer + page numbers on every page
    const pages = doc.bufferedPageRange();
    for (let i = 0; i < pages.count; i++) {
      doc.switchToPage(i); doc.page.margins.bottom = 0; const fy = doc.page.height - 56;   // no bottom margin, or pdfkit starts a new page for footer text
      doc.moveTo(L, fy - 6).lineTo(L + W, fy - 6).lineWidth(0.8).strokeColor(LINE).stroke();
      doc.font("R").fontSize(7.5).fillColor(MUTED).text(DISCLAIMER, L, fy, { width: W - 130 });
      doc.font("R").fontSize(7.5).fillColor(MUTED).text(`aidcare · ${ref} · page ${i + 1} of ${pages.count}`, L + W - 120, fy, { width: 120, align: "right" });
    }
    doc.end();
  });
}
