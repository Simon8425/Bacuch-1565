/* The material of made things: timber, straw, shingle, lime, stone, cloth, iron, leaves on cards.
   It only says what a point is (colour, slope, roughness); the light is worked out later, once, for
   what is seen. Straw and split wood are drawn stalk by stalk and fibre by fibre. */
(() => {
  'use strict';
  const SK = window.SK;
  const G = SK.gpu;
  const W = G.wgsl;

  SK.buildMaterialShaders = () => {
    const L = (n) => SK.MAT[n].layer;
    const lin = (hex, i) => Math.pow(parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255, 2.2);
    const REED_TONE = [0.2771, 0.2083, 0.1189].map((m, i) => (lin(SK.MAT.thatch.tone, i) / m * 1.12).toFixed(4)).join(', ');
    const TONEG = (lin(SK.MAT.thatch.tone, 1) / lin(SK.MAT.thatch.tone, 0)).toFixed(4);

    /* ---------- the vertex side, shared by the picture, the depth and the sun's maps ---------- */
    W.STD_VERTEX = `
struct Obj { model: mat4x4f, tint: vec4f, params: vec4f }
struct Inst { m: mat4x4f, tint: vec4f }
@group(2) @binding(0) var<uniform> O: Obj;
@group(2) @binding(1) var<storage, read> inst: array<Inst>;
@group(2) @binding(2) var<storage, read> vis: array<u32>;
struct VOut {
  @invariant @builtin(position) p: vec4f,
  @location(0) world: vec3f,
  @location(1) normal: vec3f,
  @location(2) uv: vec2f,
  @location(3) color: vec4f,
  @location(4) cur: vec4f,
  @location(5) prev: vec4f,
  @location(6) @interpolate(flat) what: vec4u,   /* layer, flags */
  @location(7) @interpolate(flat) extra: vec2f,  /* mirrored, roughness */
  @location(8) @interpolate(flat) share: f32,    /* of a copy that is giving way to another level of detail */
}
@vertex fn vs(@location(0) pos: vec3f, @location(1) nrm: vec4f, @location(2) uv: vec2f, @location(3) col: vec4f, @location(4) par: vec4f, @builtin(instance_index) ii: u32) -> VOut {
  let it = inst[vis[ii]];
  let model = O.model * it.m;
  let tint = it.tint * O.tint;
  var world = (model * vec4f(pos, 1.0)).xyz;
  let flags = u32(par.z * 255.0 + 0.5);
  let weight = par.y;
  var before = world;
  if (weight > 0.0 && O.params.x > 0.0) {
    var now = swayAt(world, weight, O.params.x, F.camPos.w);
    var old = swayAt(world, weight, O.params.x, F.camPrev.w);
    if ((flags & 1u) != 0u) { now += flutterAt(world, weight, O.params.x, F.camPos.w); old += flutterAt(world, weight, O.params.x, F.camPrev.w); }
    before = world + old;
    world += now;
  }
  var o: VOut;
  o.world = world;
  o.normal = mat3x3f(model[0].xyz, model[1].xyz, model[2].xyz) * nrm.xyz;
  o.uv = uv;
  o.color = vec4f(col.rgb * 2.0 * tint.rgb, col.a);
  o.p = F.viewProj * vec4f(world, 1.0);
  o.cur = F.cleanViewProj * vec4f(world, 1.0);
  o.prev = F.prevViewProj * vec4f(before, 1.0);
  o.what = vec4u(u32(par.x * 255.0 + 0.5), flags, 0u, 0u);
  let m3 = mat3x3f(it.m[0].xyz, it.m[1].xyz, it.m[2].xyz);
  o.extra = vec2f(determinant(m3), par.w - 0.5);
  o.share = tint.w;
  return o;
}`;

    /* leaves are cut out of their card: only the depth pass and the sun's maps need to ask */
    W.STD_CUT = `
@group(1) @binding(2) var tFoliage: texture_2d_array<f32>;
@fragment fn fs(v: VOut) {
  let a = textureSample(tFoliage, sRepeat, v.uv, v.what.x).a;
  if ((v.what.y & 1u) != 0u && a < 0.5) { discard; }
}`;

    W.STD_FRAGMENT = `
@group(1) @binding(0) var tAlbedo: texture_2d_array<f32>;
@group(1) @binding(1) var tSurface: texture_2d_array<f32>;
@group(1) @binding(2) var tFoliage: texture_2d_array<f32>;
@group(1) @binding(3) var tReed: texture_2d_array<f32>;
@group(1) @binding(4) var<uniform> matInfo: array<vec4f, 64>;
@group(1) @binding(5) var tHeight: texture_2d<f32>;
@group(1) @binding(6) var<uniform> mapAt: vec4f;   /* x0, z0, 1 / cell, cells across */

fn groundAt(xz: vec2f) -> f32 {
  let uv = ((xz - mapAt.xy) * mapAt.z + 0.5) / mapAt.w;
  return textureSampleLevel(tHeight, sClamp, uv, 0.0).r;
}
fn alb(uv: vec2f, lay: u32, dx: vec2f, dy: vec2f) -> vec4f { return textureSampleGrad(tAlbedo, sRepeat, uv, lay, dx, dy); }
fn srf(uv: vec2f, lay: u32, dx: vec2f, dy: vec2f) -> vec4f { return textureSampleGrad(tSurface, sRepeat, uv, lay, dx, dy); }
fn albMean(lay: u32) -> vec3f { return textureSampleLevel(tAlbedo, sRepeat, vec2f(0.5), lay, 12.0).rgb; }
fn h31(p: vec3f) -> f32 { return hash31(p); }
fn vnx(p: vec3f) -> f32 {
  let i = floor(p); var f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h31(i), h31(i + vec3f(1.0, 0.0, 0.0)), f.x), mix(h31(i + vec3f(0.0, 1.0, 0.0)), h31(i + vec3f(1.0, 1.0, 0.0)), f.x), f.y),
             mix(mix(h31(i + vec3f(0.0, 0.0, 1.0)), h31(i + vec3f(1.0, 0.0, 1.0)), f.x), mix(h31(i + vec3f(0.0, 1.0, 1.0)), h31(i + vec3f(1.0, 1.0, 1.0)), f.x), f.y), f.z);
}

/* ---------- old timber ---------- */
fn knotOf(g: vec2f, px: f32) -> vec3f {
  let c = g / vec2f(0.71, 0.19); let i = floor(c); let h = hash21(i + 17.3);
  if (h > 0.34) { return vec3f(0.0); }
  let at = (i + 0.3 + 0.4 * vec2f(hash21(i + 3.1), hash21(i + 7.7))) * vec2f(0.71, 0.19); let d = g - at;
  let r = mix(0.007, 0.021, hash21(i + 11.9)); let q = length(d * vec2f(0.62, 1.0)) / r; let soft = px / r;
  return vec3f(1.0 - smoothstep3(0.72 - soft, 0.95 + soft, q), exp(-(q - 1.05) * (q - 1.05) * 9.0), sign(d.y) * r * 1.5 * exp(-q * q * 0.16)) * (1.0 - smoothstep3(0.35, 0.9, soft));
}
fn timber(c: ptr<function, vec3f>, rough: ptr<function, f32>, P: vec3f, g: vec2f, Ng: vec3f, tint: vec3f, high: f32, ao: f32, knot: vec3f, px: f32, kind: u32) {
  let l = dot(*c, vec3f(0.3, 0.6, 0.1)); let up = 1.0 - smoothstep3(0.35, 0.7, abs(Ng.y));
  var brown = smoothstep3(1.0, 1.5, tint.r / max(tint.b, 1e-3)); let fine = 1.0 - smoothstep3(0.004, 0.016, px);
  let met = smoothstep3(0.1, 0.9, dot(Ng, vec3f(-0.80, 0.35, 0.44))); brown = mix(brown * 0.85 + 0.15, brown * 0.72, met);
  let thread = vn2(vec2f(g.x * 1.1, g.y * 46.0)) * 0.6 + vn2(vec2f(g.x * 0.7 + 9.0, g.y * 13.0)) * 0.4; let patchy = vn3(P * vec3f(1.7, 1.1, 1.7) + 5.0);
  brown = sat(brown + ((thread - 0.5) * 0.5 * fine + (patchy - 0.5) * 0.45));
  let hue = mix(vec3f(1.22, 1.0, 0.69), vec3f(1.50, 1.0, 0.43), brown);
  var to = l * hue * (1.0 + (thread - 0.5) * 0.42 * fine) * mix(1.06, 0.80, met);
  if (up > 0.0 && kind < 4u) {
    let across = select(P.x, P.z, abs(Ng.x) > abs(Ng.z));
    let w = mix(vn2(vec2f(across * 11.0, P.y * 0.8 + 3.0)), 0.5, smoothstep3(0.02, 0.07, px)) * 0.62 + vn2(vec2f(across * 3.1 + 7.0, P.y * 0.35)) * 0.38;
    to *= mix(vec3f(1.0), vec3f(0.58, 0.56, 0.53), smoothstep3(0.54, 0.76, w) * up * 0.75);
  }
  if (kind >= 2u && kind < 4u) {
    let h = P.y - groundAt(P.xz); let wet = smoothstep3(0.95, 0.05, h + (patchy - 0.5) * 0.7);
    to *= mix(vec3f(1.0), vec3f(0.60, 0.62, 0.50), wet * 0.8);
  }
  to *= mix(1.0, smoothstep3(0.02, 0.42, high) * 0.65 + 0.35, fine * 0.8) * mix(0.55, 1.0, smoothstep3(0.38, 0.78, ao));
  to = mix(to, to * vec3f(0.66, 0.50, 0.38), sat(knot.y * 0.8)); to = mix(to, l * vec3f(0.40, 0.27, 0.16), knot.x * 0.85);
  *c = to; *rough = max(*rough, 0.86);
}
fn dryWood(c: ptr<function, vec3f>, rough: ptr<function, f32>, P: vec3f, g: vec2f, tint: vec3f, high: f32, knot: vec3f, px: f32, worn: f32) {
  let l = dot(*c, vec3f(0.3, 0.6, 0.1)); var brown = smoothstep3(1.0, 1.5, tint.r / max(tint.b, 1e-3)); let fine = 1.0 - smoothstep3(0.004, 0.016, px);
  let thread = vn2(vec2f(g.x * 0.9, g.y * 38.0)) * 0.6 + vn2(vec2f(g.x * 0.5 + 9.0, g.y * 11.0)) * 0.4; let patchy = vn3(P * vec3f(1.3, 0.9, 1.3) + 5.0);
  brown = sat(brown * 0.8 + 0.12 + (patchy - 0.5) * 0.35);
  var col = l * mix(vec3f(1.55, 0.83, 0.375), vec3f(1.67, 0.77, 0.33), brown) * (1.0 + (thread - 0.5) * 0.30 * fine) * (0.90 + 0.22 * patchy);
  col *= mix(1.0, smoothstep3(0.02, 0.30, high) * 0.50 + 0.50, fine * 0.9); col = mix(col, col * vec3f(0.72, 0.60, 0.50), sat(knot.y * 0.6)); col = mix(col, l * vec3f(0.72, 0.36, 0.19), knot.x * 0.7);
  *c = col; *rough = mix(max(*rough, 0.80), 0.50 + 0.16 * (1.0 - high) + 0.10 * patchy, worn);
}
fn dryClay(c: ptr<function, vec3f>, P: vec3f, Ng: vec3f, ruddy: f32, px: f32) {
  let l = dot(*c, vec3f(0.3, 0.6, 0.1)); var col = l * mix(vec3f(1.22, 0.96, 0.58), vec3f(1.58, 0.81, 0.40), ruddy);
  let near = 1.0 - smoothstep3(0.0030, 0.010, px);
  if (Ng.y >= 0.75 && ruddy >= 0.9 && near > 0.0) {
    let g1 = vn3(P * 37.0); let g2 = vn3(P * 11.0); let g3 = vn3(P * 120.0);
    col *= mix(1.0, (0.80 + 0.34 * g1) * (0.86 + 0.26 * g2) * (0.92 + 0.16 * g3), near);
  }
  *c = col;
}
fn strawAge(c: ptr<function, vec3f>, P: vec3f, Ng: vec3f) {
  let l = dot(*c, vec3f(0.3, 0.6, 0.1)); *c = mix(*c, mix(vec3f(l), *c, 0.70), 0.55);
  let shy = smoothstep3(0.25, -0.55, dot(Ng, vec3f(-0.80, 0.10, 0.44))) * smoothstep3(0.15, 0.5, Ng.y);
  if (shy <= 0.0) { return; }
  let n = vn3(P * 0.9 + 11.0) * 0.5 + vn3(P * 3.7 + 5.0) * 0.3 + vn3(P * 13.0) * 0.2; let m = smoothstep3(0.55, 0.72, n + 0.07 * shy) * shy * 0.65; let d = vn3(P * 41.0);
  *c = mix(*c, mix(vec3f(0.034, 0.040, 0.013), vec3f(0.088, 0.096, 0.034), d * d * 1.3), m * 0.80);
}

/* ---------- lichen crusts ---------- */
fn lichenOf(p: vec3f, n: vec3f, grain: f32, much: f32) -> vec4f {
  let m = abs(n); var q = select(select(p.xy + 29.0, p.zy + 13.0, m.x > m.z), p.xz, m.y > 0.62);
  var best = vec4f(0.0); let n1 = vn2(q * 31.0 / 1.0); let n2 = vn2(q * 83.0 + 7.0); let n3 = vn2(q * 210.0 + 3.0);
  q += (vec2f(n1, vn2(q * 29.0 + 51.0)) - 0.5) * 0.05 + (vec2f(n2, vn2(q * 77.0 + 23.0)) - 0.5) * 0.022;
  for (var o = 0; o < 2; o++) {
    let cell = select(0.055, 0.17, o == 0); let g = q / cell + f32(o) * 7.7; let b = floor(g);
    for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
      let c = b + vec2f(f32(i), f32(j)); var h = fract(vec3f(c.xyx) * vec3f(0.1031, 0.1030, 0.0973)); h += dot(h, h.yzx + 33.33); h = fract((h.xxy + h.yzz) * h.zyx);
      if (h.z > much) { continue; }
      let kind = h.z / much; let r = 0.22 + 0.5 * fract(h.x * 7.3 + h.y * 3.1);
      let d = length(g - c - h.xy) / r + (grain - 0.5) * 0.7 + (n2 - 0.5) * 0.9 + (n3 - 0.5) * 0.6;
      let k = smoothstep3(1.0, 0.62, d) * smoothstep3(0.22, 0.5, n2 * 0.5 + n3 * 0.5 + 0.12 * d);
      if (k <= best.w) { continue; }
      var col = vec3f(0.2, 0.165, 0.07); if (kind < 0.62) { col = vec3f(0.235, 0.226, 0.192); } else if (kind < 0.93) { col = vec3f(0.072, 0.069, 0.060); }
      best = vec4f(col * (0.72 + 0.4 * smoothstep3(0.2, 0.95, d)), k * select(0.62, 0.7, kind < 0.93));
    } }
  }
  return best;
}

/* ---------- the coat of a straw roof: one sheet of stalks, laid three times over itself so no repeat shows ---------- */
const REED_K = vec2f(0.41666667, 0.54764513);
fn strawRows(w: vec2f, px: vec2f) -> vec3f {
  let ROW = 0.5;
  let e = floor(w.y / ROW + 0.5); let was = hash21(vec2f(floor(w.x / 0.36 + 0.31 * (e - 1.0)), e + 16.0));
  let fine = 1.0 - smoothstep3(0.004, 0.016, px.x);
  let y = w.y + (was - 0.5) * 0.15 + (vn2(vec2f(w.x * 13.0, e * 7.0)) - 0.5) * 0.13 + (vn2(vec2f(w.x * 47.0, e * 5.0)) - 0.5) * 0.07 + (vn2(vec2f(w.x * 170.0, e * 3.0)) - 0.5) * 0.11 * fine;
  let row = floor(y / ROW); let sheaf = w.x / 0.36 + 0.31 * row; let i = floor(sheaf); let f = sheaf - i; let own = hash21(vec2f(i, row + 17.0)); let part = min(f, 1.0 - f); let below = y - row * ROW;
  let here = smoothstep3(0.34, 0.74, vn2(vec2f(w.x * 0.7 + 3.0, row * 1.7 + 9.0)) * 0.6 + vn2(vec2f(w.x * 2.3 + 1.0, row * 3.1 + 5.0)) * 0.4);
  let soft = max(px.y, 0.004); let clear = 1.0 - smoothstep3(0.05, 0.22, px.y);
  let dark = (1.0 - smoothstep3(0.004, 0.11 + soft, below)) * smoothstep3(0.0, soft * 1.2, below); let lip = smoothstep3(ROW - 0.10, ROW - 0.012, below);
  return vec3f(dark * mix(0.10, 1.0, here), lip * mix(0.15, 1.0, here), ((own - 0.5) * 0.15 - 0.08 * (1.0 - smoothstep3(0.0, 0.12, part)) * here) * (1.0 - smoothstep3(0.02, 0.06, px.x))) * clear;
}
fn reed(w: vec2f, o: vec2f, t: f32, l: u32, g1: vec2f, g2: vec2f) -> vec4f {
  return textureSampleGrad(tReed, sRepeat, vec2f(w.x * t, w.y) * REED_K + o, l, g1 * vec2f(t, 1.0) * REED_K, g2 * vec2f(t, 1.0) * REED_K);
}
struct Straw { c: vec3f, sf: vec4f }
fn strawCoat(m: vec2f, d1: vec2f, d2: vec2f, e: vec2f, near: f32) -> Straw {
  var w = m; w.x += (vn2(m * vec2f(0.9, 0.5)) - 0.5) * 0.16;
  let q = mat2x2f(1.0, 0.0, -0.57735, 1.1547) * w * 0.86; let i = floor(q); let f = q - i; let z = 1.0 - f.x - f.y;
  var v1: vec2f; var v2: vec2f; var v3: vec2f; var k: vec3f;
  if (z > 0.0) { k = vec3f(z, f.y, f.x); v1 = i; v2 = i + vec2f(0.0, 1.0); v3 = i + vec2f(1.0, 0.0); }
  else { k = vec3f(-z, 1.0 - f.y, 1.0 - f.x); v1 = i + 1.0; v2 = i + vec2f(1.0, 0.0); v3 = i + vec2f(0.0, 1.0); }
  let o1 = vec2f(hash21(v1), hash21(v1 + 31.0)); let o2 = vec2f(hash21(v2), hash21(v2 + 31.0)); let o3 = vec2f(hash21(v3), hash21(v3 + 31.0));
  let t = step(vec3f(0.5), fract(vec3f(o1.x, o2.x, o3.x) * 7.0)) * 2.0 - 1.0; let g1 = d1 * 0.62; let g2 = d2 * 0.62;
  if (near > 0.0) {      /* walked into until the ray meets a stalk */
    var oo = o3; var s = t.z;
    if (k.x >= k.y && k.x >= k.z) { oo = o1; s = t.x; } else if (k.y >= k.z) { oo = o2; s = t.y; }
    let deep = 0.017 * near; var d = 0.0; var h = 0.0; var hp = 0.0; let w0 = w;
    for (var n = 0; n < 7; n++) { w = w0 - e * deep * d; h = 1.0 - reed(w, oo, s, 0u, g1, g2).a; if (h <= d) { break; } hp = h; d += 0.1429; }
    if (d > 0.0) { let over = d - h; let was = hp - (d - 0.1429); d -= 0.1429 * sat(over / max(over + was, 1e-4)); }
    w = w0 - e * deep * d;
  }
  var s1 = vec4f(0.0); var s2 = vec4f(0.0); var s3 = vec4f(0.0); let on = step(vec3f(0.12), k);
  if (on.x > 0.0) { s1 = reed(w, o1, t.x, 0u, g1, g2); }
  if (on.y > 0.0) { s2 = reed(w, o2, t.y, 0u, g1, g2); }
  if (on.z > 0.0) { s3 = reed(w, o3, t.z, 0u, g1, g2); }
  var h = k * 1.5 + 0.7 * vec3f(s1.a, s2.a, s3.a) * on; let top = max(h.x, max(h.y, h.z)) - 0.10; h = max(h - top, vec3f(0.0)) * on; h /= max(h.x + h.y + h.z, 1e-5);
  let p = s1 * s1 * h.x + s2 * s2 * h.y + s3 * s3 * h.z; var b = vec4f(0.0);
  if (h.x > 0.0) { var x = reed(w, o1, t.x, 1u, g1, g2); x.x = 0.5 + (x.x - 0.5) * t.x; b += x * h.x; }
  if (h.y > 0.0) { var x = reed(w, o2, t.y, 1u, g1, g2); x.x = 0.5 + (x.x - 0.5) * t.y; b += x * h.y; }
  if (h.z > 0.0) { var x = reed(w, o3, t.z, 1u, g1, g2); x.x = 0.5 + (x.x - 0.5) * t.z; b += x * h.z; }
  var o: Straw;
  o.c = p.rgb * vec3f(${REED_TONE}) * mix(0.50, 1.14, smoothstep3(0.10, 0.72, b.z));
  o.sf = vec4f(b.xy, b.w, 0.22 + 0.5 * smoothstep3(0.05, 0.6, b.z));
  let run = vn2(vec2f(m.x * 2.6, m.y * 0.34 + 5.0)) - 0.5; let fine = vn2(vec2f(m.x * 9.0, m.y * 0.9 + 53.0)) - 0.5; let spot = vn2(m * vec2f(0.9, 0.8) + 23.0) - 0.5; let age = vn2(m * vec2f(0.6, 0.7) + 71.0);
  o.c *= (1.0 + run * 0.42 + fine * 0.16 + spot * 0.34) * mix(vec3f(0.97, 1.0, 1.06), vec3f(1.04, 1.0, 0.91), age);
  return o;
}
/* shingles that are only a surface: each keeps its own tone and its own piece of the grain */
struct Split { id: vec2f, tone: f32, joint: f32 }
fn splitWood(w: vec2f, px: vec2f, own: f32, laid: u32) -> Split {
  var joint = 1.0; var under = 1.0; var id = vec2f(floor(own), 7.0);
  if (laid == 2u) {
    let wob = (vn2(w * vec2f(0.9, 0.5)) - 0.5) * 0.2 + (vn2(w * vec2f(5.5, 0.7)) - 0.5) * 0.09; let y = w.y / 0.28 + wob; let f = fract(y); id.y = floor(y);
    let s = 1.0 - smoothstep3(0.1, 0.5, px.y / 0.28); under = mix(0.88, mix(1.0, 0.34, smoothstep3(0.88 - px.y * 2.0, 0.97, f)) * mix(0.74, 1.0, smoothstep3(0.0, 0.25, f)), s);
  }
  let x = w.x / 0.122 + hash21(vec2f(id.y, 3.0)) * 9.0; var i = floor(x); let f = x - i; var at = 0.5 + (hash21(vec2f(i, id.y + 11.0)) - 0.5) * 0.74; let i0 = i;
  if (f < at) { i -= 1.0; }
  id.x += i;
  var at1 = 1.5 + (hash21(vec2f(i0 + 1.0, id.y + 11.0)) - 0.5) * 0.74; if (f < at) { at1 = at; }
  let g = min(abs(f - at), abs(at1 - f)) * 0.122;
  joint = mix(0.94, mix(0.22, 1.0, smoothstep3(0.0012, 0.005 + px.x * 0.7, g)), 1.0 - smoothstep3(0.012, 0.05, px.x));
  let r = hash21(id + 5.0); var tone = (0.72 + 0.5 * r); if (r > 0.94) { tone *= 1.3; } else if (r < 0.07) { tone *= 0.72; }
  return Split(id, mix(1.0, tone, 1.0 - smoothstep3(0.06, 0.16, px.x)) * under, joint);
}
/* one side's grain of a rock: ax 0 looks along x, 1 down, 2 along z */
struct Side { c: vec3f, sf: vec4f, bump: vec3f }
fn rockSide(ax: u32, P: vec3f, d1: vec3f, d2: vec3f, turn: mat2x2f, size: f32, off: vec2f, lay: u32, bumpy: f32) -> Side {
  var a = P.xy; var g1 = d1.xy; var g2 = d2.xy;
  if (ax == 1u) { a = P.xz; g1 = d1.xz; g2 = d2.xz; } else if (ax == 0u) { a = P.zy; g1 = d1.zy; g2 = d2.zy; }
  let uv = turn * a / size + off; let u1 = turn * g1 / size; let u2 = turn * g2 / size;
  var c = alb(uv, lay, u1 * 0.7, u2 * 0.7).rgb; let sf = srf(uv, lay, u1 * 0.7, u2 * 0.7); var nt = (sf.rg * 2.0 - 1.0) * bumpy;
  let texel = sqrt(max(dot(u1, u1), dot(u2, u2))) * f32(textureDimensions(tAlbedo).x); let k = 1.0 - smoothstep3(0.35, 1.3, texel);
  if (k > 0.0) {
    let at5 = uv * 4.73 + 0.37; let c5 = alb(at5, lay, u1 * 3.6, u2 * 3.6).rgb; let m5 = albMean(lay);
    c *= mix(1.0, clamp((dot(c5, vec3f(0.333)) + 0.01) / (dot(m5, vec3f(0.333)) + 0.01), 0.5, 1.6), k * 0.75);
    nt += (srf(at5, lay, u1 * 3.6, u2 * 3.6).rg * 2.0 - 1.0) * bumpy * 0.7 * k;
  }
  nt = nt * turn;
  var bump = vec3f(nt, 0.0); if (ax == 1u) { bump = vec3f(nt.x, 0.0, nt.y); } else if (ax == 0u) { bump = vec3f(0.0, nt.y, nt.x); }
  return Side(c, sf, bump);
}

@fragment fn fs(v: VOut, @builtin(front_facing) front: bool) -> GOut {
  let vPos = v.world;
  let dp1 = dpdx(vPos); let dp2 = dpdy(vPos);
  let duv1 = dpdx(v.uv); let duv2 = dpdy(v.uv);
  let gn = normalize(v.normal);
  let dn1 = dpdx(gn); let dn2 = dpdy(gn);
  let layer = v.what.x; let flags = v.what.y;
  let vColor = v.color.rgb; let vAo = v.color.a; let vRough = v.extra.y;
  let V = normalize(F.camPos.xyz - vPos);
  let dist = distance(vPos, F.camPos.xyz);
  var Ng = gn;
  var s: Surf;
  s.metal = 0.0; s.thin = 0.0; s.ao = vAo; s.rough = 0.8; s.sun = 1.0; s.sky = 1.0; s.kind = KIND_SOLID;
  /* a face seen from behind is turned to the eye (mirrored instances wind the other way) */
  let back = front == (v.extra.x < 0.0);

  if ((flags & 1u) != 0u) {
    let t = textureSampleGrad(tFoliage, sRepeat, v.uv, layer, duv1 * 0.75, duv2 * 0.75);
    if (back && (flags & 4u) == 0u) { Ng = -Ng; }
    s.normal = Ng;
    s.albedo = t.rgb * vColor;
    s.rough = 0.72;
    s.thin = select(0.0, 0.75, (flags & 2u) != 0u);
    s.kind = KIND_LEAF;
    if ((flags & 128u) == 0u && (flags & 3u) == 1u) {
      /* herbs take the light as the sward round them does */
      s.albedo = mix(s.albedo, dot(s.albedo, vec3f(0.3, 0.6, 0.1)) * vec3f(1.10, 1.0, 0.80), 0.82); s.thin = 0.0; s.rough = 0.97; s.kind = KIND_SOLID;
      s.normal = normalize(mix(s.normal, vec3f(0.0, 1.0, 0.0), 0.3));
    } else {
      s.albedo = mix(s.albedo, dot(s.albedo, vec3f(0.3, 0.6, 0.1)) * vec3f(1.15, 0.97, 0.5), 0.85 * smoothstep3(1.2, 1.5, s.albedo.r / max(s.albedo.g, 1e-3)));
      s.normal = normalize(mix(s.normal, vec3f(0.0, 1.0, 0.0), 0.35));
    }
  } else if ((flags & 16u) != 0u) {
    if (back) { Ng = -Ng; }
    s.normal = Ng;
    s.albedo = pow(max(vColor, vec3f(0.0)), vec3f(2.2));
    s.rough = clamp(0.75 + vRough, 0.1, 1.0);
    s.thin = select(0.0, 0.7, (flags & 2u) != 0u);
    if ((flags & 8u) != 0u) { s.kind = KIND_GLOW; }
  } else {
    if (back) { Ng = -Ng; }
    let info = matInfo[layer];
    var uv = v.uv * info.x; let laid = (flags >> 6u) & 3u;
    let stone = layer == ${L('rock')}u; let worked = layer >= ${L('log')}u && layer <= ${L('endgrain')}u; let strawy = layer == ${L('thatch')}u; let split = layer == ${L('shingle')}u;
    var dry = laid == 1u && (worked || (layer >= ${L('daub_white')}u && layer <= ${L('plaster_ochre')}u));
    var side = Ng; let du1 = duv1 * info.x; let du2 = duv2 * info.x;
    if (stone) {
      let m = abs(Ng); let up = m.y > m.x && m.y > m.z; let ew = !up && m.x > m.z;
      side = select(select(vec3f(0.0, 0.0, 1.0), vec3f(1.0, 0.0, 0.0), ew), vec3f(0.0, 1.0, 0.0), up);
    }
    /* a tangent frame from screen derivatives: no stored tangents needed */
    let dp2p = cross(dp2, Ng); let dp1p = cross(Ng, dp1);
    var T = dp2p * du1.x + dp1p * du2.x; var B = dp2p * du1.y + dp1p * du2.y;
    let invmax = inverseSqrt(max(max(dot(T, T), dot(B, B)), 1e-20));
    T *= invmax; B *= invmax;
    let near = 1.0 - smoothstep3(9.0, 22.0, dist);
    if (near > 0.0 && !stone && !strawy) {
      let h = textureSampleLevel(tSurface, sRepeat, uv, layer, log2(max(length(du1), length(du2)) * f32(textureDimensions(tSurface).x) + 1.0)).a;
      let vt = vec3f(dot(V, T), dot(V, B), max(dot(V, Ng), 0.35));
      uv += vt.xy / vt.z * (h - 0.6) * 0.03 * info.z * near;
    }
    let grain = select(v.uv, v.uv.yx, layer == ${L('plank')}u || layer == ${L('plank_dark')}u);
    let pxw = max(length(dp1), length(dp2)); var knot = vec3f(0.0);
    if (worked && layer < ${L('endgrain')}u && pxw < 0.012) {
      knot = knotOf(grain, pxw);
      uv += select(vec2f(knot.z, 0.0), vec2f(0.0, knot.z), all(grain == v.uv)) * info.x;
    }
    var col = vec4f(1.0); var surf = vec4f(0.5, 0.5, 0.9, 0.5); var rows = vec3f(0.0);
    if (strawy) {
      let e = vec2f(dot(V, T), dot(V, B)) / max(dot(V, Ng), 0.30);
      let st = strawCoat(v.uv, duv1, duv2, e, 1.0 - smoothstep3(5.0, 13.0, dist));
      col = vec4f(st.c, 1.0); surf = st.sf;
      if ((laid & 1u) != 0u) {
        let r = strawRows(v.uv, vec2f(length(vec2f(duv1.x, duv2.x)), length(vec2f(duv1.y, duv2.y))));
        rows = r; col = vec4f(col.rgb * (1.0 + r.z) * (1.0 - 0.46 * r.x) * (1.0 + 0.14 * r.y), 1.0);
        surf.a *= 1.0 - 0.55 * r.x; surf.g = sat(surf.g + 0.16 * r.y - 0.10 * r.x);
      }
    } else {
      var k = 1.0; var joint = 1.0;
      if (split && laid > 0u) {
        let px = vec2f(length(vec2f(duv1.x, duv2.x)), length(vec2f(duv1.y, duv2.y)));
        let q = splitWood(v.uv, px, fract(dot(floor(vColor * 255.0 + 0.5), vec3f(0.137, 0.371, 0.713))) * 91.0, laid);
        k = q.tone; joint = q.joint; uv += vec2f(hash21(q.id + 2.3), hash21(q.id + 4.9)) * 7.0;
      }
      col = alb(uv, layer, du1 * 0.7, du2 * 0.7);
      surf = srf(uv, layer, du1 * 0.7, du2 * 0.7);
      col = vec4f(col.rgb * k * mix(0.45, 1.0, joint), col.a); surf.a *= mix(0.25, 1.0, joint);
    }
    /* the same knot never comes twice in a wall: the photograph is laid in two places */
    if (worked && layer < ${L('endgrain')}u) {
      let pick = smoothstep3(0.44, 0.56, vn3(vPos * 1.15 + 17.0));
      if (pick > 0.0) {
        let at2 = uv * vec2f(-1.0, 1.0) + vec2f(0.43, 0.31); let f1 = du1 * vec2f(-0.7, 0.7); let f2 = du2 * vec2f(-0.7, 0.7);
        var s2 = srf(at2, layer, f1, f2); s2.r = 1.0 - s2.r; col = mix(col, alb(at2, layer, f1, f2), pick); surf = mix(surf, s2, pick);
      }
    }
    if (worked || (split && laid == 0u)) {
      let far = smoothstep3(0.02, 0.06, max(length(dp1), length(dp2)));
      if (far > 0.0) { col = vec4f(mix(col.rgb, albMean(layer), far * 0.7), col.a); }
    }
    if (dry && worked) { col = vec4f(mix(albMean(layer), col.rgb, 0.60), col.a); }
    let lime = layer == ${L('plaster_white')}u || layer == ${L('plaster_ochre')}u || layer == ${L('daub_white')}u;
    if (lime) {
      let lod = log2(f32(textureDimensions(tAlbedo).x)); let ls = log2(f32(textureDimensions(tSurface).x));
      let wide = textureSampleLevel(tAlbedo, sRepeat, uv, layer, lod - 3.6).rgb; let mean = albMean(layer);
      col = vec4f(col.rgb * mix(vec3f(1.0), clamp(mean / max(wide, vec3f(0.01)), vec3f(0.5), vec3f(2.2)), 0.92), col.a);
      surf.a = sat(surf.a + (textureSampleLevel(tSurface, sRepeat, vec2f(0.5), layer, ls).a - textureSampleLevel(tSurface, sRepeat, uv, layer, ls - 3.6).a) * 0.92);
    }
    var nt = (surf.rg * 2.0 - 1.0) * info.z * select(1.0, 0.62, dry && worked);
    let texel = sqrt(max(dot(du1, du1), dot(du2, du2))) * f32(textureDimensions(tAlbedo).x);
    var fineK = 1.0 - smoothstep3(0.35, 1.3, texel); if (strawy) { fineK = 0.0; }
    if (fineK > 0.0) {
      let at5 = uv * 4.73 + 0.37; let c5 = alb(at5, layer, du1 * 3.6, du2 * 3.6).rgb; let mean5 = albMean(layer);
      col = vec4f(col.rgb * mix(1.0, clamp((dot(c5, vec3f(0.333)) + 0.01) / (dot(mean5, vec3f(0.333)) + 0.01), 0.55, 1.5), fineK * 0.6), col.a);
      nt += (srf(at5, layer, du1 * 3.6, du2 * 3.6).rg * 2.0 - 1.0) * info.z * 0.55 * fineK;
    }
    var N = normalize(T * nt.x + B * nt.y + Ng * sqrt(max(1.0 - dot(nt, nt), 0.1)));
    if (stone) {
      let m = abs(Ng);
      var a1 = 2u; if (side.y > 0.5) { a1 = 1u; } else if (side.x > 0.5) { a1 = 0u; }
      let rest = m * (1.0 - side);
      var a2 = 2u; if (rest.y >= rest.x && rest.y >= rest.z) { a2 = 1u; } else if (rest.x >= rest.z) { a2 = 0u; }
      let lead = dot(m, side) - max(rest.x, max(rest.y, rest.z));
      let own = dot(floor(vColor * 255.0 + 0.5), vec3f(0.137, 0.371, 0.713));
      let size = select(1.35, 0.8, laid > 0u);
      let off = select(fract(vec2f(own, own * 1.71)) * 3.0, f32(laid) * vec2f(0.37, 0.61), laid > 0u);
      var turn = mat2x2f(1.0, 0.0, 0.0, 1.0);
      if (laid == 1u) { turn = mat2x2f(0.96, 0.28, -0.28, 0.96); } else if (laid == 2u) { turn = mat2x2f(-0.34, 0.94, -0.94, -0.34); } else if (laid == 3u) { turn = mat2x2f(-0.77, -0.64, 0.64, -0.77); }
      var one = rockSide(a1, vPos, dp1, dp2, turn, size, off, layer, info.z);
      if (lead < 0.4) {
        let two = rockSide(a2, vPos, dp1, dp2, turn, size, off, layer, info.z);
        var k = 0.5 * (1.0 - smoothstep3(0.0, 0.4, lead)); k = sat(k + (two.sf.a - one.sf.a) * 1.6 * k * (1.0 - k) * 2.0);
        one.c = mix(one.c, two.c, k); one.sf = mix(one.sf, two.sf, k); one.bump = mix(one.bump, two.bump, k);
      }
      col = vec4f(one.c, 1.0); surf = one.sf; let b = one.bump - Ng * dot(one.bump, Ng); N = normalize(Ng + b);
    }
    s.normal = N;
    /* broad drifts of lighter, darker and warmer break the repeat of any texture */
    let broad = vn3(vPos * 0.37) * 0.6 + vn3(vPos * 0.093) * 0.4;
    let drift = mix(vec3f(0.94, 1.0, 1.04), vec3f(1.07, 1.0, 0.9), vn3(vPos * 0.19 + 7.0));
    var albedo = col.rgb * vColor * (0.8 + 0.4 * broad) * mix(vec3f(1.0), drift, 0.7);
    var rough = clamp(info.y + (surf.b - 0.9) * 0.8 + vRough, 0.08, 1.0);
    let light = dot(albedo, vec3f(0.3, 0.6, 0.1));
    if (layer == ${L('daub_white')}u) { albedo = mix(albedo, light * select(vec3f(1.075, 1.0, 0.865), vec3f(1.135, 0.968, 0.845), dry), 0.75); }
    if (layer == ${L('plaster_white')}u) { albedo = mix(albedo, light * select(vec3f(1.06, 1.0, 0.885), vec3f(1.115, 0.972, 0.865), dry), 0.6); }
    if (strawy) {
      let g = vColor.g * ${TONEG} / max(vColor.r, 1e-3); let moss = smoothstep3(0.885, 1.02, g); albedo = mix(albedo, light * vec3f(1.20, 1.0, 0.70), moss * 0.9);
      if (moss > 0.01) {
        let n = vn3(vPos * 7.0) * 0.45 + vn3(vPos * 23.0) * 0.35 + vn3(vPos * 71.0) * 0.2; let on = smoothstep3(0.0, 0.09, n - 0.72 + 0.42 * moss);
        albedo = mix(albedo, mix(vec3f(0.030, 0.034, 0.012), vec3f(0.088, 0.094, 0.034), n * n * 1.6), on * 0.88);
      }
    }
    if (split) { albedo = mix(albedo, light * mix(vec3f(1.28, 1.0, 0.66), vec3f(1.17, 1.0, 0.76), smoothstep3(0.35, 0.65, vn3(vPos * 0.9 + 3.0))), 0.8); }
    else if (worked && dry) { dryWood(&albedo, &rough, vPos, grain, vColor, surf.a, knot, pxw, smoothstep3(-0.10, -0.22, vRough)); }
    else if (worked) { timber(&albedo, &rough, vPos, grain, Ng, vColor, surf.a, vAo, knot, pxw, layer - ${L('log')}u); }
    if (strawy) {
      strawAge(&albedo, vPos, Ng);
      let along = dot(normalize(B), normalize(F.sunDir.xyz + V)); let fan = sqrt(max(1.0 - along * along, 0.0));
      albedo *= 1.0 + 0.22 * (pow(fan, 14.0) - 0.35) * smoothstep3(0.35, 0.75, surf.a) * smoothstep3(-0.1, 0.4, dot(Ng, F.sunDir.xyz));
    }
    if (strawy) { albedo *= vec3f(1.08, 1.0, 0.86); } else if (split) { albedo *= mix(vec3f(1.13, 1.0, 0.78), vec3f(1.0), smoothstep3(-0.25, 0.12, dot(Ng, F.sunDir.xyz))); }
    if (stone) {
      let a = vn3(vPos * 3.1 + 5.0); let g = vn3(vPos * 46.0); let r = 1.0 - abs(vn3(vPos * vec3f(4.3, 11.0, 4.3) + a * 2.2) * 2.0 - 1.0); let far = 1.0 - smoothstep3(10.0, 24.0, dist);
      let warm = smoothstep3(1.4, 1.6, vColor.r / max(vColor.b, 1e-3));
      albedo = mix(albedo, light * mix(select(vec3f(1.05, 1.0, 0.91), vec3f(1.1, 1.0, 0.83), laid > 0u), vec3f(1.40, 0.95, 0.60), warm), select(0.6, 0.75, laid > 0u)) * mix(0.6, 1.08, smoothstep3(0.2, 0.8, surf.a)) * (1.0 - 0.55 * smoothstep3(0.955, 0.99, r) * far);
      if (far > 0.01) {
        let li = lichenOf(vPos, side, g * 0.6 + a * 0.4, 0.16 + 0.3 * smoothstep3(0.4, 0.7, vn3(vPos * 0.8 + 3.0)));
        var k = li.w * far * smoothstep3(0.35, 0.8, vAo) * (0.55 + 0.45 * sat(Ng.y));
        if (laid > 0u) { k *= 0.42 * smoothstep3(0.25, 0.7, g * 0.5 + vn3(vPos * 17.0) * 0.5); }
        albedo = mix(albedo, li.rgb * (0.75 + 0.5 * g), k); rough = mix(rough, 0.97, k);
      }
      let mo = smoothstep3(0.52, 0.72, vn3(vPos * 1.7 + 41.0) * 0.34 + vn3(vPos * 9.0) * 0.26 + vn3(vPos * 23.0) * 0.2 + g * 0.2 + (0.5 - surf.a) * 0.4) * smoothstep3(0.15, 0.7, Ng.y);
      albedo = mix(albedo, mix(vec3f(0.03, 0.035, 0.015), vec3f(0.058, 0.062, 0.028), g * g), mo * 0.7);
    }
    if (laid == 1u && (layer == ${L('cloth')}u || layer == ${L('clay')}u || layer == ${L('wicker')}u || layer == ${L('hay')}u)) { albedo = mix(albedo, dot(albedo, vec3f(0.3, 0.6, 0.1)) * vec3f(1.42, 0.87, 0.50), 0.60); }
    if (dry && !worked) { albedo *= 0.80; dryClay(&albedo, vPos, Ng, smoothstep3(1.12, 1.55, vColor.r / max(vColor.b, 1e-3)), pxw); }
    else if (abs(Ng.y) < 0.6 && lime) {
      /* lime wash that has stood through winters: grey runs, blotches of older coats, and where the coat has come off, the rubble */
      let along = select(vPos.x, vPos.z, abs(Ng.x) > abs(Ng.z));
      let px = max(length(dp1), length(dp2));
      let run = mix(vn3(vec3f(along * 5.5, vPos.y * 0.42, 3.0)), 0.5, smoothstep3(0.05, 0.13, px)) * 0.6 + mix(vn3(vec3f(along * 15.0, vPos.y * 0.9, 9.0)), 0.5, smoothstep3(0.018, 0.05, px)) * 0.4;
      let damp = vn3(vec3f(along * 0.5, vPos.y * 0.7, 21.0)); let old = smoothstep3(0.42, 0.7, vn3(vPos * 0.62 + 31.0) * 0.72 + vn3(vPos * 2.6 + 5.0) * 0.28);
      let grime = mix(vec3f(0.62, 0.6, 0.53), vec3f(0.75, 0.73, 0.68), vn3(vPos * 1.3));
      albedo *= mix(vec3f(1.0), grime, smoothstep3(0.46, 0.78, run) * (0.25 + 0.75 * smoothstep3(0.3, 0.75, damp)) * 0.9);
      albedo *= mix(vec3f(1.0), vec3f(0.86, 0.84, 0.8), old) * vec3f(0.80, 0.79, 0.77);
      let hand = 1.0 - smoothstep3(0.0035, 0.011, px);
      if (hand > 0.0) {
        let tilt = vn3(vPos * 1.15 + 3.0); var q = vec2f(along * 0.82 + vPos.y * 0.57, vPos.y * 0.82 - along * 0.57); if (tilt > 0.5) { q = vec2f(along, vPos.y); }
        let press = smoothstep3(0.25, 0.7, vn3(vPos * 2.3 + 11.0)) * smoothstep3(0.0, 0.06, abs(tilt - 0.5));
        let s0 = vn3(vec3f(q.x * 3.6, q.y * 85.0, 2.0)) + 0.5 * vn3(vec3f(q.x * 7.0, q.y * 210.0, 4.0));
        let s1 = vn3(vec3f(q.x * 3.6, (q.y + 0.005) * 85.0, 2.0)) + 0.5 * vn3(vec3f(q.x * 7.0, (q.y + 0.005) * 210.0, 4.0));
        s.normal = normalize(s.normal + vec3f(0.0, s0 - s1, 0.0) * 0.26 * press * hand); albedo *= mix(1.0, 0.95 + 0.07 * s0, press * hand);
      }
      if (layer == ${L('daub_white')}u && laid == 2u) {
        /* a wall of field stones under two coats, hurt by its years */
        rough = 0.95; let D = sat((vRough + 0.46) / 0.92); let n = (vn3(vPos * 4.3 + 3.0) - 0.5) * 0.30 + (vn3(vPos * 12.0 + 9.0) - 0.5) * 0.17 + (vn3(vPos * 37.0) - 0.5) * 0.08; let d = D + n;
        let w = max(0.010, px * 2.0);
        let wash = smoothstep3(0.36 - w, 0.36 + w, d + (vn3(vPos * 70.0) - 0.5) * 0.05); let off = smoothstep3(0.50 - w, 0.50 + w, d); let bare = smoothstep3(0.72 - w, 0.72 + w, d);
        let at = vec2f(along, vPos.y); let grain2 = vn3(vPos * 150.0); let peb = vn3(vPos * 62.0 + 5.0);
        albedo *= mix(vec3f(1.0), vec3f(0.86, 0.815, 0.735) * (0.94 + 0.12 * peb), wash);
        var sand = mix(vec3f(0.100, 0.077, 0.053), vec3f(0.168, 0.134, 0.095), vn3(vPos * 2.1 + 7.0) * 0.6 + grain2 * 0.4) * (0.86 + 0.28 * peb);
        sand = mix(sand, vec3f(0.23, 0.20, 0.155), smoothstep3(0.74, 0.82, vn3(vPos * 88.0 + 2.0)) * 0.6);
        var H = -0.0035 * wash - 0.011 * off - 0.020 * bare + 0.0022 * off * (peb + grain2 * 0.6); var under = sand;
        if (bare > 0.0) {
          var g = at / vec2f(0.33, 0.205); g.y += 0.30 * sin(g.x * 0.9 + 1.0) * 0.5; g.x += 0.5 * (floor(g.y) % 2.0); let c0 = floor(g); var id = c0; var f1 = 9.0; var f2 = 9.0;
          for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
            let c = c0 + vec2f(f32(i), f32(j)); let o = vec2f(hash21(c + 3.7), hash21(c + 11.3)) * 0.62 + 0.19; let e = abs((c + o - g) * vec2f(1.0, 0.86));
            let ll = pow(pow(e.x, 2.6) + pow(e.y, 2.6), 1.0 / 2.6) * (0.86 + 0.28 * hash21(c + 5.1));
            if (ll < f1) { f2 = f1; f1 = ll; id = c; } else { f2 = min(f2, ll); }
          } }
          let gap = f2 - f1 + (vn3(vPos * 33.0) - 0.5) * 0.10; let face = smoothstep3(0.05, 0.17, gap); let who = hash21(id + 7.7); let hu = hash21(id + 1.9);
          let ru = at * 1.15 + vec2f(who, hu) * 3.0; let g1 = dp1.xy * 1.15; let g2 = dp2.xy * 1.15;
          let rk = alb(ru, ${L('rock')}u, g1, g2).rgb; let rl = dot(rk, vec3f(0.3, 0.6, 0.1)); let rs = srf(ru, ${L('rock')}u, g1, g2).a;
          let st = rl * mix(vec3f(1.08, 1.0, 0.88), vec3f(1.26, 0.98, 0.70), hu * hu) * mix(0.95, 1.65, who) * mix(0.7, 1.05, rs);
          under = mix(sand * 0.92, st, face); H += bare * (face * (0.013 + 0.008 * smoothstep3(0.15, 0.6, gap)) + (rs - 0.5) * 0.007 * face); s.ao = 1.0; surf.a = mix(surf.a, mix(0.22, 0.75, face), bare);
        }
        albedo = mix(albedo, mix(sand, under, bare), off);
        albedo *= 1.0 - 0.34 * off * (1.0 - smoothstep3(0.50, 0.56, d)) * (1.0 - bare) - 0.42 * bare * (1.0 - smoothstep3(0.72, 0.79, d));
        s.normal = normalize(s.normal + vec3f(0.0, clamp(H * 9.0, -0.3, 0.3) * off, 0.0));
      }
      if (layer == ${L('plaster_white')}u) {
        let mm = vn3(vPos * 0.55 + 71.0) * 0.6 + vn3(vPos * 1.9 + 13.0) * 0.27 + vn3(vPos * 7.0) * 0.1 + vn3(vPos * 31.0) * 0.03; let off = smoothstep3(0.684, 0.706, mm); let thin = smoothstep3(0.60, 0.69, mm);
        if (thin > 0.0) {
          let clay = mix(vec3f(0.115, 0.088, 0.060), vec3f(0.185, 0.150, 0.108), vn3(vPos * 5.0)) * (0.75 + 0.5 * vn3(vPos * vec3f(60.0, 22.0, 60.0))) * (0.6 + 0.8 * dot(col.rgb, vec3f(0.333)) / 0.4);
          albedo = mix(albedo * mix(vec3f(1.0), vec3f(0.82, 0.78, 0.7), thin * 0.7), clay, off);
          surf.a = mix(surf.a, 0.42, off * (1.0 - off) * 2.4);
        }
      }
    }
    if (layer == ${L('stone_rubble')}u && Ng.y > 0.1) {
      let m = vn3(vPos * 2.6) * 0.5 + vn3(vPos * 9.0 + 4.0) * 0.3 + vn3(vPos * 27.0) * 0.2 + (0.5 - surf.a) * 0.22;
      let k = smoothstep3(0.46, 0.62, m) * smoothstep3(0.1, 0.65, Ng.y);
      albedo = mix(albedo, mix(vec3f(0.05, 0.062, 0.018), vec3f(0.1, 0.105, 0.036), vn3(vPos * 40.0)), k * 0.82); rough = mix(rough, 0.97, k);
    }
    s.metal = info.w;
    if (laid == 1u && layer == ${L('iron')}u) {
      dry = true; let k = max(smoothstep3(0.07, 0.12, vRough), smoothstep3(0.98, 1.15, dot(vColor, vec3f(0.3, 0.6, 0.1))));
      s.metal = 0.0; albedo = mix(vec3f(0.052, 0.041, 0.031), vec3f(0.088, 0.080, 0.070), k) * (0.85 + 0.22 * vn3(vPos * 70.0) + 0.12 * vn3(vPos * 13.0)); rough = mix(0.66, 0.34, k);
    }
    s.thin = select(0.0, 0.6, (flags & 2u) != 0u);
    s.ao = vAo * mix(select(0.30, 0.72, dry), 1.0, smoothstep3(0.04, 0.58, surf.a));
    if (!dry && s.thin < 0.02) {
      s.ao = mix(1.0, s.ao, 0.4);
      let body = dot(albMean(layer) * vColor, vec3f(0.2126, 0.7152, 0.0722));
      albedo = albedo * clamp(pow(0.05 / max(body, 1e-4), 0.85), 1.0, 14.0) + vec3f(0.0072, 0.0060, 0.0048);
    }
    s.albedo = albedo; s.rough = rough;
    if (strawy) { s.rough = 1.0; s.normal = normalize(s.normal + V * 0.55 * smoothstep3(0.5, 0.0, dot(Ng, V)) * smoothstep3(-0.35, 0.05, Ng.y)); }
    if (strawy) { let dn = smoothstep3(0.35, -0.35, Ng.y); s.albedo = mix(s.albedo, dot(s.albedo, vec3f(0.3, 0.6, 0.1)) * mix(vec3f(1.30, 1.0, 0.60), vec3f(0.98, 1.0, 0.72), smoothstep3(-0.1, -0.7, Ng.y)) * 0.90, 0.82 * dn); }
    if (layer == ${L('endgrain')}u && Ng.y < -0.2 && Ng.y > -0.98) {
      let thin = smoothstep3(0.015, 0.06, max(length(dp1), length(dp2))); let h = normalize(Ng.xz);
      let roof = vec3f(h * -Ng.y, sqrt(max(1.0 - Ng.y * Ng.y, 0.0))).xzy; s.normal = normalize(mix(s.normal, roof, thin)); s.ao = mix(s.ao, 0.9, thin); s.albedo *= mix(1.0, 1.55, thin);
    }
  }
  /* where the slope turns faster than the picture's points can follow, the shine is laid out wider */
  let k = min(0.5 * (dot(dn1, dn1) + dot(dn2, dn2)), 0.18);
  let r2 = s.rough * s.rough; s.rough = sqrt(sqrt(min(r2 * r2 + k, 1.0)));
  /* wet things are darker and shinier where the rain reaches */
  if (F.sunDir.w > 0.0) { let open = sat(Ng.y * 0.7 + 0.3); let w = F.sunDir.w * open; s.albedo *= mix(1.0, 0.62, w); s.rough = mix(s.rough, 0.25, w * 0.8); }
  return writeSurface(s, v.cur, v.prev);
}`;
  };
})();
