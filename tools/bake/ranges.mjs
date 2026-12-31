/* Дальние хребты: рельеф 26 x 26 км, гидравлическая и тепловая эрозия, затем
     tex/ranges.json  сетка в полярных координатах (ряды сгущаются у видимых гребней, невидимое выброшено)
     tex/ranges.webp  готовый свет на ней: снег, скала, лес, тени (tex/ranges-m.webp для телефона)
   Свет и высоты берутся из тех же js/render.js и js/terrain.js, поэтому после их правки: node tools/bake/ranges.mjs
   Нужны python3 с Pillow (сжатие в webp). Около минуты. */
import fs from "node:fs"; import { createRequire } from "node:module"; import { execFileSync } from "node:child_process"; import os from "node:os"; import path from "node:path";
const root = new URL("../..", import.meta.url).pathname, T = createRequire(import.meta.url)(root + "js/terrain.js").TERRAIN;
const src = fs.readFileSync(root + "js/render.js", "utf8"), SUN = /SUN=new THREE\.Vector3\(([^)]+)\)/.exec(src)[1].split(",").map(Number), sl = Math.hypot(...SUN); for (let i = 0; i < 3; i++) SUN[i] /= sl;
const N = 2600, L = 26000, dx = L / N, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, lerp = (a, b, t) => a + (b - a) * t;
let seed = 7; const rnd = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const h2 = (x, y) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
const vn = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), a = x - xi, b = y - yi, u = a * a * a * (a * (a * 6 - 15) + 10), v = b * b * b * (b * (b * 6 - 15) + 10); return lerp(lerp(h2(xi, yi), h2(xi + 1, yi), u), lerp(h2(xi, yi + 1), h2(xi + 1, yi + 1), u), v); };
const fbm = (x, y, o) => { let a = .5, s = 0, n = 0; for (let i = 0; i < o; i++) { s += a * vn(x + i * 13.7, y - i * 7.3); n += a; a *= .5; const X = x * 1.6 - y * 1.2; y = x * 1.2 + y * 1.6; x = X; } return s / n; };
const ridged = (x, y, o) => { let a = .5, s = 0, n = 0, w = 1; for (let i = 0; i < o; i++) { let v = 1 - Math.abs(vn(x + i * 31, y + i * 17) * 2 - 1); v = v * v * w; w = clamp(v * 1.9, 0, 1); s += a * v; n += a; a *= .5; const X = x * 1.6 - y * 1.2; y = x * 1.2 + y * 1.6; x = X; } return s / n; };

/* гребни с памятью об уклоне: там, где уже круто, мелочь гаснет, поэтому грани чистые, а отроги ветвятся */
const vd = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), a = x - xi, b = y - yi, u = a * a * a * (a * (a * 6 - 15) + 10), v = b * b * b * (b * (b * 6 - 15) + 10), du = 30 * a * a * (a * (a - 2) + 1), dv = 30 * b * b * (b * (b - 2) + 1), A = h2(xi, yi), B = h2(xi + 1, yi), C = h2(xi, yi + 1), D = h2(xi + 1, yi + 1); return [A + (B - A) * u + (C - A) * v + (A - B - C + D) * u * v, du * ((B - A) + (A - B - C + D) * v), dv * ((C - A) + (A - B - C + D) * u)]; };
const spurs = (x, y, o, k) => { let a = .5, s = 0, n = 0, dx_ = 0, dy_ = 0, c = 1, sn = 0; const X0 = x, Y0 = y; let f = 1; for (let i = 0; i < o; i++) { const X = (X0 * c - Y0 * sn) * f + i * 31.7, Y = (X0 * sn + Y0 * c) * f + i * 17.3, [v, gx, gy] = vd(X, Y), q = v * 2 - 1, sg = q > 0 ? -2 : 2, w = Math.sqrt(q * q + .0025); const r = 1 - w; dx_ += (gx * c + gy * sn) * sg * a * .9; dy_ += (-gx * sn + gy * c) * sg * a * .9; s += a * r / (1 + k * (dx_ * dx_ + dy_ * dy_)); n += a; a *= .52; f *= 2.03; const cc = c * .8 - sn * .6; sn = sn * .8 + c * .6; c = cc; } return s / n; };

