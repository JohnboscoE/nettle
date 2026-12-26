// Records one silent clip per scene from the live site (CDP screencast, 1920x1080), timed to vo/durations.json.
// Waits on the chain/relayer are cut (frames dropped) and marked on screen. Usage: node record.mjs [only-id ...]
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FF = execFileSync("python", ["-c", "import imageio_ffmpeg as f;print(f.get_ffmpeg_exe())"], { encoding: "utf8" }).trim();
const SITE = "https://nettle-orpin.vercel.app/";
const PORT = 9355;
const PAD = 0.6; // seconds of picture after each scene's narration
const scenes = JSON.parse(fs.readFileSync(path.join(HERE, "scenes.json"), "utf8"));
const durs = JSON.parse(fs.readFileSync(path.join(HERE, "vo/durations.json"), "utf8"));
const only = process.argv.slice(2);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const profile = fs.mkdtempSync(path.join(os.tmpdir(), "nettle-video-"));
const chrome = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", ["--headless=new", `--remote-debugging-port=${PORT}`,
  "--hide-scrollbars", "--force-device-scale-factor=1.5", `--user-data-dir=${profile}`, "about:blank"], { stdio: "ignore" });
let ws;
for (let i = 0; i < 80 && !ws; i++) {
  try { const t = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find((x) => x.type === "page"); if (t) ws = new WebSocket(t.webSocketDebuggerUrl); } catch {}
  if (!ws) await sleep(250);
}
await new Promise((r) => ws.addEventListener("open", r));
let seq = 0;
const pending = new Map();
let rec = null; // { dir, frames: [{file,t}], t0, pausedAt, pausedTotal, n }
let lastFrame = null;
ws.addEventListener("message", (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  if (m.method === "Page.screencastFrame") {
    send("Page.screencastFrameAck", { sessionId: m.params.sessionId });
    lastFrame = m.params.data;
    if (rec && rec.pausedAt == null) saveFrame(m.params.data);
  }
});
const send = (method, params = {}) => new Promise((r) => { const id = ++seq; pending.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (expr) => (await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true })).result.result?.value;

const vnow = () => (Date.now() - rec.t0 - rec.pausedTotal) / 1000;
function saveFrame(b64) {
  const file = path.join(rec.dir, `${String(rec.n++).padStart(5, "0")}.jpg`);
  fs.writeFileSync(file, Buffer.from(b64, "base64"));
  rec.frames.push({ file, t: vnow() });
}
async function grab() { const s = await send("Page.captureScreenshot", { format: "jpeg", quality: 90 }); return s.result.data; }
async function start(id) {
  const dir = path.join(HERE, "clips", id);
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const first = await grab();
  rec = { id, dir, frames: [], t0: Date.now(), pausedAt: null, pausedTotal: 0, n: 0 };
  saveFrame(first);
}
function pause() { rec.pausedAt = Date.now(); }
async function resume(label) {
  if (label) await ev(`(()=>{let d=document.getElementById("__cut");if(!d){d=document.createElement("div");d.id="__cut";document.body.appendChild(d)}
    d.style.cssText="position:fixed;top:64px;right:20px;z-index:99999;font:500 13px/1 ui-monospace,Consolas,monospace;color:#e6ebf5;background:rgba(10,14,24,.92);border:1px solid rgba(94,234,212,.45);border-radius:999px;padding:9px 14px;transition:opacity .6s";
    d.textContent=${JSON.stringify(label)};d.style.opacity="1";setTimeout(()=>d.style.opacity="0",3200)})()`);
  await sleep(120);
  const f = await grab();
  rec.pausedTotal += Date.now() - rec.pausedAt; rec.pausedAt = null;
  saveFrame(f);
}
async function holdUntil(v) { while (vnow() < v) await sleep(50); }
async function finish(T) {
  await holdUntil(T);
  saveFrame(await grab());
  const end = vnow();
  const list = rec.frames.map((f, i) => `file '${f.file.replace(/\\/g, "/")}'\nduration ${Math.max(0.001, (i + 1 < rec.frames.length ? rec.frames[i + 1].t : end) - f.t).toFixed(4)}`).join("\n")
    + `\nfile '${rec.frames.at(-1).file.replace(/\\/g, "/")}'\n`;
  fs.writeFileSync(path.join(rec.dir, "list.txt"), list);
  const out = path.join(HERE, "clips", `${rec.id}.mp4`);
  execFileSync(FF, ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", path.join(rec.dir, "list.txt"),
    "-vf", "scale=1920:1080:flags=lanczos,fps=30,format=yuv420p", "-t", end.toFixed(3), "-c:v", "libx264", "-preset", "medium", "-crf", "18", out]);
  console.log(`${rec.id.padEnd(12)} ${end.toFixed(2)}s  (${rec.frames.length} frames)`);
  rec = null;
  return end;
}

