import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { patientBody, resetDb, signupAndLogin, startHarness, type Harness } from "./helpers";

let h: Harness;
beforeAll(async () => { h = await startHarness(); });
afterAll(async () => { await h.close(); });
beforeEach(async () => { await resetDb(h); });

const key = () => `k-${Math.random().toString(36).slice(2)}-${Date.now()}`;

describe("Idempotency-Key on creating POSTs (docs/06 §1, FR-OFF-02)", () => {
  it("a replayed create returns the first response and makes no duplicate", async () => {
    const { client } = await signupAndLogin(h);
    const k = key();
    const first = await client.post("/patients", patientBody(), { headers: { "idempotency-key": k } });
    const again = await client.post("/patients", patientBody(), { headers: { "idempotency-key": k } });
    expect(first.status).toBe(201);
    expect(again.status).toBe(201);
    expect(again.headers.get("idempotent-replayed")).toBe("true");
    expect(again.json.id).toBe(first.json.id);
    expect((await client.get("/patients")).json.items).toHaveLength(1);
  });

  it("two copies sent at the same time create one record (one wins, the other is told to retry or replays)", async () => {
    const { client } = await signupAndLogin(h);
    const k = key();
    const [a, b] = await Promise.all([1, 2].map(() => client.post("/patients", patientBody(), { headers: { "idempotency-key": k } })));
    const statuses = [a!.status, b!.status].sort();
    expect(statuses[0]).toBe(201);
    expect([201, 409]).toContain(statuses[1]);
    expect((await client.get("/patients")).json.items).toHaveLength(1);
  });

  it("the same key with a different body is refused", async () => {
    const { client } = await signupAndLogin(h);
    const k = key();
    await client.post("/patients", patientBody(), { headers: { "idempotency-key": k } });
    const other = await client.post("/patients", patientBody({ firstName: "Someone" }), { headers: { "idempotency-key": k } });
    expect(other.status).toBe(422);
  });

  it("a failed first call releases the key so a corrected retry can use it", async () => {
    const { client } = await signupAndLogin(h);
    const k = key();
    const bad = await client.post("/consultations", { patientId: "00000000-0000-4000-8000-000000000000", mode: "TRIAGE" }, { headers: { "idempotency-key": k } });
    expect(bad.status).toBeGreaterThanOrEqual(400);                 // org admins cannot start a triage consultation
    expect(await h.deps.unscopedDb.idempotencyKey.count({ where: { key: k } })).toBe(0);
    const ok = await client.post("/patients", patientBody(), { headers: { "idempotency-key": k } });
    expect(ok.status).toBe(201);
    expect(ok.headers.get("idempotent-replayed")).toBeNull();
  });

  it("keys are per user: another user's key never replays someone else's response", async () => {
    const one = await signupAndLogin(h, "Org A");
    const two = await signupAndLogin(h, "Org B");
    const k = key();
    const a = await one.client.post("/patients", patientBody(), { headers: { "idempotency-key": k } });
    const b = await two.client.post("/patients", patientBody(), { headers: { "idempotency-key": k } });
    expect(b.status).toBe(201);
    expect(b.headers.get("idempotent-replayed")).toBeNull();
    expect(b.json.id).not.toBe(a.json.id);
  });

  it("rejects malformed keys and leaves requests without a key unchanged", async () => {
    const { client } = await signupAndLogin(h);
    expect((await client.post("/patients", patientBody(), { headers: { "idempotency-key": "x" } })).status).toBe(422);
    expect((await client.post("/patients", patientBody())).status).toBe(201);
    expect((await client.post("/patients", patientBody())).status).toBe(201);
  });
});
