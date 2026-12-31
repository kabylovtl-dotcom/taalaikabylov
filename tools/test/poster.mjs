/* Снимает кадры для обложки прямо из живого мира: poster.webp (широкий), poster-tall.webp (телефон) и og.jpg (картинка ссылки).
   Запускать после любого изменения вида мастерской, света или камеры общего плана:
     node tools/test/poster.mjs */
import fs from "node:fs";
import { launch, serve, sleep } from "./cdp.mjs";
const root = new URL("../..", import.meta.url).pathname, srv = await serve(root.replace(/\/$/, "")), b = await launch();
for (const [name, w, h, dpr, format, quality, touch] of [["poster.webp", 960, 540, 2, "webp", 46], ["poster-tall.webp", 540, 960, 1.67, "webp", 42, true], ["og.jpg", 1200, 630, 1, "jpeg", 76]]) {
  const p = await b.page({ w, h, dpr, touch }); await p.goto(srv.url + "/?shot=1&q=high", "dom"); await p.until("window.__shot", 40000); await sleep(400);
  const r = await p.S("Page.captureScreenshot", { format, quality }); fs.writeFileSync(root + name, Buffer.from(r.data, "base64")); console.log(name, Math.round(fs.statSync(root + name).size / 1024) + " KB"); await p.close();
}
await b.close(); srv.close(); process.exit(0);