const waitText = async (sel, re, ms = 150_000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const t = await ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});return e?e.innerText:null})()`);
    if (t && re.test(t)) return (Date.now() - t0) / 1000;
    await sleep(400);
  }
  throw new Error(`timeout waiting for ${sel} ${re}`);
};
const top = (sel) => ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});return e.getBoundingClientRect().top+scrollY})()`);
const bottom = (sel) => ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});return e.getBoundingClientRect().bottom+scrollY})()`);
const scrollTo = (y, ms) => ev(`new Promise(r=>{document.documentElement.style.scrollBehavior="auto";const y0=scrollY,y1=Math.max(0,Math.min(${y},document.documentElement.scrollHeight-innerHeight)),t0=performance.now(),d=${ms};
  const e=t=>t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2;(function f(now){const p=Math.min(1,(now-t0)/d);scrollTo(0,y0+(y1-y0)*e(p));p<1?requestAnimationFrame(f):r(true)})(t0)})`);
const click = (scope, label) => ev(`(()=>{const b=[...document.querySelectorAll(${JSON.stringify(scope + " button")})].find(x=>x.textContent.trim()===${JSON.stringify(label)});if(!b)return false;b.click();return true})()`);
const cutLabel = (s, what) => `cut · ${Math.round(s)} s ${what}`;
let onSite = false;
const navigate = async (url) => { onSite = url === SITE; await send("Page.navigate", { url }); await sleep(2500); };
const siteReady = async () => { await navigate(SITE); await waitText("#top", /\$4\.2M/); await ev(`document.documentElement.style.scrollBehavior="auto";scrollTo(0,0)`); await sleep(1500); };

await send("Runtime.enable");
await send("Page.enable");
await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 720, deviceScaleFactor: 1.5, mobile: false });
await send("Page.startScreencast", { format: "jpeg", quality: 88, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1 });

const S = {
  async intro(T) { await navigate(pathToFileURL(path.join(HERE, "intro.html")).href); await sleep(800); await start("01-problem"); await ev(`play(${T})`); },
  async hero(T) { await siteReady(); await start("02-hero"); await holdUntil(T * 0.55); await scrollTo(120, 2500); },
  async how(T) {
    await start("03-how");
    const y0 = (await top("#how")) - 70, y1 = (await bottom("#how")) - 720;
    await scrollTo(y0 + 140, 1600); await holdUntil(2.2); await click("#how", "Net it");
    await holdUntil(T * 0.45); await scrollTo(Math.max(y0, y1), Math.max(1000, (T * 0.55 - 1.5) * 1000));
  },
  async rounds(T) {
    await start("04-rounds");
    await scrollTo((await top("#rounds")) - 70, 1600);
    pause(); const w = await waitText("[data-testid=phase-1]", /Failed/); await waitText("[data-testid=phase-0]", /Settled/);
    await resume(w > 1.5 ? cutLabel(w, "reading phases from chain 97") : null);
  },
  async deskA(T) {
    await start("05-desk-a");
    await scrollTo((await top("#desks")) - 70, 1500);
    await holdUntil(2.2);
    await click("#desks", "Decrypt desk A's net");
    await sleep(600);
    pause(); const w = await waitText("[data-testid=own-view]", /You owe \$80,000/);
    await resume(cutLabel(w, "for the Zama relayer to decrypt desk A's net"));
    await holdUntil(T * 0.36);
    await ev(`document.querySelector("[data-testid=locked-tile]").scrollIntoView({block:"nearest",behavior:"smooth"})`);
    await sleep(700);
    await ev(`document.querySelector("[data-testid=locked-tile] button").click()`);
    await sleep(500);
    pause(); const w2 = await waitText("[data-testid=locked-tile]", /Refused[\s\S]*not authorized/);
    await resume(w2 > 1.5 ? cutLabel(w2, "for the refusal") : null);
  },
  async deskB(T) {
    await start("06-desk-b");
    await click("#desks", "Round 1"); await sleep(500); await click("#desks", "B"); await sleep(500);
    await click("#desks", "Check desk B's pairs"); await sleep(500);
    pause(); const w = await waitText("[data-testid=own-view]", /B→C disagreed/);
    await resume(cutLabel(w, "for desk B's pair results to decrypt"));
  },
  async verify(T) {
    await start("07-public");
    await scrollTo((await top("#verify")) - 70, 1500); await sleep(400);
    await click("#verify", "Read the public results"); await sleep(500);
    pause(); const w = await waitText("[data-testid=public-facts]", /\$4,200,000[\s\S]*\$180,000/);
    await resume(cutLabel(w, "for the public decryption"));
  },
  async privacy(T) {
    await start("08-attacker");
    const y0 = (await top("#privacy")) - 70;
    await scrollTo(y0, 1500);
    const g = await ev(`(()=>{const r=[...document.querySelectorAll("[data-testid=attacks] *")].find(e=>e.children.length===0&&/Same gas/.test(e.textContent));return r?r.getBoundingClientRect().top+scrollY:null})()`);
    await holdUntil(T * 0.25);
    if (g) await scrollTo(g - 300, 2500);
  },
  async audit(T) {
    await start("09-audit");
    await scrollTo((await top("#audit")) - 70, 1500); await sleep(400);
    await click("#audit", "Run live on BSC testnet"); await sleep(500);
    pause(); const w = await waitText("[data-testid=audit-result]", /Outsiders:\s*0/);
    await waitText("[data-testid=audit-source]", /LIVE/i);
    await resume(cutLabel(w, "reading access-list events from BSC testnet"));
    const o = await ev(`(()=>{const e=[...document.querySelectorAll("#audit p")].find(p=>/Outsiders:/.test(p.textContent));return e?e.getBoundingClientRect().top+scrollY:null})()`);
    await holdUntil(T * 0.45);
    if (o) await scrollTo(o - 420, 2000);
  },
  async outro(T) { await navigate(pathToFileURL(path.join(HERE, "outro.html")).href); await sleep(800); await start("10-close"); await ev(`play(${T})`); },
};

const timing = {};
for (const s of scenes) {
  if (only.length && !only.includes(s.id)) continue;
  const T = durs[s.id] + PAD;
  if (!["intro", "hero", "outro"].includes(s.visual) && !onSite) await siteReady(); // a standalone re-shoot needs the page
  await S[s.visual](T);
  timing[s.id] = await finish(T);
}
fs.writeFileSync(path.join(HERE, "clips", "timing.json"), JSON.stringify({ ...(fs.existsSync(path.join(HERE, "clips", "timing.json")) ? JSON.parse(fs.readFileSync(path.join(HERE, "clips", "timing.json"), "utf8")) : {}), ...timing }, null, 1));
ws.close(); chrome.kill();
try { fs.rmSync(profile, { recursive: true, force: true }); } catch {}
