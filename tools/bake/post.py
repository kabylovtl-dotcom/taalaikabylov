"""Доводит снимки пекаря: затенение по высоте, цвет под прозрачным, уменьшение вдвое, webp. Вызывается из gpu.mjs."""
import sys, json, os, numpy as np
from PIL import Image, ImageFilter
name, d, W, H, bg, out = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]), json.loads(sys.argv[5]), sys.argv[6]
raw = lambda k: np.frombuffer(open(os.path.join(d, k + '.raw'), 'rb').read(), np.uint8).reshape(H, W, 4)[::-1].astype(np.float32) / 255
c, n, h = raw('c'), raw('n'), raw('h'); a = c[..., 3:4]
wrap = bg is not None
def blur(x, r):  # края сшиваются только у земли
    p = int(r * 3)
    if wrap: x = np.pad(x, ((p, p), (p, p)), 'wrap')
    else: x = np.pad(x, ((p, p), (p, p)))
    y = gauss(x, r); return y[p:-p, p:-p]
def fast(m):
    while True:
        k = m
        for q in (2, 3, 5):
            while k % q == 0: k //= q
        if k == 1: return m
        m += 1
def gauss(x, r):
    k = np.arange(-int(r * 3), int(r * 3) + 1); g = np.exp(-k * k / (2 * r * r)); g /= g.sum(); s = max(1, int(r / 3))
    n = [fast(x.shape[0] + len(g) - 1), fast(x.shape[1] + len(g) - 1)]; f = np.fft.rfft2(x, n); f *= np.fft.rfft(g, n[1])[None, :]; f *= np.fft.fft(g, n[0])[:, None]
    y = np.fft.irfft2(f, n); q = len(g) // 2; return y[q:q + x.shape[0], q:q + x.shape[1]].astype(np.float32)
hh = np.where(a[..., 0] > .5, h[..., 0], 0); cov = blur(a[..., 0], 14) + 1e-3
ao = np.ones((H, W), np.float32)
for r, k in ((6, 1.1), (18, 1.3), (46, 1.0)): ao -= k * np.clip(blur(hh, r) / (1 if wrap else (blur(a[..., 0], r) + 1e-3)) - hh, 0, .5)
ao = np.clip(ao, .22, 1)[..., None]
col = np.where(a > 0, c[..., :3] / np.maximum(a, 1e-3), 0) ** 2.2 * ao
def half(x): return x.reshape(H // 2, 2, W // 2, 2, -1).mean((1, 3))
if wrap:
    col = col * a + np.array(bg, np.float32) * (1 - a) * ao; nn = n[..., :3] * a + np.array([.5, .5, 1.]) * (1 - a)
    A = half(col); B = half(nn)
else:
    w = a[..., 0].copy(); cc = col * a; nn = n[..., :3] * a
    # цвет растения под прозрачными точками, чтобы края не темнели
    acc, wt, fill, fn = cc.copy(), a.copy(), np.zeros_like(cc), np.zeros_like(nn); 
    for r in (2, 6, 20, 70):
        ww = blur(w, r)[..., None]; q = np.stack([blur(cc[..., i], r) for i in range(3)], -1); m = np.stack([blur(nn[..., i], r) for i in range(3)], -1); need = 1 - np.clip(wt * 1.0, 0, 1); k = np.clip(ww * 12, 0, 1) * need; fill += k * q / np.maximum(ww, 1e-4); fn += k * m / np.maximum(ww, 1e-4); wt = wt + k
    w0 = w.sum(); base = cc.sum((0, 1)) / w0; rest = np.clip(1 - wt, 0, 1); A = half(cc + fill + rest * base); B = half(nn + fn + rest * np.array([.5, .5, 1.])); B[..., 2] = half(a)[..., 0]
A = np.clip(A, 0, 1); srgb = np.where(A <= .0031308, A * 12.92, 1.055 * np.maximum(A, 1e-6) ** (1 / 2.4) - .055)
ia = Image.fromarray((srgb * 255 + .5).astype(np.uint8)); ib = Image.fromarray((np.clip(B, 0, 1) * 255 + .5).astype(np.uint8)); sz = []
Q = {'grass': (1024, 50, 512, 62), 'soil': (768, 56, 0, 0), 'spruce': (1024, 74, 1024, 72), 'blossom': (1024, 76, 1024, 74), 'firs': (1024, 66, 1024, 68)}[name]
for im, suf, w, q in ((ia, '', Q[0], Q[1]), (ib, '-n', Q[2], Q[3])):
    if not w: continue
    f = out + name + suf
    for k, e in ((1, ''), (2, '-m')): im.resize((w // k, w * H // W // k), Image.LANCZOS).save(f + e + '.webp', quality=q + (0 if k == 1 else 6), method=6); sz.append(os.path.getsize(f + e + '.webp') // 1024)
print('KB', sz, 'mean', (A.mean((0, 1)) if wrap else (cc.sum((0, 1)) / w0)).round(3).tolist())
