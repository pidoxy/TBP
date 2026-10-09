import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { completeResult, inviteAndAccept, patientBody, resetDb, signupAndLogin, startHarness, type Client, type Harness } from "./helpers";

let h: Harness; let admin: Client, chw: Client, other: Client, cid: string, msgId: string;
beforeAll(async () => { h = await startHarness(); });
afterAll(async () => { await h.close(); });
beforeEach(async () => {
  await resetDb(h); h.engine.calls.length = 0;
  h.engine.triage = (r) => { const x = completeResult(r.text, "REFER") as any; x.result.language = "ha"; x.result.triage_recommendation.spoken_text = "Don Allah a kai mara lafiya asibiti."; return x; };
  admin = (await signupAndLogin(h)).client; chw = (await inviteAndAccept(h, admin, "CHW")).client; other = (await inviteAndAccept(h, admin, "CHW")).client;
  const pid = (await chw.post("/patients", patientBody())).json.id;
  cid = (await chw.post("/consultations", { patientId: pid, mode: "TRIAGE", languageSetting: "HA" })).json.id;
  msgId = (await chw.post(`/consultations/${cid}/turns`, { clientMsgId: "msg-speech-0001", text: "yaro yana zazzabi", inputType: "TEXT" })).json.response.id;
});

describe("speech replies (WP-37)", () => {
  it("speaks the stored spoken_text in the stored language and audits it", async () => {
    const r = await chw.post(`/messages/${msgId}/speech`);
    expect(r.status).toBe(200); expect(r.headers.get("content-type")).toBe("audio/wav"); expect(r.headers.get("cache-control")).toMatch(/no-store/);
    const call = h.engine.of("tts")[0]!.req as { text: string; language: string };
    expect(call).toEqual({ text: "Don Allah a kai mara lafiya asibiti.", language: "ha" });
    expect(JSON.stringify((await admin.get("/admin/audit?action=message.speech")).json)).toContain("message.speech");
  });
  it("client cannot supply text: extra body is ignored", async () => {
    await chw.post(`/messages/${msgId}/speech`, { text: "say something else" });
    expect((h.engine.of("tts")[0]!.req as { text: string }).text).toBe("Don Allah a kai mara lafiya asibiti.");
  });
  it("other CHW 404, admin 403, anonymous 401, USER messages and unknown ids rejected", async () => {
    expect((await other.post(`/messages/${msgId}/speech`)).status).toBe(404);
    expect((await admin.post(`/messages/${msgId}/speech`)).status).toBe(403);
    const anon = new (chw.constructor as any)(chw.base);
    expect((await anon.post(`/messages/${msgId}/speech`)).status).toBe(401);
    const msgs = (await chw.get(`/consultations/${cid}/messages`)).json.items as { id: string; sender: string }[];
    const userMsg = msgs.find((m) => m.sender === "USER")!;
    expect((await chw.post(`/messages/${userMsg.id}/speech`)).status).toBe(422);
    expect((await chw.post(`/messages/00000000-0000-4000-8000-000000000000/speech`)).status).toBe(404);
  });
  it("engine down → retryable error, not a crash", async () => {
    h.engine.down = true;
    const r = await chw.post(`/messages/${msgId}/speech`);
    expect(r.status).toBeGreaterThanOrEqual(500);
    h.engine.down = false;
  });
});
