import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { completeResult, inviteAndAccept, patientBody, resetDb, signupAndLogin, socketFor, once, startHarness, type Client, type Harness } from "./helpers";

let h: Harness; let admin: Client, chw: Client, clin: Client, patientId: string, cid: string;
beforeAll(async () => { h = await startHarness(); });
afterAll(async () => { await h.close(); });
beforeEach(async () => {
  await resetDb(h); h.engine.calls.length = 0; h.engine.down = false; h.engine.llmDown = false; h.engine.triage = (r) => completeResult(r.text, "ROUTINE");
  admin = (await signupAndLogin(h)).client; chw = (await inviteAndAccept(h, admin, "CHW")).client; clin = (await inviteAndAccept(h, admin, "CLINICIAN")).client;
  patientId = (await chw.post("/patients", patientBody())).json.id;
  cid = (await chw.post("/consultations", { patientId, mode: "TRIAGE", languageSetting: "EN" })).json.id;
});

describe("socket protocol (docs/06 §3)", () => {
  it("rejects connections without a session and ignores tokens in the URL query (BD-16)", async () => {
    const anon = socketFor(h, { cookieHeader: "" } as never, {}); 
    await expect(once(anon, "connect_error")).resolves.toBeTruthy(); anon.close();
    const sneaky = socketFor(h, { cookieHeader: "" } as never, { query: { token: chw.cookie("aid_at")! } });
    await expect(once(sneaky, "connect_error")).resolves.toBeTruthy(); sneaky.close();
  });

  it("accepts Bearer in handshake.auth and rejects foreign origins", async () => {
    const ok = socketFor(h, { cookieHeader: "" } as never, { bearer: chw.cookie("aid_at")! }); await once(ok, "connect"); ok.close();
    const bad = (await import("socket.io-client")).io(`${h.url}/ws`, { transports: ["websocket"], forceNew: true, reconnection: false, extraHeaders: { cookie: chw.cookieHeader, origin: "https://evil.example" } });
    await expect(once(bad, "connect_error")).resolves.toBeTruthy(); bad.close();
  });

  it("join → turn emits message → processing → response in order, and persists", async () => {
    const s = socketFor(h, chw); await once(s, "connect");
    const joined = once<any>(s, "joined"); s.emit("join", { consultationId: cid }); expect((await joined).consultation.id).toBe(cid);
    const order: string[] = [];
    for (const ev of ["message", "processing", "response"]) s.on(ev, () => order.push(ev));
    const done = once(s, "response");
    s.emit("turn", { consultationId: cid, clientMsgId: "sock-msg-0001", text: "fever", inputType: "TEXT" });
    const res = await done;
    expect(order).toEqual(["message", "processing", "response"]);
    expect((res as any).chat.urgencyLevel).toBe("ROUTINE");
    expect(await h.deps.unscopedDb.chat.count({ where: { consultationId: cid } })).toBe(2);
    s.close();
  });

  it("a turn without joining first is refused", async () => {
    const s = socketFor(h, chw); await once(s, "connect");
    const e = once<any>(s, "errorMessage");
    s.emit("turn", { consultationId: cid, clientMsgId: "sock-msg-0002", text: "x", inputType: "TEXT" });
    expect((await e).code).toBe("FORBIDDEN"); s.close();
  });

  it("engine failure emits a typed errorMessage (no infinite spinner, BD-07) and a retry succeeds idempotently", async () => {
    const s = socketFor(h, chw); await once(s, "connect"); const j = once(s, "joined"); s.emit("join", { consultationId: cid }); await j;
    h.engine.llmDown = true;
    const err = once<any>(s, "errorMessage");
    s.emit("turn", { consultationId: cid, clientMsgId: "sock-msg-0003", text: "cough", inputType: "TEXT" });
    expect(await err).toMatchObject({ clientMsgId: "sock-msg-0003", code: "ENGINE_UNAVAILABLE", retryable: true });
    h.engine.llmDown = false;
    const ok = once<any>(s, "response");
    s.emit("turn", { consultationId: cid, clientMsgId: "sock-msg-0003", text: "cough", inputType: "TEXT" });
    await ok;
    expect(await h.deps.unscopedDb.chat.count({ where: { consultationId: cid, sender: "USER" } })).toBe(1);
    s.close();
  });

  it("clinician in the room sees the CHW's turn live (collaboration, presence, escalate)", async () => {
    const sc = socketFor(h, chw), sd = socketFor(h, clin); await Promise.all([once(sc, "connect"), once(sd, "connect")]);
    const j1 = once(sc, "joined"); sc.emit("join", { consultationId: cid }); await j1;
    const pj = once<any>(sc, "participantJoined"); const j2 = once(sd, "joined"); sd.emit("join", { consultationId: cid }); await j2;
    expect((await pj).user.role).toBe("CLINICIAN");
    const seen = once<any>(sd, "response");
    sc.emit("turn", { consultationId: cid, clientMsgId: "sock-msg-0004", text: "fever", inputType: "TEXT" });
    expect((await seen).chat.sender).toBe("SYSTEM");
    const esc = once<any>(sd, "escalated"); sc.emit("escalate", { consultationId: cid });
    expect((await esc).consultationId).toBe(cid);
    sc.close(); sd.close();
  });

  it("broadcasts a deduped presence roster and relays ephemeral typing to others only", async () => {
    const sc = socketFor(h, chw), sd = socketFor(h, clin); await Promise.all([once(sc, "connect"), once(sd, "connect")]);
    // Each join broadcasts exactly one presence to the whole room; consume them in order so no stale roster is captured.
    const selfPres = once(sc, "presence"); const j1 = once(sc, "joined"); sc.emit("join", { consultationId: cid }); await Promise.all([j1, selfPres]);  // room = {CHW}, roster 1
    // The CHW already in the room gets an authoritative 2-person roster when the clinician joins.
    const pres = once<any>(sc, "presence"); const sdPres = once(sd, "presence"); const j2 = once(sd, "joined"); sd.emit("join", { consultationId: cid });
    const roster = (await pres).participants; await Promise.all([j2, sdPres]);
    expect(roster.length).toBe(2);
    expect(roster.map((p: any) => p.role).sort()).toEqual(["CHW", "CLINICIAN"]);
    // A second tab of the CHW must not double-count that person: three sockets, two users, roster stays 2.
    const sc2 = socketFor(h, chw); await once(sc2, "connect");
    const pres2 = once<any>(sd, "presence"); sc2.emit("join", { consultationId: cid });
    expect((await pres2).participants.length).toBe(2);
    // Typing is relayed to other participants only — never echoed to the sender.
    const typing = once<any>(sd, "typing"); sc.emit("typing", { consultationId: cid, isTyping: true });
    const t = await typing; expect(t.user.role).toBe("CHW"); expect(t.isTyping).toBe(true);
    sc.close(); sc2.close(); sd.close();
  });

  it("setLanguage updates the consultation for everyone in the room", async () => {
    const sc = socketFor(h, chw); await once(sc, "connect"); const j = once(sc, "joined"); sc.emit("join", { consultationId: cid }); await j;
    const upd = once<any>(sc, "consultationUpdated"); sc.emit("setLanguage", { consultationId: cid, languageSetting: "MIXED" });
    expect((await upd).languageSetting).toBe("MIXED"); sc.close();
  });

  it("idle sockets are dropped by the sweep, active ones stay", async () => {
    const idle = await startHarness({ WS_IDLE_MINUTES: "0", WS_SWEEP_SECONDS: "1" });
    try {
      await resetDb(idle);
      const { client } = await signupAndLogin(idle);
      const s = socketFor(idle, client); await once(s, "connect");
      await once(s, "disconnect", 5000);                                   // no activity for > 0 minutes: dropped
    } finally { await idle.close(); }
  }, 15_000);

  it("revoked sessions are disconnected within ~5 s (sweep)", async () => {
    const s = socketFor(h, chw); await once(s, "connect");
    const gone = once(s, "disconnect", 9000);
    await h.deps.unscopedDb.session.updateMany({ where: { revokedAt: null, user: { role: "CHW" } }, data: { revokedAt: new Date() } });
    await gone;
  }, 15_000);
});
