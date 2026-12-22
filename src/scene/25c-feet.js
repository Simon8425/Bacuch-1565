/* THE FOOT OF A TREE. In the file of trees (assets/trees_hero4.bin) a root is a pipe of four to six rings stuck into the stem: its end was a flat cut, its bends were corners, and where it met
   the bark there was a hard seam with the furrows running two ways. Here, once, while the trees are read, the lowest arm's length of every stout stem is shaped anew out of the same lines:
   stem and roots are one body (the distance to each, run together softly), the skin is laid over that body, and farther out each root goes on as a smooth, winding, tapering limb that sinks
   under the leaves. Every point keeps the way the bark ran on the stem and the way it runs along the root, so one can give way to the other plate by plate (25b, FS_BARK).
   The lines themselves are kept (t.roots): the ground banks up along them (21a) */
(() => {
  'use strict';
  const SK = window.SK;
  /* THE KERNEL: it knows nothing of the page and stands by itself, for its text is handed to the workers below. In: the wood of one tree, points and triangles. Out: the new points and all the wood's triangles anew */
  const kernel = (dice) => {
  const TOP = 0.72, PI2 = Math.PI * 2, STRIDE = 28;      /* how high the new foot reaches, in metres of the tree's own; the points above it stay as they were */
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), mix = (a, b, t) => a + (b - a) * t, smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
  const half = (v) => { f32[0] = v; const x = u32[0], s = (x >>> 16) & 0x8000, e = ((x >>> 23) & 255) - 112; if (e <= 0) return s; if (e > 30) return s | 0x7bff; return s | (e << 10) | ((x >>> 13) & 1023); };
  const open = (h) => { const e = (h >> 10) & 31, m = h & 1023, s = h & 0x8000 ? -1 : 1; return e ? s * (1 + m / 1024) * 2 ** (e - 15) : s * m * 2 ** -24; };

  /* the points of a level, read one by one (only the wood is here: it comes before all the leaves) */
  const reader = (t, l) => {
    const d = new DataView(l.vertices.buffer, l.vertices.byteOffset, l.vertices.byteLength), k = t.scale;
    const raw = l.vertices; return { n: d.byteLength / STRIDE, root: (i) => (raw[i * STRIDE + 7] & 3) === 2, at: (i) => [d.getInt16(i * STRIDE, true) * k, d.getInt16(i * STRIDE + 2, true) * k, d.getInt16(i * STRIDE + 4, true) * k], normal: (i) => [d.getInt8(i * STRIDE + 8) / 127, d.getInt8(i * STRIDE + 9) / 127, d.getInt8(i * STRIDE + 10) / 127], ao: (i) => d.getUint8(i * STRIDE + 15) / 255, u: (i) => open(d.getUint16(i * STRIDE + 16, true)), v: (i) => open(d.getUint16(i * STRIDE + 18, true)) };
  };
  /* rings of points: those of one ring share how far up the bark they lie */
  const ringsOf = (R, from, to) => { const out = []; let a = from; for (let i = from + 1; i <= to; i++) if (i === to || Math.abs(R.v(i) - R.v(a)) > 1e-3) { out.push([a, i - a]); a = i; } return out; };
  const middle = (R, [a, n]) => { const c = [0, 0, 0]; for (let i = 0; i < n - 1; i++) { const p = R.at(a + i); for (let k = 0; k < 3; k++) c[k] += p[k] / (n - 1); } return c; };

  /* the lines of the roots as the file has them: [x, y, z, radius] */
  const readRoots = (R) => {
    const out = [], isRoot = R.root;
    /* the first limb is the stem: its lowest rings carry the mark of a root too */
    let q = 0; while (q < R.n && isRoot(q)) q++;
    while (q < R.n) {
      if (!isRoot(q)) { q++; continue; } let e = q; while (e < R.n && isRoot(e)) e++;
      let line = null, u0 = 0, v0 = 0; for (const g of ringsOf(R, q, e)) { const u = R.u(g[0]), v = R.v(g[0]), c = middle(R, g); if (g[1] < 4) { line = null; continue; } let r = 0; for (let k = 0; k < g[1] - 1; k++) { const p = R.at(g[0] + k); r += Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) / (g[1] - 1); }
        if (!line || Math.abs(u - u0) > 2e-2 || v < v0) out.push((line = [])); u0 = u; v0 = v; line.push([...c, r]); }
      q = e;
    }
    return out.filter((l) => l.length > 2);
  };
  /* the kinds that came without any: a few of the same sort, thrown by the name */
  const throwRoots = (t, R0, rng) => {
    const out = [], n = 5 + Math.floor(rng() * 3), turn = rng() * PI2;
    for (let i = 0; i < n; i++) { let a = turn + (i + (rng() - 0.5) * 0.6) / n * PI2; const r = R0 * (0.22 + 0.16 * rng()) + 0.012, far = R0 * (2.4 + 2.6 * rng()) + 0.35, line = [[0, 0.2, 0, r]], steps = 6; let x = Math.cos(a) * R0 * 0.95, z = Math.sin(a) * R0 * 0.95;
      const bend = (rng() - 0.5) * 0.5; for (let k = 0; k <= steps; k++) { const s = k / steps; line.push([x, mix(0.05 + r * 0.6, r * 0.25, Math.min(1, s * 2.5)) - smooth(0.7, 1, s) * 0.18, z, r * (1 - 0.82 * s)]); a += bend * (0.6 + 0.8 * rng()) + (rng() - 0.5) * 0.35; x += Math.cos(a) * far / steps; z += Math.sin(a) * far / steps; }
      out.push(line); }
    return out;
  };

  /* a limb: its line drawn through its few points without a corner, how far along, its radius, and how its bark runs */
  const limbOf = (P, rng, step) => {
    const Q = [], n = P.length, at = (i) => P[clamp(i, 0, n - 1)];
    for (let i = 0; i < n - 1; i++) { const a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2), long = Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2]), m = Math.max(1, Math.ceil(long / step)); if (long < 1e-4) continue;
      /* the bend is told by the length of the piece, so that a short one beside a long one does not loop */
      const la = Math.max(1e-3, Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])), ld = Math.max(1e-3, Math.hypot(d[0] - c[0], d[1] - c[1], d[2] - c[2]));
      for (let k = 0; k < m; k++) { const s = k / m, s2 = s * s, s3 = s2 * s, q = []; for (let j = 0; j < 4; j++) { const m0 = i ? (c[j] - a[j]) * long / (long + la) : c[j] - b[j], m1 = i < n - 2 ? (d[j] - b[j]) * long / (long + ld) : c[j] - b[j]; q.push((2 * s3 - 3 * s2 + 1) * b[j] + (s3 - 2 * s2 + s) * m0 + (3 * s2 - 2 * s3) * c[j] + (s3 - s2) * m1); } q[3] = clamp(q[3], Math.min(b[3], c[3]), Math.max(b[3], c[3])); Q.push(q); } }
    Q.push(P[n - 1].slice()); const L = { p: Q, s: [0], v: [rng() * 7], u: rng() * 7, long: 0, lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9], big: Math.max(...P.map((p) => p[3])), knots: [rng() * 7, rng() * 7, rng() * 7] };
    for (let i = 1; i < Q.length; i++) { const d = Math.hypot(Q[i][0] - Q[i - 1][0], Q[i][1] - Q[i - 1][1], Q[i][2] - Q[i - 1][2]); L.s.push(L.s[i - 1] + d); /* a thin root has finer bark, but not a stem's bark shrunk to its girth */ L.v.push(L.v[i - 1] + d / (1.2 * Math.pow(Math.min(1, PI2 * Math.max(Q[i][3], 0.012) / 1.2), 0.7))); }
    L.long = L.s[L.s.length - 1]; for (const q of Q) for (let k = 0; k < 3; k++) { L.lo[k] = Math.min(L.lo[k], q[k] - q[3]); L.hi[k] = Math.max(L.hi[k], q[k] + q[3]); }
    /* the pieces laid flat, with their lengths, and a box about every five of them: most are passed over unasked */
    const m = Q.length - 1; L.g = new Float64Array(m * 9); for (let i = 0; i < m; i++) { const a = Q[i], b = Q[i + 1], x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2]; L.g.set([a[0], a[1], a[2], x, y, z, 1 / (x * x + y * y + z * z + 1e-12), a[3], b[3] - a[3]], i * 9); }
    L.n = m; L.c = Math.ceil(m / 5); L.hint = 0; L.b = new Float64Array(L.c * 6); for (let c = 0; c * 5 < m; c++) for (let k = 0; k < 3; k++) { let lo = 1e9, hi = -1e9; for (let i = c * 5; i <= Math.min(m, c * 5 + 5); i++) { lo = Math.min(lo, Q[i][k] - Q[i][3]); hi = Math.max(hi, Q[i][k] + Q[i][3]); } L.b[c * 6 + k] = lo; L.b[c * 6 + 3 + k] = hi; }
    return L;
  };
  /* how far a point lies from a limb, if nearer than `most`; o: slope x y z, piece, place along it. It is asked two million times while the trees are read, point after point close by each other: so the
     five pieces that won last time are measured first, and nearly all the others are then passed over by their boxes. Everything here is plain numbers in flat rows: no object is made */
  const o = new Float64Array(5);
  const toLimb = (L, x, y, z, most) => {
    const g = L.g, B = L.b, n = L.n, chunks = L.c, hint = L.hint; let best = most, bi = -1, bt = 0, bx = 0, by = 0, bz = 0, bl = 0, won = hint;
    for (let w = -1; w < chunks; w++) {
      if (w === hint) continue; const c = w < 0 ? hint : w, e = c * 6;
      const x0 = B[e], y0 = B[e + 1], z0 = B[e + 2], x1 = B[e + 3], y1 = B[e + 4], z1 = B[e + 5], ex = x0 > x ? x0 - x : x > x1 ? x - x1 : 0, ey = y0 > y ? y0 - y : y > y1 ? y - y1 : 0, ez = z0 > z ? z0 - z : z > z1 ? z - z1 : 0, out = ex * ex + ey * ey + ez * ez; if (out > 0 && (best <= 0 || out > best * best)) continue;
      for (let i = c * 5, to = Math.min(n, i + 5), q = i * 9; i < to; i++, q += 9) { const wx = x - g[q], wy = y - g[q + 1], wz = z - g[q + 2], ax = g[q + 3], ay = g[q + 4], az = g[q + 5]; let t = (wx * ax + wy * ay + wz * az) * g[q + 6]; t = t < 0 ? 0 : t > 1 ? 1 : t; const qx = wx - ax * t, qy = wy - ay * t, qz = wz - az * t, r = g[q + 7] + g[q + 8] * t, l2 = qx * qx + qy * qy + qz * qz, need = best + r; if (need <= 0 || l2 >= need * need) continue; const l = Math.sqrt(l2), d = l - r; if (d < best) { best = d; bi = i; bt = t; bx = qx; by = qy; bz = qz; bl = l; won = c; } }
    }
    if (bi < 0) return 1e9; L.hint = won; const k = 1 / (bl || 1e-6); o[0] = bx * k; o[1] = by * k; o[2] = bz * k; o[3] = bi; o[4] = bt; return best;
  };
  const barkAt = (L) => {
    const i = o[3]; let dx = o[0], dy = o[1], dz = o[2]; const a = L.p[i], b = L.p[i + 1]; let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2]; const l = Math.hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l; let sx = tz, sz = -tx; const m = Math.hypot(sx, sz) || 1; sx /= m; sz /= m; const ux = ty * sz, uy = tz * sx - tx * sz, uz = -ty * sx;      /* side: level, across the limb; up: square to both */
    const along = dx * tx + dy * ty + dz * tz; dx -= tx * along; dy -= ty * along; dz -= tz * along; return [L.u + Math.atan2(dx * sx + dz * sz, dx * ux + dy * uy + dz * uz) / PI2, mix(L.v[i], L.v[i + 1], o[4])];
  };

  return (t) => {
    let seed = 7; for (const c of t.name.replace(/^snag_b/, 'beech_x').replace(/^snag_o/, 'oak_w')) seed = (seed * 31 + c.charCodeAt(0)) >>> 0; const rng = dice(seed);
    /* ---- the stem, as the finest level has it */
    const R0 = reader(t, t.levels[0]), stemOf = (R, l) => { const n = ringsOf(R, 0, Math.min(R.n, 120))[0][1], ix = l.indices; if (n < 6 || ix[0] !== 0 || ix[1] !== 1 || ix[2] !== n + 1 || ix[5] !== n) return null; let j = 0; while (middle(R, [(j + 1) * n, n])[1] < TOP + 0.10) j++; return { n, ix, j }; };
    const S0 = stemOf(R0, t.levels[0]); if (!S0) return null;
    const stem = []; for (let j = 0; j <= S0.j + 1; j++) { const c = middle(R0, [j * S0.n, S0.n]); let lo = 1e9, sum = 0; for (let k = 0; k < S0.n - 1; k++) { const p = R0.at(j * S0.n + k), r = Math.hypot(p[0] - c[0], p[2] - c[2]); lo = Math.min(lo, r); sum += r / (S0.n - 1); } stem.push({ y: c[1], x: c[0], z: c[2], r: mix(lo, sum, mix(0.40, 1, smooth(0.25, TOP, c[1]))), mean: sum }); }
    for (let j = stem.length - 2; j >= 0; j--) stem[j].r = Math.max(stem[j].r, stem[j + 1].r * 1.004);      /* never waisted: it only widens on its way down */
    const stemAt = (y, key) => { let i = 0; while (i < stem.length - 2 && stem[i + 1].y < y) i++; const a = stem[i], b = stem[i + 1]; return mix(a[key], b[key], clamp((y - a.y) / (b.y - a.y || 1), 0, 1)); };
    const cx = stemAt(0.3, 'x'), cz = stemAt(0.3, 'z'), Rt = stemAt(TOP, 'mean');
    /* a slim stem was widened as it was drawn (uButt): now it is so in the mesh */
    const slim = t.trunk < 0.24 ? (t.trunk < 0.17 ? 0.62 : 0.34) : 0.05, sl = 0.16 + t.trunk * 0.9, wide = (y) => 1 + slim * Math.max(0, Math.exp(-Math.max(y, 0) / sl) - Math.exp(-TOP / sl)), table = new Float64Array(66), tx_ = new Float64Array(66), tz_ = new Float64Array(66), GRID = 64 / (TOP + 0.45); for (let i = 0; i < 66; i++) { const y = -0.4 + i / 64 * (TOP + 0.45); table[i] = stemAt(y, 'r') * wide(y); tx_[i] = stemAt(y, 'x'); tz_[i] = stemAt(y, 'z'); }      /* a leaning stem keeps its own middle all the way down */
    const thick = (y) => { const w = clamp((y + 0.4) * GRID, 0, 64), i = w | 0; return table[i] + (table[i + 1] - table[i]) * (w - i); };
    /* ---- the roots */
    let raw = readRoots(R0); const own = raw.length > 0; if (!own) raw = throwRoots(t, stemAt(0.1, 'r') * wide(0.1), rng); const limbs = [];
    for (const l of raw) {
      const from = Math.hypot(l[0][0] - cx, l[0][2] - cz), Rl = stemAt(0.1, 'r') * wide(0.1), P = []; let k = 0;
      if (from < Rl * 0.6) {      /* it comes out of the stem: down its side first, like a buttress, and then away */
        while (k < l.length - 2 && Math.hypot(l[k][0] - cx, l[k][2] - cz) < Rl + l[k][3] * 0.5) k++;
        const a = Math.atan2(l[k][2] - cz, l[k][0] - cx), r = Math.min(l[k][3] * 1.08, Rl * 0.55), y0 = Math.min(0.60, 0.17 + r * 2.1), y1 = Math.min(y0 - 0.12, 0.07 + r * 1.15), put = (y, f, rr) => { const q = stemAt(y, 'r') * wide(y) * f; P.push([cx + Math.cos(a) * q, y, cz + Math.sin(a) * q, rr]); };
        put(y0, 0.80, r * 0.62); put(y1, 0.97, r * 0.92);
      }
      const far = l.length - 1; for (let i = k; i <= far; i++) { const p = l[i], s = i / far; if (P.length > 0 && P.length < 3 && Math.hypot(p[0] - P[P.length - 1][0], p[2] - P[P.length - 1][2]) < p[3] * 0.7) continue; const wag = (rng() - 0.5) * 0.7 * p[3]; P.push([p[0] + wag, p[1] - 0.34 * p[3] - (s > 0.75 ? (s - 0.75) * 4 * (0.5 * p[3] + 0.02) : 0), p[2] - wag, Math.max(p[3], 0.010)]); }
      if (P.length > 2) limbs.push(limbOf(P, rng, 0.05));
    }
    limbs.sort((a, b) => b.big - a.big);
    /* what the ground needs of them: the stem's foot and the lines, coarse */
    const roots = { foot: [cx, cz, stemAt(0.02, 'r') * wide(0.02)], lines: limbs.filter((L) => L.big > 0.024).map((L) => { const out = [], n = Math.max(2, Math.round(L.long / 0.22)); for (let i = 0; i <= n; i++) { const s = L.long * i / n; let j = 0; while (j < L.s.length - 2 && L.s[j + 1] < s) j++; const f = clamp((s - L.s[j]) / (L.s[j + 1] - L.s[j] || 1), 0, 1); out.push(L.p[j].map((v, q) => mix(v, L.p[j + 1][q], f))); } return out; }) };

    return { roots, levels: t.levels.map((l, lod) => {
      const R = lod ? reader(t, l) : R0, S = lod ? stemOf(R, l) : S0; if (!S) return null;
      const n = S.n, lift = [0, 1].map((k) => middle(R, [(S.j + k) * n, n])[1]), f = clamp((TOP - lift[0]) / (lift[1] - lift[0]), 0, 1);
      const rim = []; for (let k = 0; k < n; k++) { const a = S.j * n + k, b = a + n, p = R.at(a), q = R.at(b), N = R.normal(a), M = R.normal(b); rim.push({ p: p.map((v, i) => mix(v, q[i], f)), n: N.map((v, i) => mix(v, M[i], f)), u: R.u(a), v: mix(R.v(a), R.v(b), f), ao: mix(R.ao(a), R.ao(b), f) }); }
      const vPer = (R.v((S.j + 1) * n) - R.v(S.j * n)) / Math.max(1e-3, lift[1] - lift[0]), tc = [0, 0, 0]; for (let k = 0; k < n - 1; k++) for (let i = 0; i < 3; i++) tc[i] += rim[k].p[i] / (n - 1);
      /* the coarse level has a ring at one's knee and the next one high up the stem: between them it was drawn thinner or thicker than the fine one is here (a pollard willow by half). Here it gets the same girth */
      if (lod) { let r = 0; for (let k = 0; k < n - 1; k++) r += Math.hypot(rim[k].p[0] - tc[0], rim[k].p[2] - tc[2]) / (n - 1); for (const q of rim) for (const i of [0, 2]) q.p[i] = tc[i] + (q.p[i] - tc[i]) * Rt / r; }
      /* how the rim goes round, by the angle: its points are asked for between the old ones, so the new skin starts exactly on the old edge */
      let turn = 0; { const a = Math.atan2(rim[0].p[2] - tc[2], rim[0].p[0] - tc[0]), b = Math.atan2(rim[1].p[2] - tc[2], rim[1].p[0] - tc[0]); turn = Math.sin(b - a) > 0 ? 1 : -1; } const first = Math.atan2(rim[0].p[2] - tc[2], rim[0].p[0] - tc[0]), round = rim.map((q) => Math.hypot(q.p[0] - tc[0], q.p[2] - tc[2])), meanR = round.slice(0, -1).reduce((a, b) => a + b, 0) / (n - 1);
      /* and how high the edge lies on that side: a crooked stem's rings are tilted, by a hand up on one side and down on the other. The new skin starts from there, not from one level: else it went back over itself in a crease */
      const rounds = new Float64Array(round.map((v) => v / meanR)), brims = new Float64Array(rim.map((q) => q.p[1])), side = new Float64Array(2), TURN = turn / PI2, shape = (a) => { let w = (a - first) * TURN; w = (w - Math.floor(w)) * (n - 1); const i = Math.min(n - 2, w | 0); side[0] = rounds[i] + (rounds[i + 1] - rounds[i]) * (w - i); side[1] = brims[i] + (brims[i + 1] - brims[i]) * (w - i); };
      /* ---- the body: the stem and the limbs in it, run together. This is asked a million times. body() tells how far a point lies from it; asked for 1 the slope there too, and for 2 also which limb is near and how near the next one */
      const G = new Float64Array(8), GX = 0, GY = 1, GZ = 2, NEAR = 3, SECOND = 4, WHO = 5, STEM = 6, who = new Int32Array(limbs.length), box = new Float64Array(limbs.length * 8); let whoN = 0;
      limbs.forEach((L, k) => box.set([...L.lo, ...L.hi, 0.05 + 0.55 * L.big], k * 8));
      /* only the limbs that pass near what is being shaped are asked at all */
      const about = (x0, y0, z0, x1, y1, z1, m) => { whoN = 0; for (let k = 0, q = 0; k < limbs.length; k++, q += 8) if (box[q] - m < x1 && box[q + 3] + m > x0 && box[q + 1] - m < y1 && box[q + 4] + m > y0 && box[q + 2] - m < z1 && box[q + 5] + m > z0) who[whoN++] = k; };
      /* the stem alone at a height, for one way out from its middle: radius and how it widens */
      const flare = (h, sh, sh_, brim) => { const w = clamp((h + 0.4) * GRID, 0, 64), i = w | 0; let e = (h - 0.34) / (brim - 0.34); e = e < 0 ? 0 : e > 1 ? 1 : e; e = e * e * (3 - 2 * e); return (table[i] + (table[i + 1] - table[i]) * (w - i)) * sh_ * (1 - e) + meanR * sh * e; };
      /* the limbs laid to it one by one, only where they are near enough to change anything */
      const joined = (x, y, z, d) => {
        for (let c = 0; c < whoN; c++) { const k = who[c], q = k * 8, w = box[q + 6], reach = d + w, bx = box[q] > x ? box[q] - x : x > box[q + 3] ? x - box[q + 3] : 0, by = box[q + 1] > y ? box[q + 1] - y : y > box[q + 4] ? y - box[q + 4] : 0, bz = box[q + 2] > z ? box[q + 2] - z : z > box[q + 5] ? z - box[q + 5] : 0; if (reach < 0 ? bx + by + bz > 0 : bx * bx + by * by + bz * bz > reach * reach) continue;
          const e = toLimb(limbs[k], x, y, z, reach); if (e > 1e8) continue; const h = clamp(0.5 + 0.5 * (d - e) / w, 0, 1); d = d + (e - d) * h - w * h * (1 - h); }
        return d;
      };
      const body = (x, y, z, ask) => {
        const g_ = clamp((y + 0.4) * GRID, 0, 64), i = g_ | 0, mx = tx_[i] + (tx_[i + 1] - tx_[i]) * (g_ - i), mz = tz_[i] + (tz_[i + 1] - tz_[i]) * (g_ - i); shape(Math.atan2(z - mz, x - mx)); const sh = side[0], brim = side[1], sh_ = mix(1, sh, 0.45), f_ = smooth(0.45, brim, y), dx = x - mix(mx, tc[0], f_), dz = z - mix(mz, tc[2], f_), rho = Math.sqrt(dx * dx + dz * dz) || 1e-6, slope = (flare(y + 0.03, sh, sh_, brim) - flare(y - 0.03, sh, sh_, brim)) / 0.06, c = 1 / Math.sqrt(1 + slope * slope);
        let d = (rho - flare(y, sh, sh_, brim)) * c; if (!ask) return joined(x, y, z, d);
        let gx = dx / rho * c, gy = -slope * c, gz = dz / rho * c, near = 1e9, second = 1e9, at = -1; G[STEM] = d;
        for (let c = 0; c < whoN; c++) { const k = who[c], q = k * 8, w = box[q + 6], reach = d + w, bx = box[q] > x ? box[q] - x : x > box[q + 3] ? x - box[q + 3] : 0, by = box[q + 1] > y ? box[q + 1] - y : y > box[q + 4] ? y - box[q + 4] : 0, bz = box[q + 2] > z ? box[q + 2] - z : z > box[q + 5] ? z - box[q + 5] : 0; if (reach < 0 ? bx + by + bz > 0 : bx * bx + by * by + bz * bz > reach * reach) continue;
          const e = toLimb(limbs[k], x, y, z, ask > 1 ? Math.max(reach, 0) + 0.12 : reach); if (e > 1e8) continue; if (e < near) { second = near; near = e; at = k; } else if (e < second) second = e;
          const h = clamp(0.5 + 0.5 * (d - e) / w, 0, 1); if (h <= 0) continue; d = d + (e - d) * h - w * h * (1 - h); gx += (o[0] - gx) * h; gy += (o[1] - gy) * h; gz += (o[2] - gz) * h; }
        const m = 1 / (Math.sqrt(gx * gx + gy * gy + gz * gz) || 1); G[GX] = gx * m; G[GY] = gy * m; G[GZ] = gz * m; G[NEAR] = near; G[SECOND] = second; G[WHO] = at; return d;
      };
      const shade = (x, y, z, nx, ny, nz, ao) => { const e = 0.14, h = y + ny * e, q = body(x + nx * e, h, z + nz * e, 0), low = clamp((h + 0.06) / 0.22, 0, 1); return ao * mix(0.42, 1, clamp(q / e, 0, 1)) * mix(0.72, 1, low); };
      const lie = (y, brim) => 1 - smooth(0.16, brim + 0.01, y);
      /* ---- written among the old ones: the new points go straight into the bytes the graphics card will read */
      const base = l.points; let bytes = new Uint8Array(0), out = new DataView(bytes.buffer), count = 0;
      const more = (n) => { if ((count + n) * STRIDE <= bytes.length) return; const b = new Uint8Array(Math.max((count + n) * STRIDE, bytes.length * 2, 6000 * STRIDE)); b.set(bytes); bytes = b; out = new DataView(b.buffer); };
      const write = (x, y, z, nx, ny, nz, u, v, u2, v2, w, ao, r, g, b, low) => {
        const a = count * STRIDE, m = 127 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1), k = t.scale; out.setInt16(a, clamp(Math.round(x / k), -32767, 32767), true); out.setInt16(a + 2, clamp(Math.round(y / k), -32767, 32767), true); out.setInt16(a + 4, clamp(Math.round(z / k), -32767, 32767), true); out.setUint16(a + 6, 2 << 8 | clamp(Math.round(low * 63), 0, 63) << 10, true);
        out.setInt8(a + 8, Math.round(nx * m)); out.setInt8(a + 9, Math.round(ny * m)); out.setInt8(a + 10, Math.round(nz * m)); out.setUint8(a + 12, clamp(Math.round(r * 127), 0, 255)); out.setUint8(a + 13, clamp(Math.round(g * 127), 0, 255)); out.setUint8(a + 14, clamp(Math.round(b * 127), 0, 255)); out.setUint8(a + 15, clamp(Math.round(ao * 255), 0, 255));
        out.setUint16(a + 16, half(u), true); out.setUint16(a + 18, half(v), true); out.setUint16(a + 20, half(u2), true); out.setUint16(a + 22, half(v2), true); out.setInt8(a + 24, Math.round(w * 127)); return count++;
      };
      let foot = new Uint32Array(24000), feet = 0; const three = (a, b, c) => { if (feet + 3 > foot.length) { const f = new Uint32Array(foot.length * 2); f.set(foot); foot = f; } foot[feet++] = a; foot[feet++] = b; foot[feet++] = c; };
      /* ---- the skin round the stem */
      const Rf = stemAt(0.04, 'r') * wide(0.04), cols = lod ? (Rf > 0.35 ? 40 : 28) : Rf > 0.45 ? 104 : Rf > 0.28 ? 84 : 56, rows = lod ? 9 : 19, fine = lod ? 22 : 40, outer = Rf + Math.min(0.24, 0.05 + Rf * 0.42), yk = Math.min(0.36, 0.14 + Rf * 0.5);
      /* one row of numbers for each point of the skin: place, slope, bark by the stem, whose root it is, how much of it, shade, how high the edge is above it */
      const W = 12, skin = new Float64Array((cols + 1) * (rows + 1) * W), path = new Float64Array((fine + 1) * 4);
      for (let c = 0; c < cols; c++) {
        const w = c / cols * (n - 1), i = Math.min(n - 2, Math.floor(w)), g = w - i, A = rim[i], B = rim[i + 1], px = mix(A.p[0], B.p[0], g), py = mix(A.p[1], B.p[1], g), pz = mix(A.p[2], B.p[2], g), tn = A.n.map((v, q) => mix(v, B.n[q], g)), tu = mix(A.u, B.u, g), tv = mix(A.v, B.v, g), ta = mix(A.ao, B.ao, g), a = Math.atan2(pz - tc[2], px - tc[0]), cosA = Math.cos(a), sinA = Math.sin(a), shA = (shape(a), side[0]), shA_ = mix(1, shA, 0.45), top = Math.max(TOP, py);
        let q = meanR, m = 1; path[0] = px; path[1] = py; path[2] = pz; path[3] = 0; { const x0 = cx + cosA * meanR * 0.3, z0 = cz + sinA * meanR * 0.3, x1 = cx + cosA * (outer + 0.05), z1 = cz + sinA * (outer + 0.05); about(Math.min(x0, x1), -0.3, Math.min(z0, z1), Math.max(x0, x1), top, Math.max(z0, z1), 0.22); }
        for (let j = 1; j <= fine; j++) {
          const s = j / fine, down = s < 0.45, y0 = down ? mix(py, yk, s / 0.45) : yk, tilt = down ? 0 : (s - 0.45) / 0.55 * 1.12, ct = Math.cos(tilt), ca = cosA * ct, sa = sinA * ct, dy = -Math.sin(tilt), e_ = smooth(0.45, py, y0), g_ = clamp((y0 + 0.4) * GRID, 0, 64), i_ = g_ | 0, ox = mix(tx_[i_] + (tx_[i_ + 1] - tx_[i_]) * (g_ - i_), tc[0], e_), oz = mix(tz_[i_] + (tz_[i_ + 1] - tz_[i_]) * (g_ - i_), tc[2], e_), most = outer / Math.max(0.2, ct);
          let x = 0, y = y0, z = 0; q = Math.min(q, most);
          /* level rays keep to one height and one side of the stem: what the stem is there is worked out once for the whole ray */
          let r0 = 0, c0 = 0; if (down) { const sl = (flare(y0 + 0.03, shA, shA_, py) - flare(y0 - 0.03, shA, shA_, py)) / 0.06; c0 = 1 / Math.sqrt(1 + sl * sl); r0 = flare(y0, shA, shA_, py); }
          for (let k = 0; k < 10; k++) { x = ox + ca * q; y = y0 + dy * q; z = oz + sa * q; const d = down ? joined(x, y, z, (q - r0) * c0) : body(x, y, z, 0); if (Math.abs(d) < 0.002 || q >= most && d < 0) break; q = clamp(q - d * 0.95, 0.02, most); }
          const b = m++ * 4, dx = x - path[b - 4], ey = y - path[b - 3], dz = z - path[b - 2]; path[b] = x; path[b + 1] = y; path[b + 2] = z; path[b + 3] = path[b - 1] + Math.sqrt(dx * dx + ey * ey + dz * dz); if (y < -0.16) break;
        }
        /* spread evenly along the way down */
        const all = path[m * 4 - 1]; let j = 0;
        for (let r = 0; r <= rows; r++) { const s = all * r / rows; while (j < m - 2 && path[j * 4 + 7] < s) j++; const b = j * 4, f_ = clamp((s - path[b + 3]) / (path[b + 7] - path[b + 3] || 1), 0, 1); let x = mix(path[b], path[b + 4], f_), y = mix(path[b + 1], path[b + 5], f_), z = mix(path[b + 2], path[b + 6], f_);
          if (r > 1) for (let k = 0; k < 2; k++) { const e = clamp(body(x, y, z, 1), -0.02, 0.02), hx = x - cx, hz = z - cz; if (hx * hx + hz * hz < (outer - 0.01) * (outer - 0.01)) { x -= G[GX] * e; y -= G[GY] * e; z -= G[GZ] * e; } }
          let nx = tn[0], ny = tn[1], nz = tn[2], k = -1, rootly = 0, ao = ta;
          if (r) { body(x, y, z, 2); nx = G[GX]; ny = G[GY]; nz = G[GZ]; k = G[WHO]; if (k >= 0) rootly = clamp(0.5 + (G[STEM] - G[NEAR]) / (0.05 + 0.5 * limbs[k].big), 0, 1) * clamp((G[SECOND] - G[NEAR]) / (0.05 + 0.2 * limbs[k].big) + 0.25, 0, 1);
            if (r === 1) { nx = mix(nx, tn[0], 0.4); ny = mix(ny, tn[1], 0.4); nz = mix(nz, tn[2], 0.4); } ao = mix(shade(x, y, z, nx, ny, nz, ta * 1.12), ta, smooth(0.45, py, y)); }
          const hx = x - cx, hz = z - cz, at = (c * (rows + 1) + r) * W; skin[at] = x; skin[at + 1] = y; skin[at + 2] = z; skin[at + 3] = nx; skin[at + 4] = ny; skin[at + 5] = nz; skin[at + 6] = tu; skin[at + 7] = tv - vPer * ((py - y) + 0.5 * Math.max(0, Math.sqrt(hx * hx + hz * hz) - meanR)); skin[at + 8] = k; skin[at + 9] = rootly; skin[at + 10] = ao; skin[at + 11] = py; }
      }
      { const last = cols * (rows + 1) * W; skin.copyWithin(last, 0, (rows + 1) * W); for (let r = 0; r <= rows; r++) skin[last + r * W + 6] += rim[n - 1].u - rim[0].u; }      /* once round: the same points, the bark one turn on */
      /* a point is written once for each root whose bark it carries */
      const kinds = limbs.length + 1, have = new Int32Array((cols + 1) * (rows + 1) * kinds).fill(-1), point = (p, k) => { const key = p * kinds + k + 1; if (have[key] >= 0) return have[key]; const a = p * W, x = skin[a], y = skin[a + 1], z = skin[a + 2]; let u2 = 0, v2 = 0, w = 0; if (k >= 0) { toLimb(limbs[k], x, y, z, 1e9); const b = barkAt(limbs[k]); u2 = b[0]; v2 = b[1]; w = skin[a + 8] === k ? skin[a + 9] : 0; } more(1); return (have[key] = write(x, y, z, skin[a + 3], skin[a + 4], skin[a + 5], skin[a + 6], skin[a + 7], u2, v2, w, skin[a + 10], 1, 1, 1, lie(y, skin[a + 11]))); };
      const patch = (a, b, c) => { let k = -1, best = 0.001; const A = skin[a * W + 9], B = skin[b * W + 9], C = skin[c * W + 9]; if (A > best) { best = A; k = skin[a * W + 8]; } if (B > best) { best = B; k = skin[b * W + 8]; } if (C > best) k = skin[c * W + 8]; const i = point(a, k), j = point(b, k); three(base + i, base + j, base + point(c, k)); };
      for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) { const a = c * (rows + 1) + r, b = a + rows + 1, d = a + 1, e = b + 1; if (r & 1 ^ c & 1) { patch(a, e, b); patch(a, d, e); } else { patch(a, d, b); patch(b, d, e); } }
      const skinned = count;
      /* ---- the roots beyond it */
      for (const L of limbs) {
        const small = L.big < 0.022; if (lod && small) continue; const sides = lod ? (L.big > 0.09 ? 7 : 5) : L.big > 0.10 ? 13 : L.big > 0.05 ? 10 : 7; let s = 0, j = 0, before = -1; const fromStem = Math.hypot(L.p[0][0] - cx, L.p[0][2] - cz) < Rf, lead = (lod ? 0.18 : 0.10) + 0.3 * L.big;
        about(...L.lo, ...L.hi, 0.18); if (fromStem) { while (j < L.p.length - 2 && Math.hypot(L.p[j][0] - cx, L.p[j][2] - cz) < outer - lead) j++; s = L.s[j]; } const s0 = s;
        for (;;) {
          while (j < L.s.length - 2 && L.s[j + 1] < s) j++; const a = L.p[j], b = L.p[j + 1], t_ = clamp((s - L.s[j]) / (L.s[j + 1] - L.s[j] || 1), 0, 1), c0 = mix(a[0], b[0], t_), c1 = mix(a[1], b[1], t_), c2 = mix(a[2], b[2], t_), c3 = mix(a[3], b[3], t_), e = L.p[Math.max(0, j - 1)], g = L.p[Math.min(L.p.length - 1, j + 2)]; let tx = g[0] - e[0], ty = g[1] - e[1], tz = g[2] - e[2]; const m = Math.hypot(tx, ty, tz) || 1; tx /= m; ty /= m; tz /= m; const h = Math.hypot(tz, tx) || 1, sx = tz / h, sz = -tx / h, ux = ty * sz, uy = tz * sx - tx * sz, uz = -ty * sx, last = s >= L.long - 1e-6, start = count, v = mix(L.v[j], L.v[j + 1], t_), tail = 1 - smooth(0.86, 1, s / L.long) * 0.75, pale = smooth(0.018, 0.07, c3), knob = 0.06 * L.knots[1], shaped = s - s0 < 0.55 || !small;
          more(sides + 1);
          for (let k = 0; k <= sides; k++) {
            const w = (k / sides - 0.5) * 2, an = Math.PI * w * (0.72 + 0.28 * w * w), ca = Math.cos(an), sa = Math.sin(an);      /* closer together on the back, where they are seen */
            /* never round: knots and hollows a hand long, a back a little keeled, flanks that spread to the ground */
            const lump = 1 + 0.10 * Math.sin(s * 9.0 + L.knots[0] + 1.3 * Math.sin(an + L.knots[1])) + 0.07 * Math.sin(an * 3 + s * 5.0 + L.knots[2]) + 0.06 * Math.sin(s * 23 + an * 2 + L.knots[1]), rr = c3 * tail * lump * (1 + 0.16 * Math.max(0, -ca + 0.35)), nx = sx * sa + ux * ca, ny = uy * ca, nz = sz * sa + uz * ca; let x = c0 + nx * rr, y = c1 + ny * rr, z = c2 + nz * rr, Nx = nx, Ny = ny, Nz = nz, ao = 0.70;
            if (shaped) { const d = body(x, y, z, 1), hx = x - cx, hz = z - cz, stemward = fromStem ? 1 - smooth(outer - 0.02, outer + 0.14, Math.sqrt(hx * hx + hz * hz)) : 0; Nx = mix(nx, G[GX], 0.85); Ny = mix(ny, G[GY], 0.85); Nz = mix(nz, G[GZ], 0.85); if (stemward > 0) { const q = clamp(d, -0.12, 0.03) * stemward; x -= G[GX] * q; y -= G[GY] * q; z -= G[GZ] * q; }
              /* over the last hand's breadth of the skin the root dips under it, so the two edges cross without a step */
              if (fromStem) { const under = (lod ? 0.012 : 0.006) * (1 - smooth(outer - (lod ? 0.12 : 0.07), outer - 0.01, Math.hypot(x - cx, z - cz))); x -= Nx * under; y -= Ny * under; z -= Nz * under; } ao = shade(x, y, z, Nx, Ny, Nz, ao); }
            write(x, y, z, Nx, Ny, Nz, L.u + an / PI2, v, 0, 0, 0, ao, mix(0.72, 1, pale), mix(0.66, 1, pale), mix(0.60, 1, pale), lie(y, TOP));
          }
          if (before >= 0) for (let k = 0; k < sides; k++) { three(base + before + k, base + start + k + 1, base + before + k + 1); three(base + before + k, base + start + k, base + start + k + 1); }      /* wound like the old wood: seen from behind, its slopes would be turned about and the root lit from below */
          before = start; if (last) break; s = Math.min(L.long, s + (lod ? 2.6 : 1) * clamp(0.42 * c3 + 0.03, 0.045, 0.10)); if (L.long - s < 0.02) s = L.long;
        }
      }
      /* ---- THE JOIN, and then all the triangles in their order: the foot first, for it is the stoutest wood there is. The skin has more points round than the old stem, and they never stood over its
         corners: with a ring of its own for each edge every corner was cut off, and one looked through a slit there, 7 mm wide close by and 16 mm in the coarse level. Now the last row of the skin is
         sewn to the old ring above it, point by point, whichever comes next round */
      const wood = l.woodTris * 3, old = S.ix, ix = new Uint32Array((n - 1 + cols) * 3 + feet + wood), steps = [], isRoot = R.root, ring = (S.j + 1) * n; let m = 0;
      for (let c = 0, k = 0; c < cols || k < n - 1;) { const a = base + point(c * (rows + 1), -1), b = ring + k; if (k === n - 1 || c < cols && (c + 0.5) / cols * (n - 1) < k + 0.5) { ix[m++] = a; ix[m++] = base + point(++c * (rows + 1), -1); ix[m++] = b; } else { ix[m++] = a; ix[m++] = b + 1; ix[m++] = b; k++; } }
      const sewn = m; ix.set(foot.subarray(0, feet), m); m += feet; const own_ = m / 3;
      let from = (S.j + 1) * (n - 1) * 6; for (const [r, to] of l.steps || [[1, wood]]) { for (let i = from; i < to; i += 3) if (!(isRoot(old[i]) && isRoot(old[i + 1]) && isRoot(old[i + 2]))) { ix[m++] = old[i]; ix[m++] = old[i + 1]; ix[m++] = old[i + 2]; } from = Math.max(from, to); steps.push([r, m]); }
      return { bytes: bytes.slice(0, count * STRIDE), ix: ix.slice(0, m), steps, foot: [count, own_, sewn, skinned] };
    }) };
  };
  };

  /* ---------- off to the side ---------- */
  /* All of it together takes most of a second, and the page has other things to do then. So as soon as the file of trees is read, the wood of every stout kind goes to a few workers, and by the time it is
     known where the trees stand their feet are ready (25-forest waits for them). A kind that stands dead is the same mesh as the living one: that is shaped once. Should a worker fail, the page does it itself */
  const stout = (t) => t.height > 5 && t.trunk > 0.09 && !/^(leaner|windfall)/.test(t.name), keyOf = (t) => t.levels[0].v ? t.levels[0].v[0] : t.name;
  const woodOf = (t) => ({ name: t.name, height: t.height, trunk: t.trunk, scale: t.scale, levels: t.levels.map((l) => { const v = l.vertices, n = v.length / 28; let a = 0, b = n; while (a < b) { const m = (a + b) >> 1; if (v[m * 28 + 7] & 1) b = m; else a = m + 1; } return { points: n, vertices: v.slice(0, a * 28), indices: new Uint32Array(l.indices.slice(0, l.woodTris * 12).buffer), woodTris: l.woodTris, steps: l.steps }; }) });
  const done = new Map(); let shape = null, waiting = null;
  SK.treeFeetBegin = (trees) => {
    const jobs = new Map(); for (const t of trees) if (stout(t) && !jobs.has(keyOf(t))) jobs.set(keyOf(t), t); const list = [...jobs], many = Math.min(list.length, (navigator.hardwareConcurrency || 4) > 6 ? 3 : 2); if (!many) return;
    waiting = new Promise((ready) => {
      let next = 0, left = many, url = null; const crew = [], leave = (w) => { if (w.gone) return; w.gone = true; w.terminate(); if (--left) return; URL.revokeObjectURL(url); ready(); };
      const give = (w) => { if (next >= list.length) return leave(w); const [key, t] = list[next++], wood = woodOf(t); w.postMessage([key, wood], wood.levels.flatMap((l) => [l.vertices.buffer, l.indices.buffer])); };
      try { url = URL.createObjectURL(new Blob([`const foot = (${kernel})(${SK.rng}); self.onmessage = (e) => { const r = foot(e.data[1]); self.postMessage([e.data[0], r], r ? r.levels.flatMap((l) => (l ? [l.bytes.buffer, l.ix.buffer] : [])) : []); };`], { type: 'text/javascript' }));
        for (let i = 0; i < many; i++) { const w = new Worker(url); crew.push(w); w.onmessage = (e) => { done.set(...e.data); give(w); }; w.onerror = (e) => { console.warn('tree feet: ' + e.message + '; the page shapes the rest itself'); leave(w); }; }
        for (const w of crew) give(w);
      } catch (err) { console.warn('tree feet: ' + err.message); for (const w of crew) w.terminate(); ready(); }
    });
  };
  SK.treeFeetReady = () => waiting;
  /* gives a kind its foot; false where it keeps the one it has. What is new lies beside the old points until both go to the card (footBuffer): the leaves, twenty times as many, are not copied for it */
  SK.treeFeet = (t) => {
    if (!stout(t)) return false; const key = keyOf(t); if (!done.has(key)) done.set(key, (shape || (shape = kernel(SK.rng)))(woodOf(t))); const r = done.get(key); if (!r) return false;
    t.roots = r.roots; t.levels.forEach((l, i) => { l.feet = r.levels[i]; }); return (t.footed = true);
  };
  /* several rows of bytes as one buffer on the card, one behind the other */
  SK.footBuffer = (gl, target, rows) => { const b = gl.createBuffer(); let at = 0; gl.bindBuffer(target, b); gl.bufferData(target, rows.reduce((a, r) => a + r.byteLength, 0), gl.STATIC_DRAW); for (const r of rows) { if (r.byteLength) gl.bufferSubData(target, at, r); at += r.byteLength; } return b; };
})();
