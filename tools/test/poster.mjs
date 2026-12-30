/* Снимает кадры для обложки прямо из живого мира: poster.jpg (широкий), poster-tall.jpg (телефон) и og.jpg (картинка ссылки).
   Запускать после любого изменения вида мастерской, света или камеры общего плана:
     node tools/test/poster.mjs */
import { execFileSync } from "node:child_process";
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
import { launch, serve, sleep } from "./cdp.mjs";
const root = new URL("../..", import.meta.url).pathname, srv = await serve(root.replace(/\/$/, "")), b = await launch(), dir = fs.mkdtempSync(path.join(os.tmpdir(), "mir-poster-"));
for (const [name, w, h, W, q] of [["poster.jpg", 1600, 900, 1280, 5], ["poster-tall.jpg", 810, 1440, 720, 5], ["og.jpg", 1200, 630, 1200, 4]]) {
  const p = await b.page({ w, h }); await p.goto(srv.url + "/?shot=1", "dom"); await p.until("window.__shot", 40000); await sleep(400);
  const raw = path.join(dir, name.replace("jpg", "png")), r = await p.S("Page.captureScreenshot", { format: "png" }); fs.writeFileSync(raw, Buffer.from(r.data, "base64"));
  execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-i", raw, "-vf", `scale=${W}:-2:flags=lanczos`, "-pix_fmt", "yuvj420p", "-q:v", String(q), root + name]); console.log(name, Math.round(fs.statSync(root + name).size / 1024) + " KB"); await p.close();
}
fs.rmSync(dir, { recursive: true }); await b.close(); srv.close(); process.exit(0);
