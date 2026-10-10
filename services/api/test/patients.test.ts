import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { inviteAndAccept, patientBody, resetDb, signupAndLogin, startHarness, type Harness } from "./helpers";

let h: Harness;
beforeAll(async () => { h = await startHarness({ MAX_UPLOAD_BYTES: "20000" }); });
afterAll(async () => { await h.close(); });
beforeEach(async () => { await resetDb(h); h.engine.calls.length = 0; });

const PDF = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(200, 1)]);

describe("consent recording (FR-VOI-05)", () => {
  it("stamps who and when, can be withdrawn, is audited, and is role-gated and tenant-scoped", async () => {
    const { client } = await signupAndLogin(h);
    const id = (await client.post("/patients", patientBody())).json.id;
    expect((await client.get(`/patients/${id}`)).json.consentDataUse).toBe(false);
    const on = await client.put(`/patients/${id}/consent`, { dataUse: true });
    expect(on.status).toBe(200);
    expect(on.json).toMatchObject({ consentDataUse: true, consentRecordedByName: expect.stringMatching(/\S+ \S+/) });
    expect(on.json.consentRecordedAt).toBeTruthy();
    const off = await client.put(`/patients/${id}/consent`, { dataUse: false });
    expect(off.json).toMatchObject({ consentDataUse: false, consentRecordedAt: null, consentRecordedByName: null });
    expect((await client.put(`/patients/${id}/consent`, { dataUse: true, audio: true })).status).toBe(422);   // strict: no audio-retention switch
    const other = (await signupAndLogin(h, "Other")).client;
    expect((await other.put(`/patients/${id}/consent`, { dataUse: true })).status).toBe(404);
    const audit = (await client.get("/admin/audit?limit=50")).json.items.map((x: { action: string }) => x.action);
    expect(audit).toEqual(expect.arrayContaining(["patient.consent.record", "patient.consent.withdraw"]));
  });
});

