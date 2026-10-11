#!/usr/bin/env node
/* AidCare how-to video: records the real app (local stack + staged demo clinic), narrates it with an offline macOS voice,
   and joins everything into one 1080p MP4.

   Prerequisites: local stack running (npm run dev:stack, web on :3000), `python promo/video/stage_demo.py` (this script runs it),
   ffmpeg, macOS `say` with the Tessa voice.
   Run:  node promo/video/make.mjs [--cut full|chw] [--only s3,s4] [--voice Tessa] [--out output/AidCare_How_To.mp4]
   Scenes are cached in promo/video/.build/<scene>/; --only re-records just those scenes. */
import { chromium } from "playwright";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const BUILD = join(HERE, ".build");
const WEB = process.env.WEB_URL ?? "http://localhost:3000";
const API = process.env.API_URL ?? "http://localhost:4000/api/v1";
const PASSWORD = process.env.DEV_SEED_PASSWORD ?? "Dev-Seed-Passw0rd!";
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const VOICE = arg("--voice", "Tessa");
const OUT = resolve(ROOT, arg("--out", process.argv.includes("chw") ? "output/AidCare_CHW_How_To.mp4" : "output/AidCare_How_To.mp4"));
const ONLY = arg("--only", "")?.split(",").filter(Boolean);
const CUT = arg("--cut", "full");   // full: every mode · chw: community health worker mode only (no clinical support)
const W = 1280, H = 720, SCALE = 1.5;   // 1280x720 layout rendered at 1920x1080 (device-pixel screenshots, see Scene.start)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ── narration ───────────────────────────────────────────────────────────────────────────────────────────────────────────
function narrate(id, text) {
  const dir = join(BUILD, id); mkdirSync(dir, { recursive: true });
  const aiff = join(dir, "voice.aiff"), wav = join(dir, "voice.wav");
  execFileSync("say", ["-v", VOICE, "-r", "168", "-o", aiff, text]);
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", aiff, "-ar", "48000", "-ac", "2", wav]);
  return Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", wav]).toString().trim());
}

// ── overlays: caption lower-third + a visible pointer (headless recordings have no cursor) ─────────────────────────────
const OVERLAY = `(() => {
  const css = '#vid-cap{position:fixed;left:50%;bottom:104px;transform:translateX(-50%) translateY(12px);opacity:0;z-index:2147483646;'
   + 'background:rgba(3,43,32,.92);color:#fff;font:600 22px/1.3 system-ui,-apple-system,sans-serif;padding:12px 22px;border-radius:14px;'
   + 'box-shadow:0 8px 30px rgba(0,0,0,.25);transition:opacity .35s,transform .35s;max-width:900px;text-align:center;pointer-events:none}'
   + '#vid-cap.top{bottom:auto;top:330px}#vid-cap.on{opacity:1;transform:translateX(-50%) translateY(0)}#vid-cap b{color:#9ee6c4;font-weight:700}'
   + '#vid-ptr{position:fixed;width:26px;height:26px;margin:-13px 0 0 -13px;border-radius:50%;background:rgba(5,150,105,.35);border:2.5px solid #065f46;'
   + 'z-index:2147483647;pointer-events:none;transition:left .7s cubic-bezier(.4,0,.2,1),top .7s cubic-bezier(.4,0,.2,1),transform .15s}'
   + '#vid-ptr.down{transform:scale(.7);background:rgba(5,150,105,.7)}';
  // React hydration replaces <html>/<body> attributes and children it did not render, so keep re-applying (cheap).
  const add = () => {
    for (const e of document.querySelectorAll('textarea,input:not([spellcheck=false])')) e.spellcheck = false;   // no red squiggles under Hausa/Yoruba
    if (!document.body || document.getElementById('vid-ptr')) return;
    const s = document.createElement('style'); s.textContent = css; document.head.appendChild(s);
    const p = document.createElement('div'); p.id = 'vid-ptr';
    let pos = [640, 400]; try { pos = JSON.parse(sessionStorage.getItem('vid-ptr') || '[640,400]'); } catch {} p.style.left = pos[0] + 'px'; p.style.top = pos[1] + 'px';
    const c = document.createElement('div'); c.id = 'vid-cap'; document.body.append(p, c);
  };
  if (!window.__vidOverlay) { window.__vidOverlay = setInterval(add, 100); }
  add();
})();`;

