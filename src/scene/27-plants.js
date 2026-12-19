/* The plants modelled here, leaf by leaf and petal by petal: wildflowers in drifts,
   broadleaf weeds, docks, nettles, ferns, reeds and sedge at the water, lily pads, moss
   cushions and the vegetables in the garden bed. (Scanned plants are 27a; stones, straw and
   fallen leaves are 27c.)

   Plants are laid out cell by cell (4 m) the first time a cell comes near, from the same
   ground maps the grass reads, always the same for the same cell. Each frame the cells in
   view are gathered into one instance list per kind and level of detail, so a kind costs
   one draw however many cells show it. */
(() => {
  'use strict';
  const SK = window.SK;
  const V = SK.v3;
  const CELL = 4, STRIDE = 8;
  const TAU = Math.PI * 2;
  /* what the shader should make of a vertex (carried in the material-layer byte) */
  const STEM = 0, LEAF = 1, PETAL = 2, STONE = 3, BARK = 11, HEART = 4, DRY = 5, PAD = 6, FROND = 7, GRIT = 8, KIDNEY = 12, MOSS = 13, DRYHEAP = 14;

  /* ================= shapes ================= */
  const paint = (b, hex, kind, wind) => { b.plain(hex); b.state.layer = kind; b.state.wind = wind || 0; return b; };
  const up = [0, 1, 0];
  const dirOf = (yaw, pitch) => [Math.cos(yaw) * Math.cos(pitch), Math.sin(pitch), Math.sin(yaw) * Math.cos(pitch)];
  const sideOf = (d) => { const s = [-d[2], 0, d[0]], l = Math.hypot(s[0], s[2]); return l < 1e-4 ? [1, 0, 0] : [s[0] / l, 0, s[2] / l]; };

  /* a flat ribbon along points; widths per point; uv.x runs -1..1 across, uv.y 0..1 along.
     fold: how far the two edges lift above the midrib (a leaf is a shallow V) */
  const ribbon = (b, pts, widths, o) => {
    const q = o || {}, n = pts.length, fold = q.fold || 0;
    const rows = [];
    for (let i = 0; i < n; i++) {
      const t = V.norm(V.sub(pts[Math.min(i + 1, n - 1)], pts[Math.max(i - 1, 0)]));
      let s = q.side || sideOf(t);
      if (Math.hypot(t[0], t[2]) < 0.15 && !q.side) s = [Math.cos(q.yaw || 0), 0, Math.sin(q.yaw || 0)];
      const nn = V.norm(V.cross(s, t));
      const nm = nn[1] < 0 ? V.scale(nn, -1) : nn;
      const w = widths[i] / 2, ao = q.ao ? q.ao[i] : 1, wind = q.sway ? q.sway[i] : i / (n - 1);
      const lift = V.scale(nm, fold * w);
      const row = [];
      const ln = V.norm(V.add(nm, V.scale(s, fold * 0.8))), rn = V.norm(V.sub(nm, V.scale(s, fold * 0.8)));
      if (fold) {
        row.push(b.vertex(V.add(V.sub(pts[i], V.scale(s, w)), lift), ln, -1, i / (n - 1), ao, wind));
        row.push(b.vertex(pts[i], nm, 0, i / (n - 1), ao, wind));
        row.push(b.vertex(V.add(V.add(pts[i], V.scale(s, w)), lift), rn, 1, i / (n - 1), ao, wind));
      } else {
        row.push(b.vertex(V.sub(pts[i], V.scale(s, w)), V.norm(V.sub(nm, V.scale(s, 0.45))), -1, i / (n - 1), ao, wind));
        row.push(b.vertex(V.add(pts[i], V.scale(s, w)), V.norm(V.add(nm, V.scale(s, 0.45))), 1, i / (n - 1), ao, wind));
      }
      rows.push(row);
    }
    for (let i = 0; i + 1 < n; i++) for (let k = 0; k + 1 < rows[i].length; k++) {
      const a = rows[i][k], c = rows[i][k + 1], d = rows[i + 1][k + 1], e = rows[i + 1][k];
      if (widths[i] > 1e-5) b.index(a, c, d);
      if (widths[i + 1] > 1e-5) b.index(a, d, e);
    }
  };
  /* points on a bending arc from `at`: length L, starting yaw/pitch, drooping by `droop` */
  const arc = (at, yaw, pitch, L, droop, n) => {
    const pts = [at];
    let p = at, a = pitch;
    for (let i = 1; i <= n; i++) { const d = dirOf(yaw, a); p = V.add(p, V.scale(d, L / n)); pts.push(p); a -= droop / n; }
    return pts;
  };
  /* a stem: a thin ribbon bent from the ground to where the head sits; returns the top */
  const stalk = (b, from, to, w, hex, segs, bow) => {
    const mid = V.add(V.lerp(from, to, 0.5), bow || [0, 0, 0]);
    const pts = [];
    const n = segs || 3;
    for (let i = 0; i <= n; i++) { const t = i / n; pts.push(V.add(V.add(V.scale(from, (1 - t) * (1 - t)), V.scale(mid, 2 * t * (1 - t))), V.scale(to, t * t))); }
    paint(b, hex, STEM, 1);
    const ws = pts.map((_, i) => w * (1 - 0.45 * i / n));
    if (!LITE && w > 0.0035) { const k = Math.max(4, n), q = []; for (let i = 0; i <= k; i++) { const t = i / k; q.push(V.add(V.add(V.scale(from, (1 - t) * (1 - t)), V.scale(mid, 2 * t * (1 - t))), V.scale(to, t * t))); } b.tube(q, q.map((_, i) => w * 0.5 * (1 - 0.42 * i / k)), { sides: w > 0.007 ? 7 : 5, grain: 'v' }); return to; }
    ribbon(b, pts, ws, { yaw: (from[0] + to[2]) * 9, sway: pts.map((_, i) => Math.pow(i / n, 1.6)), ao: pts.map((_, i) => 0.4 + 0.6 * i / n) });
    return pts[n];
  };
  /* the near models are built fine: LITE is down while one of them is made */
  let LITE = true;
  /* A true leaf: its blade curves from the midrib to the rim, the rim waves, and lobes or teeth run forward to their
     points, with the bays between them cut back towards the rib */
  const realLeaf = (b, at, yaw, pitch, L, W, droop, hex, q) => {
    /* a tooth is two rows, its notch and its point: with four a nettle took thirty thousand triangles, two millions of them along one village fence */
    const jag = q.jag || 0, lobes = jag > 0.3 ? Math.round(5 + L * 14) : jag ? Math.round(9 + L * 40) : 0, n = lobes ? lobes * (jag > 0.3 ? 3 : 2) : L < 0.04 ? 5 : Math.max(6, Math.min(12, Math.round(L * 60))), pts = arc(at, yaw, pitch, L, droop, n), salt = Math.abs(Math.sin(at[0] * 913.1 + at[2] * 377.7 + yaw * 5.1)) * 9;
    const env = q.round ? (t) => Math.sqrt(Math.max(0, Math.sin(Math.PI * Math.min(0.05 + t * 0.95, 1)))) : (t) => Math.pow(Math.max(0, Math.sin(Math.PI * Math.min(0.07 + Math.pow(t, 0.82) * 0.93, 1))), 0.85);
    const fold = q.fold === undefined ? 0.35 : q.fold, wb = q.wind === undefined ? 0.5 : q.wind, base = Math.max(0, at[1]) * 1.6, U = [-1, -0.55, 0, 0.55, 1], rows = [];
    paint(b, hex, LEAF, 1);
    for (let i = 0; i <= n; i++) {
      const t = i / n, T = V.norm(V.sub(pts[Math.min(i + 1, n)], pts[Math.max(i - 1, 0)])); let S = sideOf(T); const N = V.norm(V.cross(S, T)), nn = N[1] < 0 ? V.scale(N, -1) : N, e = env(t) * W / 2 * (t < 0.06 ? 0.25 + t * 12 : 1), row = [];
      const twist = Math.sin(t * 3.1 + salt) * 0.16; S = V.norm(V.add(S, V.scale(nn, twist)));
      for (const u of U) {
        let w = e, fwd = 0;
        if (lobes && t > 0.08) { const p = t * lobes + (u > 0 ? 0.13 : 0) , k = p - Math.floor(p), up_ = Math.pow(Math.sin(Math.PI * Math.min(1, Math.pow(k, 1.35))), 0.75), wild = 0.86 + 0.28 * Math.abs(Math.sin(Math.floor(p) * 7.3 + salt + u)); w = e * (1 - jag * (1 - up_)) * (1 + jag * 0.5 * up_) * wild; fwd = up_ * jag * L / lobes * 0.9 * Math.abs(u); }
        const a = Math.abs(u), wave = Math.sin(t * (lobes || 5) * 6.283 + salt + (u > 0 ? 1.7 : 0)) * 0.11 * W * a * a * (1 - t * 0.5), high = fold * w * Math.pow(a, 1.25) - 0.3 * w * Math.pow(a, 3.2) + wave;
        const P = V.add(V.add(V.add(pts[i], V.scale(S, u * w)), V.scale(nn, high)), V.scale(T, fwd)), lean = -(fold * 1.1 - 0.75 * a) * Math.sign(u) * (a > 0 ? 1 : 0);
        row.push(b.vertex(P, V.norm(V.add(nn, V.scale(S, lean))), u, t, Math.min(1, 0.45 + (q.low ? 0.55 : 0.4) + P[1] * 0.8) * (a < 0.1 ? 0.9 : 1), Math.min(1, base + wb * t)));
      }
      rows.push(row);
    }
    for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) { const A = rows[i], B = rows[i + 1]; b.index(A[k], A[k + 1], B[k + 1]); b.index(A[k], B[k + 1], B[k]); }
  };
  /* a simple pointed leaf from `at` */
  const leafShape = (b, at, yaw, pitch, L, W, droop, hex, o) => {
    const q = o || {}, n = q.segs || 3;
    if (!LITE && L > 0.014) return realLeaf(b, at, yaw, pitch, L, W, droop, hex, q);
    paint(b, hex, LEAF, 1);
    const pts = arc(at, yaw, pitch, L, droop, n);
    const prof = q.round ? (t) => Math.sqrt(Math.max(0, Math.sin(Math.PI * Math.min(0.06 + t * 0.94, 1)))) : (t) => Math.pow(Math.max(0, Math.sin(Math.PI * Math.min(0.08 + t * 0.92, 1))), 0.75);
    const ws = pts.map((_, i) => (i === n ? 0 : W * prof(i / n) * (q.jag && i % 2 ? 1 - q.jag : 1)));
    if (i0(ws[0])) ws[0] = W * 0.12;
    const wb = (q.wind === undefined ? 0.5 : q.wind), base = Math.max(0, at[1]) * 1.6;
    ribbon(b, pts, ws, { fold: q.fold === undefined ? 0.35 : q.fold, sway: pts.map((_, i) => Math.min(1, base + wb * (i / n))), ao: pts.map((p) => Math.min(1, 0.45 + (q.low ? 0.55 : 0.4) * 1 + p[1] * 0.8)) });
  };
  const i0 = (v) => !(v > 1e-5);

  /* flower heads. All sit at c, facing along axis */
  const frame = (axis) => { const a = V.norm(axis); const x = V.norm(V.cross(Math.abs(a[1]) > 0.9 ? [1, 0, 0] : up, a)); return { a, x, y: V.cross(a, x) }; };
  const around = (f, ang, r, lift) => V.add(V.add(V.scale(f.x, Math.cos(ang) * r), V.scale(f.y, Math.sin(ang) * r)), V.scale(f.a, lift));
  const tri = (b, p0, p1, p2, n, wind, ao) => {
    const i = b.vertex(p0, n, 0, 0, ao === undefined ? 1 : ao, wind);
    b.vertex(p1, n, -1, 1, 1, wind); b.vertex(p2, n, 1, 1, 1, wind); b.index(i, i + 1, i + 2);
  };
  /* n petals about c: length L, width W, cup: how far the tips rise */
  const corolla = (b, c, axis, n, L, W, cup, hex, o) => {
    const q = o || {}, f = frame(axis);
    paint(b, hex, PETAL, 1);
    if (!LITE && L > 0.011) {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + (q.turn || 0) + Math.sin(i * 5.3) * 0.06, dir = around(f, a, 1, 0), side = V.cross(f.a, dir), own = 0.9 + 0.2 * Math.abs(Math.sin(i * 12.9 + L * 900)), rows = [], m = q.broad ? 6 : 5;
        for (let j = 0; j <= m; j++) {
          const t = j / m, w = W / 2 * (q.broad ? Math.pow(Math.sin(Math.PI * (0.06 + 0.80 * t)), 0.7) : Math.pow(Math.sin(Math.PI * (0.10 + 0.84 * t)), 0.55)) * (j === m ? (q.broad ? 0.8 : 0.5) : 1), rise = cup * L * Math.pow(t, 1.25) - (q.droop || 0) * L * t * t, row = [];
          for (const u of [-1, 0, 1]) { const crimp = (q.broad ? 0.10 : 0.05) * W * Math.sin(t * 7 + i * 2.1 + u * 2.4) * t * Math.abs(u), P = V.add(V.add(c, around(f, a, (q.inner || 0.002) + (L * own - (q.inner || 0.002)) * t + (j === m && !u ? L * 0.05 : 0), rise + (u ? 0.14 * w : 0) + crimp)), V.scale(side, u * w)); row.push(b.vertex(P, V.norm(V.add(V.add(f.a, V.scale(dir, -cup * 0.9 * t)), V.scale(side, -u * 0.35))), u, t, 0.72 + 0.28 * t, 1)); }
          rows.push(row);
        }
        for (let j = 0; j < m; j++) for (let k = 0; k < 2; k++) { const A = rows[j], B = rows[j + 1]; b.index(A[k], A[k + 1], B[k + 1]); b.index(A[k], B[k + 1], B[k]); }
      }
      return;
    }
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + (q.turn || 0);
      const dir = around(f, a, 1, 0), side = V.cross(f.a, dir);
      const root = V.add(c, around(f, a, q.inner || 0.002, 0));
      const mid = V.add(c, around(f, a, L * 0.62, cup * L * 0.45));
      const tip = V.add(c, around(f, a, L, cup * L + (q.droop || 0) * -L));
      const nn = V.norm(V.add(f.a, V.scale(dir, -cup * 0.8)));
      const m0 = V.sub(mid, V.scale(side, W / 2)), m1 = V.add(mid, V.scale(side, W / 2));
      const i0_ = b.vertex(root, nn, 0, 0, 0.8, 1);
      b.vertex(m0, nn, -1, 0.6, 1, 1); b.vertex(m1, nn, 1, 0.6, 1, 1);
      if (q.broad) {
        const t0 = V.sub(tip, V.scale(side, W * 0.3)), t1 = V.add(tip, V.scale(side, W * 0.3));
        b.vertex(t1, nn, 0.6, 1, 1, 1); b.vertex(t0, nn, -0.6, 1, 1, 1);
        b.index(i0_, i0_ + 1, i0_ + 2).index(i0_ + 1, i0_ + 4, i0_ + 2).index(i0_ + 2, i0_ + 4, i0_ + 3);
      } else { b.vertex(tip, nn, 0, 1, 1, 1); b.index(i0_, i0_ + 1, i0_ + 2).index(i0_ + 1, i0_ + 3, i0_ + 2); }
    }
  };
  const disc = (b, c, axis, r, dome, sides, hex, kind) => {
    const f = frame(axis);
    paint(b, hex, kind === undefined ? HEART : kind, 1);
    const top = V.add(c, V.scale(f.a, dome));
    for (let i = 0; i < sides; i++) {
      const a0 = (i / sides) * TAU, a1 = ((i + 1) / sides) * TAU;
      tri(b, top, V.add(c, around(f, a0, r, 0)), V.add(c, around(f, a1, r, 0)), V.norm(V.add(f.a, around(f, (a0 + a1) / 2, 0.5, 0))), 1, 1);
    }
  };
  const speck = (b, c, r, hex, kind, rnd) => {
    paint(b, hex, kind === undefined ? PETAL : kind, 1);
    const a = rnd() * TAU, f = frame([rnd() - 0.5, 0.8, rnd() - 0.5]);
    if (!LITE) { const o_ = b.vertex(V.add(c, V.scale(f.a, r * 0.3)), f.a, 0, 0.5, 1, 1); for (let i = 0; i < 5; i++) b.vertex(V.add(c, around(f, a + i * 1.2566, r * (i % 2 ? 0.78 : 1), 0)), V.norm(V.add(f.a, around(f, a + i * 1.2566, 0.6, 0))), i % 2 ? 1 : -1, 1, 0.85, 1); for (let i = 0; i < 5; i++) b.index(o_, o_ + 1 + i, o_ + 1 + (i + 1) % 5); return; }
    tri(b, V.add(c, around(f, a, r, 0)), V.add(c, around(f, a + 2.1, r, 0)), V.add(c, around(f, a + 4.2, r, 0)), f.a, 1, 1);
  };

  /* a climbing plant: stems wander up the wall from a few roots, leaves hang about them like
     tiles, thick low down and breaking up into single shoots at the top */
  const climber = (b, r, lite, o) => {
    for (let s = 0; s < o.stems; s++) {
      let x = (r() - 0.5) * o.W * 0.7, y = -0.05, a = 1.57 + (r() - 0.5) * 0.5; const end = o.H * (0.5 + 0.5 * r()), pts = [[x * 0.6, y, 0.05]];
      while (y < end) { a += (1.57 + x / o.W * 0.5 - a) * 0.25 + (r() - 0.5) * 0.85; x += Math.cos(a) * 0.16; y += Math.max(0.05, Math.sin(a) * 0.16); pts.push([x, y, 0.025 + r() * 0.02]); }
      paint(b, o.wood, STONE, 0); if (!lite || s < 3) b.tube(pts, pts.map((_, i) => o.thick * (lite ? 1.3 : 1) * (1 - 0.75 * i / pts.length)), { sides: lite ? 3 : 5, grain: 'v' });
      const n = Math.round(o.per / (lite ? 4.6 : 1) * (end / o.H));
      for (let i = 0; i < n; i++) {
        const t = Math.pow(r(), 0.85), q = t * (pts.length - 1), j = Math.min(pts.length - 2, q | 0), c = V.lerp(pts[j], pts[j + 1], q - j), w = 0.2 * (1.15 - 0.75 * t) * o.W, ang = r() * TAU, d = Math.sqrt(r()) * w, L = o.size * (0.65 + r() * 0.7) * (1.1 - 0.35 * t) * (lite ? 2.15 : 1);
        leafShape(b, [c[0] + Math.cos(ang) * d, Math.max(0.03, c[1] + Math.sin(ang) * d), 0.03 + r() * o.hug], Math.PI / 2 + (r() - 0.5) * 2.4, -0.15 - r() * 1.15, L, L * 0.86, 0.35, o.hue[(r() * o.hue.length) | 0], { segs: lite ? 2 : 3, round: true, fold: 0.28, wind: 0.12 });
      }
    }
  };

  /* ---------- the kinds. lite: the far version ---------- */
  /* a broken stone: a ball with its sides knocked off flat, so it has faces and dull edges */
  const pebble = (b, r, x, z, R, rows, sides) => {
    paint(b, ['#9a8e7b', '#a3967f', '#8d8270', '#ab9d86', '#978a74', '#857b6b', '#9e917b', '#b0a38d'][(r() * 8) | 0], GRIT, 0);
    R *= 1.42; const flat = 0.42 + r() * 0.36, size = [R * (0.85 + r() * 0.5), R * flat, R * (0.7 + r() * 0.4)], yaw = r() * TAU, cs = Math.cos(yaw), sn = Math.sin(yaw), cuts = [], at = [x, R * flat * (-0.3 + r() * 0.5), z];
    for (let k = 0, m = 6 + ((r() * 4) | 0); k < m; k++) { const a = r() * TAU, e = k ? (r() - 0.35) * 1.7 : 1.3; cuts.push([Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e), 0.46 + r() * 0.3]); }
    const grid = [];
    for (let i = 0; i <= rows; i++) { const phi = (i / rows) * Math.PI - Math.PI / 2, row = []; for (let q = 0; q <= sides; q++) {
      const th = ((q % sides) / sides) * TAU, d = [Math.cos(phi) * Math.cos(th), Math.sin(phi), -Math.cos(phi) * Math.sin(th)]; let k = 1, n = d;
      for (const c of cuts) { const t = d[0] * c[0] + d[1] * c[1] + d[2] * c[2]; if (t > 0.05 && c[3] / t < k) { k = c[3] / t; n = c; } }
      const u = [d[0] * k * size[0], d[1] * k * size[1], d[2] * k * size[2]], w = V.norm([(n[0] * 0.88 + d[0] * 0.12) / size[0], (n[1] * 0.88 + d[1] * 0.12) / size[1], (n[2] * 0.88 + d[2] * 0.12) / size[2]]);
      row.push(b.vertex([at[0] + u[0] * cs + u[2] * sn, at[1] + u[1], at[2] - u[0] * sn + u[2] * cs], [w[0] * cs + w[2] * sn, w[1], -w[0] * sn + w[2] * cs], 0, 0, 0.5 + 0.5 * SK.smooth(-R * 0.1, R * flat * 0.9, at[1] + u[1]))); }
      grid.push(row); }
    for (let i = 0; i < rows; i++) for (let q = 0; q < sides; q++) { const a = grid[i][q], e = grid[i][q + 1], c = grid[i + 1][q + 1], d = grid[i + 1][q]; b.index(a, e, c); b.index(a, c, d); }
  };
  const SPECIES = {
    daisy(b, r, lite) {
      for (let s = 0; s < (lite ? 3 : 4); s++) {
        const h = 0.3 + r() * 0.24, a = r() * TAU, d = r() * 0.1;
        const foot = [Math.cos(a) * d, -0.02, Math.sin(a) * d];
        const top = [foot[0] + (r() - 0.5) * 0.14, h, foot[2] + (r() - 0.5) * 0.14];
        stalk(b, foot, top, 0.0048, '#5a6a2c', lite ? 1 : 3, [(r() - 0.5) * 0.06, 0, (r() - 0.5) * 0.06]);
        const axis = [(r() - 0.5) * 0.7, 1, (r() - 0.5) * 0.7], s_ = 0.85 + r() * 0.35;
        corolla(b, top, axis, lite ? 6 : 13, 0.027 * s_, lite ? 0.019 : 0.0085 * s_, 0.08, '#e2e0d2', { inner: 0.007, droop: r() * 0.2 });
        disc(b, V.add(top, V.scale(V.norm(axis), 0.002)), axis, 0.009 * s_, 0.006, lite ? 4 : 6, '#d7a512');
      }
      if (!lite) for (let i = 0; i < 6; i++) leafShape(b, [(r() - 0.5) * 0.1, 0.01 + r() * 0.12, (r() - 0.5) * 0.1], r() * TAU, 0.5 + r() * 0.5, 0.07 + r() * 0.05, 0.016, 0.9, '#46601e', { segs: 2 });
    },
    cornflower(b, r, lite) {
      for (let s = 0; s < (lite ? 3 : 4); s++) {
        const h = 0.34 + r() * 0.3, foot = [(r() - 0.5) * 0.1, -0.02, (r() - 0.5) * 0.1];
        const top = [foot[0] + (r() - 0.5) * 0.2, h, foot[2] + (r() - 0.5) * 0.2];
        stalk(b, foot, top, 0.0045, '#64754a', lite ? 1 : 3, [(r() - 0.5) * 0.08, 0, (r() - 0.5) * 0.08]);
        const axis = [(r() - 0.5) * 0.8, 1, (r() - 0.5) * 0.8];
        if (!lite) disc(b, V.add(top, [0, -0.012, 0]), axis, 0.008, 0.012, 5, '#4a5a34', STEM);
        corolla(b, top, axis, lite ? 6 : 10, 0.018, lite ? 0.012 : 0.0062, 0.55, '#3a4478', { inner: 0.004 });
        if (!lite) corolla(b, V.add(top, [0, 0.003, 0]), axis, 6, 0.015, 0.0048, 1.05, '#352f5e', { turn: 0.4 });
        if (!lite) for (let i = 0; i < 2; i++) leafShape(b, V.lerp(foot, top, 0.25 + 0.3 * r()), r() * TAU, 0.7, 0.07, 0.008, 0.8, '#66784c', { segs: 2, fold: 0 });
      }
    },
    poppy(b, r, lite) {
      for (let s = 0; s < 3; s++) {
        const h = 0.28 + r() * 0.34, foot = [(r() - 0.5) * 0.1, -0.02, (r() - 0.5) * 0.1];
        const top = [foot[0] + (r() - 0.5) * 0.2, h, foot[2] + (r() - 0.5) * 0.2];
        stalk(b, foot, top, 0.0042, '#5f6c30', lite ? 1 : 3, [(r() - 0.5) * 0.1, 0.02, (r() - 0.5) * 0.1]);
        const axis = [(r() - 0.5) * 0.6, 1, (r() - 0.5) * 0.6], k = 0.8 + r() * 0.45;
        corolla(b, top, axis, 4, 0.035 * k, 0.048 * k, 0.58, r() > 0.5 ? '#c41d0a' : '#d2330c', { broad: true, turn: r() * 2 });
        disc(b, V.add(top, [0, 0.006, 0]), axis, 0.009 * k, 0.008, lite ? 3 : 6, '#1d1612');
      }
      if (!lite) for (let i = 0; i < 5; i++) leafShape(b, [(r() - 0.5) * 0.1, 0.01 + r() * 0.1, (r() - 0.5) * 0.1], r() * TAU, 0.8, 0.1, 0.022, 1.2, '#5b6c33', { segs: 4, jag: 0.6 });
    },
    buttercup(b, r, lite) {
      for (let s = 0; s < 3; s++) {
        const h = 0.24 + r() * 0.2, foot = [(r() - 0.5) * 0.1, -0.02, (r() - 0.5) * 0.1];
        const fork = [foot[0] + (r() - 0.5) * 0.08, h * 0.62, foot[2] + (r() - 0.5) * 0.08];
        stalk(b, foot, fork, 0.0045, '#577022', lite ? 1 : 2);
        for (let f = 0; f < (lite ? 2 : 3); f++) {
          const top = [fork[0] + (r() - 0.5) * 0.16, h * (0.86 + r() * 0.3), fork[2] + (r() - 0.5) * 0.16];
          stalk(b, fork, top, 0.0028, '#5d7626', lite ? 1 : 2);
          const axis = [(r() - 0.5) * 0.7, 1, (r() - 0.5) * 0.7];
          corolla(b, top, axis, lite ? 3 : 5, 0.0155, lite ? 0.022 : 0.015, 0.5, '#eabc0c', { broad: !lite });
          if (!lite) disc(b, V.add(top, [0, 0.003, 0]), axis, 0.0042, 0.003, 4, '#b8860a');
        }
      }
      for (let i = 0; i < (lite ? 2 : 7); i++) leafShape(b, [(r() - 0.5) * 0.12, 0.02 + r() * 0.13, (r() - 0.5) * 0.12], r() * TAU, 0.35 + r() * 0.4, 0.06, 0.04, 0.7, '#3f5c18', { segs: lite ? 2 : 4, jag: 0.65, fold: 0.2 });
    },
    spike(b, r, lite) {
      for (let s = 0; s < 4; s++) {
        const h = 0.36 + r() * 0.32, foot = [(r() - 0.5) * 0.12, -0.02, (r() - 0.5) * 0.12];
        const top = [foot[0] + (r() - 0.5) * 0.1, h, foot[2] + (r() - 0.5) * 0.1];
        stalk(b, foot, top, 0.0055, '#566226', lite ? 1 : 3);
        const hex = r() > 0.45 ? '#6c3d93' : '#8a4592';
        if (lite) { for (let i = 0; i < 3; i++) leafShape(b, V.lerp(foot, top, 0.62), r() * TAU, 1.45, h * 0.4, 0.016, 0.05, '#574463', { segs: 2, fold: 0.1, low: true }); continue; }
        for (let i = 0; i < 34; i++) {
          const t = 0.6 + (i / 34) * 0.42, wide = 0.015 * (1.15 - (i / 34) * 0.8);
          const c = V.lerp(foot, top, t);
          speck(b, V.add(c, [(r() - 0.5) * wide * 2, (r() - 0.5) * 0.01, (r() - 0.5) * wide * 2]), 0.0085, i % 4 === 3 ? '#4f2c66' : hex, PETAL, r);
        }
        for (let i = 0; i < 4; i++) leafShape(b, V.lerp(foot, top, 0.12 + i * 0.11), r() * TAU, 0.45, 0.065, 0.017, 0.7, '#48601f', { segs: 2 });
      }
    },
    yarrow(b, r, lite) {
      for (let s = 0; s < 3; s++) {
        const h = 0.34 + r() * 0.3, foot = [(r() - 0.5) * 0.1, -0.02, (r() - 0.5) * 0.1];
        const top = [foot[0] + (r() - 0.5) * 0.15, h, foot[2] + (r() - 0.5) * 0.15];
        stalk(b, foot, top, 0.005, '#66723a', lite ? 1 : 3);
        const R = 0.034 + r() * 0.025;
        if (lite) { disc(b, top, up, R, 0.008, 5, '#cfcbb6', PETAL); continue; }
        for (let u = 0; u < 7; u++) {
          const a = u * 2.4, d = R * Math.sqrt((u + 0.4) / 7);
          const c = V.add(top, [Math.cos(a) * d, 0.018 - d * 0.35 + (r() - 0.5) * 0.008, Math.sin(a) * d]);
          paint(b, '#6d7840', STEM, 1); tri(b, V.add(top, [0, -0.025, 0]), V.add(c, [0.0016, 0, 0]), V.add(c, [-0.0016, 0, 0]), up, 1, 0.7);
          for (let f = 0; f < 5; f++) speck(b, V.add(c, [(r() - 0.5) * 0.018, r() * 0.004, (r() - 0.5) * 0.018]), 0.0058, f % 3 ? '#d9d6c4' : '#c4c1a8', PETAL, r);
        }
        for (let i = 0; i < 4; i++) leafShape(b, V.lerp(foot, top, 0.1 + i * 0.13), r() * TAU, 0.5, 0.08, 0.014, 0.6, '#586b2c', { segs: 4, jag: 0.8, fold: 0 });
      }
    },
    clover(b, r, lite) {
      const n = lite ? 8 : 16;
      for (let i = 0; i < n; i++) {
        const a = r() * TAU, d = Math.sqrt(r()) * 0.17;
        const c = [Math.cos(a) * d, 0.03 + r() * 0.075, Math.sin(a) * d];
        if (!lite) { paint(b, '#52671f', STEM, 0.6); ribbon(b, [[c[0] * 0.6, -0.01, c[2] * 0.6], c], [0.003, 0.002], { yaw: a }); }
        const turn = r() * TAU;
        for (let k = 0; k < 3; k++) leafShape(b, c, turn + k * 2.094, 0.08, 0.024 + r() * 0.01, 0.024, 0.35, r() > 0.5 ? '#36501a' : '#3f581d', { segs: 2, round: true, fold: 0.15, wind: 0.3, low: true });
      }
      for (let i = 0; i < (lite ? 2 : 4); i++) {
        const c = [(r() - 0.5) * 0.24, 0.1 + r() * 0.07, (r() - 0.5) * 0.24];
        const hex = r() > 0.35 ? '#a85d7c' : '#d3cdb8';
        stalk(b, [c[0] * 0.7, -0.01, c[2] * 0.7], c, 0.003, '#56691f', 1);
        if (lite) disc(b, c, up, 0.014, 0.012, 4, hex, PETAL);
        else for (let k = 0; k < 14; k++) { const q = (k / 14) * TAU, e = r(); corolla(b, V.add(c, [Math.cos(q) * 0.006 * (1 - e), e * 0.012, Math.sin(q) * 0.006 * (1 - e)]), [Math.cos(q), 0.4 + e * 1.6, Math.sin(q)], 1, 0.013, 0.0045, 0.2, hex, { turn: r() * TAU }); }
      }
    },
    dandelion(b, r, lite) {
      for (let i = 0; i < (lite ? 5 : 9); i++) leafShape(b, [(r() - 0.5) * 0.04, 0.012, (r() - 0.5) * 0.04], (i / 9) * TAU + r() * 0.5, 0.25 + r() * 0.5, 0.09 + r() * 0.06, 0.03, 0.55 + r() * 0.4, '#4a6a1c', { segs: lite ? 2 : 6, jag: 0.55, wind: 0.2, low: true });
      for (let s = 0; s < 3; s++) {
        const top = [(r() - 0.5) * 0.16, 0.1 + r() * 0.12, (r() - 0.5) * 0.16];
        stalk(b, [top[0] * 0.3, -0.01, top[2] * 0.3], top, 0.004, '#74792e', lite ? 1 : 2);
        if (s < 2) corolla(b, top, [(r() - 0.5) * 0.5, 1, (r() - 0.5) * 0.5], lite ? 5 : 14, 0.018, lite ? 0.014 : 0.0048, 0.25, '#e2ab08', {});
        else if (!lite) for (let k = 0; k < 40; k++) { const u = r() * 2 - 1, q = r() * TAU, m = Math.sqrt(1 - u * u); speck(b, V.add(top, [m * Math.cos(q) * 0.021, u * 0.021, m * Math.sin(q) * 0.021]), 0.0028, '#c9c8bc', PETAL, r); }
      }
    },
    /* plantain, dock and their like: broad leaves spread low */
    rosette(b, r, lite) {
      const n = lite ? 5 : 10;
      const hue = ['#35501a', '#3f581f', '#2e4617'][(r() * 3) | 0];
      for (let i = 0; i < n; i++) leafShape(b, [(r() - 0.5) * 0.05, 0.015 + r() * 0.03, (r() - 0.5) * 0.05], (i / n) * TAU + r() * 0.6, 0.3 + r() * 0.85, 0.11 + r() * 0.14, 0.045 + r() * 0.04, 0.9 + r() * 0.8, hue, { segs: lite ? 2 : 4, fold: 0.4, wind: 0.25 });
      if (!lite) for (let s = 0; s < 2; s++) {
        const top = [(r() - 0.5) * 0.14, 0.2 + r() * 0.14, (r() - 0.5) * 0.14];
        stalk(b, [0, 0, 0], top, 0.0035, '#6a6a2c', 3);
        for (let k = 0; k < 18; k++) speck(b, V.add(top, [(r() - 0.5) * 0.012, -k * 0.0035, (r() - 0.5) * 0.012]), 0.006, '#6f6030', DRY, r);
      }
    },
    /* sorrel and curled dock gone to seed: tall rusty plumes */
    dock(b, r, lite) {
      for (let i = 0; i < (lite ? 4 : 8); i++) leafShape(b, [(r() - 0.5) * 0.08, 0.02 + r() * 0.14, (r() - 0.5) * 0.08], r() * TAU, 0.55 + r() * 0.7, 0.2 + r() * 0.14, 0.06 + r() * 0.03, 1.2, r() > 0.86 ? '#5d5426' : '#3f5520', { segs: lite ? 2 : 4 });
      for (let s = 0; s < 3; s++) {
        const h = 0.55 + r() * 0.4, top = [(r() - 0.5) * 0.24, h, (r() - 0.5) * 0.24];
        stalk(b, [(r() - 0.5) * 0.08, 0, (r() - 0.5) * 0.08], top, 0.006, '#4f5430', lite ? 2 : 4, [(r() - 0.5) * 0.08, 0, (r() - 0.5) * 0.08]);
        const rust = r() > 0.4 ? '#4a3c2c' : '#574c34';
        for (let k = 0; k < (lite ? 12 : 60); k++) { const t = r(); speck(b, [top[0] * (0.65 + t * 0.35) + (r() - 0.5) * 0.07 * (1 - t), h * (0.62 + t * 0.4), top[2] * (0.65 + t * 0.35) + (r() - 0.5) * 0.07 * (1 - t)], lite ? 0.019 : 0.009, rust, DRY, r); }
      }
    },
    nettle(b, r, lite) {
      for (let s = 0; s < (lite ? 4 : 6); s++) {
        const h = 0.42 + r() * 0.42, foot = [(r() - 0.5) * 0.3, -0.02, (r() - 0.5) * 0.3];
        const top = [foot[0] + (r() - 0.5) * 0.14, h, foot[2] + (r() - 0.5) * 0.14];
        stalk(b, foot, top, 0.0075, '#3d5219', lite ? 1 : 3);
        const tiers = lite ? 3 : 6, turn = r() * TAU;
        for (let k = 0; k < tiers; k++) {
          const t = 0.28 + (k / tiers) * 0.72, c = V.lerp(foot, top, t), size = 0.105 * (1.12 - t * 0.55);
          for (const side of [0, Math.PI]) leafShape(b, c, turn + k * 1.5708 + side + (r() - 0.5) * 0.4, 0.05 + r() * 0.35, size, size * 0.62, 0.75, r() > 0.5 ? '#2f4c14' : '#3a5a18', { segs: lite ? 2 : 6, jag: lite ? 0 : 0.28, fold: 0.3, wind: 0.5 });
        }
        for (let k = 0; k < 3; k++) leafShape(b, top, turn + k * 2.1, 0.8, 0.035, 0.022, 0.5, '#4a6c1e', { segs: 2 });
      }
    },
    /* a shuttlecock of fronds: each one arched ribbon, its leaflets cut by the shader */
    fern(b, r, lite) {
      const n = lite ? 6 : 9;
      for (let f = 0; f < n; f++) {
        const yaw = (f / n) * TAU + r() * 0.6, L = 0.5 + r() * 0.4, segs = lite ? 3 : 8, inner = f % 3 === 0;
        const pts = arc([Math.cos(yaw) * 0.03, -0.02, Math.sin(yaw) * 0.03], yaw + (r() - 0.5) * 0.3, inner ? 1.25 + r() * 0.2 : 0.85 + r() * 0.35, inner ? L * 0.85 : L, (inner ? 1.1 : 1.45) + r() * 0.6, segs);
        paint(b, r() > 0.96 ? '#6a5c2a' : r() > 0.5 ? '#46552a' : '#525f33', FROND, 1);
        ribbon(b, pts, pts.map((_, i) => { const t = i / segs; return i === segs ? 0.012 : L * 0.4 * Math.pow(Math.sin(Math.PI * Math.pow(0.04 + 0.95 * t, 0.62)), 0.8); }), { fold: 0.16, sway: pts.map((_, i) => i / segs * 0.6), ao: pts.map((_, i) => 0.3 + 0.7 * Math.min(1, i / segs * 1.7)) });
      }
    },
    /* reeds and reed mace standing at the water's edge */
    reed(b, r, lite) {
      const n = lite ? 14 : 34;
      for (let i = 0; i < n; i++) {
        const a = r() * TAU, d = Math.sqrt(r()) * 0.28, L = 0.65 + r() * 0.95;
        paint(b, r() > 0.82 ? '#8c7a3a' : r() > 0.5 ? '#4f6624' : '#61762c', LEAF, 1);
        const pts = arc([Math.cos(a) * d, -0.1, Math.sin(a) * d], a + (r() - 0.5), 1.3 + r() * 0.24, L + 0.1, 0.25 + r() * r() * 1.3, lite ? 2 : 5);
        ribbon(b, pts, pts.map((_, k) => (k === pts.length - 1 ? 0 : (lite ? 0.022 : 0.015) * (1 - k / pts.length * 0.5))), { fold: lite ? 0 : 0.5, yaw: a + 1.57, sway: pts.map((_, k) => Math.pow(k / (pts.length - 1), 1.5)), ao: pts.map((_, k) => 0.32 + 0.68 * Math.sqrt(k / (pts.length - 1))) });
      }
      for (let s = 0; s < (lite ? 3 : 5); s++) {
        const h = 1.05 + r() * 0.55, top = [(r() - 0.5) * 0.4, h, (r() - 0.5) * 0.4];
        /* round stalks: a flat one seen edge-on vanishes and leaves its head in the air */
        const foot = [top[0] * 0.5, -0.1, top[2] * 0.5];
        paint(b, '#59642a', STEM, 1);
        b.tube([foot, V.lerp(foot, top, 0.5), top], 0.0048, { sides: lite ? 3 : 5, grain: 'v', wind: [0, 0.4, 1] });
        if (s % 2 === 0) {
          paint(b, '#36200f', HEART, 1);
          b.tube([V.add(top, [0, -0.13, 0]), V.add(top, [0, -0.02, 0])], 0.0125, { sides: lite ? 4 : 7, grain: 'v', wind: [1, 1] });
          if (!lite) for (const y of [-0.13, -0.02]) b.blob(V.add(top, [0, y, 0]), [0.0122, 0.011, 0.0122], { rows: 3, sides: 7 });
          paint(b, '#8a7a48', DRY, 1);
          tri(b, V.add(top, [0, 0.09, 0]), V.add(top, [-0.003, -0.02, 0]), V.add(top, [0.003, -0.02, 0]), [0, 0, 1], 1, 1);
        } else for (let k = 0; k < (lite ? 9 : 40); k++) {
          /* a plume: fine threads that all grow from the stalk's head and hang to one side */
          const t = r(), a = (r() - 0.5) * 2.6 + h * 9.0;
          paint(b, t > 0.55 ? '#7d6842' : '#584329', DRY, 1);
          const pts = arc(V.add(top, [0, (t - 0.8) * 0.15, 0]), a, 0.75 + r() * 0.6, 0.045 + 0.07 * (1 - t * 0.6), 2.1 + r() * 1.2, lite ? 2 : 4);
          ribbon(b, pts, pts.map((_, j) => (j === pts.length - 1 ? 0 : lite ? 0.008 : 0.0034)), { yaw: a + 1.57, sway: pts.map(() => 1), ao: pts.map(() => 0.85) });
        }
      }
    },
    sedge(b, r, lite) {
      const n = lite ? 22 : 64;
      for (let i = 0; i < n; i++) {
        const a = r() * TAU, d = Math.sqrt(r()) * 0.09, L = 0.32 + r() * 0.5;
        paint(b, r() > 0.84 ? '#94803c' : r() > 0.45 ? '#395318' : '#4b661f', LEAF, 1);
        const pts = arc([Math.cos(a) * d, -0.03, Math.sin(a) * d], a + (r() - 0.5) * 0.7, 0.9 + r() * 0.6, L, 0.9 + r() * 1.5, lite ? 2 : 4);
        ribbon(b, pts, pts.map((_, k) => (k === pts.length - 1 ? 0 : (lite ? 0.016 : 0.0092) * (1 - k / pts.length * 0.45))), { yaw: a + 1.57, sway: pts.map((_, k) => k / (pts.length - 1) * 0.8), ao: pts.map((_, k) => 0.28 + 0.72 * Math.sqrt(k / (pts.length - 1))) });
      }
    },
    /* round leaves lying on the pond, a bloom among some */
    lilypad(b, r, lite) {
      const pads = lite ? 4 : 7;
      for (let i = 0; i < pads; i++) {
        const a = r() * TAU, d = Math.sqrt(r()) * 0.3, R = 0.045 + r() * 0.06, turn = r() * TAU, y = 0.0035 + r() * 0.005;
        const c = [Math.cos(a) * d, y, Math.sin(a) * d];
        const tone = r();
        paint(b, tone > 0.94 ? '#585019' : ['#233a10', '#2b4413', '#1e3511', '#334713'][(r() * 4) | 0], PAD, 0);
        /* each lies a little askew, its rim lifted here and there, so no two catch the sky alike */
        const sides = lite ? 9 : 22, lean = [(r() - 0.5) * 0.12, (r() - 0.5) * 0.12], wave = r() * TAU;
        const mid = b.vertex(c, V.norm([lean[0], 1, lean[1]]), 0, 0, 1, 0);
        const rings = [[], []];
        for (let k = 0; k <= sides; k++) {
          const f = k / sides, q = turn + 0.2 + f * (TAU - 0.4);
          const reach = R * (1 + 0.045 * Math.sin(q * 3 + wave) + (r() - 0.5) * 0.045) * (k === 0 || k === sides ? 0.9 : 1);
          const curl = Math.max(0, Math.sin(q * 2 + wave * 1.7)) * 0.0055;
          [0.6, 1].forEach((at, ring) => {
            const out = ring ? -0.2 * (curl / 0.0055) : 0.03;
            rings[ring].push(b.vertex([c[0] + Math.cos(q) * reach * at, y + (ring ? curl : 0.0012), c[2] + Math.sin(q) * reach * at],
              V.norm([lean[0] + Math.cos(q) * out, 1, lean[1] + Math.sin(q) * out]), f, at, 1, 0));
          });
        }
        for (let k = 0; k < sides; k++) {
          b.index(mid, rings[0][k + 1], rings[0][k]);
          b.index(rings[0][k], rings[0][k + 1], rings[1][k + 1]);
          b.index(rings[0][k], rings[1][k + 1], rings[1][k]);
        }
        if (!lite && r() > 0.8) { corolla(b, [c[0], y + 0.022, c[2]], up, 9, 0.034, 0.015, 0.85, '#e8e4d4', {}); corolla(b, [c[0], y + 0.026, c[2]], up, 7, 0.022, 0.012, 1.4, '#efe9dc', { turn: 0.4 }); disc(b, [c[0], y + 0.028, c[2]], up, 0.009, 0.008, 6, '#d8a816'); }
      }
    },
    /* a cushion of moss: hundreds of tiny upright tips */
    mossCushion(b, r, lite) {
      const n = lite ? 70 : 420;
      for (let i = 0; i < n; i++) {
        const a = r() * TAU, d = Math.sqrt(r()), R = 0.14;
        const y = (1 - d * d) * 0.045;
        const c = [Math.cos(a) * d * R * (0.8 + 0.4 * Math.sin(a * 3)), y, Math.sin(a) * d * R];
        speck(b, c, lite ? 0.017 : 0.0075, r() > 0.7 ? '#6a7c18' : r() > 0.3 ? '#47600f' : '#2f4a0c', LEAF, r);
      }
    },
    /* ---- the wood's floor ---- */
    /* last year's leaves, curled and lying every way, with needles and bark chips among them */
    leaves(b, r, lite) {
      const n = lite ? 9 : 24;
      for (let i = 0; i < n; i++) {
        const a = r() * TAU, d = Math.sqrt(r()) * 0.48, L = (0.018 + r() * 0.020) * (lite ? 1.35 : 1), yaw = r() * TAU;
        paint(b, ['#6b4a33', '#76543a', '#543a2a', '#86684a', '#453327', '#6c4b34'][(r() * 6) | 0], DRY, 0);
        const pts = arc([Math.cos(a) * d, 0.006 + r() * 0.012, Math.sin(a) * d], yaw, r() * 0.5, L, 0.3 + r() * 1.5 - 0.5, lite ? 4 : 8), wide = 0.34 + r() * 0.24;
        ribbon(b, pts, pts.map((_, k) => (k === pts.length - 1 ? 0 : L * wide * 0.8 * Math.sqrt(Math.sin(Math.PI * (0.12 + 0.86 * k / (pts.length - 1)))))), { fold: 0.2 + r() * 0.6, ao: pts.map(() => 0.8 + r() * 0.2) });
      }
      if (!lite) for (let i = 0; i < 26; i++) { const a = r() * TAU, d = Math.sqrt(r()) * 0.5, y = r() * TAU, c = [Math.cos(a) * d, 0.006, Math.sin(a) * d]; paint(b, r() > 0.5 ? '#665340' : '#80705a', DRY, 0); ribbon(b, [c, V.add(c, [Math.cos(y) * 0.035, 0.004, Math.sin(y) * 0.035])], [0.0022, 0.001], { yaw: y + 1.57 }); }
    },
    /* what the wind brings down: dead twigs, each with its forks, one upon another */
    twigs(b, r, lite) {
      const limb = (at, yaw, pitch, L, w, deep) => {
        const n = lite ? 2 : 4, pts = [at]; let p = at, a = yaw, e = pitch; for (let i = 0; i < n; i++) { a += (r() - 0.5) * 0.5; p = V.add(p, V.scale(dirOf(a, e), L / n)); e *= 0.5; p[1] = Math.max(p[1], w); pts.push(p); }
        paint(b, ['#5b4a3a', '#6e5f50', '#4b3b2d'][(r() * 3) | 0], BARK, 0); b.tube(pts, pts.map((_, i) => w * (1 - 0.7 * i / n)), { sides: lite ? 3 : 5, grain: 'v' });
        if (deep < 2) for (let k = 0; k < (lite ? 2 : 4); k++) { const t = 0.25 + r() * 0.7, j = Math.min(n - 1, Math.floor(t * n)); limb(V.lerp(pts[j], pts[j + 1], t * n - j), a + (r() > 0.5 ? 1 : -1) * (0.5 + r() * 0.6), (r() - 0.3) * 0.5, L * (0.25 + r() * 0.3), w * 0.5, deep + 1 + (lite ? 1 : 0)); }
      };
      for (let i = 0; i < 2 + (r() * 2 | 0); i++) { const a = r() * TAU, d = r() * 0.3; limb([Math.cos(a) * d, 0.008, Math.sin(a) * d], r() * TAU, 0.06, 0.35 + r() * 0.5, 0.005 + r() * 0.005, 0); }
    },
    /* a limb that broke off long ago, its bark gone and moss along its back */
    limb(b, r, lite) {
      const L = 1.5 + r() * 1.3, n = lite ? 4 : 9, pts = []; let a = 0; const w = 0.035 + r() * 0.03;
      for (let i = 0; i <= n; i++) { a += (r() - 0.5) * 0.12; pts.push([(i / n - 0.5) * L, w * 0.6 + Math.sin(i / n * Math.PI) * 0.06, Math.sin(a) * 0.3 * (i / n)]); }
      paint(b, r() > 0.5 ? '#655648' : '#5a4a3b', BARK, 0); b.tube(pts, pts.map((_, i) => w * (1 - 0.65 * i / n)), { sides: lite ? 4 : 8, grain: 'v', caps: 'ab' });
      for (let k = 0; k < (lite ? 3 : 6); k++) { const i = 1 + ((r() * (n - 1)) | 0), side = r() > 0.5 ? 1 : -1, l = 0.2 + r() * 0.55, y = side * (0.5 + r() * 0.5), e = -0.1 + r() * 0.7, p0 = pts[i], p1 = V.add(p0, V.scale(dirOf(y, e), l * 0.6)), p2 = V.add(p1, V.scale(dirOf(y + (r() - 0.5) * 0.7, e * 0.4), l * 0.5)); for (const p of [p1, p2]) p[1] = Math.max(p[1], 0.01); paint(b, '#62523f', BARK, 0); b.tube([p0, p1, p2], [w * 0.4, w * 0.24, w * 0.08], { sides: lite ? 3 : 5, grain: 'v' }); }
    },
    /* stones of the way and the field: gravel washed together, a single cobble trodden in, and a
       family of them shouldered to the side by the wheels. Two thirds above the ground at most */
    gravel(b, r, lite) {
      for (let i = 0, n = lite ? 7 : 17; i < n; i++) { const a = r() * TAU, d = Math.pow(r(), 0.7) * 0.36, s = 0.007 + Math.pow(r(), 2.2) * 0.021; pebble(b, r, Math.cos(a) * d, Math.sin(a) * d, lite ? s * 1.35 : s, lite ? 2 : 3, lite ? 4 : 6); }
    },
    cobble(b, r, lite) { pebble(b, r, 0, 0, 0.05 + r() * 0.035, lite ? 4 : 9, lite ? 8 : 15); for (let i = 0; i < (lite ? 2 : 6); i++) { const a = r() * TAU, d = 0.07 + r() * 0.16; pebble(b, r, Math.cos(a) * d, Math.sin(a) * d, 0.008 + r() * 0.014, lite ? 2 : 3, lite ? 4 : 6); } },
    stones(b, r, lite) {
      for (let i = 0, n = 4 + ((r() * 4) | 0); i < n; i++) { const a = r() * TAU, d = Math.sqrt(r()) * 0.42; pebble(b, r, Math.cos(a) * d * 1.5, Math.sin(a) * d * 0.7, 0.028 + Math.pow(r(), 1.8) * 0.075, lite ? 4 : 8, lite ? 7 : 13); }
      for (let i = 0, n = lite ? 5 : 16; i < n; i++) { const a = r() * TAU, d = Math.sqrt(r()) * 0.55; pebble(b, r, Math.cos(a) * d * 1.4, Math.sin(a) * d * 0.8, 0.007 + Math.pow(r(), 2) * 0.018, lite ? 2 : 3, lite ? 4 : 6); }
    },
    /* straw dropped from a load, trodden flat */
    straw(b, r, lite) {
      for (let i = 0, n = lite ? 13 : 64; i < n; i++) { const a = r() * TAU, d = Math.pow(r(), 0.8) * 0.55, y = r() * TAU, L = 0.05 + r() * 0.13, h = 0.004 + r() * 0.014, c = [Math.cos(a) * d, h, Math.sin(a) * d]; paint(b, ['#b59a5e', '#a38a52', '#c4ab70', '#8f7848'][(r() * 4) | 0], DRY, 0); ribbon(b, [c, V.add(c, [Math.cos(y) * L, (r() - 0.4) * 0.016, Math.sin(y) * L])], lite ? [0.005, 0.004] : [0.0034, 0.0026], { yaw: y + 1.57 }); }
    },
    /* cut corn: rows of hollow stalks a hand high, straw lying between */
    stubble(b, r, lite) {
      /* reaped corn: drilled close, row by row, every straw cut off at nearly one height, hollow and pale at the cut, grey-brown and sheathed at the
         foot. Each plant left three to seven straws out of one root, some trodden over; spilt straw lies thick between the rows */
      const TONE = ['#a8987a', '#9a8a6b', '#b5a789', '#8a7a5d', '#c0b397', '#7c6d54', '#a4916a'], CUT = ['#cfc4a6', '#c0b394'];
      for (let row = 0; row < 7; row++) for (let i = 0, n = lite ? 10 : 15, gone = r() * 0.2; i < n; i++) {
        if (r() < 0.08 + gone * 0.5) continue; const x = -0.43 + row * 0.143 + (r() - 0.5) * 0.035, z = (i + 0.2 + r() * 0.6) / n - 0.5, m = lite ? 2 : 3 + ((r() * 4.4) | 0), trod = r() < 0.09, lean = r() * TAU, tall = 0.088 + r() * 0.034;
        for (let k = 0; k < m; k++) {
          const h = tall * (0.84 + r() * 0.26), o = r() * TAU, d = 0.004 + Math.sqrt(r()) * 0.019, a = trod ? lean + (r() - 0.5) * 0.5 : o + (r() - 0.5), tilt = trod ? 1.2 + r() * 1.6 : 0.03 + Math.pow(r(), 2.4) * 0.42, q = [x + Math.cos(o) * d, -0.012, z + Math.sin(o) * d], up_ = trod ? h * 0.42 : h, c = V.add(q, [Math.cos(a) * h * tilt, up_ + 0.012, Math.sin(a) * h * tilt]), yaw = r() * TAU, w = lite ? 0.0052 : 0.0027 + r() * 0.0011;
          paint(b, TONE[(r() * 7) | 0], DRY, 0); ribbon(b, lite ? [q, c] : [q, V.add(V.lerp(q, c, 0.5), [(r() - 0.5) * 0.004, 0, (r() - 0.5) * 0.004]), c], lite ? [w, w * 0.9] : [w * 1.25, w, w * 0.95], { yaw, ao: lite ? [0.3, 1] : [0.26, 0.72, 1] });
          if (!lite) { if (!trod) ribbon(b, [q, c], [w, w * 0.8], { yaw: yaw + 1.57, ao: [0.26, 0.92] }); const e = w * 1.1; paint(b, CUT[(r() * 2) | 0], DRY, 0); tri(b, V.add(c, [e, 0.001, -e]), V.add(c, [-e, 0.0016, -e]), V.add(c, [0, 0.003, e]), up, 1, 0); if (r() < 0.34) { const y = r() * TAU, l = 0.03 + r() * 0.05, f = V.lerp(q, c, 0.35 + r() * 0.3); paint(b, '#a8966a', DRY, 0); ribbon(b, [f, V.add(f, [Math.cos(y) * l * 0.6, l * 0.25, Math.sin(y) * l * 0.6]), V.add(f, [Math.cos(y) * l, -l * 0.35, Math.sin(y) * l])], [0.0026, 0.003, 0.0006], { yaw: y + 1.57, ao: [0.6, 0.85, 0.8] }); } }
        }
      }
      /* spilt straw, pressed flat by feet and rain: long pieces across the rows, crumbs of chaff, broken leaves */
      for (let i = 0, n = lite ? 190 : 620; i < n; i++) { const y = r() * TAU, L = 0.03 + Math.pow(r(), 1.5) * 0.27, c = [r() - 0.5, 0.008 + r() * 0.022, r() - 0.5], w = lite ? 0.0058 : 0.0022 + r() * 0.0016; paint(b, TONE[(r() * 7) | 0], DRY, 0); ribbon(b, [c, V.add(c, [Math.cos(y) * L, (r() - 0.5) * 0.016, Math.sin(y) * L])], [w, w * 0.8], { yaw: y + 1.57, ao: [0.7, 0.92] }); }
    },
    /* the mole's work: crumbled dark earth thrown up fresh through the grass */
    molehill(b, r, lite) {
      const R = 0.15 + r() * 0.07; const C = ['#5a4c3a', '#4e4131', '#64553f', '#463a2c', '#6b5b45']; paint(b, C[1], STONE, 0);
      for (let i = 0; i < (lite ? 2 : 5); i++) { const a = r() * TAU, d = i ? R * 0.42 : 0, k = i ? 0.5 + r() * 0.25 : 0.9; b.blob([Math.cos(a) * d, -0.01, Math.sin(a) * d], [R * k, R * (i ? 0.3 + r() * 0.14 : 0.42), R * k * 0.9], { rows: lite ? 4 : 7, sides: lite ? 7 : 12, lump: 0.5, seed: r() * 50 }); }
      for (let i = 0, n = lite ? 12 : 230; i < n; i++) { const a = r() * TAU, d = Math.pow(r(), 0.55) * R * 1.7, k = 0.004 + Math.pow(r(), 3) * 0.024, y = d < R * 0.92 ? R * 0.43 * Math.sqrt(1 - (d / R) * (d / R)) : 0.003; paint(b, C[(r() * 5) | 0], STONE, 0); b.blob([Math.cos(a) * d, y, Math.sin(a) * d], [k * 1.2, k * 0.85, k], { rows: 3, sides: lite ? 4 : 5, lump: 0.5, seed: i }); }
    },
    /* boletes and brittlegills pushing up through the litter, young ones beside old */
    mushrooms(b, r, lite) {
      const cap = ['#46372b', '#594733', '#4d372d', '#6a624f', '#3b2f26'][(r() * 5) | 0];
      for (let i = 0, n = 2 + ((r() * 4) | 0); i < n; i++) {
        const a = r() * TAU, d = r() * 0.16, age = 0.4 + r() * 0.6, h = 0.035 + 0.06 * age, w = 0.016 + 0.034 * age, c = [Math.cos(a) * d, 0, Math.sin(a) * d], t = [c[0] + (r() - 0.5) * 0.015, h, c[2] + (r() - 0.5) * 0.015];
        paint(b, '#c9b591', STONE, 0); b.tube([[c[0], -0.02, c[2]], V.lerp(c, t, 0.5), t], [0.013 * age + 0.006, 0.009 * age + 0.005, 0.008 * age + 0.004], { sides: lite ? 5 : 9, grain: 'v' });
        paint(b, '#b9a373', STONE, 0); b.blob([t[0], h - 0.001, t[2]], [w * 0.94, w * 0.16, w * 0.94], { rows: 3, sides: lite ? 7 : 14, lump: 0.05, seed: i });
        paint(b, cap, HEART, 0); b.blob([t[0], h + w * 0.16, t[2]], [w, w * (0.62 - age * 0.22), w], { rows: lite ? 4 : 8, sides: lite ? 7 : 15, lump: 0.08, seed: i + 3 });
      }
    },
    /* where wood is split: pale chips and bark */
    chips(b, r, lite) {
      for (let i = 0, n = lite ? 12 : 42; i < n; i++) { const a = r() * TAU, d = Math.pow(r(), 0.7) * 0.6, y = r() * TAU, L = 0.02 + r() * r() * 0.08, w = 0.008 + r() * 0.02, c = [Math.cos(a) * d, 0.006 + r() * 0.015, Math.sin(a) * d]; paint(b, r() < 0.3 ? '#5b4635' : ['#b3925f', '#9c7d52', '#c0a273', '#8d7656'][(r() * 4) | 0], DRY, 0); ribbon(b, [c, V.add(c, [Math.cos(y) * L, (r() - 0.5) * 0.02, Math.sin(y) * L])], [w, w * 0.6], { yaw: y + 1.57 }); }
    },
    /* what the cattle leave on the way home */
    dung(b, r, lite) { const R = 0.1 + r() * 0.05; for (let i = 0; i < 3; i++) { paint(b, ['#2c2517', '#332b1b', '#272014'][i], STONE, 0); b.blob([(r() - 0.5) * 0.05, 0.008 + i * 0.011, (r() - 0.5) * 0.05], [R * (1 - i * 0.28), 0.015, R * (0.9 - i * 0.26)], { rows: lite ? 3 : 5, sides: lite ? 7 : 13, lump: 0.14, seed: r() * 40 }); } },
    /* spruce cones where the squirrel sat, whole ones and gnawed spindles in their chips */
    cones(b, r, lite) {
      for (let i = 0; i < (lite ? 3 : 6); i++) {
        const a = r() * TAU, d = Math.sqrt(r()) * 0.34, y = r() * TAU, l = 0.034 + r() * 0.022, c = [Math.cos(a) * d, 0.013, Math.sin(a) * d], u = [Math.cos(y), 0, Math.sin(y)];
        paint(b, r() > 0.3 ? '#54463a' : '#665646', BARK, 0); b.tube([V.sub(c, V.scale(u, l)), V.sub(c, V.scale(u, l * 0.4)), V.add(c, V.scale(u, l * 0.4)), V.add(c, V.scale(u, l))], [0.005, 0.0155, 0.0135, 0.003], { sides: lite ? 4 : 7, grain: 'v' });
        if (!lite) for (let k = 0; k < 34; k++) { const t = r() * 1.7 - 0.85, q = r() * TAU, R = 0.016 * Math.sqrt(Math.max(0.1, 1 - t * t)), side = [-u[2], 0, u[0]]; speck(b, V.add(V.add(c, V.scale(u, t * l)), [side[0] * Math.cos(q) * R, Math.sin(q) * R, side[2] * Math.cos(q) * R]), 0.0075, r() > 0.5 ? '#5e4e40' : '#43362c', BARK, r); }
      }
    },
    /* bilberry: knee-deep bushes of small stiff leaves on green, angled twigs */
    bilberry(b, r, lite) {
      const n = lite ? 44 : 190, tufts = []; for (let i = 0; i < 9; i++) { const a = r() * TAU, d = Math.sqrt(r()) * 0.2; tufts.push([Math.cos(a) * d, 0.1 + r() * 0.12, Math.sin(a) * d]); }
      if (!lite) for (const t of tufts) stalk(b, [t[0] * 0.5, -0.01, t[2] * 0.5], t, 0.0035, '#55612a', 2);
      for (let i = 0; i < n; i++) {
        const t = tufts[i % 9], q = Math.cbrt(r()), a = r() * TAU, e = Math.acos(r() * 1.5 - 0.5), R = 0.085, red = r(), c = [t[0] + Math.cos(a) * Math.sin(e) * R * q, Math.max(0.012, t[1] + Math.cos(e) * R * 0.8 * q), t[2] + Math.sin(a) * Math.sin(e) * R * q], k = lite ? 2.1 : 1;
        leafShape(b, c, a + r() - 0.5, r() * 0.5, (0.028 + r() * 0.014) * k, (0.019 + r() * 0.008) * k, 0.4, red > 0.985 ? '#7a4426' : red > 0.6 ? '#4a6a2a' : red > 0.28 ? '#567433' : '#3b5824', { segs: 2, round: true, fold: 0.22, wind: 0.2 });
      }
      if (!lite) for (let i = 0; i < 8; i++) { const t = tufts[i]; paint(b, '#2c3350', HEART, 0); b.blob([t[0] + 0.05, t[1] - 0.01, t[2] + 0.04], 0.0055, { rows: 3, sides: 5 }); }
    },
    /* a spruce that sowed itself: whorls of needled shoots round a thin leader */
    seedling(b, r, lite) {
      const h = 0.45 + r() * 0.5, tiers = lite ? 5 : 10; paint(b, '#5f4c38', STONE, 0); b.tube([[0, -0.03, 0], [0.01, h * 0.6, 0], [0, h, 0.01]], [0.009, 0.005, 0.002], { sides: 4, grain: 'v' });
      for (let k = 0; k < tiers; k++) { const t = k / tiers, y = h * (0.1 + 0.86 * t), L = h * 0.5 * (1.02 - t * 0.86), m = lite ? 5 : 8; for (let i = 0; i < m; i++) { const yaw = (i / m) * TAU + k * 0.7 + r() * 0.3, l = L * (0.8 + r() * 0.3), segs = lite ? 2 : 4, pts = arc([0, y, 0], yaw, 0.25 + t * 0.5, l, 0.5 - r() * 0.5, segs); paint(b, t > 0.7 ? '#4a6420' : r() > 0.5 ? '#2c4418' : '#36501c', FROND, 0.5); ribbon(b, pts, pts.map((_, j) => (j === segs ? 0.008 : 0.036 + 0.012 * r())), { fold: 0.7, sway: pts.map((_, j) => j / segs * 0.3), ao: pts.map((_, j) => 0.45 + 0.55 * j / segs) }); } }
    },
    /* ---- the rank growth of verges, fences and middens ---- */
    /* burdock: leaves like elephants' ears, pale beneath, and the flower stem with its burrs */
    burdock(b, r, lite) {
      const n = lite ? 6 : 9;
      /* the blade: a broad heart on its stalk, hollow along the rib, its rim waved and here and there torn */
      for (let i = 0; i < n; i++) {
        const a = i * 2.4 + r() * 0.5, k = 1 - i / n * 0.5, reach = (0.12 + r() * 0.14) * k + 0.03, h = (0.1 + r() * 0.2) * (0.6 + i / n), at = [Math.cos(a) * reach, h, Math.sin(a) * reach], R = (0.15 + r() * 0.07) * k, tilt = -(0.25 + r() * 0.5);
        stalk(b, [Math.cos(a) * 0.03, -0.02, Math.sin(a) * 0.03], at, 0.011, '#7c6a4e', lite ? 1 : 3);
        const go = [Math.cos(a), 0, Math.sin(a)], fa = V.norm([go[0] * Math.sin(-tilt), Math.cos(tilt), go[2] * Math.sin(-tilt)]), out = V.norm(V.sub(go, V.scale(fa, V.dot(go, fa)))), side = V.cross(fa, out), sides = lite ? 9 : 22, rings = lite ? 1 : 4, w1 = r() * 6, w2 = 4 + Math.floor(r() * 3);
        paint(b, r() > 0.93 ? '#6b6a34' : ['#55703a', '#5f7b42', '#4c6836'][(r() * 3) | 0], KIDNEY, 1);
        const centre = b.vertex(at, fa, 0, 0, 0.55, 0.3); let was = null;
        for (let q = 0; q <= sides; q++) {
          const t = (q / sides * 2 - 1) * 2.94, c = Math.cos(t), sn = Math.sin(t), tear = lite ? 1 : 1 - (r() > 0.86 ? 0.14 * r() : 0), row = [];
          const rim0 = R * (1.02 + 0.34 * c + 0.5 * Math.pow(Math.max(0, c), 9)) * (Math.abs(t) > 2.7 ? 0.72 : 1) * tear;
          for (let g = 1; g <= rings; g++) {
            const u = g / rings, rim = rim0 * u, up_ = R * (0.34 * Math.abs(sn) * u * (1 - 0.6 * u) - 0.62 * u * u * Math.max(0, c) * Math.max(0, c) + 0.13 * Math.sin(t * w2 + w1) * u * u * u);
            const p = V.add(V.add(V.add(at, V.scale(out, c * rim)), V.scale(side, sn * rim)), V.scale(fa, up_)), nn = V.norm(V.add(fa, V.add(V.scale(out, 0.75 * u * Math.max(0, c)), V.scale(side, -0.34 * Math.sign(sn) * (1 - u) + 0.3 * Math.cos(t * w2 + w1) * u))));
            row.push(b.vertex(p, nn, sn * u, c * u, 0.6 + 0.4 * u, 0.3 + 0.25 * u));
          }
          if (was) { b.index(centre, was[0], row[0]); for (let g = 0; g + 1 < rings; g++) { b.index(was[g], was[g + 1], row[g + 1]); b.index(was[g], row[g + 1], row[g]); } }
          was = row;
        }
      }
      const h = 0.7 + r() * 0.6, top = [(r() - 0.5) * 0.2, h, (r() - 0.5) * 0.2]; stalk(b, [0, 0, 0], top, 0.016, '#74583e', lite ? 1 : 4);
      for (let k = 0; k < (lite ? 4 : 9); k++) { const t = 0.5 + r() * 0.5, f = V.scale(top, t), a = r() * TAU, e = V.add(f, [Math.cos(a) * 0.14 * r(), 0.07 + r() * 0.07, Math.sin(a) * 0.14 * r()]); stalk(b, f, e, 0.006, '#74683e', lite ? 1 : 2); if (!lite && k % 2) leafShape(b, f, a + 1, 0.2, 0.13, 0.075, 0.9, '#587534', { segs: 4, round: true }); for (let q = 0; q < (lite ? 1 : 3); q++) { const c = V.add(e, [(r() - 0.5) * 0.045, r() * 0.02, (r() - 0.5) * 0.045]); paint(b, '#6d6a3c', HEART, 1); b.blob(c, 0.014, { rows: lite ? 3 : 4, sides: lite ? 4 : 7, lump: 0.4, seed: k + q }); if (!lite) speck(b, V.add(c, [0, 0.014, 0]), 0.011, '#8d4a7c', PETAL, r); } }
    },
    /* butterbur: along every brook and wet wayside in the hills. Round leaves as big as a hat, each on
       its own hollow stalk, lapping over each other; here and there last spring's flower stem, gone to down */
    butterbur(b, r, lite) {
      const n = lite ? 6 : 9;
      for (let i = 0; i < n; i++) {
        const a = i * 2.4 + r() * 0.8, k = Math.sqrt((i + 0.6) / n), foot = [Math.cos(a) * 0.1 * k, -0.02, Math.sin(a) * 0.1 * k], h = (0.3 + r() * 0.32) * (1.12 - k * 0.45), at = [Math.cos(a) * 0.4 * k, h, Math.sin(a) * 0.4 * k], R = 0.13 + r() * 0.11;
        stalk(b, foot, at, 0.013, r() > 0.5 ? '#7d7048' : '#78593f', lite ? 1 : 3, [Math.cos(a) * 0.05, 0.05, Math.sin(a) * 0.05]);
        /* the blade: a kidney, notched where the stalk joins, hollow in the middle, its rim waved and toothed */
        const tilt = 0.22 + r() * 0.42, lean = [Math.cos(a) * Math.sin(tilt), Math.cos(tilt), Math.sin(a) * Math.sin(tilt)], f = frame(lean), out = V.norm(V.sub([Math.cos(a), 0, Math.sin(a)], V.scale(f.a, V.dot([Math.cos(a), 0, Math.sin(a)], f.a)))), side = V.cross(f.a, out), sides = lite ? 8 : 18, rings = lite ? 1 : 3, w1 = r() * 6, w2 = 3 + Math.floor(r() * 3);
        paint(b, r() > 0.97 ? '#66703a' : ['#55723a', '#5f7d45', '#4d6b38', '#678548'][(r() * 4) | 0], KIDNEY, 1);
        const centre = b.vertex(at, f.a, 0, 0, 0.6, 0.35); let was = null;
        for (let q = 0; q <= sides; q++) {
          const t = (q / sides * 2 - 1) * 2.86, row = [];
          for (let g = 1; g <= rings; g++) {
            const u = g / rings, rim = R * (0.94 + 0.16 * Math.cos(t) + (lite ? 0 : 0.035 * (q % 2 ? 1 : -1) * u)) * (Math.abs(t) > 2.6 ? 0.82 : 1), dx = Math.cos(t) * rim * u, dy = Math.sin(t) * rim * u, up_ = R * (0.2 * u * u - 0.3 * u * u * u * Math.max(0, Math.cos(t)) + 0.1 * Math.sin(t * w2 + w1) * u * u);
            const p = V.add(V.add(V.add(at, V.scale(out, dx)), V.scale(side, dy)), V.scale(f.a, up_)), nn = V.norm(V.add(f.a, V.add(V.scale(out, -0.3 * u * Math.cos(t)), V.scale(side, -0.3 * u * Math.sin(t) + 0.2 * Math.cos(t * w2 + w1) * u))));
            row.push(b.vertex(p, nn, Math.sin(t) * u, Math.cos(t) * u, 0.62 + 0.38 * u, 0.35 + 0.25 * u));
          }
          if (was) { b.index(centre, was[0], row[0]); for (let g = 0; g + 1 < rings; g++) { b.index(was[g], was[g + 1], row[g + 1]); b.index(was[g], row[g + 1], row[g]); } }
          was = row;
        }
      }
      if (r() > 0.45) for (let s = 0, m = 1 + ((r() * 2.4) | 0); s < m; s++) {
        const h = 0.7 + r() * 0.42, foot = [(r() - 0.5) * 0.24, -0.02, (r() - 0.5) * 0.24], top = [foot[0] + (r() - 0.5) * 0.22, h, foot[2] + (r() - 0.5) * 0.22]; stalk(b, foot, top, 0.012, '#86705a', lite ? 1 : 4);
        for (let k = 0, c = lite ? 10 : 44; k < c; k++) { const t = 0.46 + 0.54 * (k + r()) / c, a = k * 2.4, d = (0.018 + 0.042 * (1 - t)) * (0.6 + r() * 0.6), p = V.lerp(foot, top, t), e = V.add(p, [Math.cos(a) * d, 0.018 + r() * 0.012, Math.sin(a) * d]); if (!lite) tri(b, p, V.add(e, [0.0012, 0, 0]), V.add(e, [-0.0012, 0, 0]), up, 1, 0.8); speck(b, e, lite ? 0.018 : 0.0085 + r() * 0.004, ['#a89c8c', '#98887a', '#b4aa9c', '#8a7466'][(r() * 4) | 0], DRY, r); }
      }
    },
    /* ground elder and the like: the knee-high herb that closes the gap between wood and way,
       every stem holding its three times three leaves flat to the light */
    elder(b, r, lite) {
      for (let s = 0, n = lite ? 7 : 17; s < n; s++) {
        const a = s * 2.4 + r(), d = 0.4 * Math.sqrt((s + 0.4) / n), h = 0.14 + r() * 0.22, foot = [Math.cos(a) * d, -0.01, Math.sin(a) * d], top = [foot[0] + (r() - 0.5) * 0.1, h, foot[2] + (r() - 0.5) * 0.1], yaw = r() * TAU, hex = ['#465f2a', '#3c5526', '#526a31', '#435b30'][(r() * 4) | 0], z = 0.07 + r() * 0.045;
        stalk(b, foot, top, 0.0045, '#6d7a40', 1);
        for (let k = -1; k <= 1; k++) { const y = yaw + k * 1.25, c = V.add(top, [Math.cos(y) * z * 0.5, 0.006, Math.sin(y) * z * 0.5]); if (!lite) stalk(b, top, c, 0.0025, '#6d7a40', 1);
          if (lite) { leafShape(b, top, y, 0.35 - r() * 0.5, z * 1.5, z * 0.85, 0.7, hex, { segs: 2, round: true, fold: 0.5 }); continue; }
          for (let q = -1; q <= 1; q++) leafShape(b, c, y + q * 0.95, 0.14 + r() * 0.16, z * (q ? 0.82 : 1.05), z * 0.5, 0.5 + r() * 0.3, hex, { segs: 4, fold: 0.26, jag: 0.14, wind: 0.35 }); }
      }
    },
    /* cow parsley and wild carrot: a white lace plate on every ray; some already brown and dry */
    umbel(b, r, lite) {
      const dead = r() > 0.62, n = lite ? 2 : 3, stem = dead ? '#665c48' : '#68763a';
      for (let s = 0; s < n; s++) {
        const h = 0.7 + r() * 0.55, foot = [(r() - 0.5) * 0.12, -0.02, (r() - 0.5) * 0.12], top = [foot[0] + (r() - 0.5) * 0.24, h, foot[2] + (r() - 0.5) * 0.24]; stalk(b, foot, top, 0.0085, stem, lite ? 1 : 4, [(r() - 0.5) * 0.1, 0, (r() - 0.5) * 0.1]);
        const heads = [[top, 0.075 + r() * 0.035]]; for (let k = 0; k < (lite ? 1 : 3); k++) { const f = V.lerp(foot, top, 0.5 + k * 0.14), a = r() * TAU, e = V.add(f, [Math.cos(a) * 0.14, 0.2 + r() * 0.1, Math.sin(a) * 0.14]); stalk(b, f, e, 0.005, stem, lite ? 1 : 2); heads.push([e, 0.045 + r() * 0.03]); }
        for (const [c, R] of heads) {
          if (lite) { for (let u = 0; u < 9; u++) { const a = u * 2.4, d = R * Math.sqrt((u + 0.5) / 9); speck(b, V.add(c, [Math.cos(a) * d, 0.035 - d * d * 2.2, Math.sin(a) * d]), dead ? 0.011 : 0.0145, dead ? (u % 2 ? '#6d5734' : '#8c744a') : u % 4 ? '#dddbca' : '#bfc19f', dead ? DRY : PETAL, r); } continue; }
          for (let u = 0; u < 15; u++) { const a = u * 2.4, d = R * Math.sqrt((u + 0.5) / 15), e = V.add(c, [Math.cos(a) * d, 0.035 - d * d * 2.2, Math.sin(a) * d]); paint(b, stem, STEM, 1); tri(b, c, V.add(e, [0.0013, 0, 0.001]), V.add(e, [-0.0013, 0, -0.001]), up, 1, 0.8); for (let f = 0; f < 5; f++) speck(b, V.add(e, [(r() - 0.5) * 0.02, r() * 0.004, (r() - 0.5) * 0.02]), dead ? 0.0044 : 0.0062, dead ? (f % 2 ? '#6d5734' : '#8c744a') : f % 4 ? '#dddbca' : '#bfc19f', dead ? DRY : PETAL, r); }
        }
        if (!dead || s === 0) for (let i = 0; i < (lite ? 2 : 5); i++) { const yaw = r() * TAU, t = r() * 0.5, L = 0.17 + r() * 0.14, segs = lite ? 2 : 5, pts = arc(V.lerp(foot, top, t), yaw, 0.6 + r() * 0.3, L, 1.0, segs); paint(b, dead ? '#665e42' : '#4f6b26', FROND, 1); ribbon(b, pts, pts.map((_, j) => (j === segs ? 0.01 : L * 0.55 * Math.sin(Math.PI * (0.22 + 0.7 * j / segs)))), { fold: 0.12, sway: pts.map((_, j) => t + 0.4 * j / segs), ao: pts.map(() => 0.85) }); }
      }
    },
    /* thistles: grey, winged and spined, purple brushes on top and one gone to down */
    thistle(b, r, lite) {
      const green = ['#4f7230', '#5c7f3a', '#456628'];
      /* the rosette of the first year, pressed half to the ground */
      for (let i = 0, n = lite ? 4 : 8; i < n; i++) { const a = i / n * TAU + r() * 0.4; leafShape(b, [Math.cos(a) * 0.02, 0.02, Math.sin(a) * 0.02], a, 0.35 + r() * 0.35, 0.20 + r() * 0.10, 0.075, 0.75, green[(r() * 3) | 0], { segs: lite ? 3 : 8, jag: 0.66, fold: 0.42, wind: 0.12, low: true }); }
      for (let s = 0; s < (lite ? 2 : 3); s++) {
        const h = 0.6 + r() * 0.45, foot = [(r() - 0.5) * 0.10, -0.02, (r() - 0.5) * 0.10], top = [foot[0] + (r() - 0.5) * 0.16, h, foot[2] + (r() - 0.5) * 0.16]; stalk(b, foot, top, 0.0095, '#5f7040', lite ? 1 : 4);
        for (let i = 0, n = lite ? 5 : 17; i < n; i++) { const t = 0.06 + 0.84 * i / n, k = 1.12 - t * 0.82; leafShape(b, V.lerp(foot, top, t), i * 2.4 + r() * 0.5, 0.75 - t * 0.2 + r() * 0.3, 0.17 * k, 0.062 * k, 1.0 + r() * 0.4, green[(r() * 3) | 0], { segs: lite ? 3 : 8, jag: 0.66, fold: 0.45, wind: 0.2 }); }
        const heads = lite ? 3 : 3 + ((r() * 3) | 0);
        for (let k = 0; k < heads; k++) {
          const a = r() * TAU, out = k ? 0.04 + r() * 0.06 : 0, c = k ? V.add(top, [Math.cos(a) * out, -0.09 + r() * 0.11, Math.sin(a) * out]) : V.add(top, [0, 0.01, 0]), ax = V.norm([Math.cos(a) * (k ? 0.4 : 0.1), 1, Math.sin(a) * (k ? 0.4 : 0.1)]), f = frame(ax), R = 0.0115 * (0.85 + r() * 0.35), bud = k > 1 && r() > 0.5;
          if (k) stalk(b, V.lerp(foot, top, 0.8 + r() * 0.08), c, 0.0042, '#66784a', 2);
          paint(b, '#4c5c34', HEART, 1); b.blob(c, [R, R * 1.25, R], { rows: lite ? 3 : 7, sides: lite ? 5 : 10, lump: 0.05, seed: k });
          if (lite) { disc(b, V.add(c, V.scale(ax, R * 1.1)), ax, R * 1.5, R * 1.3, 5, '#7c4674', PETAL); continue; }
          /* the cup: scale over scale, each ending in a thorn */
          for (let q = 0; q < 46; q++) { const g = q * 2.39996, v = -0.75 + 1.65 * q / 46, m = Math.sqrt(Math.max(0.05, 1 - v * v * 0.8)) * R, o_ = V.add(c, around(f, g, m * 0.96, v * R * 1.2)), tip = V.add(c, around(f, g, m * 1.28 + R * 0.12, (v + 0.52) * R * 1.2)), sd = V.scale(V.cross(ax, around(f, g, 1, 0)), R * 0.2); paint(b, q % 3 ? '#54663c' : '#6b6a44', STEM, 1); tri(b, tip, V.sub(o_, sd), V.add(o_, sd), V.norm(around(f, g, 1, 0.3)), 1, 0.9); }
          /* the brush: scores of thin florets, upright within, spread at the rim */
          const many = bud ? 26 : 74; for (let q = 0; q < many; q++) { const g = q * 2.39996, d = Math.sqrt((q + 0.5) / many), l = (bud ? 0.010 : 0.019) * (0.85 + r() * 0.3) * (1.06 - 0.2 * d), from = V.add(c, around(f, g, d * R * 0.62, R * 0.95)), to = V.add(c, around(f, g, d * R * (bud ? 0.8 : 1.95), R * 0.95 + l)), sd = V.scale(V.cross(ax, around(f, g, 1, 0)), 0.00075); paint(b, ['#84447c', '#944f8b', '#6f3869', '#a3669a'][(r() * 4) | 0], PETAL, 1); const nn = V.norm(V.add(ax, around(f, g, 0.7, 0))), e = b.vertex(V.sub(from, sd), nn, -1, 0, 0.6, 1); b.vertex(V.add(from, sd), nn, 1, 0, 0.6, 1); b.vertex(V.add(to, sd), nn, 1, 1, 1, 1); b.vertex(V.sub(to, sd), nn, -1, 1, 1, 1); b.index(e, e + 1, e + 2).index(e, e + 2, e + 3); }
        }
      }
    },
    /* mugwort: a head-high sheaf of reddish stems, small grey-green leaves all the way up */
    mugwort(b, r, lite) {
      for (let s = 0; s < (lite ? 5 : 8); s++) {
        const a = r() * TAU, d = r() * 0.14, h = 0.75 + r() * 0.6, foot = [Math.cos(a) * d, -0.02, Math.sin(a) * d], top = [Math.cos(a) * (d + 0.22 * r()), h, Math.sin(a) * (d + 0.22 * r())]; stalk(b, foot, top, 0.006, r() > 0.4 ? '#4c4a34' : '#50582f', lite ? 1 : 3);
        for (let i = 0; i < (lite ? 11 : 40); i++) { const t = 0.12 + 0.88 * Math.pow(r(), 0.8), l = (0.085 * (1.1 - t * 0.75)) * (lite ? 1.5 : 1); leafShape(b, V.lerp(foot, top, t), r() * TAU, 0.4 + r() * 0.7, l, l * (lite ? 0.36 : 0.26), 0.8, r() > 0.8 ? '#74814f' : r() > 0.4 ? '#4e6630' : '#5c733a', { segs: lite ? 2 : 4, jag: lite ? 0 : 0.55, fold: 0.15, wind: 0.3 }); }
        for (let k = 0; k < (lite ? 4 : 18); k++) { const t = 0.72 + r() * 0.3; speck(b, V.add(V.lerp(foot, top, t), [(r() - 0.5) * 0.06, r() * 0.02, (r() - 0.5) * 0.06]), lite ? 0.016 : 0.008, r() > 0.5 ? '#8a7f55' : '#7a6a48', DRY, r); }
      }
    },
    /* an old tussock: last year's straw hanging round this year's blades, seed heads above */
    tussock(b, r, lite) {
      const n = lite ? 34 : 120;
      for (let i = 0; i < n; i++) {
        const a = r() * TAU, d = Math.sqrt(r()) * 0.13, old = r() > 0.6, L = old ? 0.25 + r() * 0.3 : 0.35 + r() * 0.42, segs = lite ? 2 : 4; paint(b, old ? (r() > 0.5 ? '#a08a56' : '#8a754a') : r() > 0.5 ? '#566e2a' : '#677c34', LEAF, 1);
        const pts = arc([Math.cos(a) * d, -0.02, Math.sin(a) * d], a + (r() - 0.5) * 0.9, (old ? 0.5 : 0.95) + r() * 0.55, L, (old ? 1.2 : 0.9) + r() * 1.4, segs); ribbon(b, pts, pts.map((_, k) => (k === segs ? 0 : (lite ? 0.014 : 0.0065) * (1 - k / segs * 0.4))), { yaw: a + 1.57, sway: pts.map((_, k) => k / segs * 0.8), ao: pts.map((_, k) => 0.26 + 0.74 * Math.sqrt(k / segs)) });
      }
      for (let s = 0; s < (lite ? 5 : 12); s++) { const a = r() * TAU, h = 0.6 + r() * 0.4, top = [Math.cos(a) * 0.26 * r(), h, Math.sin(a) * 0.26 * r()]; stalk(b, [top[0] * 0.3, 0, top[2] * 0.3], top, 0.0028, '#a8935c', lite ? 1 : 3); for (let k = 0; k < (lite ? 2 : 9); k++) { const t = r(), c = V.add(top, [(r() - 0.5) * 0.02 * (1.4 - t), -0.1 + t * 0.12, (r() - 0.5) * 0.02 * (1.4 - t)]); speck(b, c, lite ? 0.013 : 0.0075, r() > 0.5 ? '#a78f5e' : '#8f7850', DRY, r); } }
    },
    /* ---- what climbs. Flat against z = 0, growing up and out along +z ---- */
    ivy(b, r, lite) { climber(b, r, lite, { W: 0.9, H: 2.6, stems: 8, per: 190, size: 0.084, hue: ['#2b4319', '#36521f', '#425f27', '#253a17', '#4f6d2d'], wood: '#5b4a38', thick: 0.011, hug: 0.07 }); },
    vine(b, r, lite) { climber(b, r, lite, { W: 1.1, H: 2.2, stems: 5, per: 330, size: 0.082, hue: ['#40591f', '#4c6926', '#57742c', '#374f1c', '#62702c'], wood: '#6b5540', thick: 0.026, hug: 0.13 }); },
    /* bindweed and bramble hanging over a fence from both sides */
    creeper(b, r, lite) {
      const n = lite ? 150 : 1050, humps = [0, 1, 2, 3].map(() => [r() * 2.2 - 1.1, 0.25 + r() * 0.35, 0.55 + r() * 0.6]);
      for (let i = 0; i < n; i++) {
        const h = humps[i % 4], x = h[0] + (r() + r() - 1) * h[1] * 1.5, top = h[2] * Math.exp(-Math.pow((x - h[0]) / (h[1] * 1.5), 2) * 1.2), y = top * Math.pow(r(), 0.6), sd = r() > 0.5 ? 1 : -1, size = (0.045 + r() * 0.035) * (lite ? 2.3 : 1);
        leafShape(b, [x, 0.04 + y, sd * (0.05 + r() * 0.15 * (1.2 - y))], sd * Math.PI / 2 + (r() - 0.5) * 2.2, 0.3 - r() * 1.2, size, size * 0.72, 0.5, ['#3e5c22', '#4d6f2a', '#587436', '#33501c', '#5c6a30'][(r() * 5) | 0], { segs: lite ? 2 : 3, round: r() > 0.5, fold: 0.25, wind: 0.2 });
      }
      for (let k = 0; k < (lite ? 2 : 6); k++) { const h = humps[k % 4], x0 = h[0] + (r() - 0.5) * 0.4, x1 = x0 + (r() - 0.5) * 1.2; paint(b, '#6e5a3e', STONE, 0); b.tube([[x0, -0.05, 0.1], [(x0 + x1) / 2, h[2] * 0.9, (r() - 0.5) * 0.2], [x1, h[2] * (0.4 + r() * 0.5), (r() - 0.5) * 0.4]], 0.005, { sides: 4, grain: 'v' }); }
      if (!lite) for (let k = 0; k < 9; k++) { const h = humps[k % 4], x = h[0] + (r() - 0.5) * h[1], sd = r() > 0.5 ? 1 : -1; corolla(b, [x, h[2] * (0.4 + r() * 0.5), sd * 0.2], [(r() - 0.5), 0.4, sd], 5, 0.026, 0.028, 0.35, '#ded9d0', { broad: true }); }
    },
    /* ---- the garden ---- */
    cabbage(b, r, lite) {
      paint(b, '#6f8258', LEAF, 0);
      b.blob([0, 0.12, 0], [0.095, 0.092, 0.095], { rows: lite ? 4 : 7, sides: lite ? 6 : 10, lump: 0.22, seed: (r() * 20) | 0 });
      const n = lite ? 6 : 11;
      for (let i = 0; i < n; i++) {
        const outer = i / n;
        leafShape(b, [0, 0.025 + (1 - outer) * 0.04, 0], i * 2.39996, 0.15 + (1 - outer) * 1.0, 0.17 + outer * 0.09, 0.16 + outer * 0.05, 0.1 - (1 - outer) * 1.5 + (r() - 0.5) * 0.3, outer > 0.55 ? '#3d5530' : '#536c40', { segs: lite ? 2 : 5, round: true, fold: 0.42, wind: 0.08, jag: lite ? 0 : 0.1 });
      }
    },
    onion(b, r, lite) {
      for (let i = 0; i < (lite ? 6 : 12); i++) {
        const L = 0.2 + r() * 0.24, a = r() * TAU;
        paint(b, r() > 0.86 ? '#9a8c42' : r() > 0.5 ? '#587244' : '#6a844c', LEAF, 1);
        const pts = arc([(r() - 0.5) * 0.05, -0.01, (r() - 0.5) * 0.05], a, 1.05 + r() * 0.45, L, r() * r() * 2.0, lite ? 2 : 4);
        ribbon(b, pts, pts.map((_, k) => (k === pts.length - 1 ? 0 : 0.016 * (1 - k / pts.length * 0.45))), { fold: 0.8, yaw: a + 1.57, sway: pts.map((_, k) => k / (pts.length - 1) * 0.4), ao: pts.map((_, k) => 0.45 + 0.55 * k / (pts.length - 1)) });
      }
    },
    herb(b, r, lite) {
      const hex = r() > 0.5 ? '#43601c' : '#546a22';
      for (let i = 0; i < (lite ? 12 : 30); i++) {
        const a = r() * TAU, d = r() * 0.13;
        leafShape(b, [Math.cos(a) * d, 0.02 + r() * 0.19, Math.sin(a) * d], a, 0.15 + r() * 0.9, 0.055 + r() * 0.05, 0.032 + r() * 0.02, 0.8, hex, { segs: lite ? 2 : 3, round: r() > 0.5, wind: 0.35 });
      }
    },
    /* beans climbing a hazel rod */
    beans(b, r, lite) {
      paint(b, '#6b5236', STONE, 0);
      b.tube([[0, -0.1, 0], [0.02, 0.8, 0.015], [-0.01, 1.62, 0]], [0.016, 0.014, 0.009], { sides: 5, grain: 'v' });
      for (let i = 0; i < (lite ? 24 : 70); i++) {
        const t = r(), y = 0.08 + t * 1.38, a = t * 17 + r() * 1.4, d = 0.02 + r() * 0.08 * (1.15 - t * 0.6);
        leafShape(b, [Math.cos(a) * d, y, Math.sin(a) * d], a, -0.15 + r() * 0.5, 0.062 + r() * 0.035, 0.05, 0.9, r() > 0.5 ? '#486c1c' : '#577b22', { segs: 2, round: true, fold: 0.25, wind: 0.2 });
      }
      if (!lite) for (let i = 0; i < 5; i++) { const t = r(); corolla(b, [(r() - 0.5) * 0.14, 0.4 + t * 0.9, (r() - 0.5) * 0.14], [r() - 0.5, 0.3, r() - 0.5], 3, 0.015, 0.012, 0.4, '#b23418', {}); }
    },
  };
  /* kind: reach = drawn to this distance; lod = the full version within this; sway in metres;
     variants = how many different plants of the kind are built */
  const KINDS = {
    daisy: { reach: 71, lod: 11, sway: 1, variants: 2 },
    cornflower: { reach: 66, lod: 11, sway: 1, variants: 1 },
    poppy: { reach: 73, lod: 11, sway: 1, variants: 1 },
    buttercup: { reach: 66, lod: 10, sway: 1, variants: 2 },
    spike: { reach: 69, lod: 11, sway: 0.9, variants: 1 },
    yarrow: { reach: 69, lod: 11, sway: 0.9, variants: 1 },
    clover: { reach: 28, lod: 9, sway: 0.2, variants: 1 },
    dandelion: { reach: 32, lod: 9, sway: 0.4, variants: 1 },
    rosette: { reach: 37, lod: 10, sway: 0.3, variants: 2 },
    dock: { reach: 79, lod: 15, sway: 1, variants: 1 },
    nettle: { reach: 75, lod: 14, sway: 0.5, variants: 2 },
    fern: { reach: 84, lod: 14, sway: 0.4, variants: 2 },
    reed: { reach: 103, lod: 20, sway: 1.4, variants: 2 },
    sedge: { reach: 79, lod: 14, sway: 0.7, variants: 2 },
    cabbage: { reach: 75, lod: 15, sway: 0.06, variants: 1 },
    onion: { reach: 56, lod: 12, sway: 0.25, variants: 1 },
    herb: { reach: 56, lod: 12, sway: 0.2, variants: 1 },
    beans: { reach: 112, lod: 19, sway: 0.15, variants: 1 },
    lilypad: { reach: 84, lod: 15, sway: 0, variants: 2 },
    mossCushion: { reach: 37, lod: 7, sway: 0, variants: 2 },
    leaves: { reach: 28, lod: 6, sway: 0, variants: 3 },
    twigs: { reach: 32, lod: 7, sway: 0, variants: 3 },
    limb: { reach: 71, lod: 12, sway: 0, variants: 3 },
    gravel: { reach: 22, lod: 6, sway: 0, variants: 4 },
    cobble: { reach: 52, lod: 9, sway: 0, variants: 5 },
    stones: { reach: 56, lod: 9, sway: 0, variants: 5 },
    straw: { reach: 24, lod: 6, sway: 0, variants: 3, lie: true },
    stubble: { reach: 96, lod: 15, sway: 0, variants: 6, lie: true },
    molehill: { reach: 66, lod: 10, sway: 0, variants: 4 },
    mushrooms: { reach: 19, lod: 6, sway: 0, variants: 6 },
    chips: { reach: 22, lod: 6, sway: 0, variants: 3 },
    dung: { reach: 37, lod: 9, sway: 0, variants: 2 },
    cones: { reach: 15, lod: 6, sway: 0, variants: 2 },
    bilberry: { reach: 56, lod: 9, sway: 0.2, variants: 2 },
    seedling: { reach: 89, lod: 14, sway: 0.2, variants: 3 },
    burdock: { reach: 103, lod: 15, sway: 0.35, variants: 3 },
    butterbur: { reach: 122, lod: 14, sway: 0.4, variants: 4 },
    elder: { reach: 75, lod: 9, sway: 0.5, variants: 3 },
    umbel: { reach: 89, lod: 12, sway: 1, variants: 4 },
    thistle: { reach: 79, lod: 12, sway: 0.5, variants: 2 },
    mugwort: { reach: 103, lod: 15, sway: 0.9, variants: 2 },
    tussock: { reach: 75, lod: 12, sway: 0.9, variants: 3 },
    ivy: { reach: 178, lod: 14, sway: 0.12, variants: 3 },
    vine: { reach: 178, lod: 14, sway: 0.2, variants: 3 },
    creeper: { reach: 122, lod: 14, sway: 0.3, variants: 3 },
  };
  /* plants grown with the same generator as the trees (assets/flora.bin, tools/plants): a real
     model close by, upright pictures of that model further off */
  const grown = (reach, lod, sway, variants) => ({ reach, lod, sway, variants, grown: true });
  Object.assign(KINDS, {
    ladyfern: grown(85, 8, 0.32, 3), hardfern: grown(60, 6, 0.2, 2), bilber: grown(80, 13, 0.16, 3), thicket: grown(95, 18, 0.25, 2),
    bramble: grown(90, 16, 0.25, 2), sapling: grown(95, 9, 0.4, 2), anemone: grown(30, 5, 0.2, 2), ramsons: grown(38, 5, 0.2, 2), cabbages: grown(85, 9, 0.05, 2),
    kohlrabi: grown(70, 8, 0.16, 1), beets: grown(70, 8, 0.16, 1), lettuce: grown(60, 7, 0.06, 1), carrots: grown(65, 7, 0.24, 1), onions: grown(65, 8, 0.2, 1), leeks: grown(70, 8, 0.12, 1),
    peas: grown(95, 9, 0.2, 1), broadbeans: grown(90, 9, 0.2, 1), tomatoes: grown(95, 10, 0.14, 2), cucumbers: grown(80, 8, 0.1, 1), pumpkins: grown(90, 10, 0.08, 1), strawberries: grown(45, 6, 0.12, 1), radishes: grown(50, 6, 0.16, 1),
  });
  /* the wood's own plants are modelled in 26b */
  const WOOD = SK.woodPlants({ V, K: { BARK, KIDNEY, STEM, LEAF, PETAL, STONE, HEART, DRY, MOSS, DRYHEAP }, paint, ribbon, arc, stalk, leafShape, corolla, speck, tri, dirOf }); Object.assign(SPECIES, WOOD.species); Object.assign(KINDS, WOOD.kinds);
  const HOME = SK.homePlants({ V, K: { STEM, LEAF, PETAL, GRIT, DRY, DRYHEAP }, paint, ribbon, stalk, leafShape, corolla, disc, speck }); Object.assign(SPECIES, HOME.species); Object.assign(KINDS, HOME.kinds);
  const NAMES = Object.keys(KINDS);
  const FLOWERS = ['daisy', 'cornflower', 'poppy', 'buttercup', 'spike', 'yarrow', 'clover', 'dandelion'];

  /* ================= shaders ================= */
  const VS = (G) => `
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec4 aNormal;
layout(location = 2) in vec2 aUv;
layout(location = 3) in vec4 aColor;
layout(location = 4) in vec4 aParams;
layout(location = 5) in vec4 aI0;      /* where, and which way turned */
layout(location = 6) in vec4 aI1;      /* size, its place in the thinning order, colour drift, sunk by */
uniform mat4 uViewProj;
uniform vec3 uCamPos;
uniform float uTime;
uniform vec3 uWind;
uniform float uReach, uSway, uLod, uLevel, uTall, uLie;      /* uTall: how deep the shade among its own stems goes; uLie 1: it spreads over the ground and follows it */      /* where the fine shape hands over to the light one, and which of them this is (2: the sun's) */
${SK.GLSL_MOVED_VS}
${G.GLSL}
out vec3 vPos; out vec3 vNormal; out vec2 vUv; out vec3 vColor; out float vAo; flat out int vKind; flat out float vLayer; flat out vec2 vTurn; flat out vec2 vShare;
void main(){
  vLayer = floor(aParams.z * 255.0 + 0.5); vTurn = vec2(cos(aI0.w), sin(aI0.w));
  float d = distance(uCamPos, aI0.xyz);
  /* they dissolve one by one before the reach, each at its own distance, never changing size */
  float end = uReach * (0.66 + 0.34 * aI1.y);
  float here = 1.0 - smoothstep(end * 0.9, end, d), fine = uLod * (0.9 + 0.35 * fract(aI1.y * 7.13)), far_ = smoothstep(fine * 0.94, fine * 1.06, d);
  vShare = uLevel > 1.5 ? vec2(0.0, 2.0) : uLevel < 0.5 ? vec2(far_ <= 0.001 ? 0.0 : far_, 2.0) : vec2(0.0, min(far_, here) >= 0.999 ? 2.0 : min(far_, here));
  if (here <= 0.0 || vShare.x >= 0.999 || vShare.y <= 0.001) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); vPos = vec3(0.0); vNormal = vec3(0.0, 1.0, 0.0); vUv = vec2(0.0); vColor = vec3(0.0); vAo = 0.0; vKind = 0; return; }
  float cs = cos(aI0.w), sn = sin(aI0.w);
  mat3 turn = mat3(cs, 0.0, -sn, 0.0, 1.0, 0.0, sn, 0.0, cs);
  vec3 p = turn * aPos * aI1.x;
  int kind = int(aParams.x * 255.0 + 0.5);
  float w = aParams.y * uSway;
  vec3 drift = vec3(0.0); vMoved = vec2(0.0);
  if (w > 0.0) {
    vec2 windDir = normalize(uWind.xy + vec2(1e-4));
    float gust = g_gust(aI0.xz, uTime);
    float shake = sin(uTime * (2.1 + aI1.y) + aI1.y * 43.0 + p.x * 9.0);
    vec2 bend = windDir * (gust * 0.07 + shake * 0.014 * (0.4 + gust)) * w * uWind.z + vec2(-windDir.y, windDir.x) * sin(uTime * 1.4 + aI1.y * 17.0 + p.z * 7.0) * 0.008 * w;
    if (uStep > 0.0) { float back = uTime - uStep, g2 = g_gust(aI0.xz, back), s2 = sin(back * (2.1 + aI1.y) + aI1.y * 43.0 + p.x * 9.0); drift.xz = bend - (windDir * (g2 * 0.07 + s2 * 0.014 * (0.4 + g2)) * w * uWind.z + vec2(-windDir.y, windDir.x) * sin(back * 1.4 + aI1.y * 17.0 + p.z * 7.0) * 0.008 * w); }
    p.xz += bend; p.y -= dot(bend, bend) * 1.6;
    if (kind == 1 || kind == 2 || kind == 7 || kind == 12) p.y += sin(uTime * 5.1 + p.x * 31.0 + p.z * 27.0 + aI1.y * 9.0) * 0.0035 * w * (0.3 + gust);
  }
  if (uLie > 0.5) { vec2 g_; p.y += g_height(aI0.xz + p.xz, g_) - g_height(aI0.xz, g_); }
  p.y -= aI1.w;
  /* the fine lie of the ground carries it, unless it grows on a log, a wall or a stone */
  { vec2 g_; float on_ = g_height(aI0.xz, g_), f_ = g_fine(aI0.xz).r; if (abs(aI0.y - on_ + f_) < 0.05) p.y += f_; }
  vec3 world = aI0.xyz + p; if (w > 0.0) sk_moved(world, world - drift);
  vec3 col = pow(max(aColor.rgb * 2.0, 0.0), vec3(2.2));
  if (kind == 0 || kind == 1 || kind == 7 || kind == 12) col *= mix(vec3(0.82, 0.92, 0.96), vec3(1.24, 1.1, 0.78), aI1.z) * (0.88 + 0.24 * fract(aI1.z * 7.7));
  else if (kind == 9 || kind == 10) col *= mix(vec3(0.88, 0.95, 0.95), vec3(1.14, 1.04, 0.86), aI1.z) * (0.86 + 0.28 * fract(aI1.z * 7.7));
  else if (kind == 3 || kind == 8) col *= mix(vec3(0.82, 0.84, 0.88), vec3(1.16, 1.06, 0.9), aI1.z);
  else col *= 0.88 + 0.24 * aI1.z;
  /* Not all that grows in a wood is well: some of it starved, some was bitten by frost or went to seed. One plant in nine has gone yellow, one in sixteen is brown and dry, and they stand thicker where it is dark */
  if (col.g > col.r * 1.04 && g_B(aI0.xz).g > 0.15) { float ill_ = fract(aI1.z * 23.7 + aI1.y * 5.1), dark_ = 1.0 - g_W(aI0.xz).w, l_ = dot(col, vec3(0.3, 0.6, 0.1)); float dry_ = 0.045 + 0.05 * dark_, pale_ = dry_ + 0.09 + 0.07 * dark_;
    /* never the whole of it at once: it begins in some of its leaves, and the colour is that of straw and leaf mould, not of a flower */
    vec3 q_ = aPos * aI1.x * 17.0 + aI1.y * 40.0; float some_ = smoothstep(-0.35, 0.45, sin(q_.x + 1.7 * sin(q_.y * 0.8)) * sin(q_.z + 1.3 * sin(q_.x * 0.7)) + (fract(ill_ * 97.0) - 0.4) * 0.9);
    if (ill_ < dry_) col = mix(col, l_ * vec3(1.34, 0.93, 0.56) * 0.86, 0.35 + 0.60 * some_); else if (ill_ < pale_) col = mix(col, l_ * vec3(1.24, 1.02, 0.42), 0.70 * some_); }
  vPos = world;
  vNormal = turn * aNormal.xyz;
  vUv = aUv;
  vColor = col;
  vAo = aColor.a * mix(0.52, 1.0, clamp((dot(aPos, vec3(0.0, 1.0, 0.0)) * aI1.x) / uTall + 0.06, 0.0, 1.0));
  if (kind == 3 || kind == 8 || kind == 11 || kind == 13 || kind == 14) vAo = aColor.a;
  if (kind == 9 || kind == 10) vAo = aColor.a * mix(0.6, 1.0, clamp(p.y / 0.12, 0.0, 1.0));
  vKind = kind;
  gl_Position = uViewProj * vec4(world, 1.0);
}`;
  const FS = (G) => `
${SK.GLSL_DESK}
${SK.GLSL_FRAME}
uniform sampler2D uGN; uniform mediump sampler2DArray uAlbedo;
uniform float uTaps;
in vec2 vMoved;
${SK.GLSL_PLATES_LIVE}
${SK.GLSL_GREENS}
in vec3 vPos; in vec3 vNormal; in vec2 vUv; in vec3 vColor; in float vAo; flat in int vKind; flat in float vLayer; flat in vec2 vTurn; flat in vec2 vShare;
${SK.GLSL_SHARE}
uniform mediump sampler2DArray uFloraC, uFloraN;
uniform float uLeafLayers;
vec2 fl_net(vec2 q){ vec2 i = floor(q), f = q - i; float a = 9.0, b = 9.0, who = 0.0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 o = vec2(float(x), float(y)), c = i + o, h = fract(sin(vec2(dot(c, vec2(127.1, 311.7)), dot(c, vec2(269.5, 183.3)))) * 43758.5453); float d = length(o + 0.15 + 0.7 * h - f); if (d < a) { b = a; a = d; who = h.x; } else if (d < b) b = d; } return vec2(b - a, who); }      /* the meshes between a leaf's finest veins */
float n2(vec2 p){ vec2 i = floor(p), f = p - i; f = f * f * (3.0 - 2.0 * f); return textureLod(uGN, (i + f + 0.5) / 256.0, 0.0).r; }
void main(){
  if (sk_notMine(vShare)) discard;
  vec3 V = normalize(uCamPos - vPos);
  vec3 N = normalize(vNormal);
  if (vKind != 3 && vKind != 8 && vKind != 13 && vKind != 14 && dot(N, V) < 0.0) N = -N;
  vec3 albedo = vColor; float relief = 1.0;
  SKSurface s;
  s.rough = 0.7; s.thin = 0.0;
  if (vKind == 9 || vKind == 10) {
    /* the far pictures: one that is seen from its edge steps aside for the others */
    if (abs(dot(normalize(cross(dFdx(vPos), dFdy(vPos)) + 1e-9), V)) < ((vKind == 10 ? 0.1 : 0.04) + 0.22 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) * smoothstep(4.0, 11.0, distance(vPos, uCamPos))) discard;
    vec4 t = texture(uFloraC, vec3(vUv, vLayer + (vKind == 10 ? uLeafLayers : 0.0)));
    /* seen small, a leaf's cover is averaged away: give it back, so far plants stay full */
    float lod_ = max(0.0, log2(512.0 * max(length(dFdx(vUv)), length(dFdy(vUv))))), a = t.a * (1.0 + 0.22 * lod_);
    if (a < 0.42) discard;
    /* leaf against leaf, as on the trees (tr_relief): small, they would run into one pale sheet */
    vec3 w_ = vec3(0.3, 0.6, 0.1); float by_ = (1.0 - smoothstep(1.7, 3.8, distance(vPos, uCamPos))) * K_leafNear, rel = pow(clamp(dot(t.rgb, w_) / max(dot(textureLod(uFloraC, vec3(vUv, vLayer + (vKind == 10 ? uLeafLayers : 0.0)), 4.5).rgb, w_), 1e-3), 0.3, 2.0), 0.35 + 0.4 * min(lod_, 3.0) + 0.35 * by_);
    relief = min(rel, 1.5); albedo *= t.rgb * relief;
    /* at arm's length the picture has no more to tell: the net of veins is drawn on, and a rim a little darker and drier */
    if (by_ > 0.01) { vec2 q_ = vUv * 512.0, n1_ = fl_net(q_ / 3.4), n2_ = fl_net(q_ / 1.5 + 31.0); float rim_ = smoothstep(0.92, 0.55, textureLod(uFloraC, vec3(vUv, vLayer + (vKind == 10 ? uLeafLayers : 0.0)), 3.0).a); albedo *= mix(1.0, (0.91 + 0.19 * smoothstep(0.20, 0.03, n1_.x) + 0.15 * (n1_.y - 0.5)) * (0.95 + 0.14 * smoothstep(0.22, 0.04, n2_.x)) * (1.0 - 0.18 * rim_), by_); albedo = mix(albedo, albedo * vec3(1.32, 1.0, 0.80), 0.40 * rim_ * by_); }
    if (vKind == 10) { vec3 n = texture(uFloraN, vec3(vUv, vLayer)).xyz * 2.0 - 1.0; N = normalize(mat3(vTurn.x, 0.0, -vTurn.y, 0.0, 1.0, 0.0, vTurn.y, 0.0, vTurn.x) * n + 1e-4); if (dot(N, V) < 0.0) N = normalize(N - V * dot(N, V) * 1.2); }
    s.rough = 0.95; s.thin = 0.5;
  } else if (vKind == 7) {
    /* leaflets stand off the rib in two ranks, leaning to the tip, each toothed in its turn.
       Too small to tell apart they become so much cover out of so much air */
    /* seen small the leaflets run together two and two and four and four, and stay leaflets: never a haze of dots */
    float x = abs(vUv.x), fine_ = fwidth(vUv.y * 24.0 - x * 1.15) * 2.0, pace = 24.0 * exp2(-floor(clamp(log2(max(fine_, 1e-3) / 0.62), 0.0, 2.0) + fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 0.999)), q = vUv.y * pace - x * 1.15 * pace / 24.0 + (vUv.x > 0.0 ? 0.5 : 0.0), f = fract(q), off = abs(f - 0.46) * 2.0;
    float tooth = 0.78 + 0.22 * abs(sin(x * 25.0 + floor(q))), edge = 0.93 * (1.0 - pow(x, 1.7)) * tooth, soft = fine_ * pace / 24.0;
    float blade = mix(step(off, edge), step(fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), edge * 0.95), smoothstep(0.5, 1.3, soft));
    if (x > 0.035 && blade < 0.5) discard;
    float vein = 1.0 - smoothstep(0.0, 0.16, off), near = 1.0 - smoothstep(0.4, 1.1, soft);
    albedo *= (0.84 + 0.2 * vein * near + 0.3 * (1.0 - smoothstep(0.02, 0.07, x))) * (0.8 + 0.4 * n2(floor(vec2(q, vUv.x * 2.0)) + vPos.xz * 3.0)) * (1.0 - 0.22 * near * smoothstep(0.4, 1.0, off / max(edge, 0.05)));
    vec3 T = dFdx(vPos) * dFdy(vUv.y) - dFdy(vPos) * dFdx(vUv.y); T = normalize(T + 1e-7);
    N = normalize(N + T * (f - 0.46) * 0.9 * near);
    s.rough = 0.88; s.thin = 0.46;
  } else if (vKind == 1) {
    /* midrib and side veins */
    float mid = 1.0 - smoothstep(0.02, 0.14, abs(vUv.x));
    float vein = smoothstep(0.72, 1.0, abs(sin((vUv.y * 5.5 - abs(vUv.x) * 1.7) * 3.14159)));
    /* the blade puckers between its veins: dark in the valleys, pale on the ribs, with small
       holes and brown edges where the season has been at it */
    float close_ = 1.0 - smoothstep(0.0012, 0.005, length(fwidth(vPos)));
    float net = n2(vPos.xz * 130.0 + vPos.y * 90.0), puck = cos((vUv.y * 5.5 - abs(vUv.x) * 1.7) * 6.28318);
    albedo *= 1.0 + mid * 0.5 + vein * 0.2 - 0.12 * smoothstep(0.6, 1.0, abs(vUv.x));
    albedo *= (0.82 + 0.34 * n2(vPos.xz * 41.0 + vPos.y * 29.0)) * mix(1.0, 0.84 + 0.3 * net + 0.1 * puck, close_);
    albedo = mix(albedo, vec3(0.1, 0.07, 0.028), 0.55 * smoothstep(0.80, 0.92, n2(vPos.xz * 33.0 + 9.0) + 0.14 * smoothstep(0.7, 1.0, abs(vUv.x))));
    { float px_ = length(fwidth(vPos)), at_ = (1.0 - smoothstep(0.0016, 0.0042, px_)) * K_leafNear;
      if (at_ > 0.0) {
        float ax = abs(vUv.x), sd = vUv.x > 0.0 ? 1.0 : -1.0, who = fract(dot(vColor, vec3(917.3, 613.7, 431.1))), gnaw = n2(vec2(vUv.y * 6.5 + who * 190.0, sd * 4.0 + who * 77.0)), hole = n2(vec2(vUv.y * 9.0 + who * 60.0, vUv.x * 4.0 + who * 31.0)), eats = step(0.55, fract(who * 7.31));
        float bite = ax + 1.5 * (gnaw - 0.66) * eats * step(0.0, gnaw - 0.66) * 2.2, rim_ = max(smoothstep(0.86, 1.0, bite), smoothstep(0.80, 0.86, hole) * eats * step(0.12, ax)); if (at_ > 0.3 && (bite > 1.0 || (eats > 0.5 && hole > 0.875 && ax > 0.12))) discard;
        /* the net: short cross veins from rib to rib, and in every mesh smaller ones */
        float along = vUv.y * 5.5 - ax * 1.7, lane = floor(along * 2.0), wob_ = n2(vPos.xz * 210.0 + vPos.y * 170.0), c1 = abs(fract(ax * 6.5 + lane * 0.37 + wob_ * 0.55) - 0.5), c2 = abs(fract(along * 8.0 + floor(ax * 6.5 + lane * 0.37) * 0.5 + wob_ * 0.6) - 0.5), fine2 = 1.0 - smoothstep(0.0004, 0.0013, px_), net_ = max(smoothstep(0.13, 0.03, c1), 0.7 * smoothstep(0.15, 0.04, c2) * fine2);
        albedo *= mix(1.0, (0.93 + 0.24 * net_) * (0.86 + 0.28 * who), at_);
        albedo = mix(albedo, vec3(0.092, 0.056, 0.024), at_ * 0.72 * rim_ * step(0.3, eats)); albedo = mix(albedo, dot(albedo, vec3(0.3, 0.6, 0.1)) * vec3(1.62, 1.02, 0.30), at_ * 0.55 * step(0.93, fract(who * 13.7)) * smoothstep(0.15, 0.75, n2(vPos.xz * 37.0 + 3.0) * 0.6 + ax * 0.5)); } }
    vec3 Ta = dFdx(vPos) * dFdy(vUv.y) - dFdy(vPos) * dFdx(vUv.y); Ta = normalize(Ta + 1e-7);
    N = normalize(N + Ta * sin((vUv.y * 5.5 - abs(vUv.x) * 1.7) * 6.28318) * 0.28 * close_ + (vec3(net, n2(vPos.zx * 110.0), net) - 0.5) * 0.3 * close_);
    s.rough = 0.86; s.thin = 0.42;
  } else if (vKind == 12) {
    /* butterbur: ribs fan from the stalk and fork before the rim, a net of veins between them,
       the skin puffed up in every mesh, dull and a little downy; slugs have been at it */
    float rad = length(vUv), ang = atan(vUv.x, vUv.y) * 1.75 + (n2(vPos.xz * 21.0) - 0.5) * 0.16, px = length(fwidth(vPos)), close_ = 1.0 - smoothstep(0.0012, 0.005, px), mid_ = 1.0 - smoothstep(0.004, 0.014, px);
    float a1 = abs(fract(ang + 0.5) - 0.5) * rad, a2 = abs(fract(ang * 3.0 + 0.5) - 0.5) / 3.0 * rad, w_ = 0.014 + px * 2.0;
    float main_ = (1.0 - smoothstep(w_, w_ * 2.4, a1)) * smoothstep(1.0, 0.8, rad), fork = (1.0 - smoothstep(w_ * 0.6, w_ * 1.7, a2)) * smoothstep(0.34, 0.5, rad), cross_ = abs(sin(rad * 24.0 + a1 * 34.0 + n2(vPos.xz * 60.0) * 2.0));
    float rib = max(main_, fork * 0.65), net = (1.0 - smoothstep(0.08, 0.3, cross_)) * smoothstep(0.14, 0.3, rad), skin = n2(vPos.xz * 150.0 + vPos.y * 90.0), blot = n2(vPos.xz * 17.0 + vPos.y * 11.0);
    if (mid_ > 0.2 && n2(vPos.xz * 52.0 + 17.0) + 0.1 * smoothstep(0.6, 1.0, rad) > 0.93 && rib < 0.3) discard;
    albedo *= (0.78 + 0.4 * blot) * mix(1.0, 0.86 + 0.28 * skin, close_);
    albedo = mix(albedo, albedo * vec3(1.5, 1.4, 1.5) + 0.012, rib * 0.6 * mid_);
    albedo *= 1.0 - 0.16 * net * close_ * (1.0 - rib);
    albedo = mix(albedo, vec3(0.1, 0.072, 0.03), 0.75 * smoothstep(0.8, 0.95, rad * 0.62 + n2(vPos.xz * 41.0 + 9.0) * 0.5));
    if (!gl_FrontFacing) albedo = mix(albedo, vec3(0.13, 0.15, 0.11), 0.5);      /* grey felt below */
    vec3 Tx = normalize(dFdx(vPos) * dFdy(vUv.y) - dFdy(vPos) * dFdx(vUv.y) + 1e-7), Ty = normalize(dFdy(vPos) * dFdx(vUv.x) - dFdx(vPos) * dFdy(vUv.x) + 1e-7);
    vec2 out_ = vUv / max(rad, 0.05), sd_ = vec2(out_.y, -out_.x) * sign(fract(ang * 3.0 + 0.5) - 0.5);
    float puff = smoothstep(0.0, 0.1, a2) * (1.0 - smoothstep(0.1, 0.17, a2)) + (1.0 - smoothstep(0.0, 0.07, a2));
    N = normalize(N + (Tx * sd_.x + Ty * sd_.y) * puff * 0.32 * mid_ * smoothstep(0.15, 0.4, rad) + (Tx * out_.x + Ty * out_.y) * cos(rad * 24.0 + a1 * 34.0) * 0.14 * close_ + (vec3(skin, blot, n2(vPos.zx * 130.0)) - 0.5) * 0.34);
    s.rough = 0.82; s.thin = 0.4;
  } else if (vKind == 2) {
    albedo *= 0.84 + 0.2 * smoothstep(0.0, 0.7, vUv.y) + 0.06 * sin(vUv.x * 14.0);
    s.rough = 0.72; s.thin = 0.34;
  } else if (vKind == 3) {
    float a = n2(vPos.xz * 23.0 + vPos.y * 17.0), b = n2(vPos.zx * 71.0 + vPos.y * 53.0);
    albedo *= 0.72 + 0.4 * a + 0.28 * b;
    albedo = mix(albedo, vec3(0.045, 0.07, 0.022), smoothstep(0.64, 0.82, n2(vPos.xz * 7.0 + 31.0)) * smoothstep(0.2, 0.8, N.y) * 0.5);
    s.rough = 0.86;
    N = normalize(N + (vec3(a, b, n2(vPos.zy * 47.0)) - 0.5) * 0.7);
  } else if (vKind == 8) {
    /* stones of the way: worn, dusty, each with its own grain and a vein here and there */
    float given_ = dot(albedo, vec3(0.333)), a = n2(vPos.xz * 31.0 + vPos.y * 23.0), b = n2(vPos.zx * 97.0 + vPos.y * 61.0);
    /* the photograph of a rock face, small, laid from three sides: grain, pits and veins; then the dust of the way */
    vec3 w_ = pow(abs(N), vec3(4.0)); w_ /= w_.x + w_.y + w_.z; vec3 q_ = vPos * 3.1 + 0.37;
    vec3 ph_ = texture(uAlbedo, vec3(q_.zy, ${SK.MAT.rock.layer}.0)).rgb * w_.x + texture(uAlbedo, vec3(q_.xz, ${SK.MAT.rock.layer}.0)).rgb * w_.y + texture(uAlbedo, vec3(q_.xy, ${SK.MAT.rock.layer}.0)).rgb * w_.z;
    float m_ = dot(textureLod(uAlbedo, vec3(0.5, 0.5, ${SK.MAT.rock.layer}.0), 9.0).rgb, vec3(0.333)), k_ = clamp(dot(ph_, vec3(0.333)) / max(m_, 0.01), 0.3, 2.1), own_ = n2(floor(vPos.xz * 5.0) * 0.37 + 5.0);
    albedo = mix(vec3(0.19, 0.175, 0.152), vec3(0.27, 0.228, 0.178), own_) * pow(k_, 1.2) * (0.8 + 0.2 * a + 0.2 * b);
    albedo = mix(albedo, vec3(0.2, 0.165, 0.122), 0.14 + 0.3 * smoothstep(0.3, 0.95, N.y) * n2(vPos.xz * 11.0 + 3.0));
    albedo *= mix(0.48, 1.0, smoothstep(0.05, 0.16, given_));      /* a flat stone let into the turf is trodden dark; the loose ones lie dry and pale */
    s.rough = 0.93; N = normalize(N + (vec3(a, b, n2(vPos.zy * 47.0)) - 0.5) * 0.5);
  } else if (vKind == 11) {
    /* dead wood: grey where the bark has gone, brown and flaking where it holds, cracked along
       the grain, moss on its back */
    float a = n2(vPos.xz * 9.0 + vPos.y * 7.0), b = n2(vPos.zx * 41.0 + vPos.y * 29.0), c = n2(vec2(vUv.x * 9.0, vUv.y * 2.0) + vPos.xz * 1.3), crack = smoothstep(0.62, 0.8, n2(vec2(vUv.x * 26.0, vUv.y * 4.0 + a * 2.0)));
    vec3 bt = texture(uAlbedo, vec3(vUv * vec2(3.2, 2.4) + a * 0.04, ${SK.MAT.bark_oak.layer}.0)).rgb; float bm = dot(textureLod(uAlbedo, vec3(0.5, 0.5, ${SK.MAT.bark_oak.layer}.0), 9.0).rgb, vec3(0.333)), bk = clamp(dot(bt, vec3(0.333)) / max(bm, 0.01), 0.25, 2.2);
    albedo = mix(vec3(0.078, 0.060, 0.044), vec3(0.190, 0.168, 0.138), smoothstep(0.35, 0.7, a * 0.6 + c * 0.4)) * (0.7 + 0.5 * b) * pow(bk, 1.3);
    albedo *= 1.0 - 0.6 * crack; N = normalize(N + (normalize(dFdx(vPos) + 1e-6) * -dFdx(bk) + normalize(dFdy(vPos) + 1e-6) * -dFdy(bk)) * 0.8);
    albedo = mix(albedo, vec3(0.044, 0.050, 0.018) * (0.5 + b), smoothstep(0.3, 0.9, N.y) * smoothstep(0.60, 0.74, n2(vPos.xz * 4.3 + 7.0)) * 0.7);
    s.rough = 0.95; N = normalize(N + (vec3(a, b, c) - 0.5) * 0.6);
  } else if (vKind == 6) {
    /* a water lily's leaf: waxed, faint ribs fanning from the stalk, spotted and browning
       at the rim. uv.x runs round it, uv.y out from the middle */
    float fan = vUv.x * 17.0 + (n2(vPos.xz * 60.0) - 0.5) * 0.35;
    float rib = (1.0 - smoothstep(0.0, 0.09, abs(fract(fan) - 0.5))) * smoothstep(0.06, 0.3, vUv.y) * (1.0 - smoothstep(0.7, 0.98, vUv.y));
    albedo *= 1.0 + rib * 0.2 + (1.0 - smoothstep(0.0, 0.16, vUv.y)) * 0.3;
    albedo *= 0.74 + 0.36 * n2(vPos.xz * 23.0) + 0.18 * n2(vPos.xz * 71.0);
    float old = smoothstep(0.72, 1.0, vUv.y + (n2(vPos.xz * 37.0) - 0.5) * 0.5);
    albedo = mix(albedo, vec3(0.085, 0.052, 0.014), old * 0.55);
    float spot = smoothstep(0.76, 0.86, n2(vPos.xz * 95.0 + 7.0));
    albedo = mix(albedo, vec3(0.045, 0.028, 0.01), spot * 0.6);
    s.rough = 0.36 + 0.3 * old + 0.2 * spot; s.thin = 0.1;
  } else if (vKind == 13) {
    /* feather moss: fronds lying over each other, gold at the tips, nearly black between; the same greens as on the logs (24) */
    float a = n2(vPos.xz * 9.0 + 3.0) * 0.6 + n2(vPos.xz * 3.1 + 5.0) * 0.4, a2 = n2(vPos.xz * 31.0 + 11.0), px = length(fwidth(vPos)), tips = 0.0, sum = 0.0; vec3 lean = vec3(0.0); bool spike = vUv.x > 1.5; float u_ = spike ? 0.0 : length(vUv), worn_ = n2(vPos.xz * 11.0 + 41.0) * 0.5 + n2(vPos.xz * 37.0 + 13.0) * 0.32 + n2(vPos.xz * 120.0) * 0.18;
    /* moss has no edge: it thins out into the litter, and where a twig or a leaf lay on it there is a hole */
    if (!spike && (worn_ < smoothstep(0.35, 1.0, u_) * 0.86 - 0.02 || worn_ < 0.26)) discard; float thin_ = smoothstep(0.0, 0.16, worn_ - smoothstep(0.35, 1.0, u_) * 0.86);
    /* sprig beside sprig, each with its own tip, its own tone and lean; seen small, whole tufts take their place */
    for (int k = 0; k < 3; k++) { float f = k == 0 ? 210.0 : k == 1 ? 88.0 : 34.0, on = 1.0 - smoothstep(0.45, 1.1, px * f); vec2 c_ = k == 0 ? vec2(0.81, 0.59) : k == 1 ? vec2(0.45, 0.89) : vec2(0.97, 0.26), q = mat2(c_.x, c_.y, -c_.y, c_.x) * (vPos.xz + vPos.y * vec2(0.4, 0.7)) * f + vec2(a, a2) * 0.6, i = floor(q); vec4 h = texelFetch(uGN, ivec2(mod(i, 256.0)), 0), h2 = texelFetch(uGN, ivec2(mod(i.yx + 91.0, 256.0)), 0); float d = length(q - i - 0.5 - (vec2(h.r, h2.r) - 0.5) * 0.8); float w_ = k == 2 ? 0.15 : k == 1 ? 0.6 : 1.0; tips += on * (mix(0.42, (1.0 - smoothstep(0.08, 0.74, d)) * 0.8 + (h.r - 0.5) * 0.45, w_)); lean += on * w_ * vec3(h.r - 0.5, 0.0, h2.r - 0.5); sum += on; }
    tips = mix(0.42, tips / max(sum, 1.0) * 1.25, min(sum, 1.0)); if (spike) tips = 0.15 + 0.75 * vUv.y;
    albedo = mix(vec3(0.034, 0.046, 0.013), vec3(0.060, 0.070, 0.021), smoothstep(0.2, 0.75, a * 0.5 + a2 * 0.25 + tips * 0.3)) * mix(0.30, 1.22, smoothstep(0.05, 0.75, tips)) * (spike ? 0.75 + 2.2 * vColor.g : mix(0.42, 1.0, thin_)) * mix(vec3(1.0), vec3(1.12, 0.92, 0.80), 0.7 * smoothstep(0.5, 0.75, a));
    N = normalize(N + lean * 1.3); s.rough = 0.96; s.thin = 0.24;
  } else if (vKind == 14) {
    float a = n2(vPos.xz * 13.0), b = n2(vPos.xz * 71.0 + vPos.y * 60.0), c = n2(vec2(vPos.x + vPos.y, vPos.z) * 170.0);
    albedo = mix(vec3(0.040, 0.026, 0.016), vec3(0.135, 0.090, 0.052), b * 0.5 + c * 0.5) * (0.7 + 0.5 * a); N = normalize(N + (vec3(b, c, a) - 0.5) * 1.1); s.rough = 0.97;
  } else if (vKind == 0) { s.thin = 0.16; }
  else if (vKind == 5) { s.thin = 0.2; s.rough = 0.8; }
  /* a leaf seen from below is lit through, not black */
  if (s.thin > 0.0 && N.y < 0.0) N.y *= -0.4;
  s.P = vPos;
  s.N = normalize(mix(N, vec3(0.0, 1.0, 0.0), vKind == 3 || vKind == 8 || vKind == 11 || vKind > 12 ? 0.0 : vKind == 4 ? 0.15 : 0.22));
  s.Ng = vec3(0.0, 1.0, 0.0);
  /* leaves are a duller green than one remembers; petals keep their colour */
  if (vKind != 13 && albedo.g > albedo.r && albedo.g > albedo.b) {
    albedo = (vKind == 9 || vKind == 10 ? mix(dot(albedo, vec3(0.3, 0.6, 0.1)) * vec3(0.52, 1.14, 0.28), albedo, 0.3) * (0.42 + 0.62 * n2(vPos.xz * 23.0 + vPos.y * 19.0) * (0.6 + 0.8 * n2(vPos.xz * 1.7 + 3.0))) : sk_green(albedo, 0.62)) * (vKind == 7 ? 0.78 : 0.9); s.thin *= 0.8;
    /* young leaves are paler, never lit from inside */
    albedo *= 0.075 / (0.075 + max(dot(albedo, vec3(0.3, 0.6, 0.1)) - 0.04, 0.0));
  } else if ((vKind == 9 || vKind == 10) && albedo.b > albedo.g * 0.85 && albedo.r > 0.1) albedo = mix(vec3(dot(albedo, vec3(0.3, 0.6, 0.1))) * vec3(1.02, 1.0, 0.97), albedo, 0.22);
  albedo *= min(1.0, 0.56 / max(max(albedo.r, albedo.g), max(albedo.b, 1e-3)));      /* the whitest petal throws back little more than half */
  s.albedo = albedo; s.ao = vAo; s.metal = 0.0;
  sk_plateLive(s, mix(0.78, 1.0, smoothstep(0.4, 0.95, relief)), vKind == 8 ? 13 : vKind == 3 || vKind == 11 || vKind > 12 ? 12 : 11, uTaps > 3.0, vMoved);
}`;

  /* ================= where they grow ================= */
  /* climbers stand where a wall or a fence gives them hold: worked out once, from the layout */
  const climbs = new Map();
  const plantClimbers = () => {
    const L = SK.LAYOUT, G = SK.GROUND, hold = (kind, x, z, yaw, s, y) => { const key = Math.floor(x / CELL) * 4096 + Math.floor(z / CELL); if (!climbs.has(key)) climbs.set(key, []); climbs.get(key).push({ kind, x, z, yaw, s, y: y === undefined ? G.height(x, z) - 0.04 : y }); };
    SK.climb = hold; SK.CLIMBS = climbs;
    for (const p of L.plots) {
      if (!SK.models.by[p.type] || /coop|hay|shed2|burnt/.test(p.type)) continue;
      const R = SK.rng(p.seed * 53 + 11), home = !/barn|gran|shed/.test(p.type), cs = Math.cos(p.front), sn = Math.sin(p.front), flip = p.flip || 1;
      if (R() > (home ? 0.72 : 0.55)) continue;
      const kind = home && R() < 0.6 ? 'vine' : 'ivy';
      for (const side of [['E', 'W', 'N'][(R() * 3) | 0], R() < 0.45 ? ['S', 'E', 'N', 'W'][(R() * 4) | 0] : '']) {
        if (!side) continue; const long = side === 'S' || side === 'N', len = long ? p.w : p.d, many = side === 'S' ? 1 : 1 + ((R() * len / 2.6) | 0); let u = side === 'S' || home ? (R() < 0.5 ? -1 : 1) * (len / 2 - 0.75) : (R() - 0.5) * (len - 2.2) * 0.8; const way = u > 0 ? -1 : 1;
        for (let k = 0; k < many; k++) { if (Math.abs(u) > len / 2 - 0.35) break; const lx = long ? (side === 'S' ? u : -u) : (side === 'E' ? 1 : -1) * (p.w / 2 + 0.03), lz = long ? (side === 'S' ? 1 : -1) * (p.d / 2 + 0.03) : u, x = p.x + lx * cs + lz * sn, z = p.z - lx * sn + lz * cs, yaw = p.front + (side === 'S' ? 0 : side === 'N' ? Math.PI : side === 'E' ? Math.PI / 2 : -Math.PI / 2); hold(kind, x, z, yaw, (0.82 + R() * 0.35) * (long ? 0.86 : 1.1)); u += way * (0.7 + R() * 0.6); if (home && k > 0 && R() < 0.5) break; }
      }
    }
    const R = SK.rng(4411); for (const w of L.walls) { const l = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]); if (w.gate) { for (let t = 0.8; t < l - 0.4; t += 1.5) if (l >= 1.2 && SK.noise2(w.a[0] / 9, w.a[1] / 9, 187) >= 0.5 && R() < 0.42) { if (w.kind === 'stone') R(); R(); } continue; }      /* nothing climbs in an open gateway */ if (l < 1.2 || SK.noise2(w.a[0] / 9, w.a[1] / 9, 187) < 0.5) continue; for (let t = 0.8; t < l - 0.4; t += 1.5) if (R() < 0.42) hold(w.kind === 'stone' && R() < 0.5 ? 'creeper' : 'creeper', w.a[0] + (w.b[0] - w.a[0]) * t / l, w.a[1] + (w.b[1] - w.a[1]) * t / l, Math.atan2(-(w.b[1] - w.a[1]), w.b[0] - w.a[0]), 0.75 + R() * 0.45); }
  };
  /* dead wood and stout trunks, by square: asked the first time a square is laid out, when both are standing */
  let woodAt = null, trunkAt = null; const none = [], land = SK.land;
  const bySquare = (list) => { const m = new Map(); for (const t of list) { const k = Math.floor(t.x / CELL) * 4096 + Math.floor(t.z / CELL); if (!m.has(k)) m.set(k, []); m.get(k).push(t); } return m; };
  const woodNear = (i, j) => { if (!woodAt) { if (!SK.DEADWOOD) return none; woodAt = bySquare([...SK.DEADWOOD.list, ...(SK.ROCKS ? SK.ROCKS.list.filter((t) => !t.loose && t.ball > 0.45 && t.ball < 3.5 && land.forest(t.x, t.z).k > 0.35).map((t) => ({ x: t.x, z: t.z, R: t.s * 0.75, L: 0, stone: true })) : [])]); } return woodAt.get(i * 4096 + j) || none; };
  const trunksIn = (i, j) => { if (!trunkAt) { if (!SK.trees) return none; const lib = SK.trees.lib.trees; trunkAt = bySquare(SK.trees.list.map((t) => ({ x: t.x, z: t.z, R: lib[t.v].trunk * t.s * (t.g || 1), h: lib[t.v].height * t.s, y: t.y, s: t.s, g: t.g || 1, yaw: t.yaw, lean: t.lean, T: lib[t.v] })).filter((t) => t.h > 6)); } return trunkAt.get(i * 4096 + j) || none; };
  SK.plantCell = (x, z) => buildCell(Math.floor(x / CELL), Math.floor(z / CELL));
  const HIGH = new Set(['bramble', 'youngtree', 'fireweed', 'seedling', 'bilber', 'butterbur', 'elder']);
  const SPOT = {}, salts = new Map(), saltOf = (s) => { let v = salts.get(s); if (v === undefined) { v = 7; for (let i = 0; i < s.length; i++) v = (Math.imul(v, 31) + s.charCodeAt(i)) | 0; salts.set(s, v); } return v; };
  const buildCell = (ci, cj) => {
    const G = SK.GROUND, L = SK.LAYOUT, land = SK.land;
    const lists = {};
    /* Dice. One row of them for a whole square meant that one herb more moved every plant laid out after it, and one number for all kinds that a larger share of the first pushed the others out of their places:
       when sorrel grew thicker the foxgloves were gone. Now every place throws its own (at), and at every place every kind its own (lot): what one kind gets is no other's business */
    const seed = (Math.imul(ci + 4096, 73856093) ^ Math.imul(cj + 4096, 19349663)) | 0, turn_ = (q) => { let t = Math.imul(q ^ (q >>> 15), 1 | q); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    let dice_ = seed, spot_ = seed; const rng = () => turn_((dice_ = (dice_ + 0x6D2B79F5) | 0)), at_ = (a, b) => { dice_ = spot_ = Math.imul(seed ^ Math.imul(a + 1, 83492791) ^ Math.imul(b + 1, 49979687), 1597334677) | 0; }, lot = (kind) => turn_((spot_ + Math.imul(saltOf(kind), 1181783497)) | 0);
    const x0 = ci * CELL, z0 = cj * CELL, mossShade = SK.sown('mossShade');
    let lo = 1e9, hi = -1e9;
    /* a big stone in a wood shows its face: what stands higher than a hand keeps off it and a step before it */
    let stones = null; const stony = (x, z) => { if (!stones) { stones = []; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) for (const t of woodNear(ci + i, cj + j)) if (t.stone && t.R > 0.5) stones.push(t); } return stones.some((t) => Math.hypot(t.x - x, t.z - z) < t.R + 1.35); };
    const put = (kind, x, z, scale, o) => {
      const q = o || {};
      if (kind === 'sapling' && land.forest(x, z).k < 0.5) kind = 'tussock';      /* out in the light its dark leaves hung in the air without a stem */
      if (HIGH.has(kind) && stony(x, z)) return;
      const k = KINDS[kind], v = (rng() * k.variants) | 0, key = kind + ':' + v;
      let l = lists[key];
      if (!l) l = lists[key] = [];
      const y = q.y === undefined ? G.height(x, z) : q.y;
      if (y < lo) lo = y;
      if (y > hi) hi = y;
      l.push(x, y, z, q.yaw === undefined ? rng() * TAU : q.yaw, scale, q.rank === undefined ? rng() : q.rank, rng(), q.sink || 0);
    };
    const s = {};
    for (const f of L.fields) {
      if (f.kind !== 'stubble' || Math.hypot(f.x - x0 - CELL / 2, f.z - z0 - CELL / 2) > Math.hypot(f.w, f.d) / 2 + CELL) continue;
      const cs = Math.cos(f.yaw || 0), sn = Math.sin(f.yaw || 0);
      for (let u = -f.w / 2 + 0.7; u < f.w / 2 - 0.5; u += 1) for (let v = -f.d / 2 + 0.7; v < f.d / 2 - 0.5; v += 1) {
        const x = f.x + u * cs + v * sn, z = f.z - u * sn + v * cs;
        if (x < x0 || z < z0 || x >= x0 + CELL || z >= z0 + CELL) continue;
        G.sample(x, z, SPOT); if (SPOT.soil < 0.14 || SPOT.dry < 0.6) continue;
        put('stubble', x + (rng() - 0.5) * 0.12, z + (rng() - 0.5) * 0.12, 1, { yaw: (f.yaw || 0) + (rng() < 0.5 ? Math.PI : 0) + (rng() - 0.5) * 0.14 });
      }
    }
    for (let z = z0 + 0.5; z < z0 + CELL; z++) for (let x = x0 + 0.5; x < x0 + CELL; x++) { const f = land.fieldAt(x, z); if (!f || !f.f.len || f.kind !== 'stubble' || f.k < 0.7) continue; G.sample(x, z, SPOT); if (SPOT.soil < 0.2 || SPOT.dry < 0.7) continue; const q = SK.lineAt(f.f, f.lz); put('stubble', x, z, 1, { yaw: Math.atan2(q.tx, q.tz) }); }
    if (SK.TRY && SK.TRY(put, x0, z0)) { const out = []; for (const key of Object.keys(lists)) { const [kind, v] = key.split(':'); out.push({ kind, v: Number(v), data: new Float32Array(lists[key]) }); } return { lists: out, min: [x0 - 2, lo - 1, z0 - 2], max: [x0 + CELL + 2, hi + 2, z0 + CELL + 2] }; }      /* for looking at one kind at a time */
    const STEP = 0.25, N = Math.round(CELL / STEP);
    const way = land.roadDist(x0 + CELL / 2, z0 + CELL / 2), by = way.width > 1.3 && way.d - way.width / 2 < 10;
    const pond = L.pond;
    for (let b = 0; b < N; b++) for (let a = 0; a < N; a++) {
      at_(a, b); const x = x0 + (a + rng()) * STEP, z = z0 + (b + rng()) * STEP;
      const u = rng(), big = 0.72 + rng() * 0.55, v = rng();
      if (Math.abs(x) > 634 || Math.abs(z) > 634) continue;
      G.sample(x, z, s);
      if (s.rim < 0.03) continue;
      const edge = s.edge;
      /* on the water: pads in the quiet half of the pond, clear of the outflow */
      if (s.water < -0.05) {
        const quiet = -land.pondShore(x, z);
        if (quiet > 0.5 && quiet < 9 && s.water < -0.12 && SK.noise2(x * 0.35, z * 0.35, 105) > 0.6 && u < 0.07) put('lilypad', x, z, 0.65 + rng() * 0.55, { y: pond.level + 0.003 });
        else if (s.water > -0.11 && u < 0.012) put('sedge', x, z, 0.5 + rng() * 0.3);
        continue;
      }
      /* the water's edge: reeds and reed mace, sedge, rank weeds */
      if (s.water < 0.75 && edge > 0.2) {
        const clump = SK.noise2(x / 1.15, z / 1.15, 81), clump2 = SK.noise2(x / 1.9, z / 1.9, 83);
        if (s.water < 0.32) {
          const open_ = 1 - 0.94 * SK.smooth(0.12, 0.45, land.forest(x, z).k);
          if (clump > 0.6 && u < 0.3 * open_ * SK.smooth(0.6, 0.76, clump)) { put('reed', x, z, 0.48 + rng() * 0.42); continue; }
          if (clump2 > 0.54 && u < 0.14 * (0.15 + 0.85 * open_)) { put('sedge', x, z, 0.5 + rng() * 0.45); continue; }
          if (s.water < 0.22 && u > 0.2 && u < 0.2 + 0.35 * SK.smooth(0.3, 0.55, SK.noise2(x / 3.3, z / 3.3, 393))) { put(v < 0.5 ? 'gravel' : v < 0.72 ? 'cobble' : 'stones', x, z, 0.8 + rng() * 0.9, { sink: 0.01 }); continue; }
          if (u > 0.968) { put('mossCushion', x, z, 0.5 + rng() * 0.8, { sink: 0.012 }); continue; }
          if (u > 0.95) { put('rosette', x, z, 0.35 + rng() * 0.35); continue; }
        } else if (clump2 > 0.5 && u < 0.07) { put(v > 0.6 ? 'ladyfern' : 'sedge', x, z, 0.5 + rng() * 0.4); continue; }
      }
      /* poppies and cornflowers stand where the seed fell thin, along the rim of the corn; inside it closes over them */
      if (s.kind === 7 && s.big > 0.5) { const f_ = u < 0.02 ? land.fieldAt(x, z) : null; if (f_ && u < 0.0004 + 0.0195 * SK.smooth(2.2, 0.3, Math.abs(f_.e)) * SK.smooth(0.42, 0.62, SK.noise2(x / 4.1, z / 4.1, 1309))) put(v > 0.45 ? 'poppy' : 'cornflower', x, z, big * 0.95); continue; }
      /* where a way runs through or past a wood, or a brook comes near, light and damp meet: a closed
         hem of big leaves and herbs from the trunks to the wheel ruts, butterbur in colonies */
      if (edge > 0.12 && s.worn < 0.3 && s.soil < 0.2 && s.water > 0.05 && (by || s.water < 3)) {
        const fk = land.forest(x, z).k, q = by ? land.roadDist(x, z) : null, e = q ? q.d - q.width / 2 + (edge < 0.9 ? Math.min(0, edge - (q.d - q.width / 2)) : 0) : 99;
        const hem = Math.max(q ? SK.smooth(0.02, 0.2, fk) * SK.smooth(0.15, 0.6, e) * (1 - SK.smooth(2.6, 6.2, e)) : 0, SK.smooth(3, 1.2, s.water) * SK.smooth(0.15, 0.5, s.water) * 0.8 * SK.smooth(0.4, 0.55, SK.noise2(x / 13, z / 13, 411)));
        if (hem > 0.02) {
          const colony = SK.noise2(x / 8.5 + 4, z / 8.5, 413) * 0.72 + SK.noise2(x / 2.6, z / 2.6, 415) * 0.28, thick = SK.noise2(x / 3.4 + 9, z / 3.4, 417), big_ = SK.smooth(0.47, 0.56, colony);
          if (u < 0.006 * hem * big_ * big_) { put('butterbur', x, z, (0.7 + rng() * 0.55) * (0.55 + 0.45 * SK.smooth(0.3, 1.2, e === 99 ? s.water : e))); continue; }
          if (u > 1 - 0.002 * hem * (1 - big_ * 0.8) * SK.smooth(0.3, 0.55, thick)) { put('elder', x, z, 0.7 + rng() * 0.75); continue; }
          if (v < 0.12 * hem * (1 - big_ * 0.4)) { put(v < 0.006 * hem ? 'umbel' : v < 0.02 * hem ? 'nettle' : 'rosette', x, z, 0.5 + rng() * 0.5); continue; }
        }
      }
      /* the garden's rows are laid out below */
      if (s.soil > 0.35) { if (u < 0.006 * SK.smooth(0.4, 0.7, SK.noise2(x / 6, z / 6, 389))) put(v < 0.6 ? 'gravel' : 'cobble', x, z, 0.5 + rng() * 0.5); continue; }
      /* the wood's floor: a quilt of places */
      if (edge > 0.5 && s.worn < 0.3 && s.soil < 0.2 && (s.litter > 0.22 || (s.kind !== 7 && land.forest(x, z).k > 0.4))) {
        const f = land.forest(x, z), dark_ = f.kind === 'spruce' ? 1 : f.kind === 'pine' ? 0.8 : f.kind === 'mixed' ? 0.55 : 0.1, P = 1 / 16;      /* sixteen tries to the square metre */
        /* what sort of place this is (02c-woodplaces) decides who may stand here: each place has its one ruler
           and a few guests, the guests gather in small companies of their own, and between them lies bare floor */
        const W = SK.woodPlace(x, z, f, s.water), { leaf, moss, berry, fern, herb, grass, sun, wet } = W, much = W.much, rim = W.rim, fine = SK.noise2(x / 1.7, z / 1.7, 175), knot = (salt, size, lo) => SK.smooth(lo, lo + 0.14, SK.noise2(x / size + salt * 3.7, z / size - salt * 1.9, 180 + salt)), pine = f.kind === 'pine' ? 1 : 0;
        const open_ = 0.25 + 0.75 * SK.smooth(0.36, 0.58, fine), half = knot(1, 5.5, 0.46), other = 1 - half;
        let done = false; const try_ = (kind, rate, scale, sink) => { if (!done && rate > 0 && lot(kind) < rate * P) { put(kind, x, z, scale, sink ? { sink } : undefined); done = true; } };
        const w = rng(), w2 = w * w;
        /* what is green needs light: share of it that does without, kind by kind. Under a closed roof of beeches the floor is brown, with a sprig here and there */
        const life = W.life, grow = (kind, dark, rate, scale, sink) => try_(kind, rate * 1.15 * much * (dark * (life < 0.02 ? 0.5 : 1) + (1 - dark) * life), scale, sink);
        /* the tall and the rare choose first: a carpet makes room for them, never the other way round */
        grow('fireweed', 0, 0.7 * grass * grass * sun * knot(5, 4.6, 0.6), 0.75 + w * 0.45);
        grow('foxglove', 0, 0.10 * grass * grass * sun * knot(6, 3.2, 0.62), 0.7 + w * 0.55);
        grow('youngtree', 0.12, (0.05 * leaf + 0.3 * grass + 0.06 * herb) * (0.3 + 1.4 * knot(19, 5, 0.5)) * (1 - dark_ * 0.3) * (0.75 + 1.3 * rim), 0.6 + w * 0.9);
        grow('bramble', 0.12, (0.22 * grass + 0.10 * leaf + 0.10 * moss + 0.08 * berry) * knot(7, 6, 0.50) * (0.7 + 1.6 * rim), 0.5 + w * 0.6);
        grow('groundivy', 0.55, (2.1 * leaf + 1.0 * herb) * knot(24, 4.6, 0.50) * (1 - 0.7 * dark_), 0.8 + w * 0.55);
        /* the rulers */
        grow('mossbed', 0.85, (2.9 * moss * moss * open_ + 0.5 * s.moss) * (1 - 0.92 * mossShade * Math.max(1 - SK.smooth(0.12, 0.28, W.pool), SK.smooth(0.28, 0.5, W.sun), 1 - SK.smooth(0.7, 0.9, f.k))), 0.55 + w * 0.9, 0.012);
        grow('oxalis', 0.6, 6.0 * moss * knot(2, 3.1, 0.40) + 2.4 * fern * knot(2, 3.1, 0.4) + 1.4 * herb * dark_ + 2.8 * leaf * knot(23, 4.1, 0.47), 0.8 + w * 0.5);
        grow('bilber', 0.25, 1.5 * berry * berry * open_ * (1 - 0.7 * pine * half) + 0.05 * moss, 0.55 + w * 0.6, 0.02);
        grow('heather', 0.05, 1.7 * berry * (0.3 * sun + pine * 0.8 + 0.12) * knot(3, 4.2, 0.46), 0.75 + w * 0.6);
        grow('woodruff', 0.3, 3.2 * herb * herb * half * open_, 0.8 + w * 0.5);
        grow('lily', 0.28, 2.2 * herb * herb * other * open_, 0.75 + w * 0.4);
        grow('hairgrass', 0.08, 6.0 * grass * open_ + 0.75 * berry * knot(4, 3.4, 0.5) + 0.5 * leaf * knot(4, 3.4, 0.58) + 0.25 * moss * knot(4, 3.4, 0.56), (0.7 + w * 0.6) * (0.85 + 0.35 * grass));
        /* the guests */
        grow('wildberry', 0.05, 1.5 * grass * knot(8, 3, 0.48), 0.8 + w * 0.5);
        grow('horsetail', 0.3, 2.2 * wet * (fern * 0.5 + herb * 0.3 + moss * 0.3) * knot(9, 4.4, 0.48), 0.7 + w * 0.6);
        grow('ramsons', 0.35, s.water < 2.4 ? 1.6 * herb * knot(10, 3.6, 0.46) : 0, 0.5 + w * 0.4);
        grow('windflower', 0.3, 2.0 * herb * knot(11, 2.8, 0.54) * (1 - dark_ * 0.7) + 0.2 * leaf * knot(11, 2.8, 0.62), 0.6 + w * 0.5);
        grow('sprout', 0.45, 1.25 * leaf * open_ + 0.35 * grass + 0.3 * herb + 0.2 * moss, 0.7 + w * 0.8);
        grow('hardfern', 0.4, 0.1 * moss * knot(12, 3.2, 0.52) + 0.05 * herb, 0.55 + w * 0.5);
        /* mushrooms come up in troops; which, the place decides */
        const troop = knot(13, 3.6, 0.6); try_('flyagaric', 0.22 * troop * (moss + berry * 0.5) * (0.3 + 0.7 * dark_) + (f.kind === 'birch' ? 0.15 * troop : 0), 0.8 + w * 0.5);
        try_('bolete', 0.16 * knot(14, 3.4, 0.6) * (moss + berry + leaf * 0.7), 0.8 + w * 0.6); try_('chanterelle', 0.5 * knot(15, 2.4, 0.66) * moss, 0.8 + w * 0.5); try_('mushrooms', 0.12 * knot(16, 3, 0.62) * leaf, 0.8 + w * 0.6);
        /* what fell: limbs lie where a crown broke, cones under the spruces, leaves everywhere else */
        /* dead wood gathers where a storm went through or a thicket died in the dark: there it lies crossed and heaped, elsewhere a stick here and there */
        { const fell = knot(17, 7, 0.56), thick = knot(20, 11, 0.50); try_('bough', dark_ * (0.10 + 0.42 * fell + 0.16 * thick) + 0.04 * fell, 0.6 + w * 0.65); try_('stick', 0.13 + 0.26 * fell, 0.5 + w2 * 0.9); try_('deadtop', dark_ * (0.012 + 0.055 * fell) * thick, 0.75 + w * 0.5); try_('brush', 0.022 * fell * thick, 0.8 + w * 0.5); }
        grow('hazelwort', 0.6, 2.3 * (leaf * 0.5 + herb) * (1 - dark_ * 0.6) * knot(21, 3.2, 0.54), 0.75 + w * 0.6);
        grow('seedling', 0.3, dark_ * (0.05 + 0.32 * knot(22, 6, 0.56)) * (0.35 + 0.65 * sun + 0.3 * moss), 0.30 + w2 * 1.15);
        try_('limb', 0.035 + 0.2 * knot(17, 7, 0.6) * (leaf + grass * 0.5), 0.6 + w * 0.6); try_('twigs', 0.16 + 0.12 * leaf + 0.4 * knot(17, 7, 0.6), 0.7 + w2 * 1.3);
        try_('cones', dark_ * (0.2 + 0.5 * knot(18, 3, 0.52)), 0.9 + w * 0.4); try_('leaves', (leaf * 0.8 + 0.12 + 0.5 * (1 - life)) * (1 - dark_ * 0.6), 0.75 + w * 0.6);
        if (done) continue;
        if (u > 0.7 && u < 0.7 + P * 0.12 * (herb + grass) * life) { put('rosette', x, z, 0.22 + w * 0.3); continue; }
        if (s.density < 0.3) continue;
      }
      /* trodden earth: small creeping things only, thickest along the sides */
      const bare = edge < -0.04 || s.worn > 0.55;
      if (bare) {
        const side = SK.smooth(-0.42, -0.04, edge) * (s.worn > 0.55 ? 0.3 : 1);
        /* stones lie in drifts, thickest where the wheels push them aside; in the village they were picked up */
        const run = SK.noise2(x / 3.1, z / 3.1, 381) * 0.6 + SK.noise2(x / 0.9, z / 0.9, 383) * 0.4, near_ = SK.smooth(-1.1, -0.1, edge), home = 1 - SK.smooth(80, 140, Math.hypot((x + 105) * 0.9, z + 268)), much = SK.smooth(0.36, 0.62, run) * (0.42 + 0.58 * near_) * (1 - home * 0.3), w = rng();
        if (w < 0.0) { put('gravel', x, z, 0.75 + rng() * 0.6); continue; }
        if (w < 0.0) { put('stones', x, z, 0.6 + rng() * 0.6); continue; }
        if (w < 0.0) { put('cobble', x, z, 0.35 + rng() * rng() * 1.1); continue; }
        const strawy = SK.noise2(x / 4.3 + 9, z / 4.3, 385) * 0.7 + SK.noise2(x / 1.1, z / 1.1, 387) * 0.3 + land.yardAt(x, z) * 0.12;
        if (home > 0.2 && w > 1 - 0.016 * SK.smooth(0.6, 0.76, strawy)) { put('straw', x, z, 0.7 + rng() * 0.7); continue; }
        if (home > 0.2 && w > 0.6 && w < 0.6 + 0.04 * SK.smooth(0.62, 0.74, SK.noise2(x / 3.7, z / 3.7, 399)) * (land.yardAt(x, z) > 0.3 ? 1 : 0)) { put('chips', x, z, 0.8 + rng() * 0.5); continue; }
        if (w > 0.5 && w < 0.5006) { false && put('dung', x, z, 0.7 + rng() * 0.6); continue; }
        if (G.rankAt(x, z) > 0.05 && v < 0.03) { put('leaves', x, z, 0.7 + rng() * 0.5); continue; }
        if (u < 0.0015 * side) put('rosette', x, z, 0.08 + rng() * 0.07);
        else if (u > 1 - 0.005 * side) put('clover', x, z, 0.3 + rng() * 0.35);
        continue;
      }
      /* a steep bank: stones that stick out of the earth, ferns and moss in its shade, a few runners of bramble from above */
      if (s.steep > 0.58 && edge > 0.3 && s.worn < 0.3) {
        const wild = SK.noise2(x / 2.3, z / 2.3, 821); if (u < 0.030 * SK.smooth(0.42, 0.62, wild)) { put(v < 0.5 ? 'cobble' : 'stones', x, z, 0.5 + rng() * 0.8, { sink: 0.085 }); continue; }
        if (u > 0.982 && v < 0.75 * SK.smooth(0.62, 0.40, wild)) { put(v < 0.42 ? 'ladyfern' : v < 0.55 ? 'bramble' : 'rosette', x, z, 0.35 + rng() * 0.4); continue; }
        if (u > 0.90 && u < 0.93) { put('mossCushion', x, z, 0.5 + rng() * 0.9, { sink: 0.014 }); continue; }
        if (u > 0.93 && u < 0.945) put('twigs', x, z, 0.5 + rng() * 0.5);
        continue;
      }
      if (s.density < 0.18) {
        /* by the trunk and the woodpile: a few shade things */
        if (s.moss > 0.25 && u < 0.05) put('mossCushion', x, z, 0.45 + rng() * 0.8, { sink: 0.014 });
        else if (u > 0.992 && s.litter > 0.2) put('ladyfern', x, z, 0.3 + rng() * 0.3);
        continue;
      }
      /* the ragged margin of the way */
      if (edge < 0.45 || s.worn > 0.28) {
        const bank = SK.noise2(x / 2.7 + 3, z / 2.7, 391); if (edge < 0.4 && v < 0.0) { put(v < 0.014 ? 'stones' : v < 0.03 ? 'cobble' : 'gravel', x, z, 0.6 + rng() * 0.7); continue; }
        if (u < 0.005) put('rosette', x, z, 0.09 + rng() * 0.09);
        else if (u < 0.085) put('clover', x, z, 0.38 + rng() * 0.42);
        else if (u < 0.103) put('dandelion', x, z, 0.5 + rng() * 0.45);
        else if (u < 0.11) put('daisy', x, z, 0.24 + rng() * 0.18);
        else if (edge > 0.12 && s.worn < 0.45) { const rank = SK.noise2(x / 3.4, z / 3.4, 185); if (rank > 0.63 && u > 0.975) put(u > 0.988 ? 'umbel' : 'tussock', x, z, 0.5 + rng() * 0.4); }
        continue;
      }
      /* round trunks and bushes the scythe leaves a collar: nettles here, burdock or umbels there,
         dead leaves, a dropped limb and the tree's own seedlings close in */
      /* in a thicket something grows on every hand's breadth: bramble and nettle in its heart, mugwort and umbels pushing
         up through it, ferns on the shady side, seedling bushes and tussocks round its hem */
      const den = SK.thicketAt ? SK.thicketAt(x, z) : 0;
      if (den > 0.05 && s.kind !== 7 && s.worn < 0.7) {
        const w = SK.noise2(x / 1.7, z / 1.7 + 3, 289);
        if (u < 0.17 * den) { put(w > 0.62 ? 'nettle' : w > 0.5 ? (v < 0.5 ? 'thicket' : 'nettle') : w > 0.4 ? (v < 0.5 ? 'bramble' : 'mugwort') : w > 0.3 ? (v < 0.6 ? 'ladyfern' : 'tussock') : v < 0.3 ? 'umbel' : v < 0.45 ? 'burdock' : 'bramble', x, z, (0.5 + rng() * 0.55) * (0.6 + 0.45 * den)); continue; }
        if (u < 0.22 * den + 0.02) { put(v < 0.35 ? 'sapling' : 'tussock', x, z, 0.5 + rng() * 0.6); continue; }
        if (v < 0.05 * den) { put('twigs', x, z, 0.7 + rng() * 0.5); continue; }
      }
      const wild = G.rankAt(x, z);
      if (wild > 0.12 && s.kind !== 7) {
        const w = SK.noise2(x / 5.2, z / 5.2 + 3, 89), thick = SK.noise2(x / 1.4, z / 1.4, 189), tallOnes = 0.05 * wild * SK.smooth(0.36, 0.62, thick);
        if (u < tallOnes) { put(w > 0.6 ? 'nettle' : w > 0.52 ? 'mugwort' : w > 0.44 ? 'umbel' : w > 0.36 ? 'ladyfern' : 'tussock', x, z, (0.5 + rng() * 0.5) * (0.6 + wild * 0.4)); continue; }
        if (u > 1 - 0.018 * wild) { put('tussock', x, z, 0.5 + rng() * 0.5); continue; }
        if (wild > 0.5) {
          if (v < 0.05) { put('leaves', x, z, 0.7 + rng() * 0.5); continue; }
          if (v < 0.066) { put('twigs', x, z, 0.7 + rng() * 0.6); continue; }
          if (v < 0.0685) { put('limb', x, z, 0.5 + rng() * 0.5); continue; }
          if (v < 0.073) { put('sapling', x, z, 0.5 + rng() * 0.7); continue; }
        }
      }
      /* moss cushions where it is damp and shaded */
      if (s.moss > 0.35 && v < 0.05) put('mossCushion', x, z, 0.45 + rng() * 0.85, { sink: 0.016 });
      /* flowers gather in drifts */
      if (s.flower > 0.05) {
        const kind = FLOWERS[s.species];
        const rate = kind === 'clover' ? 0.22 : kind === 'poppy' || kind === 'cornflower' ? 0.095 : 0.135;
        if (u < s.flower * rate * 1.35) { put(kind, x, z, big * (0.66 + s.tall * 0.42)); continue; }
      }
      /* under the great tree: ferns and shade weeds */
      if (s.litter > 0.3 && v > 0.986) { put(rng() > 0.35 ? 'ladyfern' : 'rosette', x, z, 0.35 + rng() * 0.45); continue; }
      /* rank corners: nettles and docks against walls and banks, ferns at the rim */
      if (s.tall > 0.7) {
        const rank = SK.noise2(x / 1.15 + 9, z / 1.15, 85);
        if (s.rim < 1.1) { if (rank > 0.55 && u > 0.955) { put(rank > 0.7 ? 'ladyfern' : 'sedge', x, z, 0.4 + rng() * 0.45); continue; } }
        else if (rank > 0.6 && u > 0.955) { const w = SK.noise2(x / 4.2, z / 4.2 + 3, 89); put(w > 0.7 ? 'mugwort' : w > 0.5 ? 'nettle' : w > 0.36 ? 'tussock' : 'thistle', x, z, 0.62 + rng() * 0.5); continue; }
      }
      /* the meadow is not one cloth: old tussocks in the damp and the ungrazed spots, white umbels in
         drifts, a thistle the cattle left */
      if (s.tall > 0.3) {
        const clump = SK.noise2(x / 6.5 + 3, z / 6.5, 181) * 0.6 + SK.noise2(x / 1.7, z / 1.7, 183) * 0.4;
        if (clump > 0.57 && u < 0.03 * SK.smooth(0.57, 0.72, clump)) { put('tussock', x, z, 0.6 + rng() * 0.65); continue; }
        if (clump < 0.42 && u < 0.024 * SK.smooth(0.42, 0.3, clump)) { put('umbel', x, z, 0.6 + rng() * 0.6); continue; }
        if (s.tall < 0.5 && v < 0.009 * SK.smooth(0.66, 0.76, SK.noise2(x / 7.3, z / 7.3, 397)) * SK.smooth(1.5, 3, edge)) { put('molehill', x, z, 0.75 + rng() * 0.6, { sink: 0.02 }); continue; }
        if (u > 0.9987) { put('thistle', x, z, 0.65 + rng() * 0.5); continue; }
      }
      /* the edge of the ploughland: what the share and the scythe both miss. Poppy and cornflower stand in it, dock and mayweed, old tussocks */
      if (u < 0.2) { const f_ = land.fieldAt(x, z); if (f_ && f_.e > -0.5 && f_.e < 1.1 && !/white|yellow|clover/.test(f_.kind)) { const w_ = SK.noise2(x / 3.1, z / 3.1, 385); if (u < 0.05 * SK.smooth(0.3, 0.6, w_)) { put('tussock', x, z, 0.38 + v * 0.5); continue; } if (u > 0.06 && u < 0.085 * SK.smooth(0.3, 0.7, w_) + 0.06) { put(v < 0.55 ? 'dock' : 'umbel', x, z, 0.4 + v * 0.45); continue; } } }
      const green = SK.noise2(x / 1.1, z / 1.1, 87);
      if (s.tall < 0.36) {
        /* shorter turf is starred with low daisies, clover and dandelions: never a bare lawn */
        const lawn = SK.noise2(x / 1.5, z / 1.5, 95);
        if (lawn > 0.58 && u > 0.93) { put('daisy', x, z, 0.24 + rng() * 0.18); continue; }
        if (lawn < 0.36 && u > 0.92) { put('clover', x, z, 0.42 + rng() * 0.4); continue; }
        if (u > 0.988) { put('dandelion', x, z, 0.45 + rng() * 0.4); continue; }
        if (u > 0.995) { put('rosette', x, z, 0.18 + rng() * 0.2); continue; }
        continue;
      }
      if (green > 0.68 && u > 0.955) put('clover', x, z, 0.5 + rng() * 0.5);
      else if (u > 0.998) put('rosette', x, z, 0.2 + rng() * 0.25);
      else if (u > 0.9875) put('dock', x, z, 0.5 + rng() * 0.4);
      else if (u > 0.9815) put((land.forest(x, z).k > 0.3 ? ['windflower', 'buttercup', 'wildberry', 'windflower', 'spike', 'dandelion', 'wildberry', 'woodruff'] : ['daisy', 'buttercup', 'yarrow', 'daisy', 'spike', 'dandelion', 'poppy', 'cornflower'])[(rng() * 8) | 0], x, z, big * 0.9);      /* poppy and cornflower are of the fields: in a wood they were lost */
    }
    for (const c of climbs.get(ci * 4096 + cj) || []) { put(c.kind, c.x, c.z, c.s, { yaw: c.yaw, rank: 0.9, y: c.y }); hi = Math.max(hi, c.y + 2.4); }
    const rich = land.forest(x0 + 2, z0 + 2).k > 0.3;
    if (rich) {
      /* Foxgloves come up in families where the shade of old trees ends and the sun begins: two to five together, the oldest a head above the rest, last year's seedlings flat on the ground beside them. Their own net of
         places, five steps wide, asked for by every square a family may reach into */
      { const FAM = 5.0, much_ = SK.sown('foxgloves'), die = (i, j, k) => turn_((Math.imul(i + 9000, 73856093) ^ Math.imul(j + 9000, 19349663) ^ Math.imul(k + 1, 83492791)) | 0);
        if (much_) for (let j = Math.floor((z0 - 1.2) / FAM); j <= (z0 + CELL + 1.2) / FAM; j++) for (let i = Math.floor((x0 - 1.2) / FAM); i <= (x0 + CELL + 1.2) / FAM; i++) {
          const cx = (i + 0.1 + 0.8 * die(i, j, 1)) * FAM, cz = (j + 0.1 + 0.8 * die(i, j, 2)) * FAM; if (Math.abs(cx) > 600 || Math.abs(cz) > 600) continue; const f = land.forest(cx, cz); if (f.k < 0.45) continue; G.sample(cx, cz, s); if (s.edge < 0.6 || s.worn > 0.25 || s.soil > 0.2 || s.water < 0.6 || s.rocky > 0.5) continue; const W = SK.woodPlace(cx, cz, f, s.water);
          if (die(i, j, 3) > much_ * (0.62 * W.rim * SK.smooth(0.10, 0.35, W.life) + 0.10 * W.sun)) continue;      /* in the clearings of spruce woods as well: there they are at home */
          const n = 2 + Math.floor(3.99 * die(i, j, 4) ** 1.2), wide = 0.22 + 0.16 * n; for (let q = 0; q < n + 2; q++) { const a = die(i, j, 10 + q) * TAU, d = q ? wide * Math.sqrt(0.08 + 0.92 * die(i, j, 20 + q)) : 0, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d; if (x < x0 || z < z0 || x >= x0 + CELL || z >= z0 + CELL || SK.rockTop && SK.rockTop(x, z, true) > land.height(x, z) + 0.15) continue;
            if (q < n) put('foxglove', x, z, q ? 0.58 + 0.50 * die(i, j, 30 + q) : 1.02 + 0.24 * die(i, j, 30), { yaw: die(i, j, 40 + q) * TAU, rank: die(i, j, 50 + q) }); else put('rosette', x, z, 0.35 + 0.3 * die(i, j, 30 + q)); } } }
      const bright = (x, z) => { if (!mossShade) return false; const f = land.forest(x, z), W = SK.woodPlace(x, z, f, 9); return f.k < 0.8 || W.pool < 0.22 || W.sun > 0.42; };      /* where the sun lies for hours no moss holds */
      const may = (x, z) => { G.sample(x, z, s); return s.edge > 0.45 && s.worn < 0.3 && s.water > 0.1 && s.soil < 0.2; }, R_ = SK.rng((Math.imul(ci + 4096, 19349663) ^ Math.imul(cj + 4096, 83492791)) >>> 0);
      /* fallen trunks and stumps: moss creeps out from under them, sorrel and small ferns keep to the damp side, honey fungus eats the stump */
      for (const t of woodNear(ci, cj)) {
        const W = SK.woodPlace(t.x, t.z, land.forest(t.x, t.z), 9), damp = 0.35 + 0.65 * Math.max(W.moss, W.fern, W.herb), n = Math.round((t.L ? t.L * 1.7 : 5) * damp);
        for (let i = 0; i < n; i++) { const a = R_() * TAU, g = R_(), side = R_() < 0.72 ? 1 : -1, off = side * (t.R * 0.8 + R_() * R_() * 0.5), x = t.L ? t.x + Math.cos(t.yaw) * t.L * g - Math.sin(t.yaw) * off : t.x + Math.cos(a) * (t.R + 0.1 + R_() * 0.3), z = t.L ? t.z + Math.sin(t.yaw) * t.L * g + Math.cos(t.yaw) * off : t.z + Math.sin(a) * (t.R + 0.1 + R_() * 0.3), q = R_(); if (!may(x, z)) continue; if (q < 0.46) { const big = 0.5 + R_() * 0.6; if (!bright(x, z)) put('mossbed', x, z, big, { sink: 0.01 }); } else if (q < 0.74) put('oxalis', x, z, 0.7 + R_() * 0.5); else if (q < 0.82) put('hardfern', x, z, 0.4 + R_() * 0.4); else if (q < 0.9) put('sprout', x, z, 0.6 + R_() * 0.6); else put('leaves', x, z, 0.7 + R_() * 0.4); }
        /* the wind blows last year's leaves against a lying trunk and leaves them there, and twigs with them: it lies in the floor, not on it */
        if (t.L && t.R > 0.12) for (let i = 0, m = Math.round(t.L * 3.4); i < m; i++) { const g = t.L * (i + R_()) / m, sd = (i % 2 ? 1 : -1) * (t.R * (0.86 + 0.25 * R_()) + R_() * R_() * 0.22), x = t.x + Math.cos(t.yaw) * g - Math.sin(t.yaw) * sd, z = t.z + Math.sin(t.yaw) * g + Math.cos(t.yaw) * sd; if (!may(x, z)) continue; put(R_() < 0.86 ? 'leaves' : 'twigs', x, z, 0.75 + R_() * 0.5); }
        if (!t.L && !t.stone && R_() < 0.6) for (let i = 0, n = 1 + (R_() * 3 | 0); i < n; i++) { const a = R_() * TAU, x = t.x + Math.cos(a) * (t.R + 0.04), z = t.z + Math.sin(a) * (t.R + 0.04); put('honeyfungus', x, z, 0.8 + R_() * 0.6); }
        if (t.L && R_() < 0.3) { const g = R_() * t.L, sd = (R_() < 0.5 ? 1 : -1) * (t.R + 0.03); put('honeyfungus', t.x + Math.cos(t.yaw) * g - Math.sin(t.yaw) * sd, t.z + Math.sin(t.yaw) * g + Math.cos(t.yaw) * sd, 0.7 + R_() * 0.5); }
      }
      /* the feet of the great trees */
      for (const t of trunksIn(ci, cj)) {
        /* dry twigs up the stem, as low as one's knee on a spruce, few and high on a beech */
        const st = t.T.stem, name = t.T.name, many = !st || st.length < 2 || /^(snag|leaner|windfall|birch|willow)/.test(name) ? 0 : /^(spruce|mast|fir)/.test(name) ? 9 + R_() * 9 : /^pine/.test(name) ? 3 + R_() * 4 : /^oak/.test(name) ? 2 + R_() * 4 : /^pole/.test(name) ? 3 + R_() * 5 : R_() < 0.55 ? 1 + R_() * 3 : 0;
        for (let i = 0; i < many; i++) { const y = (0.7 + 5.6 * Math.pow(R_(), /^(spruce|mast|fir|pole)/.test(name) ? 1 : 0.6)) / t.s; let k = 1; while (k < st.length - 1 && st[k][0] < y) k++; const A = st[k - 1], B_ = st[k], f = SK.clamp((y - A[0]) / (B_[0] - A[0]), 0, 1), mx = SK.mix(A[1], B_[1], f), mz = SK.mix(A[2], B_[2], f), r_ = SK.mix(A[3], B_[3], f), a = R_() * TAU, lx = mx + Math.sin(a) * r_ * 0.96, lz = mz + Math.cos(a) * r_ * 0.96, c = Math.cos(t.yaw), n_ = Math.sin(t.yaw), yy = t.y + y * t.s, lean_ = t.lean || [0, 0], bend = y * t.s - 3 * (1 - Math.exp(-y * t.s / 3));
          put('deadtwig', t.x + (c * lx + n_ * lz) * t.s * t.g + bend * lean_[0], t.z + (-n_ * lx + c * lz) * t.s * t.g + bend * lean_[1], 0.8 + R_() * 0.6, { yaw: t.yaw + a, y: yy }); hi = Math.max(hi, yy + 1); }
        if (t.R <= 0.14) continue; const W = SK.woodPlace(t.x, t.z, land.forest(t.x, t.z), 9), damp = Math.max(W.moss, W.fern * 0.8, W.herb * 0.6, 0.22), n = Math.round(6 * damp); for (let i = 0; i < n; i++) { const a = 2.6 + (R_() + R_() - 1) * 2.4, d = t.R * 1.15 + 0.05 + R_() * R_() * 0.6, x = t.x + Math.cos(a) * d, z = t.z + Math.sin(a) * d; if (!may(x, z)) continue; const what = R_() < 0.6 ? 'mossbed' : 'oxalis', big = 0.5 + R_() * 0.6; if (what === 'mossbed' && bright(x, z)) continue; put(what, x, z, big, { sink: 0.008 }); } }
    }
    SK.homeCell(put, x0, z0);
    /* the vegetable beds: rows across each garden */
    for (let g = 0; g < L.fields.length; g++) {
      const F = L.fields[g];
      if (F.kind !== 'cabbage' || Math.hypot(F.x - x0 - 2, F.z - z0 - 2) > Math.hypot(F.w, F.d) / 2 + 3) continue;
      const cs = Math.cos(F.yaw), sn = Math.sin(F.yaw), w = F.w, d = F.d;
      /* what grew in gardens here in 1565: nothing that came from America */ const sorts = ['cabbages', 'kohlrabi', 'onions', 'broadbeans', 'cabbages', 'carrots', 'peas', 'lettuce', 'beets', 'cabbages', 'leeks', 'broadbeans', 'radishes', 'cucumbers', 'kohlrabi', 'strawberries', 'beets', 'peas'], PACE = { cabbages: 0.56, kohlrabi: 0.38, onions: 0.2, tomatoes: 0.7, carrots: 0.2, peas: 0.42, lettuce: 0.34, beets: 0.3, leeks: 0.24, broadbeans: 0.5, radishes: 0.2, cucumbers: 0.95, strawberries: 0.34, pumpkins: 1.35, marigold: 0.34, knapweed: 0.36, johnswort: 0.34 };
      for (let k = Math.ceil(-w / 2 / 1.05 + 0.5); k * 1.05 < w / 2 - 0.5; k++) {
        const row = k + 40, sort = F.crop === 'flowers' ? ['marigold', 'knapweed', 'onions', 'johnswort', 'marigold', 'carrots'][row % 6] : sorts[(row + g * 5) % sorts.length];
        const pace = PACE[sort];
        const gr = SK.rng(g * 100 + row + 5);
        for (let q = -d / 2 + 0.5; q < d / 2 - 0.5; q += pace) {
          const uu = k * 1.05 + (gr() - 0.5) * 0.09, vv = q + (gr() - 0.5) * 0.07;
          const x = F.x + uu * cs + vv * sn, z = F.z - uu * sn + vv * cs;
          const size = 0.78 + gr() * 0.4, skip = gr() < 0.08, rank = gr() * 0.5 + 0.5, turn = gr() * TAU;
          const bed = F.crop === 'flowers'; if ((!skip || bed) && x >= x0 && x < x0 + CELL && z >= z0 && z < z0 + CELL) { put(sort, x, z, bed ? size * 1.15 : size, { yaw: turn, rank }); if (bed) put(sort, x + cs * (0.26 + 0.08 * turn / TAU), z - sn * (0.26 + 0.08 * turn / TAU), size * 1.05, { yaw: turn + 2, rank }); }
        }
      }
    }
    const out = [];
    for (const key of Object.keys(lists)) { const [kind, v] = key.split(':'); out.push({ kind, v: Number(v), data: new Float32Array(lists[key]) }); }
    return { lists: out, min: [x0 - 0.6, (out.length ? lo : 0) - 0.3, z0 - 0.6], max: [x0 + CELL + 0.6, (out.length ? hi : 0) + 1.9, z0 + CELL + 0.6] };
  };

  SK.module({
    name: 'plants', label: 'flowers, weeds and stones', order: 27,
    async build({ gl, engine, land, colliders }) {
      const G = SK.GROUND;
      if (!G || !G.ready) throw new Error('the ground maps are missing');
      plantClimbers();
      /* the ants build among conifers, where the morning sun comes in: one hill to every forty paces or so */
      { const r = SK.rng(6151), s = {}, trees = SK.trees.list, hills = (SK.ANTHILLS = []); for (let cz = -560; cz < 560; cz += 46) for (let cx = -560; cx < 560; cx += 46) for (let t = 0; t < 14; t++) { const x = cx + r() * 46, z = cz + r() * 46, f = land.forest(x, z), k = 0.75 + r() * 0.75; if (f.k < 0.45 || f.kind === 'birch') continue; G.sample(x, z, s); if (s.edge < 1.6 || s.worn > 0.1 || s.water < 2.5 || land.blocked(x, z, 1.2)) continue; const W = SK.woodPlace(x, z, f, s.water); if (W.sun < 0.15 || W.fern > 0.3 || trees.some((q) => Math.abs(q.x - x) < 1.5 && Math.abs(q.z - z) < 1.5)) continue; SK.climb('anthill', x, z, r() * TAU, k, G.height(x, z) - 0.05); colliders.addCircle(x, z, 0.5 * k); hills.push([x, z]); break; } }
      const res = await fetch('assets/flora.bin'); if (!res.ok) throw new Error('assets/flora.bin is missing');
      const buf = await res.arrayBuffer(), n0 = new DataView(buf).getUint32(0, true), lib = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n0)));
      const part = ([at, len]) => new Uint8Array(buf, 4 + n0 + at, len), picture = (r) => createImageBitmap(new Blob([part(r)], { type: 'image/webp' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
      const array = async (list, size, srgb) => {
        const pics = await Promise.all(list.map(picture)), tex = gl.createTexture(); gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
        gl.texStorage3D(gl.TEXTURE_2D_ARRAY, Math.log2(size) + 1, srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, size, size, pics.length);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        pics.forEach((p, i) => { gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, size, size, 1, gl.RGBA, gl.UNSIGNED_BYTE, p); p.close(); }); gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
        for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, v);
        const aniso = gl.getExtension('EXT_texture_filter_anisotropic'); if (aniso) gl.texParameterf(gl.TEXTURE_2D_ARRAY, aniso.TEXTURE_MAX_ANISOTROPY_EXT, (SK.sown && SK.sown('sharp') ? 8 : 4));
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, null); return tex;
      };
      const floraC = await array([...lib.layers, ...lib.plants.filter((p) => p.c)].map((p) => p.c), 512, true), floraN = await array(lib.plants.filter((p) => p.n).map((p) => p.n), 256, false);
      const grownOf = (name, v, li) => { const p = lib.plants.find((q) => q.name === name && q.variant === v); return { vertices: part(p.levels[li].v), indices: part(p.levels[li].i), count: p.levels[li].i[1] / 4 }; };
      const program = new SK.Program(gl, VS(G), FS(G), 'plants');
      const casting = new SK.Program(gl, VS(G), `in vec2 vUv; flat in float vLayer; flat in int vKind; uniform mediump sampler2DArray uFloraC; uniform float uLeafLayers; void main(){ if (vKind != 9 && vKind != 10) return; if (texture(uFloraC, vec3(vUv, vLayer + (vKind == 10 ? uLeafLayers : 0.0))).a < 0.4) discard; }`, 'plants-shadow');
      const unit = (u, tex) => { gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex); };
      /* every kind: its variants, each a full shape and a far shape with their own lists */
      const batches = new Map();
      for (const name of NAMES) {
        const k = KINDS[name];
        for (let v = 0; v < k.variants; v++) {
          const levels = [false, true].map((lite) => {
            let geo; if (k.grown) geo = grownOf(name, v, lite ? 1 : 0); else { const b = SK.mesh(), r = SK.rng(1000 + NAMES.indexOf(name) * 31 + v * 7); LITE = lite; SPECIES[name](b, r, lite); LITE = true; geo = b.build(); }
            const vbo = gl.createBuffer(), ibo = gl.createBuffer(), inst = gl.createBuffer(), vao = gl.createVertexArray();
            gl.bindVertexArray(vao);
            gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, geo.vertices, gl.STATIC_DRAW);
            const at = (loc, size, type, norm, off) => { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, type, norm, 32, off); };
            at(0, 3, gl.FLOAT, false, 0); at(1, 4, gl.BYTE, true, 12); at(2, 2, gl.FLOAT, false, 16); at(3, 4, gl.UNSIGNED_BYTE, true, 24); at(4, 4, gl.UNSIGNED_BYTE, true, 28);
            gl.bindBuffer(gl.ARRAY_BUFFER, inst);
            for (let c = 0; c < 2; c++) { gl.enableVertexAttribArray(5 + c); gl.vertexAttribPointer(5 + c, 4, gl.FLOAT, false, STRIDE * 4, c * 16); gl.vertexAttribDivisor(5 + c, 1); }
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geo.indices, gl.STATIC_DRAW);
            gl.bindVertexArray(null);
            return { vao, inst, vbo, ibo, count: geo.count, data: new Float32Array(STRIDE * 64), n: 0 };
          });
          const batch = { name, kind: k, levels };
          /* the shadow of a near plant is thrown by its pictures: eight triangles for five thousand */
          batch.small = !(k.grown || k.cast);      /* the low ones throw theirs into the two finest maps only (the second as well: where the maps meet, a sward of herbs lost its shade) */
          if (levels[1]) { const [near, far] = levels, vao = (batch.cast = gl.createVertexArray()); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, far.vbo); const at = (loc, size, type, norm, off) => { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, type, norm, 32, off); }; at(0, 3, gl.FLOAT, false, 0); at(1, 4, gl.BYTE, true, 12); at(2, 2, gl.FLOAT, false, 16); at(3, 4, gl.UNSIGNED_BYTE, true, 24); at(4, 4, gl.UNSIGNED_BYTE, true, 28); gl.bindBuffer(gl.ARRAY_BUFFER, near.inst); for (let c = 0; c < 2; c++) { gl.enableVertexAttribArray(5 + c); gl.vertexAttribPointer(5 + c, 4, gl.FLOAT, false, STRIDE * 4, c * 16); gl.vertexAttribDivisor(5 + c, 1); } gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, far.ibo); gl.bindVertexArray(null); }
          /* the same cast shape again, once for each map, over its own list of plants: the ones the sun sees, not the ones the eye sees */
          if (levels[1]) { const far = levels[1]; batch.sun = [0, 1, 2, 3].map(() => { const vao = gl.createVertexArray(), inst = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, far.vbo); const at = (loc, size, type, norm, off) => { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, type, norm, 32, off); }; at(0, 3, gl.FLOAT, false, 0); at(1, 4, gl.BYTE, true, 12); at(2, 2, gl.FLOAT, false, 16); at(3, 4, gl.UNSIGNED_BYTE, true, 24); at(4, 4, gl.UNSIGNED_BYTE, true, 28); gl.bindBuffer(gl.ARRAY_BUFFER, inst); for (let c = 0; c < 2; c++) { gl.enableVertexAttribArray(5 + c); gl.vertexAttribPointer(5 + c, 4, gl.FLOAT, false, STRIDE * 4, c * 16); gl.vertexAttribDivisor(5 + c, 1); } gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, far.ibo); gl.bindVertexArray(null); return { vao, inst, n: 0, data: new Float32Array(STRIDE * 64) }; }); }
          batch.name = name; batches.set(name + ':' + v, batch);
        }
      }

      const cells = new Map();
      const cellAt = (i, j) => {
        const key = (i + 512) * 1024 + (j + 512);
        let c = cells.get(key);
        if (!c) {
          c = buildCell(i, j);
          for (const l of c.lists) l.batch = batches.get(l.kind + ':' + l.v);
          cells.set(key, c);
        }
        return c;
      };
      if (SK.PROFILE.far < 1) for (const n of NAMES) { KINDS[n].reach *= SK.PROFILE.far; KINDS[n].lod *= SK.PROFILE.far; }
      const FAR = Math.max(...NAMES.map((n) => KINDS[n].reach)), CASTS = Math.max(...NAMES.map((n) => KINDS[n].lod)) * 0.72 * 1.25 * 1.06 + 0.9 + 0.1;      /* CASTS: the farthest a plant can stand and still be in its near shape (gather, sunGather) */
      const last = { pos: [1e9, 0, 0], dir: [0, 0, 0] };
      const tally = (SK.FLORA = { tally: { draws: 0, tris: 0, instances: 0 }, built: () => cells.size,
        /* where a kind stands round a spot, nearest first (for looking at it) */
        find: (kind, x, z, R) => { const out = []; for (let j = Math.floor((z - R) / CELL); j <= (z + R) / CELL; j++) for (let i = Math.floor((x - R) / CELL); i <= (x + R) / CELL; i++) for (const l of cellAt(i, j).lists) if (l.kind === kind) for (let k = 0; k < l.data.length; k += STRIDE) out.push([l.data[k], l.data[k + 1], l.data[k + 2]]); return out.sort((a, b) => Math.hypot(a[0] - x, a[2] - z) - Math.hypot(b[0] - x, b[2] - z)); } }).tally;

      /* A new square takes a third of a millisecond to lay out, and a turn of the head can ask for a hundred. So they are laid
         out beforehand, a few at every picture, ring by ring round the walker; what is still missing far off when it is
         wanted comes with the next pictures */
      const ring = { i: 1e9, j: 1e9, todo: [], at: 0 }; let missing = false;
      const beforehand = (cam, ms) => {
        const ci = Math.floor(cam[0] / CELL), cj = Math.floor(cam[2] / CELL), R = Math.ceil(FAR / CELL);
        if (Math.abs(ci - ring.i) + Math.abs(cj - ring.j) > 2) { ring.i = ci; ring.j = cj; ring.at = 0; ring.todo = []; for (let j = cj - R; j <= cj + R; j++) for (let i = ci - R; i <= ci + R; i++) { const x = i * CELL, z = j * CELL, d = Math.hypot(x + CELL / 2 - cam[0], z + CELL / 2 - cam[2]); if (d > FAR + CELL || x < -634 || z < -634 || x > 630 || z > 630 || cells.has((i + 512) * 1024 + (j + 512))) continue; ring.todo.push([i, j, d]); } ring.todo.sort((a, b) => a[2] - b[2]); }
        const until = performance.now() + ms; while (ring.at < ring.todo.length && performance.now() < until) { const c = ring.todo[ring.at++]; cellAt(c[0], c[1]); }
      };
      const gather = (frameNow) => {
        const until = performance.now() + (frameNow.cut || frameNow.forceShadows ? 1e9 : 4); missing = false;
        const cam = frameNow.camPos, planes = frameNow.planes;
        for (const b of batches.values()) for (const l of b.levels) l.n = 0;
        const R = Math.ceil(FAR / CELL);
        const ci = Math.floor(cam[0] / CELL), cj = Math.floor(cam[2] / CELL);
        const M = G.MAP;
        const found = [];
        const side = new Float32Array(24); for (let i = 0; i < 6; i++) { const p = planes[i], w = Math.hypot(p[0], p[1], p[2]) || 1; for (let q = 0; q < 4; q++) side[i * 4 + q] = p[q] / w; }
        for (let j = cj - R; j <= cj + R; j++) for (let i = ci - R; i <= ci + R; i++) {
          const x = i * CELL, z = j * CELL;
          if (x < -634 || z < -634 || x > 630 || z > 630) continue;
          const d = Math.hypot(Math.max(x - cam[0], 0, cam[0] - x - CELL), Math.max(z - cam[2], 0, cam[2] - z - CELL));
          if (d > FAR) continue;
          /* a rough look first, so cells behind the camera are never even laid out */
          const y = G.height(x + 2, z + 2);
          const m_ = 1.6 + d * 0.045;      /* as far as the view can turn before this list is made anew */
          if (!SK.m4.visibleBox(planes, x - m_, y - 4, z - m_, x + CELL + m_, y + 5, z + CELL + m_)) continue;
          found.push({ i, j, d, y });
        }
        found.sort((a, b) => a.d - b.d);
        for (const f of found) {
          if (f.d > 14 && performance.now() > until && !cells.has((f.i + 512) * 1024 + (f.j + 512))) { missing = true; continue; }
          const c = cellAt(f.i, f.j);
          if (!c.lists.length) continue;
          const d = Math.hypot(f.d, Math.max(c.min[1] - cam[1], 0, cam[1] - c.max[1]));
          for (const l of c.lists) {
            const b = l.batch;
            if (d > b.kind.reach) continue;
            /* Which shape a plant shows, whether it is near enough to show at all and whether it stands in the view is settled here, plant by plant,
               by the very sums the shader does, with room for the step one may take before the list is made anew. Both shapes of every plant used to
               go to the card, some three million triangles a picture, to be thrown away there */
            const D = l.data, K = b.kind, A = b.levels[0], Z = b.levels[1], all = D.length;
            for (const q of [A, Z]) { const need = q.n * STRIDE + all; if (need > q.data.length) { const bigger = new Float32Array(Math.max(need, q.data.length * 2)); bigger.set(q.data.subarray(0, q.n * STRIDE)); q.data = bigger; } }
            const deep = f.d > 6 ? 1 : 0;
            for (let o = 0; o < all; o += STRIDE) {
              const dx = D[o] - cam[0], dy = D[o + 1] - cam[1], dz = D[o + 2] - cam[2], far = Math.sqrt(dx * dx + dy * dy + dz * dz), roll = D[o + 5]; if (far > K.reach * (0.66 + 0.34 * roll) + 1.5) continue;
              if (deep) { const r = 2.6 + far * 0.045; let out = false; for (let q = 0; q < 24; q += 4) if (side[q] * D[o] + side[q + 1] * D[o + 1] + side[q + 2] * D[o + 2] + side[q + 3] < -r) { out = true; break; } if (out) continue; }
              const turn = roll * 7.13, fine = K.lod * 0.72 * (0.9 + 0.35 * (turn - Math.floor(turn)));
              if (far < fine * 1.06 + 0.9) { for (let q = 0; q < STRIDE; q++) A.data[A.n * STRIDE + q] = D[o + q]; A.n++; }
              if (far > fine * 0.94 - 0.9) { for (let q = 0; q < STRIDE; q++) Z.data[Z.n * STRIDE + q] = D[o + q]; Z.n++; }
            }
          }
        }
        for (const b of batches.values()) for (const l of b.levels) {
          if (!l.n) continue;
          gl.bindBuffer(gl.ARRAY_BUFFER, l.inst);
          gl.bufferData(gl.ARRAY_BUFFER, l.data.subarray(0, l.n * STRIDE), gl.DYNAMIC_DRAW);
        }
      };

      /* SHADOW CASTERS BY THE SUN'S OWN VIEW. The shadow was thrown by the list made for the eye, so a plant just out of the picture threw none into it.
         Here each map (and the sky's eye, slot 3) has its own list, made against that map's box, of every near plant whose shadow can fall in it.
         Which shape counts as near is decided by the very test the eye's list uses. Made anew only when the map has moved or the walker has gone 0.7 m */
      const sunSix = SK.m4.sixPlanes(), sunSide = new Float32Array(24), sunKept = [0, 1, 2, 3].map(() => ({ sun: [0, 0, 0], cam: [1e9, 0, 0] }));
      const sunGather = (frameNow, vp, index, slot) => {
        /* the maps follow the walker a texel at a time (the sky's eye nearly every picture): what counts is how far the walker went and whether the sun turned, never the exact box */
        const k = sunKept[slot], cam = frameNow.camPos, sd = frameNow.sky.sunDir; if (!frameNow.cut && !frameNow.forceShadows && !missing && Math.hypot(cam[0] - k.cam[0], cam[1] - k.cam[1], cam[2] - k.cam[2]) < 0.7 && Math.hypot(sd[0] - k.sun[0], sd[1] - k.sun[1], sd[2] - k.sun[2]) < 0.004) return;
        k.cam[0] = cam[0]; k.cam[1] = cam[1]; k.cam[2] = cam[2]; k.sun[0] = sd[0]; k.sun[1] = sd[1]; k.sun[2] = sd[2];
        const planes = SK.m4.frustum(vp, sunSix); for (let i = 0; i < 6; i++) { const p = planes[i], w = Math.hypot(p[0], p[1], p[2]) || 1; for (let q = 0; q < 4; q++) sunSide[i * 4 + q] = p[q] / w; }
        for (const b of batches.values()) if (b.sun) b.sun[slot].n = 0;
        /* only plants in their near shape cast (the test below), and none of those stands farther than CASTS: no need to look at the cells out to 73 m */
        const R = Math.ceil(CASTS / CELL), ci = Math.floor(cam[0] / CELL), cj = Math.floor(cam[2] / CELL);
        for (let j = cj - R; j <= cj + R; j++) for (let i = ci - R; i <= ci + R; i++) {
          const c = cells.get((i + 512) * 1024 + (j + 512)); if (!c || !c.lists.length) continue;
          const d = Math.hypot(Math.max(c.min[0] - cam[0], 0, cam[0] - c.max[0]), Math.max(c.min[2] - cam[2], 0, cam[2] - c.max[2])); if (d > CASTS) continue;
          if (!SK.m4.visibleBox(planes, c.min[0], c.min[1], c.min[2], c.max[0], c.max[1], c.max[2])) continue;
          for (const l of c.lists) {
            const b = l.batch; if (!b || !b.sun || (b.small && index > 1)) continue; const K = b.kind, D = l.data, all = D.length, S = b.sun[slot];
            if (S.n * STRIDE + all > S.data.length) { const bigger = new Float32Array(Math.max(S.n * STRIDE + all, S.data.length * 2)); bigger.set(S.data.subarray(0, S.n * STRIDE)); S.data = bigger; }
            for (let o = 0; o < all; o += STRIDE) {
              const dx = D[o] - cam[0], dy = D[o + 1] - cam[1], dz = D[o + 2] - cam[2], far = Math.sqrt(dx * dx + dy * dy + dz * dz), roll = D[o + 5], turn = roll * 7.13, fine = K.lod * 0.72 * (0.9 + 0.35 * (turn - Math.floor(turn)));
              if (far > K.reach * (0.66 + 0.34 * roll) + 1.5 || far >= fine * 1.06 + 0.9) continue;
              let out = false; for (let q = 0; q < 24; q += 4) if (sunSide[q] * D[o] + sunSide[q + 1] * D[o + 1] + sunSide[q + 2] * D[o + 2] + sunSide[q + 3] < -1.6) { out = true; break; } if (out) continue;      /* 1.6 m to spare: a plant's own size and the 0.7 m the walker may go before the list is made anew */
              for (let q = 0; q < STRIDE; q++) S.data[S.n * STRIDE + q] = D[o + q]; S.n++;
            }
          }
        }
        for (const b of batches.values()) if (b.sun && b.sun[slot].n) { const S = b.sun[slot]; gl.bindBuffer(gl.ARRAY_BUFFER, S.inst); gl.bufferData(gl.ARRAY_BUFFER, S.data.subarray(0, S.n * STRIDE), gl.DYNAMIC_DRAW); }
        gl.bindBuffer(gl.ARRAY_BUFFER, null);
      };

      engine.addCustom({
        name: 'plants', plates: true,
        draw(frameNow) {
          const cam = frameNow.camPos, vp = frameNow.viewProj;
          const dir = [vp[3], vp[7], vp[11]];
          if (missing || Math.hypot(cam[0] - last.pos[0], cam[1] - last.pos[1], cam[2] - last.pos[2]) > 0.7 || Math.hypot(dir[0] - last.dir[0], dir[1] - last.dir[1], dir[2] - last.dir[2]) > 0.03) {
            gather(frameNow);
            last.pos = cam.slice(); last.dir = dir;
          }
          beforehand(cam, SK.PROFILE.phone ? 0.6 : 1.5);
          program.use(); engine.bindFrame(program);
          G.bind(gl, program, true);
          unit(14, floraN); unit(15, floraC); program.set('uFloraN', 14).set('uFloraC', 15).set('uLeafLayers', lib.layers.length);
          gl.disable(gl.CULL_FACE);
          tally.draws = 0; tally.tris = 0; tally.instances = 0;
          for (const b of batches.values()) {
            for (let li = 0; li < 2; li++) {
              const l = b.levels[li];
              if (!l.n) continue;
              if (SK.CHECK === 5) program.set('uWho', SK.who(b.name || 'plants'));
              program.set('uTall', b.kind.tall || 0.34).set('uLie', b.kind.lie ? 1 : 0).set('uReach', b.kind.reach).set('uSway', b.kind.sway).set('uLod', b.kind.lod * 0.72).set('uLevel', li).set('uTaps', li === 0 ? 4 : 2).set('uAlbedo', 8);
              gl.bindVertexArray(l.vao);
              gl.drawElementsInstanced(gl.TRIANGLES, l.count, gl.UNSIGNED_INT, 0, l.n);
              engine.stats.drawCalls++; engine.stats.triangles += (l.count / 3) * l.n;
              tally.draws++; tally.tris += (l.count / 3) * l.n; tally.instances += l.n; if (tally.by) { const q = tally.by[b.name + li] || (tally.by[b.name + li] = [0, 0, l.count / 3]); q[0] += l.n; q[1] += l.n * l.count / 3; }
            }
          }
          gl.bindVertexArray(null);
          unit(14, null); unit(15, null);
          G.unbind(gl);
        },
        castShadow: true,
        sways: true,
        drawShadow(frameNow, vp, index, slice) {
          if (index > 2) return;
          const slot = slice === -2 ? 3 : index; sunGather(frameNow, vp, index, slot);
          casting.use(); engine.bindFrame(casting); G.bind(gl, casting, true); casting.set('uViewProj', vp).set('uLeafLayers', lib.layers.length); unit(15, floraC); casting.set('uFloraC', 15); gl.disable(gl.CULL_FACE);
          for (const b of batches.values()) { if (!b.sun || (b.small && index > 1) || !b.sun[slot].n) continue; casting.set('uTall', 0.34).set('uLie', b.kind.lie ? 1 : 0).set('uReach', b.kind.reach).set('uSway', b.kind.sway).set('uLod', b.kind.lod * 0.72).set('uLevel', 2); gl.bindVertexArray(b.sun[slot].vao); gl.drawElementsInstanced(gl.TRIANGLES, b.levels[1].count, gl.UNSIGNED_INT, 0, b.sun[slot].n); }
          gl.bindVertexArray(null); unit(15, null);
        },
      });
      /* in front of the ground in the drawing order, behind nothing */
      const mine = engine.customs.pop();
      engine.customs.splice(1, 0, mine);
    },
  });
})();
