/* The ground maps: the whole valley at quarter-metre steps, made on all cores at start.
   Height, ways, what covers the earth, what grows on it. One set of data serves the terrain
   mesh, the grass, the plants, the water, footsteps and collision (SK.GROUND). */
(() => {
  'use strict';
  const SK = window.SK;
  const N = 2560, STEP = 0.5, X0 = -639.75;      /* one walks to 486 m: the true ground goes on 150 m past that */

  /* runs in a worker: rows j0..j1 of every map */
  const bakeJob = (N, STEP, X0, j0, j1) => {
    const SK = self.SK, land = SK.land, L = SK.LAYOUT, { clamp, smooth, mix } = SK, n2 = SK.noise2, fbm = SK.fbm;
    const rows = j1 - j0, H = new Float32Array(N * rows), A = new Uint8Array(N * rows * 4), B = A.slice(), C = A.slice(), D = A.slice(), E = A.slice(), F = new Uint8Array(N * rows * 2), W = A.slice(), K = new Float64Array(N * rows);      /* K: how wooded it is here, as the land itself says it. Asked again for every spot by lifeAt (25-forest) it was seven seconds of every loading */
    /* heights first, with a row and a column to spare, so the steepness of every spot is known */
    const W1 = N + 1, HH = new Float32Array(W1 * (rows + 1));
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= N; i++) HH[j * W1 + i] = land.exact(X0 + i * STEP, X0 + (j0 + j) * STEP);
    /* In the village one yard lies higher than the next. No earth stands there as a wall: what was cut or heaped up has long since slid to
       a slope that turf holds. Each pass looks one point further, so as many rows are worked out beyond the strip as there are passes, and strips meet */
    { const PASS = 14, i0 = Math.max(1, Math.floor((-262 - X0) / STEP)), i1 = Math.min(N - 1, Math.ceil((10 - X0) / STEP)), zA = -410, zB = -140, za = X0 + j0 * STEP, zb = X0 + j1 * STEP;
      if (zb > zA && za < zB) {
        const w = i1 - i0 + 1, h_ = rows + 1 + PASS * 2; let P = new Float32Array(w * h_), Q = new Float32Array(w * h_); const M = new Float32Array(w * h_), T = new Float32Array(w * h_);
        for (let j = 0; j < h_; j++) for (let i = 0; i < w; i++) {
          const x = X0 + (i0 + i) * STEP, jj = j - PASS, z = X0 + (j0 + jj) * STEP, k = j * w + i, r = land.riverDist(x, z), c = land.cragShape(x, z);
          P[k] = jj >= 0 && jj <= rows ? HH[jj * W1 + i0 + i] : land.exact(x, z); let m = smooth(5, 9, r.d - r.half) * (1 - smooth(0.005, 0.05, c ? c.k : 0)) * smooth(0, 10, Math.min(x + 262, 10 - x, z - zA, zB - z));
          if (m > 0) for (const p of land.plotsNear(x, z)) m *= smooth(0.1, 0.7, SK.plotDistance(p, x, z).d);
          M[k] = m * 0.23; T[k] = STEP * (0.40 + 0.22 * n2(x / 8, z / 8, 941));
        }
        for (let n = 0; n < PASS; n++) { Q.set(P); for (let j = 1; j < h_ - 1; j++) for (let i = 1; i < w - 1; i++) { const k = j * w + i; if (M[k] <= 0) continue; let d = 0; for (const o of [1, -1, w, -w]) { const v = P[k + o] - P[k], e = Math.abs(v) - T[k]; if (e > 0) d += v > 0 ? e : -e; } if (d) Q[k] = P[k] + d * M[k]; } const s = P; P = Q; Q = s; }
        for (let j = 0; j <= rows; j++) for (let i = 0; i < w; i++) HH[j * W1 + i0 + i] = P[(j + PASS) * w + i];
      } }
    const z0 = X0 + j0 * STEP, z1 = X0 + j1 * STEP, walls = L.walls.filter((w) => Math.min(w.a[1], w.b[1]) < z1 + 3 && Math.max(w.a[1], w.b[1]) > z0 - 3);
    const wallDist = (x, z) => { let d = 9; for (const w of walls) { const ax = w.a[0], az = w.a[1], bx = w.b[0] - ax, bz = w.b[1] - az; if (x < Math.min(ax, ax + bx) - 3 || x > Math.max(ax, ax + bx) + 3) continue; const t = clamp(((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz), 0, 1); d = Math.min(d, Math.hypot(x - ax - bx * t, z - az - bz * t)); } return d; };
    const put = (T, k, a, b, c, d) => { T[k] = clamp(a * 255 + 0.5, 0, 255); T[k + 1] = clamp(b * 255 + 0.5, 0, 255); T[k + 2] = clamp(c * 255 + 0.5, 0, 255); T[k + 3] = clamp(d * 255 + 0.5, 0, 255); };
    const toned = [0, 0, 0];
    /* how near a farmstead is, from 1 inside it to 0 four metres off */
    const toft_ = new Map(), toftCell = (a, b) => { const key = a * 8192 + b; let v = toft_.get(key); if (v === undefined) { v = 0; for (let t = -1; t <= 1 && !v; t++) for (let s = -1; s <= 1; s++) if (land.toftAt((a + s) * 2, (b + t) * 2)) { v = 1; break; } toft_.set(key, v); } return v; };
    const toftNear = (x, z) => { const a = Math.floor(x / 2), b = Math.floor(z / 2), u = x / 2 - a, v = z / 2 - b; return mix(mix(toftCell(a, b), toftCell(a + 1, b), u), mix(toftCell(a, b + 1), toftCell(a + 1, b + 1), u), v); };
    /* where a great tree once blew over its roots tore a pit, and the earth they held has sunk to a mound beside it */
    const pit_ = (x, z) => { const a = Math.floor(x / 11), b = Math.floor(z / 11); let v = 0; for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) { if (SK.hash2(a + p, b + q, 931) > 0.42) continue; const cx = (a + p + 0.2 + 0.6 * SK.hash2(a + p, b + q, 933)) * 11, cz = (b + q + 0.2 + 0.6 * SK.hash2(a + p, b + q, 935)) * 11, t = SK.hash2(a + p, b + q, 937) * 6.283, u = (x - cx) * Math.cos(t) + (z - cz) * Math.sin(t), w = (z - cz) * Math.cos(t) - (x - cx) * Math.sin(t), s = 0.6 + 0.7 * SK.hash2(a + p, b + q, 939); v += s * (0.5 * Math.exp(-((u - 0.9) ** 2) / 0.9 - (w * w) / 2.4) - 0.42 * Math.exp(-((u + 0.8) ** 2) / 1.1 - (w * w) / 1.9)); } return v; };
    for (let j = j0; j < j1; j++) for (let i = 0; i < N; i++) {
      const x = X0 + i * STEP, z = X0 + j * STEP, q = (j - j0) * N + i, k = q * 4;
      const hk = (j - j0) * W1 + i; let h = HH[hk];
      const road = land.roadDist(x, z), river = land.riverDist(x, z), shore = land.pondShore(x, z);
      /* between the houses a street is as wide as carts and cattle have made it: broad here,
         pinched there, its edge wandering in and out of the turf */
      const town = 1 - smooth(95, 150, Math.hypot((x + 105) * 0.9, z + 268));
      /* out in the country one cart went at a time: the trodden part is half as wide as the room left for the way, and the grass has the rest */
      const atBridge = L.bridge.x === undefined ? 0 : smooth(15, 8.4, Math.hypot(x - L.bridge.x, z - L.bridge.z)), lean_ = mix(road.width > 2.4 ? 0.98 : road.width > 1.7 ? 0.98 : 0.9, road.width > 2.4 ? 0.82 : 0.9, Math.max(town, atBridge));
      let hw = road.width / 2 * lean_ + (road.width > 1.8 ? town * (-0.32 + 0.72 * smooth(0.36, 0.78, n2(x / 15, z / 15, 153) * 0.7 + n2(x / 4.5, z / 4.5, 155) * 0.3)) * (road.width > 2.4 ? 1 : 0.5) : 0) + (1 - town * 0.6) * Math.min(road.width, 3) * 0.34 * (n2(x / 12, z / 12, 373) * 0.65 + n2(x / 4.1, z / 4.1, 374) * 0.35 - 0.46) + (road.width > 1.6 ? 0.55 * smooth(0.6, 0.78, n2(x / 9 + 7, z / 9, 377)) * (1 - town) : 0);
      const wob = n2(x * 1.3, z * 1.3, 51) - 0.5, wob2 = n2(x * 0.42, z * 0.42, 57) - 0.5;
      /* water: metres above the nearest water level and beside it */
      let water = Math.min(river.d - river.half - 0.4, shore);
      const lv = river.d < river.half + 4 ? river.level : shore < 4 ? L.pond.level : -99;
      if (lv > -90) water = h < lv ? Math.min(-0.1, (h - lv)) : Math.min(water < 0 ? 0.1 : water, (h - lv) * 3 + Math.max(0, water) * 0.5);
      /* Nobody drew this way with a ruler. Where a puddle stood the carts went round it, and the way has a belly on that side; where the ground is firm it draws
         together; each side for itself. Two ways that meet run into one another in a wide trodden corner. And between the lines the wheels
         keep to, long narrow backs of turf are left over */
      let isle = 0, meet = 0, soaked = 0, bared = 0, lat = road.d * (road.side || 1);
      const line_ = road.d - road.width / 2;      /* metres from the way as it was first drawn, before its edge began to wander: ditches and banks follow this, so they run on without a break */
      if (road.line && road.d < 9) {
        const id_ = road.line.width * 7.3 + road.line.id.length * 3.1, a_ = road.along, big_ = smooth(1.3, 2.5, road.width), free_ = (1 - atBridge) * (road.line.grade ? 0.3 : 1) * (1 - 0.55 * town), bay = (s) => smooth(0.56, 0.74, n2(a_ / 26 + s * 57, id_ + 9, 881));
        const out_ = (s) => free_ * (big_ * (-0.2 + 0.85 * smooth(0.2, 0.85, n2(a_ / 19 + s * 31, id_, 883)) + 1.0 * bay(s)) + (0.18 + 0.2 * big_) * (n2(a_ / 4.6 + s * 11, id_ + 5, 885) - 0.5) * 1.5);
        const eR = Math.max(0.28, hw + out_(1)), eL = Math.max(0.28, hw + out_(2)), mid = (eR - eL) / 2, was = lat, hw0 = hw; hw = Math.min(3.6, (eR + eL) / 2); lat -= mid; road.d = Math.abs(lat);
        let e_ = road.d - hw; const e0 = e_; land.roadsNear(x, z, (r, d) => { if (r === road.line) return; const o = d - r.width * 0.47, k = 3.4; meet = Math.max(meet, smooth(4.5, 1.2, o)); const q = Math.max(k - Math.abs(e_ - o), 0) / k; e_ = Math.min(e_, o) - q * q * k * 0.25; }); hw = Math.min(3.9, hw + e0 - e_);
        const back = (n2(a_ / 8.5 + id_, (was + (n2(a_ / 12, id_ + 3, 889) - 0.5) * 1.8) / 0.78 + 40, 891) * 0.72 + n2(a_ / 2.3, was / 0.5 + 70, 893) * 0.28), room = smooth(1.15, 1.6, hw) * free_ * (1 - town * 0.6);
        isle = smooth(0.50, 0.64, back) * room * smooth(-0.3, -0.75, e_);
        { const K_ = SK.wayKind(road.line, a_), side_ = (n2(x / 2.6, z / 2.6, 947) - 0.5) * 0.7; const dry_ = L.bridge.x === undefined ? 1 : smooth(9, 24, Math.hypot(x - L.bridge.x, z - L.bridge.z)); soaked = dry_ * clamp(K_.wet * 1.15 + side_ * smooth(0.05, 0.4, K_.wet), 0, 1); bared = clamp(K_.stony * 1.15 + side_ * smooth(0.05, 0.4, K_.stony), 0, 1);
          /* grass down the middle, in the village too: wheels run on either side of it */
          if (road.width > 1.9) isle = Math.max(isle, Math.max(K_.green, smooth(0.36, 0.50, n2(a_ / 8, id_ + 21, 957)) * (1 - 0.75 * K_.wet)) * (1 - atBridge) * smooth(1.0, 1.3, hw) * smooth(0.60, 0.24, Math.abs(was + (n2(a_ / 7, id_, 949) - 0.5) * 0.7) + (n2(a_ / 1.3, was * 1.4, 951) - 0.5) * 0.5) * smooth(0.22, 0.40, n2(a_ / 2.7, id_ + 4, 953))); }
        /* in the village street: knots of knotgrass and plantain where no wheel goes, closer together towards its sides */
        if (town > 0.05 && road.width > 1.9) { const w_ = Math.abs(was), t_ = smooth(0.60, 0.70, n2(x / 1.9, z / 1.9, 961) * 0.62 + n2(x / 0.62, z / 0.62, 963) * 0.30 + 0.21 * smooth(0.8, 2.0, w_) + 0.27 * smooth(0.50, 0.14, w_) * smooth(0.34, 0.56, n2(a_ / 9, id_ + 77, 967)));      /* along the middle, where neither wheel nor hoof goes, it holds for some steps together and then breaks off */ isle = Math.max(isle, 0.95 * t_ * town * (1 - atBridge) * smooth(0.0, 0.25, Math.abs(w_ - 0.74))); }
        for (const s of [1, 2]) { const b_ = bay(s), at = (s === 1 ? 1 : -1) * (hw0 + 0.35 + 0.5 * n2(a_ / 9, id_ + s * 13, 895)); if (b_ > 0.25) isle = Math.max(isle, smooth(0.25, 0.6, b_) * big_ * free_ * smooth(0.62, 0.22, Math.abs(was - at) + (n2(a_ / 1.9, id_ + s, 897) - 0.5) * 0.4) * smooth(0.26, 0.42, n2(a_ / 5.5, id_ + s * 19, 899))); }
      }
      const edge = road.d - hw, span = L.bridge.x === undefined ? 0 : smooth(15, 8.4, Math.hypot(x - L.bridge.x, z - L.bridge.z));
      /* a yard is trodden along its ways and before its doors; between them grass holds on */
      let worn = land.yardAt(x, z);
      if (worn > 0.02) worn = Math.max(land.trailAt(x, z) * 0.95, worn * smooth(0.44, 0.6, n2(x / 3.7, z / 3.7, 149) * 0.5 + n2(x / 1.3, z / 1.3, 151) * 0.22 + n2(x / 7.5, z / 7.5, 153) * 0.18 + worn * 0.12 - 0.04));      /* grass islands hold on in the yard wherever feet and wheels seldom pass */
      const f = land.forest(x, z); K[q] = f.k; const field_ = land.fieldAt(x, z), field = field_ && edge < 1 ? { ...field_, k: field_.k * smooth(0.0, 0.7, edge) } : field_, crag = land.cragShape(x, z);
      const steep = Math.hypot(HH[hk + 1] - h, HH[hk + W1] - h) / STEP;
      /* the plough's furrows; ruts and prints are finer still and live in 21a */
      if (field && field.k > 0.02) { h += field.k * (field.kind === 'plough' ? 0.09 : 0.03) * (n2(x * 0.7, z * 0.7, 145) - 0.5); }
      if (worn > 0.05 && edge > 0) h += smooth(0.05, 0.4, worn) * (0.07 * (n2(x * 0.9, z * 0.9, 147) - 0.5) + 0.1 * (n2(x / 4.2, z / 4.2, 155) - 0.5) + 0.018 * (n2(x * 3.1, z * 3.1, 159) - 0.5));      /* a yard is never level: trodden hollows, humps round old stones, the lie of the land under it */
      /* every way has sunk into the land it crosses, deepest where carts labour uphill */
      if (line_ < 2.2 && road.width > 1.2) h -= (0.12 + 0.10 * smooth(0.35, 0.75, n2(x / 31, z / 31, 375)) * (1 - town * 0.4) + 0.05 * smooth(0.06, 0.2, steep) * (1 - town)) * (1 - smooth(-0.7, 1.5, line_)) * smooth(0.7, 1.8, water) * (1 - span);
      /* the bed itself: worn hollows where water stood, a crown the wheels leave between them, one
         side washed lower than the other, the odd hump of rock under it */
      const country = (1 - town) * (1 - span) * smooth(1.0, 3.0, water) * (road.kind === 'path' && road.width < 1.6 ? 0.5 : 1) * (road.line && road.line.grade ? 0.4 : 1);
      if (edge < 1.2 && country > 0.01) h += country * (1 - smooth(-0.2, 1.2, edge)) * ((n2(x / 3.4, z / 3.4, 731) - 0.5) * 0.035 + (n2(x / 9.5 + 4, z / 9.5, 735) - 0.5) * 0.12);
      /* and its banks: centuries of wheels and rain have cut it in. Here the earth stands knee high
         and bare beside it, there the turf runs level into the ruts; seldom the same on both sides */
      let cut = 0;
      if (country > 0.01 && edge > -0.5 && edge < 6.5 && road.width > 1.2) {
        const B_ = smooth(0.38, 0.66, n2(x / 15 + 9, z / 15, 737) * 0.75 + n2(x / 5, z / 5, 739) * 0.25 + smooth(0.08, 0.3, steep) * 0.16 + f.k * 0.07) * country, e_ = edge + wob * 0.45 + wob2 * 0.5;
        const up_ = B_ * (0.06 + 0.16 * n2(x / 14, z / 14, 741)) * smooth(0.0, 2.6, line_) * (1 - smooth(3.0, 6.5, line_)); h += up_;
        cut = 0.2 * smooth(0.45, 0.8, B_) * smooth(-0.1, 0.12, e_) * (1 - smooth(0.42, 0.72, e_ + (n2(x * 1.7, z * 1.7, 743) - 0.5) * 0.5));
      }
      /* A ditch runs beside it for a stretch, then fills up again: dug for the rain, half grown over, with what came out of it thrown up on the far side */
      let ditch = 0;
      if (country > 0.01 && road.width > 1.5 && line_ > 0.3 && line_ < 5 && f.k < 0.5) {
        const s_ = road.side > 0 ? 1 : 2, on = smooth(0.48, 0.66, n2(road.along / 46 + s_ * 41, road.width * 9 + s_, 901)) * country * (1 - smooth(0.2, 0.45, steep)) * (1 - (field ? clamp(field.k * 2, 0, 1) : 0));
        if (on > 0.01) { const o = line_ - 1.95 - 0.5 * (n2(road.along / 11, s_ * 5, 903) - 0.5); ditch = on * Math.exp(-(o * o) / 0.42); h += on * 0.05 * Math.exp(-((o - 1.4) ** 2) / 0.6) - ditch * (0.17 + 0.08 * n2(road.along / 12, s_ * 3, 905)); }
      }
      /* the bridge stands level, the road does not: earth is banked up (and dug away) to meet its deck */
      if (span > 0 && edge < 1.6 && road.id === 'high') h = mix(h, L.bridge.y - 0.015, span * (1 - smooth(0.2, 1.6, edge)) * smooth(0.1, 0.7, water));
      /* a wood's floor was never ploughed flat: old root plates, rotted trunks and runnels have left it
         all hummocks and hollows, knee high at most and a few steps across */
      { const wild = smooth(0.2, 0.45, f.k) * smooth(0.7, 2.6, edge) * smooth(1.0, 3.0, water) * smooth(636, 600, Math.max(Math.abs(x), Math.abs(z))); if (wild > 0) h += wild * (pit_(x, z) + (n2(x / 6.3 + 3, z / 6.3, 721) - 0.5) * 0.74 + (n2(x / 2.6, z / 2.6 + 5, 723) - 0.5) * 0.26); }
      /* an old meadow is never level: knolls that burn dry by June, hollows where the dew stays. What grows there follows from it */
      let lie = 0;
      if (edge > 1.6 && water > 0.8 && f.k < 0.3) {
        const k_ = smooth(1.6, 7, edge) * smooth(0.8, 4, water) * (1 - smooth(0.05, 0.3, f.k)) * (1 - (field ? clamp(field.k * 1.6, 0, 1) : 0)) * (1 - clamp(worn * 2, 0, 1)) * (1 - toftNear(x, z)) * smooth(1.0, 2.8, wallDist(x, z)) * (1 - (crag ? clamp(crag.k * 2, 0, 1) : 0));
        if (k_ > 0) { lie = ((n2(x / 27 + 5, z / 27, 771) - 0.5) * 1.3 + (n2(x / 9.5, z / 9.5 + 3, 773) - 0.5) * 0.32) * k_; h += lie * 0.85; }
      }
      H[q] = h;
      let density = 1, tall = 0.6 + (fbm(x / 17, z / 17, 3, 83) - 0.5) * 1.0 + wob2 * 0.35;
      const knoll = smooth(0.16, 0.5, lie), dell = smooth(-0.14, -0.46, lie); tall = clamp(tall - knoll * 0.3 + dell * 0.22, 0.12, 1);
      let soil = 0, litter = 0, moss = 0, rocky = 0, flower = 0, species = 0, wheat = 0, crop = 0;
      /* verge: short beside the way, rank further out */
      if (edge < 1.8) { const low_ = smooth(0.5, 0.62, n2(x / 17 + 31, z / 17, 745)) * (1 - town * 0.4); tall = mix(tall, mix(0.46, 0.22, low_) + 0.34 * smooth(0.5, 0.78, n2(x * 2.2, z * 2.2, 85)), 1 - smooth(mix(0.0, 0.3, low_), mix(0.7, 1.8, low_), edge + wob2 * 0.6)); }
      /* behind it nobody grazes: the meadow stands high along a way */
      if (edge > 0.5 && edge < 9) tall += 0.26 * smooth(0.5, 1.6, edge) * (1 - smooth(4, 9, edge)) * smooth(0.34, 0.6, n2(x / 13, z / 13, 747));
      tall = mix(tall, 0.1, smooth(0.15, 0.7, worn));
      /* the village green and the near commons are grazed */
      const common = Math.exp(-Math.pow((x + 110) / 120, 4) - Math.pow((z + 270) / 115, 4));
      /* grazed only here and there, by the gates and where a goat is tethered: the rest is left for hay */
      const grazed = common * smooth(0.62, 0.74, n2(x / 24 + 3, z / 24, 109) + (n2(x / 4, z / 4, 110) - 0.5) * 0.12);
      tall = mix(tall, 0.2 + 0.3 * n2(x / 5, z / 5, 111), grazed * 0.8);
      /* the green: geese and feet keep it to a finger's height. The churchyard is mown for hay, and before the houses goats are tethered */
      const lawn = Math.max(1 - smooth(0.75, 1.15, Math.hypot(x + 113, z + 287) / 15), (1 - smooth(0.85, 1.05, Math.max(Math.abs(x - L.churchyard.x) / L.churchyard.rx, Math.abs(z - L.churchyard.z) / L.churchyard.rz))) * 0.85, land.toftAt(x, z) ? 0.6 : 0);
      if (lawn > 0.01) tall = mix(tall, 0.15 + 0.22 * n2(x / 3, z / 3, 112) + 0.2 * smooth(0.58, 0.75, n2(x / 6, z / 6, 114)), lawn);
      if (SK.inRect(L.pasture, x, z, 0)) { tall = 0.12 + 0.2 * n2(x / 3, z / 3, 113); worn = Math.max(worn, smooth(0.72, 0.84, n2(x / 4, z / 4, 115)) * 0.6); }
      /* round buildings: nettles against the walls */
      for (const p of land.plotsNear(x, z)) {
        const pd = SK.plotDistance(p, x, z).d;
        if (p.type === 'burnt' || p.type === 'chapel') { if (pd < 0.2) { density *= 0.55; litter = Math.max(litter, 0.3); rocky = Math.max(rocky, 0.35 * n2(x, z, 117)); } continue; }
        density *= smooth(0.02, 0.3, pd);
        if (pd > 0.1 && pd < 1.5 && worn < 0.5) tall = Math.max(tall, 0.75 + wob * 0.3);
      }
      const wd = wallDist(x, z);
      /* no scythe and no cow's tongue gets to the foot of a fence: it stands there rank and green, knee high, in some places wide, in some hardly at all */
      const byWall = worn < 0.5 ? (1 - smooth(0.35, 0.7 + 1.5 * smooth(0.3, 0.65, n2(x / 3.1, z / 3.1, 971)), wd)) * (1 - smooth(0.2, 0.5, worn)) : 0; if (byWall > 0) tall = Math.max(tall, byWall * (0.72 + 0.28 * n2(x / 1.3, z / 1.3, 973)));
      /* big grass, each kind where it would really stand:
         1 uncut hay meadow, 2 reeds and canary grass by the water, 3 small-reed in clearings
         and at the wood's edge, 4 cocksfoot along walls and hedges, 5 hair grass under spruce,
         6 bleached fescue on the dry heights, 7 wheat, 8 flax */
      let big = 0, kind = 0;
      const far_ = smooth(0.5, 1.8, edge + wob), bn = fbm(x / 34 + 1.7, z / 34, 3, 153), sn = n2(x / 5.5, z / 5.5, 155);
      if (grazed < 0.4 && lawn < 0.3 && !SK.inRect(L.pasture, x, z, 1) && f.k < 0.3) { big = (1 - smooth(0.1, 0.4, grazed)) * smooth(0.38 - 0.05 * smooth(9, 2, edge), 0.46 - 0.05 * smooth(9, 2, edge), bn + (n2(x / 1.7, z / 1.7, 157) - 0.5) * 0.05) * far_ * (1 - smooth(0.1, 0.3, f.k)) * (1 - smooth(0.02, 0.3, worn)); kind = 1; }
      if (knoll > 0.3 && lawn < 0.3) { const k = (knoll - 0.3) * 0.7 * smooth(0.34, 0.56, sn); if (k > big * 0.7) { big = Math.max(big * 0.6, k); kind = 6; } }
      if (h > 60 && f.k < 0.3 && !(field && field.k > 0)) { const k = smooth(60, 76, h + wob2 * 8) * 0.8 * far_; if (k > big * 0.6) { big = Math.max(big, k); kind = 6; } }
      /* the same noise that thins the trees (25-forest): the sun reaches the ground only where none stand */
      const open_ = f.k > 0.12 ? 1 - smooth(0.26, 0.38, n2(x / 15, z / 15, 341)) : 0;
      if (f.k > 0.12) { if (f.k < 0.26 || open_ > 0.4) { big = Math.max(smooth(0.1, 0.16, f.k) * (1 - smooth(0.17, 0.25, f.k)) * smooth(0.4, 0.62, sn), smooth(0.75, 1.0, open_) * 0.16 * smooth(0.45, 0.6, sn)) * far_; kind = 3; } else if (f.kind !== 'mixed') { big = smooth(0.74, 0.86, sn) * 0.16 * far_; kind = 5; } }
      if (wd < 2.2 && worn < 0.45) { const k = byWall * smooth(0.28, 0.5, sn); if (k > 0.15) { big = k; kind = 4; } }
      if (f.k > 0) {
        const needle = f.kind === 'spruce' ? 1 : f.kind === 'mixed' ? 0.75 : 0.35, patch = fbm(x / 7, z / 7, 3, 87);
        /* under closed crowns no meadow stands: leaves and needles, moss in cushions, a thin
           wood grass where a little sun gets down */
        const deep = smooth(0.22, 0.6, f.k + (patch - 0.5) * 0.35) * (1 - 0.74 * (f.grove || 0)), sun = Math.max(open_, smooth(0.58, 0.72, fbm(x / 15, z / 15, 2, 159)) * 0.4);
        litter = deep * clamp(0.82 + needle * 0.2 + (patch - 0.5) * 0.9 - sun * 0.55, 0, 1);
        density *= 1 - deep * (0.99 - sun * 0.4 - smooth(0.6, 0.74, 1 - patch) * 0.12);
        tall = mix(tall, 0.36 + patch * 0.3, deep);
        if (road.width > 1.3 && edge < 5) { const gap = smooth(0.0, 0.5, edge) * (1 - smooth(1.6, 4.6, edge + wob2 * 2.4)); litter *= 1 - gap * 0.72; density = Math.max(density, gap * (0.55 + 0.45 * patch)); tall = mix(tall, 0.34 + 0.3 * patch, gap); }
        moss = deep * Math.max(smooth(0.6, 0.8, n2(x / 1.9, z / 1.9, 89)) * (0.3 + needle * 0.35), smooth(0.5, 0.68, n2(x / 6.5 + 4, z / 6.5, 93) * 0.75 + n2(x / 1.4, z / 1.4, 95) * 0.25) * 0.95) * 0.5;   /* small cushions; moss is for stones and roots */
        /* each place has its own floor: moss runs together in the mossy ones, leaves lie deep in the bare ones, thin grass comes up in the light ones */
        if (f.k > 0.2 && edge > 0.3) { const W = SK.woodPlace(x, z, f, water), in_ = smooth(0.3, 1.2, edge) * deep, bit = n2(x / 1.4, z / 1.4, 95); moss = Math.max(moss * (1 - 0.7 * W.leaf), in_ * W.moss * (0.45 + 0.5 * bit), in_ * W.fern * 0.4 * bit); litter *= 1 - in_ * (0.35 * W.grass + 0.25 * W.moss * bit); density = Math.max(density, in_ * W.grass * 0.34 * smooth(0.35, 0.65, bit)); tall = mix(tall, 0.3, in_ * W.grass * 0.6); }
      }
      /* the castle's hill is faced with real stone (23-rocks): between the faces lies earth, scree and grass, never painted rock */
      const onCrag = crag ? smooth(0.04, 0.2, crag.k) : 0, brink = Math.min(river.d - river.half, shore), rock = (1 - 0.8 * onCrag) * smooth(7, 13, brink + 14 * onCrag) * smooth(0.85, 1.35, steep + (n2(x / 1.6, z / 1.6, 119) - 0.5) * 0.7);
      if (rock > 0) { rocky = Math.max(rocky, rock); density *= 1 - rock; moss = Math.max(moss, rock * 0.3 * smooth(0.5, 0.85, n2(x / 3, z / 3, 121) * 0.6 + n2(x / 0.7, z / 0.7, 123) * 0.4)); }
      if (crag && crag.k > 0.1) tall *= 0.75;
      if (edge > 0.6) { const out = smooth(5, 9, brink) * smooth(0.8, 0.87, n2(x * 0.16, z * 0.16, 101)) * smooth(0.55, 0.75, n2(x * 0.7, z * 0.7, 102)); rocky = Math.max(rocky, out * 0.8 * (1 - onCrag)); density *= 1 - out * 0.6 * (1 - onCrag); }
      if (field && field.k > 0) {
        /* turf and tilth do not meet in a line: the sod runs out in tongues and single tufts, and the crumbs of the field lie in between */
        const fk = smooth(0.2, 0.8, field.k + ((n2(x / 1.15, z / 1.15, 821) - 0.5) * 0.75 + (n2(x / 0.42, z / 0.42, 823) - 0.5) * 0.6) * (1 - Math.abs(field.k * 2 - 1)) * (field.kind === 'plough' || field.kind === 'cabbage' ? 0.16 : 1.1)), rim_ = 1 - Math.abs(clamp(field.k * 1.6, 0, 2) - 1);
        if (field.kind !== 'flax') tall = mix(tall, 0.62, 0.7 * smooth(0.2, 0.9, rim_) * (0.4 + 0.6 * n2(x / 2.2, z / 2.2, 825)));
        const row = field.kind === 'cabbage' || field.kind === 'plough';
        litter *= 1 - fk; rocky *= 1 - fk; moss *= 1 - fk;
        big *= 1 - smooth(0.0, 0.5, fk);
        if (field.kind === 'wheat') { wheat = fk; density *= 1 - fk * 0.55; tall = mix(tall, 0.4, fk); soil = fk * 0.42; big = fk; kind = 7; }
        else if (field.kind === 'flax') { crop = fk; density *= 1 - fk; soil = fk * 0.65; big = fk; kind = 8; }
        else if (field.kind === 'ripe') { density = mix(density, 1, fk); tall = mix(tall, 0.62, fk); }
        else if (field.kind === 'beans') { density = mix(density, 1, fk); tall = mix(tall, 0.42, fk); }
        else if (/white|yellow|clover/.test(field.kind)) { density = mix(density, 0.95, fk); tall = mix(tall, field.kind === 'clover' ? 0.34 : 0.52, fk); }
        else if (field.kind === 'stubble') { density *= 1 - fk * 0.78; tall = mix(tall, 0.12, fk); soil = fk * 0.42; }
        else if (row) { soil = fk; density *= 1 - fk * (field.kind === 'plough' ? 0.93 : 0.97); }
      }
      if (ditch > 0.05) { density = Math.max(density, ditch); tall = mix(tall, 0.78, ditch * 0.85); if (ditch > 0.45 && n2(x / 4, z / 4, 907) > 0.42) { big = Math.max(big, ditch * 0.7); kind = 2; } }
      if (water < 2.2) {
        density *= smooth(0.0, 0.3, water + wob * 0.3);
        if (edge > 0.5 && worn < 0.4) tall = Math.max(tall, (1 - smooth(0.9, 2.2, water)) * 0.95);
        if (kind !== 2) big *= smooth(0.0, 0.3, water + wob * 0.2);      /* hay stands on the bank, never in the bed of the stream */
        if (lv > -90 && edge > 0.9 && worn < 0.3) { const k = (1 - smooth(1.2, 2.2, water + wob)) * smooth(0.0, 0.2, water + 0.12) * smooth(0.4, 0.56, n2(x / 7, z / 7, 161)); if (k * (1 - f.k) > 0.1) { big = k * (1 - f.k); kind = 2; } }
        moss = Math.max(moss, (1 - smooth(0.05, 0.9, water + wob * 0.6)) * smooth(0.38, 0.68, n2(x * 2.1, z * 2.1, 91)));
      }
      /* What a slope carries. Up to thirty degrees it is meadow; from there the sward thins out and moss and bare earth show between the
         tufts; past forty five nothing holds but roots, stones and what hangs over from the edge above. Rush and sedge keep to the wet foot */
      const sheer = smooth(0.76 + 0.2 * onCrag, 1.2 + 0.45 * onCrag, steep + (n2(x / 1.3, z / 1.3, 811) - 0.5) * 0.50 + (n2(x / 4.2, z / 4.2, 813) - 0.5) * 0.46);
      if (sheer > 0) {
        const held = 1 - sheer * (water < 0.5 ? 0.82 : 0.45 + 0.55 * smooth(6, 11, brink + 12 * onCrag)); density *= held * (1 - 0.5 * smooth(0.3, 0.7, sheer)); if (sheer > 0.66 + 0.2 * onCrag && brink + 12 * onCrag > 9) density = 0; tall *= 1 - 0.45 * sheer; flower *= 1 - sheer; litter *= 1 - 0.5 * sheer;
        big *= 1 - sheer * smooth(0.25, 0.7, water); rocky *= 1 - 0.75 * sheer;
        moss = Math.max(moss, (1 - onCrag) * sheer * (1 - 0.6 * smooth(0.7, 1, sheer)) * 0.34 * smooth(0.44, 0.74, n2(x / 1.7, z / 1.7, 815) * 0.6 + n2(x / 0.5, z / 0.5, 817) * 0.4));
      }
      big *= 1 - rock; if (big > 0 && kind < 7) tall = Math.max(tall, big * 0.9);
      if (density > 0.4 && soil < 0.2 && edge > 0.5 && f.k < 0.35) {
        const drift = n2(x / 9 + 3.1, z / 9 + 7.7, 67) * 0.68 + n2(x / 2.4, z / 2.4, 68) * 0.32;
        flower = Math.max(smooth(0.46, 0.68, drift), knoll * 0.5 * smooth(0.4, 0.6, n2(x / 3.3, z / 3.3, 775))) * (1 - worn) * smooth(0.12, 0.4, tall);
        /* dandelion, hawkbit and daisies love the trodden edge of a way */
        if (edge > 0.1 && edge < 4) flower = Math.max(flower, smooth(0.1, 0.6, edge) * smooth(4, 1.6, edge) * smooth(0.4, 0.62, n2(x / 3.1, z / 3.1, 159)) * 0.85);
        const wx = x / 14 + (n2(x / 5, z / 5, 71) - 0.5) * 0.9, wz = z / 14 + (n2(x / 5, z / 5, 73) - 0.5) * 0.9, pick = SK.hash2(Math.floor(wx), Math.floor(wz), 69);
        species = pick < 0.26 ? 0 : pick < 0.44 ? 3 : pick < 0.54 ? 5 : pick < 0.68 ? 4 : pick < 0.78 ? 6 : pick < 0.9 ? 1 : 2;
        if (edge < 4 && species !== 7) species = pick < 0.5 ? 7 : pick < 0.8 ? 0 : 3;
      }
      if (field && field.k > 0.3) { const in_ = { white: 0, yellow: 3, clover: 4 }[field.kind]; if (in_ !== undefined) { flower = Math.max(flower, smooth(0.3, 0.8, field.k) * (0.82 + 0.18 * n2(x / 3, z / 3, 163))); species = in_; } else flower *= 1 - field.k * 0.85; }
      /* under closed trees no flower drift stands, and the same number tells what falls there: 7 needles, 3 both, 0 leaves */
      if (f.k > 0.35) { flower = 0; species = f.kind === 'spruce' ? 7 : f.kind === 'mixed' || f.kind === 'pine' ? 3 : 0; }
      /* the colour of the sward: drifts of dry and lush (linear light) */
      const broad = fbm(x / 22, z / 22, 3, 131), middle = fbm(x / 6.5 + 7.3, z / 6.5, 3, 133), fine = n2(x / 0.9 + 31, z / 0.9, 135);
      const wet = Math.max(lv > -90 ? 1 - smooth(1, 4, water) : 0, ditch * 0.85);
      let dry = smooth(0.5, 0.74, broad * 0.62 + middle * 0.38 + (fine - 0.5) * 0.1) * 0.78 * (1 - wet) * (1 - f.k * 0.6); dry = clamp(dry * (1 - dell * 0.85) + knoll * (0.35 + 0.5 * middle), 0, 1);
      let lush = clamp(smooth(0.4, 0.66, fbm(x / 13 + 3.1, z / 13, 3, 137) * 0.7 + fine * 0.3) + wet * 0.6 + f.k * 0.5 + dell * 0.6 - knoll * 0.6, 0, 1);
      const mix2 = smooth(0.4, 0.66, middle * 0.62 + fine * 0.38);
      /* dust and wheels: beside a way the grass is thinner, paler and drier */
      { const by = (1 - smooth(0.1, 1.5, edge + wob2 * 0.8)) * (0.45 + 0.75 * middle) * (1 - wet) * (1 - f.k * 0.5); dry = Math.max(dry, by * 0.5); lush *= 1 - by * 0.45; }
      if (byWall > 0) { dry *= 1 - 0.8 * byWall; lush = Math.max(lush, 0.75 * byWall); }
      if (field && field.kind === 'stubble') { dry = mix(dry, 1, field.k); lush *= 1 - field.k; }
      if (field && field.kind === 'ripe') { dry = mix(dry, 1, field.k); lush *= 1 - field.k; }
      if (field && /beans|white|yellow|clover/.test(field.kind)) { dry *= 1 - field.k; lush = mix(lush, field.kind === 'beans' ? 1 : 0.6, field.k); }
      if (crag && crag.k > 0.1 && !field) dry = Math.max(dry, 0.45);
      if (cut > 0.02) { density *= 1 - 0.8 * cut; litter *= 1 - cut * 0.7; rocky = Math.max(rocky, cut * 0.4 * smooth(0.5, 0.7, n2(x * 1.1, z * 1.1, 745))); flower *= 1 - cut; big *= 1 - cut; }
      const ol = [0.066, 0.083, 0.029], wa = [0.106, 0.111, 0.04], de = [0.038, 0.056, 0.021], st = [0.17, 0.142, 0.075];
      for (let c = 0; c < 3; c++) toned[c] = mix(mix(mix(ol[c], wa[c], mix2 * 0.7), de[c], lush * 0.8), st[c], dry * 0.8);
      put(A, k, road.d / 6, hw / 4, worn, (water + 1) / 4);
      put(B, k, soil, litter, moss, rocky);
      put(C, k, density, clamp(tall, 0, 1), flower, (species * 32 + 16) / 255);
      put(D, k, Math.sqrt(toned[0]), Math.sqrt(toned[1]), Math.sqrt(toned[2]), dry);
      /* on tilled ground the second number is no grass tone but the place between two lands' backs: 1 on the back, 0 in the open furrow */
      const tilled_ = field && (field.kind === 'plough' || field.kind === 'cabbage') ? Math.abs((((field.lx / 4.2) % 1) + 1) % 1 - 0.5) * 2 : -1;
      put(E, k, lush, tilled_ >= 0 ? tilled_ : mix2, wheat, crop);
      put(W, k, isle * (1 - meet), 0.5 + clamp(lat / 12.7, -0.49, 0.49), soaked * (1 - meet), bared * (1 - meet));      /* where two ways meet the ground is one and the same, trodden hard from all sides */
      F[q * 2] = clamp(big * 255, 0, 255); F[q * 2 + 1] = kind * 28;
    }
    return [H, A, B, C, D, E, F, W, K];
  };

  const G = (SK.GROUND = { ready: false, MAP: { x0: X0, z0: X0, w: N, h: N, step: STEP } });

  SK.module({
    name: 'ground', label: 'the valley', order: 5,
    async build({ gl, engine }) {
      const src = [...document.scripts].map((s) => s.textContent).filter((t) => /===== src\/core\/0(0|1z|2|2c)-/.test(t.slice(0, 80)));
      const code = `self.window = self; self.SK = {};\n${src.join('\n;\n')}\n;const job = ${bakeJob.toString()};\nself.onmessage = (e) => { const o = job(${N}, ${STEP}, ${X0}, e.data[0], e.data[1]); self.postMessage([e.data[0], o], o.map((a) => a.buffer)); };`;
      const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
      const H = new Float32Array(N * N), maps = [0, 1, 2, 3, 4].map(() => new Uint8Array(N * N * 4)), F = new Uint8Array(N * N * 2), W = new Uint8Array(N * N * 4); let K = new Float64Array(N * N);
      const jobs = []; for (let j = 0; j < N; j += 64) jobs.push(j);
      const cores = Math.min(10, Math.max(2, (navigator.hardwareConcurrency || 4) - 1));
      await new Promise((done, fail) => {
        let left = jobs.length;
        for (let c = 0; c < cores; c++) {
          const w = new Worker(url);
          const next = () => { if (jobs.length) { const j = jobs.shift(); w.postMessage([j, Math.min(N, j + 64)]); } else w.terminate(); };
          w.onerror = (e) => fail(new Error('ground worker: ' + e.message));
          w.onmessage = (e) => { const [j, o] = e.data; H.set(o[0], j * N); for (let m = 0; m < 5; m++) maps[m].set(o[m + 1], j * N * 4); F.set(o[6], j * N * 2); W.set(o[7], j * N * 4); K.set(o[8], j * N); if (--left === 0) done(); next(); };
          next();
        }
        (async () => { for (const type of new Set(SK.LAYOUT.plots.map((p) => p.type))) { const k = SK.models.by[type]; if (k) SK.models.raise(k, engine); await new Promise((r) => setTimeout(r, 0)); } })();
      });
      const [A, B, C, D, E] = maps;
      /* Where two ways or yards meet, each spot answered for the nearer one, and its breadth leapt from one step to the next: a line drawn with a ruler across the trodden earth, coarse clods on one side and fine dust
         on the other (owner, 17 December). The breadth runs over evenly now; how far it is to the edge, which all the grass and earth go by, stays what it was */
      { const mark = new Uint8Array(N * N), list = []; G.leaps = [];
        for (let j = 5; j < N - 5; j++) for (let i = 5; i < N - 5; i++) { const k = (j * N + i) * 4; if (A[k] > 250) continue; const a = A[k + 1], q = Math.max(A[k + 4] > 250 ? 0 : Math.abs(a - A[k + 5]), A[k + N * 4] > 250 ? 0 : Math.abs(a - A[k + N * 4 + 1])); if (q < 7) continue; if (q > 14 && (A[k + 2] > 60 || A[k] / 255 * 6 < a / 255 * 4 + 0.4)) G.leaps.push([X0 + i * STEP, X0 + j * STEP, q * 4 / 255]);
          for (let v = -5; v <= 5; v++) for (let u = -5; u <= 5; u++) if (u * u + v * v < 28) mark[k / 4 + v * N + u] = 1; }
        for (let k = 0; k < N * N; k++) if (mark[k]) list.push(k);
        const hw = new Float32Array(N * N), to = new Float32Array(list.length), e = new Float32Array(list.length); for (let k = 0; k < N * N; k++) hw[k] = A[k * 4 + 1] / 255 * 4; list.forEach((k, n) => { e[n] = A[k * 4] / 255 * 6 - hw[k]; });
        for (let t = 0; t < 14; t++) { list.forEach((k, n) => { to[n] = (hw[k] * 2 + hw[k - 1] + hw[k + 1] + hw[k - N] + hw[k + N]) / 6; }); list.forEach((k, n) => { hw[k] = to[n]; }); }
        list.forEach((k, n) => { if (A[k * 4] > 250) return; A[k * 4 + 1] = Math.min(255, Math.max(0, hw[k] / 4 * 255 + 0.5)); A[k * 4] = Math.min(255, Math.max(0, (e[n] + hw[k]) / 6 * 255 + 0.5)); }); }
      Object.assign(G, { H, A, B, C, D, E, F, W }); G.H0 = H.slice(); SK.wear(G, N, STEP, X0);      /* where people walk (21b) */
      const noise = new Uint8Array(256 * 256 * 4), r = SK.rng(9); for (let i = 0; i < noise.length; i++) noise[i] = (r() * 256) | 0;

      const lattice = (x, z) => { let i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); i &= 255; j &= 255; const a = (j * 256 + i) * 4, b = (j * 256 + ((i + 1) & 255)) * 4, c = (((j + 1) & 255) * 256 + i) * 4, d = (((j + 1) & 255) * 256 + ((i + 1) & 255)) * 4; return ((noise[a] * (1 - u) + noise[b] * u) * (1 - v) + (noise[c] * (1 - u) + noise[d] * u) * v) / 255; };
      G.lattice = lattice; G.W = W;
      /* the same surface the mesh draws at its finest level */
      let from = H; G.height = (x, z) => {
        const px = SK.clamp((x - X0) / STEP, 0, N - 1.001), pz = SK.clamp((z - X0) / STEP, 0, N - 1.001), i = px | 0, j = pz | 0, fx = px - i, fz = pz - j, k = j * N + i;
        const h00 = from[k], h10 = from[k + 1], h01 = from[k + N], h11 = from[k + N + 1];
        const base = fx + fz < 1 ? h00 + (h10 - h00) * fx + (h01 - h00) * fz : h11 + (h01 - h11) * (1 - fx) + (h10 - h11) * (1 - fz);
        /* the hummocks of 21a, so plants and feet stand on the same ground */
        const q = k * 4, edge = (A[q] / 255) * 4 - (A[q + 1] / 255) * 2, water = (A[q + 3] / 255) * 4 - 1;
        const wild = (1 - Math.max(1 - SK.smooth(-0.15, 0.3, edge), SK.smooth(0.3, 0.7, A[q + 2] / 255)) * (1 - SK.smooth(0.3, 0.7, B[q + 3] / 255))) * SK.smooth(0.1, 0.7, water);
        return wild < 0.01 ? base : base + ((lattice(x * 2.5 + 75, z * 2.5 + 75) - 0.5) * 0.06 + (lattice(x * 6.4 + 77, z * 6.4 + 77) - 0.5) * 0.026) * wild;
      };
      const exact = SK.land.exact;
      SK.land.height = (x, z) => (Math.abs(x) < 638 && Math.abs(z) < 638 ? G.height(x, z) : exact(x, z));
      /* the land before feet and spades shaped it (21b): the wood is laid out on this one, else every path trodden in the village would set all the trees of the valley anew */
      SK.land.heightBefore = (x, z) => { if (Math.abs(x) >= 638 || Math.abs(z) >= 638) return exact(x, z); from = G.H0; const y = G.height(x, z); from = H; return y; };
      /* one spot of the maps as numbers, for placing things */
      G.sample = (x, z, s) => {
        const i = SK.clamp(Math.round((x - X0) / STEP), 0, N - 1), j = SK.clamp(Math.round((z - X0) / STEP), 0, N - 1), k = (j * N + i) * 4;
        s.edge = (A[k] / 255) * 4 - (A[k + 1] / 255) * 2; s.worn = A[k + 2] / 255; s.water = (A[k + 3] / 255) * 4 - 1;
        s.soil = B[k] / 255; s.litter = B[k + 1] / 255; s.moss = B[k + 2] / 255; s.rocky = B[k + 3] / 255;
        s.steep = Math.hypot(H[k / 4 + (i < N - 1 ? 1 : 0)] - H[k / 4], H[k / 4 + (j < N - 1 ? N : 0)] - H[k / 4]) / STEP; s.density = C[k] / 255; s.tall = C[k + 1] / 255; s.flower = C[k + 2] / 255; s.species = C[k + 3] >> 5; s.rim = 2;
        s.dry = D[k + 3] / 255; s.lush = E[k] / 255; s.wheat = E[k + 2] / 255; s.big = F[k >> 1] / 255; s.kind = Math.round(F[(k >> 1) + 1] / 28);
        return s;
      };
      const heightTex = SK.glx.texture(gl, { internal: gl.R32F, format: gl.RED, type: gl.FLOAT, width: N, height: N, data: H, filter: gl.NEAREST });
      gl.bindTexture(gl.TEXTURE_2D, null);
      const noiseTex = G.chance = SK.glx.texture(gl, { width: 256, height: 256, data: noise, wrap: gl.REPEAT });      /* houses ask it as well (08-renderer) */
      gl.bindTexture(gl.TEXTURE_2D, null);
      let mapTex = null;
      const upload = () => {
        const all = new Uint8Array(N * N * 4 * 7); all.set(W, N * N * 4 * 6); maps.forEach((m, i) => all.set(m, i * N * N * 4));
        for (let j = 0, k = 0, o = N * N * 20; j < N; j++) for (let i = 0; i < N; i++, k++, o += 4) {
          const dx = H[i ? k - 1 : k] - H[i < N - 1 ? k + 1 : k], dz = H[j ? k - N : k] - H[j < N - 1 ? k + N : k], l = 127 / Math.hypot(dx, 2 * STEP, dz);
          all[o] = 128 + dx * l; all[o + 1] = 128 + dz * l; all[o + 2] = F[k * 2]; all[o + 3] = F[k * 2 + 1];
        }
        mapTex = SK.glx.texture(gl, { target: gl.TEXTURE_2D_ARRAY, width: N, height: N, depth: 7, data: all, mips: true });
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
      };
      /* things that stand on the land call this before the maps go to the GPU: no grass in
         tree trunks, walls or under boulders. [{ x, z, r }] */
      const prints = [];
      G.keepOff = (list) => { for (const p of list) prints.push(p); };
      /* where no scythe reaches, round trunks and bushes, the grass stands high: [{ x, z, r }].
         G.rankAt says how much so, 0 to 1 */
      const rank = [], RK = new Uint8Array(1280 * 1280);
      G.letGrow = (list) => { for (const p of list) rank.push(p); };
      G.rankAt = (x, z) => { const i = Math.round(x + 640), j = Math.round(z + 640); return i < 0 || j < 0 || i > 1279 || j > 1279 ? 0 : RK[j * 1280 + i] / 255; };
      G.finish = () => {
        SK.wearLate(G, N, STEP, X0);
        for (const p of rank) {
          const R = p.r + 0.8;
          for (let j = Math.max(0, Math.round(p.z + 640 - R)); j <= Math.min(1279, p.z + 640 + R); j++) for (let i = Math.max(0, Math.round(p.x + 640 - R)); i <= Math.min(1279, p.x + 640 + R); i++) { const v = 255 * (1 - SK.smooth(p.r * 0.45, R, Math.hypot(i - 640 - p.x, j - 640 - p.z))); if (v > RK[j * 1280 + i]) RK[j * 1280 + i] = v; }
          for (let j = Math.max(0, Math.floor((p.z - R - X0) / STEP)); j <= Math.min(N - 1, Math.ceil((p.z + R - X0) / STEP)); j++) for (let i = Math.max(0, Math.floor((p.x - R - X0) / STEP)); i <= Math.min(N - 1, Math.ceil((p.x + R - X0) / STEP)); i++) {
            const k = (j * N + i) * 4, x = X0 + i * STEP, z = X0 + j * STEP; if (Math.round(F[(k >> 1) + 1] / 28) === 7 || B[k] > 90) continue;
            const free = SK.smooth(0.25, 0.9, (A[k] / 255) * 4 - (A[k + 1] / 255) * 2) * (1 - SK.smooth(0.2, 0.5, A[k + 2] / 255)), d = Math.hypot(x - p.x, z - p.z) + (SK.noise2(x / 1.3, z / 1.3, 371) - 0.5) * 1.6;
            C[k + 1] = Math.max(C[k + 1], 240 * free * (1 - SK.smooth(p.r * 0.5, R, d)));
          }
        }
        for (const p of prints) {
          const R = p.r + 0.5;
          for (let j = Math.max(0, Math.floor((p.z - R - X0) / STEP)); j <= Math.min(N - 1, Math.ceil((p.z + R - X0) / STEP)); j++) for (let i = Math.max(0, Math.floor((p.x - R - X0) / STEP)); i <= Math.min(N - 1, Math.ceil((p.x + R - X0) / STEP)); i++) {
            const k = (j * N + i) * 4, d = Math.hypot(X0 + i * STEP - p.x, X0 + j * STEP - p.z);
            C[k] = Math.min(C[k], 255 * SK.smooth(p.r - 0.1, p.r + 0.45, d));
          }
        }
        /* the light on the wood's floor (25-forest) goes into the maps as well: ground, moss and grass read it where the plants do, and all of them agree */
        const verge = SK.sown ? SK.sown('pathVerge') : 0, shy = SK.sown ? SK.sown('mossShade') : 0;
        for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = (j * N + i) * 4; W[k + 3] = 255; if (!SK.lifeAt || B[k + 1] < 12) continue; const v = SK.lifeAt(X0 + i * STEP, X0 + j * STEP, K ? K[k >> 2] : undefined), needle = C[k + 3] >> 5 === 7; if (shy && SK.poolNow !== undefined) B[k + 2] *= 1 - 0.6 * shy * (1 - SK.smooth(0.08, 0.24, SK.poolNow));
          /* feet keep the leaves off and let the light in: along a way through the wood grass closes up to the trodden earth, in runs and gaps */
          if (verge && A[k] < 140) { const e = A[k] / 255 * 6 - A[k + 1] / 255 * 4; if (e > 0.02 && e < 2.2 && A[k + 2] < 140) { const x = X0 + i * STEP, z = X0 + j * STEP, g = verge * SK.smooth(0.02, 0.3, e) * (1 - SK.smooth(0.5, 1.5, e + (SK.noise2(x / 1.3, z / 1.3, 881) - 0.5) * 1.3)) * SK.smooth(0.36, 0.58, SK.noise2(x / 2.6 + 5, z / 2.6, 883)) * (0.35 + 0.65 * v); if (g > 0.02) { B[k + 1] *= 1 - 0.82 * g; C[k] = Math.max(C[k], 255 * g * 0.85); C[k + 1] = SK.mix(C[k + 1], 78, g * 0.8); } } } W[k + 3] = v * 255; B[k + 2] *= needle ? 0.75 + 0.25 * v : 0.62 + 0.38 * v; C[k] *= 0.12 + 0.88 * v; B[k + 1] = Math.min(255, B[k + 1] * (1.12 - 0.22 * v)); }
        K = null; upload();
      };
      const relief = SK.reliefWindow(gl, G); G.relief = relief;
      G.follow = (cam) => { if (mapTex) relief.follow(cam); };
      G.bind = (gl_, program, bare) => {
        gl.activeTexture(gl.TEXTURE11); gl.bindTexture(gl.TEXTURE_2D, heightTex);
        gl.activeTexture(gl.TEXTURE12); gl.bindTexture(gl.TEXTURE_2D_ARRAY, mapTex);
        gl.activeTexture(gl.TEXTURE13); gl.bindTexture(gl.TEXTURE_2D, noiseTex);
        program.set('uGH', 11).set('uGMap', 12).set('uGN', 13);
        if (!bare) { gl.activeTexture(gl.TEXTURE14); gl.bindTexture(gl.TEXTURE_2D, relief.tex); program.set('uGW', 14).set('uGWat', relief.at); }
      };
      G.unbind = () => {};
      G.ready = true;
      G.clearFootprints = () => {};
    },
    update(ctx) { G.follow(ctx.camera.renderPos); },
  });

  /* THE SWARD GROWS IN TUSSOCKS. Grass is no carpet of single tufts strewn evenly: every foot or two a stool of it stands a hand or two above the trodden, grazed or shaded turf between, each of one kind,
     one colour and one height, blades leaning out from its middle like water from a spring. Blades (25d), the leaves at their feet (26) and the earth under both (20) ask for them here, so all of them mean the same ones.
     x: how deep in it this spot lies, 1 in the middle, 0 outside (between 1 and 'reach' radii off it is below nought); y: how high it is, z: its colour, w: its kind (dice). a: metres from its middle, R: its radius */
  const tussocks = (name, cells) => `
vec4 ${name}(vec2 xz, float rank, float reach, out vec2 a, out float R){
  const float CS = 0.50; vec2 q = xz / CS, b = floor(q${cells === 2 ? ' - 0.5' : ''}); vec4 best = vec4(-9.0, 0.0, 0.0, 0.0); a = vec2(0.0); R = 0.2; float most = 0.0;
  for (int j = ${cells === 2 ? 0 : -1}; j <= 1; j++) for (int i = ${cells === 2 ? 0 : -1}; i <= 1; i++) {
    vec2 c = b + vec2(float(i), float(j)); vec4 h = g_hash4(uvec2(ivec2(c) + 16384), 201u); if (h.z > mix(0.44, 0.96, rank)) continue;
    vec4 k = fract(h.yzwx * vec4(97.31, 61.7, 113.9, 83.3) + h.wxyz * 7.9);
    vec2 d = xz - (c + 0.5 + (h.xy - 0.5) * 0.8) * CS; float t = k.z * 6.2832, r = (0.10 + 0.17 * h.w * h.w) * mix(0.85, 1.1, rank); vec2 e = vec2(cos(t), sin(t));
    float u = dot(d, e), v = dot(d, vec2(-e.y, e.x)) * (1.0 + 0.55 * k.w), l = sqrt(u * u + v * v) / r; if (l >= reach) continue;
    float w = (reach - l) * (0.45 + 0.55 * k.x); if (w > most) { most = w; best = vec4(1.0 - l * l, k.x, fract(k.y * 5.7 + h.w * 3.1), k.y); a = d; R = r; }
  }
  return best;
}`;

  G.GLSL = `
uniform highp sampler2D uGH;
uniform mediump sampler2DArray uGMap;
uniform sampler2D uGN;
const vec2 G_ORIGIN = vec2(${X0.toFixed(3)}, ${X0.toFixed(3)});
const vec2 G_SIZE = vec2(${N.toFixed(1)}, ${N.toFixed(1)});
const float G_STEP = ${STEP.toFixed(5)};
vec2 g_uv(vec2 xz){ return ((xz - G_ORIGIN) / G_STEP + 0.5) / G_SIZE; }
float g_inMap(vec2 xz){ vec2 p = (xz - G_ORIGIN) / G_STEP; vec2 q = min(p, G_SIZE - 2.0 - p); return step(1.0, min(q.x, q.y)); }
vec4 g_A(vec2 xz){ return textureLod(uGMap, vec3(g_uv(xz), 0.0), 0.0); }
vec4 g_B(vec2 xz){ return textureLod(uGMap, vec3(g_uv(xz), 1.0), 0.0); }
vec4 g_C(vec2 xz){ return textureLod(uGMap, vec3(g_uv(xz), 2.0), 0.0); }
/* the way: x, backs of turf left between the wheels; y, which side of its middle */
vec4 g_W(vec2 xz){ return textureLod(uGMap, vec3(g_uv(xz), 6.0), 0.0); }
float g_rim(vec2 xz){ return 2.0; }
vec4 g_Cn(vec2 xz){ return texelFetch(uGMap, ivec3(clamp(floor((xz - G_ORIGIN) / G_STEP + 0.5), vec2(0.0), G_SIZE - 1.0), 2), 0); }
/* big grass: how much of it (x) and which kind (y, not to be blended) */
vec4 g_stand(vec2 xz){ return vec4(textureLod(uGMap, vec3(g_uv(xz), 5.0), 0.0).b, floor(texelFetch(uGMap, ivec3(clamp(floor((xz - G_ORIGIN) / G_STEP + 0.5), vec2(0.0), G_SIZE - 1.0), 5), 0).a * 9.1071 + 0.5), 0.0, 0.0); }
#ifndef G_BASE
/* the fine relief about the eye: height, groove of a rut, print */
uniform highp sampler2D uGW;
uniform vec4 uGWat;
vec4 g_fine(vec2 xz){ float k = 1.0 - smoothstep(20.0, 27.0, distance(xz, uGWat.zw)); return k <= 0.0 ? vec4(0.0) : textureLod(uGW, (xz - uGWat.xy) / 64.0, 0.0) * k; }
#endif
float g_at(ivec2 i){ return texelFetch(uGH, clamp(i, ivec2(0), ivec2(${N - 1})), 0).r; }
float g_height(vec2 xz, out vec2 slope){
  vec2 p = clamp((xz - G_ORIGIN) / G_STEP, vec2(0.0), G_SIZE - 1.001);
  ivec2 i = ivec2(p); vec2 f = p - vec2(i);
  float h00 = texelFetch(uGH, i, 0).r, h10 = texelFetch(uGH, i + ivec2(1, 0), 0).r;
  float h01 = texelFetch(uGH, i + ivec2(0, 1), 0).r, h11 = texelFetch(uGH, i + ivec2(1, 1), 0).r;
  slope = vec2(mix(h10 - h00, h11 - h01, f.y), mix(h01 - h00, h11 - h10, f.x)) / G_STEP;
  float h = f.x + f.y < 1.0 ? h00 + (h10 - h00) * f.x + (h01 - h00) * f.y : h11 + (h01 - h11) * (1.0 - f.x) + (h10 - h11) * (1.0 - f.y);
#ifndef G_BASE
  h += g_fine(xz).r;
#endif
  return h;
}
float g_hash(vec2 p){ uvec2 q = uvec2(ivec2(floor(p)) + 32768); uint n = (q.x * 1597334677u) ^ (q.y * 3812015801u); n = (n ^ (n >> 15u)) * 2246822519u; return float(n ^ (n >> 13u)) * (1.0 / 4294967295.0); }
vec4 g_hash4(uvec2 q, uint salt){
  uint n = (q.x * 1597334677u) ^ (q.y * 3812015801u) ^ (salt * 2798796415u);
  n = (n ^ (n >> 16u)) * 2246822519u; n ^= n >> 13u;
  uvec4 v = uvec4(n, n * 1664525u + 1013904223u, n * 22695477u + 1u, n * 69069u + 12345u);
  v ^= v >> 16u; v *= 2654435769u; v ^= v >> 15u;
  return vec4(v >> 8u) * (1.0 / 16777216.0);
}
/* value noise, 0..1, from the lattice */
float g_noise(vec2 p){
  vec2 i = floor(p), f = p - i; f = f * f * (3.0 - 2.0 * f);
  return textureLod(uGN, (i + f + 0.5) / 256.0, 0.0).r;
}
vec4 g_noise4(vec2 p){
  vec2 i = floor(p), f = p - i; f = f * f * (3.0 - 2.0 * f);
  return textureLod(uGN, (i + f + 0.5) / 256.0, 0.0);
}
float g_fbm(vec2 p){ return g_noise(p) * 0.55 + g_noise(p * 2.13 + 17.1) * 0.3 + g_noise(p * 4.41 + 5.7) * 0.15; }

/* what kind of sward grows here: small drifts of dry and lush, a colour for each */
struct GMeadow { vec3 tone; float dry; float lush; float mix2; };
/* the same, read back from the bake */
/* a summer meadow from afar: long drifts where the grass has run to seed lie straw-coloured over the green, and
   between them lusher, darker ground */
vec3 g_drift(vec2 xz, vec3 t){
  float a = g_noise(xz / 15.0 + 83.0) * 0.6 + g_noise(xz / 4.6 + 19.0) * 0.28 + g_noise(xz / 1.5 + 7.0) * 0.12, l = dot(t, vec3(0.3, 0.6, 0.1));
  /* and wider than any drift, the lie of the land: thin dry ground gone pale and grey-green, damp hollows nearly blue */
  float wide = g_noise(xz / 47.0 + 31.0) * 0.65 + g_noise(xz / 21.0 + 67.0) * 0.35, spot = g_noise(xz / 2.3 + 141.0) * 0.6 + g_noise(xz / 0.7 + 53.0) * 0.4;
  t = mix(t, l * vec3(1.16, 0.96, 0.66) * 1.06, smoothstep(0.52, 0.74, wide) * 0.6);
  t = mix(t, l * vec3(0.74, 1.10, 0.74) * 0.90, smoothstep(0.46, 0.28, wide) * 0.6);
  t = mix(t, l * vec3(1.34, 0.96, 0.54) * 1.18, smoothstep(0.5, 0.70, a) * 0.72);
  t = mix(t, l * vec3(0.76, 1.13, 0.56) * 0.82, smoothstep(0.46, 0.28, a) * 0.6);
  /* small worn places where it has burnt to straw */
  return mix(t, l * vec3(1.42, 0.94, 0.56) * 1.22, smoothstep(0.66, 0.82, spot) * smoothstep(0.42, 0.62, a) * 0.7);
}
GMeadow g_meadow(vec2 xz){
  vec2 uv = g_uv(xz);
  vec4 a = textureLod(uGMap, vec3(uv, 3.0), 0.0), b = textureLod(uGMap, vec3(uv, 4.0), 0.0);
  /* what is green at all is a fresh summer green; hay, stubble and corn keep their gold */
  vec3 t = a.rgb * a.rgb; t *= mix(vec3(1.0), vec3(0.74, 1.0, 0.66), smoothstep(0.86, 1.06, t.g / max(t.r, 1e-4)));
  return GMeadow(g_drift(xz, t), a.a, b.r, b.g);
}

/* what a stand of grass looks like as one mass: its leaves, and the ripe heads above them.
   Blades, far tufts and the bare ground beyond them all take their colour from here, so
   one can give way to the next unseen */
vec3 g_leafTone(GMeadow m, vec2 S){
  int kind = int(S.y + 0.5);
  if (kind == 0 || kind > 6) return m.tone;
  vec3 own = kind == 1 ? vec3(0.060, 0.104, 0.028) : kind == 2 ? vec3(0.044, 0.086, 0.032) : kind == 3 ? vec3(0.070, 0.110, 0.034) : kind == 4 ? vec3(0.046, 0.092, 0.028) : kind == 5 ? vec3(0.07, 0.09, 0.036) : vec3(0.15, 0.132, 0.062);
  return mix(m.tone, own, S.x * (kind == 6 ? 0.75 : 0.55));
}
vec3 g_headTone(GMeadow m, vec2 S){
  int kind = int(S.y + 0.5);
  if (kind == 7) return vec3(0.33, 0.24, 0.1);
  if (kind == 8) return vec3(0.105, 0.135, 0.15);
  vec3 tips = mix(m.tone * 1.12 + vec3(0.016, 0.010, 0.0), vec3(0.158, 0.130, 0.066), 0.36 + 0.3 * m.dry);
  if (kind == 0) return tips;
  vec3 own = kind == 1 ? vec3(0.164, 0.131, 0.066) : kind == 2 ? vec3(0.14, 0.13, 0.065) : kind == 3 ? vec3(0.26, 0.22, 0.12) : kind == 4 ? vec3(0.15, 0.16, 0.07) : kind == 5 ? vec3(0.2, 0.135, 0.08) : vec3(0.28, 0.225, 0.115);
  return mix(tips, own, S.x * 0.8);
}
float g_standHeight(float tall, vec2 S){
  int kind = int(S.y + 0.5);
  float own = kind == 1 ? 0.72 : kind == 2 ? 1.2 : kind == 3 ? 0.95 : kind == 4 ? 0.7 : kind == 7 ? 0.95 : kind == 8 ? 0.6 : 0.34;
  return mix(mix(0.09, 0.42, smoothstep(0.08, 0.96, tall)), own, kind == 0 ? 0.0 : S.x);
}

/* the shade the tufts of the sward throw down the sun. Their places come from the same dice
   the grass is grown from, so each shadow lies at the foot of a tuft that is really there,
   at any distance. 0 = open, 1 = in the thick of a shadow */
float g_tuftShade(vec2 xz, vec3 sun, float height){
  const float CS = 0.40;
  vec2 to = sun.xz / max(length(sun.xz), 1e-3);
  float reach = clamp(height * length(sun.xz) / max(sun.y, 0.2), 0.08, 0.62);
  vec2 q = (xz + to * reach * 0.5) / CS, base = floor(q - 0.5);
  float shade = 0.0;
  for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) {
    vec2 c = base + vec2(float(i), float(j));
    uvec2 cell = uvec2(ivec2(c) + 8192);
    vec4 h = g_hash4(cell, 7u), k = g_hash4(cell, 11u);
    vec2 p = (c + 0.5 + (h.xy - 0.5) * 0.94) * CS, a = xz - p;
    /* from the tuft's foot away from the sun, narrowing and thinning as it goes */
    float t = clamp(dot(a, -to) / reach, 0.0, 1.0);
    float d = length(a + to * reach * t), wide = (0.065 + 0.085 * k.w) * (1.0 - 0.35 * t);
    /* a broken edge, as the blades of a real tuft would draw it, not a soft oval */
    float ragged = d + (g_noise(vec2(dot(a, vec2(-to.y, to.x)) * 34.0, dot(a, to) * 21.0) + c * 7.3) - 0.5) * wide * 0.6;
    shade = max(shade, (1.0 - smoothstep(wide * 0.82, wide * 1.12, ragged)) * (1.0 - 0.42 * t) * (0.55 + 0.45 * k.z));
  }
  return shade;
}

${tussocks('g_tussock', 3)}
${tussocks('g_tussockIn', 2)}
/* how thick they stand: few in grazed turf, shoulder to shoulder in an uncut meadow and against a fence */
float g_tussockRank(float tall, float big){ return max(smoothstep(0.10, 0.72, tall), big * 0.85); }
/* the turf and its tussocks in metres: what the map calls tall, grown out */
float g_swardHigh(float tall){ return mix(0.085, 0.42, smoothstep(0.06, 0.92, tall)); }
/* what the tussocks on the side of the sun take from a spot 'low' metres up, in a stand H high */
float g_tussockShade(vec2 xz, vec3 sun, float rank, float H, float low){
  vec2 to = sun.xz / max(sun.y, 0.32), a; float R, up = clamp(H * 0.62, 0.05, 0.34); vec4 K = g_tussockIn(xz + to * up, rank, 1.0, a, R); if (K.x <= 0.0) return 0.0;
  return smoothstep(0.0, 0.45, K.x) * smoothstep(-0.15, 0.40, mix(0.9, 1.5, K.y) - (low + up) / max(H, 0.05) + 0.25);
}

/* how much grass may grow here as far as the path and trodden ground are concerned:
   0 = bare trodden earth, 1 = untouched. 'edge' returns metres beyond the path's ragged
   edge (negative on the path). A: the way map at this spot. */
/* ---- what the wheels have done ----
   metres from the middle of the nearer wheel track. Both the ground itself (21a), its picture (20) and the grass ask here,
   so the ruts run on without a break and the same for all */
float g_rutOff(vec2 xz, float d, float hw){
  return d - min(0.74, hw - 0.24) + (g_noise(xz * 0.16 + 33.0) - 0.5) * 0.5 + (g_noise(xz * 0.9 + 91.0) - 0.5) * 0.14 + (g_noise(xz * 2.6 + 95.0) - 0.5) * 0.06;
}
/* The bed of a cart road: wheels never ran twice in one line, so several broad smooth bands lie side by side, part, meet and fade; between them the
   mud is pushed up in crumbling ribs. x: in a band's floor, y: on a rib, z: which band (its own dice), w: metres from the middle, one side below nought */
vec4 g_tracks(vec2 xz, float d, float hw){
  vec4 W_ = g_W(xz); float l = d, off_ = 1.0 - smoothstep(0.2, 0.55, W_.x), fl = 0.0, rib = 0.0, who = 0.0, wob = (g_noise(xz * 0.42 + 87.0) - 0.5) * 0.26 + (g_noise(xz * 0.9 + 91.0) - 0.5) * 0.15 + (g_noise(xz * 2.7 + 95.0) - 0.5) * 0.045;
  for (int i = 0; i < 2; i++) {      /* measured from the middle, not from one side: so nothing breaks where the sides meet */
    float f = float(i), at = i == 0 ? 0.72 : 1.30; float there = i < 1 ? smoothstep(0.17, 0.42, g_noise(xz * 0.13 + f * 31.0 + 7.0)) : smoothstep(0.38, 0.58, g_noise(xz * 0.12 + f * 31.0 + 7.0));
    float c = at * min(hw / 1.25, 1.95) + (g_noise(xz * 0.10 + f * 17.0 + 33.0) - 0.5) * 0.46 + wob, w = 0.125 + 0.26 * g_noise(xz * 0.27 + f * 13.0 + 3.0) * g_noise(xz * 0.71 + f * 9.0 + 2.0) + 0.05 * g_noise(xz * 1.9 + f * 5.0), t = abs(l - c); if (there < 0.02 || t > w + 0.3) continue;
    float in_ = (1.0 - smoothstep(w * 0.35, w * 1.6, t + (g_noise(xz * 3.6 + 75.0) - 0.5) * 0.10 + (g_noise(xz * 9.0 + 71.0) - 0.5) * 0.04)) * there; if (in_ > fl) { fl = in_; who = (f + 0.5) / 2.0; }
    float e = t - w - 0.075; rib = max(rib, exp(-e * e / 0.0042) * there * (l > c ? 1.0 : 0.65) * smoothstep(0.28, 0.6, g_noise(xz * 1.7 + f * 11.0 + 5.0)));
  }
  off_ *= smoothstep(0.06, 0.34, d); return vec4(fl * off_, rib * (1.0 - fl) * off_, who, l);
}
/* What an iron hoop leaves: a line three fingers wide. No two carts were of one breadth and no horse walks straight, so many such lines of many days lie beside and across
   one another in the trough, each only a few steps long before hooves have trodden it out again; never two clean stripes side by side. x: how deep, y: what they pushed up */
vec2 g_scores(vec2 xz, float l, float hw){
  float cut = 0.0, up = 0.0;
  for (int i = 0; i < 5; i++) {
    float f = float(i), there = smoothstep(0.55, 0.72, g_noise(xz * (0.34 + 0.05 * f) + f * 23.0 + 521.0)); if (there <= 0.0) continue;
    float at = 0.40 + f * 0.135 + (g_noise(xz * 0.21 + f * 19.0 + 531.0) - 0.5) * 0.62 + (g_noise(xz * 1.3 + f * 11.0 + 533.0) - 0.5) * 0.07, t = abs(l - at) + (g_noise(xz * 17.0 + f * 3.0) - 0.5) * 0.018, w = 0.020 + 0.018 * g_noise(xz * 0.8 + f * 7.0);
    there *= 0.35 + 0.65 * smoothstep(0.30, 0.60, g_noise(xz * 1.9 + f * 5.0 + 541.0)); cut = max(cut, (1.0 - smoothstep(w * 0.3, w * 1.8, t)) * there); float e = t - w * 2.2; up = max(up, exp(-e * e / 0.0007) * there * smoothstep(0.35, 0.65, g_noise(xz * 7.0 + f)) * 0.8);
  }
  return vec2(cut, up * (1.0 - cut));
}
/* The form of a cart road: troughs, back and shoulders. The ground itself (21a) and its light from afar (20) both ask here, so a road keeps its shape to the edge of the village */
/* how near this spot lies to the bottom of a wheel trough. Relief, water and colour all ask here: as long as each reckoned the middle for itself, a wall of earth was left standing between rut and water */
float g_trough(vec2 xz, float d, float hw){
  float l_ = d + (g_noise(xz * 0.19 + 41.0) - 0.5) * 0.34 + (g_noise(xz * 0.55 + 43.0) - 0.5) * 0.42, a_ = (l_ - min(0.74, max(hw, 0.9) * 0.62)) / (0.30 + 0.28 * g_noise(xz * 0.5 + 53.0)); return exp(-a_ * a_);
}
float g_form(vec2 xz, float d, float hw, float k, float side){
  float l_ = d + (g_noise(xz * 0.19 + 41.0) - 0.5) * 0.34 + (g_noise(xz * 0.55 + 43.0) - 0.5) * 0.42, half_ = max(hw, 0.9), at_ = min(0.74, half_ * 0.62), a_ = (l_ - at_) / (0.30 + 0.28 * g_noise(xz * 0.5 + 53.0)), b_ = (l_ - half_ * 0.98) / 0.42;
  float vary = 1.35 * smoothstep(0.18, 0.75, g_noise(xz * 0.37 + 45.0));      /* here a deep trough, a few steps on hardly any: the two sides never match */
  float wet_ = g_W(xz).z;      /* in soft ground the wheels go in to the felloes, and what they press out stands beside them in a lip of mud */
  return (exp(-l_ * l_ / 0.13) * 0.045 - exp(-a_ * a_) * mix(0.066 * vary, 0.072, wet_)) * k + exp(-b_ * b_) * 0.060 * side * (1.0 - 0.75 * wet_) * (0.35 + 0.95 * g_noise(xz * 0.23 + 47.0));
}
float g_formAt(vec2 xz){ vec4 a = g_A(xz); float hw = max(a.g * 4.0, 0.2); return g_form(xz, a.r * 6.0, hw, 1.0, 1.0) + (g_noise(xz * 0.31 + 151.0) - 0.5) * 0.11 + (g_noise(xz * 1.05 + 97.0) - 0.5) * 0.030; }
/* where the last rain still stands: a step or two in a wheel line. One answer for relief, colour and water */
/* where moss has closed over a wood's floor, nought to one: the cushions of the relief and the picture on them ask the same place */
float g_mossy(vec2 xz, float drift){ float b1 = g_noise(xz * 0.19 + 5.0), b2 = g_noise(xz * 0.71 + 41.0), b3 = g_noise(xz * 2.3 + 13.0), b4 = g_noise(xz * 6.7 + 29.0);
  return max(smoothstep(0.52, 0.66, b1 * 0.42 + b2 * 0.32 + b3 * 0.26), clamp(smoothstep(0.42, 0.78, drift * 0.9 + (b3 - 0.5) * 0.5 + (b4 - 0.5) * 0.3), 0.0, 1.0)); }
/* no water stands in the ways any more: two pools side by side, one in either rut, every ten steps, looked laid out with a ruler */
float g_puddle(vec2 xz, vec4 tr, float hw){
  return 0.0;
  /* its shore wanders: the map of the soaked places is a coarse one and would show its straight sides */
  vec2 bend_ = vec2(g_noise(xz * 2.1 + 211.0), g_noise(xz * 2.1 + 223.0)) - 0.5, fine_ = vec2(g_noise(xz * 6.3 + 227.0), g_noise(xz * 6.3 + 229.0)) - 0.5;
  float where_ = 0.0; if (where_ <= 0.0) return 0.0;      /* no standing water for now (owner, 16 December): smoothstep(0.30, 0.62, g_W(xz + bend_ * 0.9).z) */ xz += bend_ * 0.34 + fine_ * 0.10;
  return where_ * smoothstep(0.42, 0.85, g_trough(xz, g_A(xz).r * 6.0, hw)) * smoothstep(0.47, 0.62, g_noise(xz * 0.46 + 141.0) * 0.82 + g_noise(xz * 1.9 + 147.0) * 0.18);
}
/* where the crust is whole, and where it has crumbled away: one answer for the relief and for the colour */
float g_crust(vec2 xz){ return smoothstep(0.38, 0.62, g_noise(xz * 0.9 + 191.0) * 0.6 + g_noise(xz * 3.1 + 193.0) * 0.28 + g_noise(xz * 11.0 + 195.0) * 0.12); }
/* tilled earth: how far it is tilled, and where between furrow (0) and ridge (1) this spot lies; w: slices across the land */
float g_tilled(vec2 xz, out float across){
  vec4 E = textureLod(uGMap, vec3(g_uv(xz), 4.0), 0.0); float soil = textureLod(uGMap, vec3(g_uv(xz), 1.0), 0.0).r;
  across = E.g * 2.1 + (g_noise(xz * 0.5 + 301.0) - 0.5) * 0.22 + (g_noise(xz * 1.3 + 303.0) - 0.5) * 0.12 + (g_noise(xz * 2.1 + 307.0) - 0.5) * 0.08 + (g_noise(xz * 5.3 + 309.0) - 0.5) * 0.035;      /* dug by hand and hoe: the rows wander, no line is ruled */
  /* corn, flax and stubble stand on soil too: the first two have a number of their own, stubble is dry as straw */
  return smoothstep(0.47, 0.75, soil) * (1.0 - smoothstep(0.02, 0.12, E.a)) * (1.0 - smoothstep(0.02, 0.12, E.b)) * (1.0 - smoothstep(0.8, 0.95, textureLod(uGMap, vec3(g_uv(xz), 3.0), 0.0).a));
}
float g_slice(float across){ float f = fract(across / 0.3); return f < 0.7 ? smoothstep(0.0, 0.7, f) : 1.0 - smoothstep(0.7, 1.0, f); }
/* ---- stones worn bare in a way ----
   Nobody paved these ways. Wheels and rain have bared the backs of stones that were always in the ground: single ones, a few together,
   of every size, mostly sunk. x: how high this one stands out (0 none), y: its own dice, zw: the way its back falls off */
vec4 g_cobble(vec2 p, float cell){
  p += (vec2(g_noise(p * 3.1), g_noise(p * 3.1 + 43.0)) - 0.5) * cell * 0.5;
  vec2 q = p / cell, b = floor(q); float d1 = 9.0, d2 = 9.0, dice = 0.0; vec2 v1 = vec2(0.0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 c = b + vec2(float(i), float(j)); vec4 h = g_hash4(uvec2(ivec2(c) + 16384), 77u);
    vec2 v = q - (c + 0.14 + 0.72 * h.xy); float l = length(v) * (0.82 + 0.4 * h.w);
    if (l < d1) { d2 = d1; d1 = l; v1 = v; dice = h.z; } else if (l < d2) d2 = l;
  }
  float gap = d2 - d1; return vec4(smoothstep(0.05, 0.32, gap), dice, v1);
}
/* the heart of the village, house by house: there feet have trodden the ruts out and no grass holds in the middle */
float g_core(vec2 xz){ return 1.0 - smoothstep(38.0, 72.0, length(vec2((xz.x + 105.0) * 0.9, xz.y + 268.0))); }
/* how many of them show here: they come in runs, where the earth over them is thinnest */
float g_bared(vec2 xz){
  float a = g_noise(xz * 0.21 + 401.0) * 0.55 + g_noise(xz * 0.83 + 407.0) * 0.45;
  return 0.015 + 0.17 * smoothstep(0.52, 0.78, a);
}
/* one spot of the bed: x stands out, y dice, zw falls off; big and small ones mixed */
vec4 g_stoneAt(vec2 xz){
  float much = g_bared(xz); vec4 a = g_cobble(xz, 0.34), b = g_cobble(xz + 37.0, 0.15);
  a.x *= step(fract(a.y * 91.7), much * 0.55); b.x *= step(fract(b.y * 91.7), much * 0.9); return a.x > b.x * 0.7 ? a : b;
}
float g_town(vec2 xz){ return 1.0 - smoothstep(95.0, 150.0, length(vec2((xz.x + 105.0) * 0.9, xz.y + 268.0))); }
float g_pathGrass(vec2 xz, vec4 A, out float edge, out float crown){
  float d = A.r * 6.0, hw = max(A.g * 4.0, 0.3), town = g_town(xz);
  if (d - hw > 1.9 && A.b < 0.03) { edge = d - hw; crown = 0.0; return 1.0; }
  float n1 = g_noise(xz * 1.5 + 3.7), n2 = g_noise(xz * 4.6 + 11.0), n3 = g_noise(xz * 13.0 + 5.0);
  float rag = (n1 - 0.5) * 0.52 + (n2 - 0.5) * 0.46 + (n3 - 0.5) * 0.22;
  rag += (g_noise(xz * 2.6 + 29.0) - 0.5) * 0.24;
  /* the turf ends in lobes and bites, a step or so across, and here and there a tongue of it runs out into the way */
  rag += (smoothstep(0.36, 0.64, g_noise(xz * 0.62 + 151.0)) - 0.5) * 0.26 * smoothstep(0.5, 1.2, hw);
  edge = d - hw * 0.95 + rag;
  /* beside the way runs a narrow footpath, a strip of turf between them: people on foot keep out of the mud */
  { float there = 0.0 * step(0.8, hw) * (1.0 - 0.8 * town), off = abs(d - hw - 0.95 - (g_noise(xz * 0.2 + 217.0) - 0.5) * 0.7);
    if (there > 0.0) edge = min(edge, mix(9.0, off - 0.17 + rag * 0.5, there)); }
  float g = smoothstep(-0.22, 0.34, edge);
  /* the grassy strip that survives between the wheel tracks */
  float strip = 1.0 - smoothstep(0.16, 0.44, d + rag * 0.42);
  float where = smoothstep(0.30, 0.48, g_noise(xz * 0.21 + 17.0) * 0.72 + n1 * 0.28 - 0.13 * smoothstep(1.15, 1.5, hw)) * smoothstep(0.58, 0.72, hw) * (1.0 - 0.97 * g_core(xz));
  crown = strip * where * step(d, hw);
  g = max(g, crown * smoothstep(0.26, 0.6, n2 * 0.6 + n3 * 0.4) * 0.95);
  { float isle = smoothstep(0.36, 0.60, g_W(xz).x + (n1 - 0.5) * 0.34 + (n2 - 0.5) * 0.50 + (n3 - 0.5) * 0.18); crown = max(crown, isle); g = max(g, isle); }
  /* stray tufts that have found a hold anywhere between the tracks and the verge */
  g = max(g, smoothstep(0.62, 0.78, g_noise(xz * 2.3 + 51.0) * 0.7 + n3 * 0.3) * smoothstep(0.4, 0.65, n2) * 0.7 * smoothstep(-0.75, -0.1, edge));
  /* yards and doorsteps: torn, tufted edges */
  float worn = A.b + (n1 - 0.5) * 0.42 + (n2 - 0.5) * 0.36 + (n3 - 0.5) * 0.24 + (g_noise(xz * 7.3 + 61.0) - 0.5) * 0.3 + (g_noise(xz * 17.0 + 67.0) - 0.5) * 0.16;      /* crumbled to the single tuft: no edge drawn with a brush */
  /* between the turf and the bare earth a strip where single tufts still hold, thinning out */
  float tuft_ = smoothstep(0.5, 0.72, g_noise(xz * 4.1 + 71.0) * 0.7 + g_noise(xz * 11.0 + 73.0) * 0.3);
  g *= mix(1.0, tuft_ * 0.8, smoothstep(0.3, 0.44, worn)) * (1.0 - smoothstep(0.5, 0.7, worn));
  return g;
}

/* wind: slow gusts that travel across the island, with a faster ripple on top.
   returns the push along uWind in 0..~1.6 */
float g_gust(vec2 xz, float t){
  vec2 dir = normalize(uWind.xy + vec2(1e-4));
  vec2 p = xz - dir * t * 3.4;
  float a = g_noise(p * 0.11);
  float b = g_noise(p * 0.42 + 13.0 + vec2(0.0, t * 0.14));
  return smoothstep(0.32, 0.86, a) * 1.0 + (b - 0.5) * 0.46 + 0.2;
}
`;
})();
