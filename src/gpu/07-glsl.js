/* What the scene's own shaders share, now that the light is worked out by the engine (50-light) and
   not by each of them: the frame's numbers, how to write down what a point is (the G-buffer), and a
   few colours and patterns they all use. The names the scene modules were written against are kept. */
(() => {
  'use strict';
  const SK = window.SK;
  const G = SK.gpu;

  SK.GLSL_FRAME = `
uniform mat4 uViewProj;
uniform mat4 uCleanViewProj;
uniform mat4 uPrevViewProj;
uniform vec3 uCamPos;
uniform float uTime;
uniform vec3 uWind;       /* x,z direction * strength, y gustiness */
`;

  /* the G-buffer, written. Kinds of the light: 0 solid, 1 leaf, 2 blade, 3 glowing */
  SK.GLSL_GBUFFER = `
layout(location = 0) out vec4 gA; layout(location = 1) out vec4 gB; layout(location = 2) out vec4 gC; layout(location = 3) out vec2 gV;
uniform mat4 uCleanViewProj; uniform mat4 uPrevViewProj;
vec3 sk_shift = vec3(0.0);      /* where the point was a picture ago, from where it is now (what the wind moved) */
vec2 sk_oct(vec3 n){ vec2 p = n.xz / (abs(n.x) + abs(n.y) + abs(n.z)); if (n.y < 0.0) p = (vec2(1.0) - abs(p.yx)) * vec2(p.x >= 0.0 ? 1.0 : -1.0, p.y >= 0.0 ? 1.0 : -1.0); return p * 0.5 + 0.5; }
void sk_velocity(vec3 P){ vec4 a = uCleanViewProj * vec4(P, 1.0), b = uPrevViewProj * vec4(P + sk_shift, 1.0); gV = (a.xy / max(a.w, 1e-4) - b.xy / max(b.w, 1e-4)) * vec2(0.5, -0.5); }
void sk_write(vec3 albedo, float ao, vec3 N, float thin, int kind, float rough, float metal, float sun, float sky, vec3 P){
  gA = vec4(clamp(albedo, 0.0, 1.0), clamp(ao, 0.0, 1.0)); gB = vec4(sk_oct(normalize(N)), clamp(thin, 0.0, 1.0), float(kind) / 3.0);
  gC = vec4(clamp(rough, 0.0, 1.0), clamp(metal, 0.0, 1.0), clamp(sun, 0.0, 1.0), clamp(sky, 0.0, 1.0)); sk_velocity(P); }
`;

  /* the old kinds: 0 made things, 1 rock, 2 fallen wood, 3 ground, 4 grass, 5 hills, 6 glowing, 7 puddle, 8 cut-out leaves, 9 ledge grass */
  SK.GLSL_SURFACE = `
struct SKSurface {
  vec3 P;          /* world position */
  vec3 N;          /* shading normal */
  vec3 Ng;         /* geometric normal */
  vec3 albedo;     /* linear */
  float ao;        /* 0..1: baked occlusion, also how much sky is seen */
  float rough;
  float metal;
  float thin;      /* 0..1: light passes through */
};`;
  const PLATES = `
/* what is bright gives back less than a clean sample would (hue kept, dark things untouched), and what is rough already shines less */
void sk_matt(inout SKSurface s){ float l = dot(s.albedo, vec3(0.3, 0.6, 0.1)), o = max(l - 0.13, 0.0); s.albedo *= (l - o + o / (1.0 + 2.4 * o)) / max(l, 1e-3); if (s.metal < 0.4) s.rough = mix(s.rough, 1.0, 0.4 * smoothstep(0.45, 0.7, s.rough)); }
/* the kinds 10 and 14 are fern, 11 the leaves of herbs and young trees, 12 their wood, 13 what lies on the ground */
void sk_plate(SKSurface s, float own, int kind){ sk_matt(s);
  float p = dot(s.albedo, vec3(0.2126, 0.7152, 0.0722));
  if (kind == 4 || kind == 10 || kind == 11 || kind == 14) { if (p < K_leafPaint) s.albedo *= pow(K_leafPaint / max(p, 0.004), 0.55 * (kind == 11 ? 1.0 - 0.85 * smoothstep(0.42, 0.53, s.thin) : 1.0)); }
  if (kind == 10 || kind == 11 || kind == 14) { if (p > K_leafTop) s.albedo *= pow(K_leafTop / p, 0.6); }
  if (kind == 2 || kind == 12) { if (p > K_barkTop) s.albedo *= pow(K_barkTop / p, 0.80); }
  int k = kind == 4 || kind == 9 ? 2 : kind == 8 || kind == 10 || kind == 11 || kind == 14 ? 1 : kind == 6 ? 3 : 0;
  sk_write(s.albedo, s.ao, s.N, s.thin, k, kind == 7 ? min(s.rough, 0.08) : s.rough, s.metal, own, 1.0, s.P);
}
void sk_plateLive(SKSurface s, float own, int kind, bool near_, vec3 moved){ sk_shift = moved; sk_plate(s, own, kind); }
`;
  Object.defineProperty(SK, 'GLSL_PLATES', { get: () => (SK.GLSL_DESK || '') + PLATES });
  Object.defineProperty(SK, 'GLSL_PLATES_LIVE', { get: () => SK.GLSL_SURFACE + SK.GLSL_GBUFFER + SK.GLSL_PLATES });
  /* what a module included to be lit: now it only says what it is */
  const LIT = SK.GLSL_SURFACE + SK.GLSL_GBUFFER + `
uniform sampler2D uOccTex; uniform float uOccOn; uniform vec3 uSunDir;
/* what closes off the sky over a place: x crowns, y walls, z how high the trees, w the ground there */
vec4 sk_occ(vec2 xz){ return textureLod(uOccTex, xz / 1280.0 + 0.5, 0.0); }

vec3 sk_leaf(vec3 a, float keep){ float l = dot(a, vec3(0.3, 0.6, 0.1)); return mix(l * vec3(0.84, 1.09, 0.72), a, keep); }
/* Summer green, measured: a leaf gives back twice as much green light as red, and a quarter as much blue (sRGB 70 95 45). What grows is
   drawn to that and keeps a share of its own way off it; straw, earth, bark and flowers, where red is no less than green, are left alone.
   The paint is linear light, the photograph was not: its 74 red and 47 blue to 100 green are 51 and 19 here. Taken as they stood (70 and 31),
   every green came out a pale yellow green, lime. The aim lies between the two: 60 and 28, a fuller summer green */
vec3 sk_summer(vec3 a, vec2 to, float keep){
  float g = max(a.g, 1e-4), r_ = a.r / g, b_ = a.b / g, l = dot(a, vec3(0.3, 0.6, 0.1)), is = (1.0 - smoothstep(0.96, 1.10, r_)) * (1.0 - smoothstep(0.75, 1.0, b_));
  vec3 h = vec3(to.x + (r_ - 0.82) * keep, 1.0, max(to.y + (b_ - 0.34) * keep, 0.08)); return mix(a, h * l / dot(h, vec3(0.3, 0.6, 0.1)), is);
}
vec3 sk_green(vec3 a, float keep){
  float l = dot(a, vec3(0.3, 0.6, 0.1)), is = smoothstep(0.0, 0.1, (a.g - a.r) / max(a.g, 1e-4));
  return sk_summer(mix(a, mix(l * vec3(0.88, 1.09, 0.62), a, keep) * vec3(0.80, 0.79, 0.82), is), vec2(0.60, 0.28), 0.40);
}`;
  /* the knobs of the light desk (05e, loaded later) come first */
  Object.defineProperty(SK, 'GLSL_LIGHTING', { get: () => (SK.GLSL_DESK || '') + LIT });
  SK.GLSL_GREENS = `
vec3 sk_leaf(vec3 a, float keep){ float l = dot(a, vec3(0.3, 0.6, 0.1)); return mix(l * vec3(0.84, 1.09, 0.72), a, keep); }
/* Summer green, measured: a leaf gives back twice as much green light as red, and a quarter as much blue (sRGB 70 95 45). What grows is
   drawn to that and keeps a share of its own way off it; straw, earth, bark and flowers, where red is no less than green, are left alone.
   The paint is linear light, the photograph was not: its 74 red and 47 blue to 100 green are 51 and 19 here. Taken as they stood (70 and 31),
   every green came out a pale yellow green, lime. The aim lies between the two: 60 and 28, a fuller summer green */
vec3 sk_summer(vec3 a, vec2 to, float keep){
  float g = max(a.g, 1e-4), r_ = a.r / g, b_ = a.b / g, l = dot(a, vec3(0.3, 0.6, 0.1)), is = (1.0 - smoothstep(0.96, 1.10, r_)) * (1.0 - smoothstep(0.75, 1.0, b_));
  vec3 h = vec3(to.x + (r_ - 0.82) * keep, 1.0, max(to.y + (b_ - 0.34) * keep, 0.08)); return mix(a, h * l / dot(h, vec3(0.3, 0.6, 0.1)), is);
}
vec3 sk_green(vec3 a, float keep){
  float l = dot(a, vec3(0.3, 0.6, 0.1)), is = smoothstep(0.0, 0.1, (a.g - a.r) / max(a.g, 1e-4));
  return sk_summer(mix(a, mix(l * vec3(0.88, 1.09, 0.62), a, keep) * vec3(0.80, 0.79, 0.82), is), vec2(0.60, 0.28), 0.40);
}`;
  SK.GLSL_LICHEN = `
float sk_lh(vec2 p){ vec3 q = fract(p.xyx * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float sk_ln(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(sk_lh(i), sk_lh(i + vec2(1, 0)), f.x), mix(sk_lh(i + vec2(0, 1)), sk_lh(i + vec2(1, 1)), f.x), f.y); }
/* a crust that grew from many points and has crumbled: its rim is torn in lobes, its inside has come off in places. Round discs with a clean rim looked like blurred lights on the picture */
vec4 sk_lichen(vec3 p, vec3 n, float grain, float much){
  vec3 m = abs(n); vec2 q = m.y > 0.62 ? p.xz : m.x > m.z ? p.zy + 13.0 : p.xy + 29.0; vec4 best = vec4(0.0); float n1 = sk_ln(q * 31.0), n2_ = sk_ln(q * 83.0 + 7.0), n3_ = sk_ln(q * 210.0 + 3.0); q += (vec2(n1, sk_ln(q * 29.0 + 51.0)) - 0.5) * 0.05 + (vec2(n2_, sk_ln(q * 77.0 + 23.0)) - 0.5) * 0.022;
  for (int o = 0; o < 2; o++) { float cell = o == 0 ? 0.17 : 0.055; vec2 g = q / cell + float(o) * 7.7, b = floor(g);
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 c = b + vec2(float(i), float(j)); vec3 h = fract(vec3(c.xyx) * vec3(0.1031, 0.1030, 0.0973)); h += dot(h, h.yzx + 33.33); h = fract((h.xxy + h.yzz) * h.zyx);
      if (h.z > much) continue; float kind = h.z / much, r = 0.22 + 0.5 * fract(h.x * 7.3 + h.y * 3.1), d = length(g - c - h.xy) / r + (grain - 0.5) * 0.7 + (n2_ - 0.5) * 0.9 + (n3_ - 0.5) * 0.6, k = smoothstep(1.0, 0.62, d) * smoothstep(0.22, 0.5, n2_ * 0.5 + n3_ * 0.5 + 0.12 * d); if (k <= best.w) continue;
      vec3 col = kind < 0.62 ? vec3(0.235, 0.226, 0.192) : kind < 0.93 ? vec3(0.072, 0.069, 0.060) : vec3(0.2, 0.165, 0.07); best = vec4(col * (0.72 + 0.4 * smoothstep(0.2, 0.95, d)), k * (kind < 0.93 ? 0.7 : 0.62)); } }
  return best;
}`;
  /* a vertex shader that moves things tells where they were: sk_moved(now, was); its fragment shader sets sk_shift = vMoved */
  SK.GLSL_MOVED_VS = `uniform float uStep; uniform vec2 uScreen;
out vec3 vMoved;
void sk_moved(vec3 now_, vec3 was){ vMoved = was - now_; }
`;
  SK.GLSL_MOVED_FS = `in vec3 vMoved;`;
  SK.GLSL_SPOT = ``;
  /* THE POOLS: where the roof of an old wood stands open (05f). Real crowns are so close that no sun would ever reach
     the floor, so whole patches of them are left out of the sun's maps, all along the sun's way: broad pools of light
     beside stretches of shade, and shafts in the air. Only in a wood, and only well above the ground. */
  Object.defineProperty(SK, 'GLSL_GAPS', { get: () => (SK.GLSL_DESK || '') + `
float gp_h(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float gp_n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(gp_h(i), gp_h(i + vec2(1.0, 0.0)), f.x), mix(gp_h(i + vec2(0.0, 1.0)), gp_h(i + vec2(1.0, 1.0)), f.x), f.y); }
uniform sampler2D uGapPool; uniform sampler2D uGapWoods; uniform sampler2D uGapOcc; uniform vec3 uGapSun;
vec2 sk_poolSpot(vec3 P, vec3 sun){ float s = max(sun.y, 0.16); vec2 q = P.xz - sun.xz / s * P.y, w = normalize(sun.xz + 1e-4); return fract((q - w * dot(q, w) * (1.0 - mix(0.45, 1.0, s)) + vec2(${SK.pools.shift.map((v) => v.toFixed(2)).join(', ')})) / ${SK.pools.N}.0 + 0.5); }
bool sk_gapAt(vec3 P){
  if (uGapSun.y <= 0.0) return false;
  vec4 o = textureLod(uGapOcc, P.xz / 1280.0 + 0.5, 0.0);
  float wood = min(o.r, textureLod(uGapWoods, P.xz / 1280.0 + 0.5, 0.0).r);
  if (P.y - o.a <= 2.6 || wood <= 0.12) return false;
  return textureLod(uGapPool, sk_poolSpot(P, uGapSun), 0.0).r + (gp_n(P.xz * 0.9 + P.y * 0.7) - 0.5) * 0.10 + (gp_h(floor(P.xz * 3.1 + P.y * 2.3)) - 0.5) * 0.05 < K_sunPools * smoothstep(0.12, 0.5, wood);
}
` });
  SK.GLSL_ROOMS = `uniform int uRoomN; bool sk_indoors(vec3 p){ return false; } float sk_inRoom(vec3 p, out int w){ w = 0; return 0.0; }\n`;
  SK.ROOMS = 5;
  /* put before every scene shader: ONE distance rule for grass, shared by the tufts, the light of a blade and the sward
     painted on the ground: 1 near, where each blade is drawn for itself, 0 far; and how far the sun's maps hold the blades */
  SK.GLSL_HEAD = `
float sk_grassNear(float d){ return 1.0 - smoothstep(12.0, 32.0, d); }
float sk_grassCast(float d){ return 1.0 - smoothstep(28.0, 34.0, d); }
`;
  SK.GRASS_CAST = 34;
  SK.who = () => 0;
  SK.GLSL_SHARE = `
uniform float uGrain;
vec2 sk_share(float w){ return w >= 0.0 ? vec2(0.0, w >= 0.999 ? 2.0 : w) : vec2(1.0 + w, 2.0); }
bool sk_notMine(vec2 share){ vec2 p = gl_FragCoord.xy + uGrain; float n = fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); return n < share.x || n >= share.y; }`;
  SK.handOver = (t, want, frame, put) => {
    if (t.hl === undefined || frame.cut || t.hk < frame.tick - 2) { t.hl = t.ho = want; t.ht = -9; }
    t.hk = frame.tick; let f = (frame.time - t.ht) / 0.4; if (f < 0) f = 1;
    if (f >= 1 && want !== t.hl) { t.ho = t.hl; t.hl = want; t.ht = frame.time; f = 0; }
    if (f >= 1) { if (t.hl >= 0) put(t.hl, 1); return; }
    if (t.hl >= 0 && f > 0.01) put(t.hl, f); if (t.ho >= 0) put(t.ho, f - 1);
  };
})();
