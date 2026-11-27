import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { inviteAndAccept, patientBody, resetDb, signupAndLogin, startHarness, type Client, type Harness } from "./helpers";

let h: Harness;
beforeAll(async () => { h = await startHarness(); });
afterAll(async () => { await h.close(); });
beforeEach(async () => { await resetDb(h); });

async function orgWithFlag(name = "Org") {
  const admin = await signupAndLogin(h, name);
  const chw = await inviteAndAccept(h, admin.client, "CHW");
  const clin = await inviteAndAccept(h, admin.client, "CLINICIAN");
  const p = (await chw.client.post("/patients", patientBody())).json;
  const c = (await chw.client.post("/consultations", { patientId: p.id, mode: "TRIAGE" })).json;
  const t = await chw.client.post(`/consultations/${c.id}/turns`, { clientMsgId: `m-${Math.random().toString(36).slice(2, 12)}`, text: "child has fever" });
  const f = await chw.client.post(`/messages/${t.json.response.id}/flag`, { reason: "UNSAFE", note: "should refer" });
  return { admin: admin.client, chw: chw.client, clin: clin.client, flagId: f.json.id as string, messageId: t.json.response.id as string };
}

describe("review queue (FR-ADM-04)", () => {
  it("clinicians see open flags with the message excerpt and who raised them", async () => {
    const o = await orgWithFlag();
    const q = await o.clin.get("/admin/review-queue");
    expect(q.status).toBe(200);
    expect(q.json.openCount).toBe(1);
    expect(q.json.items[0]).toMatchObject({ id: o.flagId, reason: "UNSAFE", status: "OPEN", raisedBy: { name: "Test CHW" }, message: { id: o.messageId, sender: "SYSTEM", excerpt: expect.stringContaining("Fever") } });
  });

  it("CHWs and org admins cannot open the queue (it shows clinical content)", async () => {
    const o = await orgWithFlag();
    expect((await o.chw.get("/admin/review-queue")).status).toBe(403);
    expect((await o.admin.get("/admin/review-queue")).status).toBe(403);
  });

  it("resolving records who, when and why, leaves the queue, and is audited without the text", async () => {
    const o = await orgWithFlag();
    const r = await o.clin.patch(`/admin/review-queue/${o.flagId}`, { status: "RESOLVED", resolution: "Agreed; rule added to the lexicon review list" });
    expect(r.status).toBe(200);
    expect((await o.clin.get("/admin/review-queue")).json.openCount).toBe(0);
    const done = (await o.clin.get("/admin/review-queue?status=RESOLVED")).json.items[0];
    expect(done).toMatchObject({ status: "RESOLVED", resolvedBy: { name: "Test CLINICIAN" }, resolution: expect.stringContaining("Agreed") });
    const a = await h.deps.unscopedDb.auditLog.findFirst({ where: { action: "flag.resolve" } });
    expect(a?.metadata).toMatchObject({ status: "RESOLVED", reason: "UNSAFE" });
    expect(JSON.stringify(a?.metadata)).not.toContain("Agreed");
  });

  it("is tenant-scoped: another organisation's clinician gets 404 and an empty queue", async () => {
    const o = await orgWithFlag("Org A");
    const b = await orgWithFlag("Org B");
    expect((await b.clin.patch(`/admin/review-queue/${o.flagId}`, { status: "DISMISSED", resolution: "not mine" })).status).toBe(404);
    const items = (await b.clin.get("/admin/review-queue")).json.items as { id: string }[];
    expect(items.map((x) => x.id)).toEqual([b.flagId]);
  });

  it("validates the body strictly", async () => {
    const o = await orgWithFlag();
    expect((await o.clin.patch(`/admin/review-queue/${o.flagId}`, { status: "OPEN", resolution: "x" })).status).toBe(422);
    expect((await (o.clin as Client).patch(`/admin/review-queue/${o.flagId}`, { status: "RESOLVED", resolution: "ok fine", extra: 1 })).status).toBe(422);
  });
});
