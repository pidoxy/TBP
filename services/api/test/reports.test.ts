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
    expect(r.text).toMatch(/REFERRAL NOTE/); expect(r.text).toMatch(/URGENCY: URGENT/); expect(r.text).toMatch(/GO TO: Secondary facility/);
    expect(r.text).toMatch(/AI draft, not yet reviewed/);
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
  it("ageYears handles birthdays", () => {
    expect(ageYears(new Date("2021-03-04"), new Date("2026-03-03"))).toBe(4);
    expect(ageYears(new Date("2021-03-04"), new Date("2026-03-04"))).toBe(5);
  });
});
