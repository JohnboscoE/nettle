// Screenshots of the live site, taken only once each state has been checked. Doubles as an end-to-end test of the
// deployed site against BSC testnet and the Zama relayer: every shot waits for the text it is meant to show, and the
// script exits 1 if any check fails (the shot is still taken, so a failure is visible too).
//
//   node scripts/screenshots.mjs                         # the deployed site, into docs/shots/
//   node scripts/screenshots.mjs --url http://localhost:4173/ --out /tmp/shots
//   CHROME="/path/to/chrome" node scripts/screenshots.mjs
//
// Needs Node 22+ (built-in fetch and WebSocket) and a local Chrome or Chromium. No npm packages. It reads the chain
// and asks the relayer to decrypt with the public demo desk keys; it sends no transactions and connects no wallet.
import { spawn, execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const arg = (name, dflt) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : dflt; };
const URL_ = arg("url", "https://nettle-orpin.vercel.app/");
const OUT = path.resolve(arg("out", "docs/shots"));
const PORT = Number(arg("port", "9344"));

function findChrome() {
  const candidates = [
    process.env.CHROME,
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser",
  ];
  const found = candidates.find((c) => c && fs.existsSync(c));
  if (!found) throw new Error("No Chrome found: set CHROME to its path");
  return found;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.mkdirSync(OUT, { recursive: true });
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "nettle-shots-"));
const chrome = spawn(findChrome(), ["--headless=new", `--remote-debugging-port=${PORT}`, "--hide-scrollbars",
  `--user-data-dir=${profile}`, "about:blank"], { stdio: "ignore" });

let ws;
for (let i = 0; i < 80 && !ws; i++) {
  try {
    const t = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find((x) => x.type === "page");
    if (t) ws = new WebSocket(t.webSocketDebuggerUrl);
  } catch {}
  if (!ws) await sleep(250);
}
if (!ws) throw new Error("Chrome did not open its debugging port");
await new Promise((r) => ws.addEventListener("open", r));
let seq = 0;
const pending = new Map();
const errors = [];
ws.addEventListener("message", (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  if (m.method === "Runtime.exceptionThrown") errors.push((m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text).slice(0, 300));
});
const send = (method, params = {}) => new Promise((r) => { const id = ++seq; pending.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (expr) => (await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true })).result.result?.value;
const text = (sel) => `(()=>{const e=document.querySelector(${JSON.stringify(sel)});return e?e.innerText:null})()`;
const click = (scope, label) => ev(`(()=>{const b=[...document.querySelectorAll(${JSON.stringify(scope + " button")})].find(x=>x.textContent.trim()===${JSON.stringify(label)});if(!b)return false;b.scrollIntoView({block:"center"});b.click();return true})()`);

async function waitFor(sel, re, ms = 120_000) {
  const t0 = Date.now();
  let last = null;
  while (Date.now() - t0 < ms) {
    last = await ev(text(sel));
    if (last && re.test(last)) return { ok: true, seen: last, seconds: (Date.now() - t0) / 1000 };
    await sleep(1000);
  }
  return { ok: false, seen: last, seconds: (Date.now() - t0) / 1000 };
}

async function shoot(file, sel) {
  await ev(`document.querySelector(${JSON.stringify(sel)}).scrollIntoView({block:"start"})`);
  await sleep(1200); // let reveal animations settle
  const r = await ev(`(()=>{const b=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(),m=24,x=Math.max(0,b.left+scrollX-m),y=Math.max(0,b.top+scrollY-m);return {x,y,width:Math.min(document.documentElement.scrollWidth-x,b.width+2*m),height:b.height+2*m}})()`);
  const shot = await send("Page.captureScreenshot", { format: "jpeg", quality: 80, captureBeyondViewport: true, clip: { ...r, scale: 1 } });
  fs.writeFileSync(path.join(OUT, file), Buffer.from(shot.result.data, "base64"));
}

const shots = [];
async function step({ file, shows, capture, act, check }) {
  if (act) await act();
  const results = [];
  for (const [sel, re] of check) results.push({ selector: sel, expect: String(re), ...(await waitFor(sel, re)) });
  await shoot(file, capture);
  const ok = results.every((r) => r.ok);
  shots.push({ file, shows, ok, checks: results.map(({ selector, expect, ok, seconds, seen }) => ({ selector, expect, ok, seconds, seen: ok ? undefined : seen })) });
  console.log(`${ok ? "PASS" : "FAIL"}  ${file.padEnd(24)} ${shows}${ok ? "" : `\n      saw: ${JSON.stringify(results.find((r) => !r.ok).seen)?.slice(0, 200)}`}`);
}

