/* The land's surface. A quadtree of patches over the height map, finer near the eye, each
   vertex sliding into the next coarser grid before its patch is swapped, so nothing pops or
   cracks. One shader lays photographed turf, earth, mud, leaf litter, moss, furrows, rock
   (read from the side on cliffs), the rutted ways and the river's bed, from the same maps
   the grass grows by. Beyond the map the hills go on to the horizon on a coarse ring. */
(() => {
  'use strict';
  const SK = window.SK;
  const CELLS = 32;
  const SIDE = 2048, GRAIN = 0.00125, SHEETS = 10, BUDGET = 190000;      /* points a side, metres a point on the finest, how many, points painted a frame */

  const VS_PATCH = (G) => `
layout(location = 0) in vec2 aGrid;
layout(location = 1) in vec4 aPatch;     /* x, z, metres a cell, how far this level reaches */
uniform mat4 uViewProj;
uniform vec3 uCamPos, uWind;
uniform float uSink, uTime;
${G.GLSL}
out vec3 vPos;
void main(){
  vec2 slope, xz = aPatch.xy + aGrid * aPatch.z;
  float y = g_height(xz, slope);
  float k = clamp((distance(uCamPos, vec3(xz.x, y, xz.y)) / aPatch.w - 0.72) / 0.22, 0.0, 1.0);
  vec2 odd = fract(aGrid * 0.5) * 2.0;
  xz -= odd * aPatch.z * k;
  y = g_height(xz, slope);
  vPos = vec3(xz.x, y - uSink, xz.y);
  gl_Position = uViewProj * vec4(vPos, 1.0);
${SK.LAYOUT.adit ? (() => { const a = SK.LAYOUT.adit, f = (v) => v.toFixed(5); return `  /* where the adit goes into the hill the surface is open: a point that is no number takes its faces with it */
  { vec2 h_ = xz - vec2(${f(a.x)}, ${f(a.z)}); h_ = vec2(h_.x * ${f(Math.cos(a.yaw))} - h_.y * ${f(Math.sin(a.yaw))}, h_.x * ${f(Math.sin(a.yaw))} + h_.y * ${f(Math.cos(a.yaw))}); if (aPatch.z < 0.7 && abs(h_.x) < 0.95 && h_.y < 4.25 && h_.y > 0.25) gl_Position = vec4(uintBitsToFloat(0x7FC00000u)); }`; })() : ''}
}`;

  /* The ground is painted once and then only looked at. Everything that makes earth, litter, turf
     and roads (some two hundred texture reads and noises a point) is worked out from above into a
     stack of square sheets round the walker, each twice as wide and half as fine as the one
     before: 2.5 mm a point at the feet, 64 cm at the edge of the map. They wrap round like a
     treadmill, so walking paints only the narrow strips that come into view */
  const fragment = (G) => `
uniform vec3 uSunDir, uWind; uniform vec2 uAt; uniform float uGrid, uFar;
const float uTime = 0.0;
struct SKSurface { vec3 P, N, Ng, albedo; float rough, metal, ao, thin; };
${/vec3 sk_summer\([\s\S]*?\n}\nvec3 sk_green\([\s\S]*?\n}/.exec(SK.GLSL_LIGHTING)[0]}
${G.GLSL}
uniform sampler2DArray uAlbedo, uSurface, uFloorA, uFloorB;
uniform vec4 uLayers;      /* grass, dirt, mud, pebbles */
uniform vec4 uSizes;
uniform vec4 uLayers2;     /* forest floor, soil, hay, rock */
uniform vec4 uSizes2;
${SK.GLSL_SCANS}
${SK.GLSL_DESK}
vec3 vPos;
layout(location = 0) out vec4 outA; layout(location = 1) out vec4 outB;
/* the maps, at the detail the pixel can hold */
vec4 t_map(vec2 xz, float l){ return texture(uGMap, vec3(g_uv(xz), l), -0.6); }

vec2 gDx, gDy;
float gPx;                 /* metres under one pixel */
float lum(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
/* a noise octave that fades to its mean before its grain falls under the pixel */
float fnoise(vec2 p, float cell){ float k = 1.0 - smoothstep(cell * 0.35, cell * 1.1, gPx); return k <= 0.0 ? 0.5 : mix(0.5, g_noise(p / cell), k); }

/* one photographed ground: colour, slope, roughness, height */
struct Tex { vec3 c; vec2 n; float r; float h; };
/* leaf over leaf: the light ones a little lighter, and night in the gaps between them, as the eye sees a floor it stands on */
vec3 g_crisp(vec3 c, float open){ float l = max(dot(c, vec3(0.3, 0.6, 0.1)), 1e-4); return c * pow(l / 0.1, 0.42) * 1.06 * mix(0.22, 1.12, open * open) * vec3(0.95, 1.0, 1.08); }
Tex layerAt(float L, vec2 uv, float size){
  vec3 at = vec3(uv / size, L);
  if (L > 99.0) { at.z -= 100.0; vec4 s = textureGrad(uFloorB, at, gDx / size, gDy / size), c = textureGrad(uFloorA, at, gDx / size, gDy / size); vec3 c_ = g_crisp(c.rgb, s.a); if (L < 102.5) c_ = mix(vec3(dot(c_, vec3(0.3, 0.6, 0.1))), c_, 0.66) * vec3(0.98, 1.0, 0.99); return Tex(c_, s.rg * 2.0 - 1.0, s.b, c.a); }
  vec4 s = textureGrad(uSurface, at, gDx / size, gDy / size), c = textureGrad(uAlbedo, at, gDx / size, gDy / size);
  return Tex(c.rgb * mix(1.0, s.a, 0.6), s.rg * 2.0 - 1.0, s.b, c.a);
}
/* two copies, every other one turned a quarter, traded by a slow noise: no repeat shows.
   Which way a copy is turned goes with its own number, so it looks the same whether it is
   fading in or fading out, and no edge appears where the noise passes a whole number */
Tex layerCopy(float L, vec2 uv, float size, float i){
  vec2 off = sin(vec2(3.0, 7.0) * i) * size;
  if (mod(i, 2.0) < 0.5) return layerAt(L, uv + off, size);
  vec3 at = vec3((uv.yx * vec2(1.0, -1.0) + off) / size, L);
  vec2 dx = vec2(gDx.y, -gDx.x) / size, dy = vec2(gDy.y, -gDy.x) / size;
  vec4 s, c; if (L > 99.0) { at.z -= 100.0; s = textureGrad(uFloorB, at, dx, dy); c = textureGrad(uFloorA, at, dx, dy); } else { s = textureGrad(uSurface, at, dx, dy); c = textureGrad(uAlbedo, at, dx, dy); }
  vec2 n = s.rg * 2.0 - 1.0;
  return Tex(L > 99.0 ? g_crisp(c.rgb, s.a) : c.rgb * mix(1.0, s.a, 0.6), vec2(-n.y, n.x), s.b, c.a);
}
Tex layerBroken(float L, vec2 uv, float size){
  float k = g_noise(uv * 0.55 / size * 1.9 + L * 7.1) * 6.0;
  float i = floor(k), f = fract(k);
  /* most of the ground lies well inside one copy: only the seams need both */
  if (f < 0.12) return layerCopy(L, uv, size, i);
  if (f > 0.88) return layerCopy(L, uv, size, i + 1.0);
  Tex a = layerCopy(L, uv, size, i), b = layerCopy(L, uv, size, i + 1.0);
  /* the taller grain of the two shows first, only part way through the trade */
  float w = smoothstep(0.3, 0.7, f + 0.5 * (b.h - a.h) * (1.0 - abs(2.0 * f - 1.0)));
  return Tex(mix(a.c, b.c, w), mix(a.n, b.n, w), mix(a.r, b.r, w), mix(a.h, b.h, w));
}

/* the one that stands higher shows, the other fills its hollows; k: how much is wanted of b */
Tex over(Tex a, Tex b, float k){
  float ha = a.h * 0.8 + 1.0 - k, hb = b.h * 0.8 + k, m = max(ha, hb) - 0.22; ha = max(ha - m, 0.0); hb = max(hb - m, 0.0); float w = hb / (ha + hb);
  return Tex(mix(a.c, b.c, w), mix(a.n, b.n, w), mix(a.r, b.r, w), mix(a.h, b.h, w));
}

/* small grit set into the earth (the bigger stones are real): coverage, dome slope, tone */
float grit(vec2 xz, float cell, float amount, out vec2 n, out float tone, out float cast_){
  n = vec2(0.0); tone = 0.5; cast_ = 0.0;
  float fade = 1.0 - smoothstep(cell * 0.16, cell * 0.5, gPx);
  if (fade <= 0.0) return 0.0;
  vec2 q = xz / cell;
  vec2 base = floor(q - 0.5);
  float cover = 0.0;
  vec2 sunDir = normalize(uSunDir.xz + vec2(1e-4));
  for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) {
    vec2 c = base + vec2(float(i), float(j));
    vec4 h = g_hash4(uvec2(ivec2(c) + 16384), 5u);
    if (h.x > amount) continue;
    vec2 centre = c + 0.28 + 0.44 * h.yz;
    vec4 h2 = g_hash4(uvec2(ivec2(c) + 16384), 9u);
    float r = mix(0.11, 0.34, h2.x * h2.x);
    float a = h2.y * 6.283;
    vec2 d = q - centre;
    vec2 e = vec2(cos(a) * d.x + sin(a) * d.y, (cos(a) * d.y - sin(a) * d.x) * mix(1.0, 1.7, h2.z));
    float dist = length(e) + (g_noise(q * 5.0 + h.w * 31.0) - 0.5) * r * 0.6;
    float m = 1.0 - smoothstep(r - gPx / cell - 0.02, r + gPx / cell, dist);
    if (m > cover) { cover = m; n = d / r * 0.8; tone = h2.w; }
    cast_ = max(cast_, (1.0 - smoothstep(r * 0.7, r * 1.25, length(d + sunDir * r * 0.65))) * (1.0 - m));
  }
  cast_ *= fade;
  return cover * fade;
}

/* fallen leaves, each one a photographed leaf, turned, tipped and casting its own small shadow */
float leafLayer(vec2 xz, float cell, float amount, uint salt, inout vec3 col, inout vec2 n){
  float fade = 1.0 - smoothstep(cell * 0.1, cell * 0.3, gPx);
  if (fade <= 0.0) return 0.0;
  vec2 q = xz / cell, base = floor(q - 0.5); float cover = 0.0;
  for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) {
    vec2 c = base + vec2(float(i), float(j)); vec4 h = g_hash4(uvec2(ivec2(c) + 16384), salt);
    if (h.x > amount) continue;
    vec4 h2 = g_hash4(uvec2(ivec2(c) + 16384), salt + 4u); float a = h.w * 6.283, L = mix(0.62, 1.05, h2.x), ca = cos(a), sa = sin(a); vec2 squash = vec2(1.0, mix(1.0, 1.5, h2.y));
    mat2 R = mat2(ca, -sa, sa, ca); vec2 d = q - (c + 0.3 + 0.4 * h.yz), e = R * d / L * squash, es = R * (d + normalize(uSunDir.xz + 1e-4) * 0.05) / L * squash;
    if (max(abs(es.x), abs(es.y)) > 0.56) continue;
    float id = floor(h2.w * 15.99); vec2 cellAt = vec2(mod(id, 4.0), floor(id / 4.0)); float lod = log2(max(gPx / (cell * L) * 256.0, 1.0));
    vec2 ui = (cellAt + clamp(e + 0.5, 0.02, 0.98)) / 4.0, us = (cellAt + clamp(es + 0.5, 0.02, 0.98)) / 4.0;
    col *= 1.0 - 0.5 * fade * smoothstep(0.2, 0.8, textureLod(uAlbedo, vec3(us, S_fallen), lod + 2.5).a);
    vec4 t = textureLod(uAlbedo, vec3(ui, S_fallen), lod); float m = smoothstep(0.35, 0.6, t.a) * step(max(abs(e.x), abs(e.y)), 0.5) * fade; if (m < 0.01) continue;
    vec2 ln = textureLod(uSurface, vec3(ui, S_fallen), lod).rg * 2.0 - 1.0;
    col = mix(col, t.rgb * mix(0.55, 1.15, h2.z), m); n = mix(n, ln * R * 1.2 + (h.yz - 0.5) * 0.8, m); cover = max(cover, m);
  }
  return cover;
}

/* wood sorrel and what creeps with it: close to the ground, three hearts to a stalk, each a little turned and one over the other, dark earth and dead leaves showing between. Where one leaflet is finer than a point of the
   screen its green stays, as a mean. The plants themselves (26b) stand up out of it */
void greenLayer(vec2 xz, float cell, float amount, uint salt, inout vec3 col, inout vec2 n){
  float fade = 1.0 - smoothstep(cell * 0.12, cell * 0.34, gPx); vec2 q = xz / cell, base = floor(q - 0.5); vec3 tint_ = mix(vec3(0.036, 0.064, 0.021), vec3(0.058, 0.090, 0.029), g_noise(xz * 3.1 + float(salt)));
  col = mix(col, tint_ * 0.72, amount * 0.62 * (1.0 - fade)); if (fade <= 0.0) return;
  for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) {
    vec2 c = base + vec2(float(i), float(j)); vec4 h = g_hash4(uvec2(ivec2(c) + 16384), salt); if (h.x > amount) continue;
    vec2 d = (q - (c + 0.5 + (h.yz - 0.5) * 0.66)) / (0.72 + 0.4 * fract(h.x * 91.0)); float r = length(d); if (r > 0.62) continue;
    float a = atan(d.y, d.x) / 2.0943951 + h.w, f = fract(a) - 0.5, t = f * 2.0943951; vec2 e = r * vec2(cos(t), sin(t)) - vec2(0.29, 0.0); float out_ = length(e * vec2(1.0, 0.94)) + 0.11 * smoothstep(0.10, 0.0, abs(e.y)) * smoothstep(0.02, 0.24, e.x);
    col *= 1.0 - 0.45 * fade * smoothstep(0.36, 0.22, out_); float m = smoothstep(0.27, 0.235, out_) * fade; if (m < 0.01) continue;
    float rib = smoothstep(0.035, 0.0, abs(e.y)), side_ = e.y > 0.0 ? 1.0 : -1.0, way_ = (floor(a) + 0.5 - h.w) * 2.0943951;
    col = mix(col, tint_ * (0.82 + 0.5 * fract(h.y * 37.0 + floor(a) * 0.37)) * (1.0 + 0.18 * side_) * (1.0 - 0.25 * rib), m); n = mix(n, vec2(-sin(way_), cos(way_)) * side_ * 0.42 + (h.zw - 0.5) * 0.5, m);
  }
}
/* dead twigs of every thickness strewn over it, each a thin round rod with its shadow */
float stickLayer(vec2 xz, float cell, float amount, uint salt, inout vec3 col, inout vec2 n){
  float fade = 1.0 - smoothstep(0.003, 0.011, gPx); if (fade <= 0.0) return 0.0;
  vec2 q = xz / cell, base = floor(q - 0.5); float cover = 0.0;
  for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) {
    vec2 c = base + vec2(float(i), float(j)); vec4 h = g_hash4(uvec2(ivec2(c) + 16384), salt); if (h.x > amount) continue;
    vec4 h2 = g_hash4(uvec2(ivec2(c) + 16384), salt + 4u); float a = h.w * 6.283, L = mix(0.2, 0.48, h2.x), W = mix(0.0016, 0.0052, h2.y * h2.y) / cell;
    vec2 d = q - (c + 0.35 + 0.3 * h.yz), along = vec2(cos(a), sin(a)); float u = dot(d, along), v = dot(d, vec2(-along.y, along.x)) + (u * u * (h2.z - 0.5) * 1.2 + sin(u * 23.0 + h2.w * 40.0) * 0.006);
    W *= 1.0 - 0.6 * smoothstep(-L, L, u); float soft = gPx / cell * 0.8, in_ = step(abs(u), L);
    vec2 s_ = normalize(uSunDir.xz + 1e-4); float vs = v + dot(s_, vec2(-along.y, along.x)) * (W * 1.3 + 0.004);
    col *= 1.0 - 0.55 * fade * in_ * (1.0 - smoothstep(W * 0.8, W * 1.9 + soft, abs(vs)));
    float m = (1.0 - smoothstep(W - soft * 0.5, W + soft, abs(v))) * in_ * fade * min(1.0, W / max(soft, 1e-5) * 1.6); if (m < 0.01) continue;
    vec3 tone = mix(vec3(0.052, 0.042, 0.033), vec3(0.16, 0.142, 0.118), h2.w * h2.w) * (0.75 + 0.5 * g_noise(xz * 90.0));
    col = mix(col, tone, m); n = mix(n, vec2(-along.y, along.x) * clamp(v / max(W, 1e-5), -1.0, 1.0) * 0.9, m); cover = max(cover, m);
  }
  return cover;
}

/* the crazed crust of mud that has dried: how deep in a crack, and the slope at its lips */
float cracks(vec2 xz, float cell, out vec2 n){
  n = vec2(0.0);
  vec2 q = xz / cell + (vec2(g_noise(xz * 19.0), g_noise(xz * 19.0 + 31.0)) - 0.5) * 0.45;
  vec2 i = floor(q);
  float f1 = 9.0, f2 = 9.0; vec2 d1 = vec2(0.0), d2 = vec2(0.0);
  for (int b = -1; b <= 1; b++) for (int a = -1; a <= 1; a++) {
    vec2 c = i + vec2(float(a), float(b));
    vec4 h = g_hash4(uvec2(ivec2(c) + 16384), 23u);
    vec2 d = q - (c + 0.15 + 0.7 * h.xy);
    float l = dot(d, d);
    if (l < f1) { f2 = f1; d2 = d1; f1 = l; d1 = d; } else if (l < f2) { f2 = l; d2 = d; }
  }
  float gap = sqrt(f2) - sqrt(f1);
  float w = 0.045 + gPx / cell;
  float k = 1.0 - smoothstep(w * 0.35, w, gap);
  n = normalize(d2 - d1 + 1e-5) * (smoothstep(w * 2.6, w, gap) - k);
  return k * (1.0 - smoothstep(cell * 0.12, cell * 0.4, gPx));
}

void main(){
  vec2 xz = (gl_FragCoord.xy + uAt) * uGrid, sl0; vPos = vec3(xz.x, g_height(xz, sl0), xz.y);
  vec3 Ng = vec3(t_map(xz, 5.0).rg * 2.0 - 1.0, 0.0);
  Ng = vec3(Ng.x, sqrt(max(0.02, 1.0 - dot(Ng.xy, Ng.xy))), Ng.y);
  float lip_ = 0.0, landUp = Ng.y, root_ = 0.0, floorShade = 0.0; vec2 acrossRoot = vec2(1.0, 0.0);
  { vec4 f0 = g_fine(xz);
    root_ = clamp(-f0.b, 0.0, 1.0);
    if (f0.a > 0.0) { float e = 0.05; vec2 fs = vec2(g_fine(xz + vec2(e, 0.0)).r - g_fine(xz - vec2(e, 0.0)).r, g_fine(xz + vec2(0.0, e)).r - g_fine(xz - vec2(0.0, e)).r) / (2.0 * e);
      lip_ = smoothstep(0.35, 0.95, length(fs)) * (1.0 - smoothstep(20.0, 27.0, distance(xz, uGWat.zw))); acrossRoot = fs / max(length(fs), 1e-3);
      Ng = normalize(Ng - vec3(fs.x, 0.0, fs.y) * Ng.y); } }
  gDx = vec2(uGrid * 0.8, 0.0); gDy = vec2(0.0, uGrid * 0.8); gPx = uGrid;
  float dist = uFar;      /* how far off this sheet is looked at from */
  vec4 A = t_map(xz, 0.0), B = t_map(xz, 1.0), C = t_map(xz, 2.0), E4 = t_map(xz, 4.0);
  float soil = B.r, litter = B.g, mossy = B.b, rocky = B.a;
  float tall = C.g, thick = C.r;
  float water = A.a * 4.0 - 1.0;
  vec4 M3 = t_map(xz, 3.0);
  GMeadow m = GMeadow(M3.rgb * M3.rgb, M3.a, E4.r, E4.g);

  /* the way, worked out first: under bare earth the turf need not be painted at all */
  float edge, crown;
  float grassy = g_pathGrass(xz, A, edge, crown);
  float bare = (1.0 - grassy) * (1.0 - smoothstep(0.1, 0.5, soil));
  float margin = 1.0 - smoothstep(0.0, 0.5, edge + (g_noise(xz * 8.3) - 0.5) * 0.42);
  { float sown_ = 1.0 - smoothstep(0.1, 0.5, soil); margin *= sown_; lip_ *= sown_; }      /* the plough goes right up to the way: no sod, no lip there */

  /* ---------- turf: the photograph's own colour, only nudged by the meadow's drifts ---------- */
  vec3 albedo = vec3(0.1, 0.09, 0.045);
  vec2 slope = vec2(0.0);
  float rough = 0.92, height = 0.5, thin = 0.06;
  vec3 darkSoil = vec3(0.075, 0.056, 0.034);
  const vec3 roadEarth = vec3(0.182, 0.147, 0.110);
  /* far off under closed grass only the sward is seen (see below): nothing here is painted */
  bool plain = dist > 78.0 && thick * (1.0 - bare) * (1.0 - smoothstep(0.3, 0.8, rocky)) > 0.72 && litter < 0.2 && soil < 0.02;
  if (plain) albedo = m.tone * 0.75;
  if (bare < 0.985 && !plain) {
    Tex gr = layerBroken(uLayers.x, xz, uSizes.x);
    vec3 tint = mix(vec3(1.0), clamp(m.tone / vec3(0.080, 0.112, 0.031), vec3(0.6), vec3(1.8)), 0.22);
    albedo = gr.c * tint;
    /* where the sward stands, what shows between the blades is more grass, not bare field:
       the same greens, keeping the photograph's grain */
    float sward = smoothstep(0.2, 0.75, thick) * (0.55 + 0.45 * smoothstep(0.1, 0.55, tall));
    float grain_ = clamp(dot(gr.c, vec3(0.3, 0.6, 0.1)) / 0.1, 0.3, 2.1);
    /* tiny leaves and shadows between them, so no stretch of it reads as smooth paint */
    float fleck = g_noise(xz * 38.0) * 0.6 + g_noise(xz * 91.0 + 7.0) * 0.4;
    float fine_ = mix(0.5 + fleck, 1.0, smoothstep(0.004, 0.02, gPx));
    albedo = mix(albedo, m.tone * (0.1 + 0.55 * grain_) * fine_, sward * 0.72);
    slope = gr.n * 1.05;
    /* seen from further off: fresher and older patches, so it never reads as a mown lawn */
    albedo *= mix(1.0, 0.8 + 0.42 * g_noise(xz * 0.85 + 23.0), sward);
    albedo = mix(albedo, vec3(0.118, 0.102, 0.052) * (0.5 + 0.5 * grain_), smoothstep(0.58, 0.82, g_noise(xz * 0.5 + 3.0) * 0.75 + g_noise(xz * 2.1) * 0.25) * 0.42 * sward);
    /* the last two spans beside a way are trodden and dusted: the earth shows between the tufts, the
       tufts themselves are dark at the root. Never a smear of green paint */
    float lip = (1.0 - smoothstep(0.1, 1.5, edge + (g_noise(xz * 2.7 + 5.0) - 0.5) * 0.9)) * (1.0 - smoothstep(0.3, 0.6, tall));
    if (lip > 0.01) {
      float tuft = smoothstep(0.4, 0.62, g_noise(xz * 9.0) * 0.4 + g_noise(xz * 24.0 + 3.0) * 0.3 + gr.h * 0.45 - lip * 0.14);
      vec3 dust = roadEarth * (0.42 + 0.5 * grain_) * (0.7 + 0.6 * g_noise(xz * 3.3));
      albedo = mix(albedo, mix(dust, albedo * 0.62, tuft), min(lip * 1.3, 1.0));
    }
    rough = max(gr.r, 0.8); height = gr.h;
    /* dark soil and last year's thatch in the thin places */
    float soilAsk = g_noise(xz * 2.3 + 9.0) * 0.65 + g_noise(xz * 7.1) * 0.35;
    float thinned = 1.0 - smoothstep(0.2, 0.75, thick);
    if (soilAsk > 0.42 || thinned > 0.01 || margin > 0.01) {
      Tex md = layerBroken(uLayers.z, xz, uSizes.z);
      float bareSoil = max(smoothstep(0.62, 0.86, soilAsk + (md.h - gr.h) * 0.35) * (1.0 - 0.7 * sward), thinned);
      darkSoil = mix(md.c * vec3(0.84, 0.78, 0.68), roadEarth * (0.35 + 0.5 * md.h), 0.65 * (1.0 - smoothstep(0.2, 1.8, edge)));
      albedo = mix(albedo, darkSoil, bareSoil * 0.8);
      slope = mix(slope, md.n, bareSoil * 0.8);
    }
    float strawAsk = g_noise(xz * 1.45 + 41.0) * 0.62 + g_noise(xz * 5.3 + 7.0) * 0.38 + m.dry * 0.28 - 0.06;
    if (strawAsk > 0.3) {
      Tex hy = layerBroken(uLayers2.z, mat2(0.8, 0.6, -0.6, 0.8) * xz, uSizes2.z * 0.7);
      float thatch = smoothstep(0.42, 0.74, strawAsk + (hy.h - height) * 0.45);
      albedo = mix(albedo, hy.c * vec3(0.9, 0.88, 0.78), thatch * 0.62 * (1.0 - 0.6 * sward));
      slope = mix(slope, hy.n, thatch * 0.6);
      height = mix(height, hy.h, thatch * 0.6);
    }
  }

  /* ---------- fallen leaves and the floor under the trees ---------- */
  if (litter > 0.01) {
    vec2 fxz = xz; int wood_ = int(g_Cn(xz).a * 7.97);
    float n1 = g_noise(xz * 0.55 + 31.0), n2_ = g_noise(xz * 1.9 + 71.0), n3 = g_noise(xz * 7.0 + 5.0), n4 = g_noise(xz * 0.23 + 11.0);
    /* four photographed floors, trading places as a wood's floor does: a carpet of last autumn's leaves,
       one grown through with moss, bare dark earth where feet, boar or water opened it, and green.
       Each lies over the next by its own height, so leaves end at leaves and earth fills between */
    Tex ff = layerBroken(S_needleleaf, fxz, Z_needleleaf);
    float life_ = g_W(xz).w, wildest = clamp(n4 * 0.6 + n1 * 0.4, 0.0, 1.0) - 0.12 * (1.0 - life_) * (wood_ == 7 ? 0.3 : 1.0);      /* moss and green where light comes down, dead leaves under the closed roof */
    ff = over(ff, layerBroken(S_mossfloor, fxz + 3.7, Z_mossfloor), smoothstep(0.40, 0.58, wildest + (n2_ - 0.5) * 0.3));
    float humus = (0.6 + 0.3 * (1.0 - life_)) * smoothstep(0.62 - 0.10 * (1.0 - life_), 0.80 - 0.08 * (1.0 - life_), n1 * 0.5 + n2_ * 0.35 + n3 * 0.15);
    if (humus > 0.01) { Tex hm = layerBroken(S_crumb, fxz, Z_crumb); hm.c = lum(hm.c) * vec3(0.92, 0.80, 0.63); ff = over(ff, hm, humus * 0.95); }      /* black-brown mould; the photograph was of red loam and lay in the sun like brick */
    float red = wood_ == 7 ? smoothstep(0.2, 0.5, n4 * 0.5 + n2_ * 0.3 + 0.25) : wood_ == 3 ? smoothstep(0.46, 0.62, n4 * 0.6 + n1 * 0.4) * 0.9 : 0.0;
    float k = smoothstep(0.24, 0.62, litter + (ff.h - height) * 0.55 + (n3 - 0.5) * 0.4);
    vec3 leaves = ff.c * mix(0.82, 1.14, g_noise(xz * 0.31 + 3.0));
    /* under spruce: needles, rust going to grey */
    leaves = mix(leaves, lum(leaves) * mix(vec3(1.2, 0.95, 0.7), vec3(1.06, 0.98, 0.85), n3) * 0.95, red * 0.22);
    leaves = mix(leaves, lum(leaves) * mix(vec3(0.70, 0.60, 0.46), vec3(0.80, 0.60, 0.39), smoothstep(0.35, 0.7, n2_ * 0.6 + n3 * 0.4)), 0.82 * (1.0 - red));      /* last year's beech leaves are copper brown; the photograph had gone grey with age and in the sun the floor stood pale */
    vec2 ln = ff.n * 2.1; leaves *= mix(0.66, 1.22, smoothstep(0.25, 0.72, ff.h));      /* a leaf on top catches the light, the earth between lies deep */
    if (red > 0.05 && gPx < 0.006) {
      /* needles: a felt of fine straight lines lying every way */
      float felt = 0.0; for (int i = 0; i < 3; i++) { float t = g_noise(xz * 2.7 + float(i) * 31.0) * 6.28 + float(i) * 1.05; vec2 q = mat2(cos(t), sin(t), -sin(t), cos(t)) * xz; felt = max(felt, smoothstep(0.62, 0.85, g_noise(vec2(q.x * 26.0, q.y * 420.0) + float(i) * 9.0))); }
      leaves *= mix(1.0, 0.8 + 0.55 * felt, 0.5 * red * (1.0 - smoothstep(0.0015, 0.006, gPx)));
    }
    if (dist < 24.0) {
      float lots = smoothstep(0.25, 0.8, litter) * (0.4 + 0.6 * smoothstep(0.3, 0.6, g_noise(xz * 0.9 + 43.0))) * (1.0 - 0.85 * red) * (1.0 - 0.4 * humus);
      vec3 lc = leaves; leafLayer(fxz, 0.06, lots * 0.35, 61u, lc, ln); stickLayer(fxz + 3.1, 0.31, 0.5 * lots + 0.16, 109u, lc, ln); leafLayer(fxz.yx + 7.3, 0.074, lots * 0.3, 73u, lc, ln); stickLayer(fxz.yx + 13.7, 0.52, 0.42, 127u, lc, ln);
      leaves = mix(leaves, lc, 1.0 - smoothstep(17.0, 24.0, dist));
    }
    /* the green of the shade: sorrel, ivy, mercury, seedlings creeping together into drifts with a torn rim. Under the closest roof a little, most where some light comes down; under spruces less */
    { float rim_ = n2_ * 0.42 + n1 * 0.34 + n4 * 0.12 + n3 * 0.12, drift_ = smoothstep(0.47, 0.60, rim_ + 0.10 * smoothstep(0.02, 0.35, life_)) * (1.0 - 0.45 * red) * smoothstep(0.3, 0.75, litter) * K_greenFloor;
      if (drift_ > 0.02) { greenLayer(fxz, 0.062, drift_ * 0.80, 211u, leaves, ln); greenLayer(fxz.yx + 5.1, 0.047, drift_ * 0.62, 223u, leaves, ln); } }
    /* damp hollows darken it, and shine a little */
    float dampF = smoothstep(0.62, 0.82, n4 * 0.5 + n1 * 0.3 + (0.5 - ff.h) * 0.25 + 0.06);
    leaves *= 1.0 - 0.36 * dampF;
    /* where single leaves are finer than a pixel, heaps and hollows of them still tell light from dark */
    { float far_ = smoothstep(12.0, 45.0, dist); leaves *= mix(1.0, (0.62 + 0.76 * n2_) * (0.74 + 0.52 * n3), 0.75 * far_); ln += vec2(n2_ - n4, n3 - n1) * 0.35 * far_; }
    albedo = mix(albedo, leaves, k);
    slope = mix(slope, ln, k); rough = mix(rough, mix(mix(0.95, 0.74, smoothstep(0.4, 0.75, ff.h)), 0.55, dampF), k); height = mix(height, ff.h, k); thin *= 1.0 - k; floorShade *= k;
  }

  /* ---------- moss ---------- */
  if (mossy > 0.02 && !plain) {
    float k = smoothstep(0.34, 0.56, mossy * 0.82 + (g_noise(xz * 2.3 + 13.0) - 0.5) * 0.5 + (g_noise(xz * 7.1) - 0.5) * 0.4 + (g_noise(xz * 23.0) - 0.5) * 0.24 + (height - 0.5) * 0.4);
    if (k > 0.003) {
      Tex pile = layerBroken(S_moss, xz.yx * vec2(-1.0, 1.0), Z_moss * 0.8);
      float grain = clamp(lum(pile.c) / 0.072, 0.35, 2.0), near_ = 1.0 - smoothstep(0.0025, 0.009, gPx), b2 = g_noise(xz * 6.3 + 29.0);
      vec3 mossCol = mix(pile.c, mix(vec3(0.026, 0.045, 0.014), vec3(0.060, 0.098, 0.032), b2) * grain, 0.55); vec2 tn = pile.n * 1.1;
      if (near_ > 0.0) { float e = 0.004, t0 = g_noise(xz * 74.0) * 0.6 + g_noise(xz * 171.0 + 5.0) * 0.4; mossCol *= mix(1.0, 0.6 + 0.8 * smoothstep(0.22, 0.75, t0), near_); }
      /* leaves and needles come to lie on it: it is never a clean carpet */
      if (litter > 0.15) { vec3 fallen = albedo; float one = leafLayer(xz + 11.3, 0.15, 0.42 * smoothstep(0.15, 0.5, litter), 97u, mossCol, tn); }
      albedo = mix(albedo, mossCol, k * 0.9);
      slope = mix(slope, tn, k); rough = mix(rough, 0.96, k); height = mix(height, mix(0.6, pile.h, 0.5), k); thin = mix(thin, 0.1, k);
    }
  }

  /* ---------- roots: bark worn smooth on top, moss and leaves gathered against them ---------- */
  if (root_ > 0.01) {
    Tex bk = layerAt(S_bark_brown, xz, 0.8);
    /* grey, furrowed along its length */
    float furrow = g_noise(vec2(dot(xz, acrossRoot) * 95.0, dot(xz, vec2(-acrossRoot.y, acrossRoot.x)) * 9.0)) * 0.65 + g_noise(xz * 31.0) * 0.35;
    vec3 rind = mix(vec3(0.034, 0.03, 0.026), vec3(0.118, 0.108, 0.094), smoothstep(0.25, 0.75, furrow * 0.7 + clamp(lum(bk.c) * 8.0, 0.0, 1.0) * 0.3));
    rind *= 0.8 + 0.4 * g_noise(xz * 5.0);
    float green = smoothstep(0.42, 0.66, g_noise(xz * 2.1 + 41.0) * 0.6 + g_noise(xz * 9.0) * 0.4);
    rind = mix(rind, mix(vec3(0.03, 0.042, 0.012), vec3(0.075, 0.085, 0.022), g_noise(xz * 37.0)), green * 0.75);
    float k = smoothstep(0.34, 0.6, root_ + (0.5 - height) * 0.25 + (g_noise(xz * 19.0) - 0.5) * 0.22);
    /* earth and leaves lie dark against its flanks */
    float flank = smoothstep(0.06, 0.3, root_) * (1.0 - k); albedo *= 1.0 - 0.5 * flank;
    albedo = mix(albedo, rind, k); slope = mix(slope, bk.n * 0.6 + acrossRoot * (furrow - 0.5) * 0.9, k); rough = mix(rough, 0.9, k); height = mix(height, 0.75, k); thin *= 1.0 - k; floorShade *= 1.0 - k;
  }

  /* ---------- close up ---------- */
  /* a photograph a metre and a half wide runs out of detail at one's feet. Its own grain, five
     times finer and turned, carries on from there: only light and dark and slope, no colour */
  if (gPx < 0.006) {
    float near_ = (1.0 - smoothstep(0.0018, 0.006, gPx)) * (1.0 - bare * 0.0), L = litter > 0.45 ? uLayers2.x : uLayers.y, size = (litter > 0.45 ? uSizes2.x : uSizes.y) * 0.21;
    Tex f5 = layerAt(L, mat2(0.8, 0.6, -0.6, 0.8) * xz, size);
    float mean = lum(textureLod(uAlbedo, vec3(0.5, 0.5, L), 9.0).rgb);
    albedo *= mix(1.0, clamp(lum(f5.c) / max(mean, 0.01), 0.45, 1.7), near_ * 0.55); slope += f5.n * 0.55 * near_;
  }

  /* ---------- the garden's beds ---------- */
  if (soil > 0.005) {
    Tex so = layerBroken(uLayers2.y, xz, uSizes2.y * 0.7);
    vec3 earth = so.c * (0.88 + 0.3 * g_noise(xz * 5.0)) * mix(vec3(1.0), vec3(1.28, 1.24, 1.16), smoothstep(0.45, 0.75, g_noise(xz * 0.23 + 3.0)));
    if (m.dry < 0.9) earth = mix(earth, vec3(0.088, 0.062, 0.041) * clamp(lum(so.c) / 0.11, 0.4, 1.8), 1.0 - smoothstep(0.75, 0.9, m.dry));
    float ac_, tl_ = g_tilled(xz, ac_); if (tl_ > 0.01) { float p_ = mix(0.52, g_slice(ac_), 1.0 - smoothstep(0.05, 0.15, gPx)), l_ = clamp(lum(so.c) / 0.11, 0.4, 1.8); earth = mix(earth, mix(vec3(0.052, 0.036, 0.023), vec3(0.098, 0.074, 0.05), smoothstep(0.3, 0.85, p_ * 0.38 + g_noise(xz * 3.1 + 13.0) * 0.34 + g_noise(xz * 0.21 + 5.0) * 0.32)) * l_ * mix(0.8, 1.0, smoothstep(0.0, 0.45, p_)), tl_);
      if (gPx < 0.15) { float a1, a2, e_ = max(0.05, gPx); g_tilled(xz + vec2(e_, 0.0), a1); g_tilled(xz - vec2(e_, 0.0), a2); float sx = g_slice(a1) - g_slice(a2); g_tilled(xz + vec2(0.0, e_), a1); g_tilled(xz - vec2(0.0, e_), a2); so.n += vec2(sx, g_slice(a1) - g_slice(a2)) / (2.0 * e_) * -0.055 * tl_; } }
    float k = smoothstep(0.03, 0.2, soil + (so.h - 0.5) * 0.1);      /* bare as soon as no tuft stands there any more */
    /* where the corn was cut the field is gold with stalks and spilt straw, earth only between */
    float reaped = smoothstep(0.86, 0.98, m.dry) * smoothstep(0.25, 0.4, soil) * (1.0 - smoothstep(0.56, 0.62, soil));
    /* the thin rim of a ploughed strip is no stubble */
    if (reaped > 0.01) reaped *= 1.0 - smoothstep(0.54, 0.62, max(max(g_B(xz + vec2(1.6, 0.0)).r, g_B(xz - vec2(1.6, 0.0)).r), max(g_B(xz + vec2(0.0, 1.6)).r, g_B(xz - vec2(0.0, 1.6)).r)));
    if (reaped > 0.01) {
      /* spilt straw, photographed: two layers across each other, the upper one only in drifts */
      Tex h1 = layerBroken(uLayers2.z, mat2(0.8, 0.6, -0.6, 0.8) * xz, uSizes2.z * 0.4), h2 = layerBroken(uLayers2.z, mat2(0.34, -0.94, 0.94, 0.34) * xz, uSizes2.z * 0.58);
      float up = smoothstep(0.35, 0.65, g_noise(xz * 1.1 + 9.0) * 0.6 + (h2.h - h1.h) * 0.6 + 0.2); vec3 c_ = mix(h1.c, h2.c, up); float hh = mix(h1.h, h2.h, up);
      float lies = reaped * smoothstep(0.1, 0.42, hh * 0.55 + 0.45 * (g_noise(xz * 2.3) * 0.5 + g_noise(xz * 9.0) * 0.5)) * mix(0.9, 1.0, smoothstep(12.0, 50.0, dist));
      earth = mix(earth * vec3(0.74, 0.69, 0.60), pow(clamp(dot(c_, vec3(0.3, 0.6, 0.1)) / 0.16, 0.12, 2.6), 1.9) * vec3(0.25, 0.205, 0.132) * (0.6 + 0.8 * smoothstep(0.3, 0.75, hh)) * (0.8 + 0.4 * g_noise(xz * 0.6 + 17.0)), lies * mix(0.80, 0.92, smoothstep(30.0, 90.0, dist)));
      so.n = mix(so.n, mix(h1.n, h2.n, up) * 2.0, lies); so.h = mix(so.h, hh, lies); k = max(k, reaped);
    }
    albedo = mix(albedo, earth, k);
    slope = mix(slope, so.n * 1.3, k);
    rough = mix(rough, so.r, k); height = mix(height, so.h, k); thin *= 1.0 - k;
  }

  /* ---------- rock breaking through ---------- */
  if (rocky > 0.01) {
    Tex rk;
    if (Ng.y < 0.84) {
      /* a cliff is read from the side, in beds that dip a little */
      vec3 w = pow(abs(Ng), vec3(4.0)); w /= w.x + w.y + w.z;
      float L = uLayers2.w, Z = uSizes2.w * 0.9;
      vec2 ux = vec2(vPos.z, vPos.y + vPos.z * 0.12), uz = vec2(vPos.x, vPos.y - vPos.x * 0.09);
      vec3 ax = vec3(ux / Z, L), az = vec3(uz / Z, L), ay = vec3(xz / Z, L);
      vec4 sx = texture(uSurface, ax), sz = texture(uSurface, az), sy = texture(uSurface, ay);
      rk = Tex(texture(uAlbedo, ax).rgb * w.x + texture(uAlbedo, az).rgb * w.z + texture(uAlbedo, ay).rgb * w.y, (sx.rg * w.x + sz.rg * w.z + sy.rg * w.y) * 2.0 - 1.0, sx.b * w.x + sz.b * w.z + sy.b * w.y, sx.a * w.x + sz.a * w.z + sy.a * w.y);
      float beds = g_noise(vec2(vPos.y * 1.7 + g_noise(xz * 0.4) * 2.4, (vPos.x + vPos.z) * 0.07));
      rk.c *= 0.72 + 0.6 * beds;
      rk.c *= mix(vec3(1.0), vec3(0.5, 0.52, 0.5), smoothstep(0.55, 0.8, g_noise(vec2((vPos.x - vPos.z) * 0.9, vPos.y * 0.13)) ) * 0.6);
    } else rk = over(layerBroken(S_face, xz, Z_face * 0.6), layerBroken(S_lichen, xz + 1.9, Z_lichen * 0.7), smoothstep(0.35, 0.65, g_noise(xz * 0.7 + 13.0)));
    float k = smoothstep(0.52, 0.8, rocky + (rk.h - 0.5) * 0.9 + (g_noise(xz * 2.9) - 0.5) * 0.6) * 0.85;
    k = max(k, 0.9 * smoothstep(0.86, 0.74, landUp) * smoothstep(0.28, 0.5, rocky));      /* where no blade can stand no green may show */
    vec3 stone = rk.c * (0.7 + 0.35 * g_noise(xz * 7.0));
    stone = mix(stone, vec3(0.062, 0.066, 0.026), smoothstep(0.62, 0.84, g_noise(xz * 4.4 + 61.0)) * 0.5 * smoothstep(0.7, 0.9, landUp));
    albedo = mix(albedo, stone, k); slope = mix(slope, rk.n * 1.4, k); rough = mix(rough, rk.r, k); height = mix(height, rk.h, k); thin *= 1.0 - k;
  }

  /* ---------- a bank the water has cut: earth read from the side, in layers, with stones in it ---------- */
  { float cut = smoothstep(0.88, 0.7, landUp + (g_noise(xz * 1.3 + 17.0) - 0.5) * 0.12) * (1.0 - smoothstep(0.35, 0.7, rocky)) * smoothstep(60.0, 40.0, dist);
    if (cut > 0.01) {
      vec3 w = abs(Ng); w.y *= 0.5; w = pow(w, vec3(5.0)); w /= w.x + w.y + w.z;
      float L = uLayers.z, Z = uSizes.z * 0.6;
      vec3 ax = vec3(vPos.zy / Z, L), az = vec3(vPos.xy / Z, L), ay = vec3(xz / Z, L);
      vec4 sx = texture(uSurface, ax), sz = texture(uSurface, az), sy = texture(uSurface, ay);
      vec3 c = texture(uAlbedo, ax).rgb * w.x + texture(uAlbedo, az).rgb * w.z + texture(uAlbedo, ay).rgb * w.y;
      float layers = g_noise(vec2(vPos.y * 5.0 + g_noise(xz * 0.7) * 2.0, (vPos.x + vPos.z) * 0.3)), side_ = abs(Ng.x) > abs(Ng.z) ? vPos.z : vPos.x;
      float peb = smoothstep(0.7, 0.78, g_noise(vec2(side_, vPos.y * 1.5) * 11.0 + 5.0)) * smoothstep(0.35, 0.6, layers);
      c = mix(c, roadEarth * clamp(lum(c) / 0.09, 0.35, 1.9), 0.7) * vec3(0.84, 0.80, 0.74) * (0.6 + 0.6 * layers); c = mix(c, vec3(0.2, 0.185, 0.16) * (0.7 + 0.6 * g_noise(vec2(side_, vPos.y) * 60.0)), peb * 0.8);
      float roots = smoothstep(0.68, 0.8, g_noise(vec2(side_ * 26.0 + g_noise(vPos.xy * 4.0) * 5.0, vPos.y * 3.0)));
      c = mix(c, vec3(0.16, 0.125, 0.075), roots * 0.45);
      albedo = mix(albedo, c, cut); slope = mix(slope, (sx.rg * w.x + sz.rg * w.z + sy.rg * w.y) * 1.3 - 0.65, cut);
      /* the foot of it drinks from the river: darker, and it shines a little */
      float soak_ = 1.0 - smoothstep(0.05, 1.5, g_A(xz).a * 4.0 - 1.0 + (layers - 0.5) * 0.7); albedo *= 1.0 - 0.52 * soak_ * cut; rough = mix(rough, mix(0.95, 0.62, soak_), cut); thin *= 1.0 - cut;
    } }

  /* ---------- the trodden way: path, yard, doorstep ---------- */
  float puddle = 0.0, onPath = 0.0, clodShade = 0.0; vec2 way_ = vec2(1.0, 0.0);
  if (bare > 0.002 || margin > 0.002) {
    float d = A.r * 6.0, hw = max(A.g * 4.0, 0.3), town = g_town(xz);
    vec4 fineG = g_fine(xz);
    vec4 tr_ = hw > 0.55 ? g_tracks(xz, d, hw) : vec4(0.0); float painted = tr_.x * mix(0.4, 1.0, smoothstep(0.90, 1.08, hw)) * mix(1.0, 0.65, g_core(xz));
    float groove = mix(painted, fineG.g, fineG.a), print_ = max(fineG.b, 0.0);
    vec2 pxz = xz;
    Tex dt = layerBroken(S_road, pxz, Z_road); { float w = smoothstep(0.3, 0.68, g_noise(xz * 0.37 + 5.0) * 0.6 + g_noise(xz * 1.9 + 61.0) * 0.4 + 0.12 * town); dt = over(dt, layerBroken(S_dust, pxz + 5.3, Z_dust), w);
      float gv = smoothstep(0.6, 0.8, g_noise(xz * 0.43 + 37.0) * 0.7 + g_noise(xz * 2.7) * 0.3) * (1.0 - town); if (gv > 0.01) dt = over(dt, layerBroken(S_gravel, pxz, Z_gravel), gv * 0.8); }
    vec2 way = vec2(g_A(xz + vec2(0.15, 0.0)).r - g_A(xz - vec2(0.15, 0.0)).r, g_A(xz + vec2(0.0, 0.15)).r - g_A(xz - vec2(0.0, 0.15)).r);
    way = way / max(length(way), 1e-4); way_ = way;
    /* one earth for the whole valley: the same dusty grey-tan on the road, under the grass beside
       it and in the yards. It changes by what has happened to it, not by blots of other colours */
    float broad_ = g_noise(xz * 0.21 + 91.0), mid_ = g_noise(xz * 0.83 + 23.0) * 0.6 + g_noise(xz * 2.3 + 2.0) * 0.4, grain = lum(dt.c) / 0.15;
    vec3 earth = mix(dt.c, roadEarth * grain, 0.35) * mix(0.9, 1.12, smoothstep(0.3, 0.7, broad_)) * (0.88 + 0.24 * mid_);
    earth *= 0.86 + 0.26 * smoothstep(0.18, 0.86, dt.h);
    float packed = mix(0.25, 0.7, town) * (1.0 - 0.5 * smoothstep(0.7, 1.05, d / hw));
    vec2 eslope = dt.n * 1.7 * (1.0 - 0.45 * packed);
    float eheight = dt.h, erough = 0.94;
    /* loose stuff lies in drifts, thrown aside by the wheels */
    float drift = smoothstep(0.46, 0.76, g_noise(xz * 1.35 + 87.0) * 0.7 + g_noise(xz * 4.7 + 5.0) * 0.3 + smoothstep(0.45, 1.05, d / hw) * 0.24 - groove * 0.3);
    /* the floor of a rut is pressed smooth and a shade darker, its loose stones thrown out. Its sides
       are real ground (21a); farther off than that reaches, light and dark sides are drawn in soft */
    float fresh = groove, away_ = 1.0 - fineG.a;
    earth = mix(earth, vec3(dot(earth, vec3(0.3, 0.6, 0.1))) * vec3(1.03, 1.0, 0.965) * 0.92, painted * 0.8); earth *= mix(vec3(1.0), vec3(0.80, 0.70, 0.57), tr_.y * 0.7 * smoothstep(0.90, 1.08, hw)); eheight -= groove * 0.25;
    if (away_ > 0.01 && hw > 0.75) { float off = g_rutOff(xz, d, hw); eslope += way * clamp(off / 0.16, -1.0, 1.0) * exp(-off * off / 0.09) * -0.2 * away_ * painted * smoothstep(0.35, 0.8, bare); }
    /* the crown of the track is pressed smooth */
    float rw = hw * 0.5, track = exp(-(d - rw) * (d - rw) / 0.05) * (1.0 - smoothstep(hw - 0.05, hw + 0.2, d));
    /* dust drawn out along the way by hooves and hems */
    earth *= 1.0 + (g_noise(vec2(d * 26.0 + g_noise(xz * 1.1) * 4.0, g_noise(xz * 0.83 + 7.0) * 9.0)) - 0.5) * 0.2 * (1.0 - smoothstep(hw * 0.8, hw, d));
    /* stones: most sit in the earth with only their worn backs out, dusted with what lies round
       them; four sizes, grit to fist */
    vec2 n; float tone, cs;
    float loose = (1.0 - 0.5 * packed) * (0.55 + 0.9 * smoothstep(0.35, 0.7, g_noise(xz * 2.1 + 61.0))) * (1.0 + 1.1 * drift) * (1.0 - 0.7 * fresh);
    vec2 skew = (vec2(g_noise(pxz * 41.0), g_noise(pxz * 41.0 + 19.0)) - 0.5) * 0.02;
    for (int i = 0; i < 4; i++) {
      float cell = i == 0 ? 0.024 : i == 1 ? 0.058 : i == 2 ? 0.15 : 0.33, share = i == 0 ? 0.08 : i == 1 ? 0.09 : i == 2 ? 0.1 : 0.07 * (1.0 - 0.6 * town);
      float g = grit(pxz + skew * (1.0 + float(i)) + float(i) * 7.3, cell, share * loose, n, tone, cs); if (g <= 0.0 && cs <= 0.0) continue;
      earth *= 1.0 - cs * (i < 2 ? 0.34 : 0.5);
      vec3 stone = mix(vec3(0.15, 0.137, 0.118), vec3(0.3, 0.277, 0.243), tone) * (0.78 + 0.44 * fnoise(xz, 0.013));
      float flat_ = dot(n, n) * 1.5;
      earth = mix(earth, mix(stone, earth * 1.04, i < 2 ? 0.35 : 0.3 + 0.3 * fnoise(xz + 5.0, 0.03)), g * 0.92);
      eslope = mix(eslope, n * clamp(flat_, 0.12, 1.0) * (i < 2 ? 0.8 : 1.15) + (vec2(fnoise(xz, 0.017), fnoise(xz + 3.0, 0.017)) - 0.5) * 0.35, g);
      eheight = mix(eheight, 0.9, g); erough = mix(erough, 0.82, g);
    }
    /* chopped straw trodden in */
    float lie = floor(g_noise(xz * 5.0 + 4.0) * 9.0) * 2.39996;
    vec2 sq = mat2(cos(lie), sin(lie), -sin(lie), cos(lie)) * xz;
    float straw = smoothstep(0.72, 0.88, g_noise(vec2(sq.x * 17.0, sq.y * 190.0))) * smoothstep(0.52, 0.72, g_noise(xz * 2.7 + 33.0)) * (1.0 - smoothstep(0.002, 0.007, gPx));
    earth = mix(earth, vec3(0.3, 0.245, 0.14), straw * 0.55 * (0.3 + 0.7 * town));
    /* damp stays only in the bottom of a rut or a print, and by the water */
    float low = groove * (0.75 + 0.5 * fnoise(xz + 3.0, 0.05)) + print_ * 0.3;
    float damp = smoothstep(0.62, 0.8, g_noise(xz * 0.55 + 41.0) * 0.8 + g_noise(xz * 2.9) * 0.2) * smoothstep(0.25, 0.75, low);
    damp = max(damp, smoothstep(0.55, 0.05, water)) * (1.0 - 0.4 * town);
    earth = mix(earth, earth * vec3(0.7, 0.67, 0.63), damp);
    erough = mix(erough, 0.68, damp); eslope *= 1.0 - damp * 0.2;
    earth *= 1.0 - print_ * 0.1;
    /* where it has baked dry the skin has cracked */
    float crust = 0.6 * smoothstep(0.71, 0.84, g_noise(xz * 1.25 + 111.0) * 0.8 + g_noise(xz * 4.0) * 0.2) * (1.0 - smoothstep(0.12, 0.42, damp)) * (1.0 - drift) * (1.0 - groove);
    if (crust > 0.01 && gPx < 0.022) {
      vec2 cn; float cr = cracks(pxz, 0.075, cn);
      earth *= 1.0 - cr * crust * 0.28;
      eslope += cn * crust * 0.45;
      eheight -= cr * crust * 0.3;
    }
    /* a little water left standing where a rut is deepest, its rim crisp against the mud */
    float pool = g_noise(xz * 0.62 + 77.0) * 0.8 + g_noise(xz * 2.4 + 5.0) * 0.2 - (eheight - 0.5) * 0.1 + (fnoise(xz, 0.04) - 0.5) * 0.05;
    puddle = smoothstep(0.765, 0.782, pool) * smoothstep(0.45, 0.6, groove) * smoothstep(0.55, 0.9, bare);
    earth *= 1.0 - 0.42 * smoothstep(0.7, 0.765, pool) * smoothstep(0.25, 0.5, groove);
    /* the verge: the same earth with torn grass, rootlets and dust on it. No dark seam */
    Tex vg = layerBroken(S_verge, xz, Z_verge); vec3 verge = mix(vg.c * 0.8, m.tone * 0.8, smoothstep(0.4, 0.75, fnoise(xz + 5.0, 0.035)) * 0.4);
    verge = mix(verge, vec3(0.25, 0.205, 0.115), straw * 0.5);
    albedo = mix(albedo, verge, margin * 0.85 * (1.0 - bare));
    slope = mix(slope, eslope * 0.7, margin * 0.5 * (1.0 - bare));
    /* no seam: stones and clods stand out of the turf, grass roots reach into the dust */
    float k = smoothstep(0.14, 0.86, bare + (eheight - height) * 0.6 + (fnoise(xz + 9.0, 0.03) - 0.5) * 0.5 * (1.0 - bare) * bare * 4.0);
    k *= step(0.003, bare);
    float islet = smoothstep(0.42, 0.86, fnoise(xz + 71.0, 0.05) * 0.6 + fnoise(xz + 11.0, 0.014) * 0.4) * max(crown, smoothstep(0.55, 0.9, g_noise(xz * 3.1 + 171.0)) * (1.0 - track) * 0.6);
    earth = mix(earth, mix(roadEarth * 0.62, m.tone * 0.8, 0.4) * (0.6 + 0.8 * fnoise(xz + 3.0, 0.012)), islet * 0.55);
    /* a footpath through a wood: last year's leaves lie on it, trodden into the earth down the middle, loose and deep along
       the sides, and they drift together in its hollows */
    float foot_ = (1.0 - smoothstep(0.70, 1.05, hw + (g_noise(xz * 2.9 + 47.0) - 0.5) * 0.45)) * (1.0 - town) * (1.0 - smoothstep(0.02, 0.30, soil + (g_noise(xz * 3.7 + 19.0) - 0.5) * 0.12)) * (soil > 0.4 ? 0.0 : smoothstep(0.1, 0.35, max(litter, max(max(g_B(xz + vec2(1.9, 0.0)).g, g_B(xz - vec2(1.9, 0.0)).g), max(g_B(xz + vec2(0.0, 1.9)).g, g_B(xz - vec2(0.0, 1.9)).g)))));      /* leaves lie only where trees stand: a buttercup drift is no wood */
    if (foot_ > 0.01) {
      Tex lf = layerBroken(S_needleleaf, xz * mat2(0.6, 0.8, -0.8, 0.6), Z_needleleaf), cr_ = layerBroken(S_crumb, xz, Z_crumb);
      float bed = g_noise(xz * 0.7 + 17.0) * 0.45 + g_noise(xz * 2.3 + 29.0) * 0.35 + g_noise(xz * 7.0) * 0.2, side_ = smoothstep(0.25, 1.0, d / hw);
      Tex own = Tex(earth, eslope, erough, eheight); own = over(own, Tex(lum(cr_.c) * vec3(1.02, 0.90, 0.72), cr_.n * 1.4, cr_.r, cr_.h), 0.62 * foot_); own = over(own, Tex(lf.c, lf.n * 1.4, lf.r, lf.h), foot_ * smoothstep(0.50, 0.66, bed + 0.26 * side_ - 0.04));
      earth = own.c; eslope = own.n; erough = own.r; eheight = own.h;
    }
    earth *= mix(1.0, 0.86, smoothstep(40.0, 170.0, dist));
    /* loam: the photographs had been dried out to grey dust. On KCD2's roads in the sun the mean stands at 34 to 48 degrees and a quarter to a third of full colour */
    { float l_ = lum(earth); earth = max(vec3(l_) + (earth - l_) * mix(1.9, 0.75, foot_), 0.0) * vec3(1.025, 0.995, 0.97); }
    albedo = mix(albedo, earth, k);
    slope = mix(slope, eslope, k);
    rough = mix(rough, erough, k); height = mix(height, eheight, k); thin *= 1.0 - k;
    puddle *= k;
    onPath = k;
    /* the cut face of the sod: dark crumbling earth with pale roots hanging in it */
    float face_ = lip_ * smoothstep(0.75, 0.25, abs(edge - 0.03)) * (1.0 - puddle);
    if (face_ > 0.01) {
      float roots = smoothstep(0.66, 0.84, g_noise(vec2(dot(xz, vec2(way_.y, -way_.x)) * 60.0, vPos.y * 9.0))) * (1.0 - smoothstep(0.003, 0.012, gPx));
      vec3 cut_ = mix(roadEarth * (0.60 + 0.34 * fnoise(xz + 1.7, 0.021)), vec3(0.2, 0.155, 0.09), roots * 0.5);
      albedo = mix(albedo, cut_, face_ * 0.85); rough = mix(rough, 0.95, face_); thin *= 1.0 - face_;
    }
  }

  /* ---------- a cut bank: earth laid open ---------- */
  /* seen from the side, so its grain runs along the face: dark loam under the turf, paler and
     stonier below, crumbling ledges, roots hanging out of the sod */
  float wall_ = smoothstep(0.87, 0.7, Ng.y) * max(smoothstep(3.2, 1.6, edge), smoothstep(9.0, 6.0, water)) * smoothstep(-0.5, 0.0, edge) * (1.0 - smoothstep(0.35, 0.7, rocky)) * (dist < 160.0 ? 1.0 : 0.0);
  if (wall_ > 0.01) {
    vec2 dn = normalize(Ng.xz + 1e-5), al = vec2(dn.y, -dn.x); vec2 q = vec2(dot(xz, al), vPos.y * 1.15 + dot(xz, dn) * 0.35);
    vec2 keepX = gDx, keepY = gDy; gDx = vec2(dot(keepX, al), dFdx(vPos.y)); gDy = vec2(dot(keepY, al), dFdy(vPos.y));
    Tex we = layerAt(uLayers.y, q + vec2(g_noise(xz * 0.7) * 0.2, 0.0), uSizes.y * 0.82); gDx = keepX; gDy = keepY;
    vec2 gs_; float top_ = g_height(xz - dn * 0.9, gs_) - vPos.y;      /* how far below the turf */
    float ledge = g_noise(vec2(q.x * 1.6, q.y * 11.0)) * 0.6 + g_noise(vec2(q.x * 5.0, q.y * 31.0)) * 0.4, clod = fnoise(q, 0.035), loam = smoothstep(0.34, 0.05, top_ + (clod - 0.5) * 0.16);
    vec3 e_ = roadEarth * mix(vec3(0.8, 0.77, 0.72), vec3(0.4, 0.37, 0.33), loam) * (0.5 + 0.6 * clamp(lum(we.c) / 0.11, 0.4, 1.7)) * (0.62 + 0.5 * ledge + 0.3 * (clod - 0.5));
    float st_ = smoothstep(0.66, 0.72, fnoise(q * vec2(1.0, 1.5) + 3.0, 0.11) + 0.12 * (1.0 - loam) - 0.06); e_ = mix(e_, vec3(0.2, 0.185, 0.16) * (0.6 + 0.6 * fnoise(q, 0.016)), st_ * 0.75);
    float root_ = smoothstep(0.7, 0.8, g_noise(vec2(q.x * 46.0 + sin(q.y * 14.0) * 1.3, q.y * 4.0))) * smoothstep(0.5, 0.1, top_) * (1.0 - smoothstep(0.003, 0.012, gPx)); e_ = mix(e_, vec3(0.17, 0.125, 0.075), root_ * 0.8);
    float hang = smoothstep(0.1, 0.02, top_ - 0.05 * g_noise(vec2(q.x * 17.0, 3.0)) - 0.12 * smoothstep(0.55, 0.8, g_noise(vec2(q.x * 33.0, 9.0)))); e_ = mix(e_, m.tone * (0.35 + 0.8 * fnoise(vec2(q.x * 3.0, q.y * 0.6), 0.02)), hang * 0.85);
    albedo = mix(albedo, e_, wall_); rough = mix(rough, 0.95, wall_); thin *= 1.0 - wall_;
    slope = mix(slope, al * (we.n.x * 1.1 + (clod - 0.5) * 0.8) - dn * (we.n.y * 0.9 + (ledge - 0.5) * 1.5), wall_); height = mix(height, 0.35 + 0.65 * ledge, wall_);
  }

  /* ---------- the pond's shore and bed, the brook's gravel ---------- */
  float wet = 0.0;
  if (water < 0.45) {
    float wob = (g_noise(xz * 3.6) - 0.5) * 0.16 + (g_noise(xz * 11.0) - 0.5) * 0.07;
    float shore = 1.0 - smoothstep(0.02, 0.34, water + wob);
    Tex mu = layerBroken(uLayers.z, xz, uSizes.z * 0.6);
    float k = smoothstep(0.2, 0.8, shore + (mu.h - 0.5) * 0.5);
    albedo = mix(albedo, mu.c * 0.9, k); slope = mix(slope, mu.n, k); rough = mix(rough, 0.55, k); thin *= 1.0 - k;
    float bed = 1.0 - smoothstep(-0.24, 0.04, water + wob);
    if (bed > 0.003) {
      Tex pb = layerBroken(uLayers.w, xz, uSizes.w * 0.6);
      /* gravel in ragged drifts: two grains of noise, the second turned, so no square shows */
      vec2 xr = mat2(0.8, 0.6, -0.6, 0.8) * xz;
      float stones = smoothstep(0.38, 0.66, g_noise(xz * 1.7 + 11.0) * 0.55 + g_noise(xr * 3.9 + 3.0) * 0.3 + g_noise(xr * 9.3) * 0.15);
      vec3 floor_ = mix(mu.c * vec3(0.4, 0.42, 0.3), pb.c * vec3(0.52, 0.49, 0.4), stones * 0.85);
      /* water weed in soft mats, and fine dark silt settling where it lies deepest */
      float weed = smoothstep(0.52, 0.78, g_noise(xr * 2.3 + 51.0) * 0.62 + g_noise(xz * 7.1 + 9.0) * 0.38);
      floor_ = mix(floor_, vec3(0.026, 0.044, 0.011) * (0.6 + 0.8 * pb.h), weed * 0.6);
      floor_ = mix(floor_, vec3(0.034, 0.032, 0.017) * (0.7 + 0.6 * mu.h), smoothstep(0.3, 1.5, -water + wob * 2.0) * 0.55);
      albedo = mix(albedo, floor_, bed); slope = mix(slope, mix(mu.n, pb.n * 1.3, stones), bed); height = mix(height, pb.h, bed);
    }
    wet = 1.0 - smoothstep(0.03, 0.26, water + wob);
  }
  /* under water nothing shines of itself: the water's own face makes every reflection */
  float sunk = water < 0.45 ? 1.0 - smoothstep(-0.1, 0.02, water) : 0.0;

  /* water darkens what it soaks, and shines on it */
  albedo *= 1.0 - wet * 0.38;
  rough = mix(mix(rough, 0.34, wet * 0.75), 1.0, sunk);
  slope *= 1.0 - 0.45 * sunk;
  if (puddle > 0.0) { albedo = mix(albedo, vec3(0.05, 0.042, 0.031), puddle * 0.9); rough = mix(rough, 0.16, puddle); slope *= 1.0 - puddle; }

  /* ---------- what lies between the stems ---------- */
  /* close by one looks down into the sward: crumbled soil, last year's stalks and leaves matted over it, moss and low
     green where light gets in. All three are photographs, laid at half their size so that every stalk stays sharp */
  float between = (1.0 - onPath) * (1.0 - wet) * (1.0 - litter) * (1.0 - smoothstep(0.3, 0.7, rocky)) * smoothstep(0.12, 0.5, thick) * (1.0 - smoothstep(7.0, 17.0, dist));
  if (between > 0.01) {
    vec2 keepX = gDx, keepY = gDy; gDx *= 0.7; gDy *= 0.7;
    float n1 = g_noise(xz * 0.9 + 31.0), n2 = g_noise(xz * 3.7 + 11.0), n3 = g_noise(xz * 11.0 + 3.0), mix_ = n1 * 0.45 + n2 * 0.35 + n3 * 0.2;
    Tex soil_ = layerBroken(S_crumb, xz, Z_crumb * 0.8), mat_ = layerBroken(S_needleleaf, mat2(0.8, 0.6, -0.6, 0.8) * xz, Z_needleleaf * 0.62), low_ = layerBroken(S_moss, mat2(0.6, -0.8, 0.8, 0.6) * xz, Z_moss * 0.5);
    soil_.c *= vec3(0.86, 0.80, 0.68); float g_ = lum(mat_.c); mat_.c = mix(vec3(g_), mat_.c, 0.55) * vec3(1.30, 1.16, 0.74) * 1.12;
    low_.c = mix(low_.c, m.tone * clamp(lum(low_.c) / 0.075, 0.25, 2.2), 0.6) * vec3(1.0, 0.96, 0.9);
    Tex f_ = over(soil_, mat_, smoothstep(0.24, 0.52, mix_ + 0.22 * m.dry)); f_ = over(f_, low_, smoothstep(0.40, 0.66, n1 * 0.3 + n2 * 0.3 + n3 * 0.4 + 0.14 * m.lush) * 0.92);
    gDx = keepX; gDy = keepY;
    albedo = mix(albedo, f_.c, between); slope = mix(slope, f_.n * 1.35, between); height = mix(height, f_.h, between); rough = mix(rough, 0.93, between); thin *= 1.0 - 0.7 * between;
    albedo *= mix(1.0, 0.5 + 0.62 * smoothstep(0.15, 0.62, f_.h), between * 0.85);      /* the hollows between crumbs and stalks are dark */
  }

  /* x east, z south: the textures' own frame */
  vec3 T = normalize(cross(Ng, vec3(0.0, 0.0, 1.0))), Bt = cross(T, Ng);
  vec2 nt = slope * (1.0 - smoothstep(14.0, 55.0, dist) * 0.6);
  vec3 N = normalize(T * nt.x + Bt * nt.y + Ng * sqrt(max(1.0 - dot(nt, nt), 0.15)));
  SKSurface s;
  s.P = vPos; s.N = N; s.Ng = Ng; s.albedo = sk_green(albedo, 0.88);
  s.ao = mix(0.40, 1.0, smoothstep(0.05, 0.60, height));
  /* soil under thick grass sees little of the sky */
  s.ao *= mix(1.0, 0.76, (1.0 - onPath) * smoothstep(0.15, 0.7, tall) * thick * (1.0 - wet));
  if (dist < 22.0) {
    vec2 q;
    float here = g_height(xz, q);
    float around = (g_height(xz + vec2(0.09, 0.0), q) + g_height(xz - vec2(0.09, 0.0), q) + g_height(xz + vec2(0.0, 0.09), q) + g_height(xz - vec2(0.0, 0.09), q)) * 0.25;
    float hollow = (around - here) * (1.0 - smoothstep(12.0, 22.0, dist));
    s.ao *= 1.0 - clamp(hollow * 26.0, 0.0, 0.42) * mix(1.0, 0.75, onPath);
    s.albedo *= 1.0 - clamp(hollow * 5.0, 0.0, 0.07) * onPath + clamp(-hollow * 13.0, 0.0, 0.12) * onPath;
  }
  s.rough = clamp(rough, 0.07, 1.0); s.metal = 0.0; s.thin = thin;
  float shadow = 1.0;
  /* the soil takes each tuft's shadow (fading once a tuft is smaller than a pixel) */
  float swardShade = (1.0 - onPath) * (1.0 - wet) * smoothstep(0.12, 0.6, thick) * (1.0 - smoothstep(0.02, 0.07, gPx)) * (1.0 - smoothstep(60.0, 80.0, dist)),
    /* the sun's part of it: where blades are drawn into the shadow map, the map alone says what is in their shade, or the ground near by is shaded twice. Beyond, this takes over */
    swardSun = swardShade * (1.0 - sk_grassCast(dist)), swardNear = swardShade * sk_grassNear(dist);
  if (swardShade > 0.02) {
    float tuft_t = g_tussockShade(xz, uSunDir, g_tussockRank(tall, 0.0), g_swardHigh(tall), 0.0), cast_t = tuft_t * swardSun;
    float far_ = smoothstep(3.5, 9.0, dist);
    shadow *= 1.0 - 0.78 * cast_t;
    s.ao *= 1.0 - 0.3 * tuft_t * swardNear;
    /* and little daylight of any kind gets down between the stems: the foot of a sward is dark */
    float foot_ = swardNear * (1.0 - far_ * 0.7) * (0.45 + 0.55 * smoothstep(0.15, 0.7, tall));
    shadow *= 1.0 - 0.4 * foot_; s.ao *= 1.0 - 0.58 * foot_; s.albedo *= mix(vec3(1.0), vec3(0.86, 0.9, 0.78), foot_);
  }
  /* seen from further off, what meets the eye is grass, not the soil between: the ground
     takes the sward's own colour and, once single tufts are too small to shade it, the
     average of the shade the blades throw. So the far meadow matches the near one */
  float farSward = (1.0 - onPath) * (1.0 - wet) * smoothstep(0.1, 0.5, thick) * smoothstep(5.0, 15.0, dist);
  vec3 tuss = vec3(1.0); vec2 tussN = vec2(0.0);
  if (farSward > 0.01) {
    vec3 grassAll = m.tone * vec3(1.14, 0.98, 0.84) * (0.76 + 0.52 * g_noise(xz * 3.1 + 5.0)) * (0.84 + 0.32 * g_noise(xz * 9.0 + 41.0));
    float mat_ = 1.0 - smoothstep(45.0, 110.0, dist); vec2 tip_ = vec2(0.0);
    if (mat_ > 0.01) {
      /* grass photographed from above, at its true size and twice and five times over: near, its blades;
         farther off, its tussocks. Two copies turned against each other, so nothing repeats */
      Tex g1 = layerBroken(S_moss, xz, Z_moss), g2 = layerBroken(S_turf, mat2(0.8, 0.6, -0.6, 0.8) * xz, Z_turf * 2.6), g3 = layerAt(S_moss, mat2(0.6, -0.8, 0.8, 0.6) * xz, Z_moss * 5.3);
      vec4 w_ = vec4(clamp(lum(g1.c) / 0.073, 0.2, 2.2) * 0.5 + clamp(lum(g2.c) / 0.072, 0.3, 2.0) * 0.28 + clamp(lum(g3.c) / 0.073, 0.4, 1.8) * 0.22, 1.0, g1.n * 0.7 + g2.n * 0.4); w_.x = pow(w_.x, mix(1.9, 1.35, smoothstep(6.0, 24.0, dist)));
      vec3 hue = mix(vec3(0.9, 1.0, 0.95), vec3(1.1, 1.03, 0.82), smoothstep(0.5, 1.5, w_.x));
      grassAll *= mix(vec3(1.0), w_.x * 1.12 * hue, mat_); tip_ = w_.zw * mat_;
    }
    /* and on a slope across the valley its tussocks, tens of centimetres to metres wide, dark on the side away from the light */
    float far_g = smoothstep(14.0, 40.0, dist) * (1.0 - smoothstep(160.0, 420.0, dist));
    if (far_g > 0.01) {
      Tex h1 = layerBroken(S_moss, mat2(0.31, 0.95, -0.95, 0.31) * xz, Z_moss * 11.0), h2 = layerAt(S_turf, mat2(0.87, 0.49, -0.49, 0.87) * xz, Z_turf * 17.0);
      float t_ = pow(clamp(lum(h1.c) / 0.073, 0.15, 2.2) * 0.6 + clamp(lum(h2.c) / 0.072, 0.2, 2.2) * 0.4, 1.7);
      tuss = mix(vec3(1.0), clamp(t_, 0.25, 2.1) * mix(vec3(0.86, 1.0, 0.95), vec3(1.22, 1.02, 0.78), smoothstep(0.55, 1.5, t_)), far_g);
      grassAll *= tuss; tussN = (h1.n * 0.9 + h2.n * 0.5) * far_g; tip_ += tussN;
    }
    grassAll = sk_summer(grassAll, vec2(0.71, 0.32), 0.35);
    s.albedo = mix(s.albedo, grassAll, farSward * 0.92); s.thin = mix(s.thin, 0.12, farSward);
    s.N = normalize(mix(s.N, s.Ng, farSward * 0.7) + vec3(tip_.x, 0.0, tip_.y) * farSward * 0.8);
    shadow *= 1.0 - 0.48 * farSward;
    s.ao *= 1.0 - 0.14 * farSward;
    /* as long as single blades stand on it this is the floor of the sward, seen down between them: dark.
       Beyond them it is the sward itself */
    float floor_ = (1.0 - onPath) * (1.0 - wet) * smoothstep(0.1, 0.5, thick) * (0.5 + 0.5 * smoothstep(0.1, 0.45, tall)) * (1.0 - smoothstep(9.0, 30.0, dist));
    s.albedo *= mix(vec3(1.0), vec3(0.86, 0.86, 0.76), floor_); s.ao *= 1.0 - 0.25 * floor_; shadow *= 1.0 - 0.1 * floor_;
  }
  /* where the blades give out, the ground itself takes over as the sward: the colour of its
     leaves seen from above, of its ripe heads seen along it, dark where it is deep, and the
     flowers of its drifts as a blush */
  {
    vec4 S5 = g_stand(xz); float cover = thick * (1.0 - bare) * (1.0 - smoothstep(0.3, 0.8, rocky)) * (1.0 - 0.6 * litter);
    float k = smoothstep(24.0, 80.0, dist) * cover * (S5.y > 6.5 ? 0.0 : 1.0);
    if (k > 0.003) {
      float along = pow(1.0 - clamp(2.5 / dist, 0.0, 1.0), 3.0);
      float grain_ = g_noise(xz * 1.6) * 0.6 + g_noise(xz * 0.9 + 4.0) * 0.4;
      vec3 sw = mix(g_leafTone(m, S5.xy) * 0.8, g_headTone(m, S5.xy), along * (0.34 + 0.5 * grain_));
      sw *= 0.8 + 0.42 * g_noise(xz * 0.37 + 21.0);
      sw *= mix(1.0, 0.62 + 0.6 * grain_, 0.8) * mix(0.92, 0.74, smoothstep(0.3, 0.9, tall));
      sw *= tuss;
      /* from a hundred steps on the single tuft is lost, and what is left are knots of old grass, dry rises and dark wet hollows */
      { float off_ = smoothstep(70.0, 150.0, dist); if (off_ > 0.0) { float u_ = g_noise(xz * 0.17 + 7.0), v_ = g_noise(xz * 0.46 + 13.0), w_ = g_noise(xz * 1.15 + 29.0); sw *= mix(1.0, 0.50 + 0.42 * u_ + 0.46 * v_ + 0.30 * w_, off_); sw = mix(sw, vec3(0.126, 0.106, 0.052) * (0.5 + 0.7 * w_), off_ * 0.5 * smoothstep(0.52, 0.72, u_ * 0.45 + v_ * 0.55)); sw = mix(sw, vec3(0.030, 0.044, 0.017) * (0.7 + 0.7 * w_), off_ * 0.75 * smoothstep(0.64, 0.74, g_noise(xz * 0.24 + 51.0) * 0.6 + w_ * 0.4)); } }
      int sp = int(g_Cn(xz).a * 7.97); vec3 fl = sp == 0 || sp == 5 ? vec3(0.5, 0.5, 0.44) : sp == 1 ? vec3(0.1, 0.16, 0.5) : sp == 2 ? vec3(0.5, 0.05, 0.02) : sp == 4 ? vec3(0.26, 0.12, 0.36) : vec3(0.5, 0.36, 0.03);
      float sown = smoothstep(0.72, 0.95, C.b); sw = mix(sw, fl, C.b * smoothstep(mix(0.62, 0.1, sown), 0.9, g_noise(xz * 1.7 + 77.0)) * mix(0.22, 0.46, sown));
      s.albedo = mix(s.albedo, sw, k); s.rough = mix(s.rough, 0.95, k); s.thin = mix(s.thin, 0.22, k);
      s.N = normalize(mix(s.N, s.Ng, k * 0.7) + vec3(tussN.x, 0.0, tussN.y) * k * 0.6);
    }
  }
  /* meadows are the light part of this country, woods the dark: twice as bright, a fresher green */
  s.albedo *= mix(vec3(1.0), mix(vec3(1.24, 1.36, 1.14), vec3(1.02, 1.14, 0.94), smoothstep(7.0, 38.0, dist)), (1.0 - onPath) * smoothstep(0.1, 0.5, thick) * (1.0 - smoothstep(0.2, 0.6, litter)));
  float corn = E4.b, flax = E4.a;
  if (corn + flax > 0.02) {
    float k = smoothstep(16.0, 60.0, dist), rows = (0.66 + 0.4 * g_noise(xz * 1.7) + 0.36 * g_noise(xz * 0.43 + 9.0)) * (1.0 - 0.45 * smoothstep(0.06, 0.2, max(corn, flax)) * smoothstep(0.75, 0.35, max(corn, flax)));      /* a standing crop has a dark foot along its edge */
    s.albedo = mix(s.albedo, vec3(0.30, 0.205, 0.075) * rows, corn * k);
    s.albedo = mix(s.albedo, mix(vec3(0.085, 0.102, 0.04), vec3(0.092, 0.11, 0.07), 0.05 + 0.25 * smoothstep(0.4, 0.75, g_noise(xz * 0.35 + 31.0))) * rows, flax * k);
  }
  /* looked at from further off the floor of a wood is one low tangle: seedlings, bramble, fern and dead leaves in one another, never a green lawn with rust-red spots */
  { float far_ = smoothstep(18.0, 55.0, dist); if (far_ > 0.01) {
      float w_ = litter; for (int i = 0; i < 6; i++) { float a = float(i) * 1.0472; w_ = max(w_, g_B(xz + vec2(cos(a), sin(a)) * (i % 2 == 0 ? 2.6 : 5.2)).g); }
      w_ = smoothstep(0.12, 0.4, w_) * (1.0 - onPath) * (1.0 - smoothstep(0.3, 0.7, rocky)) * far_;
      if (w_ > 0.01) { float a_ = g_noise(xz * 0.8 + 5.0), b_ = g_noise(xz * 2.4 + 41.0), c_ = g_noise(xz * 6.5 + 3.0); vec3 low_ = mix(vec3(0.052, 0.045, 0.027), vec3(0.036, 0.050, 0.020), smoothstep(0.35, 0.65, a_ * 0.55 + b_ * 0.45)) * (0.45 + 0.75 * b_ + 0.55 * c_);
        s.albedo = mix(s.albedo, low_, w_ * 0.8); s.rough = mix(s.rough, 0.96, w_); } } }
  /* what the sun alone loses among the stems is laid half into the colour, half into the sky's share */
  s.albedo *= mix(1.0, shadow, 0.72); s.ao *= mix(1.0, shadow, 0.35);
  if (puddle > 0.5) s.rough = 0.08;
  outA = vec4(sqrt(clamp(s.albedo, 0.0, 1.0)), clamp(mix(height, 0.5, max(puddle, wet)), 0.0, 1.0));
  outB = vec4(normalize(s.N).xz * 0.5 + 0.5, s.rough, clamp(s.ao, 0.0, 1.0));
}`;


  /* what is left to do for every pixel of every frame: find it on the sheets, and light it */
  const FS_LIT = (G) => `
${SK.GLSL_FRAME}
${SK.GLSL_LIGHTING}
${G.GLSL}
uniform sampler2DArray uAlbedo, uSurface, uSheetA, uSheetB, uFloorA, uFloorB;
uniform vec4 uSheet[${SHEETS}];      /* what is painted of each: least x, z, most x, z */
uniform float uSward; uniform vec2 uSide, uRootBark; uniform vec4 uSideSizes; uniform float uGrain;
in vec3 vPos;
${SK.GLSL_PLATES}
float inside(int l, vec2 p){ vec4 q = uSheet[l]; vec2 m = min(p - q.xy, q.zw - p); return clamp(min(m.x, m.y) / (${GRAIN.toFixed(5)} * exp2(float(l)) * 90.0), 0.0, 1.0); }
/* ---- photographed ground, straight from the picture ----
   One copy of a scan shows its repeat; so each spot is read from two copies, shifted and turned, and a slow noise
   trades one for the other, quickly and along the picture's own heights, so stones and crumbs are never cut or blurred */
bool scanFar = false;      /* past thirty steps the little slopes are finer than a pixel */
struct Scan { vec3 c; float h; vec2 n; float r, o; };
Scan scanCopy(float L, float Z, vec2 p, float i, vec2 gx, vec2 gy){
  float a = mod(i, 4.0) * 1.5707963 + 0.6 * sin(i * 2.7); vec2 off = fract(sin(vec2(127.1, 311.7) * (i + 1.0)) * 43.7585); mat2 m = mat2(cos(a), sin(a), -sin(a), cos(a));
  vec3 at = vec3(m * p / Z + off, L); vec2 dx_ = m * gx / Z * 0.50, dy_ = m * gy / Z * 0.50;
  vec4 c, s = vec4(0.5, 0.5, 0.93, 0.82);
  if (L > 99.5) { at.z = L - 100.0; c = textureGrad(uFloorA, at, dx_, dy_); if (!scanFar) s = textureGrad(uFloorB, at, dx_, dy_); }      /* the floor of the woods has a stack of its own, twice as fine */
  else { c = textureGrad(uAlbedo, at, dx_, dy_); if (!scanFar) s = textureGrad(uSurface, at, dx_, dy_); }
  /* A photograph laid on the ground and looked at aslant loses its grain twice, in the scan and on the way through the sheets. What a grain has over its surroundings is given back to it */
  if (!scanFar) { vec4 q = L > 99.5 ? textureGrad(uFloorA, at, dx_ * 7.0, dy_ * 7.0) : textureGrad(uAlbedo, at, dx_ * 7.0, dy_ * 7.0); vec3 w_ = vec3(0.3, 0.6, 0.1); c.rgb *= clamp(pow(max(dot(c.rgb, w_), 1e-3) / max(dot(q.rgb, w_), 1e-3), 0.55), 0.45, 1.8); s.a *= mix(1.0, clamp(0.72 + 0.9 * (c.a - q.a) + 0.28, 0.45, 1.15), 0.7); }
  return Scan(c.rgb, c.a, transpose(m) * (s.rg * 2.0 - 1.0) * 1.3, s.b, s.a);
}
Scan scanMix(Scan a, Scan b, float k){ return Scan(mix(a.c, b.c, k), mix(a.h, b.h, k), mix(a.n, b.n, k), mix(a.r, b.r, k), mix(a.o, b.o, k)); }
/* b lies on a where k says so; inside the seam whichever stands higher wins */
Scan scanOver(Scan a, Scan b, float k){ float w = clamp((k * 1.5 - 0.25 + (b.h - a.h) * 0.95 * (1.0 - abs(k * 2.0 - 1.0)) - 0.5) * 2.6 + 0.5, 0.0, 1.0); return scanMix(a, b, w); }
/* A few steps off no pixel needs every layer: it takes the one its own dice picks, as often as that layer would show,
   and over a few frames, each with other dice, the seams come out as if all had been laid over one another */
float dice1 = -1.0, dice2 = 0.0;
float showing(float k){ return clamp(3.9 * k - 1.45, 0.0, 1.0); }
Scan scanAt(float L, float Z, vec2 p, vec2 gx, vec2 gy){
  float q = g_noise(p / (Z * 1.9) + L * 7.3) * 7.0, i = floor(q), f = q - i; if (dice1 >= 0.0) return scanCopy(L, Z, p, (f - 0.38) / 0.24 > dice2 ? i + 1.0 : i, gx, gy); Scan a = scanCopy(L, Z, p, i, gx, gy);
  if (f < 0.38 || dot(gx, gx) + dot(gy, gy) > 0.0003 * Z * Z) return a; Scan b = scanCopy(L, Z, p, i + 1.0, gx, gy); if (f > 0.62) return b; return scanOver(a, b, (f - 0.38) / 0.24);
}
/* how high the floor of a wood stands at a spot: for looking into it */
float floorTop(float L, float Z, vec2 p, vec2 gx, vec2 gy){ float i = floor(g_noise(p / (Z * 1.9) + (L + 100.0) * 7.3) * 7.0 + 0.5), a = mod(i, 4.0) * 1.5707963 + 0.6 * sin(i * 2.7); vec2 off = fract(sin(vec2(127.1, 311.7) * (i + 1.0)) * 43.7585); mat2 m = mat2(cos(a), sin(a), -sin(a), cos(a)); return textureGrad(uFloorA, vec3(m * p / Z + off, L), m * gx / Z, m * gy / Z).a; }
/* What lies loose on any ground (tools/ground, "posyp"): one picture of leaves, twigs, cones and needles in which every single thing carries a number from nought to one.
   How much lies somewhere is one number too: a thing shows where its own is the smaller. So a wood ends leaf by leaf out on the grass and the road; no leaf is ever cut or faded */
const float ZP = 1.4;      /* metres across one square of the forge's grounds: seven tenths of a millimetre to the point */
void strewn(inout Scan g, vec2 p, float much, vec2 gx, vec2 gy, float seen){
  if (much < 0.03) return; const mat2 m = mat2(0.8, 0.6, -0.6, 0.8); const float Z = 1.8; p += vec2(g_noise(p * 0.31 + 71.0), g_noise(p * 0.31 + 77.0)) * 0.22;
  vec3 at = vec3(m * p / Z, 4.0); vec2 x = m * gx / Z * 0.7, y = m * gy / Z * 0.7; vec4 a = textureGrad(uFloorA, at, x, y), s = textureGrad(uFloorB, at, x, y); much *= seen;
  float on = smoothstep(0.05, 0.11, a.a) * smoothstep(much + 0.025, much - 0.025, s.b); g.o *= 1.0 - (1.0 - s.a) * 0.75 * much * (1.0 - on);
  g = scanMix(g, Scan(a.rgb * (0.82 + 0.3 * fract(s.b * 13.7)), 0.8, transpose(m) * (s.rg * 2.0 - 1.0), 0.8, max(s.a, 0.6)), on);
}
/* Under one's nose even that is coarse. The same crumbs once more, four times as small, only as light and dark and as slope: grain down to a fifth of a millimetre for two reads */
void grained(inout Scan g, vec2 p, vec2 gx, vec2 gy, float k){
  if (k <= 0.0) return; const mat2 m = mat2(0.36, 0.933, -0.933, 0.36); vec3 at = vec3(m * p * 2.9, 2.0); vec2 x = m * gx * 2.0, y = m * gy * 2.0; vec4 a = textureGrad(uFloorA, at, x, y), s = textureGrad(uFloorB, at, x, y);
  g.c *= mix(1.0, clamp(0.45 + 0.55 * dot(a.rgb, vec3(0.3, 0.6, 0.1)) / 0.052, 0.55, 1.6), k * 0.55); g.n += transpose(m) * (s.rg * 2.0 - 1.0) * 0.40 * k; g.o *= mix(1.0, s.a, 0.4 * k);
}
/* What the trees let fall. Under beeches the husks of the mast, four woolly lips sprung open, pale as silk inside, and the three-edged nuts beside them; under spruces the long cones, whole or gnawed to the spindle.
   They lie in drifts below the tree that bore that year and hardly a pace beyond */
void mastLayer(vec2 xz, float gPx, float amount, float spruce, inout vec3 col, inout vec2 n){
  vec2 sun_ = normalize(uSunDir.xz + 1e-4); float fade = 1.0 - smoothstep(0.0022, 0.0065, gPx);
  if (fade > 0.0 && spruce < 0.6) { const float cell = 0.066; vec2 q = xz / cell, base = floor(q - 0.5); float much = amount * (1.0 - spruce);
    for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) { vec2 c = base + vec2(float(i), float(j)); vec4 h = g_hash4(uvec2(ivec2(c) + 16384), 151u); if (h.x > much) continue;
      vec2 d = (q - (c + 0.5 + (h.yz - 0.5) * 0.62)) * cell; float t = h.x / max(much, 1e-3), a0 = h.w * 6.283; bool nut = t > 0.52;
      if (nut) { float ca = cos(a0), sa = sin(a0); vec2 e = vec2(ca * d.x + sa * d.y, ca * d.y - sa * d.x) / vec2(0.0078, 0.0048), es = e + vec2(ca * sun_.x + sa * sun_.y, ca * sun_.y - sa * sun_.x) * 0.45; float f = abs(e.y) + 0.55 * e.x, fs = abs(es.y) + 0.55 * es.x; col *= 1.0 - 0.45 * fade * (1.0 - smoothstep(0.4, 0.8, max(fs, -es.x * 0.95)));
        float m = fade * (1.0 - smoothstep(0.50, 0.62, max(f, -e.x * 0.85))); if (m < 0.01) continue; col = mix(col, vec3(0.098, 0.046, 0.023) * (0.7 + 0.7 * fract(t * 31.0)) * (e.y > 0.0 ? 1.25 : 0.75), m); n = mix(n, vec2(-sa, ca) * (e.y > 0.0 ? 0.7 : -0.7), m); continue; }
      float R = mix(0.0115, 0.0155, fract(h.x * 173.0)), r = length(d), a = atan(d.y, d.x) + a0, lip = R * (0.46 + 0.54 * pow(abs(cos(2.0 * a)), 0.75)) * (0.9 + 0.2 * sin(a * 3.0 + a0)); if (r > R * 1.5) continue; vec2 ds = d + sun_ * 0.005; float as_ = atan(ds.y, ds.x) + a0;
      col *= 1.0 - 0.5 * fade * (1.0 - smoothstep(0.75, 1.15, length(ds) / (R * (0.46 + 0.54 * pow(abs(cos(2.0 * as_)), 0.75))))); float m = fade * (1.0 - smoothstep(0.88, 1.0, r / lip)); if (m < 0.01) continue;
      float in_ = r / lip; vec3 silk = vec3(0.150, 0.110, 0.072), wool = vec3(0.078, 0.052, 0.032) * (0.7 + 0.6 * g_noise(xz * 900.0)); col = mix(col, mix(silk * mix(0.35, 1.0, smoothstep(0.05, 0.5, in_)), wool, smoothstep(0.62, 0.82, in_)) * (0.8 + 0.4 * fract(h.x * 57.0)), m); n = mix(n, -d / max(r, 1e-4) * 0.55 * (1.0 - in_ * 1.6), m); } }
  float wide_ = 1.0 - smoothstep(0.005, 0.016, gPx);
  if (wide_ > 0.0 && spruce > 0.3) { const float cell = 0.34; vec2 q = xz / cell, base = floor(q - 0.5); float much = amount * spruce * 0.8;
    for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) { vec2 c = base + vec2(float(i), float(j)); vec4 h = g_hash4(uvec2(ivec2(c) + 16384), 163u); if (h.x > much) continue; vec4 h2 = g_hash4(uvec2(ivec2(c) + 16384), 167u); float a = h.w * 6.283, L = mix(0.040, 0.066, h2.x), gnawed = step(0.78, h2.y), W = L * mix(0.27, 0.15, gnawed);
      vec2 d = (q - (c + 0.5 + (h.yz - 0.5) * 0.6)) * cell, al = vec2(cos(a), sin(a)), ac = vec2(-al.y, al.x); float u = dot(d, al) / L, v = dot(d, ac) / W, hull = sqrt(max(1.0 - u * u * (0.78 + 0.22 * u), 0.0)), vs = v + dot(sun_, ac) * 0.75, us = u + dot(sun_, al) * 0.16; if (abs(u) > 1.4) continue;
      col *= 1.0 - 0.62 * wide_ * (1.0 - smoothstep(0.85, 1.45, abs(vs) / max(sqrt(max(1.0 - us * us, 0.0)), 0.05))) * step(abs(us), 1.0); float m = wide_ * (1.0 - smoothstep(0.86, 1.04, abs(v) / max(hull, 0.02))) * step(abs(u), 1.0); if (m < 0.01) continue;
      float phi = asin(clamp(v / max(hull, 0.05), -1.0, 1.0)) / 3.14159, row = u * L / 0.0075, s1 = fract(row * 0.5 + phi * 2.5), s2 = fract(row * 0.5 - phi * 2.5), scale_ = min(s1, s2), open = smoothstep(0.02, 0.35, scale_);
      vec3 tone = mix(vec3(0.030, 0.019, 0.012), mix(vec3(0.120, 0.072, 0.040), vec3(0.165, 0.112, 0.070), h2.z), open) * (0.72 + 0.5 * smoothstep(0.9, 0.2, scale_)); tone = mix(tone, vec3(0.135, 0.085, 0.048) * (0.6 + 0.6 * g_noise(vec2(u * 30.0, v * 6.0) + h2.zw * 40.0)), gnawed * 0.8); col = mix(col, tone, m); n = mix(n, ac * v * 0.95 + al * (scale_ - 0.5) * 0.5, m); } }
}
uniform vec4 uScanL, uScanZ, uScanL2, uScanZ2, uScanF;      /* humus, dust, verge, gravel; turf, dry, tilled, leaves */
/* how high the sward stands at a spot, in shares of its stand: the painted tufts (05c-scans.js), and under them knots of a step or two across */
float swardTop(vec2 p, vec2 off, float lod){ return textureLod(uFloorA, vec3(p / 6.0 + off, uSward), lod).a * (0.95 + 0.95 * g_noise(p * 0.9 + 3.0)); }
void main(){
  vec2 xz = vPos.xz; vec3 toEye = uCamPos - vPos; float dist = length(toEye); vec3 V = toEye / dist; ${SK.PROFILE.near > 1 ? `dist *= ${SK.PROFILE.near.toFixed(2)};` : ''}
  vec3 Ng = vec3(texture(uGMap, vec3(g_uv(xz), 5.0)).rg * 2.0 - 1.0, 0.0); Ng = vec3(Ng.x, sqrt(max(0.02, 1.0 - dot(Ng.xy, Ng.xy))), Ng.y);
  /* the foot of a pixel on the ground is long and narrow: the sheet is picked by its width and read along its length */
  vec2 dx = dFdx(xz), dy = dFdy(xz); float lx = length(dx), ly = length(dy); vec2 far_ = lx > ly ? dx : dy; float most = max(lx, ly), least = max(abs(dx.x * dy.y - dx.y * dy.x) / max(most, 1e-6), most / 7.0);
  float lod = clamp(log2(least * 0.62 / ${GRAIN.toFixed(5)}), 0.0, ${(SHEETS - 1).toFixed(1)}); int l = int(lod); float f = lod - float(l), in_ = inside(l, xz);
  for (int i = 0; i < ${SHEETS - 1}; i++) { if (in_ > 0.0 || l >= ${SHEETS - 1}) break; l++; f = 0.0; in_ = inside(l, xz); }
  f = l >= ${SHEETS - 1} ? 0.0 : max(smoothstep(0.1, 0.9, f), 1.0 - in_);
  float n = clamp(ceil(most / least * 0.8), 1.0, ${SK.PROFILE.taps}.0), size0 = ${GRAIN.toFixed(5)} * ${SIDE.toFixed(1)} * exp2(float(l)), dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy + uGrain, vec2(0.06711056, 0.00583715))));
  vec4 gA_ = g_A(xz), gB_ = texture(uGMap, vec3(g_uv(xz), 1.0)), gC_ = texture(uGMap, vec3(g_uv(xz), 2.0)), gE_ = texture(uGMap, vec3(g_uv(xz), 4.0));
  float wet_ = gA_.a * 4.0 - 1.0, under_ = smoothstep(0.05, 0.22, gB_.g), across_ = 0.0, till_ = g_tilled(xz, across_), both_ = max(1.0 - smoothstep(0.12, 0.5, gB_.r), till_) * (1.0 - smoothstep(mix(0.25, 0.6, under_), mix(0.5, 0.9, under_), gB_.a)) * smoothstep(0.25, 0.7, wet_) * smoothstep(0.54, 0.68, Ng.y) * (1.0 - smoothstep(mix(80.0, 85.0, under_), mix(140.0, 130.0, under_), dist)) * (1.0 - smoothstep(0.02, 0.12, max(gE_.b, gE_.a)) * (1.0 - under_)), real_ = both_ * (1.0 - under_), floor_ = both_ * under_;
  /* ---- THE STANDING SWARD ----
     Past some twenty steps the single tufts thin out, and what showed between them was the ground: painted green, yet flat, so a slope
     across from one lay there like a billiard cloth. Grass stands. So the eye's ray is walked down into a stand as high as the one that grows here,
     and stops at the first blade it meets: light tips, dark gaps, one tuft before the next, knots and hollows, as far as it can be seen at all.
     It answers the light as the blades do, and costs less than the ground it hides */
  if (dist > 12.0 && dist < 520.0) {
    vec2 S_ = g_stand(xz).xy; bool crop_ = S_.y > 6.5; float e_, w_, pg_ = g_pathGrass(xz, gA_, e_, w_);
    float cover_ = (crop_ ? smoothstep(0.25, 0.6, S_.x) : smoothstep(0.08, 0.40, gC_.r) * pg_ * smoothstep(-0.16, 0.50, e_) * (1.0 - smoothstep(0.10, 0.46, gA_.b))) * (1.0 - smoothstep(0.2, 0.5, gB_.r)) * (1.0 - smoothstep(0.25, 0.6, gB_.a)) * (1.0 - smoothstep(0.22, 0.55, gB_.g)) * (1.0 - till_) * smoothstep(0.50, 0.66, Ng.y) * smoothstep(0.0, 0.3, wet_);
    /* where it ends it ends tuft by tuft, the tall ones standing farthest out, never in a smear */
    if (cover_ > 0.02 && cover_ < 0.98) cover_ = smoothstep(0.42, 0.58, cover_ + (textureLod(uFloorA, vec3(xz / 6.0, uSward), max(log2(least * 341.0) - 0.5, 0.0)).a * 1.5 + g_noise(xz * 1.9 + 7.0) * 0.5 - 0.58) * 0.9 * (1.0 - abs(cover_ * 2.0 - 1.0)));
    if (cover_ * (1.0 - sk_grassNear(dist)) * (1.0 - smoothstep(380.0, 520.0, dist)) > dither) {      /* the shared band (01-gl): it comes in as the blades go */
      float dice_ = fract(dither * 7.13 + fract(52.9829189 * fract(dot(gl_FragCoord.yx + uGrain, vec2(0.06711056, 0.00583715))))), near_ = 1.0 - smoothstep(48.0, 95.0, dist), lod_ = max(log2(least * 341.0) - 1.0, 0.0), turn_ = floor(g_noise(xz / 9.0 + 67.0) * 9.0); vec2 off_ = fract(vec2(0.37, 0.71) * turn_);
      GMeadow m_ = g_meadow(xz); float H_ = max(g_standHeight(gC_.g, S_) * mix(0.40, 1.0, crop_ ? 1.0 : smoothstep(0.0, 1.1, e_)), 0.10), c_ = max(dot(V, Ng), H_ / 4.5), at_ = 0.0, top_ = 0.0, was_ = 1.0, over_ = 1.0; vec2 go_ = V.xz * H_ / c_, p_ = xz;
      for (int i = 0; i < ${SK.PROFILE.ray}; i++) { float t_ = 1.0 - (float(i) + dice_) / ${SK.PROFILE.ray}.0; p_ = xz + go_ * t_; top_ = swardTop(p_, off_, lod_); if (top_ > t_) { float k_ = over_ / max(over_ + top_ - t_, 1e-3); at_ = mix(was_, t_, k_); p_ = xz + go_ * at_; break; } was_ = t_; over_ = t_ - top_; }
      /* and from there on towards the sun: what stands in that way */
      vec2 sun_ = uSunDir.xz / max(uSunDir.y, 0.22) * H_; float hid_ = smoothstep(0.0, 0.22, swardTop(p_ + sun_ * 0.14, off_, lod_) - at_ - 0.14) * 0.62 + smoothstep(0.0, 0.26, swardTop(p_ + sun_ * 0.36, off_, lod_ + 0.5) - at_ - 0.36) * 0.5;
      vec4 tuft_ = textureLod(uFloorB, vec3(p_ / 6.0 + off_, uSward), lod_), knot = g_noise4(p_ * 0.9 + 3.0);
      float rel_ = at_ / (0.36 + 0.36 * knot.r), in_ = clamp(smoothstep(0.12, 1.05, rel_) * 0.75 + (tuft_.a - 0.5) * 0.95 + 0.06, 0.0, 1.0), along_ = pow(1.0 - clamp(V.y, 0.0, 1.0), 3.0), gust_ = g_gust(p_, uTime), d_ = clamp((tuft_.r - 0.5) * (1.0 + 0.35 * lod_) + 0.5 + (knot.g - 0.5) * 0.5, 0.0, 1.0);
      vec3 leaf_ = g_leafTone(m_, S_), head_ = g_headTone(m_, S_); float l_ = dot(leaf_, vec3(0.3, 0.6, 0.1));
      vec3 kin_ = mix(mix(vec3(0.72, 1.09, 0.44), vec3(0.80, 1.08, 0.29), smoothstep(0.10, 0.30, d_)), mix(vec3(1.00, 1.03, 0.36), vec3(1.42, 0.95, 0.52), smoothstep(0.74, 0.96, d_)), smoothstep(0.38, 0.66, d_));
      float sear_ = smoothstep(0.40, 0.72, g_noise(xz / 11.0 + 97.0) * 0.5 + g_noise(xz / 3.4 + 13.0) * 0.3 + m_.dry * 0.35);      /* whole drifts of it have gone pale and dry */
      leaf_ = mix(leaf_, kin_ * l_, 0.62) * mix(vec3(1.06, 0.98, 0.94), vec3(1.26, 1.02, 0.84), sear_) * (0.80 + 0.40 * knot.b) * mix(0.56, 1.44, in_) * (1.0 + (gust_ - 0.6) * (crop_ ? 0.30 : 0.18) * smoothstep(0.1, 0.3, H_));
      /* last year's blades among them, and what has run to seed above them */
      leaf_ = mix(leaf_, vec3(0.160, 0.130, 0.068) * mix(0.55, 1.15, in_), smoothstep(0.15, 0.85, tuft_.g + (sear_ - 0.35) * 0.45) * 0.74);
      float ripe_ = crop_ ? 0.25 + 0.75 * in_ : smoothstep(0.5, 1.1, rel_) * (0.14 + 0.55 * along_) * (0.35 + 1.0 * knot.a) * smoothstep(0.14, 0.40, H_);
      vec3 col_ = mix(leaf_, head_, clamp(ripe_, 0.0, 0.92));
      /* the flowers of a drift, as single heads while they can be told apart, then as a blush */
      if (gC_.b > 0.02 && !crop_) { int sp_ = int(g_Cn(xz).a * 7.97); vec3 fl_ = sp_ == 0 || sp_ == 5 ? vec3(0.5, 0.5, 0.44) : sp_ == 1 ? vec3(0.1, 0.16, 0.5) : sp_ == 2 ? vec3(0.5, 0.05, 0.02) : sp_ == 4 ? vec3(0.26, 0.12, 0.36) : vec3(0.5, 0.36, 0.03); float dots_ = smoothstep(0.80, 0.88, g_noise(p_ * 9.7 + 91.0)); col_ = mix(col_, fl_, gC_.b * smoothstep(0.5, 0.9, rel_) * smoothstep(0.40, 0.8, g_noise(xz * 0.9 + 77.0)) * mix(0.04, dots_ * 0.6, near_)); }
      SKSurface s; s.P = vPos + Ng * at_ * H_; s.Ng = Ng; s.N = normalize(Ng * 1.4 + V * 0.5 + vec3(knot.r - 0.5, 0.0, knot.b - 0.5) * 0.6); s.albedo = col_;
      { float off_ = smoothstep(7.0, 38.0, dist); s.albedo = mix(s.albedo, mix(s.albedo, vec3(dot(s.albedo, vec3(0.3, 0.6, 0.1))) * vec3(0.90, 1.04, 0.36), 0.25) * 0.9, off_); }
      s.rough = 0.95; s.metal = 0.0; s.thin = 0.3 * in_; s.ao = mix(0.22, 1.0, in_);
      sk_plate(s, mix(0.22, 1.0, in_) * (1.0 - clamp(hid_, 0.0, 1.0) * K_swardHid) * K_swardSun, 4); return;
    }
  }
  if (both_ > 0.995) n = 0.0;
  /* close up the clods, the leaves and the stones stand up: the eye's ray is walked down among them */
  float deep_ = (1.0 - smoothstep(1.6, 2.8, dist)) * 0.008, shut = 0.0; vec2 at_ = xz;
  if (deep_ > 0.001 && n > 0.0) {
    vec2 step_ = -V.xz / max(V.y, 0.3) * deep_ / 6.0; float level = 1.0, was = 1.0, hit = textureLod(uSheetA, vec3(at_ / size0, float(l)), 0.0).a, before = hit;
    for (int i = 0; i < 6; i++) { if (hit >= level) break; was = level; before = hit; level -= 1.0 / 6.0; at_ += step_; hit = textureLod(uSheetA, vec3(at_ / size0, float(l)), 0.0).a; }
    at_ -= step_ * (1.0 - clamp((was - before) / max((was - before) + (hit - level), 1e-4), 0.0, 1.0));
    float here = textureLod(uSheetA, vec3(at_ / size0, float(l)), 0.0).a; vec2 toSun = uSunDir.xz / max(uSunDir.y, 0.25) * deep_;
    for (int j = 1; j <= 3; j++) { float ray = here + (1.0 - here) * (float(j) / 3.0 - 0.09); shut = max(shut, textureLod(uSheetA, vec3((at_ + toSun * (ray - here)) / size0, float(l)), 0.0).a - ray); }
    shut = clamp(shut * 6.0, 0.0, 0.8) * smoothstep(0.0, 0.006, deep_);
  }
  vec4 a = vec4(0.0), b = vec4(0.0);
  for (float i = 0.0; i < n; i++) {
    vec2 p = (at_ + far_ * ((i + dither) / n - 0.5)) / size0;
    if (f < 0.99) { a += texture(uSheetA, vec3(p, float(l))) * (1.0 - f); b += texture(uSheetB, vec3(p, float(l))) * (1.0 - f); }
    if (f > 0.01) { p *= 0.5; a += texture(uSheetA, vec3(p, float(l + 1))) * f; b += texture(uSheetB, vec3(p, float(l + 1))) * f; }
  }
  a /= max(n, 1.0); b /= max(n, 1.0); if (n < 0.5) { a = vec4(0.3, 0.28, 0.24, 0.5); b = vec4(Ng.xz * 0.5 + 0.5, 0.93, 1.0); }
  vec2 nxz = b.xy * 2.0 - 1.0; vec3 N = vec3(nxz.x, sqrt(max(0.03, 1.0 - dot(nxz, nxz))), nxz.y), albedo = a.rgb * a.rgb;
  if (both_ < 0.995) {      /* only where the painted sheets still show */
  /* under crowns no way ever dries out: dark brown earth, mould and trodden leaves instead of white dust */
  if (uOccOn > 0.5) { float damp = smoothstep(0.14, 0.5, max(sk_occ(xz).r, 0.3 * (sk_occ(xz + vec2(8.0, 0.0)).r + sk_occ(xz - vec2(8.0, 0.0)).r + sk_occ(xz + vec2(0.0, 8.0)).r + sk_occ(xz - vec2(0.0, 8.0)).r))), pale = smoothstep(0.035, 0.12, dot(albedo, vec3(0.3, 0.6, 0.1))) * smoothstep(0.94, 1.1, albedo.r / max(albedo.g, 1e-3)); albedo *= mix(vec3(1.0), vec3(0.50, 0.415, 0.32), damp * pale); }
  /* leaf mould is brown, not rust: the red of it held back */
  if (uOccOn > 0.5) { float l_ = dot(albedo, vec3(0.3, 0.6, 0.1)), red_ = smoothstep(1.15, 1.6, albedo.r / max(albedo.g, 1e-3)) * smoothstep(0.1, 0.4, sk_occ(xz).r); vec3 b_ = vec3(1.30, 0.94, 0.62); albedo = mix(albedo, b_ * l_ / dot(b_, vec3(0.3, 0.6, 0.1)), red_ * 0.75); }
  /* in the shade of a wood only the gaps tell one leaf from the next: they go dark, the tops stay light */
  if (uOccOn > 0.5) { float w_ = smoothstep(0.2, 0.6, sk_occ(xz).r) * (1.0 - smoothstep(9.0, 26.0, dist)); albedo *= mix(1.0, 0.62 + 0.86 * smoothstep(0.12, 0.72, a.a), w_); }
  float green_ = smoothstep(0.78, 1.06, albedo.g / max(albedo.r, 1e-3)) * smoothstep(0.35, 0.6, 1.0 - albedo.b / max(albedo.g, 1e-3));
  { float l_ = dot(albedo, vec3(0.3, 0.6, 0.1)); albedo = mix(albedo, l_ * vec3(0.66, 1.10, 0.32) * 0.8, green_ * 0.8); albedo = mix(albedo, l_ * vec3(1.16, 0.97, 0.7) * 0.7, (1.0 - green_) * 0.8); albedo *= 1.0 - 0.3 * smoothstep(0.14, 0.4, l_); albedo = max(albedo, vec3(0.034, 0.028, 0.02)); }
  }
  if (real_ > 0.004) {
    vec4 M3_ = texture(uGMap, vec3(g_uv(xz), 3.0)); vec3 tone_ = g_drift(xz, M3_.rgb * M3_.rgb); float dry_ = M3_.a;
    float edge, crown, grassy = g_pathGrass(xz, gA_, edge, crown), soil = gB_.r, way_ = (1.0 - grassy) * (1.0 - smoothstep(0.15, 0.5, soil));
    float broad_ = g_noise(xz * 0.21 + 5.0), mid_ = g_noise(xz * 0.83 + 41.0), small_ = g_noise(xz * 3.1 + 13.0);
    vec2 p = xz; scanFar = dist > 70.0;      /* it was seventeen: a road lost all its relief at the second fence post */
    float sward_ = grassy * smoothstep(0.1, 0.45, gC_.r) * (1.0 - soil); /* turf does not end at a coastline: it thins out into crumbs, roots and single tufts over a step or two */ float thin_ = clamp(sward_ + (g_noise(xz * 5.3 + 881.0) * 0.45 + g_noise(xz * 17.0 + 883.0) * 0.33 + g_noise(xz * 46.0 + 887.0) * 0.22 - 0.5) * 1.5 * (1.0 - abs(sward_ * 2.0 - 1.0)), 0.0, 1.0); thin_ = thin_ * thin_ * (3.0 - 2.0 * thin_); Scan g = Scan(vec3(0.1), 0.5, vec2(0.0), 0.95, 1.0);
    float tread = smoothstep(0.36, 0.6, mid_ * 0.55 + broad_ * 0.3 + small_ * 0.15 + 0.12 * smoothstep(0.1, -0.6, edge)) * way_;
    float stony = way_ > 0.01 ? 0.75 * smoothstep(0.46, 0.76, g_noise(xz * 0.37 + 83.0) * 0.6 + g_noise(xz * 1.3 + 7.0) * 0.4 + 0.16 * smoothstep(-0.7, -0.1, edge)) * way_ : 0.0;
    /* the bed of a way has grounds of its own: loam trodden hard with small stones in it; where it dried out after rain, cracked plates; where cattle went, lumps */
    bool bed_ = way_ > 0.3 + 0.4 * g_noise(xz * 19.0 + 3.0); float crk_ = 0.0; vec4 W4_ = g_W(xz); float soak_ = smoothstep(0.08, 0.85, W4_.z + (mid_ - 0.5) * 0.5 * smoothstep(0.0, 0.2, W4_.z) + (small_ - 0.5) * 0.25 * smoothstep(0.0, 0.2, W4_.z)) * way_, bare_ = smoothstep(0.10, 0.80, W4_.w + (mid_ - 0.5) * 0.5 * smoothstep(0.0, 0.2, W4_.w) + (small_ - 0.5) * 0.3 * smoothstep(0.0, 0.2, W4_.w)) * way_; stony = max(stony * 0.5, bare_); tread = 0.45 * smoothstep(0.40, 0.74, g_noise(xz * 0.33 + 613.0) * 0.62 + mid_ * 0.38) * way_; 
    /* where the wheels and feet go the loam is pressed smooth; on the back between them, along the sides and in stretches all over lie the crumbs, the grit and the straw they throw out */
    float rut_ = way_ > 0.01 ? g_trough(xz, gA_.r * 6.0, max(gA_.g * 4.0, 0.2)) : 0.0; tread = way_ * smoothstep(0.30, 0.62, (1.0 - rut_) * 0.42 + g_noise(xz * 0.41 + 613.0) * 0.30 + mid_ * 0.18 + small_ * 0.20 + 0.10 * smoothstep(-0.9, -0.2, edge));
    float rim_ = clamp(smoothstep(-0.5, -0.05, edge) * (1.0 - smoothstep(0.05, 0.55, edge)) * (1.0 - soil) + crown * 0.7, 0.0, 1.0), st_ = dist < 24.0 ? smoothstep(0.34, 0.72, dry_ * 0.5 + small_ * 0.5 + mid_ * 0.2) : 0.0;
    int top_ = -1;      /* the layer that shows here; below nought: lay them all, as close by */
    if (dist > 4.2) { vec2 cell_ = gl_FragCoord.xy + uGrain; dice1 = dither; dice2 = fract(dither * 7.13 + fract(52.9829189 * fract(dot(cell_.yx, vec2(0.06711056, 0.00583715))))); float d3 = fract(dice2 * 3.7 + dither), d4 = fract(dice2 * 5.3 + dither * 2.0), d5 = fract(dice2 * 9.1 + dither * 3.0);
      top_ = thin_ > dice1 ? (showing(st_ * 0.38) > d3 ? 5 : 4) : showing(rim_ * 0.85) > d3 ? 3 : showing(stony * 0.75) > d4 ? 2 : showing(tread * 0.85) > d5 ? 1 : 0; }
    if (top_ == 0 || (top_ < 0 && sward_ < 0.96)) { g = scanAt(bed_ ? 103.0 : uScanL.x, bed_ ? 2.0 : uScanZ.x * 1.15, p, dx, dy); g.c *= bed_ ? vec3(mix(0.90, 1.12, smoothstep(0.35, 0.7, broad_))) : mix(vec3(0.98, 1.09, 1.16), vec3(1.26, 1.40, 1.48), smoothstep(0.35, 0.7, broad_)); g.r = 0.95; if (bed_) { g.n *= 1.05; float l0_ = dot(g.c, vec3(0.3, 0.6, 0.1)); g.c *= pow(clamp(l0_ / 0.155, 0.4, 1.9), 0.35); } }
    /* trodden and dusty where feet go most, crumbled beside it, washed-out stones in drifts */
    if (top_ == 1 || (top_ < 0 && tread > 0.06)) { Scan d = scanAt(105.0, 2.0, p, dx, dy); d.n *= 0.75; d.c *= vec3(0.90, 1.0, 1.12); if (top_ > 0) g = d; else g = scanOver(g, d, tread * 0.85); }
    if (top_ == 2 || (top_ < 0 && stony > 0.06)) { Scan d = scanAt(uScanL.w, uScanZ.w * 0.75, p, dx, dy); d.c = mix(vec3(dot(d.c, vec3(0.3, 0.6, 0.1))), d.c, 0.6) * vec3(0.74, 0.64, 0.50); d.n *= 0.95; d.o = mix(d.o, 1.0, 0.1); if (top_ > 0) g = d; else g = scanOver(g, d, stony * 0.75); }
    if (top_ == 3 || (top_ < 0 && rim_ > 0.05)) { Scan d = scanAt(107.0, ZP, p, dx, dy); d.c *= 0.95; if (top_ > 0) g = d; else g = scanOver(g, d, rim_ * 0.85); }
    /* under the sward: low turf over dark earth, last year's straw in the dry places; its green is the green of the blades above it */
    if (top_ == 5) { g = scanAt(107.0, ZP, p, dx, dy); float q_ = dot(g.c, vec3(0.3, 0.6, 0.1)); g.c = mix(g.c, q_ * vec3(1.12, 1.0, 0.56), 0.75) * 0.62; }
    else if (top_ == 4 || (top_ < 0 && sward_ > 0.05)) {
      Scan d = scanAt(uScanL2.x, uScanZ2.x, p, dx, dy); float l_ = dot(d.c, vec3(0.3, 0.6, 0.1)) / 0.07; d.c = mix(d.c * vec3(1.0, 0.8, 0.9), tone_ * vec3(0.90, 1.03, 0.80) * l_, 0.88) * 0.64;
      if (dist < 40.0) { vec2 a_; float R_, k_ = g_tussockIn(xz, g_tussockRank(gC_.g, 0.0), 1.0, a_, R_).x; d.c *= mix(1.12, 0.60, smoothstep(-0.05, 0.55, k_)); }      /* the turf between the tussocks is open to the light, the floor under one is not */
      if (top_ < 0 && st_ > 0.1) { Scan e = scanAt(107.0, ZP, p, dx, dy); { float q_ = dot(e.c, vec3(0.3, 0.6, 0.1)); e.c = mix(e.c, q_ * vec3(1.12, 1.0, 0.56), 0.75) * 0.62; } d = scanOver(d, e, st_ * 0.38); }
      { float l1_ = dot(d.c, vec3(0.3, 0.6, 0.1)), lack_ = 1.0 - smoothstep(0.30, 0.72, sward_); d.c = mix(d.c, vec3(1.18, 0.98, 0.68) * mix(0.105, l1_ * 1.5, 0.55), 0.80 * lack_); }
      if (top_ > 0) g = d; else g = scanMix(g, d, thin_);
    }
    /* Earth that is walked on every day is not rubble: feet, hooves and rain have pressed it to one smooth warm skin, and the stones show only in drifts where the skin is worn through or the wheels have
       pushed them (K_roadPacked). Their place comes from the land, not from the photograph, so nothing repeats */
    float drift_ = way_ > 0.02 ? smoothstep(0.56, 0.74, broad_ * 0.55 + mid_ * 0.33 + 0.22 * smoothstep(-0.8, -0.1, edge) * smoothstep(0.4, 0.0, abs(edge)) + 0.30 * bare_) : 0.0, packed_ = way_ * (1.0 - till_) * (1.0 - 0.85 * drift_) * K_roadPacked;
    if (packed_ > 0.01) { float l_ = dot(g.c, vec3(0.3, 0.6, 0.1)), skin_ = 0.150 * (0.90 + 0.20 * mid_) * (0.93 + 0.14 * small_);
      g.c = mix(g.c, vec3(1.16, 0.98, 0.72) * mix(skin_, l_, 0.26), 0.86 * packed_); g.n *= 1.0 - 0.66 * packed_; g.o = mix(g.o, 1.0, 0.70 * packed_); }
    grained(g, p, dx, dy, (1.0 - smoothstep(2.2, 5.0, dist)) * 0.8);
    if (dist < 26.0) { float near_ = 0.0; for (int i = 0; i < 4; i++) { float a_ = float(i) * 1.5708 + 0.6; vec2 o_ = vec2(cos(a_), sin(a_)); near_ += smoothstep(0.1, 0.5, g_B(xz + o_ * 1.6).g) * 0.16 + smoothstep(0.1, 0.5, g_B(xz + o_ * 4.2).g) * 0.09; }
      if (near_ > 0.02) strewn(g, p, near_ * mix(0.35, 1.1, small_ * 0.5 + mid_ * 0.5), dx, dy, 1.0 - smoothstep(16.0, 26.0, dist)); }
    vec2 sl_; g_height(xz, sl_); vec2 base_ = sl_; float hol_ = 0.0, groove_ = 0.0;
    if (dist < 28.0) {
      const float e_ = 0.045, r_ = 0.2; vec4 f0_ = g_fine(xz); groove_ = f0_.g;
      sl_ += vec2(g_fine(xz + vec2(e_, 0.0)).r - g_fine(xz - vec2(e_, 0.0)).r, g_fine(xz + vec2(0.0, e_)).r - g_fine(xz - vec2(0.0, e_)).r) / (2.0 * e_);
      hol_ = (g_fine(xz + vec2(r_, 0.0)).r + g_fine(xz - vec2(r_, 0.0)).r + g_fine(xz + vec2(0.0, r_)).r + g_fine(xz - vec2(0.0, r_)).r) * 0.25 - f0_.r;
      /* a ridge of two fingers throws its shadow into the rut beside it: too small for the shadow maps, so the ray is walked here */
      vec2 sun_ = uSunDir.xz / max(length(uSunDir.xz), 1e-3); float up_ = uSunDir.y / max(length(uSunDir.xz), 1e-3) - dot(base_, sun_), over_ = 0.0;
      if (dist < 17.0) for (int i = 1; i <= 4; i++) { float t_ = 0.034 * float(i) * (1.0 + 0.5 * float(i)); over_ = max(over_, g_fine(xz + sun_ * t_).r - f0_.r - t_ * up_); }
      shut = max(shut, smoothstep(0.0, 0.034, over_) * 0.62 * real_);
    }
    /* farther than the fine relief reaches the road keeps its form: the same troughs and backs, in the light at least */
    if (dist > 21.0 && dist < 190.0 && way_ > 0.05) { float fk_ = smoothstep(21.0, 28.0, dist) * (1.0 - smoothstep(130.0, 190.0, dist)) * way_ * (1.0 - till_), e_ = 0.2 + dist * 0.002; sl_ += vec2(g_formAt(xz + vec2(e_, 0.0)) - g_formAt(xz - vec2(e_, 0.0)), g_formAt(xz + vec2(0.0, e_)) - g_formAt(xz - vec2(0.0, e_))) / (2.0 * e_) * mix(1.5, 0.8, smoothstep(24.0, 60.0, dist)) * fk_; }
    /* what has been washed into the hollows is dark and damp; the crust between them is bleached by the sun */
    float town_ = g_town(xz), wetland_ = smoothstep(0.36, 0.58, g_noise(xz * 0.047 + 19.0) + 0.05 * town_), rutted_ = min(groove_, 1.0) * (1.0 - till_) * way_;
    float damp_ = clamp(hol_ * 15.0 + rutted_ * mix(0.20, 0.38, wetland_), 0.0, 1.0) * way_, bleach_ = clamp(-hol_ * 14.0, 0.0, 1.0) * way_;
    g.c *= mix(vec3(1.0), vec3(0.60, 0.545, 0.48), damp_) * (1.0 + 0.2 * bleach_); g.o *= 1.0 - 0.45 * clamp(hol_ * 24.0, 0.0, 1.0);
    /* where feet and wheels go the earth is pressed dark and brown; along the sides lies its pale dust. In some hollows
       the last rain has not dried: mud there, and in the deepest of them still a little water */
    float trod_ = smoothstep(-0.05, -0.7, edge + (mid_ - 0.5) * 0.5) * way_, hwP_ = max(gA_.g * 4.0, 0.2), sump_ = groove_ > 1.0 ? (groove_ - 2.0) * 0.05 : -1.0;
    /* past the window of the fine relief only the rough place is known */
    if (false) { float out_ = smoothstep(22.0, 27.0, dist); if (out_ > 0.0) sump_ = mix(max(sump_, -0.1), (g_puddle(xz, g_tracks(xz, gA_.r * 6.0, hwP_), hwP_) * (1.0 - smoothstep(0.035, 0.085, length(base_))) - 0.45) * 0.1, out_); }
    /* crumbs and little stones finer than the relief stand out of the shallows, and the mud about the water is soaked: darkest at its edge, dry a hand further up */
    float lap_ = sump_ - (g.h - 0.5) * 0.020 * (1.0 - smoothstep(8.0, 18.0, dist)) - (g_noise(xz * 23.0 + 3.0) - 0.5) * 0.007, mire_ = smoothstep(-0.050, -0.004, lap_ + (small_ - 0.5) * 0.02), pud_ = smoothstep(-0.5, 0.5, lap_ / max(fwidth(lap_), 0.0006)), clear_ = exp(-max(lap_, 0.0) * 44.0);
    vec3 c_ = g.c * mix(vec3(1.0), mix(vec3(0.84, 0.815, 0.765), vec3(0.655, 0.615, 0.545), trod_ * (0.45 + 0.8 * mid_)), way_) * mix(vec3(0.80, 0.745, 0.63), vec3(1.0), max(way_, 0.25 * smoothstep(0.5, 1.0, sward_))) /* the earth under thin grass is the same earth the yard is made of, a little moister: at half its light it lay there as dark maps */ * mix(vec3(1.0), vec3(0.43, 0.375, 0.31), mire_) * (0.86 + 0.28 * broad_) * mix(0.42, 1.12, smoothstep(0.15, 0.9, g.o));
    /* the bands the wheels have run: fine grey silt, pressed smooth and still a little damp, drawn out along the way; the ribs between them brown, lumpy and full of grit */
    float silt_ = 0.0;
    /* the wet stretches are dark, heavy and a little shiny; where stone has come through it is greyer and rough; what lies between is dry and pale */
    c_ *= mix(vec3(1.0), vec3(0.66, 0.625, 0.57), soak_ * 0.75) * mix(vec3(1.0), vec3(0.90, 0.92, 0.95), bare_ * 0.8) * (1.0 + 0.14 * way_ * (1.0 - soak_) * (1.0 - bare_) * smoothstep(0.4, 0.7, broad_)); g.r = mix(g.r, 0.80, soak_ * 0.85); g.n *= 1.0 - 0.25 * bare_; { float lg_ = dot(g.c, vec3(0.3, 0.6, 0.1)); c_ *= mix(1.0, clamp(pow(0.16 / max(lg_, 0.03), 0.45), 0.8, 1.7), 0.75 * bare_); }      /* stones lying in dust: the dust fills the dark between them */
    /* No street is of one colour. Long stretches stay dark with damp under eaves and trees, others are bleached to dust; before the gates straw and dung are trodden in;
       and from the sides a thin green film of knotgrass creeps over the earth */
    if (way_ > 0.02) {
      float dk_ = smoothstep(0.46, 0.66, g_noise(xz * 0.105 + 701.0) * 0.62 + mid_ * 0.26 + small_ * 0.12), du_ = smoothstep(0.52, 0.72, g_noise(xz * 0.15 + 711.0) * 0.66 + g_noise(xz * 1.6 + 713.0) * 0.34), sw_ = smoothstep(0.54, 0.70, g_noise(xz * 0.21 + 721.0) * 0.6 + small_ * 0.25 + g_noise(xz * 8.0 + 723.0) * 0.15) * town_, fi_ = smoothstep(-1.05, -0.10, edge + (mid_ - 0.5) * 1.1 + (small_ - 0.5) * 0.5) * smoothstep(0.34, 0.60, g_noise(xz * 0.43 + 731.0) * 0.6 + small_ * 0.4);
      c_ *= mix(vec3(1.0), vec3(0.66, 0.625, 0.575), dk_ * 0.85 * way_) * (1.0 + 0.16 * du_ * (1.0 - dk_) * way_); float l3_ = dot(c_, vec3(0.3, 0.6, 0.1));
      c_ = mix(c_, l3_ * vec3(1.16, 0.97, 0.62) * 0.86, sw_ * 0.6 * way_); c_ = mix(c_, l3_ * vec3(1.02, 1.02, 0.66) * 0.72, fi_ * 0.50 * way_);
    }
    /* dry loam: warm brown, pale where the crust is whole, darker and grainy where it has crumbled */
    c_ *= mix(vec3(1.0), vec3(1.07, 1.09, 1.06) * mix(0.80, 1.12, g_crust(xz)), way_);
    if (way_ > 0.05 && dist < 170.0) {
      float hw_ = max(gA_.g * 4.0, 0.2); if (hw_ > 0.55) {
        vec4 tr_ = g_tracks(xz, gA_.r * 6.0, hw_); float main_ = mix(0.4, 1.0, smoothstep(0.90, 1.08, hw_)) * mix(1.0, 0.65, g_core(xz)) * way_; silt_ = tr_.x * main_ * mix(0.42, 1.0, smoothstep(0.30, 0.58, g_noise(xz * 1.15 + 301.0) * 0.6 + g_noise(xz * 4.3 + 307.0) * 0.4));
        float l_ = dot(c_, vec3(0.3, 0.6, 0.1)), wetb_ = smoothstep(0.40, 0.62, g_noise(xz * 0.085 + tr_.z * 43.0)) * 0.8, score_ = g_noise(vec2(tr_.w * 34.0 + g_noise(xz * 0.8) * 3.0, dot(xz, vec2(0.57, -0.82)) * 0.9)) - 0.5;
        vec3 silt = mix(vec3(l_), vec3(0.132, 0.110, 0.087), 0.72) * vec3(1.05, 1.0, 0.94) * (1.0 + score_ * 0.30) * mix(1.12, 0.74, wetb_);
        c_ = mix(c_, silt, silt_ * 0.42); g.n *= 1.0 - 0.28 * silt_; g.o = mix(g.o, 1.0, silt_ * 0.4); g.r = mix(g.r, mix(0.86, 0.66, wetb_), silt_);
        c_ *= 1.0 - 0.10 * tr_.y * main_;
        /* the trough is trodden dark and a little damp, the backs and shoulders are dry and pale: the form is seen in the colour too, also where no sun falls */
        { float l_ = gA_.r * 6.0 + (g_noise(xz * 0.19 + 41.0) - 0.5) * 0.34 + (g_noise(xz * 0.55 + 43.0) - 0.5) * 0.42, a_ = (l_ - min(0.74, max(hw_, 0.9) * 0.62)) / (0.30 + 0.28 * g_noise(xz * 0.5 + 53.0)); c_ *= mix(vec3(1.04, 1.035, 1.02), vec3(0.84, 0.815, 0.785), exp(-a_ * a_) * main_ * smoothstep(0.18, 0.75, g_noise(xz * 0.37 + 45.0)) * (0.5 + 0.5 * g_noise(xz * 1.7 + 49.0))); } { vec2 sc_ = g_scores(xz, tr_.w, hw_) * smoothstep(0.7, 1.0, hw_) * way_; c_ *= mix(vec3(1.0), vec3(0.86, 0.83, 0.80), sc_.x * 0.8) * (1.0 + 0.10 * sc_.y); } 
        
      }
    }
    /* stones bared by the wheels: the same grey-brown as the earth about them, dust and dirt on their backs */
    if (dist < 0.0) {
      vec4 cb = g_stoneAt(xz); float st = smoothstep(0.30, 0.62, cb.x + (g_noise(xz * 23.0) - 0.5) * 0.35) * way_ * (1.0 - pud_) * (1.0 - smoothstep(18.0, 26.0, dist));
      if (cb.x > 0.01) {
        Scan k_ = scanCopy(uSide.y, uSideSizes.y * 0.34, p, floor(cb.y * 53.0), dx, dy); float l_ = clamp(dot(k_.c, vec3(0.3, 0.6, 0.1)) / 0.13, 0.5, 1.5);
        vec3 rock = mix(vec3(0.082, 0.073, 0.060), vec3(0.112, 0.093, 0.071), fract(cb.y * 17.3)) * (0.8 + 0.4 * fract(cb.y * 7.7)) * l_;
        rock = mix(rock, c_, 0.25 + 0.4 * smoothstep(0.3, 0.7, small_));
        c_ *= 1.0 - 0.3 * smoothstep(0.02, 0.3, cb.x) * (1.0 - st);
        c_ = mix(c_, rock, st); g.n = mix(g.n, k_.n * 0.9, st); g.r = mix(g.r, 0.85, st); sl_ -= cb.zw * 0.8 * st * smoothstep(0.1, 0.5, length(cb.zw));
      }
    }
    /* Loam in summer is a warm tan, and it keeps its colour in the shade: the photographs were dried to grey dust, and the light of the sky took the rest. Dry crust is pale, what lies lower and what the last
       rain left wet is brown and dark. Along the sides lies dust the wheels have thrown there; in it and on the back between the ruts the small stones are bared, each with its own shade (K_road…, 05d-desk-materialy) */
    if (way_ > 0.02 && K_roadWarm > 0.0) {
      float l_ = dot(c_, vec3(0.3, 0.6, 0.1)), low_ = clamp(max(max(damp_, soak_), mire_), 0.0, 1.0), dust_ = smoothstep(-0.75, -0.15, edge + (mid_ - 0.5) * 0.5) * (1.0 - low_) * smoothstep(0.30, 0.62, small_ * 0.5 + broad_ * 0.5 + 0.08);
      vec3 loam_ = mix(vec3(1.31, 0.985, 0.485), vec3(1.40, 0.97, 0.42), low_); loam_ = mix(loam_, vec3(1.23, 1.0, 0.56), dust_ * 0.8);
      c_ = mix(c_, l_ * loam_ * mix(1.0, 1.10, dust_), K_roadWarm * way_ * (1.0 - 0.45 * bare_));
      if (dist < 30.0 && K_roadStone > 0.0) {
        float seen_ = 1.0 - smoothstep(14.0, 30.0, dist), much_ = smoothstep(0.34, 0.68, g_noise(xz * 0.62 + 811.0) * 0.5 + small_ * 0.2 + 0.30 * smoothstep(-0.9, -0.1, edge) + 0.15 * (1.0 - rut_)) * (1.0 - 0.75 * silt_) * way_ * mix(0.55, 1.5, drift_) * K_roadStone * seen_;
        for (int i = 0; i < 2; i++) { float cell_ = i == 0 ? 0.047 : 0.105; vec2 q_ = xz / cell_ + float(i) * 31.7, j_ = floor(q_); vec4 h_ = g_hash4(uvec2(ivec2(j_) + 65536), uint(7 + i)); if (h_.x > much_ * (i == 0 ? 0.50 : 0.16)) continue;
          vec2 d_ = q_ - j_ - 0.5 - (h_.yz - 0.5) * 0.36; float t_ = h_.w * 6.2832, r_ = 0.10 + 0.16 * fract(h_.w * 17.0) * fract(h_.w * 17.0); d_ = vec2(d_.x * cos(t_) + d_.y * sin(t_), d_.y * cos(t_) - d_.x * sin(t_)) * vec2(1.0, 1.0 + 0.5 * fract(h_.y * 7.0)); float w_ = atan(d_.y, d_.x + 1e-5), a_ = length(d_) / r_ * (1.0 + 0.16 * sin(w_ * 2.0 + h_.y * 40.0) + 0.12 * sin(w_ * 5.0 + h_.z * 60.0)), wide_ = most / cell_ / r_, soft_ = clamp(wide_, 0.12, 0.7), on_ = (1.0 - smoothstep(1.0 - soft_, 1.0 + soft_, a_)) * (1.0 - smoothstep(0.45, 1.1, wide_));      /* what is smaller than a point of the picture is not drawn: it would only glitter */
          c_ *= 1.0 - 0.45 * (1.0 - smoothstep(0.9, 1.5, a_)) * (1.0 - on_) * min(much_, 1.0) * (1.0 - smoothstep(0.45, 1.1, wide_)); if (on_ <= 0.0) continue;
          vec3 st_c = mix(vec3(0.092, 0.082, 0.066), vec3(0.190, 0.168, 0.128), h_.z * h_.z) * (0.7 + 0.6 * g_noise(xz * 260.0)); c_ = mix(c_, mix(st_c, c_, 0.35 + 0.35 * fract(h_.w * 5.0)) * (1.0 - 0.35 * min(a_ * a_, 1.0)), on_); g.n = mix(g.n, d_ / r_ * 0.55, on_ * (1.0 - smoothstep(0.004, 0.012, most))); g.o = mix(g.o, 1.0, on_); g.r = mix(g.r, 0.84, on_); }
      }
    }
    /* ploughland: wet, dark and smooth where the share has just turned it, grey-brown and crumbling on the ridges the sun has dried */
    if (till_ > 0.01) {
      float p_ = g_slice(across_), fine = 1.0 - smoothstep(0.05, 0.16, most * 0.5 + least * 0.5), far_f = 1.0 - smoothstep(20.0, 27.0, dist); p_ = mix(0.52, p_, fine);
      Scan e = scanAt(uScanL.x, uScanZ.x * 0.9, p, dx, dy); float l_ = pow(clamp(dot(e.c, vec3(0.3, 0.6, 0.1)) / 0.062, 0.3, 2.0), 0.62), sun_ = smoothstep(0.3, 0.85, p_ * 0.38 + small_ * 0.34 + broad_ * 0.32 + (mid_ - 0.5) * 0.4);
      vec3 t_ = mix(vec3(0.052, 0.036, 0.023), vec3(0.098, 0.074, 0.05), sun_) * mix(1.0, l_, 0.85); t_ *= mix(0.8, 1.0, smoothstep(0.0, 0.45, p_));      /* the furrow is a shade darker, not a drawn line */
      /* roots, old stubble and weeds the plough has turned under, showing here and there */
      t_ = mix(t_, vec3(0.16, 0.127, 0.07) * l_, 0.5 * smoothstep(0.74, 0.86, g_noise(xz * vec2(7.0, 19.0) + 331.0)) * smoothstep(0.5, 0.7, mid_));
      c_ = mix(c_, t_, till_); g.n = mix(g.n, e.n * 0.8, till_); g.r = mix(g.r, mix(0.72, 0.95, sun_), till_); g.o = mix(g.o, e.o * mix(0.45, 1.0, smoothstep(0.0, 0.5, p_)), till_);
      if (fine > 0.01 && far_f < 1.0) { float q; const float e_ = 0.05; float sx, sz; { float a1, a2; g_tilled(xz + vec2(e_, 0.0), a1); g_tilled(xz - vec2(e_, 0.0), a2); sx = g_slice(a1) - g_slice(a2); g_tilled(xz + vec2(0.0, e_), a1); g_tilled(xz - vec2(0.0, e_), a2); sz = g_slice(a1) - g_slice(a2); } sl_ += vec2(sx, sz) / (2.0 * e_) * 0.065 * (1.0 - far_f) * fine * till_; }
    }
    vec3 Nr_ = normalize(vec3(-sl_.x, 1.0, -sl_.y)); vec3 T_ = normalize(vec3(1.0, 0.0, 0.0) - Nr_ * Nr_.x), B_ = cross(T_, Nr_); vec2 t_ = g.n * 1.7 * (1.0 + 0.35 * smoothstep(10.0, 30.0, dist)) * (1.0 - smoothstep(50.0, 150.0, dist) * 0.7);
    vec3 N_ = normalize(T_ * t_.x + B_ * t_.y + Nr_);
    /* the crumbs of the way are finer than a pixel from a dozen steps on, and what was left was smooth as wax. From there the same ground is laid over it once more, larger: clods, trodden patches and stones of a hand's breadth, which is what one sees of a road at twenty to a hundred steps */
    if (way_ > 0.05 && dist > 4.5 && dist < 170.0) { float f_ = smoothstep(4.5, 13.0, dist) * (1.0 - smoothstep(100.0, 170.0, dist)) * way_ * (1.0 - till_), big_ = smoothstep(18.0, 45.0, dist); vec3 w_ = vec3(0.3, 0.6, 0.1);
      Scan m_ = scanAt(105.0, 7.0, p, dx, dy); float l_ = dot(m_.c, w_) / 0.115;
      c_ *= mix(1.0, clamp(l_, 0.55, 1.35), mix(0.70, 0.34, big_) * f_); g.n += m_.n * mix(0.55, 0.30, big_) * f_; g.o *= mix(1.0, m_.o, mix(0.6, 0.3, big_) * f_);
      /* What is left of a road at fifty steps runs along it, never across: two pale bands where the wheels go, the trodden back between them, and shoulders that darken and green over before the turf begins */
      if (big_ > 0.0) { float hw_ = max(gA_.g * 4.0, 0.3), l2_ = gA_.r * 6.0 + (mid_ - 0.5) * 0.30 + (small_ - 0.5) * 0.16, lane_ = exp(-pow((l2_ - hw_ * 0.48) / max(0.26, hw_ * 0.20), 2.0)), side_ = smoothstep(0.62, 1.04, l2_ / hw_), q_ = dot(c_, w_);
        c_ = mix(c_, mix(c_, q_ * vec3(0.96, 1.02, 0.60) * 0.66, side_ * 0.85) * mix(0.80, 1.10, lane_), big_ * smoothstep(0.45, 0.8, hw_)); } }
    /* from some way off the crumbs run together and a road turns into one pale ribbon: what is darker there by damp, wheels and feet is kept apart from the dust */
    { float far_ = smoothstep(12.0, 45.0, dist) * way_ * (1.0 - till_); c_ *= mix(1.0, pow(clamp(dot(c_, vec3(0.3, 0.6, 0.1)) / 0.105, 0.45, 1.6), 0.65) * 0.94, far_); }
    if (uOccOn > 0.5) { float wd_ = smoothstep(0.2, 0.55, sk_occ(xz).r); c_ = mix(c_, dot(c_, vec3(0.3, 0.6, 0.1)) * vec3(0.64, 0.54, 0.41), wd_ * 0.8); }
    /* the fine relief of the mesh keeps its shape under the picture's own */
    c_ = mix(c_, mix(vec3(0.036, 0.0275, 0.0165) * (0.75 + 0.5 * mid_), c_ * 0.85, clear_), pud_);
    albedo = mix(albedo, c_, real_); N = normalize(mix(N, normalize(N_ + (N - Ng) * 0.0), real_)); N = normalize(mix(N, vec3(0.0, 1.0, 0.0), pud_ * 0.985 * real_)); b.z = mix(b.z, mix(mix(mix(0.94, g.r, silt_), 0.74, smoothstep(0.35, 1.0, mire_)), 0.055, pud_), real_); b.w = mix(b.w, mix(0.45, 1.0, g.o), real_);
  }
  float rooty_ = 0.0;      /* where a root lies: it is wood, not a bank of earth */
  if (floor_ > 0.004) {
    /* ---- the floor of a wood ----
       Last autumn's leaves, whole and rust brown, over last year's, which are half earth already; black mould where boar, feet
       or water opened it; moss that has grown over stones, roots and old wood; under spruce more needles than leaves. Each
       lies over the next by its own height: leaves end at leaves, and earth fills between them */
    vec4 fine_ = g_fine(xz); int kind_ = int(g_Cn(xz).a * 7.97); vec2 p = xz; scanFar = dist > 24.0;
    float edge, crown, grassy = g_pathGrass(xz, gA_, edge, crown), path_ = 1.0 - smoothstep(-0.45, 0.35, edge);
    float b1 = g_noise(xz * 0.19 + 5.0), b2 = g_noise(xz * 0.71 + 41.0), b3 = g_noise(xz * 2.3 + 13.0), b4 = g_noise(xz * 6.7 + 29.0);
    float needles_ = kind_ == 7 ? 0.85 : kind_ == 3 ? 0.45 : 0.1;
    float open_ = clamp(smoothstep(0.56, 0.74, b2 * 0.5 + b3 * 0.35 + b4 * 0.15) * 0.85 + path_ * (0.55 + 0.75 * smoothstep(0.3, 0.6, b2 * 0.6 + b3 * 0.4)), 0.0, 1.0);
    float green = g_mossy(xz, gB_.b) * (1.0 - path_);
    float spiky_ = smoothstep(0.40, 0.60, (b1 * 0.35 + b2 * 0.35 + b3 * 0.2 + b4 * 0.1) + (needles_ - 0.5) * 0.75);
    /* near by the eye looks between the leaves: its ray is followed down until it meets one, and from there another
       towards the sun, so a curled leaf hides what lies behind it and throws its own small shadow */
    if (dist < 8.0) {
      float L_ = open_ > 0.55 ? 2.0 : green > 0.5 ? 1.0 : spiky_ > 0.5 ? 6.0 : 0.0, Z_ = ZP, deep_ = (L_ == 2.0 ? 0.026 : L_ == 1.0 ? 0.046 : L_ == 6.0 ? 0.032 : 0.044) * (1.0 - smoothstep(5.0, 8.0, dist)), at_ = 0.0, h_ = floorTop(L_, Z_, p, dx, dy), hp_ = h_; vec2 go_ = -V.xz / max(V.y, 0.28) * deep_;
      for (int i = 0; i < 9; i++) { if (1.0 - h_ <= at_) break; at_ += 1.0 / 9.0; hp_ = h_; h_ = floorTop(L_, Z_, p + go_ * at_, dx, dy); }
      if (at_ > 0.0) { float over_ = at_ - (1.0 - h_), was_ = (1.0 - hp_) - (at_ - 1.0 / 9.0); at_ -= 1.0 / 9.0 * clamp(over_ / max(over_ + was_, 1e-3), 0.0, 1.0); } p += go_ * at_;
      vec2 sl = uSunDir.xz / max(uSunDir.y, 0.25) * deep_; float hid = 0.0; for (int i = 1; i <= 4; i++) { float k = float(i) / 4.0 * max(at_, 0.12); hid = max(hid, floorTop(L_, Z_, p + sl * k, dx, dy) - (1.0 - at_ + k) - 0.03); } shut = max(shut, smoothstep(0.0, 0.2, hid) * 0.75 * floor_);
    }
    int top_ = -1; dice1 = -1.0;
    if (dist > 5.5) { float q0 = fract(52.9829189 * fract(dot(gl_FragCoord.yx + uGrain, vec2(0.06711056, 0.00583715)))); dice1 = dither; dice2 = fract(dither * 7.13 + q0); float d3 = fract(dice2 * 3.7 + dither), d4 = fract(dice2 * 5.3 + dither * 2.0), d5 = fract(dice2 * 9.1 + dither * 3.0);
top_ = showing(green * 0.95) > d3 ? 1 : showing(open_ * 0.9) > d4 ? 2 : showing(spiky_) > d5 ? 3 : 0; }
    Scan g = Scan(vec3(0.05), 0.5, vec2(0.0), 0.95, 1.0);
    /* four grounds out of the forge (tools/ground): beech litter, needles, bare mould, moss. Each lies over the next by its true height, so moss closes over twigs and leaves drift into the hollows of the mould */
    if (top_ == 0 || (top_ < 0 && spiky_ < 0.95)) g = scanAt(100.0, ZP, p, dx, dy);
    if (top_ == 3 || (top_ < 0 && spiky_ > 0.05)) { Scan d = scanAt(106.0, ZP, p, dx, dy); d.c *= vec3(0.93, 0.84, 0.70) * mix(0.78, 1.10, b3); if (top_ > 0) g = d; else g = scanOver(g, d, spiky_); }
    if (top_ == 2 || (top_ < 0 && open_ > 0.05)) { Scan d = scanAt(102.0, ZP, p, dx, dy); d.c *= mix(0.72, 0.95, b1) * vec3(0.95, 1.0, 1.06); if (top_ > 0) g = d; else g = scanOver(g, d, open_ * 0.9); }
    if (top_ == 1 || (top_ < 0 && green > 0.05)) { Scan d = scanAt(101.0, ZP, p, dx, dy); d.c *= mix(0.78, 1.08, b4 * 0.4 + b2 * 0.6); if (top_ > 0) g = d; else g = scanOver(g, d, green * 0.95); }
    grained(g, p, dx, dy, 1.0 - smoothstep(2.2, 5.0, dist));
    /* dead leaves and needles are copper, in the sun as in the shade: beside the pictures of the model ours stood pale as straw wherever the sun lay on them */
    { float l_ = dot(g.c, vec3(0.3, 0.6, 0.1)), dead_ = 1.0 - smoothstep(0.94, 1.08, g.c.g / max(g.c.r, 1e-4)); g.c = mix(g.c, l_ * vec3(1.46, 0.90, 0.50) * mix(0.80, 1.08, smoothstep(0.02, 0.12, l_)), 0.62 * dead_); }
    if (dist < 26.0) strewn(g, p, mix(0.16, 0.62, max(open_, green * 0.6)) * mix(0.45, 1.25, b3) * (1.0 - 0.6 * path_), dx, dy, 1.0 - smoothstep(16.0, 26.0, dist));
    /* a dead leaf in the sun is brown, not cream, and in the shade brown, not a pinkish grey */
    { float l_ = dot(g.c, vec3(0.3, 0.6, 0.1)), q_ = g.c.g / max(g.c.r, 1e-4), dead_ = max(1.0 - smoothstep(0.96, 1.10, q_), smoothstep(0.55, 0.75, g.c.b / max(g.c.g, 1e-4)) * (1.0 - smoothstep(1.12, 1.22, q_))); g.c = mix(g.c, mix(g.c, l_ * vec3(1.24, 0.97, 0.46), K_litterTone) * K_litterLight, dead_); }      /* a leaf of the year before last is grey, not green, however it lies */
    /* below the trees that bore: a drift here and there, thick in the middle, gone three steps on */
    if (dist < 16.0 && K_mast > 0.0) { float bore = smoothstep(0.50, 0.70, g_noise(xz * 0.27 + 137.0) * 0.72 + b3 * 0.28) * (1.0 - smoothstep(11.0, 16.0, dist)) * (1.0 - 0.7 * green) * (1.0 - 0.8 * path_); if (bore > 0.02) mastLayer(xz, max(least, most * 0.45), 0.42 * bore * K_mast, kind_ == 7 ? 1.0 : kind_ == 3 ? 0.55 : 0.0, g.c, g.n); }
    vec2 sl_; g_height(xz, sl_); float hol_ = 0.0;
    if (dist < 28.0) { const float e_ = 0.045, r_ = 0.22; sl_ += vec2(g_fine(xz + vec2(e_, 0.0)).r - g_fine(xz - vec2(e_, 0.0)).r, g_fine(xz + vec2(0.0, e_)).r - g_fine(xz - vec2(0.0, e_)).r) / (2.0 * e_);
      hol_ = (g_fine(xz + vec2(r_, 0.0)).r + g_fine(xz - vec2(r_, 0.0)).r + g_fine(xz + vec2(0.0, r_)).r + g_fine(xz - vec2(0.0, r_)).r) * 0.25 - fine_.r; }
    /* a root: grey-brown bark drawn out along it, worn where feet go, mossy above, leaves and black earth heaped against it */
    float root_ = clamp(-fine_.b, 0.0, 1.0);
    if (root_ > 0.02) {
      vec2 f2 = vec2(g_fine(xz + vec2(0.05, 0.0)).b - g_fine(xz - vec2(0.05, 0.0)).b, g_fine(xz + vec2(0.0, 0.05)).b - g_fine(xz - vec2(0.0, 0.05)).b); vec2 across = normalize(f2 + 1e-5);
      /* its skin is the bark of the trees about, laid on from three sides. Drawn out along the root by its own direction, the pattern ran together wherever that turned, and the root stood there like wet clay */
      vec3 w3_ = pow(abs(normalize(vec3(-sl_.x, 1.0, -sl_.y))), vec3(4.0)), ddx_ = dFdx(vPos) * 1.1, ddy_ = dFdy(vPos) * 1.1, q3_ = vPos * 1.1; w3_ /= w3_.x + w3_.y + w3_.z; float Lb_ = kind_ == 7 || kind_ == 3 ? uRootBark.y : uRootBark.x;
      vec4 bx_ = textureGrad(uAlbedo, vec3(q3_.zy, Lb_), ddx_.zy, ddy_.zy), by_ = textureGrad(uAlbedo, vec3(q3_.xz, Lb_), ddx_.xz, ddy_.xz), bz_ = textureGrad(uAlbedo, vec3(q3_.xy, Lb_), ddx_.xy, ddy_.xy), bk_ = bx_ * w3_.x + by_ * w3_.y + bz_ * w3_.z;
      float fur = clamp(dot(bk_.rgb, vec3(0.3, 0.6, 0.1)) / max(dot(textureLod(uAlbedo, vec3(0.5, 0.5, Lb_), 9.0).rgb, vec3(0.3, 0.6, 0.1)), 0.01) * 0.5, 0.0, 1.0), k = smoothstep(0.30, 0.52, root_ + (0.5 - g.h) * 0.3 + (b4 - 0.5) * 0.2), mossy_ = smoothstep(0.5, 0.7, b3 * 0.6 + b4 * 0.4) * (1.0 - path_);
      g.c *= 1.0 - 0.55 * smoothstep(0.05, 0.28, root_) * (1.0 - k);
      vec3 rind = mix(vec3(0.026, 0.021, 0.016), vec3(0.094, 0.080, 0.062), smoothstep(0.15, 0.85, fur)) * (kind_ == 7 || kind_ == 3 ? 0.85 : 1.15) * mix(0.75, 1.1, b3); rind = mix(rind, mix(vec3(0.026, 0.034, 0.008), vec3(0.07, 0.076, 0.018), fur), mossy_ * 0.8);
      g.c = mix(g.c, rind, k); g.n = mix(g.n, (textureGrad(uSurface, vec3(q3_.xz, Lb_), ddx_.xz, ddy_.xz).rg * 2.0 - 1.0) * 1.2, k); g.r = mix(g.r, 0.8, k); g.o = mix(g.o, 0.6 + 0.5 * fur, k);
    }
    float damp_ = clamp(hol_ * 16.0, 0.0, 1.0), mire_ = path_ * smoothstep(0.6, 0.76, g_noise(xz * 0.62 + 141.0) + (b3 - 0.5) * 0.14) * smoothstep(0.42, 0.62, g_noise(xz * 0.047 + 19.0));
    vec3 c_ = g.c * mix(0.40, 1.10, smoothstep(0.15, 0.95, g.o)) * (1.0 - 0.36 * damp_) * (0.84 + 0.32 * b1) * mix(vec3(1.0), vec3(0.56, 0.48, 0.38), mire_);
    vec3 Nr_ = normalize(vec3(-sl_.x, 1.0, -sl_.y)), T_ = normalize(vec3(1.0, 0.0, 0.0) - Nr_ * Nr_.x), B_ = cross(T_, Nr_); vec2 t_ = g.n * 2.0 * (1.0 - smoothstep(22.0, 70.0, dist) * 0.7);
    { rooty_ = smoothstep(0.16, 0.42, root_) * floor_; float b_ = smoothstep(0.84, 0.72, Ng.y) * (1.0 - rooty_); c_ = mix(c_, dot(c_, vec3(0.3, 0.6, 0.1)) * vec3(1.22, 0.97, 0.72), b_ * 0.85); } albedo = mix(albedo, c_, floor_); N = normalize(mix(N, normalize(T_ * t_.x + B_ * t_.y + Nr_), floor_)); b.z = mix(b.z, mix(max(g.r, 0.9), 0.84, mire_), floor_); b.w = mix(b.w, mix(0.42, 1.0, g.o) * (1.0 - 0.3 * damp_), floor_);
  }
  /* what is neither way nor leaves under the crowns: bare stony ground. It was as pale as out on the rocks, and a fleck of sun burnt it white */
  if (uOccOn > 0.5 && K_greyGround > 0.0) { float w_ = smoothstep(0.12, 0.40, sk_occ(xz).r) * (1.0 - clamp(floor_ + real_, 0.0, 1.0)) * K_greyGround, l_ = dot(albedo, vec3(0.3, 0.6, 0.1)); w_ *= 1.0 - smoothstep(1.02, 1.12, albedo.g / max(albedo.r, 1e-4)); albedo = mix(albedo, l_ * vec3(1.20, 0.96, 0.58) * mix(1.0, 0.58, smoothstep(0.05, 0.16, l_)), w_); }
  /* a sheet seen from above runs out of points on a bank or a cliff: their grain is read from the side */
  float steep = smoothstep(0.86, 0.7, Ng.y) * (1.0 - rooty_);
  if (steep > 0.01) {
    float both = smoothstep(0.22, 0.5, texture(uGMap, vec3(g_uv(xz), 1.0)).a + (g_noise(xz * 2.3) - 0.5) * 0.2), gain = 0.0; vec2 q = vec2(0.0);
    vec3 w = pow(abs(Ng) * vec3(1.0, 0.6, 1.0), vec3(5.0)); w /= w.x + w.y + w.z;
    for (int i = 0; i < 2; i++) { float m_ = i == 0 ? 1.0 - both : both; if (m_ < 0.02) continue; float L = i == 1 ? uSide.y : uSide.x, Z = i == 1 ? uSideSizes.y : uSideSizes.x;
      vec3 ax = vec3(vPos.z, vPos.y + vPos.z * 0.1, L * Z) / Z, az = vec3(vPos.x, vPos.y - vPos.x * 0.08, L * Z) / Z, ay = vec3(xz, L * Z) / Z;
      vec3 c = texture(uAlbedo, ax).rgb * w.x + texture(uAlbedo, az).rgb * w.z + texture(uAlbedo, ay).rgb * w.y; vec4 sx = texture(uSurface, ax), sz = texture(uSurface, az), sy = texture(uSurface, ay);
      float mean = dot(textureLod(uAlbedo, vec3(0.5, 0.5, L), 9.0).rgb, vec3(0.3, 0.6, 0.1)), beds = g_noise(vec2(vPos.y * (i == 1 ? 1.7 : 5.0) + g_noise(xz * 0.4) * 2.4, (vPos.x + vPos.z) * 0.07));
      gain += m_ * clamp(dot(c, vec3(0.3, 0.6, 0.1)) / max(mean, 0.01), 0.4, 1.8) * (0.75 + 0.5 * beds); q += m_ * ((sx.rg * w.x + sz.rg * w.z + sy.rg * w.y) * 2.0 - 1.0) * 1.3 * steep; }
    albedo *= mix(1.0, gain, steep); N = normalize(N + normalize(cross(Ng, vec3(0.0, 1.0, 0.001))) * q.x + vec3(0.0, q.y, 0.0));
  }
  SKSurface s; s.P = vPos; s.N = N; s.Ng = Ng; s.albedo = albedo; s.rough = b.z; s.ao = b.w * (1.0 - 0.35 * shut); s.metal = 0.0; s.thin = 0.12 * smoothstep(0.0, 0.12, (albedo.g - albedo.r) / max(albedo.g, 1e-3));
  float own = 1.0 - shut;
  float water = texture(uGMap, vec3(g_uv(xz), 0.0)).a * 4.0 - 1.0;
  if (water < -0.06 && dist < 60.0) {
    /* light dancing on the bed of the pond */
    float t = uTime * 0.55, web = pow(1.0 - abs(g_noise(xz * 4.3 + vec2(t, t * 0.7)) - g_noise(xz * 4.9 - vec2(t * 0.8, t))), 9.0);
    own *= 1.0 + web * 0.65 * smoothstep(-0.06, -0.3, water);
  }
  sk_plate(s, own, b.z < 0.3 && water > 0.0 ? 7 : 3);
}`;

  /* the sheets themselves, and the brush */
  const sheets = (gl, G) => {
    const brush = new SK.Program(gl, SK.GLSL_FULLSCREEN_VS, fragment(G), 'ground-paint'), N = SIDE, vao = gl.createVertexArray();
    gl.activeTexture(gl.TEXTURE15);
    const make = () => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, N, N, SHEETS); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT]]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, v); return t; };
    const A = make(), B = make(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
    const list = Array.from({ length: SHEETS }, (_, l) => ({ grid: GRAIN * 2 ** l, has: null, want: null, fbo: SK.glx.framebuffer(gl, () => { gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, A, 0, l); gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, B, 0, l); gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]); }) }));
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const at = new Float32Array(SHEETS * 4), mod = (v) => ((v % N) + N) % N; let sun = null, again = null;
    const self = {
      A, B, at, painted: 0,
      /* paint what has come into reach, so many points a frame at most */
      follow(cam, sunDir, all, ready) {
        /* the leaves on the ground throw shade the width of a finger: when the sun has gone five degrees on, the sheets are gone over band by band; only a leap of the clock paints them anew at once */
        const gone = sun ? Math.hypot(sunDir[0] - sun[0], sunDir[1] - sun[1], sunDir[2] - sun[2]) : 9; if (gone > (SK.daylight ? 0.3 : 0.0005)) { sun = sunDir.slice(); for (const s of list) s.has = null; all = true; again = null; } else if (gone > 0.085 && !again) { sun = sunDir.slice(); again = [0, 0]; }
        const lost = list.filter((s) => !s.has).length; let left = all ? 1e12 : lost > 4 ? 4e6 : BUDGET, begun = false; self.painted = 0;
        const high = Math.max(0, cam[1] - SK.land.height(cam[0], cam[2]));
        const paint = (l, s, x0, z0, x1, z1) => {
          if (!begun) {
            begun = true; gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.bindVertexArray(vao); ready();
            brush.use(); G.bind(gl, brush); brush.set('uSunDir', sunDir).set('uWind', [0.55, 0.23, 0.7]).set('uAlbedo', 8).set('uSurface', 9).set('uFloorA', 10).set('uFloorB', 15); SK.floorScans.bind(10, 15);
            for (const k of Object.keys(self.look)) brush.set(k, self.look[k]);
          }
          gl.bindFramebuffer(gl.FRAMEBUFFER, s.fbo); brush.set('uGrid', s.grid).set('uFar', 768 * s.grid);
          /* round the corner of the sheet and on from its other side */
          for (let z = z0; z < z1;) { const v = mod(z), h = Math.min(z1 - z, N - v); for (let x = x0; x < x1;) { const u = mod(x), w = Math.min(x1 - x, N - u); gl.viewport(u, v, w, h); brush.set('uAt', [x - u, z - v]); gl.drawArrays(gl.TRIANGLES, 0, 3); x += w; } z += h; }
          const n = (x1 - x0) * (z1 - z0); left -= n; self.painted += n;
        };
        for (let l = SHEETS - 1; l >= 0; l--) {
          const s = list[l], q = 16, cx = Math.round(cam[0] / s.grid / q) * q, cz = Math.round(cam[2] / s.grid / q) * q, W = [cx - N / 2, cz - N / 2, cx + N / 2, cz + N / 2];
          /* from a hill or a tree no pixel is as fine as this sheet */
          if (high * 0.0011 > s.grid * 3.2 && l < SHEETS - 1) { s.has = null; continue; }
          let h = s.has; if (h) { h = [Math.max(h[0], W[0]), Math.max(h[1], W[1]), Math.min(h[2], W[2]), Math.min(h[3], W[3])]; if (h[0] >= h[2] || h[1] >= h[3]) h = null; }
          while (left > 0) {
            if (!h) { const t = all ? N / 2 : 48; h = [W[0], cz - t, W[2], cz + t]; paint(l, s, ...h); continue; }
            const gaps = [h[0] - W[0], h[1] - W[1], W[2] - h[2], W[3] - h[3]], most = Math.max(...gaps); if (most <= 0) break;
            const i = gaps.indexOf(most), across = i & 1 ? h[2] - h[0] : h[3] - h[1], w = Math.min(most, all ? 1e9 : Math.max(16, Math.ceil(left / across / 16) * 16));
            if (i === 0) { paint(l, s, h[0] - w, h[1], h[0], h[3]); h[0] -= w; } else if (i === 1) { paint(l, s, h[0], h[1] - w, h[2], h[1]); h[1] -= w; } else if (i === 2) { paint(l, s, h[2], h[1], h[2] + w, h[3]); h[2] += w; } else { paint(l, s, h[0], h[3], h[2], h[3] + w); h[3] += w; }
          }
          s.has = h;
        }
        if (again && !self.painted) { const s = list[again[0]], h = s.has, b = 32; if (h && h[1] + again[1] < h[3]) { const z = h[1] + again[1]; paint(again[0], s, h[0], z, h[2], Math.min(h[3], z + b)); again[1] += b; } else { again = [again[0] + 1, 0]; if (again[0] >= SHEETS) again = null; } }
        list.forEach((s, l) => { const h = s.has, g = s.grid; at.set(h ? [h[0] * g + g, h[1] * g + g, h[2] * g - g, h[3] * g - g] : [1e9, 1e9, -1e9, -1e9], l * 4); });
        if (begun) { for (const u of [10, 15]) { gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(gl.TEXTURE_2D_ARRAY, null); } gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); }
      },
      look: {},
    };
    return self;
  };

  /* ---------- beyond the map ---------- */
  const VS_FAR = `
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec4 aNormal;
layout(location = 2) in vec4 aColor;    /* linear colour as roots, how wooded */
uniform mat4 uViewProj;
out vec3 vPos; out vec3 vNormal; out vec4 vTone;
void main(){ vPos = aPos; vNormal = aNormal.xyz; vTone = aColor; gl_Position = uViewProj * vec4(aPos, 1.0); }`;
  const FS_FAR = `
${SK.GLSL_FRAME}
${SK.GLSL_LIGHTING}
in vec3 vPos; in vec3 vNormal; in vec4 vTone;
${SK.GLSL_PLATES}
float h2(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
void main(){
  SKSurface s;
  vec3 N = normalize(vNormal);
  float dist = distance(uCamPos, vPos), wood = smoothstep(0.35, 0.65, vTone.a + (n2(vPos.xz * 0.05) - 0.5) * 0.5);
  /* crowns, seen as a rough pelt */
  float fade = 1.0 - smoothstep(700.0, 2200.0, dist);
  float a = n2(vPos.xz * 0.17), b = n2(vPos.xz * 0.43 + 7.0);
  vec3 bump = vec3(n2(vPos.xz * 0.17 + vec2(0.6, 0.0)) - a, 0.0, n2(vPos.xz * 0.17 + vec2(0.0, 0.6)) - a) * 0.9;
  N = normalize(N - bump * wood * fade * 0.6);
  /* gullies, spurs and screes on the open heights: the mesh is too coarse to carry them */
  float far2 = 1.0 - smoothstep(2500.0, 5200.0, dist) * 0.6, open = 1.0 - wood;
  vec2 g = vec2(0.0); float cut = 0.0, w = 1.0, f2 = 0.0065;
  vec2 down = normalize(vNormal.xz + 1e-4);
  for (int i = 0; i < 5; i++) { vec2 q = vPos.xz * f2; q += n2(q * 0.7 + 3.0) * 1.3; float c = abs(n2(q) * 2.0 - 1.0), cx = abs(n2(q + vec2(0.12, 0.0)) * 2.0 - 1.0), cz = abs(n2(q + vec2(0.0, 0.12)) * 2.0 - 1.0); g += vec2(cx - c, cz - c) * w; cut += (1.0 - c) * w * 0.33; w *= 0.72; f2 *= 2.1; }
  N = normalize(N - vec3(g.x, 0.0, g.y) * mix(1.25, 1.6, open) * far2);
  vec3 tone = vTone.rgb * vTone.rgb;
  /* dwarf pine creeping up the hollows, pale scree on the spurs */
  float pine = smoothstep(0.6, 0.76, cut + (b - 0.5) * 0.25), scree = smoothstep(0.56, 0.4, cut + (a - 0.5) * 0.1) * smoothstep(0.35, 0.75, 1.0 - normalize(vNormal).y + 0.3);
  tone = mix(tone, mix(mix(tone * 0.95, vec3(0.03, 0.045, 0.022), pine * 0.8), vec3(0.17, 0.165, 0.15), scree * 0.7), open * smoothstep(500.0, 900.0, dist));
  /* a mountain meadow is no green cloth: ripe and fresh drifts across the slope, damp dark runnels down it, tussocks, juniper and bramble in knots,
     and along the wood a belt of shade and young growth */
  if (open > 0.02) {
    vec2 q = vec2(dot(vPos.xz, vec2(down.y, -down.x)), dot(vPos.xz, down)); float near_ = 1.0 - smoothstep(900.0, 2600.0, dist);
    float d1 = n2(vPos.xz * 0.021 + 11.0), d2 = n2(vec2(q.x * 0.11, q.y * 0.035) + 3.0), d3 = n2(vPos.xz * 0.31 + 19.0), d4 = n2(vPos.xz * 0.83 + 5.0), run_ = abs(n2(vec2(q.x * 0.045, q.y * 0.012) + 31.0) * 2.0 - 1.0);
    vec3 m_ = mix(vec3(0.058, 0.078, 0.028), vec3(0.128, 0.112, 0.052), smoothstep(0.3, 0.72, d1 * 0.5 + d2 * 0.5)); m_ = mix(m_, vec3(0.045, 0.064, 0.024), (1.0 - smoothstep(0.02, 0.2, run_)) * 0.75);
    m_ *= 0.62 + 0.42 * d3 + 0.34 * mix(0.5, d4, near_);
    float knot = smoothstep(0.60, 0.68, n2(vPos.xz * 0.16 + 47.0) * 0.6 + n2(vPos.xz * 0.45 + 9.0) * 0.4 + (n2(vPos.xz * 0.012 + 3.0) - 0.5) * 0.34); m_ = mix(m_, vec3(0.022, 0.034, 0.014) * (0.7 + 0.7 * d4), knot * 0.85);
    float brim = smoothstep(0.02, 0.3, vTone.a + (d3 - 0.5) * 0.2); m_ = mix(m_, vec3(0.028, 0.042, 0.017) * (0.7 + 0.6 * d4), brim * 0.75);
    tone = mix(tone, m_, 0.82 * (1.0 - smoothstep(1500.0, 1900.0, length(vPos.xz))));
    N = normalize(N - vec3(n2(vPos.xz * 0.31 + vec2(19.5, 19.0)) - d3, 0.0, n2(vPos.xz * 0.31 + vec2(19.0, 19.5)) - d3) * 0.55 * near_ * open);
  }
  s.albedo = mix(tone * (0.85 + 0.3 * b), tone * mix(0.72, 1.12, a * 0.6 + b * 0.4), wood);
  /* woods past the last single tree: spruce in the cold folds, beech on the sunny ribs */
  if (wood > 0.02) {
    float beech = smoothstep(0.46, 0.6, n2(vPos.xz / 150.0 + 5.0) * 0.62 + n2(vPos.xz / 46.0) * 0.3 + 0.06 - cut * 0.1);
    s.albedo = mix(s.albedo, mix(vec3(0.017, 0.025, 0.015), vec3(0.030, 0.040, 0.019), beech) * (0.75 + 0.5 * b), wood * smoothstep(1000.0, 1500.0, dist));
  }
  s.N = N; s.Ng = N; s.P = vPos; s.rough = 0.95; s.metal = 0.0; s.thin = wood * 0.2; s.ao = mix(1.0, 0.55 + 0.45 * a, wood);
  sk_plate(s, 1.0, 5);
}`;

  const farMesh = () => {
    const land = SK.land, hs = SK.smooth, per = 240, levels = [634, 639];
    while (levels[levels.length - 1] < 4300) levels.push(levels[levels.length - 1] * (levels.length < 16 ? 1.03 : 1.05) + 1.5);
    const n = per * 4, pos = [], col = [], idx = [];
    for (const [l, half] of levels.entries()) for (let i = 0; i < n; i++) {
      const side = Math.floor(i / per), t = ((i % per) / per) * 2 - 1;
      const round = hs(400, 1200, half), k = side === 0 ? [t, -1] : side === 1 ? [1, t] : side === 2 ? [-t, 1] : [-1, -t], len = Math.hypot(k[0], k[1]);
      const q = SK.mix(1, 1.2 / len, round), x = k[0] * half * q, z = k[1] * half * q;
      const f = land.farWood(x, z), r = Math.hypot(x, z), wood = f.k;
      let y = land.exact(x, z) + wood * 9 * hs(1150, 1300, r) - (l ? 0 : 0.5);
      const patch = SK.hash2(Math.floor(x / 70 + SK.noise2(x / 60, z / 60, 213)), Math.floor(z / 95), 215), fields = half > 700 && patch > 0.62 && y < 78, high = hs(885, 985, y + SK.noise2(x / 130, z / 130, 219) * 60);      /* spruces stand up to the very top; between them it is as dark as any wood */
      const c = wood > 0.5 ? (f.kind === 'spruce' || SK.noise2(x / 190, z / 190, 217) > 0.5 ? [0.02, 0.031, 0.016] : [0.034, 0.048, 0.017]) : fields ? (patch > 0.84 ? [0.27, 0.19, 0.075] : patch > 0.74 ? [0.1, 0.075, 0.045] : [0.13, 0.14, 0.05]) : [0.092, 0.094, 0.022];
      if (high > 0) { const g = [0.088, 0.088, 0.024]; for (let e = 0; e < 3; e++) c[e] = SK.mix(c[e], g[e], high); }      /* the bald tops, the hole */
      pos.push(x, y, z); col.push(c[0], c[1], c[2], wood * (1 - high));
    }
    for (let l = 0; l + 1 < levels.length; l++) for (let i = 0; i < n; i++) { const a = l * n + i, b = l * n + (i + 1) % n, c = a + n, d = b + n; idx.push(a, b, c, b, d, c); }
    const N = new Float32Array(pos.length);
    for (let i = 0; i < idx.length; i += 3) {
      const [a, b, c] = [idx[i] * 3, idx[i + 1] * 3, idx[i + 2] * 3];
      const u = [pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2]], v = [pos[c] - pos[a], pos[c + 1] - pos[a + 1], pos[c + 2] - pos[a + 2]];
      const m = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], s = m[1] < 0 ? -1 : 1;
      for (const w of [a, b, c]) for (let e = 0; e < 3; e++) N[w + e] += m[e] * s;
    }
    const count = pos.length / 3, buf = new ArrayBuffer(count * 20), f32 = new Float32Array(buf), i8 = new Int8Array(buf), u8 = new Uint8Array(buf);
    for (let i = 0; i < count; i++) {
      const l = Math.hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]) || 1;
      for (let e = 0; e < 3; e++) { f32[i * 5 + e] = pos[i * 3 + e]; i8[i * 20 + 12 + e] = (N[i * 3 + e] / l) * 127; u8[i * 20 + 16 + e] = Math.sqrt(col[i * 4 + e]) * 255; }
      u8[i * 20 + 19] = col[i * 4 + 3] * 255;
    }
    return { vertices: new Uint8Array(buf), indices: new Uint32Array(idx) };
  };

  const self = {};
  SK.module({
    name: 'terrain', label: 'the hills', order: 10,
    update(ctx) { if (self.ground) self.ground.follow(ctx.camera.renderPos, ctx.sunDir, ctx.fresh, ctx.groundReady); },
    build(ctx) {
      const { gl, engine } = ctx, G = SK.GROUND, M = G.MAP, N = M.w;
      const program = new SK.Program(gl, VS_PATCH(G), FS_LIT(G), 'terrain'), ground = sheets(gl, G); self.ground = ground;
      ctx.groundReady = () => { SK.scans.bind(8, 9); for (const u of [14, 15]) { gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(gl.TEXTURE_2D_ARRAY, null); } };
      const depth = new SK.Program(gl, VS_PATCH(G), 'in vec3 vPos; void main(){}', 'terrain-depth');
      const farProgram = new SK.Program(gl, VS_FAR, FS_FAR, 'far-hills');
      const farDepth = new SK.Program(gl, VS_FAR, 'in vec3 vPos; in vec3 vNormal; in vec4 vTone; void main(){}', 'far-hills-depth');

      const grid = [], idx = [], W = CELLS + 1;
      for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) grid.push(i, j);
      for (let j = 0; j < CELLS; j++) for (let i = 0; i < CELLS; i++) { const a = j * W + i; idx.push(a, a + W, a + 1, a + 1, a + W, a + W + 1); }
      const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
      SK.glx.buffer(gl, new Float32Array(grid)); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
      const instances = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, instances); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 16, 0); gl.vertexAttribDivisor(1, 1);
      SK.glx.buffer(gl, new Uint16Array(idx), gl.STATIC_DRAW, gl.ELEMENT_ARRAY_BUFFER);
      gl.bindVertexArray(null);
      const far = farMesh(), farVao = gl.createVertexArray(); gl.bindVertexArray(farVao);
      SK.glx.buffer(gl, far.vertices);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.BYTE, true, 20, 12);
      gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 20, 16);
      SK.glx.buffer(gl, far.indices, gl.STATIC_DRAW, gl.ELEMENT_ARRAY_BUFFER); gl.bindVertexArray(null);

      /* lowest and highest ground of every square of every level */
      const LEVELS = 8, leaf = 4, bounds = [];      /* the smallest square: 2 m, a point every 6 cm, so roots and ruts are shape, not paint */
      for (let l = 0; l < LEVELS; l++) {
        const n = (N / leaf) >> l, lo = new Float32Array(n * n).fill(1e9), hi = new Float32Array(n * n).fill(-1e9);
        if (!l) { for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = Math.floor(j / leaf) * n + Math.floor(i / leaf), h = G.H[j * N + i]; if (h < lo[k]) lo[k] = h; if (h > hi[k]) hi[k] = h; } }
        else { const p = bounds[l - 1]; for (let j = 0; j < p.n; j++) for (let i = 0; i < p.n; i++) { const k = (j >> 1) * n + (i >> 1); lo[k] = Math.min(lo[k], p.lo[j * p.n + i]); hi[k] = Math.max(hi[k], p.hi[j * p.n + i]); } }
        bounds.push({ n, lo, hi, size: leaf * M.step * (1 << l) });
      }
      const REACH = [6.5, 13, 26, 52, 104, 208, 416, 1e6];
      const data = new Float32Array(4 * 2048), mn = [0, 0, 0], mx = [0, 0, 0], sunSix = SK.m4.sixPlanes();
      let count = 0;
      const pick = (cam, planes, l, i, j) => {
        const b = bounds[l], k = j * b.n + i, s = b.size, x = M.x0 + i * s, z = M.z0 + j * s;
        mn[0] = x; mn[1] = b.lo[k] - 0.6; mn[2] = z; mx[0] = x + s; mx[1] = b.hi[k] + 0.1; mx[2] = z + s;
        if (planes && !SK.m4.visible(planes, mn, mx)) return;
        const d = Math.hypot(Math.max(x - cam[0], 0, cam[0] - x - s), Math.max(b.lo[k] - cam[1], 0, cam[1] - b.hi[k]), Math.max(z - cam[2], 0, cam[2] - z - s));
        if (l > 0 && d < REACH[l - 1]) { for (let q = 0; q < 4; q++) pick(cam, planes, l - 1, i * 2 + (q & 1), j * 2 + (q >> 1)); return; }
        if (count < 2048) { const o = count++ * 4; data[o] = x; data[o + 1] = z; data[o + 2] = s / CELLS; data[o + 3] = REACH[l]; }
      };
      const gather = (cam, planes) => {
        count = 0;
        const top = bounds[LEVELS - 1];
        for (let j = 0; j < top.n; j++) for (let i = 0; i < top.n; i++) pick(cam, planes, LEVELS - 1, i, j);
        gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, instances); gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, count * 4), gl.STREAM_DRAW);
      };
      const mat = SK.scans.at, sizes = (n) => n.map((q) => mat[q].size), layers = (n) => n.map((q) => mat[q].layer);
      const A = ['turf', 'road', 'humus', 'gravel'], B = ['leaves', 'tilled', 'dry', 'face'];
      ground.look = { uLayers: layers(A), uSizes: sizes(A), uLayers2: layers(B), uSizes2: sizes(B) };
      engine.addCustom({ plates: true,
        name: 'terrain', late: true, castShadow: true,
        draw(frame) {
          gather(frame.camPos, frame.planes);
          program.use(); engine.bindFrame(program); G.bind(gl, program);
          /* the corners of the patches need the fine relief (14); the pixels the two sheets */
          gl.activeTexture(gl.TEXTURE10); gl.bindTexture(gl.TEXTURE_2D_ARRAY, ground.A); gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D_ARRAY, ground.B);
          program.set('uSink', 0).set('uSward', SK.floorScans.at.sward.layer).set('uAlbedo', 8).set('uSurface', 9).set('uSheetA', 10).set('uSheetB', 15).set('uSheet', ground.at).set('uSide', [mat.humus.layer, mat.face.layer]).set('uSideSizes', [mat.humus.size * 1.2, mat.face.size * 1.6, 0, 0]).set('uScanL', ['humus', 'dust', 'verge', 'gravel'].map((q) => mat[q].layer)).set('uScanZ', ['humus', 'dust', 'verge', 'gravel'].map((q) => mat[q].size)).set('uScanL2', ['turf', 'dry', 'tilled', 'leaves'].map((q) => mat[q].layer)).set('uScanZ2', ['turf', 'dry', 'tilled', 'leaves'].map((q) => mat[q].size)); program.set('uRootBark', [mat.bark_skin.layer, (mat.bark_willow || mat.bark_brown).layer]).set('uScanF', [mat.moss.layer, mat.moss.size, 0, 0]).set('uFloorA', 4).set('uFloorB', 1); SK.floorScans.bind(4, 1); SK.scans.bind(8, 9);
          gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
          gl.drawElementsInstanced(gl.TRIANGLES, idx.length, gl.UNSIGNED_SHORT, 0, count);
          engine.stats.drawCalls += 2; engine.stats.triangles += (idx.length / 3) * count + far.indices.length / 3;
          gl.disable(gl.CULL_FACE); for (const u of [4, 1]) { gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(gl.TEXTURE_2D_ARRAY, null); }
          gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D_ARRAY, null); gl.activeTexture(gl.TEXTURE10); gl.bindTexture(gl.TEXTURE_2D_ARRAY, engine.textures.foliage);
          gl.activeTexture(gl.TEXTURE8); gl.bindTexture(gl.TEXTURE_2D_ARRAY, engine.textures.albedo); gl.activeTexture(gl.TEXTURE9); gl.bindTexture(gl.TEXTURE_2D_ARRAY, engine.textures.surface);
          farProgram.use(); engine.bindFrame(farProgram); gl.bindVertexArray(farVao);
          gl.drawElements(gl.TRIANGLES, far.indices.length, gl.UNSIGNED_INT, 0);
          gl.bindVertexArray(null);
        },
        drawShadow(frame, vp, index) {
          if (index < 1) return;
          gather(frame.camPos, SK.m4.frustum(vp, sunSix));
          depth.use().set('uViewProj', vp).set('uCamPos', frame.camPos).set('uSink', index === 1 ? 0.12 : 0.4);
          G.bind(gl, depth);
          gl.drawElementsInstanced(gl.TRIANGLES, idx.length, gl.UNSIGNED_SHORT, 0, count);
          engine.stats.shadowCalls++; engine.stats.shadowTriangles += (idx.length / 3) * count;
          if (index === 3) { farDepth.use().set('uViewProj', vp); gl.bindVertexArray(farVao); gl.drawElements(gl.TRIANGLES, far.indices.length, gl.UNSIGNED_INT, 0); }
          gl.bindVertexArray(null);
        },
      });
    },
  });
})();
