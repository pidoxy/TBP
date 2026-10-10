import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Client, PASSWORD, resetDb, signupAndLogin, startHarness, type Harness } from "./helpers";

let h: Harness;
beforeAll(async () => { h = await startHarness(); });
afterAll(async () => { await h.close(); });
beforeEach(async () => { await resetDb(h); });

const tokenFrom = (to: string) => new URL(/https?:\S+/.exec(h.outbox().filter((m) => m.to === to).pop()!.text)![0]).searchParams.get("token")!;

describe("signup / verify / login (TC-ID-01, TC-ID-03)", () => {
  it("signup creates a PENDING admin; login is refused until the email is verified", async () => {
    const c = new Client(h.url);
    const email = "a@example.test";
    expect((await c.post("/auth/signup-org", { orgName: "Clinic", adminFirstName: "A", adminLastName: "B", email, password: PASSWORD })).status).toBe(201);
    const u = await h.deps.unscopedDb.user.findUniqueOrThrow({ where: { email } });
    expect(u.status).toBe("PENDING"); expect(u.role).toBe("ORG_ADMIN");
    const r = await c.post("/auth/login", { email, password: PASSWORD });
    expect(r.status).toBe(403);
    expect((await c.post("/auth/verify-email", { token: tokenFrom(email) })).status).toBe(204);
    expect((await c.post("/auth/login", { email, password: PASSWORD })).status).toBe(200);
  });

  it("duplicate signup is indistinguishable from a new one (no account enumeration)", async () => {
    const { email } = await signupAndLogin(h);
    const c = new Client(h.url);
    const dup = await c.post("/auth/signup-org", { orgName: "Other", adminFirstName: "X", adminLastName: "Y", email, password: PASSWORD });
    expect(dup.status).toBe(201); expect(dup.json).toEqual({ pendingVerification: true });
  });

  it("rejects weak passwords", async () => {
    const r = await new Client(h.url).post("/auth/signup-org", { orgName: "Clinic", adminFirstName: "A", adminLastName: "B", email: "w@example.test", password: "short" });
    expect(r.status).toBe(422); expect(r.json.error.code).toBe("VALIDATION_FAILED");
  });

  it("login sets HttpOnly cookies, never returns tokens in the body and never in a URL", async () => {
    const { client } = await signupAndLogin(h);
    expect([...client.jar.keys()].some((k) => k.endsWith("aid_at"))).toBe(true);
    const c2 = new Client(h.url);
    const email = "z@example.test";
    await c2.post("/auth/signup-org", { orgName: "Zeta Clinic", adminFirstName: "Z", adminLastName: "Z", email, password: PASSWORD });
    await c2.post("/auth/verify-email", { token: tokenFrom(email) });
    const res = await fetch(`${h.url}/api/v1/auth/login`, { method: "POST", headers: { "content-type": "application/json", origin: "http://localhost:3000" }, body: JSON.stringify({ email, password: PASSWORD }) });
    const setCookie = res.headers.getSetCookie();
    const at = setCookie.find((s) => /aid_at=/.test(s))!, rt = setCookie.find((s) => /aid_rt=/.test(s))!;
    expect(at).toMatch(/HttpOnly/i); expect(rt).toMatch(/HttpOnly/i); expect(at).toMatch(/SameSite=Lax/i);
    const body = await res.text();
    expect(body).not.toMatch(/accessToken|refreshToken|aid_at/);
    expect(JSON.parse(body).user.email).toBe(email);
  });

  it("wrong password and unknown user give the identical error (TC-ID-04)", async () => {
    const { email } = await signupAndLogin(h);
    const c = new Client(h.url);
    const a = await c.post("/auth/login", { email, password: "Wrong-password-1!" });
    const b = await c.post("/auth/login", { email: "nobody@example.test", password: "Wrong-password-1!" });
    expect(a.status).toBe(401); expect(b.status).toBe(401);
    expect(a.json.error.message).toBe(b.json.error.message);
  });

  it("locks the account after 10 failures, even for the right password, then audits it", async () => {
    const { email } = await signupAndLogin(h);
    const c = new Client(h.url);
    for (let i = 0; i < 10; i++) await c.post("/auth/login", { email, password: "Wrong-password-1!" });
    expect((await c.post("/auth/login", { email, password: PASSWORD })).status).toBe(401);
    const a = await h.deps.unscopedDb.auditLog.findMany({ where: { action: { in: ["auth.login.failed", "auth.login.locked"] } } });
    expect(a.some((x) => x.action === "auth.login.locked")).toBe(true);
  });
});

