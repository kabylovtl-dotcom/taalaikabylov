/* Маленький клиент к установленному Chrome (протокол DevTools), чтобы проверять сайт без новых зависимостей.
   Клики и касания идут настоящими событиями по координатам, а не через element.click(). */
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";

const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
export const sleep = ms => new Promise(r => setTimeout(r, ms));
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".jpg": "image/jpeg", ".mp4": "video/mp4", ".svg": "image/svg+xml", ".xml": "application/xml", ".txt": "text/plain", ".woff2": "font/woff2", ".webp": "image/webp" };

/* раздаёт папку сайта с gzip, как GitHub Pages; block: какие адреса должны не открыться */
export function serve(root) {
  return new Promise(async done => {
    const { gzipSync } = await import("node:zlib"), cache = new Map();
    const srv = http.createServer((q, s) => {
      let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
      const f = path.join(root, path.normalize(p)); if (!f.startsWith(path.resolve(root)) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end("404"); }
      const type = TYPES[path.extname(f)] || "application/octet-stream"; let b = fs.readFileSync(f); const h = { "content-type": type, "cache-control": "max-age=600" };
      const r = /bytes=(\d+)-(\d*)/.exec(q.headers.range || "");
      if (r) { const a = +r[1], z = r[2] ? +r[2] : b.length - 1; h["content-range"] = `bytes ${a}-${z}/${b.length}`; h["content-length"] = z - a + 1; s.writeHead(206, h); return s.end(b.subarray(a, z + 1)); }
      if (/text|xml|svg/.test(type)) { const k = f + fs.statSync(f).mtimeMs; if (!cache.has(k)) cache.set(k, gzipSync(b)); b = cache.get(k); h["content-encoding"] = "gzip"; }
      h["content-length"] = b.length; s.writeHead(200, h); s.end(b);
    });
    srv.listen(0, "127.0.0.1", () => done({ url: `http://127.0.0.1:${srv.address().port}`, close: () => srv.close() }));
  });
}

