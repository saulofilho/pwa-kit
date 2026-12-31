// Installs the apps in a throwaway Chrome, turns the server off and opens every page again.
//   node test.mjs [app ...] [--shots <folder>]
// Every app is served from one address, like GitHub Pages, so it also catches apps that disturb each other.
import { createServer } from "node:http"; import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs"; import { tmpdir } from "node:os"; import { extname, join, normalize } from "node:path";
const here = import.meta.dirname, up = join(here, ".."), apps = JSON.parse(readFileSync(join(here, "apps.json")));
const args = process.argv.slice(2), si = args.indexOf("--shots"), shots = si < 0 ? null : args.splice(si, 2)[1]; if (shots) mkdirSync(shots, { recursive: true });
const want = args.length ? args : Object.keys(apps), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const roots = { portfolio: join(up, "portfolio") }; for (const k of want) { const a = apps[k], [site, ...sub] = a.name.split("/"); roots[site] = join(up, a.dir ?? k, a.root ?? ".", ...sub.map(() => "..")); }
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".woff": "font/woff", ".wasm": "application/wasm", ".webp": "image/webp" };
let slow = false; const absent = want.flatMap((k) => (apps[k].absent ?? []).map((f) => `/${apps[k].name}/${f}`)); // files the public site does not have either

const server = createServer((q, s) => {
  if (slow && q.headers["sec-fetch-mode"] === "navigate") return; // a network that never answers
  const [, name, ...rest] = decodeURIComponent(new URL(q.url, "http://x").pathname).split("/"), root = roots[name]; let p = root && normalize(join(root, rest.join("/")));
  if (p && p.startsWith(root) && existsSync(p) && statSync(p).isDirectory()) p = join(p, "index.html");
  if (!p || !p.startsWith(root) || !existsSync(p)) { s.writeHead(404); return s.end(); }
  s.writeHead(200, { "content-type": types[extname(p)] ?? "application/octet-stream", "cache-control": "no-store" }); s.end(readFileSync(p));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r)); const base = `http://127.0.0.1:${server.address().port}/`;