console.time("height"); let H = new Float32Array(N * N);
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = (i + .5) * dx - L / 2, z = (j + .5) * dx - L / 2, r = Math.hypot(x, z); if (r < 1700) { H[j * N + i] = -20; continue; }
  const az = Math.atan2(x, -z), north = .42 + .58 * ss(2.5, 1.2, Math.abs(az + .15)), wx = (fbm(x * .00022 + 3, z * .00022 + 8, 3) - .5) * 2600, wz = (fbm(x * .00022 + 21, z * .00022 + 4, 3) - .5) * 2600;
  const foot = Math.pow(spurs((x + wx * .3) * .00050 + 5, (z + wz * .3) * .00050 + 2, 7, .7), 1.2) * 330 * ss(2300, 3300, r) * (1 - .5 * ss(4200, 6000, r));
  const chain = ss(3900, 6900, r) * (1 - .35 * ss(9500, 12500, r)), rid = spurs((x + wx * .55) * .00030 + 9.4, (z + wz * .55) * .00030 + 1.7, 9, .55), bump = fbm(x * .00016 + 7, z * .00016 + 3, 3);
  H[j * N + i] = T.rawH(x * .999, z * .999) * (1 - ss(2600, 4200, r)) + north * (foot + chain * (60 + 1500 * Math.pow(rid, 1.55) * (.34 + .82 * ss(.28, .74, bump)))) - 14 * ss(2750, 2450, r); }
console.timeEnd("height");

/* капли воды: размывают склоны и оставляют осадок в долинах */
console.time("erosion"); { const R = 4, br = []; let bs = 0; for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) { const w = Math.max(0, R - Math.hypot(x, y)); if (w) { br.push([y * N + x, w]); bs += w; } } br.forEach(b => b[1] /= bs); const S = 1 / dx; for (let k = 0; k < H.length; k++) H[k] *= S;
  for (let d = 0; d < 700000; d++) { let x = rnd() * (N - 9) + 4, y = rnd() * (N - 9) + 4; if (Math.hypot(x - N / 2, y - N / 2) * dx < 3000) continue; let vx = 0, vy = 0, sp = 1, wa = 1, sed = 0;
    for (let s = 0; s < 44; s++) { const xi = x | 0, yi = y | 0, u = x - xi, v = y - yi, k = yi * N + xi, a = H[k], b = H[k + 1], c = H[k + N], e = H[k + N + 1], gx = (b - a) * (1 - v) + (e - c) * v, gy = (c - a) * (1 - u) + (e - b) * u, h0 = a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + e * u * v;
      vx = vx * .35 - gx * .65; vy = vy * .35 - gy * .65; const l = Math.hypot(vx, vy); if (l < 1e-6) break; vx /= l; vy /= l; x += vx; y += vy; if (x < 4 || y < 4 || x > N - 6 || y > N - 6) break;
      const xj = x | 0, yj = y | 0, p = x - xj, q = y - yj, m = yj * N + xj, h1 = H[m] * (1 - p) * (1 - q) + H[m + 1] * p * (1 - q) + H[m + N] * (1 - p) * q + H[m + N + 1] * p * q, dh = h1 - h0, cap = Math.max(-dh * sp * wa * 1.7, .005);
      if (sed > cap || dh > 0) { const dep = dh > 0 ? Math.min(dh, sed) : (sed - cap) * .12; sed -= dep; H[k] += dep * (1 - u) * (1 - v); H[k + 1] += dep * u * (1 - v); H[k + N] += dep * (1 - u) * v; H[k + N + 1] += dep * u * v; }
      else { const er = Math.min((cap - sed) * .17, -dh); sed += er; for (const [o, w] of br) H[k + o] -= er * w; }
      sp = Math.sqrt(Math.max(.01, sp * sp - dh * 3)); wa *= .985; } }
  for (let t = 0; t < 6; t++) for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) { const k = j * N + i, h = H[k]; let m = 0, o = 0; for (const n of [1, -1, N, -N]) { const d = h - H[k + n]; if (d > m) { m = d; o = n; } } if (m > 1.15) { const q = (m - 1.15) * .22; H[k] -= q; H[k + o] += q; } }
  for (let k = 0; k < H.length; k++) H[k] *= dx; } console.timeEnd("erosion");
