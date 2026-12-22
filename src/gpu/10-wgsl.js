/* What every shader shares: the facts of one picture (Frame), the camera's arithmetic, noise, the wind,
   the G-buffer every surface writes, and the light's own terms. */
(() => {
  'use strict';
  const SK = window.SK;
  const G = SK.gpu;
  const W = (G.wgsl = {});

  /* ---------- the facts of one picture: one layout, written once, read by both sides ---------- */
  const FIELDS = [
    ['viewProj', 16], ['cleanViewProj', 16], ['prevViewProj', 16], ['invViewProj', 16], ['view', 16], ['proj', 16],
    ['camPos', 4],   /* xyz, time */
    ['camPrev', 4],  /* xyz, time of the picture before */
    ['camDir', 4],   /* xyz, near */
    ['sunDir', 4],   /* xyz, wetness */
    ['sunColor', 4], /* rgb on surfaces, exposure */
    ['wind', 4],     /* x z direction and strength, rain */
    ['res', 4],      /* width, height, 1/width, 1/height */
    ['jitter', 4],   /* x, y in pixels, frame index, tan of half the upright angle */
    ['ground', 4],   /* light thrown up by the land, haze */
    ['fog', 4],      /* density, base height, mist density, sun strength in air */
    ['fogColor', 4],
    ['mood', 4],     /* indoor, night (stars), dusk, gold */
    ['cascade', 64], /* four maps of the sun */
    ['splits', 4],   /* how far each map reaches */
    ['texel', 4],    /* metres a point of each map covers */
    ['vol', 4],      /* sky-light volume: x0, z0, cell, rise */
    ['volSize', 4],  /* cells x, z, up; 1 when it is there */
    ['lights', 4],   /* number of lamps, cloud shade, cloud time x, z */
  ];
  let at = 0; const offsets = {};
  for (const [n, size] of FIELDS) { offsets[n] = at; at += size; }
  G.FRAME_FLOATS = at; G.FRAME_AT = offsets;
  W.FRAME = 'struct Frame {\n' + FIELDS.map(([n, s]) => `  ${n}: ${s === 16 ? 'mat4x4f' : s === 64 ? 'array<mat4x4f, 4>' : 'vec4f'},`).join('\n') + '\n}\n';

  /* group 0 of every pipeline */
  W.GROUP0 = `${W.FRAME}
@group(0) @binding(0) var<uniform> F: Frame;
@group(0) @binding(1) var sRepeat: sampler;
@group(0) @binding(2) var sClamp: sampler;
@group(0) @binding(3) var sNear: sampler;
@group(0) @binding(4) var tNoise: texture_2d<f32>;
`;

  W.MATH = `
const PI = 3.14159265359;
const TAU = 6.28318530718;
fn sat(x: f32) -> f32 { return clamp(x, 0.0, 1.0); }
fn sat3(x: vec3f) -> vec3f { return clamp(x, vec3f(0.0), vec3f(1.0)); }
fn luma(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn pow2(x: f32) -> f32 { return x * x; }
fn pow5(x: f32) -> f32 { let y = x * x; return y * y * x; }
fn smoothstep3(a: f32, b: f32, x: f32) -> f32 { let t = sat((x - a) / (b - a)); return t * t * (3.0 - 2.0 * t); }
fn octEncode(n: vec3f) -> vec2f {
  let p = n.xz / (abs(n.x) + abs(n.y) + abs(n.z));
  let q = select(p, (1.0 - abs(p.yx)) * select(vec2f(-1.0), vec2f(1.0), p >= vec2f(0.0)), n.y < 0.0);
  return q * 0.5 + 0.5;
}
fn octDecode(e: vec2f) -> vec3f {
  let f = e * 2.0 - 1.0;
  var n = vec3f(f.x, 1.0 - abs(f.x) - abs(f.y), f.y);
  let t = sat(-n.y);
  n.x += select(t, -t, n.x >= 0.0);
  n.z += select(t, -t, n.z >= 0.0);
  return normalize(n);
}
fn hash11(p: f32) -> f32 { var q = fract(p * 0.1031); q *= q + 33.33; q *= q + q; return fract(q); }
fn hash21(p: vec2f) -> f32 { var q = fract(vec3f(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
fn hash31(p: vec3f) -> f32 { var q = fract(p * 0.1031); q += dot(q, q.zyx + 31.32); return fract((q.x + q.y) * q.z); }
/* interleaved gradient noise, turned with the frame so the temporal pass averages it out */
fn ign(p: vec2f, frame: f32) -> f32 { let q = p + 5.588238 * (frame % 64.0); return fract(52.9829189 * fract(dot(q, vec2f(0.06711056, 0.00583715)))); }
`;

  /* noise read from a sheet of dice (tNoise: two independent random channels, 256 square) */
  W.NOISE = `
fn vn3(p: vec3f) -> f32 {
  let j = floor(p.z); var k = p.z - j; k = k * k * (3.0 - 2.0 * k);
  let i = floor(p.xy); let f = p.xy - i;
  let uv = (i + f * f * (3.0 - 2.0 * f) + 0.5 + j * vec2f(37.0, 17.0)) / 256.0;
  return mix(textureSampleLevel(tNoise, sRepeat, uv, 0.0).r, textureSampleLevel(tNoise, sRepeat, uv + vec2f(37.0, 17.0) / 256.0, 0.0).r, k);
}
fn vn2(p: vec2f) -> f32 {
  let i = floor(p); let f = p - i;
  return textureSampleLevel(tNoise, sRepeat, (i + f * f * (3.0 - 2.0 * f) + 0.5) / 256.0, 0.0).g;
}
fn fbm2(p: vec2f) -> f32 { return vn2(p) * 0.55 + vn2(p * 2.13 + 7.7) * 0.29 + vn2(p * 4.37 + 3.1) * 0.16; }
`;

  /* the wind: the same for every growing thing, at any moment, so the picture before can be worked out too */
  W.WIND = `
fn gustAt(world: vec2f, t: f32) -> f32 {
  return 0.55 + 0.45 * sin(t * 0.55 + dot(world, vec2f(0.045, 0.031))) + 0.18 * sin(t * 1.27 + dot(world, vec2f(-0.11, 0.07)));
}
fn swayAt(world: vec3f, weight: f32, amp: f32, t: f32) -> vec3f {
  let phase = dot(world.xz, vec2f(0.21, 0.17));
  let gust = gustAt(world.xz, t);
  let bend = (sin(t * 1.6 + phase) * 0.45 + 0.75) * gust;
  let d = F.wind.xy * bend * weight * amp;
  return vec3f(d.x, 0.0, d.y);
}
fn flutterAt(world: vec3f, weight: f32, amp: f32, t: f32) -> vec3f {
  let gust = gustAt(world.xz, t);
  return vec3f(sin(t * 2.1 + world.z * 3.1), sin(t * 1.7 + world.x * 2.7), sin(t * 1.9 + world.y * 3.3)) * 0.0028 * weight * amp * (0.4 + gust);
}
`;

  /* what every surface writes. gA: albedo, ambient occlusion. gB: normal, light through, kind.
     gC: roughness, metal, own shade from the sun, how much sky (crowns, sward). gV: how it moved. */
  W.GBUFFER = `
const KIND_SOLID = 0.0;
const KIND_LEAF = 1.0;
const KIND_GRASS = 2.0;
const KIND_GLOW = 3.0;
struct GOut {
  @location(0) a: vec4f,
  @location(1) b: vec4f,
  @location(2) c: vec4f,
  @location(3) v: vec2f,
}
struct Surf {
  albedo: vec3f, ao: f32,
  normal: vec3f, thin: f32,
  rough: f32, metal: f32, sun: f32, sky: f32,
  kind: f32,
}
fn velocityOf(cur: vec4f, prev: vec4f) -> vec2f {
  return (cur.xy / max(cur.w, 1e-5) - prev.xy / max(prev.w, 1e-5)) * vec2f(0.5, -0.5);
}
fn writeSurface(s: Surf, cur: vec4f, prev: vec4f) -> GOut {
  var o: GOut;
  o.a = vec4f(sat3(s.albedo), sat(s.ao));
  o.b = vec4f(octEncode(s.normal), sat(s.thin), s.kind / 3.0);
  o.c = vec4f(sat(s.rough), sat(s.metal), sat(s.sun), sat(s.sky));
  o.v = velocityOf(cur, prev);
  return o;
}
`;

  W.BRDF = `
fn D_ggx(NoH: f32, a: f32) -> f32 { let a2 = a * a; let d = NoH * NoH * (a2 - 1.0) + 1.0; return a2 / (PI * d * d + 1e-7); }
fn V_smith(NoV: f32, NoL: f32, a: f32) -> f32 { let l = NoV * (NoL * (1.0 - a) + a); let v = NoL * (NoV * (1.0 - a) + a); return 0.5 / (l + v + 1e-5); }
fn F_schlick(VoH: f32, f0: vec3f) -> vec3f { return f0 + (1.0 - f0) * pow5(1.0 - VoH); }
/* what a rough surface gives back of the sky (split sum, fitted) */
fn envBRDF(f0: vec3f, rough: f32, NoV: f32) -> vec3f {
  let c0 = vec4f(-1.0, -0.0275, -0.572, 0.022); let c1 = vec4f(1.0, 0.0425, 1.04, -0.04);
  let r = rough * c0 + c1; let a004 = min(r.x * r.x, exp2(-9.28 * NoV)) * r.x + r.y;
  let ab = vec2f(-1.04, 1.04) * a004 + r.zw; return f0 * ab.x + ab.y;
}
`;

  /* where a point of the picture is in the world (depth is reversed: 1 near, 0 the sky) */
  W.UNPROJECT = `
fn worldAt(uv: vec2f, depth: f32) -> vec3f {
  let h = F.invViewProj * vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, depth, 1.0);
  return h.xyz / h.w;
}
fn rayAt(uv: vec2f) -> vec3f { return normalize(worldAt(uv, 0.5) - F.camPos.xyz); }
fn viewDistance(depth: f32) -> f32 { return F.camDir.w / max(depth, 1e-7); }
`;
})();