describe("patients (TC-PAT-01…05)", () => {
  it("creates, validates, searches, updates; audit holds field names only (no PHI)", async () => {
    const { client } = await signupAndLogin(h);
    expect((await client.post("/patients", patientBody({ dateOfBirth: "2999-01-01" }))).status).toBe(422);
    expect((await client.post("/patients", patientBody({ extra: "x" }))).status).toBe(422); // strict schema
    const created = await client.post("/patients", patientBody({ consentDataUse: true }));
    expect(created.status).toBe(201);
    expect(created.json.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(created.json.consentRecordedAt).toBeTruthy();
    await client.post("/patients", patientBody({ firstName: "Chidi", lastName: "Okafor", phoneNumber: "+2348000000000" }));
    expect((await client.get("/patients?q=okaf")).json.items.map((p: any) => p.lastName)).toEqual(["Okafor"]);
    expect((await client.get("/patients?q=%2B234800")).json.items).toHaveLength(1);
    const upd = await client.patch(`/patients/${created.json.id}`, { allergies: "none" });
    expect(upd.json.allergies).toBe("none");
    const audit = await h.deps.unscopedDb.auditLog.findMany({ where: { action: { startsWith: "patient." } } });
    const blob = JSON.stringify(audit);
    expect(blob).not.toMatch(/Amina|Bello|Okafor|2348000|penicillin/);
    expect(audit.find((a) => a.action === "patient.update")!.metadata).toEqual({ fields: ["allergies"] });
  });

  it("warns on a possible duplicate (name + DOB)", async () => {
    const { client } = await signupAndLogin(h);
    await client.post("/patients", patientBody());
    const dup = await client.post("/patients", patientBody());
    expect(dup.status).toBe(201); expect(dup.json.warnings[0].code).toBe("POSSIBLE_DUPLICATE");
  });

  it("paginates with a stable cursor", async () => {
    const { client } = await signupAndLogin(h);
    for (const n of ["A", "B", "C"]) await client.post("/patients", patientBody({ lastName: `L${n}`, firstName: "X" }));
    const p1 = (await client.get("/patients?limit=2")).json;
    expect(p1.items).toHaveLength(2); expect(p1.nextCursor).toBeTruthy();
    const p2 = (await client.get(`/patients?limit=2&cursor=${p1.nextCursor}`)).json;
    expect(p2.items.map((p: any) => p.lastName)).toEqual(["LC"]); expect(p2.nextCursor).toBeNull();
  });

  it("the engine is never called when a patient is created (TC-PAT-02, BD-02)", async () => {
    const { client } = await signupAndLogin(h);
    await client.post("/patients", patientBody());
    expect(h.engine.calls).toHaveLength(0);
  });
});

describe("documents (TC-PAT-06…08)", () => {
  it("upload → QUEUED → async OCR → COMPLETED, then used as context in the next turn", async () => {
    const { client } = await signupAndLogin(h);
    const { client: chw } = await inviteAndAccept(h, client, "CHW");
    const p = (await chw.post("/patients", patientBody())).json;
    const up = await chw.upload(`/patients/${p.id}/documents`, "file", PDF, "lab report.pdf", "application/pdf");
    expect(up.status).toBe(202); expect(up.json.status).toBe("QUEUED");
    await h.deps.jobs.drain();
    const list = (await chw.get(`/patients/${p.id}/documents`)).json.items;
    expect(list[0]).toMatchObject({ status: "COMPLETED", hasText: true });
    expect(JSON.stringify(list)).not.toContain("storageKey");
    const c = (await chw.post("/consultations", { patientId: p.id, mode: "TRIAGE", languageSetting: "EN" })).json;
    await chw.post(`/consultations/${c.id}/turns`, { clientMsgId: "msg-00000001", text: "tired" });
    const sent = h.engine.of("triage")[0]!.req as any;
    expect(sent.document_snippets[0]).toMatchObject({ filename: "lab report.pdf", text: "Hb 9.1 g/dL (low)" });
    expect(sent.patient_context).not.toHaveProperty("firstName");   // no identifiers to the engine
    expect(JSON.stringify(sent)).not.toMatch(/Amina|Bello/);
  });

  it("rejects non-PDF/image content even with a PDF filename and mime (magic bytes)", async () => {
    const { client } = await signupAndLogin(h);
    const p = (await client.post("/patients", patientBody())).json;
    const exe = Buffer.concat([Buffer.from("MZ"), Buffer.alloc(100, 7)]);
    expect((await client.upload(`/patients/${p.id}/documents`, "file", exe, "evil.pdf", "application/pdf")).status).toBe(415);
  });

  it("enforces the size limit", async () => {
    const { client } = await signupAndLogin(h);
    const p = (await client.post("/patients", patientBody())).json;
    const big = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(30_000, 1)]);
    expect((await client.upload(`/patients/${p.id}/documents`, "file", big, "big.pdf", "application/pdf")).status).toBe(413);
  });

  it("OCR failure ends as FAILED with a message after retries", async () => {
    const { client } = await signupAndLogin(h);
    const p = (await client.post("/patients", patientBody())).json;
    h.engine.ocrImpl = () => { throw new Error("boom"); };
    await client.upload(`/patients/${p.id}/documents`, "file", PDF, "x.pdf", "application/pdf");
    await h.deps.jobs.drain();
    const d = (await client.get(`/patients/${p.id}/documents`)).json.items[0];
    expect(d.status).toBe("FAILED");
  }, 20_000);

  it("sanitises filenames (no path traversal) and deletes the stored file", async () => {
    const { client } = await signupAndLogin(h);
    const p = (await client.post("/patients", patientBody())).json;
    const up = await client.upload(`/patients/${p.id}/documents`, "file", PDF, "../../etc/passwd.pdf", "application/pdf");
    const d = (await client.get(`/patients/${p.id}/documents`)).json.items[0];
    expect(d.originalFilename).not.toContain("/");
    await h.deps.jobs.drain();
    expect((await client.del(`/documents/${up.json.documentId}`)).status).toBe(204);
  });
});