if (process.env.RAW) fs.writeFileSync(process.env.RAW, Buffer.from(H.buffer));

const at = (x, z) => { const a = clamp(x / dx + N / 2 - .5, 0, N - 2), b = clamp(z / dx + N / 2 - .5, 0, N - 2), i = a | 0, j = b | 0, u = a - i, v = b - j, k = j * N + i; return (H[k] * (1 - u) + H[k + 1] * u) * (1 - v) + (H[k + N] * (1 - u) + H[k + N + 1] * u) * v; };
/* открытость: насколько точка ниже своего окружения */
const box = (A, R) => { const B = new Float32Array(N * N), C = new Float32Array(N * N); for (let j = 0; j < N; j++) { let s = 0; for (let i = -R; i < N; i++) { if (i + R < N) s += A[j * N + i + R]; if (i - R - 1 >= 0) s -= A[j * N + i - R - 1]; if (i >= 0) B[j * N + i] = s / (Math.min(N - 1, i + R) - Math.max(0, i - R) + 1); } } for (let i = 0; i < N; i++) { let s = 0; for (let j = -R; j < N; j++) { if (j + R < N) s += B[(j + R) * N + i]; if (j - R - 1 >= 0) s -= B[(j - R - 1) * N + i]; if (j >= 0) C[j * N + i] = s / (Math.min(N - 1, j + R) - Math.max(0, j - R) + 1); } } return C; };
const B1 = box(box(H, 5), 5), B2 = box(box(H, 26), 26);
const samp = (A, x, z) => { const i = clamp(Math.round(x / dx + N / 2 - .5), 0, N - 1), j = clamp(Math.round(z / dx + N / 2 - .5), 0, N - 1); return A[j * N + i]; };

/* угол: 74 % столбцов смотрят на север */
const R0 = 2350, R1 = 12600, FR = .74, HALF = 1.85, MID = -.12;
const angle = u => u < FR ? MID - HALF + 2 * HALF * u / FR : MID + HALF + (2 * Math.PI - 2 * HALF) * (u - FR) / (1 - FR), rad = v => R0 * Math.pow(R1 / R0, v);
const eye = T.H(0, 0) + 6;

/* сетка: в каждом столбце ряды стоят гуще там, где склон виден и круто меняет высоту над горизонтом */
const NC = 860, NR = 50, M = 420, dens = new Float32Array(NC * M);
for (let i = 0; i < NC; i++) { const a = angle(i / NC), s = Math.sin(a), c = -Math.cos(a); let top = -9, pe = 0; for (let j = 0; j < M; j++) { const r = rad(j / (M - 1)), an = (at(s * r, c * r) - eye) / r; const vis = an > top - .004; top = Math.max(top, an); dens[i * M + j] = .00035 + (j ? Math.abs(an - pe) : 0) * (vis ? 1 : .12); pe = an; } }
const D2 = new Float32Array(NC * M); for (let i = 0; i < NC; i++) for (let j = 0; j < M; j++) { let s = 0, w = 0; for (let k = -5; k <= 5; k++) for (let q = -3; q <= 3; q++) { const jj = j + q; if (jj < 0 || jj >= M) continue; const g = Math.exp(-(k * k) / 9 - q * q / 4); s += g * dens[((i + k + NC) % NC) * M + jj]; w += g; } D2[i * M + j] = s / w; }
const rows = new Uint8Array(NC * NR), hgt = new Int16Array(NC * NR), rr = new Float32Array(NC * NR);
for (let i = 0; i < NC; i++) { const a = angle(i / NC), s = Math.sin(a), c = -Math.cos(a); let sum = 0; for (let j = 0; j < M; j++) sum += D2[i * M + j]; let acc = 0, j = 0; for (let k = 0; k < NR; k++) { const want = sum * k / (NR - 1) * .99999; while (j < M - 1 && acc + D2[i * M + j] < want) acc += D2[i * M + j++]; const v8 = k === NR - 1 ? 255 : Math.round(j / (M - 1) * 255); rows[i * NR + k] = v8;
  /* в пределах шага берётся самая высокая точка: гребень не срезается */ const v = v8 / 255; let best = -1e9; for (let q = -2; q <= 2; q++) { const r = rad(clamp(v + q / 5 / 255, 0, 1)); best = Math.max(best, at(s * r, c * r)); } rr[i * NR + k] = rad(v); hgt[i * NR + k] = Math.round(best * 4); } }