class Scene {
  constructor(page, cdp, dir) { this.page = page; this.cdp = cdp; this.dir = dir; this.frames = []; this.t0 = 0; }
  // Frames are device-pixel screenshots taken back to back (~15-25 fps at 1080p). The CDP screencast would be smoother but
  // captures CSS pixels only (720p here), and CSS zoom breaks the app's full-height layout.
  async start() {
    this.on = true; this.t0 = Date.now() / 1000;
    this.loop = (async () => {
      while (this.on) {
        const t = Date.now() / 1000;
        try {
          const f = join(this.dir, `f${String(this.frames.length).padStart(5, "0")}.jpg`);
          await this.page.screenshot({ path: f, type: "jpeg", quality: 90, animations: "allow", caret: "initial" }); this.frames.push({ f, t });
        } catch { await sleep(30); }      // mid-navigation: try again
      }
    })();
  }
  async stop(minSeconds) {
    const left = minSeconds - (Date.now() / 1000 - this.t0);
    if (left > 0) await sleep(left * 1000);
    this.on = false; await this.loop; this.tEnd = Date.now() / 1000;
  }
  async caption(html, { top = false } = {}) {
    await this.page.evaluate(([h, top]) => { const c = document.getElementById("vid-cap"); if (!c) return; c.classList.remove("on"); setTimeout(() => { c.innerHTML = h; c.classList.toggle("top", top); if (h) c.classList.add("on"); }, h && c.innerHTML ? 250 : 0); }, [html, top]);
  }
  async pointTo(target, { click = true, pause = 650 } = {}) {
    const loc = typeof target === "string" ? this.page.locator(target).first() : target;
    await loc.scrollIntoViewIfNeeded(); const b = await loc.boundingBox();
    const x = b.x + b.width / 2, y = b.y + b.height / 2;
    await this.page.evaluate(([x, y]) => { const p = document.getElementById("vid-ptr"); p.style.left = x + "px"; p.style.top = y + "px"; try { sessionStorage.setItem("vid-ptr", JSON.stringify([x, y])); } catch {} }, [x, y]);
    await sleep(pause + 100);
    if (click) {
      await this.page.evaluate(() => document.getElementById("vid-ptr").classList.add("down")); await sleep(140);
      await this.page.evaluate(() => document.getElementById("vid-ptr").classList.remove("down"));
      await loc.click();
    }
  }
  async type(locator, text, delay = 42) { await this.pointTo(locator); await locator.pressSequentially(text, { delay }); }
  async scrollChat(px, ms = 1400) {
    await this.page.evaluate(async ([px, ms]) => {
      const el = [...document.querySelectorAll("*")].find((e) => /auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 10) || document.scrollingElement;
      const from = el.scrollTop, steps = Math.round(ms / 16);
      for (let i = 1; i <= steps; i++) { el.scrollTop = from + (px * (1 - Math.cos(Math.PI * i / steps))) / 2; await new Promise((r) => setTimeout(r, 16)); }
    }, [px, ms]);
  }
  async chatTop() { await this.page.evaluate(() => { for (const e of document.querySelectorAll("*")) if (/auto|scroll/.test(getComputedStyle(e).overflowY)) e.scrollTop = 0; }); }
  /** concat list with real per-frame durations; the last frame is held to the scene length */
  writeList(total) {
    const fs = this.frames; if (!fs.length) throw new Error("no frames recorded");
    const lines = [];
    fs.forEach((x, i) => {
      const next = i + 1 < fs.length ? fs[i + 1].t : Math.max(this.tEnd, fs[0].t + total);
      lines.push(`file '${x.f}'`, `duration ${Math.max(0.001, next - x.t).toFixed(3)}`);
    });
    lines.push(`file '${fs.at(-1).f}'`);
    writeFileSync(join(this.dir, "frames.txt"), lines.join("\n"));
    return Math.max(this.tEnd, fs[0].t + total) - fs[0].t;
  }
}

