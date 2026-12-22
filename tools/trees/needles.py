"""Spruce twigs, needle by needle: python tools/trees/needles.py OUTDIR
Writes spruce_c.webp (colour, cover) and spruce_s.webp (slope x, slope y, how far up it lies, its own tone): eight sprays, 90 cm each, on one sheet of 1024, in the places the cards of the
trees already ask for (4 by 2). The old ones were strokes of one green, eight parts in 255 apart: no light and dark side, no brown twig, no pale young shoots, and in the wood every spruce was a
smear beside a scanned beech. Here each needle stands on its shoot at its own turn round it: the ones below are drawn first and dark, then the twig, then those above, each with two facets."""
import sys, math, random, os
import numpy as np
from PIL import Image, ImageDraw
out = sys.argv[1]; os.makedirs(out, exist_ok=True)
SS = 4; N = 1024; W = N * SS; CW, CH = 256 * SS, 512 * SS; PX = SS          # one point of the sheet is 1.75 mm
rnd = random.Random(1565)
col = Image.new('RGB', (W, W), (0, 0, 0)); cov = Image.new('L', (W, W), 0); nor = Image.new('RGB', (W, W), (128, 128, 255)); deep = Image.new('L', (W, W), 0); tone = Image.new('L', (W, W), 0)
D = [ImageDraw.Draw(i) for i in (col, cov, nor, deep, tone)]
clip = lambda v: int(max(0, min(255, round(v))))
def poly(p, c, n, d, t):
    l = math.sqrt(sum(x * x for x in n)) or 1; e = (clip(128 + 127 * n[0] / l), clip(128 + 127 * n[1] / l), clip(128 + 127 * n[2] / l))
    D[0].polygon(p, fill=tuple(clip(x) for x in c)); D[1].polygon(p, fill=255); D[2].polygon(p, fill=e); D[3].polygon(p, fill=clip(d * 255)); D[4].polygon(p, fill=clip(t * 255))
OLD, MID, YOUNG = np.array((44, 62, 38.)), np.array((60, 80, 43.)), np.array((92, 112, 52.))
def path(x, y, a, L, bend, wob):
    """a shoot as points every half point of the sheet: place, direction"""
    n = max(4, int(L / (0.5 * PX))); P = []; k = rnd.uniform(0, 9)
    for i in range(n + 1): t = i / n; P.append((x, y, a, t)); a += bend / n + wob * math.sin(k + t * 7) / n; x += math.cos(a) * L / n; y += math.sin(a) * L / n
    return P
def shoot(P, w0, w1, order, box, age, lay):
    """lay: 0 the needles behind the wood, 1 the wood, 2 those before it"""
    n = len(P) - 1; x0, x1 = box
    if lay == 1:
        for i in range(n):
            x, y, a, t = P[i]; X, Y, A, _ = P[i + 1]; w = (w0 + (w1 - w0) * t) * PX * 0.5; sx, sy = -math.sin(a), math.cos(a)
            base = np.array((104, 74, 47.)) * (1 - 0.25 * (order == 0)) + (rnd.uniform(-9, 9),) * 3
            for s0, s1, nz in ((-1, -.33, -.7), (-.33, .33, 0), (.33, 1, .7)):
                poly([(x + sx * w * s0, y + sy * w * s0), (X + sx * w * s0, Y + sy * w * s0), (X + sx * w * s1, Y + sy * w * s1), (x + sx * w * s1, y + sy * w * s1)], base * (1.06 - 0.35 * abs(nz)), (sx * nz, sy * nz, 0.75), 0.62, 0.45)
        return
    many = 0.58 if order else 0.48                 # needles each half point of shoot, on either half of it
    for i in range(1, n + 1):
        x, y, a, t = P[i]; c = many
        while c > 0:
            if rnd.random() > c: break
            c -= 1; u = rnd.uniform(0, math.pi); f = u if lay == 2 else -u                       # its turn round the shoot: 0 and pi lie in the sheet, pi/2 stands up toward the eye
            if lay == 2 and abs(math.cos(f)) < 0.42 and rnd.random() < 0.55: continue            # it is parted along the top, and there one sees the wood
            s, z = math.cos(f), math.sin(f); tip = max(0.0, (t - 0.86) / 0.14)
            lean = math.radians(rnd.gauss(52, 9)) * (1 - 0.62 * tip); L = rnd.gauss(10.2, 1.3) * PX * (0.82 if order == 2 else 1) * (1 - 0.22 * tip) * min(1, 0.55 + t * 4)
            dx, dy, dz = math.cos(a) * math.cos(lean) - math.sin(a) * math.sin(lean) * s, math.sin(a) * math.cos(lean) + math.cos(a) * math.sin(lean) * s, math.sin(lean) * z
            l2 = math.hypot(dx, dy); q = max(l2, 0.2); ex, ey = dx / q, dy / q; px_, py_ = -ey, ex; w = rnd.uniform(0.62, 0.86) * PX; mid = L * 0.55
            X, Y = x + dx * L, y + dy * L
            if not (x0 < X < x1) or not (2 < Y % CH < CH - 2): continue
            young = min(1.0, max(0.0, age + (t - 0.62) * 1.9)) * (1 if order else 0.75); own = rnd.gauss(1, 0.13)
            c0 = (MID * (1 - young) + YOUNG * young) if rnd.random() > 0.22 * (1 - young) else OLD
            if rnd.random() < 0.012: c0 = np.array((122, 88, 48.))                                # a dry one
            under = 1.0 if lay == 2 else 0.60; k = own * under; up = (0.50 + 0.34 * z) if lay == 2 else 0.24 + 0.12 * (1 + z)
            side = np.array((-math.sin(a) * s, math.cos(a) * s, max(z, 0.05))); face = np.array((0, 0, 1.0)) - np.array((dx, dy, dz)) * dz; tn = 0.40 + 0.10 * rnd.gauss(0, 1) + 0.24 * young
            for sg, li in ((-1, 0.90), (1, 1.12)):
                nn = 0.62 * side + 0.55 * face + sg * 0.42 * np.array((px_, py_, 0)); B = (x + dx * L * 0.03, y + dy * L * 0.03); M = (x + dx * mid, y + dy * mid)
                g = c0 * k * li; o1 = (B[0] + px_ * w * 0.42 * sg, B[1] + py_ * w * 0.42 * sg); o2 = (M[0] + px_ * w * 0.5 * sg, M[1] + py_ * w * 0.5 * sg)
                poly([B, M, o2, o1], g * 0.86, nn, up * 0.80, tn); poly([M, (X, Y), o2], g * 1.08, nn, min(1, up * 1.18), tn)