await send("Runtime.enable");
await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
await send("Page.navigate", { url: URL_ });
await sleep(4000);

await step({ file: "01-hero.jpg", shows: "First screen: the headline figures", capture: "#top",
  check: [["#top", /\$4\.2M/]] });
await step({ file: "02-how-netting.jpg", shows: "How netting works, who it is for, what it does not do", capture: "#how",
  check: [["[data-testid=audience]", /payables and receivables/], ["[data-testid=does-not]", /does not discover prices/]] });
await step({ file: "03-rounds-live.jpg", shows: "Both rounds' phases, read live from the contract on chain 97", capture: "#rounds",
  check: [["[data-testid=phase-0]", /Settled/], ["[data-testid=phase-1]", /Failed/]] });
await step({ file: "04-desk-a-and-refusal.jpg", shows: "Desk A decrypts its own net; its key is refused on desk B's net",
  capture: "#desks",
  act: async () => {
    await click("#desks", "Decrypt desk A's net");
    await waitFor("[data-testid=own-view]", /You owe|You are owed|unavailable|Refused/);
    await ev(`document.querySelector("[data-testid=locked-tile] button").click()`);
  },
  check: [["[data-testid=own-view]", /You owe \$80,000/], ["[data-testid=locked-tile]", /Refused[\s\S]*not authorized/]] });
await step({ file: "05-round1-desk-b.jpg", shows: "Round 1: desk B sees which of its own pairs disagreed", capture: "#desks",
  act: async () => { await click("#desks", "Round 1"); await click("#desks", "B"); await click("#desks", "Check desk B's pairs"); },
  check: [["[data-testid=own-view]", /B→C disagreed/]] });
await step({ file: "06-public-results.jpg", shows: "The public results, decrypted with no wallet", capture: "#verify",
  act: () => click("#verify", "Read the public results"),
  check: [["[data-testid=public-facts]", /\$4,200,000[\s\S]*\$180,000/]] });
await step({ file: "07-attacker.jpg", shows: "The attacker, and what each attempt gets", capture: "#privacy",
  check: [["[data-testid=attacks]", /Same gas/]] });
await step({ file: "08-audit-live.jpg", shows: "The access list audited live from chain-97 events", capture: "#audit",
  act: () => click("#audit", "Run live on BSC testnet"),
  check: [["[data-testid=audit-source]", /LIVE/i], ["[data-testid=audit-result]", /Outsiders:\s*0/]] });

await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await send("Page.reload");
await sleep(4000);
await step({ file: "09-phone.jpg", shows: "First screen on a phone (390 px)", capture: "#top", check: [["#top", /\$4\.2M/]] });

let commit = null;
try { commit = execSync("git rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); } catch {}
const manifest = { url: URL_, takenAt: new Date().toISOString(), commit, passed: shots.filter((s) => s.ok).length, of: shots.length, pageErrors: errors, shots };
fs.writeFileSync(path.join(OUT, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
fs.writeFileSync(path.join(OUT, "README.md"), [
  "# Screenshots",
  "",
  `Taken ${manifest.takenAt} from ${URL_} (repository at \`${commit ?? "unknown"}\`) by \`node scripts/screenshots.mjs\`.`,
  `Each shot is taken only after the text it shows has appeared: ${manifest.passed} of ${manifest.of} checks passed.`,
  "Regenerate with the same command; `manifest.json` records what each check waited for and how long it took.",
  "",
  "| Shot | What it shows | Check |",
  "|---|---|---|",
  ...shots.map((s) => `| [\`${s.file}\`](${s.file}) | ${s.shows} | ${s.ok ? "passed" : "**failed**"} |`),
  "",
].join("\n"));

console.log(`\n${manifest.passed}/${manifest.of} passed; wrote ${OUT}`);
ws.close();
chrome.kill();
try { fs.rmSync(profile, { recursive: true, force: true }); } catch {}
process.exit(manifest.passed === manifest.of ? 0 : 1);