// ── title / end cards (rendered in the browser, so they share the pipeline) ──────────────────────────────────────────────
const card = (title, sub, foot = "") => `<!doctype html><html><head><meta charset="utf-8"><style>
  body{margin:0;height:100vh;display:grid;place-items:center;background:radial-gradient(1200px 600px at 30% 20%,#0b7a5a,#032b20 70%);font-family:system-ui,-apple-system,sans-serif;color:#fff;overflow:hidden}
  .w{text-align:center;animation:in 1s ease-out both}.logo{display:inline-grid;place-items:center;width:84px;height:84px;border-radius:22px;background:#fff;color:#065f46;font:800 52px/1 system-ui;margin-bottom:26px;box-shadow:0 12px 40px rgba(0,0,0,.3)}
  h1{font-size:64px;margin:0 0 14px;letter-spacing:-1px}p{font-size:28px;margin:0 auto;max-width:900px;color:#cfe9dc;line-height:1.35}
  .langs{margin-top:30px;display:flex;gap:12px;justify-content:center;flex-wrap:wrap}.langs span{border:1.5px solid rgba(255,255,255,.45);border-radius:999px;padding:8px 18px;font-size:20px;animation:in .8s ease-out both}
  .foot{position:fixed;bottom:34px;left:0;right:0;text-align:center;font-size:17px;color:#9fcbb8}
  @keyframes in{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:none}}#vid-ptr{display:none}</style></head>
  <body><div class="w"><div class="logo">A</div><h1>${title}</h1><p>${sub}</p></div><div class="foot">${foot}</div></body></html>`;

// ── scenes ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
const demo = () => JSON.parse(readFileSync(join(HERE, ".demo.json"), "utf8"));
const SRC = { ha: "49b8b7ae-1678-4779-a6b4-c8dac8a4f99e", yo: "d1e3590c-ee23-40e4-8744-83f89196b447", child: "afb1f4c5-6c00-465c-a582-106dab6b7152",
  guided: "5c670789-2ac9-4833-a981-8f3b69e26ad3", voice: "fe240c7e-96a4-4dc5-acc8-ad326353ffe6", clinical: "a2e720a7-5f06-4dfc-b269-23a57656390c" };

