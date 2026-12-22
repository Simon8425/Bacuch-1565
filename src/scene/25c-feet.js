/* THE FOOT OF A TREE. In the file of trees (assets/trees_hero4.bin) a root is a pipe of four to six rings stuck into the stem: its end was a flat cut, its bends were corners, and where it met
   the bark there was a hard seam with the furrows running two ways. Here, once, while the trees are read, the lowest arm's length of every stout stem is shaped anew out of the same lines:
   stem and roots are one body (the distance to each, run together softly), the skin is laid over that body, and farther out each root goes on as a smooth, winding, tapering limb that sinks
   under the leaves. Every point keeps the way the bark ran on the stem and the way it runs along the root, so one can give way to the other plate by plate (25b, FS_BARK).
   The lines themselves are kept (t.roots): the ground banks up along them (21a) */
(() => {
  'use strict';
  const SK = window.SK;
  const TOP = 0.72, PI2 = Math.PI * 2, STRIDE = 28;      /* how high the new foot reaches, in metres of the tree's own; the points above it stay as they were */
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), mix = (a, b, t) => a + (b - a) * t, smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
  const half = (v) => { f32[0] = v; const x = u32[0], s = (x >>> 16) & 0x8000, e = ((x >>> 23) & 255) - 112; if (e <= 0) return s; if (e > 30) return s | 0x7bff; return s | (e << 10) | ((x >>> 13) & 1023); };
  const open = (h) => { const e = (h >> 10) & 31, m = h & 1023, s = h & 0x8000 ? -1 : 1; return e ? s * (1 + m / 1024) * 2 ** (e - 15) : s * m * 2 ** -24; };

  /* the points of a level, read one by one */
  const reader = (t, l) => {
    const d = new DataView(l.vertices.buffer, l.vertices.byteOffset, l.vertices.byteLength), k = t.scale;
    return { n: d.byteLength / STRIDE, at: (i) => [d.getInt16(i * STRIDE, true) * k, d.getInt16(i * STRIDE + 2, true) * k, d.getInt16(i * STRIDE + 4, true) * k], bits: (i) => d.getUint16(i * STRIDE + 6, true), normal: (i) => [d.getInt8(i * STRIDE + 8) / 127, d.getInt8(i * STRIDE + 9) / 127, d.getInt8(i * STRIDE + 10) / 127], ao: (i) => d.getUint8(i * STRIDE + 15) / 255, u: (i) => open(d.getUint16(i * STRIDE + 16, true)), v: (i) => open(d.getUint16(i * STRIDE + 18, true)) };
  };
  /* rings of points: those of one ring share how far up the bark they lie */
  const ringsOf = (R, from, to) => { const out = []; let a = from; for (let i = from + 1; i <= to; i++) if (i === to || Math.abs(R.v(i) - R.v(a)) > 1e-3) { out.push([a, i - a]); a = i; } return out; };
  const middle = (R, [a, n]) => { const c = [0, 0, 0]; for (let i = 0; i < n - 1; i++) { const p = R.at(a + i); for (let k = 0; k < 3; k++) c[k] += p[k] / (n - 1); } return c; };

  /* the lines of the roots as the file has them: [x, y, z, radius] */
  const readRoots = (R) => {
    const out = [], isRoot = (q) => (R.bits(q) >> 8 & 3) === 2;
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
    L.b = new Float64Array(Math.ceil(m / 5) * 6); for (let c = 0; c * 5 < m; c++) for (let k = 0; k < 3; k++) { let lo = 1e9, hi = -1e9; for (let i = c * 5; i <= Math.min(m, c * 5 + 5); i++) { lo = Math.min(lo, Q[i][k] - Q[i][3]); hi = Math.max(hi, Q[i][k] + Q[i][3]); } L.b[c * 6 + k] = lo; L.b[c * 6 + 3 + k] = hi; }
    return L;
  };
  /* how far a point lies from a limb, if nearer than `most`; o: distance, slope, place along it */
  const toLimb = (L, x, y, z, o, most = 1e9) => {
    const g = L.g, B = L.b, n = g.length / 9; let best = most, bi = -1, bt = 0, bx = 0, by = 0, bz = 0, bl = 0;
    for (let c = 0, e = 0; c * 5 < n; c++, e += 6) {
      const ex = B[e] > x ? B[e] - x : x > B[e + 3] ? x - B[e + 3] : 0, ey = B[e + 1] > y ? B[e + 1] - y : y > B[e + 4] ? y - B[e + 4] : 0, ez = B[e + 2] > z ? B[e + 2] - z : z > B[e + 5] ? z - B[e + 5] : 0, out = ex * ex + ey * ey + ez * ez; if (out > 0 && (best <= 0 || out > best * best)) continue;
      for (let i = c * 5, to = Math.min(n, i + 5), q = i * 9; i < to; i++, q += 9) { const wx = x - g[q], wy = y - g[q + 1], wz = z - g[q + 2]; let t = (wx * g[q + 3] + wy * g[q + 4] + wz * g[q + 5]) * g[q + 6]; t = t < 0 ? 0 : t > 1 ? 1 : t; const qx = wx - g[q + 3] * t, qy = wy - g[q + 4] * t, qz = wz - g[q + 5] * t, l = Math.sqrt(qx * qx + qy * qy + qz * qz), d = l - g[q + 7] - g[q + 8] * t; if (d < best) { best = d; bi = i; bt = t; bx = qx; by = qy; bz = qz; bl = l; } }
    }
    if (bi < 0) return 1e9; const k = 1 / (bl || 1e-6); o.i = bi; o.t = bt; o.x = bx * k; o.y = by * k; o.z = bz * k; return (o.d = best);
  };
  const barkAt = (L, o, dx, dy, dz) => {
    const a = L.p[o.i], b = L.p[o.i + 1]; let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2]; const l = Math.hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l; let sx = tz, sz = -tx; const m = Math.hypot(sx, sz) || 1; sx /= m; sz /= m; const ux = ty * sz, uy = tz * sx - tx * sz, uz = -ty * sx;      /* side: level, across the limb; up: square to both */
    const along = dx * tx + dy * ty + dz * tz; dx -= tx * along; dy -= ty * along; dz -= tz * along; return [L.u + Math.atan2(dx * sx + dz * sz, dx * ux + dy * uy + dz * uz) / PI2, mix(L.v[o.i], L.v[o.i + 1], o.t)];
  };

  SK.treeFeet = (t) => {
    if (!(t.height > 5) || !(t.trunk > 0.09) || /^(leaner|windfall)/.test(t.name)) return false;
    let seed = 7; for (const c of t.name.replace(/^snag_b/, 'beech_x').replace(/^snag_o/, 'oak_w')) seed = (seed * 31 + c.charCodeAt(0)) >>> 0; const rng = SK.rng(seed);
    /* ---- the stem, as the finest level has it */
    const R0 = reader(t, t.levels[0]), stemOf = (R, l) => { const n = ringsOf(R, 0, Math.min(R.n, 120))[0][1], ix = new Uint32Array(l.indices.buffer.slice(l.indices.byteOffset, l.indices.byteOffset + l.indices.byteLength)); if (n < 6 || ix[0] !== 0 || ix[1] !== 1 || ix[2] !== n + 1 || ix[5] !== n) return null; let j = 0; while (middle(R, [(j + 1) * n, n])[1] < TOP + 0.015) j++; return { n, ix, j }; };
    const S0 = stemOf(R0, t.levels[0]); if (!S0) return false;
    const stem = []; for (let j = 0; j <= S0.j + 1; j++) { const c = middle(R0, [j * S0.n, S0.n]); let lo = 1e9, sum = 0; for (let k = 0; k < S0.n - 1; k++) { const p = R0.at(j * S0.n + k), r = Math.hypot(p[0] - c[0], p[2] - c[2]); lo = Math.min(lo, r); sum += r / (S0.n - 1); } stem.push({ y: c[1], x: c[0], z: c[2], r: mix(lo, sum, mix(0.40, 1, smooth(0.25, TOP, c[1]))), mean: sum }); }
    for (let j = stem.length - 2; j >= 0; j--) stem[j].r = Math.max(stem[j].r, stem[j + 1].r * 1.004);      /* never waisted: it only widens on its way down */
    const stemAt = (y, key) => { let i = 0; while (i < stem.length - 2 && stem[i + 1].y < y) i++; const a = stem[i], b = stem[i + 1]; return mix(a[key], b[key], clamp((y - a.y) / (b.y - a.y || 1), 0, 1)); };
    const cx = stemAt(0.3, 'x'), cz = stemAt(0.3, 'z'), Rt = stemAt(TOP, 'mean');
    /* a slim stem was widened as it was drawn (uButt): now it is so in the mesh */
    const slim = t.trunk < 0.24 ? (t.trunk < 0.17 ? 0.62 : 0.34) : 0.05, sl = 0.16 + t.trunk * 0.9, wide = (y) => 1 + slim * Math.max(0, Math.exp(-Math.max(y, 0) / sl) - Math.exp(-TOP / sl)), table = new Float64Array(66), tx_ = new Float64Array(66), tz_ = new Float64Array(66); for (let i = 0; i < 66; i++) { const y = -0.4 + i / 64 * (TOP + 0.45); table[i] = stemAt(y, 'r') * wide(y); tx_[i] = stemAt(y, 'x'); tz_[i] = stemAt(y, 'z'); }      /* a leaning stem keeps its own middle all the way down */
    const thick = (y) => { const w = clamp((y + 0.4) / (TOP + 0.45) * 64, 0, 64), i = Math.floor(w); return table[i] + (table[i + 1] - table[i]) * (w - i); }, midX = (y) => { const w = clamp((y + 0.4) / (TOP + 0.45) * 64, 0, 64), i = Math.floor(w); return tx_[i] + (tx_[i + 1] - tx_[i]) * (w - i); }, midZ = (y) => { const w = clamp((y + 0.4) / (TOP + 0.45) * 64, 0, 64), i = Math.floor(w); return tz_[i] + (tz_[i + 1] - tz_[i]) * (w - i); }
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
    t.roots = { foot: [cx, cz, stemAt(0.02, 'r') * wide(0.02)], lines: limbs.filter((L) => L.big > 0.024).map((L) => { const out = [], n = Math.max(2, Math.round(L.long / 0.22)); for (let i = 0; i <= n; i++) { const s = L.long * i / n; let j = 0; while (j < L.s.length - 2 && L.s[j + 1] < s) j++; const f = clamp((s - L.s[j]) / (L.s[j + 1] - L.s[j] || 1), 0, 1); out.push(L.p[j].map((v, q) => mix(v, L.p[j + 1][q], f))); } return out; }) };

    for (const [lod, l] of t.levels.entries()) {
      const R = lod ? reader(t, l) : R0, S = lod ? stemOf(R, l) : S0; if (!S) continue;
      const n = S.n, lift = [0, 1].map((k) => middle(R, [(S.j + k) * n, n])[1]), f = clamp((TOP - lift[0]) / (lift[1] - lift[0]), 0, 1);
      const rim = []; for (let k = 0; k < n; k++) { const a = S.j * n + k, b = a + n, p = R.at(a), q = R.at(b), N = R.normal(a), M = R.normal(b); rim.push({ p: p.map((v, i) => mix(v, q[i], f)), n: N.map((v, i) => mix(v, M[i], f)), u: R.u(a), v: mix(R.v(a), R.v(b), f), ao: mix(R.ao(a), R.ao(b), f) }); }
      const vPer = (R.v((S.j + 1) * n) - R.v(S.j * n)) / Math.max(1e-3, lift[1] - lift[0]), tc = [0, 0, 0]; for (let k = 0; k < n - 1; k++) for (let i = 0; i < 3; i++) tc[i] += rim[k].p[i] / (n - 1);
      /* how the rim goes round, by the angle: its points are asked for between the old ones, so the new skin starts exactly on the old edge */
      let turn = 0; { const a = Math.atan2(rim[0].p[2] - tc[2], rim[0].p[0] - tc[0]), b = Math.atan2(rim[1].p[2] - tc[2], rim[1].p[0] - tc[0]); turn = Math.sin(b - a) > 0 ? 1 : -1; } const first = Math.atan2(rim[0].p[2] - tc[2], rim[0].p[0] - tc[0]), round = rim.map((q) => Math.hypot(q.p[0] - tc[0], q.p[2] - tc[2])), meanR = round.slice(0, -1).reduce((a, b) => a + b, 0) / (n - 1);
      const shape = (a) => { let w = (a - first) * turn / PI2; w = (w - Math.floor(w)) * (n - 1); const i = Math.min(n - 2, Math.floor(w)); return mix(round[i], round[i + 1], w - i) / meanR; };
      /* ---- the body: the stem and the limbs in it, run together */
      const o = {}, G = { d: 0, x: 0, y: 0, z: 0, k: -1, at: null, dT: 0, two: 0 }, pick = {};
      /* only the limbs that pass near what is being shaped are asked at all */
      let who = []; const about = (lo, hi, m) => { who = []; limbs.forEach((L, k) => { if (L.lo[0] - m < hi[0] && L.hi[0] + m > lo[0] && L.lo[1] - m < hi[1] && L.hi[1] + m > lo[1] && L.lo[2] - m < hi[2] && L.hi[2] + m > lo[2]) who.push(k); }); };
      const body = (x, y, z, full) => {
        const f_ = smooth(0.45, TOP, y), ox = mix(midX(y), tc[0], f_), oz = mix(midZ(y), tc[2], f_), dx = x - ox, dz = z - oz, rho = Math.hypot(dx, dz) || 1e-6, sh = shape(Math.atan2(dz, dx)), sh_ = mix(1, sh, 0.45), at = (h) => { const e = smooth(0.34, TOP, h); return thick(h) * sh_ * (1 - e) + meanR * sh * e; }, r = at(y), slope = (at(y + 0.03) - at(y - 0.03)) / 0.06, c = 1 / Math.sqrt(1 + slope * slope);
        let d = (rho - r) * c, gx = dx / rho * c, gy = -slope * c, gz = dz / rho * c; G.dT = d; G.k = -1; let near = 1e9, second = 1e9;
        for (let c = 0; c < who.length; c++) { const k = who[c], L = limbs[k], w = 0.05 + 0.55 * L.big, reach = d + w, bx = Math.max(L.lo[0] - x, x - L.hi[0], 0), by = Math.max(L.lo[1] - y, y - L.hi[1], 0), bz = Math.max(L.lo[2] - z, z - L.hi[2], 0); if (reach < 0 ? bx + by + bz > 0 : bx * bx + by * by + bz * bz > reach * reach) continue;
          const e = toLimb(L, x, y, z, o, Math.max(reach, 0) + 0.12); if (e > 1e8) continue; if (e < near) { second = near; near = e; G.k = k; if (full) { pick.i = o.i; pick.t = o.t; pick.x = o.x; pick.y = o.y; pick.z = o.z; } } else if (e < second) second = e;
          const h = clamp(0.5 + 0.5 * (d - e) / w, 0, 1); if (h <= 0) continue; d = d + (e - d) * h - w * h * (1 - h); gx += (o.x - gx) * h; gy += (o.y - gy) * h; gz += (o.z - gz) * h; }
        const m = 1 / (Math.hypot(gx, gy, gz) || 1); G.d = d; G.x = gx * m; G.y = gy * m; G.z = gz * m; G.near = near; G.second = second; return d;
      };
      const V = [], I = [];      /* the new points: place, slope, bark by the stem, bark by the root, how much the root's, shade, colour, lie */
      const shade = (p, N, ao) => { const e = 0.14, q = body(p[0] + N[0] * e, p[1] + N[1] * e, p[2] + N[2] * e), low = clamp((p[1] + N[1] * e + 0.06) / 0.22, 0, 1); return ao * mix(0.42, 1, clamp(q / e, 0, 1)) * mix(0.72, 1, low); };
      const lie = (y) => 1 - smooth(0.16, 0.73, y);
      /* ---- the skin round the stem */
      const Rf = stemAt(0.04, 'r') * wide(0.04), cols = lod ? (Rf > 0.35 ? 40 : 28) : Rf > 0.45 ? 104 : Rf > 0.28 ? 84 : 56, rows = lod ? 9 : 19, fine = lod ? 22 : 40, outer = Rf + Math.min(0.24, 0.05 + Rf * 0.42), yk = Math.min(0.36, 0.14 + Rf * 0.5);
      const line = []; for (let c = 0; c < cols; c++) {
        const w = c / cols * (n - 1), i = Math.min(n - 2, Math.floor(w)), g = w - i, A = rim[i], B = rim[i + 1], top = { p: A.p.map((v, q) => mix(v, B.p[q], g)), u: mix(A.u, B.u, g), v: mix(A.v, B.v, g), ao: mix(A.ao, B.ao, g), n: A.n.map((v, q) => mix(v, B.n[q], g)) }, a = Math.atan2(top.p[2] - tc[2], top.p[0] - tc[0]), path = [top.p]; let q = meanR; { const x0 = cx + Math.cos(a) * meanR * 0.3, z0 = cz + Math.sin(a) * meanR * 0.3, x1 = cx + Math.cos(a) * (outer + 0.05), z1 = cz + Math.sin(a) * (outer + 0.05); about([Math.min(x0, x1), -0.3, Math.min(z0, z1)], [Math.max(x0, x1), TOP, Math.max(z0, z1)], 0.22); }
        for (let j = 1; j <= fine; j++) {
          const s = j / fine, down = s < 0.45, y0 = down ? mix(TOP, yk, s / 0.45) : yk, tilt = down ? 0 : (s - 0.45) / 0.55 * 1.12, ca = Math.cos(a) * Math.cos(tilt), sa = Math.sin(a) * Math.cos(tilt), dy = -Math.sin(tilt), e_ = smooth(0.45, TOP, y0), ox = mix(midX(y0), tc[0], e_), oz = mix(midZ(y0), tc[2], e_), most = outer / Math.max(0.2, Math.cos(tilt));
          let x = 0, y = 0, z = 0; q = Math.min(q, most); for (let k = 0; k < 10; k++) { x = ox + ca * q; y = y0 + dy * q; z = oz + sa * q; const d = body(x, y, z); if (Math.abs(d) < 0.002 || q >= most && d < 0) break; q = clamp(q - d * 0.95, 0.02, most); }
          path.push([x, y, z]); if (y < -0.16) break;
        }
        /* spread evenly along the way down */
        const long = [0]; for (let j = 1; j < path.length; j++) long.push(long[j - 1] + Math.hypot(path[j][0] - path[j - 1][0], path[j][1] - path[j - 1][1], path[j][2] - path[j - 1][2])); const all = long[long.length - 1], out = []; let j = 0;
        for (let r = 0; r <= rows; r++) { const s = all * r / rows; while (j < path.length - 2 && long[j + 1] < s) j++; const f_ = clamp((s - long[j]) / (long[j + 1] - long[j] || 1), 0, 1), p = path[j].map((v, q) => mix(v, path[j + 1][q], f_));
          if (r) { for (let k = 0; k < 2; k++) { body(p[0], p[1], p[2]); const e = clamp(G.d, -0.02, 0.02); if (Math.hypot(p[0] - cx, p[2] - cz) < outer - 0.01 && r > 1) { p[0] -= G.x * e; p[1] -= G.y * e; p[2] -= G.z * e; } } }
          body(p[0], p[1], p[2], true); const N = r ? [G.x, G.y, G.z] : top.n, k = G.k, rootly = k < 0 || r === 0 ? 0 : clamp(0.5 + (G.dT - G.near) / (0.05 + 0.5 * limbs[k].big), 0, 1) * clamp((G.second - G.near) / (0.05 + 0.2 * limbs[k].big) + 0.25, 0, 1);
          if (r === 1) for (let q = 0; q < 3; q++) N[q] = mix(N[q], top.n[q], 0.4);
          out.push({ p, n: N, u: top.u, v: top.v - vPer * ((TOP - p[1]) + 0.5 * Math.max(0, Math.hypot(p[0] - cx, p[2] - cz) - meanR)), k, w: rootly, ao: r ? mix(shade(p, N, top.ao * 1.12), top.ao, smooth(0.45, TOP, p[1])) : top.ao, up: p[1] }); }
        line.push(out);
      }
      line.push(line[0].map((q) => ({ ...q, u: q.u + rim[n - 1].u - rim[0].u })));      /* once round: the same points, the bark one turn on */
      const have = new Map(), point = (c, r, k) => { const key = (c * 64 + r) * 64 + k + 1; let i = have.get(key); if (i !== undefined) return i; const q = line[c][r], uv = [0, 0]; let w = 0; if (k >= 0) { toLimb(limbs[k], q.p[0], q.p[1], q.p[2], o); const b = barkAt(limbs[k], o, o.x, o.y, o.z); uv[0] = b[0]; uv[1] = b[1]; w = q.k === k ? q.w : 0; } i = V.length; V.push({ p: q.p, n: q.n, u: q.u, v: q.v, u2: uv[0], v2: uv[1], w, ao: q.ao, c: [1, 1, 1], lie: lie(q.p[1]) }); have.set(key, i); return i; };
      const three = (a, b, c) => { let k = -1, best = 0.001; for (const q of [a, b, c]) { const e = line[q[0]][q[1]]; if (e.w > best) { best = e.w; k = e.k; } } I.push(point(...a, k), point(...b, k), point(...c, k)); };
      for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) { const a = [c, r], b = [c + 1, r], d = [c, r + 1], e = [c + 1, r + 1]; if (r & 1 ^ c & 1) { three(a, e, b); three(a, d, e); } else { three(a, d, b); three(b, d, e); } }
      /* ---- the roots beyond it */
      for (const L of limbs) {
        const small = L.big < 0.022; if (lod && small) continue; const sides = lod ? (L.big > 0.09 ? 7 : 5) : L.big > 0.10 ? 13 : L.big > 0.05 ? 10 : 7; let s = 0, j = 0, before = -1; const fromStem = Math.hypot(L.p[0][0] - cx, L.p[0][2] - cz) < Rf, lead = (lod ? 0.18 : 0.10) + 0.3 * L.big;
        about(L.lo, L.hi, 0.18); if (fromStem) { while (j < L.p.length - 2 && Math.hypot(L.p[j][0] - cx, L.p[j][2] - cz) < outer - lead) j++; s = L.s[j]; } const s0 = s;
        for (;;) {
          while (j < L.s.length - 2 && L.s[j + 1] < s) j++; const a = L.p[j], b = L.p[j + 1], t_ = clamp((s - L.s[j]) / (L.s[j + 1] - L.s[j] || 1), 0, 1), c = a.map((v, q) => mix(v, b[q], t_)), e = L.p[Math.max(0, j - 1)], g = L.p[Math.min(L.p.length - 1, j + 2)]; let tx = g[0] - e[0], ty = g[1] - e[1], tz = g[2] - e[2]; const m = Math.hypot(tx, ty, tz) || 1; tx /= m; ty /= m; tz /= m; const h = Math.hypot(tz, tx) || 1, sx = tz / h, sz = -tx / h, ux = ty * sz, uy = tz * sx - tx * sz, uz = -ty * sx, last = s >= L.long - 1e-6, start = V.length, v = mix(L.v[j], L.v[j + 1], t_), tail = 1 - smooth(0.86, 1, s / L.long) * 0.75;
          for (let k = 0; k <= sides; k++) {
            const w = (k / sides - 0.5) * 2, an = Math.PI * w * (0.72 + 0.28 * w * w), ca = Math.cos(an), sa = Math.sin(an);      /* closer together on the back, where they are seen */
            /* never round: knots and hollows a hand long, a back a little keeled, flanks that spread to the ground */
            const lump = 1 + 0.10 * Math.sin(s * 9.0 + L.knots[0] + 1.3 * Math.sin(an + L.knots[1])) + 0.07 * Math.sin(an * 3 + s * 5.0 + L.knots[2]) + 0.06 * Math.sin(s * 23 + an * 2 + L.knots[1]), rr = c[3] * tail * lump * (1 + 0.16 * Math.max(0, -ca + 0.35)), nx = sx * sa + ux * ca, ny = uy * ca, nz = sz * sa + uz * ca; let p = [c[0] + nx * rr, c[1] + ny * rr, c[2] + nz * rr], N = [nx, ny, nz], ao = 0.70;
            if (s - s0 < 0.55 || !small) { body(p[0], p[1], p[2]); const stemward = fromStem ? 1 - smooth(outer - 0.02, outer + 0.14, Math.hypot(p[0] - cx, p[2] - cz)) : 0; N = [mix(nx, G.x, 0.85), mix(ny, G.y, 0.85), mix(nz, G.z, 0.85)]; if (stemward > 0) { const q = clamp(G.d, -0.12, 0.03) * stemward; p = [p[0] - G.x * q, p[1] - G.y * q, p[2] - G.z * q]; }
              /* over the last hand's breadth of the skin the root dips under it, so the two edges cross without a step */
              const under = fromStem ? (lod ? 0.012 : 0.006) * (1 - smooth(outer - (lod ? 0.12 : 0.07), outer - 0.01, Math.hypot(p[0] - cx, p[2] - cz))) : 0; for (let q = 0; q < 3; q++) p[q] -= N[q] * under; ao = shade(p, N, ao); }
            const pale = smooth(0.018, 0.07, c[3]); V.push({ p, n: N, u: L.u + an / PI2, v, u2: 0, v2: 0, w: 0, ao, c: [mix(0.72, 1, pale), mix(0.66, 1, pale), mix(0.60, 1, pale)], lie: lie(p[1]) });
          }
          if (before >= 0) for (let k = 0; k < sides; k++) I.push(before + k, before + k + 1, start + k + 1, before + k, start + k + 1, start + k);
          before = start; if (last) break; s = Math.min(L.long, s + (lod ? 2.6 : 1) * clamp(0.42 * c[3] + 0.03, 0.045, 0.10)); if (L.long - s < 0.02) s = L.long;
        }
      }
      /* ---- written among the old ones */
      const base = R.n, bytes = new Uint8Array((base + V.length + n) * STRIDE), d = new DataView(bytes.buffer), put = (i, q) => { const a = i * STRIDE, m = 127 / (Math.hypot(q.n[0], q.n[1], q.n[2]) || 1); for (let k = 0; k < 3; k++) { d.setInt16(a + k * 2, clamp(Math.round(q.p[k] / t.scale), -32767, 32767), true); d.setInt8(a + 8 + k, Math.round(q.n[k] * m)); d.setUint8(a + 12 + k, clamp(Math.round(q.c[k] * 127), 0, 255)); }
        d.setUint16(a + 6, 2 << 8 | clamp(Math.round(q.lie * 63), 0, 63) << 10, true); d.setUint8(a + 15, clamp(Math.round(q.ao * 255), 0, 255)); d.setUint16(a + 16, half(q.u), true); d.setUint16(a + 18, half(q.v), true); d.setUint16(a + 20, half(q.u2), true); d.setUint16(a + 22, half(q.v2), true); d.setInt8(a + 24, Math.round(q.w * 127)); };
      bytes.set(l.vertices); V.forEach((q, i) => put(base + i, q)); rim.forEach((q, i) => put(base + V.length + i, { ...q, u2: 0, v2: 0, w: 0, c: [1, 1, 1], lie: lie(TOP) }));
      const wood = l.woodTris * 3, cut = (S.j + 1) * (n - 1) * 6, old = S.ix, keep = [], steps = [], isRoot = (i) => (R.bits(i) >> 8 & 3) === 2, foot = []; for (let k = 0; k < n - 1; k++) { const a = base + V.length + k, b = (S.j + 1) * n + k; foot.push(a, a + 1, b + 1, a, b + 1, b); } for (const i of I) foot.push(base + i);
      let from = cut; (l.steps || [[1, wood]]).forEach(([r, to], q) => { if (!q) keep.push(...foot); for (let i = from; i < to; i += 3) if (!(isRoot(old[i]) && isRoot(old[i + 1]) && isRoot(old[i + 2]))) keep.push(old[i], old[i + 1], old[i + 2]); from = Math.max(from, to); steps.push([r, keep.length]); });
      const ix = new Uint32Array(keep.length + old.length - wood); ix.set(keep); ix.set(old.subarray(wood), keep.length);
      l.vertices = bytes; l.indices = new Uint8Array(ix.buffer); l.woodTris = keep.length / 3; if (l.steps) l.steps = steps; l.foot = [V.length, foot.length / 3];
    }
    t.footed = true; return true;
  };
})();
