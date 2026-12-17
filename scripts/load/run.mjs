#!/usr/bin/env node
// Load test (NFR-15, TC-PERF-01): N health workers working at once against a running stack.
// Each virtual user loops: open the patient list → start a triage consultation → send a text turn (engine + DB + safety layer)
// → read the messages back. Reports p50/p95/max and errors per step, and fails if the text-turn p95 is over the budget.
//
//   FAKE_LLM_LATENCY_MS=1500 scripts/dev-stack.sh          (fake AI that answers about as slowly as a real model)
//   RATE_LIMIT_ENABLED=false ORG_DAILY_AI_TURNS=100000     (so the limits under test are capacity, not abuse controls)
//   node scripts/load/run.mjs --users 25 --seconds 60
//
// Signs in once as the demo health worker (npm run dev:seed -w services/api) and shares the session, as one shift's devices would.
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const API = (process.env.API_URL ?? "http://localhost:4000").replace(/\/$/, "") + "/api/v1";
const USERS = Number(arg("users", 25)); const SECONDS = Number(arg("seconds", 60)); const P95_BUDGET_MS = Number(arg("p95", 15_000));
const EMAIL = process.env.LOAD_EMAIL ?? "chw@demo.aidcare.test"; const PASSWORD = process.env.DEV_SEED_PASSWORD ?? "Dev-Seed-Passw0rd!";
const COMPLAINTS = ["fever and headache for two days", "cough for one week, no fever", "child has diarrhoea since morning, still drinking", "pain when passing urine", "rash on the arms, itchy"];

let cookie = ""; let csrf = "";
async function call(method, path, body) {
  const headers = { origin: "http://localhost:3000", cookie, ...(body ? { "content-type": "application/json" } : {}), ...(method !== "GET" ? { "x-csrf-token": csrf } : {}) };
  const r = await fetch(API + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  for (const sc of r.headers.getSetCookie?.() ?? []) {
    const [kv] = sc.split(";"); const [k, v] = kv.split("=");
    cookie = [...cookie.split("; ").filter((c) => c && !c.startsWith(`${k}=`)), `${k}=${v}`].join("; ");
    if (k.endsWith("aid_csrf")) csrf = decodeURIComponent(v);
  }
  const text = await r.text();
  return { status: r.status, json: text ? JSON.parse(text) : null };
}

const stats = new Map();
const rec = (step, ms, ok) => { const s = stats.get(step) ?? { t: [], err: 0 }; s.t.push(ms); if (!ok) s.err++; stats.set(step, s); };
async function timed(step, fn) {
  const t = performance.now();
  try { const r = await fn(); const ok = r.status >= 200 && r.status < 300; rec(step, performance.now() - t, ok); if (!ok) errors.push(`${step}: ${r.status} ${r.json?.error?.code ?? ""}`); return r; }
  catch (e) { rec(step, performance.now() - t, false); errors.push(`${step}: ${e.message}`); return null; }
}
const errors = [];
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)] : 0; };

const login = await call("POST", "/auth/login", { email: EMAIL, password: PASSWORD });
if (login.status !== 200) { console.error(`login failed (${login.status}); run the dev seed first`); process.exit(2); }
const patients = (await call("GET", "/patients?limit=20")).json.items;
if (!patients.length) { console.error("no patients; run the dev seed first"); process.exit(2); }

const end = Date.now() + SECONDS * 1000; let turns = 0;
async function user(n) {
  let i = 0;
  while (Date.now() < end) {
    await timed("list patients", () => call("GET", "/patients?limit=25"));
    const c = await timed("start consultation", () => call("POST", "/consultations", { patientId: patients[(n + i) % patients.length].id, mode: "TRIAGE", languageSetting: "EN" }));
    if (c?.json?.id) {
      const t = await timed("text turn", () => call("POST", `/consultations/${c.json.id}/turns`, { clientMsgId: `load-${n}-${i}-${Date.now()}`, text: COMPLAINTS[(n + i) % COMPLAINTS.length], inputType: "TEXT" }));
      if (t?.status === 201) turns++;
      await timed("read messages", () => call("GET", `/consultations/${c.json.id}/messages`));
    }
    i++;
  }
}
const t0 = Date.now();
console.log(`${USERS} users for ${SECONDS} s against ${API}`);
await Promise.all(Array.from({ length: USERS }, (_, n) => user(n)));
const secs = (Date.now() - t0) / 1000;

console.log(`\n${"step".padEnd(20)}${"n".padStart(6)}${"p50 ms".padStart(10)}${"p95 ms".padStart(10)}${"max ms".padStart(10)}${"errors".padStart(8)}`);
for (const [step, s] of stats) console.log(`${step.padEnd(20)}${String(s.t.length).padStart(6)}${pct(s.t, 50).toFixed(0).padStart(10)}${pct(s.t, 95).toFixed(0).padStart(10)}${Math.max(...s.t).toFixed(0).padStart(10)}${String(s.err).padStart(8)}`);
const turnP95 = pct(stats.get("text turn")?.t ?? [], 95);
const errCount = [...stats.values()].reduce((n, s) => n + s.err, 0);
console.log(`\n${turns} triage turns in ${secs.toFixed(0)} s (${(turns / secs * 60).toFixed(0)} a minute; pilot sizing is ~5,000 consultations a month)`);
if (errors.length) console.log(`errors (first 5): ${[...new Set(errors)].slice(0, 5).join(" · ")}`);
const pass = turnP95 <= P95_BUDGET_MS && errCount === 0;
console.log(`text turn p95 ${turnP95.toFixed(0)} ms (budget ${P95_BUDGET_MS} ms), ${errCount} errors → ${pass ? "PASS" : "FAIL"}`);
process.exit(pass ? 0 : 1);
