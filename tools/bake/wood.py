"""Дерево: доски, выпиленные из смоделированного бревна (годовые кольца, сучки, волокна, трещины), и торцы.
   tex/wood.webp   цвет, волокно вдоль U (2,4 м), восемь полос по V (по 19 см): семь досок и полоса торцов
   tex/wood-n.webp нормали. Версии -m вдвое меньше, для телефона.     python3 tools/bake/wood.py"""
import numpy as np, os
from PIL import Image
W, H, N = 2048, 1024, 8; S = H // N; rng = np.random.default_rng(12)
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../tex/')

def noise(w, h, fx, fy, seed, octv=4, wrapy=False):
    """плавный шум, бесшовный по x; fx, fy: сколько ячеек на картинку"""
    r = np.random.default_rng(seed); out = np.zeros((h, w)); a = 1; n = 0
    for o in range(octv):
        gx, gy = max(1, int(fx * 2 ** o)), max(1, int(fy * 2 ** o)); g = r.random((gy + 2, gx)); g[:, :] = g
        x = np.arange(w) / w * gx; y = np.arange(h) / h * gy; xi = x.astype(int); yi = y.astype(int); u = x - xi; v = y - yi; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v)
        A = g[yi][:, xi % gx]; B = g[yi][:, (xi + 1) % gx]; C = g[yi + 1][:, xi % gx]; D = g[yi + 1][:, (xi + 1) % gx]; u = u[None, :]; v = v[:, None]
        out += a * ((A * (1 - u) + B * u) * (1 - v) + (C * (1 - u) + D * u) * v); n += a; a *= .5
    return out / n

def rings(r, seed):
    """профиль годового кольца: светлая ранняя древесина темнеет к резкому краю"""
    q = r + .35 * np.sin(r * .37 + seed) + .2 * np.sin(r * 1.13 + seed * 2); f = q - np.floor(q); k = (np.floor(q) * 12.9898 + seed * 7.1); s = np.sin(k) * 43758.5; s = s - np.floor(s)
    return np.clip(f ** 2.6, 0, 1) * np.clip((1 - f) * 9, 0, 1) * (.55 + .6 * s)

light, dark, deep = np.array([.93, .80, .635]), np.array([.56, .395, .25]), np.array([.17, .105, .065])
col = np.zeros((H, W, 3)); hgt = np.zeros((H, W)); X = np.arange(W) / W * 2.4
for b in range(N - 1):
    v = (np.arange(S) + .5) / S * .19 - .095; U, V = np.meshgrid(X, v); sd = 100 + b * 17
    off, depth = rng.uniform(-.05, .05), [.012, .055, .03, .09, .02, .07, .042][b]; bend = (noise(W, S, 2, 1, sd, 3) - .5) * .034; lean = (noise(W, S, 3, 1, sd + 1, 3) - .5) * .05
    x = V - off + bend; y = depth + lean; kn = np.zeros_like(U); kr = np.zeros_like(U); knots = [] if b in (1, 5) else [(rng.uniform(.2, 2.2), rng.uniform(-.06, .06), rng.uniform(.006, .015)) for _ in range(rng.integers(1, 4))]
    for (u0, v0, s0) in knots:
        du = (U - u0 + 1.2) % 2.4 - 1.2; dv = V - v0; d = np.sqrt((du * .62) ** 2 + dv ** 2) + (noise(W, S, 40, 4, sd + 5, 2) - .5) * .004
        x = x + np.sign(dv) * s0 * 1.5 * np.exp(-(du / (s0 * 3.4)) ** 2) * np.exp(-np.abs(dv) / (s0 * 2.2)); m = np.clip((s0 - d) / .0028, 0, 1); kn = np.maximum(kn, m); kr = np.where(d < s0 * 1.4, d, kr)
    r = np.hypot(x, y) / [.0052, .0036, .0044, .0050, .0032, .0060, .0040][b]; rg = rings(r, b * 3.3)
    fib = noise(W, S, 26, 60, sd + 2, 3) - .5; hair = noise(W, S, 90, 128, sd + 3, 1) - .5; blot = noise(W, S, 4, 2, sd + 4, 4) - .5
    t = np.clip(rg * (.95 + .6 * blot) + fib * .50 + hair * .22 + .08, 0, 1)
    c = light + (dark - light) * t[..., None]; c = c * (1 + blot[..., None] * np.array([.30, .34, .40])) * [1, .93, 1.05, .90, 1.0, .96, 1.03][b]
    knc = dark * .62 + (deep - dark * .62) * (.35 + .65 * rings(kr / .0021, 1.7))[..., None]; c = c + (knc - c) * (kn * .9)[..., None]
    # трещины и поры вдоль волокна
    cr = np.zeros_like(U)
    for _ in range(rng.integers(3, 7)):
        u0, v0, L = rng.uniform(0, 2.4), rng.uniform(-.085, .085), rng.uniform(.08, .5); du = (U - u0 + 1.2) % 2.4 - 1.2; path = v0 + .004 * np.sin(du * 11 + b) + (noise(W, S, 30, 1, sd + 9, 2) - .5) * .003; w = .0007 * np.clip(1 - np.abs(du) / L, 0, 1) ** .6 + 1e-9
        cr = np.maximum(cr, np.where(np.abs(du) < L, np.clip(1.5 - np.abs(V - path) / w, 0, 1), 0))
    por = np.clip((noise(W, S, 170, 128, sd + 11, 1) - .80) * 6, 0, 1) * .5; c = c + (deep - c) * np.clip(cr * .88 + por * .30, 0, 1)[..., None]
    y0 = b * S; col[y0:y0 + S] = c; hgt[y0:y0 + S] = -rg * .55 + fib * .7 + hair * .55 - cr * 4.0 - por * .9 - kn * .3
