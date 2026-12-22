/* The creek and its brooks. The shape is cut by the land's own height, not by the mesh.
   Once, when the stones lie where they lie, the current is worked out round every one of them (bakeCurrent): which way it
   goes, how fast, how rough it is and where foam comes off and drifts. From then on nothing is simulated: the ripples
   ride that map in two turns that take over from one another.
   What a still sheet would give back is found by a march through the picture with half its points each way; where the picture
   does not show it, the sky and the trees about answer (aroundWater). Every ripple then looks into that sheet where its own
   slope sends the look, through the smaller pictures of it where a wave draws much together. Over it at full sharpness:
   clear water with its bed, darker and browner the deeper, foam, and the glitter of the sun.
   What stands a hand over the water is wet: darker, stronger in colour, and it shines.
   swell(), glitter() and lens() below: based on iso-rpg-engine by SamG-Coder, MIT License */
(() => {
  'use strict';
  const SK = window.SK;
  const AT = { s0: 0, ds: 0.22, NX: 1024, NV: 32 };      /* the map of the current: a hand's breadth along the stream, thirty-two places across, cut into sheets */
  const TILE = 2.6;      /* metres the coarse ripples repeat after; the fine ones after a third of that */

  /* a brook goes down in steps: a still pool behind a sill of stones, and over it a hand's breadth of white water.
     One answer for the mesh and for the current. No sill lies straight across: each place (v, -1 to 1) has its own, up to
     half a metre before or behind its neighbours', and its lip is round, so the light on it has no edge either */
  const stepAt = (s, n, v) => {
    if (!n) return { lift: 0, sill: 0, lean: 0 };
    const own = (SK.noise2(s * 0.21, (v || 0) * 1.6 + 11, 61 + n) - 0.5) * 1.9 + (SK.noise2(s * 0.5, (v || 0) * 4.3 + 5, 67 + n) - 0.5) * 0.5;
    const at = (q) => { const w = (q + own) / 6.4 + 0.35 * Math.sin(q * 0.21), k = Math.floor(w), f = w - k, amp = 0.05 + 0.07 * SK.hash2(k, n, 71); return [amp * (f < 0.88 ? f / 0.88 - 0.5 : 0.5 - SK.smooth(0.88, 1, f)), f]; };
    const [lift, f] = at(s), e = 0.10;
    return { lift, sill: Math.exp(-Math.pow((f - 0.95) / 0.055, 2)) + 0.55 * Math.exp(-f / 0.07), lean: (at(s + e)[0] - at(s - e)[0]) / (2 * e), pour: f > 0.885 ? SK.smooth(0.885, 0.93, f) : SK.smooth(0.06, 0.0, f) };
  };

  /* ---------- the picture of the water (WebGPU) ----------
     Drawn over the lit picture, into it, after the light and before the temporal pass. It looks into a copy of what
     lies behind (refraction, the mirror) and into the depth (how deep, where the shore is); the sun on it, the sky
     over it and the air before it are read from the same maps as everything else. */
  const SHADER = (streams) => {
    const W = SK.gpu.wgsl, air = SK.gpu.engine.air;
    return W.GROUP0 + W.MATH + W.NOISE + W.UNPROJECT + W.SKY.replace(/@group\(1\)/g, '@group(2)') + `
@group(1) @binding(0) var tSun: texture_depth_2d_array;
@group(1) @binding(1) var sCompare: sampler_comparison;
@group(1) @binding(2) var tVol: texture_3d<f32>;
@group(1) @binding(3) var tGround: texture_2d<f32>;
@group(1) @binding(4) var<storage, read> sh: array<vec4f, 9>;
@group(1) @binding(5) var tFog: texture_3d<f32>;
@group(1) @binding(6) var tBehind: texture_2d<f32>;
@group(1) @binding(7) var tDepth: texture_depth_2d;
@group(1) @binding(8) var tWave: texture_2d<f32>;
@group(1) @binding(9) var tCurrent: texture_2d_array<f32>;
struct Water { k: vec4f, l: vec4f, streams: array<vec4f, ${streams}> }
@group(1) @binding(10) var<uniform> U: Water;      /* k: ripple, peat, foam, mirror; l: the net of light */
` + W.SH_EVAL + W.SHADOW + W.VOLUME + `
struct V { @builtin(position) p: vec4f, @location(0) world: vec3f, @location(1) flow: vec4f, @location(2) run: vec4f, @location(3) lean: f32 }
@vertex fn vs(@location(0) pos: vec3f, @location(1) flow: vec4f, @location(2) run: vec4f, @location(3) lean: f32) -> V {
  return V(F.viewProj * vec4f(pos, 1.0), pos, flow, run, lean);
}
/* the current here: across, speed, foam, how rough (worked out once round the stones, bakeCurrent) */
fn currentAt(flow: vec4f, run: vec4f) -> vec4f {
  let m = U.streams[i32(run.w + 0.5)]; let white = flow.w;
  var c = vec4f(0.5, 0.5, 0.0, sat(flow.z * 0.5));
  if (m.w > 0.5) {
    let u = (run.x - m.x) / ${AT.ds}; let sheet = floor(u / ${AT.NX - 2}.0);
    if (sheet >= 0.0 && sheet < m.z) { c = textureSampleLevel(tCurrent, sClamp, vec2f((u - sheet * ${AT.NX - 2}.0 + 0.5) / ${AT.NX}.0, run.z * 0.5 + 0.5), i32(m.y + sheet), 0.0); }
  }
  return vec4f((c.x - 0.5) * 2.0, flow.z * c.y * 2.0, max(c.z, white * 0.9), max(c.w, white));
}
/* two turns of the current take over from one another, so the stream never beats as one */
fn turns(xz: vec2f, rate: f32, leg: ptr<function, vec2f>) -> vec4f {
  let T = F.camPos.w * rate + vn2(xz * 0.37 + 5.0) * 1.4 + vn2(xz * 1.3 + 9.0) * 0.3;
  let p0 = fract(T); let k = 1.0 - abs(1.0 - 2.0 * p0);
  *leg = floor(vec2f(T, T + 0.5));
  return vec4f(p0, fract(T + 0.5), k, inverseSqrt(k * k + (1.0 - k) * (1.0 - k)));
}
/* slopes and height out of one picture of crossing waves; what the small pictures lose of them widens the mirror */
fn wave(p: vec2f, dx: vec2f, dy: vec2f, lost: ptr<function, f32>) -> vec3f {
  let w = textureSampleGrad(tWave, sRepeat, p, dx, dy);
  let s = (w.xy * 2.0 - 1.0) * 1.6;
  *lost += max(w.a * 2.56 - dot(s, s), 0.0);
  return vec3f(s, w.z);
}
struct Ripples { slope: vec2f, high: f32, sigma: f32 }
fn ripples(xz: vec2f, way: vec2f, cur: vec4f, depth: f32, dx: vec2f, dy: vec2f) -> Ripples {
  var leg = vec2f(0.0); var lost = 0.0; var lostF = 0.0;
  let vel = (way + vec2f(-way.y, way.x) * cur.x) * cur.y;
  let tu = turns(xz, 0.55, &leg);
  let t0 = vec2f(leg.x, leg.x * 1.7) * 0.37; let t1 = vec2f(leg.y, leg.y * 1.3) * 0.43 + 0.5;
  let A = ${(1 / TILE).toFixed(5)}; let B = ${(3.1 / TILE).toFixed(5)};
  let M = mat2x2f(0.80, 0.60, -0.60, 0.80);
  var big = mix(wave((xz - vel * tu.y * 1.82) * A + t1, dx * A, dy * A, &lost), wave((xz - vel * tu.x * 1.82) * A + t0, dx * A, dy * A, &lost), tu.z);
  var fine = mix(wave(M * (xz - vel * tu.y * 1.82) * B + t1, M * dx * B, M * dy * B, &lostF), wave(M * (xz - vel * tu.x * 1.82) * B + t0, M * dx * B, M * dy * B, &lostF), tu.z);
  fine = vec3f((fine.xy * M) * tu.w, 0.5 + (fine.z - 0.5) * tu.w);
  big = vec3f(big.xy * tu.w, 0.5 + (big.z - 0.5) * tu.w);
  /* where the stream runs thin over its stones a part of the waves stands, and the rest slides through it */
  let thin = smoothstep3(0.12, 0.45, cur.y) * (1.0 - smoothstep3(0.12, 0.42, depth));
  if (thin > 0.01) {
    let S = A * 1.31; var lostS = 0.0;
    let w = wave(M * xz * S + vec2f(0.71, 0.23), M * dx * S, M * dy * S, &lostS);
    big = mix(big, vec3f(big.xy * 0.75 + (w.xy * M) * 0.5, 0.5 + (big.z - 0.5) * 0.75 + (w.z - 0.5) * 0.5), thin);
    lost = mix(lost, lost * 0.56 + lostS * 0.25, thin);
  }
  /* a breath of wind crosses still water in patches; running water is rough by its speed, its stones and steps */
  let still = 1.0 - smoothstep3(0.15, 0.5, cur.y);
  let puff = smoothstep3(0.50, 0.78, vn2(xz * 0.35 - vec2f(F.camPos.w * 0.21, F.camPos.w * 0.09)));
  let aBig = (0.010 + 0.020 * puff * still + 0.115 * cur.w * (0.35 + 0.65 * smoothstep3(0.02, 0.18, depth))) * U.k.x;
  let aFine = (0.004 + 0.016 * puff * still + 0.15 * cur.w * cur.w + 0.05 * smoothstep3(0.25, 0.8, cur.y)) * U.k.x;
  return Ripples(big.xy * aBig + fine.xy * aFine, big.z * 0.6 + fine.z * 0.4, sqrt(0.5 * lost * aBig * aBig + 0.5 * lostF * aFine * aFine + 1e-6));
}
fn screenOf(P: vec3f) -> vec3f {
  let c = F.viewProj * vec4f(P, 1.0);
  return vec3f(c.x / c.w * 0.5 + 0.5, 0.5 - c.y / c.w * 0.5, c.w);
}
fn depthAt(uv: vec2f) -> f32 { return textureLoad(tDepth, clamp(vec2i(uv * F.res.xy), vec2i(0), vec2i(F.res.xy) - 1), 0); }
fn seenAt(uv: vec2f) -> vec3f { return textureSampleLevel(tBehind, sClamp, uv, 0.0).rgb; }
/* what stands round the water where the picture does not show it: the sky as it is seen, and under crowns dark leaves
   with ragged holes of sky that stay where they are overhead */
fn aroundWater(P: vec3f, R: vec3f, open: f32) -> vec3f {
  let D = normalize(vec3f(R.x, max(R.y, 0.03), R.z));
  let sky = skySeen(D);
  let q = P.xz + D.xz * (11.0 / max(D.y, 0.14));
  let n = fbm2(q * 0.55 + 3.0);
  let up = skyIrradiance(vec3f(0.0, 1.0, 0.0));
  let leaves = (up * 0.5 + F.sunColor.rgb * 0.012) * vec3f(0.20, 0.30, 0.11) * (0.5 + n);
  let wooded = 1.0 - smoothstep3(0.35, 0.92, open);
  let hole = smoothstep3(0.52, 0.72, n);
  var c = mix(sky, mix(leaves, sky * 0.6, hole * 0.7), wooded);
  let bank = up * vec3f(0.07, 0.085, 0.04) * (0.5 + n);
  return mix(bank, c, smoothstep3(0.03, 0.22, R.y + (n - 0.5) * 0.16));
}
/* the mirror: a walk through the picture along the thrown ray, then halving */
fn mirrored(P: vec3f, R: vec3f, dist: f32, spin: f32, around: vec3f) -> vec3f {
  var p = P; var step = 0.085 + dist * 0.008;
  p += R * step * (0.3 + spin * 0.7);
  for (var i = 0; i < 20; i++) {
    let before = p; p += R * step; step *= 1.31;
    let s = screenOf(p);
    if (s.z <= 0.1 || s.x <= 0.001 || s.x >= 0.999 || s.y <= 0.001 || s.y >= 0.999) { break; }
    let d = depthAt(s.xy);
    let z = viewDistance(d);
    if (d > 0.0 && s.z > z + 0.02 && s.z - z < 0.5 + step * 1.5) {
      var lo = before; var hi = p;
      for (var k = 0; k < 4; k++) {
        let mid = (lo + hi) * 0.5; let m = screenOf(mid);
        if (m.z > viewDistance(depthAt(m.xy)) + 0.02) { hi = mid; } else { lo = mid; }
      }
      let h = screenOf(hi);
      let e = min(h.xy, 1.0 - h.xy);
      let sure = smoothstep3(0.0, 0.07, min(e.x, e.y)) * U.k.w;
      return mix(around, min(seenAt(h.xy), vec3f(8.0)), sure);
    }
  }
  return around;
}
@fragment fn fs(v: V) -> @location(0) vec4f {
  let P = v.world;
  let gx = dpdx(P.xz); let gy = dpdy(P.xz);
  let run1 = dpdx(v.run.xy); let run2 = dpdy(v.run.xy);
  let pix = vec2i(v.p.xy);
  let uv = v.p.xy * F.res.zw;
  let d0 = textureLoad(tDepth, pix, 0);
  let Q0 = worldAt(uv, d0);
  let depth = select(P.y - Q0.y, 6.0, d0 <= 0.0);      /* how far below the skin the bed lies */
  let toEye = F.camPos.xyz - P; let dist = length(toEye); let V = toEye / dist;
  let own = viewDistance(v.p.z);
  let cur = currentAt(v.flow, v.run);
  let way = normalize(v.flow.xy + vec2f(1e-4));
  let rip = ripples(P.xz, way, cur, depth, gx, gy);
  let sigma = rip.sigma;
  let spin = ign(v.p.xy, F.jitter.z);
  /* a stone or root in the way of the current: a rim of small standing waves */
  let under0 = select(9.0, depth, d0 > 0.0);
  let rim = (1.0 - smoothstep3(0.01, 0.10, under0)) * smoothstep3(0.12, 0.6, cur.y);
  let nr = rip.slope * (1.0 + 0.9 * rim);
  let N0 = normalize(vec3f(-way.x * v.lean * 0.7, 1.0, -way.y * v.lean * 0.7));
  let N = normalize(vec3f(-nr.x - way.x * v.lean * 0.7, 1.0, -nr.y - way.y * v.lean * 0.7));
  /* ---- the bed, bent by the ripples ---- */
  let bend = (F.view * vec4f(N.x, 0.0, N.z, 0.0)).xy;
  var bent = uv + vec2f(bend.x, -bend.y) * vec2f(F.proj[0][0], F.proj[1][1]) * 0.5 * clamp(depth * 2.5, 0.0, 0.5) * 0.30 / max(dist, 1.2);
  var db = depthAt(bent); var Q = worldAt(bent, db);
  if (Q.y > P.y + 0.008 || viewDistance(db) < own) { bent = uv; db = d0; Q = Q0; }
  var under = seenAt(bent);
  let thick = select(clamp(length(Q - P), 0.0, 6.0), 6.0, db <= 0.0);
  let low = select(clamp(P.y - Q.y, 0.0, 3.0), 3.0, db <= 0.0);
  /* ---- the light that falls on it ---- */
  let vol = skyVolume(P + vec3f(0.0, 0.4, 0.0));
  let shade = sunVisible(P + vec3f(N.x * 0.2, 0.07, N.z * 0.2), vec3f(0.0, 1.0, 0.0), spin, 9);
  let sunE = F.sunColor.rgb * shade;
  let skyE = skyIrradiance(vec3f(0.0, 1.0, 0.0)) * vol.r;
  /* the net of light on a sunlit bed: where two sets of ripples bring the sun together */
  if (U.l.x > 0.0 && shade > 0.02 && low < 2.0) {
    let q = Q.xz + F.sunDir.xz * low * 0.75; let T = F.camPos.w * 0.11;
    let a = textureSampleGrad(tWave, sRepeat, q * 0.62 + vec2f(T, -T * 0.7), gx * 0.62, gy * 0.62).z;
    let b = textureSampleGrad(tWave, sRepeat, q.yx * 0.71 + vec2f(-T * 0.8, T * 0.6) + 0.31, gx.yx * 0.71, gy.yx * 0.71).z;
    let n = 1.0 - abs(a + b - 1.0) * 3.2;
    under *= 1.0 + U.l.x * shade * smoothstep3(0.015, 0.10, low) * exp(-low * 1.6) * select(-0.30, n * n * n * 1.9 - 0.30, n > 0.0);
  }
  /* clear water with a little peat in it: takes blue first, then red */
  let through = exp(-vec3f(0.86, 0.90, 1.50) * thick * 2.1 * U.k.y);
  let body = vec3f(0.028, 0.035, 0.017) * (skyE + sunE * max(F.sunDir.y, 0.0) * 0.12);
  under = under * through + body * (1.0 - through);
  /* ---- the mirror ---- */
  var R = reflect(-V, N); R.y = max(R.y, 0.0) + 0.012 + sigma * 0.8; R = normalize(R);
  let around = aroundWater(P, R, vol.r);
  var mirror = around;
  if (U.k.w > 0.0) { mirror = mirrored(P, R, dist, spin, around); }
  /* little from above, nearly all aslant; a rough sheet never quite all */
  let NoV = sat(max(dot(N, V), dot(N0, V) * 0.45 + sigma * 0.4));
  let fres = 0.02 + 0.98 * pow5(1.0 - NoV) / (1.0 + 5.0 * sigma);
  var col = mix(under, mirror, sat(fres));
  /* the sun broken on the slopes */
  let H = normalize(V + F.sunDir.xyz);
  let a2 = 0.00035 + 2.0 * sigma * sigma; let c = max(dot(N, H), 0.0); let e = c * c * (a2 - 1.0) + 1.0;
  col += sunE * min(0.25 * fres * a2 / (PI * e * e) / max(NoV, 0.12), 6.0);
  /* ---- foam: born below the sills and against the stones, torn into flecks that ride along ---- */
  var froth = sat(cur.z);
  if (under0 < 0.03) { froth += (1.0 - smoothstep3(0.003, 0.028, under0)) * smoothstep3(0.10, 0.45, cur.z) * smoothstep3(0.50, 0.72, vn2(P.xz * 7.0 - way * F.camPos.w * cur.y * 2.0)) * 0.4; }
  froth *= U.k.z;
  var foam = 0.0; var bubble = 1.0;
  if (froth > 0.02) {
    var leg = vec2f(0.0);
    let vel = vec2f(1.0, cur.x) * cur.y;
    let tu = turns(P.xz + 40.0, 0.9, &leg);
    let pour = sat(abs(v.lean) * 2.2); let wob = (vn2(P.xz * 2.3) - 0.5) * 0.22;
    let S1 = vec2f(0.39, 0.78); let S2 = vec2f(0.22, 1.55);
    let q0 = v.run.xy - vel * tu.x * 1.11; let q1 = v.run.xy - vel * tu.y * 1.11;
    let a0 = q0 * S1 + leg.x * 0.31 + wob; let a1 = q1 * S1 + leg.y * 0.47 + 0.5 + wob;
    let g1 = run1 * S1; let g2 = run2 * S1;
    var n0 = textureSampleGrad(tWave, sRepeat, a0, g1, g2).z * 0.58 + textureSampleGrad(tWave, sRepeat, a0 * 2.7 + 0.2, g1 * 2.7, g2 * 2.7).z * 0.42;
    var n1 = textureSampleGrad(tWave, sRepeat, a1, g1, g2).z * 0.58 + textureSampleGrad(tWave, sRepeat, a1 * 2.7 + 0.2, g1 * 2.7, g2 * 2.7).z * 0.42;
    if (pour > 0.02) {
      n0 = mix(n0, textureSampleGrad(tWave, sRepeat, q0 * S2 + leg.x * 0.31 + wob, run1 * S2, run2 * S2).z, pour * 0.8);
      n1 = mix(n1, textureSampleGrad(tWave, sRepeat, q1 * S2 + leg.y * 0.47 + wob, run1 * S2, run2 * S2).z, pour * 0.8);
    }
    let n = 0.5 + (mix(n1, n0, tu.z) - 0.5) * tu.w + (vn2(P.xz * 21.0) - 0.5) * 0.08;
    let far = smoothstep3(0.02, 0.09, length(run1) + length(run2));
    let s0 = textureSampleGrad(tWave, sRepeat, a0 * 8.3 + 0.4, g1 * 8.3, g2 * 8.3).z; let s1 = textureSampleGrad(tWave, sRepeat, a1 * 8.3 + 0.4, g1 * 8.3, g2 * 8.3).z;
    let seed = (mix(s1, s0, tu.z) - 0.5) * tu.w * 1.6 * (1.0 - far);
    let lo = mix(mix(0.86, 0.50, froth), 0.52, pour);
    let body1 = smoothstep3(lo, lo + 0.42, n + seed * 0.46);
    foam = mix(body1, froth * froth * 0.45, far * (1.0 - 0.75 * pour)) * smoothstep3(0.08, 0.34, froth) * mix(0.30, 0.66, froth * froth);
    bubble = clamp(0.62 + 0.5 * body1 + seed * 0.7, 0.3, 1.1);
  }
  if (foam > 0.0) {
    let lit = mix(vec3f(luma(skyE)), skyE, 0.25) + sunE / PI * max(F.sunDir.y, 0.0);
    col = mix(col, lit * 0.62 * bubble, foam * 0.84);
  }
  /* the air between */
  let t = sqrt(sat(dist / ${air.far}.0));
  let a = textureSampleLevel(tFog, sClamp, vec3f(uv, t - 0.5 / ${air.deep}.0), 0.0);
  col = col * a.a + a.rgb;
  /* the edge fades into the wet shore */
  let alpha = select(smoothstep3(-0.006, 0.026, depth + (vn2(P.xz * 11.0) - 0.5) * 0.018), 1.0, d0 <= 0.0);
  return vec4f(max(col, vec3f(0.0)) * alpha, alpha);
}`;
  };

  /* One sheet of crossing waves that meets itself at every side. Forty of them, long ones strong and short ones weak, as on water under a light wind */
  const waves = () => {
    const N = 256, r = SK.rng(2207), sx = new Float32Array(N * N), sy = new Float32Array(N * N), hh = new Float32Array(N * N), out = new Uint8Array(N * N * 4);
    for (let w = 0; w < 44; w++) { let a, b, m; do { const l = 1.5 * Math.pow(11, r()), t = r() * 6.2832; a = Math.round(Math.cos(t) * l); b = Math.round(Math.sin(t) * l); m = Math.hypot(a, b); } while (m < 1);
      const p = r() * 6.2832, A = Math.pow(m, -1.35), sharp = 0.45, kx = (2 * Math.PI * a) / N, ky = (2 * Math.PI * b) / N, cx = new Float32Array(N), cy = new Float32Array(N); for (let i = 0; i < N; i++) { cx[i] = kx * i; cy[i] = ky * i + p; }
      for (let j = 0, k = 0; j < N; j++) for (let i = 0; i < N; i++, k++) { const q = cx[i] + cy[j], s = Math.sin(q), c = Math.cos(q); hh[k] += A * (s - sharp * 0.5 * (1 - 2 * s * s)); const g = A * (c + sharp * 2 * s * c); sx[k] += g * a; sy[k] += g * b; } }
    let v = 0, h = 0; for (let k = 0; k < N * N; k++) { v += sx[k] * sx[k] + sy[k] * sy[k]; h += hh[k] * hh[k]; } const ks = 1 / Math.sqrt(v / (N * N)) / Math.SQRT2 * 0.9, kh = 0.19 / Math.sqrt(h / (N * N)), B = (x) => SK.clamp(Math.round(x * 255), 0, 255);
    for (let k = 0; k < N * N; k++) { const a = sx[k] * ks, b = sy[k] * ks; out[k * 4] = B(a / 3.2 + 0.5); out[k * 4 + 1] = B(b / 3.2 + 0.5); out[k * 4 + 2] = B(hh[k] * kh + 0.5); out[k * 4 + 3] = B((a * a + b * b) / 2.56); }
    return { N, data: out };
  };

  /* The current round the stones, once for good. Every place asks how high stone or ground stands there; the stream slides along what rises out of it, runs faster where it is pinched,
     slack behind a stone, and foam starts where it falls or strikes and goes down with it, thinner and wider with every step */
  const bakeCurrent = (line, n, level, half) => {
    const { NX, NV, ds } = AT, land = SK.land, { clamp, smooth, mix } = SK; let a = 1e9, b = -1e9; line.pts.forEach((p, i) => { if (Math.max(Math.abs(p[0]), Math.abs(p[1])) < 500) { a = Math.min(a, line.len[i]); b = Math.max(b, line.len[i]); } }); if (b - a < 20) return null;
    const sheets = Math.ceil((b - a) / ds / (NX - 2)), M = sheets * (NX - 2) + 2, S = new Float32Array(M * NV), U = new Float32Array(M * NV), st = new Array(M), hw = new Float32Array(M);
    for (let i = 0; i < M; i++) { const s = a + i * ds, q = SK.lineAt(line, Math.min(s, line.len[line.len.length - 1] - 0.01)), y = level(s), H = half(s); hw[i] = H; const in_ = s <= b, T = st[i] = [];
      for (let j = 0; j < NV; j++) { const v = (j + 0.5) / NV * 2 - 1, o = v * H; T[j] = stepAt(s, n, v); const yy = y + T[j].lift, x = q.x - q.tz * o, z = q.z + q.tx * o, top = in_ ? Math.max(SK.rockTop(x, z), SK.GROUND.height(x, z)) - yy : -1; S[i * NV + j] = smooth(-0.09, 0.02, top); U[i * NV + j] = smooth(-0.26, -0.04, top); } }
    const blur = (F, n_) => { let P = F; for (let t = 0; t < n_; t++) { const Q = new Float32Array(P.length); for (let i = 0; i < M; i++) for (let j = 0; j < NV; j++) { const k = i * NV + j, l = j ? k - 1 : k, r = j < NV - 1 ? k + 1 : k, u = i ? k - NV : k, d = i < M - 1 ? k + NV : k; Q[k] = P[k] * 0.36 + (P[l] + P[r]) * 0.16 + (P[u] + P[d]) * 0.16; } P = Q; } return P; };
    const R = blur(S, 4), out = new Uint8Array(sheets * NX * NV * 4), C = new Float32Array(M * NV * 4), F = new Float32Array(NV), G = new Float32Array(NV); let wild = new Float32Array(NV);
    for (let i = 0; i < M; i++) {
      let open = 0; for (let j = 0; j < NV; j++) open += 1 - S[i * NV + j]; const dj = 2 * hw[i] / NV, want = NV * 0.62, race = clamp(Math.pow(want / Math.max(open, 3), 0.8), 0.75, 2.1), sp = new Float32Array(NV), la = new Float32Array(NV), src = new Float32Array(NV), s = a + i * ds;
      for (let j = 0; j < NV; j++) { const k = i * NV + j, T = st[i][j], gs = (R[Math.min(i + 2, M - 1) * NV + j] - R[Math.max(i - 2, 0) * NV + j]) / (4 * ds), gt = (R[i * NV + Math.min(j + 1, NV - 1)] - R[i * NV + Math.max(j - 1, 0)]) / (2 * dj), g = Math.hypot(gs, gt); let vs = 1, vt = 0;
        if (g > 1e-4) { const ns = gs / g, nt = gt / g, by = smooth(0.08, 0.9, g) * (ns > 0 ? 1 : 0.55); vs -= ns * ns * by; vt -= nt * ns * by; } const lee = gs < 0 ? smooth(0.1, 0.9, -gs) : 0; vs = Math.max(vs, 0.08);
        la[j] = clamp(vt / vs, -1, 1); sp[j] = clamp(Math.hypot(vs, vt) * race * (1 - 0.65 * lee) * (1 - 0.8 * S[k]), 0, 2);
        const strike = smooth(0.15, 0.8, gs) * smooth(0.12, 0.4, R[k]) * (1 - S[k] * 0.5), flank = smooth(0.25, 1.0, Math.abs(gt)) * smooth(0.1, 0.4, R[k]) * 0.5, riff = U[k] * (1 - S[k]) * 0.30 * smooth(0.7, 1.3, race), tear = 0.35 + 0.65 * SK.noise2(s * 0.8, j * dj * 2.6 + 9, 73 + n), spill = T.sill * smooth(0.30, 0.62, SK.noise2(Math.floor(s / 6.4 + 0.35 * Math.sin(s * 0.21)) * 7.3, j * dj * 1.9, 79 + n) + 0.12);
        src[j] = clamp(Math.max(strike, flank, riff) * (n ? 1 : 0.6) * tear * race * 0.75 + spill * (0.55 + 0.45 * tear), 0, 1); }
      const keep = Math.exp(-ds / (n ? 1.15 : 2.2)), rough = Math.exp(-ds / (n ? 1.9 : 3.5)), G2 = new Float32Array(NV);
      for (let j = 0; j < NV; j++) { const from = clamp(j - la[j] * ds / dj, 0, NV - 1), e = Math.floor(from), f = from - e, at = (Q) => Q[e] * (1 - f) + Q[Math.min(e + 1, NV - 1)] * f; G[j] = Math.max(src[j], at(F) * keep); G2[j] = Math.max(clamp(src[j] * 1.1 + (n ? 0.34 : 0.22) * Math.min(sp[j], 1.5) * (1 - 0.4 * st[i][j].pour) + 0.35 * st[i][j].sill, 0, 1), at(wild) * rough); }
      for (let j = 0; j < NV; j++) { const l = G[Math.max(0, j - 1)], r = G[Math.min(NV - 1, j + 1)]; F[j] = G[j] * 0.8 + (l + r) * 0.1; wild[j] = G2[j] * 0.8 + (G2[Math.max(0, j - 1)] + G2[Math.min(NV - 1, j + 1)]) * 0.1; const k = (i * NV + j) * 4; C[k] = la[j] * 0.5 + 0.5; C[k + 1] = sp[j] * 0.5; C[k + 2] = F[j]; C[k + 3] = wild[j]; }
    }
    for (let q = 0; q < sheets; q++) for (let j = 0; j < NV; j++) for (let i = 0; i < NX; i++) { const k = ((q * NV + j) * NX + i) * 4, o = (Math.min(q * (NX - 2) + i, M - 1) * NV + j) * 4; for (let c = 0; c < 4; c++) out[k + c] = clamp(Math.round(C[o + c] * 255), 0, 255); }
    return { s0: a, sheets, data: out };
  };

  SK.module({
    name: 'water', label: 'the river and the pond', order: 22,
    build({ engine }) {
      const land = SK.land, L = SK.LAYOUT, lines = L.waterLines, desk = (k) => SK.LIGHT.values[SK.LIGHT.names.indexOf(k)];
      const Gpu = SK.gpu, device = Gpu.device, FS = GPUShaderStage.FRAGMENT;
      const V = [], I = [], W = 12;
      const push = (...a) => { V.push(...a); return V.length / W - 1; };
      const halfOf = (s, line) => land.riverWidth(s, line) / 2 + (line.n ? 0.9 : 2.2);
      for (const line of lines) {
      const P = line.pts, across = 10, weirAt = line.n ? -1e4 : L.river.weirAt; let a = 0, before = null;
      for (let i = 0; i + 1 < P.length; i++) {
        const A = P[i], B = P[i + 1], len = Math.hypot(B[0] - A[0], B[1] - A[1]);
        const prev = P[Math.max(0, i - 1)], next = P[Math.min(P.length - 1, i + 2)];
        const mid = (A[0] + B[0]) / 2, midz = (A[1] + B[1]) / 2, near = Math.abs(a + len / 2 - weirAt) < 12, n = near ? 12 : line.n && Math.max(Math.abs(A[0] + 130), Math.abs(A[1] + 272)) < 225 ? 14 : 2;
        for (let k = 0; k < n; k++) {
          const t = k / n, x = A[0] + (B[0] - A[0]) * t, z = A[1] + (B[1] - A[1]) * t, s = a + len * t;
          const d0 = [A[0] - prev[0] || B[0] - A[0], A[1] - prev[1] || B[1] - A[1]], d1 = [next[0] - B[0] || B[0] - A[0], next[1] - B[1] || B[1] - A[1]];
          let dx = SK.mix((d0[0] + B[0] - A[0]) / 2, (d1[0] + B[0] - A[0]) / 2, t), dz = SK.mix((d0[1] + B[1] - A[1]) / 2, (d1[1] + B[1] - A[1]) / 2, t); const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
          const half = halfOf(s, line), y = land.riverLevel(s, line), fall = Math.exp(-Math.pow((s - weirAt - 1.6) / 2.6, 2)), row = [], slope = (near ? (land.riverLevel(s + 0.1, line) - land.riverLevel(s - 0.1, line)) / 0.2 : 0);
          for (let c = 0; c <= across; c++) {
            const v = (c / across) * 2 - 1, side = Math.abs(v), T = stepAt(s, n === 14 ? line.n : 0, v), lean = T.lean + slope;
            const slow = s < weirAt ? SK.mix(0.75, 0.22, SK.smooth(weirAt - 70, weirAt - 12, s)) : 0.95;
            row.push(push(x - dz * v * half, y + T.lift, z + dx * v * half, dx, dz, (slow + fall * 1.2 + T.sill * 0.7) * (1 - 0.6 * side * side), Math.max(fall * 0.95, 0.5 * Math.exp(-Math.pow((s - weirAt - 6) / 4.5, 2))), s, v * half, v, line.n, lean));
          }
          if (before) for (let c = 0; c < across; c++) I.push(before[c], row[c], before[c + 1], before[c + 1], row[c], row[c + 1]);
          before = row;
        }
        a += len;
      }
      }
      /* the river in reaches: only those in view are drawn */
      const reaches = []; for (let from = 0; from < I.length; from += 900) { const n = Math.min(900, I.length - from), min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9]; for (let i = from; i < from + n; i++) for (let a = 0; a < 3; a++) { const v = V[I[i] * W + a]; min[a] = Math.min(min[a], v - (a === 1 ? 0.2 : 0.8)); max[a] = Math.max(max[a], v + (a === 1 ? 0.5 : 0.8)); } reaches.push({ from, n, min, max }); }
      const vbo = Gpu.vertex(new Float32Array(V)), ibo = Gpu.index(new Uint32Array(I));
      const w_ = waves(), wave = Gpu.texture({ width: w_.N, height: w_.N, mips: true, label: 'ripples' }); Gpu.upload(wave, w_.data, w_.N, w_.N); Gpu.generateMips(wave);
      const sheetOf = (data, layers, w, h) => { const t = Gpu.texture({ width: w, height: h, layers, label: 'current' }); for (let i = 0; i < layers; i++) Gpu.upload(t, data.subarray(i * w * h * 4, (i + 1) * w * h * 4), w, h, i); return t; };
      let current = sheetOf(new Uint8Array([128, 128, 0, 80, 128, 128, 0, 80]), 2, 1, 1), known = false;
      const facts = new Float32Array(8 + lines.length * 4), ubo = Gpu.uniform(facts.byteLength, 'water');
      const bake = () => {
        known = true; const t0 = performance.now(), maps = lines.map((l) => bakeCurrent(l, l.n, (s) => land.riverLevel(s, l), (s) => halfOf(s, l))), all = maps.reduce((n, m) => n + (m ? m.sheets : 0), 0); if (!all) return;
        const data = new Uint8Array(Math.max(all, 2) * AT.NX * AT.NV * 4); let o = 0;
        maps.forEach((m, i) => { if (!m) return; data.set(m.data, o * AT.NX * AT.NV * 4); facts.set([m.s0, o, m.sheets, 1], 8 + i * 4); o += m.sheets; });
        const old = current; current = sheetOf(data, Math.max(all, 2), AT.NX, AT.NV); old.destroy(); group = null; SK.waterBake = Math.round(performance.now() - t0);
      };
      this.update = () => { if (!known && SK.rockTop) bake(); };
      const layout = Gpu.layout([
        { binding: 0, visibility: FS, texture: { sampleType: 'depth', viewDimension: '2d-array' } },
        { binding: 1, visibility: FS, sampler: { type: 'comparison' } },
        { binding: 2, visibility: FS, texture: { viewDimension: '3d' } },
        { binding: 3, visibility: FS, texture: {} },
        { binding: 4, visibility: FS, buffer: { type: 'read-only-storage' } },
        { binding: 5, visibility: FS, texture: { viewDimension: '3d' } },
        { binding: 6, visibility: FS, texture: {} },
        { binding: 7, visibility: FS, texture: { sampleType: 'depth' } },
        { binding: 8, visibility: FS, texture: {} },
        { binding: 9, visibility: FS, texture: { viewDimension: '2d-array' } },
        { binding: 10, visibility: FS, buffer: { type: 'uniform' } },
      ], 'water');
      const module = Gpu.module(SHADER(lines.length), 'water');
      const pipe = Gpu.render({ label: 'water', layout: Gpu.pipelineLayout([engine.frameLayout, layout, engine.sky.layout]),
        vertex: { module, entryPoint: 'vs', buffers: [{ arrayStride: W * 4, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }, { shaderLocation: 1, offset: 12, format: 'float32x4' }, { shaderLocation: 2, offset: 28, format: 'float32x4' }, { shaderLocation: 3, offset: 44, format: 'float32' }] }] },
        fragment: { module, entryPoint: 'fs', targets: [{ format: 'rgba16float', writeMask: GPUColorWrite.RED | GPUColorWrite.GREEN | GPUColorWrite.BLUE, blend: { color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'zero', dstFactor: 'one' } } }] },
        primitive: { cullMode: 'none' }, depthStencil: Gpu.depthState('greater', false) });
      const cmp = device.createSampler({ compare: 'less', magFilter: 'linear', minFilter: 'linear' });
      let group = null, seen = [], held = [], count = 0;
      engine.addCustom({
        name: 'water', late: true,
        prepare(view) {
          seen = reaches.filter((r) => SK.m4.visible(view.planes, r.min, r.max));
          if (!seen.length) return;
          const k = (name, d) => { const x = desk(name); return x === undefined ? d : x; };
          facts.set([k('waterRipple', 1), k('waterPeat', 1), k('waterFoam', 1), k('waterSeen', 1), k('waterNet', 0.55), 0, 0, 0], 0);
          Gpu.write(ubo, facts);
        },
        transparent(pass, view) {
          if (!seen.length || !pipe.p) return;
          const T = engine.targets, w = engine.world;
          if (!group || held[0] !== T.behind || held[1] !== w.volume || held[2] !== w.ground) {
            held = [T.behind, w.volume, w.ground];
            group = device.createBindGroup({ layout, entries: [engine.sunMap.createView({ dimension: '2d-array' }), cmp, w.volume.createView(), w.ground.createView(), { buffer: engine.sky.buf }, engine.air.sum.createView(),
              T.behind.createView(), T.depth.createView(), wave.createView(), current.createView({ dimension: '2d-array' }), { buffer: ubo }].map((resource, binding) => ({ binding, resource })) });
          }
          pass.setPipeline(pipe.p); pass.setBindGroup(0, engine.frameGroup); pass.setBindGroup(1, group); pass.setBindGroup(2, engine.sky.group);
          pass.setVertexBuffer(0, vbo); pass.setIndexBuffer(ibo, 'uint32');
          for (const r of seen) { pass.drawIndexed(r.n, 1, r.from); engine.stats.drawCalls++; engine.stats.triangles += r.n / 3; }
        },
      });
    },
  });
})();
