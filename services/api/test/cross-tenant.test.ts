import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { inviteAndAccept, patientBody, resetDb, signupAndLogin, socketFor, once, startHarness, type Client, type Harness } from "./helpers";

/** TC-SEC-01/03/10: every id-bearing route, called by another organisation's user who HAS the right role,
 *  must answer exactly like a non-existent id (404) — no existence leak, no data. */
let h: Harness;
let A: { admin: Client; clin: Client; chw: Client; patientId: string; consultationId: string; messageId: string; documentId: string; inviteId: string; userId: string };
let B: { admin: Client; clin: Client; chw: Client };
const GHOST = "11111111-1111-4111-8111-111111111111";

beforeAll(async () => {
  h = await startHarness(); await resetDb(h);
  const a = await signupAndLogin(h, "Org A"); const b = await signupAndLogin(h, "Org B");
  const aClin = await inviteAndAccept(h, a.client, "CLINICIAN"); const aChw = await inviteAndAccept(h, a.client, "CHW");
  const bClin = await inviteAndAccept(h, b.client, "CLINICIAN"); const bChw = await inviteAndAccept(h, b.client, "CHW");
  const patientId = (await aChw.client.post("/patients", patientBody())).json.id;
  const consultationId = (await aChw.client.post("/consultations", { patientId, mode: "TRIAGE", languageSetting: "EN" })).json.id;
  const messageId = (await aChw.client.post(`/consultations/${consultationId}/turns`, { clientMsgId: "seed-msg-0001", text: "fever" })).json.response.id;
  const PDF = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(100, 1)]);
  const documentId = (await aChw.client.upload(`/patients/${patientId}/documents`, "file", PDF, "a.pdf", "application/pdf")).json.documentId;
  await h.deps.jobs.drain();
  await a.client.post("/users/invite", { email: "pending@example.test", role: "CHW" });
  const inviteId = (await a.client.get("/users/invites")).json.items[0].id;
  A = { admin: a.client, clin: aClin.client, chw: aChw.client, patientId, consultationId, messageId, documentId, inviteId, userId: aChw.user.id };
  B = { admin: b.client, clin: bClin.client, chw: bChw.client };
});
afterAll(async () => { await h.close(); });

type Case = [string, string, (id: Record<string, string>) => string, unknown?];
const CASES: Case[] = [
  ["GET", "patient", (i) => `/patients/${i.patientId}`],
  ["PATCH", "patient", (i) => `/patients/${i.patientId}`, { allergies: "x" }],
  ["GET", "patient consultations", (i) => `/patients/${i.patientId}/consultations`],
  ["GET", "patient documents", (i) => `/patients/${i.patientId}/documents`],
  ["DELETE", "document", (i) => `/documents/${i.documentId}`],
  ["GET", "consultation", (i) => `/consultations/${i.consultationId}`],
  ["GET", "consultation messages", (i) => `/consultations/${i.consultationId}/messages`],
  ["PATCH", "consultation", (i) => `/consultations/${i.consultationId}`, { title: "pwn" }],
  ["POST", "escalate", (i) => `/consultations/${i.consultationId}/escalate`],
  ["POST", "complete", (i) => `/consultations/${i.consultationId}/complete`],
  ["POST", "turn", (i) => `/consultations/${i.consultationId}/turns`, { clientMsgId: "attack-msg-01", text: "hi" }],
  ["POST", "review", (i) => `/messages/${i.messageId}/review`, { action: "ACCEPT" }],
  ["POST", "flag", (i) => `/messages/${i.messageId}/flag`, { reason: "OTHER" }],
  ["PATCH", "user", (i) => `/users/${i.userId}`, { status: "DEACTIVATED" }],
  ["DELETE", "invite", (i) => `/users/invites/${i.inviteId}`],
];

describe("cross-tenant isolation matrix", () => {
  for (const who of ["admin", "clin"] as const) {
    for (const [method, name, path, body] of CASES) {
      it(`${who} of org B → ${method} ${name} behaves like a non-existent id`, async () => {
        const c = B[who];
        const real = await c.req(method, `/api/v1${path(A as unknown as Record<string, string>)}`, body);
        const ghostIds = Object.fromEntries(Object.keys(A).map((k) => [k, GHOST]));
        const ghost = await c.req(method, `/api/v1${path(ghostIds)}`, body);
        expect(real.status).toBe(ghost.status);
        expect(real.status === 404 || real.status === 403).toBe(true);        // never 200/201/204
        if (real.status === 404) expect(real.json.error.code).toBe(ghost.json.error.code);
      });
    }
  }

  it("org B cannot create a consultation for org A's patient", async () => {
    const r = await B.clin.post("/consultations", { patientId: A.patientId, mode: "TRIAGE" });
    expect(r.status).toBe(404);
  });

  it("lists never include another organisation's rows", async () => {
    expect((await B.clin.get("/patients")).json.items).toHaveLength(0);
    expect((await B.clin.get("/consultations")).json.items).toHaveLength(0);
    expect((await B.admin.get("/users")).json.items.every((u: any) => u.id !== A.userId)).toBe(true);
    const aOrg = (await A.admin.get("/org")).json.id;
    expect((await B.admin.get("/admin/audit?limit=200")).json.items.some((x: any) => x.organizationId === aOrg)).toBe(false);
  });

  it("org A's own users still have access (control)", async () => {
    expect((await A.clin.get(`/consultations/${A.consultationId}/messages`)).status).toBe(200);
    expect((await A.chw.get(`/patients/${A.patientId}`)).status).toBe(200);
  });

  it("sockets: joining a foreign consultation is denied without leaking existence (TC-SEC-03)", async () => {
    const s = socketFor(h, B.clin); await once(s, "connect");
    const err = once<any>(s, "errorMessage");
    s.emit("join", { consultationId: A.consultationId });
    const e1 = await err;
    const err2 = once<any>(s, "errorMessage");
    s.emit("join", { consultationId: GHOST });
    const e2 = await err2;
    expect(e1.code).toBe("NOT_FOUND"); expect(e2.code).toBe("NOT_FOUND"); expect(e1.message).toBe(e2.message);
    s.close();
  });
});
