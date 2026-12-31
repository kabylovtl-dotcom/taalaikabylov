/* Собирает из data.js то, что должно быть готовым HTML: все истории и оглавление в text.html, вступление на обложке.
   Заодно записывает в data.js настоящие размеры фото, чтобы страница не прыгала, и ставит номер версии в адреса скриптов.
   Запуск из папки сайта после любой правки в data.js или js/:
     node tools/build-text.mjs
   Скрипт меняет только то, что стоит между метками <!--build:...--> и номера ?v=. */
import fs from "node:fs";
import vm from "node:vm";
import crypto from "node:crypto";

const root = new URL("..", import.meta.url).pathname;
const read = f => fs.readFileSync(root + f, "utf8"), write = (f, s) => { if (read(f) !== s) fs.writeFileSync(root + f, s); };
const load = () => { const ctx = { window: {}, location: { search: "", hash: "" } }; vm.runInNewContext(read("data.js"), ctx); return ctx.window.SITE; };

/* размер картинки прямо из файла jpg, png или webp */
function size(f) {
  if (!fs.existsSync(root + f)) return null; const b = fs.readFileSync(root + f);
  if (b[0] === 0xff && b[1] === 0xd8) { for (let i = 2; i < b.length - 9;) { if (b[i] !== 0xff) { i++; continue; } const m = b[i + 1]; if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]; i += 2 + b.readUInt16BE(i + 2); } }
  if (b.toString("latin1", 1, 4) === "PNG") return [b.readUInt32BE(16), b.readUInt32BE(20)];
  if (b.toString("latin1", 8, 12) === "WEBP") { const k = b.toString("latin1", 12, 16); if (k === "VP8X") return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)]; if (k === "VP8 ") return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff]; const n = b.readUInt32LE(21); return [(n & 0x3fff) + 1, ((n >> 14) & 0x3fff) + 1]; }
  return null;
}
{ const S = load(), media = {};
  for (const id in S.PHOTOS) for (const p of S.PHOTOS[id]) { const s = size(p.video ? p.poster : p.src), sm = p.video ? null : size(S.small(p.src)); if (s) media[p.src] = sm ? [...s, sm[0]] : s; else console.warn("no picture: " + p.src); }
  write("data.js", read("data.js").replace(/\/\*build:media\*\/[\s\S]*?\/\*end:media\*\//, () => "/*build:media*/" + JSON.stringify(media) + "/*end:media*/")); }

const S = load(), T = S.TEXT.en, U = T.ui;
const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const two = n => (n < 10 ? "0" : "") + n, name = id => T.items[id][0];
const last = Math.max(...S.ITEMS.filter(i => i.stop != null).map(i => i.stop));
const main = S.ITEMS.filter(i => i.stop > 0), extras = i => S.ITEMS.filter(x => x.parent === i.stop);

function figure(p, first) {
  const alt = esc((p.alt && p.alt.en) || ""), c = (p.caption && p.caption.en) || "", d = p.date || "", cap = c && d ? c + " · " + d : (c || d);
  const wh = p.w ? ` width="${p.w}" height="${p.h}"` : "", tall = p.w && p.w / p.h < .75, ss = S.srcset(p);
  const media = p.video
    ? `<video controls muted loop playsinline preload="none"${wh} poster="${esc(p.poster)}" src="${esc(p.src)}" aria-label="${alt}"></video>`
    : `<a href="${esc(p.src)}"><img${first ? ' fetchpriority="high"' : ' loading="lazy"'} decoding="async" alt="${alt}"${wh}${ss ? ` sizes="${tall ? "(min-width:680px) 300px, 80vw" : "(min-width:680px) 600px, 92vw"}" srcset="${esc(ss)}"` : ""} src="${esc(p.src)}"></a>`;
  return `<figure${tall ? ' class="tall"' : ""}>${media}${cap ? `<figcaption>${esc(cap)}</figcaption>` : ""}</figure>`;
}
function block(i, tag) {
  const it = T.items[i.id], list = (S.PHOTOS[i.id] || []).slice(0, 3);
  return `<${tag} id="${i.id}">${esc(it[0])}</${tag}>`
    + (list.length ? `<div class="figs">` + list.map((p, k) => figure(p, i.id === main[0].id && !k)).join("") + `</div>` : "")
    + it[1].map(t => typeof t === "string" ? `<p>${esc(t)}</p>` : `<p>${esc(t.t)}</p>` + (t.link ? `<p class="lnk"><a href="${esc(t.link[1])}" rel="noopener">${esc(t.link[0])}</a></p>` : "")).join("")
    + (it[2] ? `<p class="note">${esc(it[2])}</p>` : "")
    + `<p class="go"><a href="./#${i.id}">${esc(U.see3d)}<span class="sr">: ${esc(it[0])}</span></a></p>`;
}
const html = main.map(i => `<section><p class="num">${two(i.stop)} / ${two(last)}</p>` + block(i, "h2") + extras(i).map(x => `<div class="extra"><p class="num">${esc(U.extra)} · ${i.stop} ${esc(U.of)} ${last}</p>` + block(x, "h3") + "</div>").join("") + "</section>").join("\n");
const li = (i, num) => `<a href="#${i.id}"><span>${num}</span><b>${esc(name(i.id))}</b>${i.sub ? `<small>${esc(i.sub)}</small>` : ""}</a>`;
const toc = `<p class="quick"><span>${esc(U.quick)}</span>` + S.QUICK.map(id => `<a href="#${id}">${esc(name(id))}</a>`).join("") + `</p><ol>`
  + main.map(i => `<li>${li(i, two(i.stop))}` + (extras(i).length ? `<ul>` + extras(i).map(x => `<li>${li(x, esc(U.extra))}</li>`).join("") + `</ul>` : "") + `</li>`).join("") + `</ol>`;

const put = (page, id, content) => { const re = new RegExp(`<!--build:${id}-->[\\s\\S]*?<!--/build:${id}-->`); if (!re.test(page)) throw new Error("marker build:" + id + " not found"); return page.replace(re, () => `<!--build:${id}-->${content}<!--/build:${id}-->`); };
/* номер версии: после обновления браузер берёт новые файлы, а не старые из памяти */
const ver = crypto.createHash("sha1").update(["data.js", "js/terrain.js", "js/terrain-worker.js", "js/marks.js", "js/ui.js", "js/render.js", "js/nature.js", "js/world.js"].map(read).join("") + fs.readdirSync(root + "tex").sort().map(f => f + fs.statSync(root + "tex/" + f).size).join("")).digest("hex").slice(0, 8);
const stamp = s => s.replace(/"(js\/(?:render|nature)\.js)(\?v=\w+)?"/g, `"$1?v=${ver}"`).replace(/(src|data-world)="(data\.js|js\/[\w-]+\.js)(\?v=\w+)?"/g, `$1="$2?v=${ver}"`);

let t = read("text.html"); for (const [k, v] of [["stops", "\n" + html + "\n"], ["toc", toc], ["intro", esc(S.INTRO.en)], ["credit", esc(S.CREDIT.en)]]) t = put(t, k, v); write("text.html", t);
let x = read("index.html"); for (const [k, v] of [["intro", esc(S.INTRO.en)], ["credit", esc(S.CREDIT.en)]]) x = put(x, k, v); write("index.html", stamp(x));
console.log(`text.html: ${main.length} chapters and ${S.ITEMS.length - 1 - main.length} extras, version ${ver}`);
