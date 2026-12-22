/* Dead wood: what makes a wood a wood and not a plantation. Trunks that came down years ago and
   wear a pelt of moss, the root plates they tore up, stems the wind snapped off at a man's height,
   stumps with their buttresses, shelf fungi on all of them. Each is modelled here ring by ring, in
   three levels of detail cut from one and the same shape, wears photographed bark (05c-scans) and
   lies on the ground as it really is there. */
(() => {
  'use strict';
  const SK = window.SK, TAU = Math.PI * 2, V = SK.v3;
  const BARK = 0, HEART = 1, EARTH = 2, SHELF = 3;
  const hash = (a, b, c) => { const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return s - Math.floor(s); };
  const n2 = (x, y, s) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return SK.mix(SK.mix(hash(i, j, s), hash(i + 1, j, s), u), SK.mix(hash(i, j + 1, s), hash(i + 1, j + 1, s), u), v); };
  /* round a trunk: the noise closes on itself */
  const ring = (a, v, k, s) => n2(Math.cos(a) * k + 40, Math.sin(a) * k + v, s) * 2 - 1;

  /* ---------- the shapes ---------- */
  const builder = (q) => {
    const P = [], U = [], K = [], I = [], m = {
      P, U, K, I, q,
      v(p, u, w, kind, ao) { P.push(p[0], p[1], p[2]); U.push(u, w); K.push(kind, ao); return P.length / 3 - 1; },
      quad(a, b, c, d) { I.push(a, b, c, a, c, d); },
      /* a round thing along a line: at(t) its middle, r(t, a) its radius there, end(a): how far the broken rim sticks out */
      stem(at, L, r, o) {
        const S = Math.max(5, Math.round((o.sides || 30) / [1, 2, 3.6][q])), N = Math.max(2, Math.round((o.rows || L * 9) / [1, 2.4, 7][q])), rows = [], kind = o.kind || BARK;
        const frame = (t) => { const e = 0.01, T = V.norm(V.sub(at(Math.min(1, t + e)), at(Math.max(0, t - e)))), s = V.norm(V.cross(Math.abs(T[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], T)); return [T, s, V.cross(T, s)]; };
        const put = (t, a, k, along, kd, ao) => { const [T, s, b] = frame(t), c = at(t), R = r(t, a) * k; return [V.add(V.add(c, V.scale(T, along)), V.add(V.scale(s, Math.cos(a) * R), V.scale(b, Math.sin(a) * R))), R]; };
        for (let i = 0; i <= N; i++) { const t = i / N, row = []; for (let j = 0; j <= S; j++) { const a = j / S * TAU, out = i === N && o.tip ? o.tip(a) : i === 0 && o.tail ? -o.tail(a) : 0, p = put(t, a, 1, out); row.push(m.v(p[0], a * (o.girth || r(0.5, 0)), t * L, kind, o.ao ? o.ao(t, a) : 1)); } rows.push(row); }
        for (let i = 0; i < N; i++) for (let j = 0; j < S; j++) m.quad(rows[i][j], rows[i][j + 1], rows[i + 1][j + 1], rows[i + 1][j]);
        /* a broken end: the wall of splinters, then the rotten hollow behind it */
        for (const e of [o.tip && 1, o.tail && 0]) { if (e !== 1 && e !== 0) continue; const way = e ? 1 : -1, rim = e ? o.tip : o.tail; let last = null;
          for (const [k, deep, ao] of q > 1 ? [[0.9, 0.9, 0.8], [0, -0.3, 0.35]] : [[0.93, 1, 0.85], [0.8, 0.55, 0.7], [0.55, -0.25, 0.5], [0.25, -0.5, 0.35], [0, -0.6, 0.3]]) { const row = []; for (let j = 0; j <= S; j++) { const a = j / S * TAU, p = put(e, a, k, way * (deep > 0 ? rim(a) * deep : deep * r(e, 0)) + way * 0.06 * k * ring(a, k * 3, 3.1, 77) * r(e, 0)); row.push(m.v(p[0], a * k * r(e, 0) * 2, k * r(e, 0) * 2 + 9, HEART, ao)); } if (last) for (let j = 0; j < S; j++) e ? m.quad(last[j], last[j + 1], row[j + 1], row[j]) : m.quad(last[j + 1], last[j], row[j], row[j + 1]); last = row; } }
      },
      /* shelves of fungus, one over the other */
      shelf(p, out, side, w) {
        const S = [9, 5, 3][q], up = [0, 1, 0], base = []; for (const [k, y, ao] of [[1, 0.0, 1], [0.62, 0.16, 1], [0.0, 0.3, 0.9]]) { const row = []; for (let j = 0; j <= S; j++) { const a = -Math.PI / 2 + Math.PI * j / S, wav = 1 + 0.08 * Math.sin(a * 5 + p[0] * 9); row.push(m.v(V.add(p, V.add(V.add(V.scale(out, Math.cos(a) * w * k * wav), V.scale(side, Math.sin(a) * w * 1.25 * k * wav)), V.scale(up, y * w))), k, j / S, SHELF, ao)); } base.push(row); }
        const under = []; for (let j = 0; j <= S; j++) { const a = -Math.PI / 2 + Math.PI * j / S; under.push(m.v(V.add(p, V.add(V.add(V.scale(out, Math.cos(a) * w * 0.3), V.scale(side, Math.sin(a) * w * 0.5)), V.scale(up, -0.22 * w))), 0, j / S, SHELF, 0.4)); }
        for (let j = 0; j < S; j++) { m.quad(base[0][j], base[1][j], base[1][j + 1], base[0][j + 1]); m.quad(base[1][j], base[2][j], base[2][j + 1], base[1][j + 1]); m.quad(under[j], base[0][j], base[0][j + 1], under[j + 1]); }
      },
      done() {
        /* one slope for every corner that lies in the same place and is of the same stuff */
        const n = P.length / 3, N = new Float32Array(n * 3), at = new Map(), who = new Int32Array(n); for (let i = 0; i < n; i++) { const k = Math.round(P[i * 3] * 4e3) + '_' + Math.round(P[i * 3 + 1] * 4e3) + '_' + Math.round(P[i * 3 + 2] * 4e3) + '_' + K[i * 2]; let j = at.get(k); if (j === undefined) at.set(k, j = i); who[i] = j; }
        for (let i = 0; i < I.length; i += 3) { const [a, b, c] = [I[i] * 3, I[i + 1] * 3, I[i + 2] * 3], u = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], w = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]], x = V.cross(u, w); for (const e of [I[i], I[i + 1], I[i + 2]]) { const j = who[e] * 3; N[j] += x[0]; N[j + 1] += x[1]; N[j + 2] += x[2]; } }
        const D = new Float32Array(n * 10); let ball = 0; for (let i = 0; i < n; i++) { const j = who[i] * 3, l = Math.hypot(N[j], N[j + 1], N[j + 2]) || 1; D.set([P[i * 3], P[i * 3 + 1], P[i * 3 + 2], N[j] / l, N[j + 1] / l, N[j + 2] / l, U[i * 2], U[i * 2 + 1], K[i * 2], K[i * 2 + 1]], i * 10); }
        return { D, I: new Uint32Array(I), n: I.length };
      },
    };
    return m;
  };
  /* the skin of an old trunk: ribs, hollows, knots and the bulges of grown-over wounds */
  const skin = (R, taper, s) => (t, a) => R * (1 - taper * t) * (1 + (R > 0.2 ? 0.17 : 0.10) * ring(a, t * (R > 0.2 ? 6 : 4), 1.1, s) + 0.055 * ring(a, t * 13, 2.6, s + 1) + 0.03 * ring(a, t * 40, 5.5, s + 2));
  /* a break: wood does not snap in a ring of even teeth. It tears on the side it fell away from, so that side stands high in long slivers (the hinge) and the other
     breaks low; over all of it the fibres stand in splinters of every length. The old one was a crown of seven like teeth */
  const splint = (R, s, k) => { const hinge = s * 2.39996; return (a) => { const side = 0.5 + 0.5 * Math.cos(a - hinge), big = Math.max(0, 0.5 + 0.5 * ring(a, 1, 1.0, s)), fine = Math.abs(ring(a, 5, 7.5, s + 3)), fibre = Math.abs(ring(a, 9, 16, s + 4));
    return R * k * (0.16 + 1.3 * Math.pow(side, 1.7) * (0.4 + 0.95 * big * big) + 0.40 * fine * (0.3 + 0.7 * side) + 0.17 * fibre); }; };
  const roots = (m, r, c, axis, R, many, reach, down, thin = 1) => {
    const s = V.norm(V.cross(Math.abs(axis[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], axis)), b = V.cross(axis, s);
    for (let i = 0; i < many; i++) {
      const a = i / many * TAU + (r() - 0.5) * 0.5, L = reach * (0.55 + r() * 0.6), r0 = R * (0.16 + r() * 0.16) * thin * (thin < 1 ? 0.5 + r() * r() * 1.3 : 1), dir = V.add(V.scale(s, Math.cos(a)), V.scale(b, Math.sin(a))), w0 = r() * 9, bend = (r() - 0.5) * 0.7, tang = V.cross(axis, dir), lean = down * (0.4 + r() * 0.7);
      const at = (t) => V.add(c, V.add(V.add(V.scale(dir, R * 0.45 + t * L), V.scale(tang, bend * L * t * t + 0.06 * L * Math.sin(t * 7 + w0))), V.scale(axis, -lean * L * t * t + 0.05 * L * Math.sin(t * 5 + w0 * 2))));
      m.stem(at, L, (t, x) => r0 * Math.pow(1 - t * 0.94, 0.75) * (1 + 0.14 * ring(x, t * 6 + w0, 1.3, 5)), { sides: 12, rows: 11, girth: r0, ao: (t) => 0.55 + 0.45 * t });
      if (m.q < 2) for (let k = 0; k < 2; k++) { const t0 = 0.4 + r() * 0.4, p = at(t0), d = V.norm(V.add(V.add(dir, V.scale(tang, (r() - 0.5) * 2.4)), V.scale(axis, (r() - 0.6) * 1.2))), l = L * (0.25 + r() * 0.3); m.stem((t) => V.add(p, V.add(V.scale(d, t * l), V.scale(tang, 0.1 * l * Math.sin(t * 6 + k)))), l, (t) => r0 * 0.42 * Math.pow(1 - t * 0.93, 0.8), { sides: 7, rows: 5, girth: r0 * 0.4 }); }
    }
  };
  const stubs = (m, r, at, L, skin_, many, long) => { for (let i = 0; i < many; i++) { const t = 0.16 + 0.78 * (i + r()) / many, a = r() * TAU, R = skin_(t, a), c = at(t), T = V.norm(V.sub(at(Math.min(1, t + 0.02)), c)), s = V.norm(V.cross([0, 1, 0], T)), b = V.cross(T, s), d = V.norm(V.add(V.add(V.scale(s, Math.cos(a)), V.scale(b, Math.sin(a))), V.scale(T, 0.35 + r() * 0.5))), l = long * (0.25 + r() * r() * 1.2), r0 = R * (0.12 + r() * 0.16), w = r() * 9, p = V.add(c, V.scale(d, R * 0.7)); m.stem((u) => V.add(p, V.add(V.scale(d, u * l), [0, -0.10 * l * u * u + 0.04 * l * Math.sin(u * 6 + w), 0])), l, (u, x) => r0 * (1.5 - 0.5 * Math.min(1, u * 6)) * (1 - 0.55 * u) * (1 + 0.1 * ring(x, u * 5, 1.4, 8)), { sides: 10, rows: 6, girth: r0, tip: splint(r0, w, 1.6) }); } };

  /* what there is: name, how it lies, and its model at a level of detail */
  const log = (seed, L, R, o) => ({ lies: true, L, R, make(q) {
    const r = SK.rng(seed), m = builder(q), bow = [(r() - 0.5) * 0.08 * L, (r() - 0.5) * 0.10 * L], w = r() * 9, f = skin(R, o.taper || 0.36, seed), at = (t) => [t * L, 0.04 * R * Math.sin(t * 9 + w) + bow[0] * 0.15 * Math.sin(t * Math.PI), bow[1] * Math.sin(t * Math.PI) * 0.8 + 0.2 * R * Math.sin(t * 5 + w)];
    const butt = o.plate ? (t, a) => f(t, a) * (1 + 0.7 * Math.pow(Math.max(0, 1 - t * L / (R * 3.4)), 2) * (1 + 0.3 * Math.sin(a * 5 + w))) : f;
    m.stem(at, L, butt, { sides: 34, girth: R, rows: L * 8, tip: splint(R * 0.62, seed + 5, 1.5), tail: o.plate ? null : splint(R, seed + 9, o.sawn ? 0.06 : 1.2) });
    stubs(m, r, at, L, butt, o.stubs || 4, o.arm || 0.7);
    if (o.fork) { const t0 = 0.62, p = at(t0), l = L * 0.42, rr = R * 0.5; m.stem((t) => V.add(p, [t * l * 0.86, t * l * 0.10 + 0.05 * Math.sin(t * 8), t * l * (o.fork) + 0.06 * Math.sin(t * 6)]), l, skin(rr, 0.6, seed + 3), { sides: 18, girth: rr, rows: l * 8, tip: splint(rr * 0.4, seed + 4, 1.6) }); }
    if (o.plate) {
      roots(m, r, [0.0, 0, 0], [1, 0, 0], R * 1.5, 24, R * 3.1, 0.16, 0.55);      /* a root plate holds many roots, most of them no thicker than an arm and torn off short: thirteen thick ones stood out of it like antlers */
      /* the earth it took along, hanging between the roots */
      const E = R * 2.9, S = [26, 14, 8][q], rows = []; for (let i = 0; i <= 6; i++) { const row = []; for (let j = 0; j <= S; j++) { const a = j / S * TAU, k = i / 6, e = E * k * (0.82 + 0.28 * ring(a, 2, 1.7, seed + 21)), lump = ((0.5 + 0.5 * ring(a, k * 4, 2.4, seed + 22)) * 0.8 + 0.35 * ring(a * 3.0, k * 9, 2.0, seed + 23)) * R;      /* clods, not a plate: the face of the torn earth is all knobs and hollows */ row.push(m.v([-0.35 * R - lump * (1 - k * k) - 0.2 * R * (1 - k), Math.cos(a) * e, Math.sin(a) * e], Math.cos(a) * e, Math.sin(a) * e, EARTH, 0.55 + 0.45 * k)); } rows.push(row); } for (let i = 0; i < 6; i++) for (let j = 0; j < S; j++) m.quad(rows[i][j + 1], rows[i][j], rows[i + 1][j], rows[i + 1][j + 1]);
      const back = rows[6].map((_, j) => { const a = j / S * TAU; return m.v([0.25 * R, Math.cos(a) * R * 1.1, Math.sin(a) * R * 1.1], Math.cos(a) * R, Math.sin(a) * R, EARTH, 0.35); }); for (let j = 0; j < S; j++) m.quad(rows[6][j + 1], rows[6][j], back[j], back[j + 1]);
    }
    if (o.shelves) for (let i = 0; i < o.shelves; i++) { const t = 0.2 + r() * 0.6, sd = r() < 0.5 ? 1 : -1; for (let k = 0, n = 2 + (r() * 3 | 0); k < n; k++) { const tt = t + (r() - 0.5) * 0.5 / L, e = (r() - 0.2) * 0.8, c = at(tt), R_ = butt(tt, 0); m.shelf(V.add(c, [0, Math.sin(e) * R_ * 0.9, sd * Math.cos(e) * R_ * 0.92]), [0, 0, sd], [1, 0, 0], 0.07 + r() * 0.09); } }
    return m.done();
  } });
  const standing = (seed, H, R, o) => ({ lies: false, L: H, R, make(q) {
    const r = SK.rng(seed), m = builder(q), f = skin(R, o.taper || 0.2, seed), w = r() * 9, lean = [(r() - 0.5) * 0.12, (r() - 0.5) * 0.12], at = (t) => [lean[0] * H * t, -0.12 + t * (H + 0.12), lean[1] * H * t];
    const flare = (t, a) => f(t, a) * (1 + (0.28 + 0.55 * Math.pow(0.5 + 0.5 * Math.sin(a * 5 + w + 0.6 * Math.sin(a * 2)), 2)) * Math.exp(-t * H / (R * 0.85)));
    m.stem(at, H, flare, { sides: 76, girth: R, rows: H * 10 + 6, tip: o.sawn ? () => 0.012 : splint(R, seed + 5, o.jag || 1.5) });
    roots(m, r, [0, 0.02, 0], [0, 1, 0], R * 1.55, 7, R * 2.4, 0.22);
    if (o.arms) stubs(m, r, at, H, f, o.arms, 0.8);
    for (let i = 0; i < (o.shelves || 0); i++) { const a = r() * TAU, h0 = 0.25 + r() * 0.55; for (let k = 0, n = 2 + (r() * 3 | 0); k < n; k++) { const t = Math.min(0.92, h0 + (k * 0.13) / H), aa = a + (r() - 0.5) * 0.6, d = [Math.cos(aa), 0, Math.sin(aa)], c = at(t); m.shelf(V.add(c, V.scale(d, f(t, aa) * 0.95)), d, [-d[2], 0, d[0]], 0.08 + r() * 0.1); } }
    return m.done();
  } });
  const KINDS = {
    log_a: log(11, 9.5, 0.36, { stubs: 7, arm: 1.0, shelves: 3 }), log_b: log(23, 6.2, 0.44, { stubs: 4, fork: 0.5, shelves: 2 }), log_c: log(37, 12.5, 0.29, { stubs: 12, arm: 0.9 }), log_d: log(41, 3.6, 0.40, { stubs: 2, shelves: 3, taper: 0.15 }), log_e: log(43, 4.8, 0.2, { stubs: 5, arm: 0.6 }),
    fall_a: log(53, 14, 0.42, { stubs: 11, arm: 1.2, plate: true, shelves: 1 }), fall_b: log(59, 10.5, 0.34, { stubs: 8, arm: 1.0, plate: true, fork: -0.45 }),
    stump_a: standing(61, 0.62, 0.36, { sawn: false, jag: 0.7, shelves: 1 }), stump_b: standing(67, 0.42, 0.42, { sawn: true }), stump_c: standing(71, 1.2, 0.34, { jag: 1.5, shelves: 2 }),
    snap_a: standing(73, 4.2, 0.33, { jag: 2.4, arms: 3, shelves: 4 }), snap_b: standing(79, 7.0, 0.30, { jag: 2.8, arms: 7, shelves: 3 }),
    /* the thin ones: young spruces that died in the dark of the others and toppled with their dry boughs on, and what is left of them after ten years */
    pole_a: log(83, 9.6, 0.082, { stubs: 38, arm: 1.5, taper: 0.62 }), pole_b: log(89, 7.0, 0.070, { stubs: 30, arm: 1.2, taper: 0.60 }), pole_c: log(97, 5.2, 0.060, { stubs: 12, arm: 0.6, taper: 0.5 }),
    rail_a: log(101, 2.9, 0.078, { stubs: 6, arm: 0.35, taper: 0.25 }), rail_b: log(103, 2.2, 0.062, { stubs: 4, arm: 0.5, taper: 0.3 }), rail_c: log(107, 1.5, 0.085, { stubs: 3, arm: 0.25, taper: 0.2 }),
  };

  /* ---------- the shaders ---------- */
  const VS = (G) => `
uniform vec3 uWind;
${G.GLSL}
layout(location = 0) in vec3 aPos; layout(location = 1) in vec3 aNormal; layout(location = 2) in vec4 aUv;
layout(location = 5) in vec4 iA; layout(location = 6) in vec4 iB; layout(location = 7) in vec4 iC;
uniform mat4 uViewProj;
out vec3 vPos; out vec3 vNormal; out vec4 vUv; flat out vec3 vOwn; flat out vec2 vFade; out float vOver;
vec3 turn(vec3 v){ return v + 2.0 * cross(iB.xyz, cross(iB.xyz, v) + iB.w * v); }
void main(){ vPos = turn(aPos * iA.w) + iA.xyz; vNormal = turn(aNormal); vUv = aUv; vUv.xy *= iA.w; vOwn = iC.xyz; vFade = iC.w >= 0.0 ? vec2(0.0, iC.w) : vec2(1.0 + iC.w, 1.01); { vec2 gs_; vOver = vPos.y - g_height(vPos.xz, gs_); }      /* over the ground as it truly lies there */ gl_Position = uViewProj * vec4(vPos, 1.0); }`;
  const VS_MOSS = (G) => `
uniform vec3 uWind;
${G.GLSL}
layout(location = 0) in vec3 aPos; layout(location = 1) in vec3 aNormal; layout(location = 2) in vec4 aUv;
layout(location = 5) in vec4 iA; layout(location = 6) in vec4 iB; layout(location = 7) in vec4 iC;
uniform mat4 uViewProj; uniform float uShell; out vec3 vRoot;
out vec3 vPos; out vec3 vNormal; out vec4 vUv; flat out vec3 vOwn; flat out vec2 vFade; out float vOver;
vec3 turn(vec3 v){ return v + 2.0 * cross(iB.xyz, cross(iB.xyz, v) + iB.w * v); }
void main(){ vPos = turn(aPos * iA.w) + iA.xyz; vNormal = turn(aNormal); vUv = aUv; vUv.xy *= iA.w; vOwn = iC.xyz; vFade = iC.w >= 0.0 ? vec2(0.0, iC.w) : vec2(1.0 + iC.w, 1.01); vRoot = vPos; { vec2 gs_; vOver = vPos.y - g_height(vPos.xz, gs_); } vPos += (normalize(vNormal) * uShell + vec3(0.0, -0.25, 0.0) * uShell * uShell) * 0.036; gl_Position = uViewProj * vec4(vPos, 1.0); }`;
  const FS_MOSS = (G) => `
${SK.GLSL_FRAME}
${SK.GLSL_LIGHTING}
#define G_BASE
${G.GLSL}
uniform float uShell;
in vec3 vRoot; in vec3 vPos; in vec3 vNormal; in vec4 vUv; flat in vec3 vOwn; flat in vec2 vFade; in float vOver;
${SK.GLSL_PLATES}
float n3(vec3 p){ float z = p.y, i = floor(z), f = z - i; f = f * f * (3.0 - 2.0 * f); return mix(g_noise(p.xz + i * vec2(37.0, 17.0)), g_noise(p.xz + (i + 1.0) * vec2(37.0, 17.0)), f); }
${SK.GLSL_PELT}
void main(){
  vec3 Ng = normalize(vNormal), P = vRoot; float dist = distance(uCamPos, P), kind = vUv.z; if (dist > 10.0 || kind > 2.5) discard;
  float mid = n3(P * 0.9 + 3.0), small = n3(P * 3.1 + 7.0), cush = n3(P * 6.5 + 2.0); float above = vOver;
  float tongue = g_noise(vec2(vUv.y * 2.3, vOwn.y * 17.0)) * 0.55 + small * 0.3 + mid * 0.35, moss = smoothstep(0.53, 0.74, Ng.y * 0.52 + tongue * 0.62 + vOwn.z * -0.05 + 0.10 * (1.0 - smoothstep(0.0, 0.5, above)) - (kind > 0.5 ? 0.22 : 0.0)) * (0.35 + 0.65 * vOwn.y) * smoothstep(-0.35, 0.15, Ng.y) * smoothstep(0.36, 0.54, g_noise((P.xz + (vec2(n3(P * 4.3 + 11.0), n3(P * 4.3 + 23.0)) - 0.5) * 0.7 + (vec2(n3(P * 17.0 + 1.0), n3(P * 17.0 + 8.0)) - 0.5) * 0.16) * 1.5 + 61.0) * 0.62 + g_noise(P.xz * 5.2 + 17.0) * 0.38);
  if (kind > 0.5) moss *= smoothstep(0.1, 0.5, Ng.y);
  float tall = moss * (0.3 + 1.0 * smoothstep(0.3, 0.7, cush)) * (1.0 - smoothstep(7.0, 10.0, dist)); if (tall < uShell * 0.8) discard;
  float id; if (!pelt(P, 270.0, tall, uShell, 0.64, 0.20, length(fwidth(P)), id)) discard;
  SKSurface s; s.albedo = mix(vec3(0.053, 0.064, 0.016), vec3(0.100, 0.104, 0.030), smoothstep(0.42, 0.75, small * 0.7 + id * 0.35)) * mix(0.26, 1.02, smoothstep(0.0, 0.85, uShell / max(tall, 0.2))) * mix(0.70, 1.22, id) * mix(vec3(1.0), vec3(1.05, 0.99, 0.84), smoothstep(0.50, 0.72, n3(P * 9.0 + 31.0)));
  s.N = normalize(Ng + (h33(floor(P * 230.0)) - 0.5) * 0.9 + vec3(0.0, 0.25, 0.0)); s.Ng = Ng; s.P = vPos; s.rough = 0.95; s.metal = 0.0; s.thin = 0.28; s.ao = vUv.w * mix(0.35, 1.0, uShell / max(tall, 0.2));
  sk_plate(s, 1.0, 2);
}`;
  const FS = (G) => `
${SK.GLSL_FRAME}
${SK.GLSL_LIGHTING}
#define G_BASE
${G.GLSL}
uniform mediump sampler2DArray uAlbedo, uSurface;
${SK.GLSL_SCANS}
in vec3 vPos; in vec3 vNormal; in vec4 vUv; flat in vec3 vOwn; flat in vec2 vFade; in float vOver;
${SK.GLSL_PLATES}
${SK.GLSL_SHARE}
${SK.GLSL_LICHEN}
float n3(vec3 p){ float z = p.y, i = floor(z), f = z - i; f = f * f * (3.0 - 2.0 * f); return mix(g_noise(p.xz + i * vec2(37.0, 17.0)), g_noise(p.xz + (i + 1.0) * vec2(37.0, 17.0)), f); }
void main(){
  if (sk_notMine(vFade)) discard;
  /* where it lies in the leaves there is no line either: they have crept up it, and that edge is torn (25b, FS_BARK) */
  float creep_ = 0.5, soil_ = 0.0; if (vOver < 0.22) { creep_ = n3(vPos * vec3(7.5, 3.0, 7.5) + 5.0) * 0.45 + n3(vPos * 24.0 + 11.0) * 0.33 + mix(0.5, n3(vPos * 73.0 + 3.0), 1.0 - smoothstep(0.006, 0.016, length(fwidth(vPos)))) * 0.22; float rim_ = 0.003 + 1.2 * 0.040 * smoothstep(0.36, 0.72, creep_); soil_ = 1.0 - smoothstep(rim_ - 0.004, rim_ + 0.010, vOver); }
  vec3 Ng = normalize(vNormal), P = vPos, dx = dFdx(P), dy = dFdy(P); float px = length(fwidth(P)), kind = vUv.z; if (kind > 1.5 && kind < 2.5 && dot(Ng, uCamPos - P) < 0.0) Ng = -Ng;      /* the earth between torn-up roots is seen from either side: with its back to the light it was a black disc */
  vec2 ux = dFdx(vUv.xy), uy = dFdy(vUv.xy); vec3 Tu = dx * uy.y - dy * ux.y, Tv = dy * ux.x - dx * uy.x; float inv_ = inversesqrt(max(max(dot(Tu, Tu), dot(Tv, Tv)), 1e-20)); Tu *= inv_; Tv *= inv_; if (dot(cross(dx, dy), Ng) < 0.0) { }
  float mid = n3(P * 0.9 + 3.0), small = n3(P * 3.1 + 7.0), fine = n3(P * 11.0), h = 0.5, rough = 0.9, ao = vUv.w, silver_ = 0.0; vec3 c; vec2 b = vec2(0.0);
  if (kind < 0.5) {
    /* bark: furrowed where it still holds, gone in plates where it has let go and the grey wood lies bare */
    float L = vOwn.x < 0.5 ? S_bark_brown : vOwn.x < 1.5 ? S_bark_oak : S_bark_moss, Z = 1.0; vec3 at = vec3(vUv.xy / Z, L); vec4 t = texture(uAlbedo, at), s = texture(uSurface, at); c = t.rgb * mix(1.0, s.a, 0.7) * vec3(0.88, 0.82, 0.76); h = t.a;      /* a fallen trunk has gone grey-brown in the damp; at the old shade it shone like sanded pine */ b = (s.rg * 2.0 - 1.0) * 1.5;
    /* bare wood: long fibres that sway a little and flow round the knots, finer ones in them, and thin dark checks with an edge to them where it dried and split. It was a few broad smeared stripes */
    float sway_ = (g_noise(vec2(vUv.x * 3.1, vUv.y * 1.3) + 5.0) - 0.5) * 0.11 + (g_noise(vec2(vUv.x * 11.0, vUv.y * 3.7) + 25.0) - 0.5) * 0.022, across_ = vUv.x + sway_, f1_ = 1.0 - smoothstep(0.004, 0.012, px), f2_ = 1.0 - smoothstep(0.0016, 0.005, px), f3_ = 1.0 - smoothstep(0.0007, 0.0022, px); vec2 g = vec2(across_ * 84.0, vUv.y * 4.2);
    float grain = g_noise(vec2(across_ * 31.0, vUv.y * 1.6)) * 0.26 + mix(0.5, g_noise(g * vec2(1.7, 1.3)), f1_) * 0.26 + mix(0.5, g_noise(g * vec2(4.3, 3.1)), f2_) * 0.26 + mix(0.5, g_noise(g * vec2(11.0, 9.0)), f3_) * 0.22;
    float c1_ = abs(g_noise(vec2(across_ * 23.0, vUv.y * 0.9) + 9.0) - 0.5), c2_ = abs(g_noise(vec2(across_ * 61.0, vUv.y * 2.6) + 49.0) - 0.5), w_ = 0.016 + px * 9.0, crack = max((1.0 - smoothstep(w_ * 0.4, w_, c1_)) * smoothstep(0.40, 0.62, g_noise(vec2(vUv.x * 4.0, vUv.y * 2.1) + 71.0)) * min(1.0, 0.016 / w_ * 1.6), (1.0 - smoothstep(0.02, 0.05 + px * 12.0, c2_)) * 0.55 * f1_ * smoothstep(0.45, 0.65, g_noise(vec2(vUv.x * 7.0, vUv.y * 3.3) + 13.0)));
    /* where the bark has let go: plates with a torn rim that runs along the fibres, never the straight sides of a sheet of chance */
    vec3 tear_ = P + (vec3(n3(P * 5.3 + 3.0), n3(P * 5.3 + 43.0), n3(P * 5.3 + 83.0)) - 0.5) * 0.42; float off = smoothstep(0.56, 0.61, n3(tear_ * 1.7 + vOwn.y * 31.0) * 0.56 + small * 0.20 + (1.0 - h) * 0.14 + (grain - 0.5) * 0.30 + (fine - 0.5) * 0.10 + vOwn.z * 0.12 + 0.04);
    vec3 bare = mix(vec3(0.070, 0.054, 0.038), vec3(0.185, 0.160, 0.130), smoothstep(0.36, 0.64, grain)) * mix(0.8, 1.12, mid) * (1.0 - 0.72 * crack);
    /* What one sees of such a trunk from five steps on: long drying splits as deep as a finger, and broad threads of silver and brown between them. All the grain above is finer than that, it went out with the distance and left a post of clay */
    float long_ = g_noise(vec2(across_ * 6.5, vUv.y * 0.28) + 211.0) * 0.6 + g_noise(vec2(across_ * 17.0, vUv.y * 0.70) + 157.0) * 0.4, c3_ = g_noise(vec2(across_ * 11.0, vUv.y * 0.36) + 131.0) - 0.5, w3_ = 0.045 + px * 11.0,
      split_ = (1.0 - smoothstep(w3_ * 0.30, w3_, abs(c3_))) * min(1.0, 0.045 / w3_ * 1.7) * smoothstep(0.36, 0.52, g_noise(vec2(vUv.x * 2.3, vUv.y * 0.8) + 171.0));
    bare = mix(bare, dot(bare, vec3(0.3, 0.6, 0.1)) * vec3(1.05, 1.0, 0.91), 0.75) * mix(0.58, 1.34, smoothstep(0.30, 0.70, long_)) * (1.0 - 0.82 * split_);
    c = mix(c, bare, off); b = mix(b, vec2((g_noise(g * vec2(1.7, 1.3) + vec2(0.5, 0.0)) - g_noise(g * vec2(1.7, 1.3) - vec2(0.5, 0.0))) * 1.5 * f1_ + clamp(c3_ / w3_, -1.0, 1.0) * (1.0 - smoothstep(w3_ * 0.6, w3_ * 1.8, abs(c3_))) * 1.1 + (g_noise(vec2(across_ * 17.0 + 0.4, vUv.y * 0.70) + 157.0) - g_noise(vec2(across_ * 17.0 - 0.4, vUv.y * 0.70) + 157.0)) * 0.9, 0.0), off); h = mix(h, (0.3 + 0.3 * grain) * (1.0 - 0.6 * split_), off); silver_ = off;
    /* the edge of a plate stands proud and throws a little dark under itself */
    c *= 1.0 - 0.55 * smoothstep(0.0, 0.5, off) * (1.0 - smoothstep(0.5, 1.0, off));
    /* the foot of it, where it stood in the ground or tore out of it: the earth still clings in a crust that thins out up the stem, never clean bark standing out of the soil */
    { float soil_ = (1.0 - smoothstep(0.05, 0.55, vUv.y + (n3(P * 2.3 + 5.0) - 0.5) * 0.55 + (fine - 0.5) * 0.30)) * 0.80 * mix(0.30, 1.0, smoothstep(0.35, 0.75, abs(Tv.y)));      /* a stump stands in the earth; a trunk that snapped and fell never did */ float crumb_ = n3(P * 26.0 + 2.0) * 0.40 + mix(0.5, n3(P * 71.0 + 5.0), 1.0 - smoothstep(0.004, 0.011, px)) * 0.35 + mix(0.5, n3(P * 190.0), 1.0 - smoothstep(0.0015, 0.004, px)) * 0.25; soil_ *= smoothstep(0.22, 0.50, crumb_ + (soil_ - 0.35) * 0.8); vec3 loam_ = vec3(0.075, 0.056, 0.04) * mix(0.6, 1.2, n3(P * 9.0 + 2.0)) * mix(0.35, 1.55, smoothstep(0.28, 0.72, crumb_)); c = mix(c, loam_, soil_);      /* crumbs and clods with the bark showing between them; a smooth brown veil there looked like a part of the picture out of focus */ b *= 1.0 - 0.6 * soil_; b += (vec2(n3(P * 14.0), n3(P * 14.0 + 3.0)) - 0.5) * 2.0 * soil_; rough = mix(rough, 1.0, soil_); }
  } else if (kind < 1.5) {
    /* split and rotten wood: fibres along, rust brown in the heart, crumbling to red cubes */
    /* Where a trunk broke or was sawn long ago: the outer wall weathered to grey fibre, inside it the rings, split by checks that run out from the middle, and the heart gone to dark brown crumbs. It was one
       smooth pale face before, and shone out of a dim wood like cut soap */
    float far_ = max(vUv.y - 9.0, 0.0) * 0.5, an = vUv.x / max(vUv.y - 9.0, 0.02), wall_ = smoothstep(0.55, 0.82, ao), sharp_ = 1.0 - smoothstep(0.003, 0.010, px), warp_ = g_noise(vec2(an * 1.7 + 3.0, far_ * 9.0));
    float fib = g_noise(vec2(an * 26.0, far_ * 22.0)) * 0.5 + g_noise(vec2(an * 71.0, far_ * 31.0 + 5.0)) * 0.5, ring_ = mix(0.5, 0.5 + 0.5 * sin(far_ * 520.0 + warp_ * 9.0), sharp_), crumb = n3(P * 24.0) * 0.5 + mix(0.5, n3(P * 66.0), sharp_) * 0.3 + mix(0.5, n3(P * 170.0), 1.0 - smoothstep(0.0015, 0.005, px)) * 0.2;
    float check_ = smoothstep(0.62, 0.74, g_noise(vec2(an * 4.6 + 2.0 + warp_ * 0.5, 7.0 + far_ * 2.5))) * smoothstep(0.02, 0.08, far_), rot = smoothstep(0.30, 0.62, (1.0 - wall_) * 0.75 + (small - 0.5) * 0.8 + (crumb - 0.5) * 0.5);
    vec3 sound = mix(vec3(0.066, 0.050, 0.036), vec3(0.172, 0.142, 0.108), clamp(fib * 0.6 + ring_ * 0.22 + small * 0.25 - 0.05, 0.0, 1.0)), gone = mix(vec3(0.020, 0.014, 0.009), vec3(0.098, 0.060, 0.034), smoothstep(0.25, 0.78, crumb));
    c = mix(sound, gone, rot) * (1.0 - 0.72 * check_) * mix(0.50, 1.05, smoothstep(0.30, 0.85, ao)); h = mix(fib, crumb, rot) * (1.0 - 0.6 * check_); b = vec2((fib - 0.5) * 2.4 + (crumb - 0.5) * 2.0 * rot, (ring_ - 0.5) * 0.5 + (n3(P * 24.0 + 1.7) - 0.5) * 3.0 * rot); ao *= mix(0.62, 1.0, smoothstep(0.30, 0.80, ao)); rough = 0.95;
  } else if (kind < 2.5) {
    vec3 at = vec3(vUv.xy / (Z_humus * 0.7), S_humus); vec4 t = texture(uAlbedo, at), s = texture(uSurface, at); c = t.rgb * mix(1.0, s.a, 0.8) * vec3(1.05, 0.92, 0.76); { float l_ = max(dot(c, vec3(0.3, 0.6, 0.1)), 0.004), lump_ = n3(P * 4.6 + 9.0) * 0.6 + n3(P * 13.0) * 0.4; c = mix(c, vec3(0.082, 0.060, 0.041) * clamp(pow(l_ / 0.035, 0.6), 0.45, 1.15), 0.85) * mix(0.5, 1.15, smoothstep(0.3, 0.7, lump_)); ao = mix(ao, 1.0, 0.35);
      /* stones it tore up with it, pale grey in the dark loam, and the hair of fine roots */
      { float st_ = smoothstep(0.7, 0.76, n3(P * 7.5 + 3.0) * 0.75 + n3(P * 21.0) * 0.25); c = mix(c, vec3(0.2, 0.19, 0.17) * (0.7 + 0.5 * n3(P * 40.0)), st_); float rt_ = smoothstep(0.82, 0.9, g_noise(vec2(dot(P, vec3(0.7, 0.2, 0.7)) * 60.0, P.y * 6.0))) * (1.0 - st_); c = mix(c, vec3(0.16, 0.12, 0.085), rt_ * 0.7); } } h = t.a; b = (s.rg * 2.0 - 1.0) * 1.8;
  } else { float r_ = vUv.x; c = mix(vec3(0.23, 0.205, 0.165), mix(vec3(0.135, 0.100, 0.068), vec3(0.07, 0.056, 0.044), smoothstep(0.3, 0.9, fract(r_ * 4.0 + 0.2 * mid))), 1.0 - smoothstep(0.82, 0.95, r_)) * (0.75 + 0.4 * fine); rough = 0.7; }
  if (kind < 1.5 || kind > 2.5) c = mix(c, dot(c, vec3(0.3, 0.6, 0.1)) * vec3(1.15, 0.99, 0.62), K_deadTone * (1.0 - 0.8 * silver_));
  /* moss: a thick pelt along the back, running down the flanks in tongues, thin on what was torn open last */
  float above = vOver, wood = uOccOn > 0.5 ? sk_occ(P.xz).r : 0.0;
  float tongue = g_noise(vec2(vUv.y * 2.3, vOwn.y * 17.0)) * 0.55 + small * 0.3 + mid * 0.35, moss = smoothstep(0.53, 0.74, Ng.y * 0.52 + tongue * 0.62 + (0.5 - h) * 0.12 + vOwn.z * -0.05 + 0.10 * (1.0 - smoothstep(0.0, 0.5, above)) - (kind > 0.5 ? 0.22 : 0.0)) * (kind > 2.5 ? 0.0 : 1.0) * (0.35 + 0.65 * vOwn.y) * smoothstep(-0.35, 0.15, Ng.y) * smoothstep(0.36, 0.54, g_noise((P.xz + (vec2(n3(P * 4.3 + 11.0), n3(P * 4.3 + 23.0)) - 0.5) * 0.7 + (vec2(n3(P * 17.0 + 1.0), n3(P * 17.0 + 8.0)) - 0.5) * 0.16) * 1.5 + 61.0) * 0.62 + g_noise(P.xz * 5.2 + 17.0) * 0.38);
  float cush = n3(P * 6.5 + 2.0) * 0.6 + n3(P * 15.0) * 0.4, tuft = mix(0.5, n3(P * 36.0), 1.0 - smoothstep(0.006, 0.02, px)) * 0.55 + mix(0.5, n3(P * 120.0), 1.0 - smoothstep(0.002, 0.006, px)) * 0.45; tuft = clamp(tuft * 0.8 + (cush - 0.25) * 0.5, 0.0, 1.0);
  /* the pelt itself from a photograph, laid on from above and from the side */
  vec4 mt = vec4(0.0); { float up_ = smoothstep(0.35, 0.75, abs(Ng.y)), z_ = Z_moss * 0.42; vec2 qs = vec2(P.x + P.z, P.y * 1.2) / z_; mt = texture(uAlbedo, vec3(P.xz / z_, S_moss)) * up_ + texture(uAlbedo, vec3(qs, S_moss)) * (1.0 - up_); }
  float mean_ = max(dot(textureLod(uAlbedo, vec3(0.5, 0.5, S_moss), 9.0).rgb, vec3(0.3, 0.6, 0.1)), 0.01), photo = clamp(dot(mt.rgb, vec3(0.3, 0.6, 0.1)) / mean_, 0.1, 3.0); tuft = clamp(tuft * 0.35 + mt.a * 0.75 - 0.03, 0.0, 1.0);
  float edge_ = smoothstep(0.25, 0.6, moss + (tuft - 0.5) * 0.55 + (cush - 0.5) * 0.5 * smoothstep(0.02, 0.3, moss));
  { vec3 pelt = mix(vec3(0.036, 0.050, 0.012), mix(vec3(0.056, 0.088, 0.023), vec3(0.092, 0.116, 0.038), smoothstep(0.4, 0.75, small)), tuft * 0.6 + 0.2) * vec3(0.68, 0.67, 0.56) * (0.24 + 0.36 * tuft + 0.50 * photo) * mix(vec3(1.0), vec3(1.04, 0.96, 0.86) * 0.80, smoothstep(0.45, 0.7, mid)); c = mix(c, pelt, edge_ * 0.94); rough = mix(rough, 0.97, edge_); b *= 1.0 - 0.75 * edge_; }
  /* pale lichen freckles the bare bark; leaves have come to lie on top */
  if (kind < 0.5) { vec4 li = sk_lichen(P * 1.4, Ng, fine, 0.16 + 0.2 * mid); c = mix(c, li.rgb, li.w * (1.0 - edge_) * 0.8); float fell = smoothstep(0.69, 0.73, n3(P * 17.0 + 5.0) * 0.7 + mid * 0.3) * smoothstep(0.6, 0.9, Ng.y) * wood * (1.0 - smoothstep(0.01, 0.03, px)); c = mix(c, vec3(0.15, 0.088, 0.04) * (0.6 + 0.8 * fine), fell * 0.85); }
  /* it is round: its back lies open to the sky, its flanks see the half of it, its belly only the floor */
  ao *= mix(0.40, 1.0, smoothstep(-0.75, 0.80, Ng.y));
  /* earth and damp round its foot */
  float foot = 1.0 - smoothstep(0.0, 0.22, above + (small - 0.5) * 0.16); c *= mix(vec3(1.0), vec3(0.46, 0.41, 0.34), foot * 0.85);
  if (above < 0.18) { float k_ = clamp((1.0 - max(above, 0.0) / (0.03 + 0.11 * smoothstep(0.25, 0.75, creep_))) * 1.7 - h * 0.6 + (creep_ - 0.5) * 0.9, 0.0, 1.0); k_ = max(k_, soil_); c = mix(c, sk_mould(uAlbedo, P, Ng, dx, dy), max(k_ * 0.85, soil_)); }
  vec3 bump = Tu * b.x + Tv * b.y; bump += (vec3(n3(P * 15.0 + vec3(0.3, 0.0, 0.0)), 0.5, n3(P * 15.0 + vec3(0.0, 0.0, 0.3))) - vec3(n3(P * 15.0), 0.5, n3(P * 15.0))) * 2.8 * edge_ * (1.0 - smoothstep(0.01, 0.035, px));
  SKSurface s; s.N = normalize(Ng + bump - Ng * dot(bump, Ng)); s.Ng = Ng; s.P = P; s.albedo = c; s.rough = rough; s.metal = 0.0; s.thin = 0.06 * edge_;
  s.ao = ao * mix(0.6, 1.0, h) * mix(0.42, 1.0, smoothstep(-0.03, 0.34, above + 0.22 * Ng.y)) * mix(1.0, 0.65 + 0.5 * tuft, edge_);
  sk_plate(s, 1.0, 2);
}`;
  const FS_DEPTH = 'void main(){}';

  const mul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
  const about = (x, y, z, a) => [x * Math.sin(a / 2), y * Math.sin(a / 2), z * Math.sin(a / 2), Math.cos(a / 2)];

  SK.module({
    name: 'deadwood', plates: true, label: 'the fallen trees', order: 46,
    build(ctx) {
      const { gl, engine, land } = ctx, G = SK.GROUND, r = SK.rng(9127), list = [], noise = SK.noise2, names = Object.keys(KINDS), lib = SK.trees.lib.trees;
      /* the trunks round about, so that nothing lies through one */
      const near = new Map(), key = (x, z) => Math.floor(x / 4) * 4096 + Math.floor(z / 4); for (const t of SK.trees.list) { const s_ = t.s0 || t.s, T0 = lib[t.v0 === undefined ? t.v : t.v0], x = t.x0 === undefined ? t.x : t.x0, z = t.z0 === undefined ? t.z : t.z0, R = T0.trunk * s_; if (t.late || T0.height * s_ < 4) continue; const k = key(x, z); if (!near.has(k)) near.set(k, []); near.get(k).push([x, z, R]); }
      const clear = (x, z, m) => { for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) for (const t of near.get(key(x + i * 4, z + j * 4)) || []) if (Math.hypot(t[0] - x, t[1] - z) < t[2] + m) return false; return true; };
      const way = (x, z) => { const q = land.roadDist(x, z); return q.d - q.width / 2; };
      const laid = (x, z, m) => list.some((t) => Math.abs(t.x - x) < m && Math.abs(t.z - z) < m);
      const lay = (name, x, z, yaw, s, o) => {
        const K = KINDS[name], q = o || {}, L = K.L * s, R = K.R * s, c = Math.cos(yaw), n = Math.sin(yaw); let y, quat, axis = null;
        if (K.lies) {
          const steps = Math.max(2, Math.ceil(L / 0.5)), H = []; for (let i = 0; i <= steps; i++) { const px = x + c * L * i / steps, pz = z + n * L * i / steps; if (Math.abs(px) > 606 || Math.abs(pz) > 606 || way(px, pz) < R + 0.35 || land.blocked(px, pz, R * 0.5) || !clear(px, pz, R + 0.12) || land.riverDist(px, pz).d < -0.4 && !q.water || (land.fieldAt(px, pz) || 0).k > 0) return false; H.push(land.height(px, pz)); }
          /* it bears on two places, one on either side of its own middle: of all that rises under it, those that meet first when it is let down (the upper hull of the land under it). What it would
             have to span too high or too far over nothing is no place for it: such a log hung in the air and looked pasted into the picture */
          let a = -1e9, b = -1e9; { const at_ = [0]; for (let i = 1; i <= steps; i++) { while (at_.length > 1) { const p = at_[at_.length - 2], m = at_[at_.length - 1]; if ((H[m] - H[p]) * (i - p) <= (H[i] - H[p]) * (m - p)) at_.pop(); else break; } at_.push(i); } const mid = steps * 0.46; let k = 1; while (at_[k] < mid) k++; const p = at_[k - 1], m = at_[k], g = (H[m] - H[p]) / (m - p); a = H[p] - g * p; b = a + g * steps; }
          { let gap = 0, under = 0; for (let i = 0; i <= steps; i++) { const g = SK.mix(a, b, i / steps) - H[i]; gap = Math.max(gap, g); if (g < 0.16 + R * 0.4) under++; } if (!q.water && (gap > 0.34 + R * 1.1 || under < (steps + 1) * 0.4)) return false; }
          if (Math.abs(b - a) / L > 0.75) return false; const pitch = Math.atan2(b - a, L); axis = [c * Math.cos(pitch), Math.sin(pitch), n * Math.cos(pitch)]; const sink = K.R * s * (0.35 + r() * 0.25); y = a + R - sink; quat = mul(mul(about(0, 1, 0, -yaw), about(0, 0, 1, pitch)), about(1, 0, 0, r() * TAU));
          if (/^fall/.test(name)) y += R * 0.25;
          if (R > 0.22) for (let d = 0; d < L; d += R * 1.3) ctx.colliders.addCircle(x + c * d, z + n * d, R * 0.85);
        } else { if (way(x, z) < R + 0.3 || land.blocked(x, z, R) || !clear(x, z, R + 0.5) || (land.fieldAt(x, z) || 0).k > 0) return false; y = land.height(x, z); for (let i = 0; i < 8; i++) y = Math.min(y, land.height(x + Math.cos(i * 0.785) * R * 1.5, z + Math.sin(i * 0.785) * R * 1.5)); if (land.height(x, z) - y > 0.3) return false; y -= 0.05;      /* on a slope its foot goes down to the lowest side; none on the steepest */ quat = mul(about(0, 1, 0, yaw), about(1, 0, 0, (r() - 0.5) * 0.1)); ctx.colliders.addCircle(x, z, R * 1.1); }
        const old = K.R < 0.12 ? r() * r() * 0.5 : q.old === undefined ? 0.35 + r() * 0.65 : q.old, spruce = land.forest(x, z).kind === 'spruce';
        list.push({ name, x, y, z, s, yaw, L: K.lies ? L : 0, R, q: quat, own: [spruce ? (r() < 0.8 ? 0 : 1) : r() < 0.5 ? 1 : r() < 0.5 ? 2 : 0, old, r() * 0.8], way: K.lies ? axis : null, mid: K.lies ? [x + axis[0] * L / 2, y + axis[1] * L / 2, z + axis[2] * L / 2] : [x, y + L / 2, z], ball: L / 2 + R * 4 }); return true;
      };
      const pick = (o) => { let u = r() * o.reduce((a, b) => a + b[1], 0); for (const [n, w] of o) if ((u -= w) < 0) return n; return o[0][0]; };
      for (let cz = -594; cz < 600; cz += 9) for (let cx = -594; cx < 600; cx += 9) {
        const x = cx + (r() - 0.5) * 9, z = cz + (r() - 0.5) * 9, f = land.forest(x, z), u = r(); if (f.k < 0.42) continue;
        /* a storm fells a company at a time, and always the same way */
        const storm = SK.smooth(0.46, 0.66, noise(x / 42 + 7, z / 42, 911)), wind = 2.1 + (noise(x / 160, z / 160, 913) - 0.5) * 1.6; if (u > 0.36 + 0.5 * storm || laid(x, z, 3.2)) continue;
        const name = pick([['log_a', 3], ['log_b', 2.4], ['log_c', 2.6], ['log_d', 2.4], ['log_e', 2.6], ['fall_a', 0.7 + storm * 2.4], ['fall_b', 0.7 + storm * 2.4], ['stump_a', 2], ['stump_b', 0.9], ['stump_c', 2], ['snap_a', 1 + storm * 1.2], ['snap_b', 0.9 + storm * 1.2]]);
        for (let t = 0; t < 4; t++) if (lay(name, x + (r() - 0.5) * 3 * t, z + (r() - 0.5) * 3 * t, wind + (r() - 0.5) * (1.1 + t), 0.78 + r() * 0.42)) break;
      }
      for (let cz = -594; cz < 600; cz += 8) for (let cx = -594; cx < 600; cx += 8) {
        const x = cx + r() * 8, z = cz + r() * 8, f = land.forest(x, z); if (f.k < 0.42) continue; const thick = SK.smooth(0.42, 0.62, noise(x / 19 + 3, z / 19, 921)), dark = f.kind === 'spruce' ? 1 : f.kind === 'mixed' ? 0.7 : 0.4; if (r() > dark * (0.16 + 0.62 * thick)) continue;
        for (let i = 0, n = 1 + (r() * 2.2 * thick | 0); i < n; i++) { const name = pick([['pole_a', 1.6 * dark], ['pole_b', 1.8 * dark], ['pole_c', 1.4], ['rail_a', 1.6], ['rail_b', 1.4], ['rail_c', 1.0]]); for (let t = 0; t < 3; t++) if (lay(name, x + (r() - 0.5) * 2.5 * (i + t), z + (r() - 0.5) * 2.5 * (i + t), r() * TAU, 0.8 + r() * 0.45)) break; }
      }
      /* beside every way through a wood something lies to be looked at */
      for (const w of ctx.layout.roads) { if (w.quiet) continue; if (w.width < 1.2) continue; const len = w.len[w.len.length - 1]; for (let a = 5; a < len; a += 7 + r() * 8) { const q = SK.lineAt(w, a), sd = r() < 0.5 ? -1 : 1, o = w.width / 2 + 0.8 + r() * 2.6, x = q.x - q.tz * sd * o, z = q.z + q.tx * sd * o; if (Math.abs(x) > 590 || Math.abs(z) > 590 || land.forest(x, z).k < 0.3 || laid(x, z, 3)) continue; const along = Math.atan2(q.tz, q.tx); for (let t = 0; t < 5; t++) if (lay(pick([['log_a', 5], ['log_b', 5], ['log_c', 2], ['log_d', 4], ['log_e', 2], ['stump_a', 1.4], ['stump_c', 1.6], ['snap_a', 0.8], ['fall_b', 2]]), x - q.tz * sd * t * 0.5, z + q.tx * sd * t * 0.5, along + (r() - 0.5) * 1.5 + (r() < 0.5 ? Math.PI : 0), 0.8 + r() * 0.4, { old: 0.7 + r() * 0.3 })) break; } }
      /* and over the brooks: what the bank let go lies from one side to the other */
      for (const w of ctx.layout.waterLines) { if (!w.n) continue; const len = w.len[w.len.length - 1]; for (let a = 12; a < len; a += 15 + r() * 16) { const q = SK.lineAt(w, a); if (Math.abs(q.x) > 590 || Math.abs(q.z) > 590 || land.forest(q.x, q.z).k < 0.3) continue; const along = Math.atan2(q.tz, q.tx); for (let t = 0; t < 6; t++) { const yaw = along + 1.57 + (r() - 0.5) * 1.1, name = pick([['log_a', 3], ['log_b', 3], ['log_d', 2], ['log_e', 2]]), L = KINDS[name].L * 0.95 || 4; if (lay(name, q.x - Math.cos(yaw) * L / 2, q.z - Math.sin(yaw) * L / 2, yaw, 0.95, { water: true })) break; } } }
      SK.DEADWOOD = { list };
      /* a sapling sown later does not grow through a trunk that lies there */
      { const sq = new Map(); for (const t of list) for (let d = 0; d <= t.L; d += 1) { const x = t.x + Math.cos(t.yaw) * d, z = t.z + Math.sin(t.yaw) * d, k = key(x, z); if (!sq.has(k)) sq.set(k, []); sq.get(k).push([x, z, t.R]); }
        const rows = SK.trees.rows; for (const t of SK.trees.list) { if (!t.late && !t.moved) continue; let on = false; for (let j = -1; j <= 1 && !on; j++) for (let i = -1; i <= 1 && !on; i++) for (const q of sq.get(key(t.x + i * 4, t.z + j * 4)) || []) if (Math.hypot(q[0] - t.x, q[1] - t.z) < q[2] + (t.late ? 0.55 : 0.25)) { on = true; break; } if (on) { rows[t.row * 12 + 3] = 0; t.gone = true; } } }

      const program = new SK.Program(gl, VS(G), FS(G), 'deadwood'), depth = new SK.Program(gl, VS(G), FS_DEPTH, 'deadwood-depth'), pelt = new SK.Program(gl, VS_MOSS(G), FS_MOSS(G), 'log-moss'), buffer = gl.createBuffer();
      const kinds = names.map((name) => ({ name, levels: [0, 1, 2].map((q) => { const g = KINDS[name].make(q), vao = gl.createVertexArray(); gl.bindVertexArray(vao); SK.glx.buffer(gl, g.D); for (const [a, n, o] of [[0, 3, 0], [1, 3, 12], [2, 4, 24]]) { gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, n, gl.FLOAT, false, 40, o); } SK.glx.buffer(gl, g.I, gl.STATIC_DRAW, gl.ELEMENT_ARRAY_BUFFER); for (let a = 5; a < 8; a++) { gl.enableVertexAttribArray(a); gl.vertexAttribDivisor(a, 1); } gl.bindVertexArray(null); return { vao, n: g.n }; }), out: [[], [], []] })), by = Object.fromEntries(kinds.map((k) => [k.name, k]));
      for (const t of list) t.k = by[t.name];
      const six = SK.m4.sixPlanes(), planesOf = (m) => SK.m4.planes(m, six), seen = (pl, t) => { for (let i = 0; i < 6; i++) { const p = pl[i]; if (p[0] * t.mid[0] + p[1] * t.mid[1] + p[2] * t.mid[2] + p[3] < -t.ball) return false; } return true; };
      let data = new Float32Array(12 * 512);
      /* squares of ground, so that what is behind one's back is passed over in one step */
      const WIDE = 40, squares = new Map(); for (const t of list) { const key_ = Math.floor(t.mid[0] / WIDE) * 4096 + Math.floor(t.mid[2] / WIDE); let s = squares.get(key_); if (!s) squares.set(key_, (s = { list: [], lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] })); s.list.push(t); for (let a = 0; a < 3; a++) { s.lo[a] = Math.min(s.lo[a], t.mid[a] - t.ball); s.hi[a] = Math.max(s.hi[a], t.mid[a] + t.ball); } }
      const boxes = [...squares.values()], inSquares = (planes, cam, far, f) => { for (const s of boxes) { if (cam) { const x = Math.max(s.lo[0] - cam[0], 0, cam[0] - s.hi[0]), z = Math.max(s.lo[2] - cam[2], 0, cam[2] - s.hi[2]); if (x * x + z * z > far * far) continue; } if (SK.m4.visible(planes, s.lo, s.hi)) for (const t of s.list) f(t); } };
      const flush = (p, shells) => {
        let n = 0, calls = 0, tris = 0; const runs = []; for (const k of kinds) for (let l = 0; l < 3; l++) { const a = k.out[l]; if (!a.length) continue; if ((n + a.length / 2) * 12 > data.length) { const d = new Float32Array(data.length * 2 + a.length * 6); d.set(data); data = d; } runs.push([k.levels[l], n, a.length / 2]); for (let i = 0; i < a.length; i += 2) { const t = a[i]; data.set([t.x, t.y, t.z, t.s, t.q[0], t.q[1], t.q[2], t.q[3], t.own[0], t.own[1], t.own[2], a[i + 1]], n++ * 12); } a.length = 0; }
        if (!n) return [0, 0]; gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, n * 12), gl.STREAM_DRAW); gl.disable(gl.CULL_FACE);
        for (let sh = 1; sh <= (shells || 1); sh++) { if (shells) p.set('uShell', sh / shells); for (const [l, from, m] of runs) { gl.bindVertexArray(l.vao); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); for (let a = 0; a < 3; a++) gl.vertexAttribPointer(5 + a, 4, gl.FLOAT, false, 48, from * 48 + a * 16); gl.drawElementsInstanced(gl.TRIANGLES, l.n, gl.UNSIGNED_INT, 0, m); calls++; tris += l.n / 3 * m; } }
        gl.bindVertexArray(null); return [calls, tris];
      };
      engine.addCustom({
        name: 'deadwood', plates: true, castShadow: true,
        draw(frame) {
          const cam = frame.camPos, pl = planesOf(frame.viewProj), zoom = SK.clamp(((frame.lod || frame.proj)[5] || 1.73) / 1.73, 0.8, 3);
          inSquares(frame.planes, cam, 190 * zoom, (t) => { const D = Math.hypot(t.mid[0] - cam[0], t.mid[1] - cam[1], t.mid[2] - cam[2]); if (D > 190 * zoom || !seen(pl, t)) return; const d = Math.max(0, D - t.ball) / zoom, e = KINDS[t.name].R * t.s * 2.8, keep = t.hl === undefined ? 0 : t.hl; let l = d < 11 * e * (keep < 1 ? 1.06 : 0.94) ? 0 : d < 42 * e * (keep < 2 ? 1.06 : 0.94) ? 1 : 2; if (D > (KINDS[t.name].R < 0.12 ? 85 : 150) * zoom * (keep < 0 ? 0.94 : 1.06)) l = -1; SK.handOver(t, l, frame, (at, share) => t.k.out[at].push(t, share === 1 ? 1.01 : share)); });
          program.use(); engine.bindFrame(program); G.bind(gl, program); SK.scans.bind(8, 9); program.set('uAlbedo', 8).set('uSurface', 9); const o = flush(program);
          inSquares(frame.planes, cam, 9, (t) => { if (Math.hypot(t.mid[0] - cam[0], t.mid[1] - cam[1], t.mid[2] - cam[2]) - t.ball < 9 && t.hl !== undefined && t.hl >= 0 && seen(pl, t)) t.k.out[t.hl].push(t, 1.01); });
          pelt.use(); engine.bindFrame(pelt); G.bind(gl, pelt); { const o2 = flush(pelt, 9); o[0] += o2[0]; o[1] += o2[1]; }
          gl.activeTexture(gl.TEXTURE8); gl.bindTexture(gl.TEXTURE_2D_ARRAY, engine.textures.albedo); gl.activeTexture(gl.TEXTURE9); gl.bindTexture(gl.TEXTURE_2D_ARRAY, engine.textures.surface); engine.stats.drawCalls += o[0]; engine.stats.triangles += o[1];
        },
        drawShadow(frame, vp, index) { const pl = planesOf(vp); inSquares(pl, null, 0, (t) => { if (seen(pl, t)) t.k.out[index ? 2 : 1].push(t, 1.01); }); depth.use().set('uViewProj', vp); G.bind(gl, depth); const o = flush(depth); engine.stats.shadowCalls += o[0]; engine.stats.shadowTriangles += o[1]; },
      });
    },
  });
})();
