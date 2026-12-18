import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { completeResult, startHarness, Client, type Harness } from "./helpers";
import type { TriageTurnResponse } from "@aidcare/contracts";

let h: Harness; let c: Client;
beforeAll(async () => { h = await startHarness({ PUBLIC_TRIAGE_PER_IP_10MIN: "50" }); });
afterAll(async () => { await h.close(); });

const view = (level: "EMERGENCY" | "URGENT" | "MONITOR", steps = ["Rest."]): TriageTurnResponse => {
  const r = completeResult("x", level === "MONITOR" ? "MONITOR" : level);
  if (r.status === "COMPLETE") r.result.public_view = { level, instruction: `static ${level}`, steps, language: "en" };
  return r;
};
const post = (b: unknown) => c.post("/public/triage", b, { csrf: false });
beforeEach(async () => { await h.deps.unscopedDb.$executeRawUnsafe(`TRUNCATE "rate_counters"`); c = new Client(h.url); h.engine.calls.length = 0; h.engine.down = false; h.engine.llmDown = false; h.engine.triage = () => view("MONITOR"); });

describe("public triage (FR-PUB-01/02/04/06)", () => {
  it("needs no account or CSRF, sets no cookie, and returns only the static three-level view", async () => {
    const r = await post({ text: "mild headache for two days", language: "EN" });
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ status: "COMPLETE", level: "MONITOR", instruction: "static MONITOR", steps: ["Rest."], callNumber: "112" });
    expect(JSON.stringify(r.json)).not.toMatch(/summary_of_findings|care_note|guideline/);          // no model prose, no clinical references
    expect(c.cookieHeader).toBe("");
    expect((h.engine.of("triage")[0]!.req as { public?: boolean; patient_context: unknown }).public).toBe(true);
    expect((h.engine.of("triage")[0]!.req as { patient_context: unknown }).patient_context).toBeNull();
  });

  it("the independent safety check can only raise the level, never lower it", async () => {
    const raised = await post({ text: "he has chest pain since morning", language: "EN" });       // engine said MONITOR, rules say URGENT
    expect(raised.json).toMatchObject({ level: "URGENT", instruction: "Go to the nearest health facility now." });
    h.engine.triage = () => view("EMERGENCY");
    expect((await post({ text: "chest pain", language: "EN" })).json.level).toBe("EMERGENCY");
  });

  it("asks a follow-up question when the engine does", async () => {
    h.engine.triage = () => ({ status: "ASKING", next_question: "How long?", language: "en", red_flags: [] }) as TriageTurnResponse;
    expect((await post({ text: "tired", language: "EN" })).json).toMatchObject({ status: "ASKING", nextQuestion: "How long?" });
  });

  it("AI down but a red flag present: still answers (rule-only); no red flag: retryable error", async () => {
    h.engine.llmDown = true;
    const r = await post({ text: "I can't breathe", language: "EN" });
    expect(r.json).toMatchObject({ level: "URGENT", degraded: true });
    expect((await post({ text: "mild headache", language: "EN" })).status).toBe(503);
  });

  it("validates input strictly (size, language, unknown fields, history length)", async () => {
    expect((await post({ text: "x".repeat(1001), language: "EN" })).status).toBe(422);
    expect((await post({ text: "hi", language: "FR" })).status).toBe(422);
    expect((await post({ text: "hi", language: "EN", patientId: "abc" })).status).toBe(422);
    expect((await post({ text: "hi", language: "EN", history: Array.from({ length: 13 }, () => ({ role: "user", text: "a" })) })).status).toBe(422);
  });

  it("daily spend cap stops AI calls but emergencies are still answered by the rules", async () => {
    const capped = await startHarness({ PUBLIC_TRIAGE_DAILY_CAP: "2", PUBLIC_TRIAGE_PER_IP_10MIN: "50" });
    try {
      // the cap is shared through Postgres: a second instance sees the same daily count
      capped.engine.triage = () => view("MONITOR"); const cc = new Client(capped.url); const p = (text: string) => cc.post("/public/triage", { text, language: "EN" }, { csrf: false });
      for (let i = 0; i < 2; i++) expect((await p("mild headache")).status).toBe(200);
      capped.engine.calls.length = 0;
      expect((await p("mild headache")).status).toBe(429); expect(capped.engine.of("triage")).toHaveLength(0);
      expect((await p("chest pain now")).json).toMatchObject({ level: "URGENT", degraded: true });
    } finally { await capped.close(); }
  });

  it("the daily cap is shared across API instances (counters live in Postgres)", async () => {
    const a = await startHarness({ PUBLIC_TRIAGE_DAILY_CAP: "2", PUBLIC_TRIAGE_PER_IP_10MIN: "50" });
    const b = await startHarness({ PUBLIC_TRIAGE_DAILY_CAP: "2", PUBLIC_TRIAGE_PER_IP_10MIN: "50" });
    try {
      for (const x of [a, b]) x.engine.triage = () => view("MONITOR");
      const pa = (u: string) => new Client(u).post("/public/triage", { text: "mild headache", language: "EN" }, { csrf: false });
      expect((await pa(a.url)).status).toBe(200);
      expect((await pa(b.url)).status).toBe(200);
      expect((await pa(a.url)).status).toBe(429);                 // third call overall, on instance A
      expect(b.engine.of("triage").length + a.engine.of("triage").length).toBe(2);
    } finally { await a.close(); await b.close(); }
  });

  it("per-IP rate limit answers 429 with a call-112 message", async () => {
    const lim = await startHarness({ PUBLIC_TRIAGE_PER_IP_10MIN: "3", RATE_LIMIT_ENABLED: "true" });
    try {
      lim.engine.triage = () => view("MONITOR"); const cc = new Client(lim.url);
      const codes: number[] = []; let last: { error?: { message?: string } } = {};
      for (let i = 0; i < 5; i++) { const r = await cc.post("/public/triage", { text: "headache", language: "EN" }, { csrf: false }); codes.push(r.status); last = r.json; }
      expect(codes).toEqual([200, 200, 200, 429, 429]); expect(last.error?.message).toMatch(/112/);
    } finally { await lim.close(); }
  });
});

