import { createHmac } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Client, resetDb, startHarness, type Harness } from "./helpers";
import { VatarError, type VatarClient, type VatarPurchase } from "../src/lib/vatar";

// A fake Vatar Games API: sessions "s-<playerId>", purchases set per test.
const purchases = new Map<string, VatarPurchase>();
const delivered: string[] = [];
const vatar: VatarClient = {
  configured: true,
  async verifySession(s) { if (!s.startsWith("s-")) throw new VatarError(401, "invalid_token"); return { playerId: s.slice(2), name: "Tolu", gameId: "g", exp: Date.now() + 60_000, mode: "test" }; },
  async getPurchase(id) { const p = purchases.get(id); if (!p) throw new VatarError(404, "not_found"); return p; },
  async deliver(id) { delivered.push(id); const p = purchases.get(id); if (p) p.status = "delivered"; },
};
const buy = (id: string, playerId: string, extra: Partial<VatarPurchase> = {}) =>
  purchases.set(id, { id, productId: "health_officer_course", playerId, amount: 200, currency: "NGN", status: "paid", mode: "test", ...extra });

let h: Harness; let c: Client;
const WHSEC = "vtr_whsec_test_unit"; // gitleaks:allow — test-only signing secret
beforeAll(async () => { h = await startHarness({ VATAR_WEBHOOK_SECRET: WHSEC }, false, { vatar }); });
afterAll(async () => { await h.close(); });
beforeEach(async () => { await resetDb(h); purchases.clear(); delivered.length = 0; c = new Client(h.url); });
const post = (p: string, b: unknown) => c.post(p, b, { csrf: false });

describe("community health centre (Lagos Life)", () => {
  it("knows the player only by Vatar's pseudonym; a bad session is refused", async () => {
    expect((await post("/chc/session", { session: "s-t_abc123" })).json).toEqual({ player: { name: "Tolu" }, mode: "test", owned: [] });
    expect((await post("/chc/session", { session: "forged-token" })).status).toBe(401);
  });

  it("unlocks a purchase only after Vatar confirms it, once, for the right player, then marks it delivered", async () => {
    buy("pur_1", "t_abc123");
    const r = await post("/chc/claim", { session: "s-t_abc123", purchaseId: "pur_1" });
    expect(r.status).toBe(200); expect(r.json.owned).toEqual(["health_officer_course"]); expect(delivered).toEqual(["pur_1"]);
    expect((await post("/chc/claim", { session: "s-t_abc123", purchaseId: "pur_1" })).json.owned).toEqual(["health_officer_course"]); // safe to repeat
    expect((await post("/chc/session", { session: "s-t_abc123" })).json.owned).toEqual(["health_officer_course"]);              // kept for next time
    expect((await post("/chc/claim", { session: "s-t_someoneelse", purchaseId: "pur_1" })).status).toBe(403);                    // not yours
    expect((await post("/chc/claim", { session: "s-t_abc123", purchaseId: "pur_unknown" })).status).toBe(404);                  // the game's "paid" is not proof
    buy("pur_2", "t_abc123", { status: "refunded" });
    expect((await post("/chc/claim", { session: "s-t_abc123", purchaseId: "pur_2" })).status).toBe(409);
    buy("pur_3", "t_abc123", { productId: "something_else" });
    expect((await post("/chc/claim", { session: "s-t_abc123", purchaseId: "pur_3" })).status).toBe(404);
  });

  it("the purchase.paid webhook is checked by signature and re-checked with the API before delivery", async () => {
    buy("pur_9", "t_xyz789");
    const body = JSON.stringify({ id: "evt_1", type: "purchase.paid", mode: "test", data: { purchaseId: "pur_9" } });
    const send = (sig: string) => fetch(`${h.url}/api/v1/chc/webhook`, { method: "POST", headers: { "content-type": "application/json", "x-vatar-signature": sig }, body });
    expect((await send("sha256=" + "0".repeat(64))).status).toBe(401);
    expect((await send("sha256=" + createHmac("sha256", WHSEC).update(body).digest("hex"))).status).toBe(200);
    expect(delivered).toEqual(["pur_9"]);
    expect((await post("/chc/session", { session: "s-t_xyz789" })).json.owned).toEqual(["health_officer_course"]);
  });

  it("keeps anonymous counts per case and language for testing, and nothing else", async () => {
    expect((await post("/chc/events", { events: [
      { caseId: "chest-pain-arm", lang: "ha", desk: "shift", correct: true },
      { caseId: "chest-pain-arm", lang: "ha", desk: "shift", correct: false, sounds: "off" },
      { caseId: "chest-pain-arm", lang: "ha", desk: "shift", sounds: "ok" },
    ] })).status).toBe(204);
    expect((await post("/chc/events", { events: [{ caseId: "x", lang: "fr", desk: "shift" }] })).status).toBe(422);
    expect((await post("/chc/events", { events: [{ caseId: "chest-pain-arm", lang: "ha", desk: "shift", playerId: "t_abc" }] })).status).toBe(422); // no ids accepted
    const s = (await c.get("/chc/stats")).json;
    expect(s.total).toEqual({ plays: 2, correct: 1, soundsOk: 1, soundsOff: 1 });
    expect(Object.keys(s.rows[0]).sort()).toEqual(["caseId", "correct", "desk", "lang", "plays", "soundsOff", "soundsOk"]);
  });
});