const profile = mkdtempSync(join(tmpdir(), "pwa-kit-"));
const chrome = spawn("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ["--headless=new", "--no-first-run", "--window-size=1280,860", `--user-data-dir=${profile}`, "--remote-debugging-port=0", "about:blank"], { stdio: "ignore" });
let failed = 0; const say = (ok, text) => { if (!ok) failed++; console.log(`${ok ? "ok  " : "FAIL"} ${text}`); };
try {
  let port, t; for (let i = 0; i < 80 && !t; i++) { await wait(150); try { port ??= readFileSync(join(profile, "DevToolsActivePort"), "utf8").split("\n")[0]; t = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((x) => x.type === "page"); } catch {} }
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
  let n = 0, trouble = []; const pending = new Map(), urls = new Map();
  ws.onmessage = ({ data }) => { const m = JSON.parse(data); if (m.id) { pending.get(m.id)?.(m.result ?? m); return; }
    if (m.method === "Runtime.exceptionThrown") trouble.push("error: " + (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text).split("\n")[0]);
    if (m.method === "Network.requestWillBeSent") urls.set(m.params.requestId, m.params.request.url);
    if (m.method === "Network.responseReceived" && m.params.response.status >= 400) trouble.push(`${m.params.response.status} ${m.params.response.url}`);
    if (m.method === "Network.loadingFailed" && !m.params.canceled && !absent.some((f) => urls.get(m.params.requestId)?.includes(f))) trouble.push("not found: " + urls.get(m.params.requestId)); };
  const send = (method, params = {}) => new Promise((r, no) => { const t = setTimeout(no, 15000, new Error(`no answer: ${method}`)); pending.set(++n, (x) => { clearTimeout(t); r(x); }); ws.send(JSON.stringify({ id: n, method, params })); });
  const run = async (expression) => { const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result?.value; };
  const open = async (path) => { trouble = []; await send("Page.navigate", { url: base + path }); for (let i = 0; i < 60; i++) { await wait(100); if (await run(`document.readyState === "complete" && location.href.startsWith(${JSON.stringify(base)})`).catch(() => false)) break; } await wait(900); };
  const state = () => run(`(async () => ({ regs: (await navigator.serviceWorker.getRegistrations()).filter(r => r.active).map(r => new URL(r.scope).pathname), caches: await caches.keys() }))()`);
  for (const d of ["Page", "Runtime", "Network"]) await send(d + ".enable"); await send("Network.setCacheDisabled", { cacheDisabled: true });

  for (const k of want) { const a = apps[k];
    await open(`${a.name}/${a.pages[0]}?sw`); await run(`Promise.race([navigator.serviceWorker.ready.then(() => 1), new Promise(r => setTimeout(r, 8000))])`);
    const e = (await send("Page.getInstallabilityErrors")).installabilityErrors ?? []; const on = (await state()).regs.includes(`/${a.name}/`); say(!e.length && on, `${a.name} installs ${e.map((x) => x.errorId)}${on ? "" : "no service worker"}`); say(!trouble.length, `${a.name} online ${trouble}`);
  }
  await run(`caches.open("gatsby-plugin-offline-precache-v2-test")`); await open("portfolio/"); let s = await state();
  for (const k of want) say(s.regs.includes(`/${apps[k].name}/`) && s.caches.some((c) => c.startsWith(apps[k].name + "-offline-")), `${apps[k].name} survives a visit to the portfolio`);
  // what the old Gatsby visitors get: its sw.js must clean up after itself only
  await run(`navigator.serviceWorker.register("/portfolio/sw.js").catch(() => {})`); await wait(1500); s = await state();
  say(!s.regs.includes("/portfolio/") && !s.caches.some((c) => c.includes("gatsby")) && want.every((k) => s.caches.some((c) => c.startsWith(apps[k].name + "-offline-"))), `portfolio/sw.js only removes its own copy`);

  slow = true; const first = apps[want[0]], began = Date.now(); await open(`${first.name}/${first.pages[0]}`); const took = (Date.now() - began) / 1000; slow = false;
  say(took < 7 && await run("!!navigator.serviceWorker.controller && document.body.children.length > 0"), `${first.name} opens on a dead network in ${took.toFixed(1)} s`);

  server.closeAllConnections(); await new Promise((r) => server.close(r));
  for (const k of want) { const a = apps[k]; for (const p of a.pages) {
    await open(`${a.name}/${p}`); const r = await run(`(async () => { await document.fonts.ready; const shown = [...new Set([...document.fonts].filter(f => f.status === "loaded").map(f => f.family.replace(/"/g, "")))]; const all = [...new Set([...document.fonts].map(f => f.weight.split(" ")[0] + " " + f.style + "|" + f.family.replace(/"/g, "")))]; for (const f of all) { const [w, st, fam] = [f.split(" ")[0], f.split(" ")[1].split("|")[0], f.split("|")[1]]; await document.fonts.load(st + " " + w + ' 20px "' + fam + '"', "Açãoé").catch(() => {}); } return { title: document.title, controlled: !!navigator.serviceWorker.controller, fonts: [...new Set([...document.fonts].filter(f => f.status === "loaded").map(f => f.family.replace(/"/g, "")))], bad: [...document.fonts].filter(f => f.status === "error").length, img: [...document.images].filter(i => i.complete && !i.naturalWidth && i.src).length }; })()`).catch((e) => ({ title: "", error: e.message }));
    // assets fetched from other sites are listed, not hidden: they will be missing offline
    say(r.controlled && !r.bad && !r.img && !trouble.length, `${a.name}/${p} offline: "${r.title}", fonts: ${r.fonts?.join(", ") || "none"} ${[...new Set(trouble)].join(" | ")}`);
    if (shots) writeFileSync(join(shots, `${a.name.replace("/", "-")}-${p.replace(/\W/g, "") || "home"}.png`), Buffer.from((await send("Page.captureScreenshot")).data, "base64"));
    if (shots) for (const [side, width, height] of [["tall", 390, 844], ["wide", 844, 390]]) {
      await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: true }); await send("Emulation.setTouchEmulationEnabled", { enabled: true }); await open(`${a.name}/${p}`);
      say(await run("document.documentElement.scrollWidth <= innerWidth + 1"), `${a.name}/${p} fits a phone (${side})`);
      writeFileSync(join(shots, `${a.name.replace("/", "-")}-${p.replace(/\W/g, "") || "home"}-${side}.png`), Buffer.from((await send("Page.captureScreenshot")).data, "base64"));
      await send("Emulation.clearDeviceMetricsOverride"); await send("Emulation.setTouchEmulationEnabled", { enabled: false });
    }
  } }
  ws.close();
} catch (e) { say(false, e.message); } finally { chrome.kill(); server.close(); await wait(400); try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {} }
console.log(failed ? `${failed} failed` : "all good"); process.exit(failed ? 1 : 0);
