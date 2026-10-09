import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { Writable } from "node:stream";
import { HttpEngineClient } from "../src/engine/client";
import { completeResult } from "./helpers";
import { makeLogger } from "../src/lib/logger";

const KEY = "unit-test-internal-key-123";
let srv: Server; let hits: { path: string; headers: Record<string, string | string[] | undefined> }[] = [];
afterEach(() => new Promise<void>((r) => { hits = []; srv?.closeAllConnections?.(); srv?.close(() => r()); }));

async function engine(handler: (n: number, res: import("node:http").ServerResponse, path: string) => void, timeoutMs = 2000) {
  let n = 0;
  srv = createServer((req, res) => { n++; hits.push({ path: req.url!, headers: req.headers }); req.resume(); req.on("end", () => handler(n, res, req.url!)); });
  await new Promise<void>((r) => srv.listen(0, r));
  return new HttpEngineClient({ baseUrl: `http://127.0.0.1:${(srv.address() as AddressInfo).port}`, internalKey: KEY, timeoutMs });
}
const ok = (res: import("node:http").ServerResponse, body: unknown) => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify(body)); };
const REQ = { text: "x", language_setting: "en" as const, history: [], patient_context: null, document_snippets: [], manual_context: null };

describe("HttpEngineClient (docs/04 §4.1, §6)", () => {
  it("signs every call with HMAC(key, ts.path) and forwards the request id", async () => {
    const c = await engine((_n, res) => ok(res, completeResult("x", "ROUTINE")));
    await c.triageTurn(REQ, "req-123456789");
    const h = hits[0]!.headers;
    const ts = String(h["x-internal-timestamp"]);
    expect(Math.abs(Date.now() / 1000 - Number(ts))).toBeLessThan(5);
    expect(h["x-internal-signature"]).toBe(createHmac("sha256", KEY).update(`${ts}./v1/triage/turn`).digest("hex"));
    expect(h["x-request-id"]).toBe("req-123456789");
  });

  it("validates responses: a malformed engine payload is rejected, never trusted (LLM_FAILED)", async () => {
    const c = await engine((_n, res) => ok(res, { status: "COMPLETE", result: { urgency: "ROUTINE" } }));
    await expect(c.triageTurn(REQ)).rejects.toMatchObject({ code: "LLM_FAILED" });
  });

  it("rejects free-text urgency from the engine in v1 (contract enforcement)", async () => {
    const bad = completeResult("x", "ROUTINE") as any; bad.result.triage_recommendation.urgency_level = "Routine Care";
    const c = await engine((_n, res) => ok(res, bad));
    await expect(c.triageTurn(REQ)).rejects.toMatchObject({ code: "LLM_FAILED" });
  });

  it("retries once on a 5xx and succeeds", async () => {
    const c = await engine((n, res) => { if (n === 1) { res.statusCode = 502; res.end("bad gateway"); } else ok(res, completeResult("x", "REFER")); });
    const r = await c.triageTurn(REQ);
    expect(r.status).toBe("COMPLETE"); expect(hits).toHaveLength(2);
  });

  it("times out as ENGINE_TIMEOUT", async () => {
    const c = await engine(() => { /* never answers */ }, 150);
    await expect(c.triageTurn(REQ)).rejects.toMatchObject({ code: "ENGINE_TIMEOUT", retryable: true });
  });

  it("opens the circuit after repeated failures and then fails fast without calling the engine", async () => {
    const c = await engine((_n, res) => { res.statusCode = 500; res.end("x"); });
    for (let i = 0; i < 3; i++) await c.safetyCheck("x", "en").catch(() => undefined);   // 2 calls each (retry) → trips at ≥5 failures
    const before = hits.length;
    await expect(c.safetyCheck("x", "en")).rejects.toMatchObject({ code: "ENGINE_UNAVAILABLE" });
    expect(hits.length).toBe(before);
  });

  it("maps connection errors to ENGINE_UNAVAILABLE and ready() to false", async () => {
    const c = new HttpEngineClient({ baseUrl: "http://127.0.0.1:1", internalKey: KEY, timeoutMs: 500 });
    await expect(c.triageTurn(REQ)).rejects.toMatchObject({ code: "ENGINE_UNAVAILABLE" });
    expect((await c.ready()).ok).toBe(false);
  });
});

describe("log redaction (TC-PRIV-01, NFR-08)", () => {
  it("never writes PHI, credentials or tokens", () => {
    let out = "";
    const log = makeLogger("info", new Writable({ write(chunk, _e, cb) { out += chunk.toString(); cb(); } }));
    log.info({
      firstName: "Amina", lastName: "Bello", phoneNumber: "+2348000000000", transcript: "chest pain at night", userMessage: "my belly", text: "secret",
      password: "hunter2hunter2", token: "tok_abc", authorization: "Bearer xyz",
      req: { headers: { cookie: "__Host-aid_at=SECRET", authorization: "Bearer xyz" } },
      patient: { firstName: "Chidi", email: "c@example.test", transcript: "t" }, requestId: "r-1", urgency: "URGENT",
    }, "event");
    for (const secret of ["Amina", "Bello", "2348000000000", "chest pain at night", "my belly", "hunter2", "tok_abc", "Bearer xyz", "SECRET", "Chidi", "c@example.test"]) expect(out).not.toContain(secret);
    expect(out).toContain("r-1"); expect(out).toContain("URGENT");   // operational fields survive
    expect(out).toContain("[redacted]");
  });
});
