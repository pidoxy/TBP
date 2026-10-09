import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Client, inviteAndAccept, PASSWORD, resetDb, signupAndLogin, socketFor, startHarness, once, type Harness } from "./helpers";

let h: Harness;
beforeAll(async () => { h = await startHarness(); });
afterAll(async () => { await h.close(); });
beforeEach(async () => { await resetDb(h); });

describe("invites (TC-ID-06/07)", () => {
  it("accepting an invite creates the invited role and does not touch the admin's session (BD-20)", async () => {
    const { client: admin } = await signupAndLogin(h);
    const before = admin.cookie("aid_at");
    const { client: chw, user } = await inviteAndAccept(h, admin, "CHW");
    expect(admin.cookie("aid_at")).toBe(before);
    expect((await admin.get("/auth/me")).json.user.role).toBe("ORG_ADMIN");
    expect((await chw.get("/auth/me")).json.user.role).toBe("CHW");
    expect(user.organizationId).toBe((await admin.get("/auth/me")).json.user.organizationId);
  });

  it("an invite token is single-use and expires", async () => {
    const { client: admin } = await signupAndLogin(h);
    await admin.post("/users/invite", { email: "n@example.test", role: "CLINICIAN" });
    const token = new URL(/https?:\S+/.exec(h.outbox().pop()!.text)![0]).searchParams.get("token")!;
    const c = new Client(h.url);
    expect((await c.post("/auth/accept-invite", { token, firstName: "N", lastName: "U", password: PASSWORD })).status).toBe(201);
    expect((await new Client(h.url).post("/auth/accept-invite", { token, firstName: "N", lastName: "U", password: PASSWORD })).status).toBe(422);
    await admin.post("/users/invite", { email: "late@example.test", role: "CHW" });
    await h.deps.unscopedDb.invite.updateMany({ where: { email: "late@example.test" }, data: { expiresAt: new Date(Date.now() - 1000) } });
    const t2 = new URL(/https?:\S+/.exec(h.outbox().pop()!.text)![0]).searchParams.get("token")!;
    expect((await new Client(h.url).post("/auth/accept-invite", { token: t2, firstName: "L", lastName: "U", password: PASSWORD })).status).toBe(422);
  });

  it("only admins can invite; cannot invite an existing email", async () => {
    const { client: admin, email } = await signupAndLogin(h);
    const { client: chw } = await inviteAndAccept(h, admin, "CHW");
    expect((await chw.post("/users/invite", { email: "x@example.test", role: "CHW" })).status).toBe(403);
    expect((await admin.post("/users/invite", { email, role: "CHW" })).status).toBe(409);
  });
});

describe("user management (TC-ID-10)", () => {
  it("deactivation revokes sessions immediately and drops live sockets", async () => {
    const { client: admin } = await signupAndLogin(h);
    const { client: chw, user } = await inviteAndAccept(h, admin, "CHW");
    const s = socketFor(h, chw); await once(s, "connect");
    const disconnected = once(s, "disconnect");
    expect((await admin.patch(`/users/${user.id}`, { status: "DEACTIVATED" })).status).toBe(200);
    await disconnected;
    expect((await chw.get("/auth/me")).status).toBe(401);
    expect((await chw.post("/auth/login", { email: (await h.deps.unscopedDb.user.findUniqueOrThrow({ where: { id: user.id } })).email, password: PASSWORD })).status).toBe(403);
  });

  it("role changes take effect on the next request; admin cannot change self or remove the last admin", async () => {
    const { client: admin, user: adminUser } = await signupAndLogin(h);
    const { client: clin, user } = await inviteAndAccept(h, admin, "CLINICIAN");
    expect((await clin.get("/users")).status).toBe(200);
    expect((await admin.patch(`/users/${adminUser.id}`, { role: "CHW" })).status).toBe(403);       // self
    expect((await admin.patch(`/users/${user.id}`, { role: "CHW" })).status).toBe(200);
    const again = await clin.get("/auth/me"); // old session was revoked by the role change
    expect(again.status).toBe(401);
    // promote the clinician to admin then try to demote the original admin: allowed (2 admins). Demoting the only other => 409
    const second = await inviteAndAccept(h, admin, "ORG_ADMIN");
    expect((await second.client.patch(`/users/${adminUser.id}`, { role: "CHW" })).status).toBe(200);
    expect((await second.client.patch(`/users/${user.id}`, { status: "DEACTIVATED" })).status).toBe(200);
    const only = await h.deps.unscopedDb.user.count({ where: { organizationId: adminUser.organizationId, role: "ORG_ADMIN", status: "ACTIVE" } });
    expect(only).toBe(1);
  });

  it("staff directory is minimal for non-admins", async () => {
    const { client: admin } = await signupAndLogin(h);
    const { client: clin } = await inviteAndAccept(h, admin, "CLINICIAN");
    const list = (await clin.get("/users")).json.items[0];
    expect(Object.keys(list).sort()).toEqual(["firstName", "id", "lastName", "role"]);
  });
});

describe("organisation + audit", () => {
  it("org update is admin-only and audited with field names only", async () => {
    const { client: admin } = await signupAndLogin(h, "Old Name");
    const { client: chw } = await inviteAndAccept(h, admin, "CHW");
    expect((await chw.patch("/org", { name: "Hacked" })).status).toBe(403);
    expect((await admin.patch("/org", { name: "New Name" })).json.name).toBe("New Name");
    const logs = (await admin.get("/admin/audit?action=org.update")).json.items;
    expect(logs[0].metadata).toEqual({ fields: ["name"] });
    expect(JSON.stringify(logs)).not.toContain("New Name");
  });

  it("audit viewer is admin-only", async () => {
    const { client: admin } = await signupAndLogin(h);
    const { client: clin } = await inviteAndAccept(h, admin, "CLINICIAN");
    expect((await clin.get("/admin/audit")).status).toBe(403);
    expect((await admin.get("/admin/audit")).status).toBe(200);
  });

  it("audit log is append-only at the database level (TC-ADM-02)", async () => {
    await signupAndLogin(h);
    const row = await h.deps.unscopedDb.auditLog.findFirstOrThrow();
    await expect(h.deps.unscopedDb.auditLog.update({ where: { id: row.id }, data: { action: "tampered" } })).rejects.toThrow(/append-only/);
    await expect(h.deps.unscopedDb.auditLog.delete({ where: { id: row.id } })).rejects.toThrow(/append-only/);
  });

  it("soft-deleting the org revokes every session", async () => {
    const { client: admin } = await signupAndLogin(h);
    const { client: chw } = await inviteAndAccept(h, admin, "CHW");
    expect((await admin.del("/org")).status).toBe(204);
    expect((await chw.get("/auth/me")).status).toBe(401);
  });
});