/* невидимое ни с одной точки, где бывает камера, выбрасывается */
const seen = new Uint8Array(NC * NR); for (let i = 0; i < NC; i++) { let top = -9; for (let k = 0; k < NR; k++) { const an = (hgt[i * NR + k] / 4 - eye - 26) / rr[i * NR + k]; if (an > top - .012) for (let q = -1; q <= 1; q++) for (let p = -2; p <= 2; p++) { const kk = k + q; if (kk >= 0 && kk < NR) seen[((i + p + NC) % NC) * NR + kk] = 1; } top = Math.max(top, an); } }
let tris = 0; const keep = new Uint8Array(NC * (NR - 1)); for (let i = 0; i < NC; i++) for (let k = 0; k < NR - 1; k++) if (seen[i * NR + k] || seen[i * NR + k + 1]) { keep[i * (NR - 1) + k] = 1; tris += 2; }
/* свет: строки картинки идут по рядам сетки, поэтому точки картинки тоже собраны там, где склон виден */
console.time("light"); const W = 4096, Hh = 640, img = Buffer.alloc(W * Hh * 3);
for (let i = 0; i < W; i++) { const a = angle((i + .5) / W), s = Math.sin(a), c = -Math.cos(a);
  for (let j = 0; j < Hh; j++) { const fi = (i + .5) / W * NC, i0 = Math.floor(fi) % NC, i1 = (i0 + 1) % NC, fk = (j + .5) / Hh * (NR - 1), k0 = Math.floor(fk), k1 = k0 + 1, tu = fi - Math.floor(fi), tv = fk - k0, r = lerp(lerp(rr[i0 * NR + k0], rr[i0 * NR + k1], tv), lerp(rr[i1 * NR + k0], rr[i1 * NR + k1], tv), tu), x = s * r, z = c * r, e = 9, h = at(x, z), n1 = fbm(x * .021, z * .021, 4), n2 = fbm(x * .0045 + 9, z * .0045, 4);
    const gx = (at(x + e, z) - at(x - e, z)) / (2 * e) + (fbm(x * .03 + 5, z * .03, 3) - .5) * .60 + (ridged(x * .011 + 3, z * .011, 4) - .4) * .55, gz = (at(x, z + e) - at(x, z - e)) / (2 * e) + (fbm(x * .03, z * .03 + 7, 3) - .5) * .60 + (ridged(x * .011 + 40, z * .011 + 9, 4) - .4) * .55; let l = Math.hypot(gx, gz, 1), nx = -gx / l, ny = 1 / l, nz = -gz / l;
    let sh = 1; for (let t = 1, d = 22; t < 40; t++, d *= 1.13) { const hy = h + d * SUN[1] / Math.hypot(SUN[0], SUN[2]) + 3, k = Math.hypot(SUN[0], SUN[2]), hh = at(x + SUN[0] / k * d, z + SUN[2] / k * d); if (hh > hy) { sh = Math.min(sh, clamp(1 - (hh - hy) / (6 + d * .03), 0, 1)); if (sh <= 0) break; } }
    const cav = clamp((samp(B1, x, z) - h) / 34, -1, 1), cav2 = clamp((samp(B2, x, z) - h) / 190, -1, 1), ao = clamp(1 - .38 * Math.max(0, cav) - .42 * Math.max(0, cav2) + .10 * Math.max(0, -cav), .3, 1.1);
    const alt = h - eye + (n2 - .5) * 170 + (Math.max(0, cav) * 60), steep = 1 - ny + (n1 - .5) * .20 - cav * .05, snow = ss(110, 300, alt) * (1 - ss(.34, .41, steep)) , tree = ss(230, 100, alt + (n1 - .5) * 90) * (1 - ss(.30, .42, 1 - ny));
    const rk = .55 + .75 * n1, rock = [.150 * rk, .138 * rk, .136 * rk], gr = [.075 * (.7 + .6 * n2), .088 * (.7 + .6 * n2), .040], fo = [.019 * (.6 + n1), .032 * (.6 + n1), .023 * (.6 + n1)], col = [0, 1, 2].map(q => lerp(lerp(lerp(rock[q], gr[q], ss(380, 200, alt) * (1 - ss(.16, .26, steep))), fo[q], tree), [.80, .83, .88][q], snow));
    const nl = Math.max(0, nx * SUN[0] + ny * SUN[1] + nz * SUN[2]) * sh, up = ny * .5 + .5, sunC = [2.10, 1.62, 1.12], sky = [.26 + .16 * up, .34 + .20 * up, .50 + .30 * up], o = (j * W + i) * 3;
    for (let q = 0; q < 3; q++) img[o + q] = clamp(Math.sqrt(col[q] * (sunC[q] * nl + sky[q] * .78 * ao) / 1.8) * 255 + rnd() - .5, 0, 255); } }