for cell in range(8):
    ox, oy = (cell % 4) * CW, (cell // 4) * CH; box = (ox + 5 * PX, ox + CW - 5 * PX); S = []
    main = path(ox + CW / 2, oy + CH - 2 * PX, -math.pi / 2 + rnd.uniform(-.03, .03), 484 * PX, rnd.uniform(-.10, .10), 0.10); S.append((main, 5.2, 1.7, 0, 0.0))
    at = rnd.uniform(18, 34); side = rnd.choice((-1, 1))
    while at < 440:
        i = int(at / 484 * (len(main) - 1)); x, y, a, t = main[i]; room = (118 if t < 0.55 else 118 * (1 - (t - 0.55) / 0.62)) * rnd.uniform(0.74, 1.0) * min(1, 0.62 + t * 1.8); an = rnd.uniform(0.80, 1.04) - 0.16 * t
        L = room / max(math.sin(an), 0.5) * PX; age = rnd.choice((0.0, 0.0, 0.15, 0.3)); p = path(x, y, a + side * an, L, -side * rnd.uniform(0.05, 0.34), 0.16); S.append((p, 2.5, 1.2, 1, age))
        if L > 58 * PX:
            b = rnd.uniform(24, 36); s2 = rnd.choice((-1, 1))
            while b * PX < L * 0.80:
                j = int(b * PX / L * (len(p) - 1)); X, Y, A, T = p[j]; l = (18 + 34 * (1 - T)) * rnd.uniform(0.7, 1.15) * PX; S.append((path(X, Y, A + s2 * rnd.uniform(0.72, 0.98), l, -s2 * rnd.uniform(0, 0.3), 0.1), 1.7, 1.0, 2, age + rnd.uniform(0, 0.3))); s2 = -s2; b += rnd.uniform(15, 27)
        at += rnd.uniform(20, 31); side = -side
    order = sorted(S, key=lambda q: (-q[3], rnd.random()))
    for lay in (0,): [shoot(p, a, b, o, box, g, lay) for p, a, b, o, g in order]
    for p, a, b, o, g in order: shoot(p, a, b, o, box, g, 1); shoot(p, a, b, o, box, g, 2)
A = np.asarray(cov, np.float32) / 255; pool = lambda M: M.reshape(N, SS, N, SS, -1).mean((1, 3)); a = pool(A[..., None]); safe = np.maximum(a, 1e-4)
C = (pool(((np.asarray(col, np.float32) / 255) ** 2.2) * A[..., None]) / safe) ** (1 / 2.2); Nn = pool((np.asarray(nor, np.float32) / 127.5 - 1) * A[..., None]) / safe; Nn /= np.maximum(np.linalg.norm(Nn, axis=-1, keepdims=True), 1e-4)
dp = pool(np.asarray(deep, np.float32)[..., None] / 255 * A[..., None]) / safe; tn = pool(np.asarray(tone, np.float32)[..., None] / 255 * A[..., None]) / safe
from scipy.ndimage import distance_transform_edt
near = distance_transform_edt(a[..., 0] < 0.12, return_distances=False, return_indices=True); fill = lambda M: M[near[0], near[1]]
alpha = np.clip(a[..., 0] * 1.18, 0, 1); rgb = fill(C); sl = fill(np.dstack([Nn[..., 0] * .5 + .5, Nn[..., 1] * .5 + .5, dp[..., 0], tn[..., 0]]))
u8 = lambda M: np.clip(M * 255 + .5, 0, 255).astype(np.uint8); c_ = np.dstack([u8(rgb), u8(alpha)]); s_ = u8(sl)
Image.fromarray(c_, 'RGBA').save(out + '/spruce_c.webp', quality=94, method=6, exact=True); Image.fromarray(s_, 'RGBA').save(out + '/spruce_s.webp', quality=88, method=6, exact=True)
k = alpha > .5; print('cover %.3f' % alpha.mean(), 'colour', c_[k][:, :3].mean(0).round(1), 'std', c_[k][:, :3].std(0).round(1), 'slope/up/tone', s_[k].mean(0).round(1), s_[k].std(0).round(1), {f: os.path.getsize(out + '/' + f) for f in os.listdir(out) if f.startswith('spruce_')})
# smaller pictures of a twig lose needles at their cut edge: what each needs to keep them (as pack.py has it)
q = alpha; want = (q > .45).mean(); cut = []
for l in range(8):
    if l: q = q.reshape(q.shape[0] // 2, 2, -1, 2).mean((1, 3))
    lo, hi = .5, 3.
    for _ in range(24):
        m = (lo + hi) / 2
        if (q * m > .45).mean() < want: lo = m
        else: hi = m
    cut.append(round(min(3., hi), 3))
print('cut', cut)
