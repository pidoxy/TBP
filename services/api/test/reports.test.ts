import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { completeResult, inviteAndAccept, patientBody, resetDb, signupAndLogin, startHarness, type Client, type Harness } from "./helpers";
import { ageYears, referralNoteText, type ReportModel } from "../src/lib/report";

let h: Harness; let admin: Client, chw: Client, other: Client, patientId: string, cid: string;
beforeAll(async () => { h = await startHarness(); });
afterAll(async () => { await h.close(); });
beforeEach(async () => {
  await resetDb(h);
  h.engine.triage = (r) => { const x = completeResult(r.text, "URGENT"); (x as any).result.triage_recommendation.referral_level = "DISTRICT_HOSPITAL"; (x as any).result.triage_recommendation.referral_label = "Secondary facility / district or general hospital"; return x; };
  admin = (await signupAndLogin(h)).client;
  chw = (await inviteAndAccept(h, admin, "CHW")).client;
  other = (await inviteAndAccept(h, admin, "CHW")).client;
  patientId = (await chw.post("/patients", patientBody())).json.id;
  cid = (await chw.post("/consultations", { patientId, mode: "TRIAGE", languageSetting: "EN" })).json.id;
  await chw.post(`/consultations/${cid}/turns`, { clientMsgId: "msg-report-0001", text: "my child has fever and is breathing fast", inputType: "TEXT" });
});

describe("reports (FR-RPT-01/02)", () => {
  it("referral note is plain text with urgency and destination, and is audited", async () => {
    const r = await chw.get(`/consultations/${cid}/referral-note`);
    expect(r.status).toBe(200); expect(r.headers.get("content-type")).toMatch(/text\/plain/);
    expect(r.text.split("\n")[0]).toBe("🔴 *ACT NOW · URGENT*"); expect(r.text).toMatch(/\*Go to: General or district hospital\*/); expect(r.text).toMatch(/\*ALLERGY: penicillin\*/);
    expect(r.text).toMatch(/AI draft, not reviewed/); expect(r.text.length).toBeLessThan(900);
    const audit = await admin.get("/admin/audit?action=report.referral_note");
    expect(JSON.stringify(audit.json)).toContain("report.referral_note");
  });
  it("PDF report is a real PDF, no-store", async () => {
    const r = await chw.get(`/consultations/${cid}/report.pdf`);
    expect(r.status).toBe(200); expect(r.headers.get("content-type")).toBe("application/pdf"); expect(r.headers.get("cache-control")).toBe("no-store");
    expect(r.text.startsWith("%PDF")).toBe(true);
  });
  it("another CHW cannot read it (404, not 403); org admin has no message access", async () => {
    expect((await other.get(`/consultations/${cid}/report.pdf`)).status).toBe(404);
    expect((await other.get(`/consultations/${cid}/referral-note`)).status).toBe(404);
    expect((await admin.get(`/consultations/${cid}/report.pdf`)).status).toBe(403);
  });
  it("requires login", async () => {
    const anon = new (chw.constructor as any)(chw.base);
    expect((await anon.get(`/consultations/${cid}/report.pdf`)).status).toBe(401);
  });
});

describe("referral note content", () => {
  const base = (): ReportModel => ({
    org: "Org", generatedAt: new Date("2026-10-09T10:00:00Z"),
    consultation: { id: "12345678-aaaa", mode: "TRIAGE", status: "ACTIVE", startedAt: new Date(), language: "EN", title: "t" },
    patient: { name: "A B", ageYears: 3, gender: "FEMALE" }, author: "C D", transcript: [], triage: null, clinical: null,
  });
  it("says so when there is no result", () => { expect(referralNoteText(base())).toMatch(/No triage result recorded/); });
  it("stays under 900 characters even for a very long complaint, and keeps the allergy line", async () => {
    const { completeResult } = await import("./helpers");
    const x = (completeResult("x", "URGENT") as any).result; x.triage_recommendation.referral_level = "DISTRICT_HOSPITAL";
    const m = { ...base(), patient: { name: "A B", ageYears: 3, gender: "FEMALE", allergies: "penicillin" }, transcript: [{ role: "PATIENT_OR_CHW" as const, text: "pain ".repeat(400), at: new Date() }], triage: { data: x, reviewState: "DRAFT" as const, at: new Date() } };
    const note = referralNoteText(m); expect(note.length).toBeLessThanOrEqual(900); expect(note).toContain("*ALLERGY: penicillin*"); expect(note.split("\n")[0]).toMatch(/^🔴/);
  });
  it("uses the right dot per level and no destination for lower urgency", async () => {
    const { completeResult } = await import("./helpers");
    for (const [u, dot] of [["REFER", "🟡"], ["MONITOR", "🟢"], ["ROUTINE", "🟢"]] as const) {
      const x = (completeResult("x", u) as any).result; x.triage_recommendation.referral_level = u === "REFER" ? "LOCAL_CLINIC" : "HOME";
      const note = referralNoteText({ ...base(), triage: { data: x, reviewState: "DRAFT", at: new Date() } });
      expect(note.startsWith(dot)).toBe(true); expect(note.includes("Go to:")).toBe(u === "REFER");
    }
  });
  it("PDF embeds a font that covers Yorùbá/Igbo/Hausa letters", async () => {
    const { reportPdf } = await import("../src/lib/report"); const { execFileSync } = await import("node:child_process"); const { writeFileSync, mkdtempSync } = await import("node:fs"); const { tmpdir } = await import("node:os"); const { join } = await import("node:path");
    const pdf = await reportPdf({ ...base(), transcript: [{ role: "PATIENT_OR_CHW", text: "Ọmọ mi ń ṣàìsàn, ụlọ ọgwụ, ɓ ɗ ƙ", at: new Date() }] });
    expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
    const dir = mkdtempSync(join(tmpdir(), "pdf-")); writeFileSync(join(dir, "r.pdf"), pdf);
    let text = ""; try { text = execFileSync("pdftotext", [join(dir, "r.pdf"), "-"]).toString(); } catch { return; } // poppler not installed: skip the content check
    expect(text).toContain("Ọmọ mi ń ṣàìsàn"); expect(text).toContain("ụlọ ọgwụ"); expect(text).toContain("ɓ ɗ ƙ");
  });
  it("ageYears handles birthdays", () => {
    expect(ageYears(new Date("2021-03-04"), new Date("2026-03-03"))).toBe(4);
    expect(ageYears(new Date("2021-03-04"), new Date("2026-03-04"))).toBe(5);
  });
});