# торцы: восемь квадратов с кольцами и радиальными трещинами
y0 = (N - 1) * S; q = W // 8
for i in range(8):
    yy, xx = np.mgrid[0:S, 0:q]; px = (xx / q - .5) * .24 + rng.uniform(-.05, .05); py = (yy / S - .5) * .19 + rng.uniform(.03, .13); wob = (noise(q, S, 3, 3, 900 + i, 3) - .5) * .012; r = np.hypot(px, py) + wob; a = np.arctan2(py, px); rg = rings(r / .0042, i * 2.1); g = noise(q, S, 90, 60, 950 + i, 2) - .5
    c = (light * .74) + (dark * .72 - light * .74) * np.clip(rg + g * .5 + .15, 0, 1)[..., None]; cr = np.zeros_like(px)
    for _ in range(5): a0 = rng.uniform(.3, 2.8); L = rng.uniform(.05, .16); cr = np.maximum(cr, np.clip(1.4 - np.abs(((a - a0) * r)) / .0009, 0, 1) * (r < L))
    c = c + (deep - c) * (cr * .85)[..., None]; col[y0:, i * q:(i + 1) * q] = c; hgt[y0:, i * q:(i + 1) * q] = -rg * .5 + g * 1.1 - cr * 4
col = np.clip(col, 0, 1); gx = (np.roll(hgt, -1, 1) - np.roll(hgt, 1, 1)); gy = np.roll(hgt, 1, 0) - np.roll(hgt, -1, 0)
nx, ny = -gx * .55, -gy * .55; k = 1 / np.sqrt(nx * nx + ny * ny + 1); nm = np.stack([nx * k, ny * k, k], -1) * .5 + .5
for A, suf, qv in ((col, '', 58), (nm, '-n', 60)):
    im = Image.fromarray((A * 255 + .5).clip(0, 255).astype(np.uint8)); sz = []
    for w, e in ((W if not suf else W // 2, ''), (W // 2, '-m')): f = root + 'wood' + suf + e + '.webp'; im.resize((w, w // 2), Image.LANCZOS).save(f, quality=qv, method=6); sz.append(os.path.getsize(f) // 1024)
    print('wood' + suf, 'KB', sz, 'mean', A.mean((0, 1)).round(3))