describe("sessions (TC-SEC-05, TC-ID-05)", () => {
  it("refresh rotates the token; reusing the old one revokes the whole family", async () => {
    const { client, email } = await signupAndLogin(h);
    const oldRt = client.cookie("aid_rt")!;
    expect((await client.post("/auth/refresh")).status).toBe(200);
    expect(client.cookie("aid_rt")).not.toBe(oldRt);
    // Attacker replays the stolen, already-rotated token:
    const attacker = new Client(h.url); attacker.jar.set("aid_rt", oldRt); attacker.jar.set("aid_csrf", "x");
    expect((await attacker.req("POST", "/api/v1/auth/refresh", {}, { headers: { "x-csrf-token": "x" } })).status).toBe(401);
    // The legitimate (newest) token is now dead too:
    expect((await client.post("/auth/refresh")).status).toBe(401);
    const user = await h.deps.unscopedDb.user.findUniqueOrThrow({ where: { email } });
    expect(await h.deps.unscopedDb.session.count({ where: { userId: user.id, revokedAt: null } })).toBe(0);
  });

  it("requires a CSRF token on cookie-authenticated writes but not on reads", async () => {
    const { client } = await signupAndLogin(h);
    expect((await client.post("/patients", {}, { csrf: false })).status).toBe(403);
    expect((await client.get("/auth/me")).status).toBe(200);
  });

  it("reset password is single-use and revokes existing sessions", async () => {
    const { client, email } = await signupAndLogin(h);
    const other = new Client(h.url);
    await other.post("/auth/forgot-password", { email });
    const t = tokenFrom(email);
    expect((await other.post("/auth/reset-password", { token: t, password: "Brand-new-pass-1" })).status).toBe(204);
    expect((await other.post("/auth/reset-password", { token: t, password: "Another-pass-22" })).status).toBe(422);
    expect((await client.get("/auth/me")).status).toBe(401); // old session revoked
    expect((await other.post("/auth/login", { email, password: "Brand-new-pass-1" })).status).toBe(200);
  });

  it("forgot-password answers 202 for unknown emails too", async () => {
    expect((await new Client(h.url).post("/auth/forgot-password", { email: "ghost@example.test" })).status).toBe(202);
  });

  it("logout revokes the session", async () => {
    const { client } = await signupAndLogin(h);
    expect((await client.post("/auth/logout")).status).toBe(204);
    expect((await client.get("/auth/me")).status).toBe(401);
  });

  it("security headers and no-store on API responses (TC-SEC-07)", async () => {
    const r = await new Client(h.url).get("/config");
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
    expect(r.headers.get("x-powered-by")).toBeNull();
  });

  it("CORS rejects unknown origins", async () => {
    const res = await fetch(`${h.url}/api/v1/config`, { headers: { origin: "https://evil.example" } });
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
    const ok = await fetch(`${h.url}/api/v1/config`, { headers: { origin: "http://localhost:3000" } });
    expect(ok.headers.get("access-control-allow-origin")).toBe("http://localhost:3000");
  });
});

describe("csrf token delivery (cross-subdomain deployments)", () => {
  it("login, refresh and me return the same token that the cookie carries", async () => {
    const { client } = await signupAndLogin(h);
    const me = await client.get("/auth/me");
    expect(typeof me.json.csrfToken).toBe("string"); expect(me.json.csrfToken).toBe(client.cookie("aid_csrf"));
    const refreshed = await client.post("/auth/refresh");
    expect(refreshed.status).toBe(200); expect(refreshed.json.csrfToken).toBe(client.cookie("aid_csrf"));
    // a write that echoes only the returned token (no cookie access) is accepted
    const who = new (client.constructor as any)(client.base); who.jar = new Map(client.jar);
    expect((await who.req("POST", "/api/v1/auth/logout", {}, { csrf: false, headers: { "x-csrf-token": refreshed.json.csrfToken } })).status).toBe(204);
  });
});