describe("public voice input (FR-PUB-03)", () => {
  const post = (fd: FormData) => fetch(`${h.url}/api/v1/public/asr`, { method: "POST", body: fd });
  const clip = (lang = "EN") => { const fd = new FormData(); fd.set("language", lang); fd.set("audio", new Blob([new Uint8Array(400)], { type: "audio/webm" }), "x.webm"); return fd; };

  it("transcribes without an account and sets no cookie", async () => {
    const res = await post(clip());
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(await res.json()).toMatchObject({ transcript: "child has fever", provider: "fake" });
  });

  const asrCalls = () => h.engine.calls.filter((c) => c.fn === "asr").map((c) => c.req as { language: string; mime: string; bytes: number });

  it("passes the language the person chose to the speech engine, so Hausa, Yorùbá, Igbo and Pidgin are heard as themselves", async () => {
    h.engine.calls.length = 0;
    for (const l of ["HA", "YO", "IG", "PCM", "EN"]) expect((await post(clip(l))).status).toBe(200);
    expect(asrCalls().map((c) => c.language)).toEqual(["ha", "yo", "ig", "pcm", "en"]);
  });

  it("does not depend on the order of the form fields (the clip may arrive before the language)", async () => {
    h.engine.calls.length = 0;
    const fd = new FormData(); fd.set("audio", new Blob([new Uint8Array(400)], { type: "audio/webm" }), "x.webm"); fd.set("language", "HA");
    expect((await post(fd)).status).toBe(200);
    expect(asrCalls()).toMatchObject([{ language: "ha", mime: "audio/webm", bytes: 400 }]);
  });

  it("names the clip with an extension that matches its type — providers read the format from it, and an extensionless name fails for real", async () => {
    const send = async (type: string) => {
      h.engine.calls.length = 0;
      const fd = new FormData(); fd.set("language", "EN"); fd.set("audio", new Blob([new Uint8Array(400)], { type }), "blob");
      expect((await post(fd)).status).toBe(200);
      return (h.engine.calls.find((c) => c.fn === "asr")!.req as { filename: string }).filename;
    };
    expect(await send("audio/webm;codecs=opus")).toBe("public-audio.webm");   // Chrome / Firefox
    expect(await send("audio/mp4")).toBe("public-audio.mp4");                 // Safari / iOS
    expect(await send("audio/wav")).toBe("public-audio.wav");
    expect(await send("audio/ogg")).toBe("public-audio.ogg");
  });

  it("empty speech gives ASR_EMPTY, so the page can offer typing", async () => {
    h.engine.asrImpl = () => ({ text: " ", provider: "fake", model: "f", latency_ms: 1, fallback_used: false, attempts: [], language_hint: "en" });
    try {
      const res = await post(clip());
      expect(res.status).toBe(422);
      expect((await res.json()).error.code).toBe("ASR_EMPTY");
    } finally { h.engine.asrImpl = () => ({ text: "child has fever", provider: "fake", model: "fake-1", latency_ms: 10, fallback_used: false, attempts: [{ provider: "fake", ok: true }], language_hint: "auto" }); }
  });

  it("rejects a missing clip and unknown fields", async () => {
    const fd = new FormData(); fd.set("language", "EN");
    expect((await post(fd)).status).toBe(422);
    const extra = clip(); extra.set("patientName", "x");
    expect((await post(extra)).status).toBe(422);
  });

  it("has its own per-IP limit", async () => {
    const lim = await startHarness({ RATE_LIMIT_ENABLED: "true", PUBLIC_ASR_PER_IP_10MIN: "1" });
    try {
      const p = (fd: FormData) => fetch(`${lim.url}/api/v1/public/asr`, { method: "POST", body: fd });
      expect((await p(clip())).status).toBe(200);
      expect((await p(clip())).status).toBe(429);
    } finally { await lim.deps.unscopedDb.rateCounter.deleteMany({ where: { key: { startsWith: "pub:asr:" } } }); await lim.close(); }
  });

  it("keeps no raw IP address: the per-IP counters are keyed on a keyed hash (NDPA — an address is personal data)", async () => {
    const lim = await startHarness({ RATE_LIMIT_ENABLED: "true", PUBLIC_ASR_PER_IP_10MIN: "5" });
    try {
      expect((await fetch(`${lim.url}/api/v1/public/asr`, { method: "POST", body: clip() })).status).toBe(200);
      const rows = await lim.deps.unscopedDb.rateCounter.findMany({ where: { key: { startsWith: "pub:asr:" } } });
      expect(rows).toHaveLength(1);                                           // the limit still counts per caller...
      expect(rows[0]!.key).toMatch(/^pub:asr:[0-9a-f]{32}$/);                 // ...but under a hash,
      expect(rows[0]!.key).not.toMatch(/127\.0\.0\.1|::1|\d+\.\d+\.\d+\.\d+/); // never the address itself
    } finally { await lim.deps.unscopedDb.rateCounter.deleteMany({ where: { key: { startsWith: "pub:" } } }); await lim.close(); }
  });
});
