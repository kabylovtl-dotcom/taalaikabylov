/* Печёт карты растений и земли из высокополигональных исходников (scenes.js):  node tools/bake/gpu.mjs [grass soil spruce blossom]
   Видеокарта снимает цвет, нормаль и высоту, post.py добавляет затенение и сжимает в webp. */
import fs from "node:fs"; import http from "node:http"; import os from "node:os"; import path from "node:path"; import { execFileSync } from "node:child_process"; import { launch, serve } from "../test/cdp.mjs";
const root = new URL("../..", import.meta.url).pathname, srv = await serve(root.replace(/\/$/, "")), b = await launch(), dir = fs.mkdtempSync(path.join(os.tmpdir(), "mir-bake-"));
/* пиксели идут обычным POST: большие ответы протокол отладки не пропускает */
const sink = http.createServer((q, r) => { const h = { "access-control-allow-origin": "*" }; const c = []; q.on("data", d => c.push(d)); q.on("end", () => { if (q.method === "POST") fs.writeFileSync(path.join(dir, path.basename(q.url)), Buffer.concat(c)); r.writeHead(200, h); r.end(); }); }); await new Promise(r => sink.listen(0, "127.0.0.1", r));
const p = await b.page({ w: 400, h: 300 }); await p.S("Network.disable"); await p.goto(srv.url + "/tools/bake/blank.html"); setTimeout(() => { console.log("timeout", p.errors); process.exit(1); }, 100000);
for (const n of process.argv.length > 2 ? process.argv.slice(2) : ["grass", "soil", "spruce", "blossom", "firs"]) {
  const r = await p.ev(`import('/tools/bake/scenes.js').then(m=>m.bake(${JSON.stringify(n)},${{ grass: 11, soil: 12, spruce: 13, blossom: 14, firs: 15 }[n]},'http://127.0.0.1:${sink.address().port}/'))`);
  console.log(n, r.tris, "triangles", execFileSync("python3", [root + "tools/bake/post.py", n, dir, String(r.w), String(r.h), JSON.stringify(r.bg), root + "tex/"]).toString().trim()); }
fs.rmSync(dir, { recursive: true }); await b.close(); srv.close(); process.exit(0);