export async function launch({ gpu = true, args = [] } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mir-test-"));
  const proc = spawn(CHROME, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${dir}`, "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--mute-audio", "--hide-scrollbars",
    ...(gpu ? ["--enable-gpu", "--use-angle=metal", "--ignore-gpu-blocklist"] : []), ...args, "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
  const url = await new Promise((r, j) => { let b = ""; proc.stderr.on("data", d => { b += d; const m = /DevTools listening on (ws:\S+)/.exec(b); if (m) r(m[1]); }); proc.on("exit", () => j(new Error("Chrome closed: " + b.slice(-400)))); });
  const ws = new WebSocket(url); await new Promise(r => ws.onopen = r);
  let id = 0; const wait = new Map(), subs = new Map();
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) { const w = wait.get(m.id); wait.delete(m.id); if (w) m.error ? w[1](new Error(w[2] + ": " + m.error.message)) : w[0](m.result); } else { const f = subs.get(m.sessionId); if (f) f(m.method, m.params); } };
  const send = (method, params = {}, sessionId) => new Promise((r, j) => { const i = ++id; wait.set(i, [r, j, method]); ws.send(JSON.stringify({ id: i, method, params, sessionId })); });

  async function page({ w = 1366, h = 768, dpr = 1, touch = false, reduced = false, js = true, cpu = 1, net = null, block = [], init = "" } = {}) {
    const { browserContextId } = await send("Target.createBrowserContext");
    const { targetId } = await send("Target.createTarget", { url: "about:blank", browserContextId, width: w, height: h });
    const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
    const S = (m, p) => send(m, p, sessionId), errors = [], requests = new Map(), events = [];
    subs.set(sessionId, (m, p) => {
      if (m === "Runtime.exceptionThrown") errors.push("exception: " + (p.exceptionDetails.exception?.description || p.exceptionDetails.text).slice(0, 300));
      if (m === "Runtime.consoleAPICalled" && p.type === "error") errors.push("console: " + p.args.map(a => a.value || a.description).join(" ").slice(0, 300));
      if (m === "Network.requestWillBeSent") requests.set(p.requestId, { url: p.request.url, t: p.timestamp, bytes: 0 });
      if (m === "Network.responseReceived") { const r = requests.get(p.requestId); if (r) { r.status = p.response.status; r.cached = p.response.fromDiskCache; } }
      if (m === "Network.loadingFinished") { const r = requests.get(p.requestId); if (r) { r.bytes = p.encodedDataLength; r.end = p.timestamp; } }
      if (m === "Page.javascriptDialogOpening") S("Page.handleJavaScriptDialog", { accept: true });
      events.push(m);
    });
    await Promise.all([S("Page.enable"), S("Runtime.enable"), S("Network.enable"), S("DOM.enable")]);
    const size = (W, H) => S("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: dpr, mobile: touch, screenOrientation: { type: W > H ? "landscapePrimary" : "portraitPrimary", angle: W > H ? 90 : 0 } });
    await size(w, h);
    if (touch) await S("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
    if (touch) await S("Emulation.setEmitTouchEventsForMouse", { enabled: false });
    if (reduced) await S("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    if (!js) await S("Emulation.setScriptExecutionDisabled", { value: true });
    if (cpu > 1) await S("Emulation.setCPUThrottlingRate", { rate: cpu });
    if (net) await S("Network.emulateNetworkConditions", { offline: false, latency: net.latency, downloadThroughput: net.down * 125000, uploadThroughput: net.up * 125000 });
    if (block.length) await S("Network.setBlockedURLs", { urls: block });
    if (init) await S("Page.addScriptToEvaluateOnNewDocument", { source: init });
    await S("Emulation.setFocusEmulationEnabled", { enabled: true });
    const P = {
      S, errors, requests, sessionId, size,
      goto: async (u, until = "load") => { errors.length = 0; await S("Page.navigate", { url: u }); await P.until(until === "load" ? "document.readyState==='complete'" : "document.readyState!=='loading'"); },
      ev: async x => { const r = await S("Runtime.evaluate", { expression: x, awaitPromise: true, returnByValue: true, userGesture: false }); if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception?.description || r.exceptionDetails.text) + "\n in: " + x.slice(0, 160)); return r.result.value; },
      until: async (x, ms = 20000) => { const t = Date.now(); for (;;) { try { if (await P.ev(`!!(${x})`)) return Date.now() - t; } catch (e) { if (!/context|navigat|undefined|null/i.test(e.message)) throw e; } if (Date.now() - t > ms) throw new Error("timeout: " + x.slice(0, 200)); await sleep(30); } },
      move: (x, y) => S("Input.dispatchMouseEvent", { type: "mouseMoved", x, y }),
      click: async (x, y) => { if (touch) { await S("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] }); await sleep(30); await S("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); return; }
        await S("Input.dispatchMouseEvent", { type: "mouseMoved", x, y }); await S("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", buttons: 1, clickCount: 1 }); await sleep(25); await S("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 }); },
      /* клик в центр видимого элемента: сначала докручивает до него, как это сделал бы человек */
      tap: async sel => { const r = await P.ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return null; const v=e.getBoundingClientRect(); const t=document.elementFromPoint(v.x+v.width/2,v.y+v.height/2); if(v.top<0||v.bottom>innerHeight||!t||!e.contains(t)) e.scrollIntoView({block:'center',behavior:'instant'}); const b=e.getBoundingClientRect(); return b.width?[b.x+b.width/2,b.y+b.height/2]:null})()`); if (!r) throw new Error("not visible: " + sel); await P.click(r[0], r[1]); },
      drag: async (pts, step = 16) => { const t = touch ? (type, p) => S("Input.dispatchTouchEvent", { type: { d: "touchStart", m: "touchMove", u: "touchEnd", c: "touchCancel" }[type], touchPoints: type === "u" || type === "c" ? [] : (Array.isArray(p[0]) ? p.map(([x, y], i) => ({ x, y, id: i })) : [{ x: p[0], y: p[1] }]) })
          : (type, p) => S("Input.dispatchMouseEvent", { type: { d: "mousePressed", m: "mouseMoved", u: "mouseReleased" }[type], x: p[0], y: p[1], button: "left", buttons: type === "u" ? 0 : 1, clickCount: 1 });
        await t("d", pts[0]); for (const p of pts.slice(1)) { await sleep(step); await t("m", p); } await sleep(step); await t("u", pts.at(-1)); },
      key: async (key, mods = 0) => { const K = { Tab: 9, Enter: 13, Escape: 27, ArrowRight: 39, ArrowLeft: 37, ArrowDown: 40, ArrowUp: 38, " ": 32, End: 35, Home: 36 }; const o = { key, code: key === " " ? "Space" : key, windowsVirtualKeyCode: K[key] || key.charCodeAt(0), modifiers: mods, ...(key === "Enter" ? { text: "\r" } : key === " " ? { text: " " } : {}) }; await S("Input.dispatchKeyEvent", { type: o.text ? "keyDown" : "rawKeyDown", ...o }); await S("Input.dispatchKeyEvent", { type: "keyUp", ...o, text: undefined }); },
      shot: async f => { const r = await S("Page.captureScreenshot", { format: "jpeg", quality: 82 }); fs.writeFileSync(f, Buffer.from(r.data, "base64")); return f; },
      bytes: re => [...requests.values()].filter(r => !re || re.test(r.url)).reduce((a, r) => a + r.bytes, 0),
      close: async () => { subs.delete(sessionId); await send("Target.disposeBrowserContext", { browserContextId }).catch(() => {}); }
    };
    return P;
  }
  /* браузер закрывается вместе со скриптом, даже если тот упал или его прервали */
  const bye = () => { try { proc.kill("SIGKILL"); } catch {} }; process.on("exit", bye); for (const g of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(g, () => process.exit(1));
  return { page, close: async () => { const gone = new Promise(r => proc.on("exit", r)); send("Browser.close").catch(() => {}); await Promise.race([gone, sleep(3000).then(() => proc.kill())]); fs.rmSync(dir, { recursive: true, force: true }); } };
}
