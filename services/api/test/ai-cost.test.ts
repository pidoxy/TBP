import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { TriageTurnResponse } from "@aidcare/contracts";
import { Client, completeResult, inviteAndAccept, patientBody, resetDb, signupAndLogin, startHarness, type Harness } from "./helpers";

/** Cost per triage (NFR-14): the engine reports tokens and dollars per turn; the API stores them, exports them and shows admins
 *  the 30-day cost per triage against the budget. Public triage counts toward a daily dollar cap when one is set. */
let h: Harness; let admin: Client; let chw: Client; let patientId: string;
const usage = (costUsd: number) => ({ calls: 2, inputTokens: 3000, outputTokens: 1000, costUsd, unpricedModels: [] });
const asking = (costUsd: number): TriageTurnResponse => ({ status: "ASKING", next_question: "How long?", language: "en", red_flags: [], usage: usage(costUsd) });
const complete = (costUsd: number): TriageTurnResponse => ({ ...completeResult("fever", "ROUTINE"), usage: usage(costUsd) }) as TriageTurnResponse;

beforeAll(async () => { h = await startHarness({ TRIAGE_COST_BUDGET_USD: "0.004", PUBLIC_DAILY_AI_USD: "0.01", PUBLIC_TRIAGE_PER_IP_10MIN: "100" }); });
afterAll(async () => { await h.close(); });
beforeEach(async () => {
  await resetDb(h); await h.deps.unscopedDb.$executeRawUnsafe(`TRUNCATE "rate_counters"`); h.engine.calls.length = 0;
  admin = (await signupAndLogin(h)).client;
  chw = (await inviteAndAccept(h, admin, "CHW")).client;
  patientId = (await chw.post("/patients", patientBody())).json.id;
});
const consult = async () => (await chw.post("/consultations", { patientId, mode: "TRIAGE", languageSetting: "EN" })).json.id as string;
const turn = (id: string, text: string) => chw.post(`/consultations/${id}/turns`, { clientMsgId: `m-${Math.random().toString(36).slice(2, 12)}`, text });

describe("cost per triage (NFR-14)", () => {
  it("stores tokens and cost on each AI turn, and keeps them out of the stored message", async () => {
    const id = await consult();
    h.engine.triage = () => asking(0.0011);
    await turn(id, "fever");
    h.engine.triage = () => complete(0.0021);
    await turn(id, "two days");
    const rows = await h.deps.unscopedDb.chat.findMany({ where: { consultationId: id, sender: "SYSTEM" }, orderBy: { createdAt: "asc" } });
    expect(rows.map((r) => r.aiCostMicroUsd)).toEqual([1100, 2100]);
    expect(rows[0]).toMatchObject({ aiInputTokens: 3000, aiOutputTokens: 1000 });
    expect(JSON.stringify(rows.map((r) => r.triageData))).not.toContain("costUsd");
  });

  it("admin stats show the 30-day cost per triage against the budget, follow-up questions included", async () => {
    for (let i = 0; i < 2; i++) {
      const id = await consult();
      h.engine.triage = () => asking(0.001); await turn(id, "fever");
      h.engine.triage = () => complete(0.002); await turn(id, "two days");
    }
    const s = (await admin.get("/admin/stats")).json.aiCost;
    expect(s).toMatchObject({ days: 30, triages: 2, triageUsd: 0.006, perTriageUsd: 0.003, budgetPerTriageUsd: 0.004, overBudget: false });
    expect(s.tokens).toEqual({ input: 12000, output: 4000 });

    const id = await consult();
    h.engine.triage = () => complete(0.01); await turn(id, "cough");
    expect((await admin.get("/admin/stats")).json.aiCost).toMatchObject({ triages: 3, perTriageUsd: 0.005333, overBudget: true });
  });

  it("a turn the engine did not price (older engine, rule-only answer) stores no cost and does not count as an AI triage", async () => {
    const id = await consult();
    h.engine.triage = () => completeResult("fever", "ROUTINE");
    await turn(id, "fever");
    const row = await h.deps.unscopedDb.chat.findFirst({ where: { consultationId: id, sender: "SYSTEM" } });
    expect(row?.aiCostMicroUsd).toBeNull();
    expect((await admin.get("/admin/stats")).json.aiCost).toMatchObject({ triages: 0, perTriageUsd: null, overBudget: false });
  });

  it("exports cost, tokens and completed triages as metrics", async () => {
    const val = (series: string) => Number(h.deps.metrics.render().split("\n").find((l) => l.startsWith(series + " "))?.split(" ")[1] ?? 0);
    const cost = 'aidcare_ai_cost_usd_total{kind="chw_triage"}', out = 'aidcare_ai_tokens_total{direction="output",kind="chw_triage"}', done = 'aidcare_triage_completed_total{kind="chw_triage"}';
    const before = [val(cost), val(out), val(done)];
    const id = await consult();
    h.engine.triage = () => complete(0.002); await turn(id, "fever");
    expect(val(cost) - before[0]!).toBeCloseTo(0.002, 9);
    expect(val(out) - before[1]!).toBe(1000);
    expect(val(done) - before[2]!).toBe(1);
  });
});

describe("public daily dollar cap (PUBLIC_DAILY_AI_USD)", () => {
  it("stops calling the AI once the day's spend reaches the cap; red flags are still answered", async () => {
    const pub = new Client(h.url);
    h.engine.triage = () => { const r = completeResult("x", "MONITOR"); if (r.status === "COMPLETE") r.result.public_view = { level: "MONITOR", instruction: "static", steps: [], language: "en" }; return { ...r, usage: usage(0.006) } as TriageTurnResponse; };
    const ask = (text: string) => pub.post("/public/triage", { text, language: "EN" }, { csrf: false });
    expect((await ask("mild headache")).status).toBe(200);   // $0.006
    expect((await ask("mild headache")).status).toBe(200);   // $0.012: now over the $0.01 cap
    const before = h.engine.of("triage").length;
    expect((await ask("mild headache")).status).toBe(429);
    expect((await ask("he has chest pain")).json).toMatchObject({ level: "URGENT", degraded: true });
    expect(h.engine.of("triage")).toHaveLength(before);
  });
});