const SCENES = [
  { id: "s0-title", who: null, cuts: ["full"],
    say: "This is AidCare. It helps community health workers decide how urgent an illness is, and what to do next, in Hausa, Yoruba, Igbo, Pidgin, or English.",
    async run(s) {
      await s.page.setContent(card("AidCare", "Triage support for community health workers — in your patient's language",
        "Decision support only · follows Nigeria's National Standing Orders"));
      await s.page.evaluate(OVERLAY); await s.start();
      await s.page.evaluate(() => { const l = document.createElement("div"); l.className = "langs";
        l.innerHTML = ["Hausa", "Yorùbá", "Igbo", "Pidgin", "English"].map((x, i) => `<span style="animation-delay:${0.8 + i * 0.35}s">${x}</span>`).join("");
        document.querySelector(".w").appendChild(l); });
    } },
  { id: "s1-patient", who: "chw", url: "/app",
    say: "Sign in, and open your patient. Allergies and consent are always in view. Tap Start triage, and choose the language your patient speaks.",
    async run(s, d) {
      await s.start(); await s.caption("Open your patient"); await sleep(1200);
      await s.pointTo(s.page.locator('a[href^="/app/patients/"]', { hasText: "Fatima Yusuf" }).first()); await s.page.waitForURL(/patients\//); await sleep(1600);
      await s.caption("Start triage, in the patient's language");
      await s.pointTo(s.page.getByRole("button", { name: "Start triage" })); await sleep(900);
      const sel = s.page.getByLabel("Language", { exact: true }); await s.pointTo(sel, { click: false }); await sel.selectOption("HA"); await sleep(1000);
      await s.pointTo(s.page.getByRole("button", { name: "Create" })); await s.page.waitForURL(/consultations\//); await sleep(800);
    } },
  { id: "s2-describe", who: "chw", url: (d) => `/app/patients/${d.patients.fatima}`,
    say: "Type, or say, what the patient tells you, in their own words. Here, in Hausa: severe chest pain, and she cannot breathe well.",
    async run(s) {
      await s.page.getByRole("button", { name: "Start triage" }).click();
      await s.page.getByLabel("Language", { exact: true }).selectOption("HA"); await s.page.getByRole("button", { name: "Create" }).click();
      await s.page.waitForURL(/consultations\//); await sleep(1200);
      await s.start(); await s.caption("Describe the symptoms — in Hausa here", { top: true });
      await s.pointTo(s.page.getByRole("button", { name: "Type" })); await sleep(500);
      await s.type(s.page.getByPlaceholder("Describe the symptoms…"), "tana da ciwon kirji mai tsanani kuma ba ta iya numfashi sosai", 55);
      await sleep(400); await s.pointTo(s.page.getByRole("button", { name: "Send" }), { click: false });
    } },
  { id: "s3-result", who: "chw", url: (d) => `/app/consultations/${d.consultations[SRC.ha]}`,
    say: "AidCare answers in seconds. Fixed safety rules from Nigeria's National Standing Orders check for danger signs, so an emergency is flagged even if the AI misses it. The instruction is in the patient's language, with English beside it, where to refer, and the next steps.",
    async run(s) {
      await s.chatTop(); await s.start(); await s.caption("<b>Act now</b> — danger signs checked against the National Standing Orders"); await sleep(4200);
      await s.caption("Advice in Hausa, with the English beside it"); await sleep(3200);
      await s.pointTo(s.page.getByRole("button", { name: /Show more steps/ })); await sleep(700);
      await s.caption("Where to refer, and the next steps"); await s.scrollChat(320, 1800); await sleep(1600);
      await s.scrollChat(200, 1200);
    } },
  { id: "s4-voice", who: "chw", url: (d) => `/app/consultations/${d.consultations[SRC.voice]}`,
    say: "Prefer to talk? Press Speak, and describe the illness, in Pidgin or any supported language. AidCare transcribes it, and triages it the same way. Tap Listen, to have the advice read aloud.",
    async run(s) {
      await s.chatTop(); await s.start(); await s.caption("Speak instead of typing");
      await s.pointTo(s.page.getByRole("button", { name: "Speak" }), { click: false }); await sleep(2200);
      await s.caption("A spoken Pidgin message, transcribed"); await s.pointTo(s.page.getByText(/Abeg, Dr/).first(), { click: false }); await sleep(3200);
      await s.caption("Tap <b>Listen</b> to hear the advice"); await s.pointTo(s.page.getByRole("button", { name: "Listen" }).first(), { click: false }); await sleep(1500);
    } },
  { id: "s5-children", who: "chw", url: (d) => `/app/consultations/${d.consultations[SRC.yo]}`,
    say: "It works for children too. In Yoruba, diarrhoea with sunken eyes is flagged as severe dehydration. And when more detail is needed, it asks a simple follow-up question first.",
    async run(s, d) {
      await s.chatTop(); await s.start(); await s.caption("Yorùbá: a child with diarrhoea and sunken eyes"); await sleep(3600);
      await s.page.goto(WEB + `/app/consultations/${d.consultations[SRC.guided]}`); await sleep(700); await s.chatTop();
      await s.caption("Follow-up questions when needed"); await s.pointTo(s.page.getByText("How long have you had these symptoms?"), { click: false }); await sleep(2600);
    } },
  { id: "s6-report", who: "chw", url: (d) => `/app/consultations/${d.consultations[SRC.child]}`,
    say: "When you refer, download a report, copy the referral note, or share it on WhatsApp, so the receiving facility knows exactly what you found.",
    async run(s, d) {
      await s.chatTop(); await s.start(); await s.caption("Referring? Share what you found");
      await s.pointTo(s.page.getByRole("button", { name: "More options" })); await sleep(900);
      for (const n of [/report|PDF/i, /referral note|Copy/i, /WhatsApp/i]) { await s.pointTo(s.page.getByRole("button", { name: n }).first(), { click: false, pause: 500 }); await sleep(450); }
      await s.page.keyboard.press("Escape"); await sleep(300);
      await s.page.setContent(`<html><body style="margin:0;height:100vh;display:grid;place-items:center;background:#e9efec"><img src="data:image/png;base64,${d.reportPng}" style="height:94vh;box-shadow:0 18px 50px rgba(0,0,0,.25);border-radius:6px;animation:in .7s ease-out both"><style>@keyframes in{from{opacity:0;transform:translateY(24px)}}</style></body></html>`);
      await s.page.evaluate(OVERLAY); await s.caption("The referral report (PDF)"); await sleep(3000);
    } },
  { id: "s7-clinical", who: "clinician", cuts: ["full"], url: (d) => `/app/consultations/${d.consultations[SRC.clinical]}`,
    say: "Clinicians get decision support. AidCare reads uploaded lab results, flags allergies, cites the national guidelines, and shows whether medicines are on Nigeria's Essential Medicines List.",
    async run(s) {
      await s.chatTop(); await s.start(); await s.caption("Clinical mode: decision support for clinicians"); await sleep(1500);
      await s.pointTo(s.page.getByText("sulfa drugs").first(), { click: false }); await s.caption("Allergies flagged"); await sleep(1500);
      await s.caption("Safety rules cite the National Standing Orders"); await sleep(1800);
      await s.scrollChat(900, 3500); await s.caption("Possible conditions, lab findings, guideline sources"); await sleep(1400);
      await s.scrollChat(1100, 3500); await s.caption("Essential Medicines List availability"); await sleep(1200);
    } },
  { id: "s8-public", who: "public", url: "/triage",
    say: "Anyone can also check symptoms on the public page. No account, and nothing stored. In an emergency, it says so clearly, and shows the number to call.",
    async run(s) {
      await s.start(); await s.caption("Public symptom check — no account, nothing stored"); await sleep(800);
      await s.pointTo(s.page.getByRole("button", { name: "I understand" })); await sleep(500);
      await s.pointTo(s.page.getByRole("button", { name: "Nigerian Pidgin" })); await sleep(500);
      await s.type(s.page.getByRole("textbox").first(), "my papa fall down, e no dey wake, e no fit talk", 45);
      await s.pointTo(s.page.getByRole("button", { name: /Continue|Continue/ }).first());
      await s.page.getByTestId("pub-result").waitFor({ timeout: 20000 }); await s.caption("Clear next steps — and <b>Call 112</b>");
      await sleep(600); await s.pointTo(s.page.getByRole("link", { name: /112/ }).first(), { click: false }); await sleep(1500);
    } },
  { id: "s9-end", who: null, cuts: ["full"],
    say: "AidCare. Safer triage, in your patient's language. It supports, and never replaces, a qualified health worker.",
    async run(s) {
      await s.page.setContent(card("AidCare", "Safer triage, in your patient's language.", "Decision support only — always confirm with a qualified health worker · aidcare.pidoxy.com"));
      await s.page.evaluate(OVERLAY); await s.start();
    } },
];

// Community-health-worker cut: its own opening and closing; everything else is shared with the full cut.
SCENES.unshift({ id: "s0-title-chw", who: null, cuts: ["chw"],
  say: "This is AidCare for community health workers. It follows Nigeria's National Standing Orders, and helps you decide how urgent an illness is, and what to do next, in Hausa, Yoruba, Igbo, Pidgin, or English.",
  async run(s) {
    await s.page.setContent(card("AidCare", "For community health workers — strictly the National Standing Orders, in your patient's language",
      "Decision support only · CHEW, CHO and JCHEW National Standing Orders"));
    await s.page.evaluate(OVERLAY); await s.start();
    await s.page.evaluate(() => { const l = document.createElement("div"); l.className = "langs";
      l.innerHTML = ["Hausa", "Yorùbá", "Igbo", "Pidgin", "English"].map((x, i) => `<span style="animation-delay:${0.8 + i * 0.35}s">${x}</span>`).join("");
      document.querySelector(".w").appendChild(l); });
  } });
SCENES.push({ id: "s9-end-chw", who: null, cuts: ["chw"],
  say: "AidCare for community health workers. Strictly the National Standing Orders, in your patient's language. It supports, and never replaces, a qualified health worker.",
  async run(s) {
    await s.page.setContent(card("AidCare", "Strictly the National Standing Orders. In your patient's language.", "Decision support only — always confirm with a qualified health worker · aidcare.pidoxy.com"));
    await s.page.evaluate(OVERLAY); await s.start();
  } });
const inCut = (sc) => (sc.cuts ?? ["full", "chw"]).includes(CUT);

// ── main ────────────────────────────────────────────────────────────────────────────────────────────────────────────────
async function login(browser, email, path) {
  const ctx = await browser.newContext({ baseURL: WEB, viewport: { width: W, height: H } }); const p = await ctx.newPage();
  await p.goto("/login"); await p.getByLabel("Email").fill(email); await p.getByLabel("Password").fill(PASSWORD);
  await p.getByRole("button", { name: "Sign in" }).click(); await p.waitForURL(/\/app/, { timeout: 30000 });
  await ctx.storageState({ path }); await ctx.close();
}

async function main() {
  for (const bin of ["ffmpeg", "ffprobe", "say", "pdftoppm"]) if (spawnSync("which", [bin]).status) throw new Error(`${bin} not found`);
  mkdirSync(BUILD, { recursive: true }); mkdirSync(dirname(OUT), { recursive: true });
  if (!ONLY?.length || !existsSync(join(HERE, ".demo.json"))) execFileSync("python3", [join(HERE, "stage_demo.py")], { stdio: "inherit" });
  const d = demo();
  const browser = await chromium.launch({ channel: "chrome" });
  const auth = { chw: join(BUILD, "chw.json"), clinician: join(BUILD, "clinician.json") };
  await login(browser, "promo-chw@demo.aidcare.test", auth.chw);
  await login(browser, "promo-clinician@demo.aidcare.test", auth.clinician);

  { // the referral report, rendered for the report scene
    const ctx = await browser.newContext({ storageState: auth.chw });
    const r = await ctx.request.get(`${API}/consultations/${d.consultations[SRC.child]}/report.pdf`); if (!r.ok()) throw new Error(`report.pdf ${r.status()}`);
    const pdf = join(BUILD, "report.pdf"); writeFileSync(pdf, await r.body());
    execFileSync("pdftoppm", ["-png", "-r", "110", "-f", "1", "-l", "1", "-singlefile", pdf, join(BUILD, "report")]);
    d.reportPng = readFileSync(join(BUILD, "report.png")).toString("base64"); await ctx.close();
  }

  for (const sc of SCENES) {
    if (!inCut(sc) || (ONLY?.length && !ONLY.some((o) => sc.id.startsWith(o)))) continue;
    const dir = join(BUILD, sc.id); rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
    const voice = narrate(sc.id, sc.say);
    const ctx = await browser.newContext({ baseURL: WEB, viewport: { width: W, height: H }, deviceScaleFactor: SCALE,
      storageState: sc.who && sc.who !== "public" ? auth[sc.who] : { cookies: [], origins: [] } });
    await ctx.addInitScript(OVERLAY);
    await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: WEB });
    const page = await ctx.newPage();
    if (sc.who === "public") await page.addInitScript(() => localStorage.removeItem("aid_pub_ack_v1"));
    const url = typeof sc.url === "function" ? sc.url(d) : sc.url;
    if (url) { await page.goto(url); await page.waitForLoadState("networkidle").catch(() => {}); await sleep(600); }
    const s = new Scene(page, await ctx.newCDPSession(page), dir);
    await sc.run(s, d);
    await s.stop(voice + 0.9);
    const len = s.writeList(voice + 0.9);
    // video (held/padded to the narration) + narration starting 0.35 s in
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", join(dir, "frames.txt"), "-i", join(dir, "voice.wav"),
      "-filter_complex", `[0:v]scale=1920:1080:flags=lanczos,fps=30,format=yuv420p,fade=t=in:st=0:d=0.25[v];[1:a]adelay=350|350,apad[a]`,
      "-map", "[v]", "-map", "[a]", "-t", len.toFixed(2), "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-c:a", "aac", "-b:a", "160k", join(dir, "scene.mp4")]);
    console.log(`${sc.id}: ${len.toFixed(1)} s (${s.frames.length} frames, narration ${voice.toFixed(1)} s)`);
    await ctx.close();
  }
  await browser.close();

  const list = SCENES.filter(inCut).map((s) => `file '${join(BUILD, s.id, "scene.mp4")}'`).join("\n");
  writeFileSync(join(BUILD, "scenes.txt"), list);
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", join(BUILD, "scenes.txt"),
    "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", OUT]);
  const dur = execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", OUT]).toString().trim();
  console.log(`\nwrote ${OUT} (${Number(dur).toFixed(1)} s)`);
}

main().catch((e) => { console.error(e); process.exit(1); });