console.timeEnd("light");
const tmp = path.join(os.tmpdir(), "mir-ranges.rgb"); fs.writeFileSync(tmp, img);
execFileSync("python3", ["-c", `import sys\nfrom PIL import Image\nim=Image.frombytes('RGB',(${W},${Hh}),open(sys.argv[1],'rb').read()).transpose(Image.FLIP_TOP_BOTTOM)\nim.save(sys.argv[2]+'.webp',quality=50,method=6)\nim.resize((${W / 2},${Hh / 2}),Image.LANCZOS).save(sys.argv[2]+'-m.webp',quality=56,method=6)`, tmp, root + "tex/ranges"]); fs.rmSync(tmp);

const dh = new Int16Array(NC * NR); for (let k = 0; k < NR; k++) for (let i = 0; i < NC; i++) dh[k * NC + i] = hgt[i * NR + k] - (i ? hgt[(i - 1) * NR + k] : 0); const dr = new Uint8Array(NC * NR); for (let k = 0; k < NR; k++) for (let i = 0; i < NC; i++) dr[k * NC + i] = rows[i * NR + k] - (i ? rows[(i - 1) * NR + k] : 0);
const hi = new Uint8Array(NC * NR), lo = new Uint8Array(NC * NR); dh.forEach((v, i) => { const z = v < 0 ? -v * 2 - 1 : v * 2; hi[i] = z >> 8; lo[i] = z & 255; }); const bits = new Uint8Array(Math.ceil(keep.length / 8)); keep.forEach((v, i) => { if (v) bits[i >> 3] |= 1 << (i & 7); });
const b64 = a => Buffer.from(a.buffer).toString("base64"); fs.writeFileSync(root + "tex/ranges.json", JSON.stringify({ NC, NR, R0, R1, FR, HALF, MID, hi: b64(hi), lo: b64(lo), r: b64(dr), keep: b64(bits) }));
const { gzipSync } = await import("node:zlib"); console.log("triangles", tris, "json gz", gzipSync(fs.readFileSync(root + "tex/ranges.json")).length, "webp", fs.statSync(root + "tex/ranges.webp").size, fs.statSync(root + "tex/ranges-m.webp").size);
let peak = 0; for (let i = 0; i < NC; i++) { let m = 0; for (let k = 0; k < NR; k++) m = Math.max(m, Math.atan((hgt[i * NR + k] / 4 - eye) / rr[i * NR + k]) * 57.3); if (i % 43 === 0) process.stdout.write((angle(i / NC) * 57.3).toFixed(0) + ":" + m.toFixed(1) + " "); peak = Math.max(peak, m); } console.log("\npeak", peak.toFixed(1), "deg");
