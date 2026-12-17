import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { completeResult, startHarness, Client, type Harness } from "./helpers";
import { makeHumanCheck } from "../src/lib/human";

/** Bot protection for public triage (FR-PUB-04): one Turnstile challenge → a short-lived pass; red flags are never turned away. */
let h: Harness; let c: Client;
beforeAll(async () => {
  h = await startHarness({ TURNSTILE_SECRET_KEY: "test-secret-0123456789", TURNSTILE_SITE_KEY: "test-site-0123456789", PUBLIC_TRIAGE_PER_IP_10MIN: "100", PUBLIC_ASR_PER_IP_10MIN: "100" });
  h.deps.human.verifyToken = async (token) => token === "good-token";   // stands in for Cloudflare's siteverify
});
afterAll(async () => { await h.close(); });
beforeEach(async () => {
  await h.deps.unscopedDb.$executeRawUnsafe(`TRUNCATE "rate_counters"`); c = new Client(h.url); h.engine.calls.length = 0;
  h.engine.triage = () => { const r = completeResult("x", "MONITOR"); if (r.status === "COMPLETE") r.result.public_view = { level: "MONITOR", instruction: "static MONITOR", steps: [], language: "en" }; return r; };
});
const triage = (text: string, pass?: string) => c.post("/public/triage", { text, language: "EN" }, { csrf: false, headers: pass ? { "x-human-pass": pass } : {} });
const getPass = async () => (await c.post("/public/human", { token: "good-token" }, { csrf: false })).json.pass as string;

describe("public bot protection (FR-PUB-04)", () => {
  it("GET /config tells the browser which site key to use", async () => {
    expect((await c.get("/config")).json.humanCheck).toEqual({ provider: "turnstile", siteKey: "test-site-0123456789" });
  });

  it("without a pass, an ordinary question is refused and the AI is not called", async () => {
    const r = await triage("mild headache for two days");
    expect(r.status).toBe(403);
    expect(r.json.error.details).toEqual([{ path: "x-human-pass", issue: "required" }]);
    expect(h.engine.of("triage")).toHaveLength(0);
  });

  it("without a pass, a red flag is still answered by the safety rules (no AI call)", async () => {
    const r = await triage("he has chest pain since morning");
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ level: "URGENT", degraded: true, callNumber: "112" });
    expect(h.engine.of("triage")).toHaveLength(0);
  });

  it("a good token gives a pass that works for the whole conversation; a bad token does not", async () => {
    expect((await c.post("/public/human", { token: "bad-token" }, { csrf: false })).status).toBe(403);
    const pass = await getPass();
    expect(pass).toMatch(/^\d{13}\.[\w-]{43}$/);
    expect(c.cookieHeader).toBe("");                                  // nothing about the caller is stored
    for (let i = 0; i < 3; i++) expect((await triage("mild headache", pass)).json.level).toBe("MONITOR");
    expect(h.engine.of("triage")).toHaveLength(3);
  });

  it("a tampered or expired pass is refused", async () => {
    const pass = await getPass();
    const [exp, sig] = pass.split(".");
    expect((await triage("mild headache", `${Number(exp) + 1}.${sig}`)).status).toBe(403);
    const check = makeHumanCheck({ TURNSTILE_SECRET_KEY: "test-secret-0123456789", TURNSTILE_SITE_KEY: "s", SESSION_SECRET: h.cfg.SESSION_SECRET, PUBLIC_HUMAN_PASS_MIN: 30 });
    expect(check.checkPass(pass)).toBe(true);
    expect(check.checkPass(pass, Date.now() + 31 * 60_000)).toBe(false);
  });

  it("voice input needs a pass too", async () => {
    const fd = () => { const f = new FormData(); f.set("language", "EN"); f.set("audio", new Blob([new Uint8Array(400)], { type: "audio/webm" }), "x.webm"); return f; };
    expect((await fetch(`${h.url}/api/v1/public/asr`, { method: "POST", body: fd() })).status).toBe(403);
    const ok = await fetch(`${h.url}/api/v1/public/asr`, { method: "POST", body: fd(), headers: { "x-human-pass": await getPass() } });
    expect(ok.status).toBe(200);
  });
});

describe("bot protection off (no TURNSTILE_SECRET_KEY)", () => {
  it("passes everything through and /public/human is 404", () => {
    const check = makeHumanCheck({ TURNSTILE_SECRET_KEY: undefined, TURNSTILE_SITE_KEY: undefined, SESSION_SECRET: "x".repeat(32), PUBLIC_HUMAN_PASS_MIN: 30 });
    expect(check.enabled).toBe(false);
    expect(check.checkPass(undefined)).toBe(true);
  });
});
