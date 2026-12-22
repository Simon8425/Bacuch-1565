/* The lighting model.
   - Physically based (GGX) response to the sun, the sky and a few warm point lights.
   - Sun shadows in four maps, one inside the other, from half a centimetre a texel at the feet to a
     hand's breadth at the far wood; each is painted anew only when the walker has moved on, a slice
     a frame. Edges are as soft as the real sun makes them, gathered over frames.
   - Sky light: irradiance cube, reflections from the mip-mapped sky, light bouncing up from
     the ground, gated by baked vertex occlusion, the land's occlusion map (how closed the
     canopy is, how near the walls are) and the creases found on screen.
   - Leaves and grass let the sun through.
   - Aerial perspective with a low mist, taking the colour of the sky behind.
   Texture units: 0 shadow depths (raw), 1 the light of the valley (06b), 2 screen occlusion, 3 shadows, 4 free,
   5 sky cube, 6 irradiance, 7 land occlusion. 8 and up are free. */
(() => {
  'use strict';
  const SK = window.SK;
  const MAP = SK.PROFILE.map, MAX_LIGHTS = 8; SK.AIR_FAR = 260;
  const RADII = [12, 33, 100, 320];                                /* half the width of each map, metres */
  const TOWARD = [110, 170, 260, 420], AWAY = [60, 110, 220, 480]; /* how far each reaches up to the sun and down from it */
  const STEP = [2, 4, 9, 28], SLICES = [3, 5, 7, 12];          /* painted anew when the walker has gone so far, over so many frames */

  /* what the wind moved since the last frame, so the pass that gathers frames can follow it.
     A shader that sways works out its place twice, now and uStep ago, hands both to
     sk_moved() and writes the answer as its alpha: see FS_TEMPORAL. Everything else writes 1 */
  SK.GLSL_MOVED_VS = `
uniform float uStep; uniform vec2 uScreen; out vec2 vMoved;
void sk_moved(vec3 now_, vec3 was){ vec4 a = uViewProj * vec4(now_, 1.0), b = uViewProj * vec4(was, 1.0); vMoved = uStep <= 0.0 || a.w < 0.05 || b.w < 0.05 ? vec2(0.0) : (a.xy / a.w - b.xy / b.w) * 0.5 * uScreen; }`;
  SK.GLSL_MOVED_FS = `
in vec2 vMoved;
float sk_movedA(){ vec2 q = sign(vMoved) * sqrt(min(abs(vMoved) / 6.0, 1.0)) * 22.0; q = floor(q + 22.5); return 2.0 + q.x * 45.0 + q.y; }`;
  /* include FRAME first, then LIGHTING, in any custom fragment shader */
  SK.GLSL_FRAME = `
uniform mat4 uViewProj;
uniform vec3 uCamPos;
uniform float uTime;
uniform vec3 uWind;       /* x,z direction * strength, y gustiness */`;
  /* how one level of detail hands over to the next, for everything in the valley. A share (from, to)
     of the pixels belongs to this level, the rest to its neighbour; which pixels changes every frame,
     so the pass that gathers frames shows a true dissolve. Nothing grows, shrinks or jumps.
     sk_share(w): w in 0..1 the first w of them; below nought the last -w.
     Where a list is made here, on the processor, the change runs by the clock: four tenths of a second after
     a thing has come near enough it is whole again, so standing anywhere nothing is ever left half dissolved.
     want: the level it should have now, -1 for none. put(level, share) */
  SK.handOver = (t, want, frame, put) => {
    if (t.hl === undefined || frame.cut || t.hk < frame.tick - 2) { t.hl = t.ho = want; t.ht = -9; }
    t.hk = frame.tick; let f = (frame.time - t.ht) / 0.4; if (f < 0) f = 1;
    if (f >= 1 && want !== t.hl) { t.ho = t.hl; t.hl = want; t.ht = frame.time; f = 0; }
    if (f >= 1) { if (t.hl >= 0) put(t.hl, 1); return; }
    if (t.hl >= 0 && f > 0.01) put(t.hl, f); if (t.ho >= 0) put(t.ho, f - 1);
  };
  /* Every solid thing first writes down only what it is: its colour, which way it faces, how rough it is. The light
     is worked out afterwards, once for a point of the picture, however many shingles, blades and stones lie there.
     Kinds: 0 made things, 1 rock, 2 fallen wood, 3 the ground, 4 grass, 5 hills, 6 what glows, 7 a puddle, 8 cut-out leaves, 9 ledge grass */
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
  SK.GLSL_PLATES = `
layout(location = 0) out vec4 g0; layout(location = 1) out vec4 g1; layout(location = 2) out vec4 g2;
/* For everything there is: what is bright gives back less than a clean sample would (hue kept, dark things untouched), and what is
   rough already shines less. One place, so a house, a stone and a road all answer the light alike */
void sk_matt(inout SKSurface s){ float l = dot(s.albedo, vec3(0.3, 0.6, 0.1)), o = max(l - 0.13, 0.0); s.albedo *= (l - o + o / (1.0 + 2.4 * o)) / max(l, 1e-3); if (s.metal < 0.4) s.rough = mix(s.rough, 1.0, 0.4 * smoothstep(0.45, 0.7, s.rough)); }
vec2 sk_fold(vec3 n){ n /= dot(abs(n), vec3(1.0)); if (n.z < 0.0) n.xy = (1.0 - abs(n.yx)) * mix(vec2(-1.0), vec2(1.0), step(vec2(0.0), n.xy)); return n.xy * 0.5 + 0.5; }
void sk_plate(SKSurface s, float own, int kind){ sk_matt(s);
  g0 = vec4(sqrt(clamp(s.albedo, 0.0, 1.0)), 0.02 + 0.98 * clamp(s.ao, 0.0, 1.0)); g1 = vec4(sk_fold(normalize(s.N)), sk_fold(normalize(s.Ng)));
  g2 = vec4(s.rough, s.thin, clamp(own * 0.6, 0.0, 1.0), (float(kind) + (s.metal > 0.4 ? 16.0 : 0.0)) / 255.0);
}`;
  /* Ferns and plants go the same way. They lie level for the light, so the place of the second slope holds how the
     wind moved them since the last frame. Kinds: 10 fern, 14 far fern, 11 leaf and flower, 12 wood, 13 stone.
     near: the finer look at the shadow */
  SK.GLSL_PLATES_LIVE = `
struct SKSurface {
  vec3 P;          /* world position */
  vec3 N;          /* shading normal (may be normal-mapped) */
  vec3 Ng;         /* geometric normal */
  vec3 albedo;     /* linear */
  float ao;        /* 0..1: baked occlusion, also how much sky is seen */
  float rough;
  float metal;
  float thin;      /* 0..1: light passes through (leaves, grass, cloth) */
};` + SK.GLSL_PLATES + `
void sk_plateLive(SKSurface s, float own, int kind, bool near_, vec2 moved){
  sk_matt(s);
  vec2 q = floor(sign(moved) * sqrt(min(abs(moved) / 6.0, 1.0)) * 22.0 + 22.5);
  g0 = vec4(sqrt(clamp(s.albedo, 0.0, 1.0)), 0.02 + 0.98 * clamp(s.ao, 0.0, 1.0)); g1 = vec4(sk_fold(normalize(s.N)), q / 255.0);
  g2 = vec4(s.rough, s.thin, clamp(own * 0.6, 0.0, 1.0), (float(kind) + (near_ ? 16.0 : 0.0)) / 255.0);
}`;
  /* Lichen grows on old stone in rounds: pale grey crusts the size of a palm, small dark ones, here and there a yellow one.
     p: the spot in metres, n: the face, grain: a fine noise that frays the rims. xyz: colour, w: how much of it lies here */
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
  /* THE LOOM. Light changes slowly over a thing; what changes from point to point is its colour, its slope and its edge, and those are all in the plates, at every point of the screen. So the dear part, how much
     light comes here, is worked out at one point of every uLoom.x by uLoom.y, another one in each picture, and the weave (08, FS_WEAVE) carries it to the neighbours: only between points of the same thing, as deep
     and turned the same way, and as light alone, with the colour taken out before and each point's own put back after. Nothing is ever taken from an older picture */
  SK.GLSL_SPOT = `uniform ivec4 uLoom; ivec2 sk_spot(){ return ivec2(gl_FragCoord.xy) * uLoom.xy + uLoom.zw; }`;
  SK.GLSL_PLATE_LIGHT = () => `
${SK.GLSL_FRAME}
${SK.GLSL_LIGHTING}
#define NO_CROWNS
#ifndef PLATE_PART
#define PLATE_PART 0
#endif
#ifdef SUN_OWN
uniform highp sampler2D uSunSeen;
#endif
${SK.GLSL_EVALUATE}
uniform mediump sampler2D uG0, uG1, uG2; uniform highp sampler2D uGZ; uniform mat4 uBack; uniform mediump sampler2D uFeet; uniform vec4 uFeetAt; ${SK.GLSL_SPOT}
#ifdef SOFT_ONLY
layout(location = 0) out vec4 outA; layout(location = 1) out vec4 outB; layout(location = 2) out vec4 outC;
#else
out vec4 outColor;
#endif
#ifdef SOFT_HERE
uniform highp sampler2DArray uSoft; uniform vec2 uDeep; uniform float uSoftOn;
const float K_softTurn = ${(SK.SOFTTURN || 0.88).toFixed(3)};      /* cosine: a point borrows only from one whose skin looks the same way, else the grain under an eave ran together */
float deep_(ivec2 p){ return uDeep.y / (texelFetch(uGZ, p, 0).r * 2.0 - 1.0 + uDeep.x); }
#endif
vec3 unfold(vec2 p){ p = p * 2.0 - 1.0; vec3 n = vec3(p, 1.0 - abs(p.x) - abs(p.y)); float t = max(-n.z, 0.0); n.x += n.x >= 0.0 ? -t : t; n.y += n.y >= 0.0 ? -t : t; return normalize(n); }
/* The ray a puddle throws back is walked over the picture itself until it passes behind something: fence, grass, tree, house. Only puddles ask, so it costs next to nothing */
vec4 mirror(vec3 P, vec3 R){
  vec2 size = vec2(textureSize(uGZ, 0)); float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), was = 0.02;
  for (int i = 0; i < 30; i++) {
    float t = 0.05 * pow(1.28, float(i) + j); vec3 q = P + R * t; vec4 c = uViewProj * vec4(q, 1.0); if (c.w <= 0.05) break; vec2 u = c.xy / c.w * 0.5 + 0.5; if (u.x < 0.0 || u.x > 1.0 || u.y < 0.0 || u.y > 1.0) break;
    ivec2 px = ivec2(u * size); float z = texelFetch(uGZ, px, 0).r; if (z < 0.999999) { vec4 w = uBack * vec4(u * 2.0 - 1.0, z * 2.0 - 1.0, 1.0); w.xyz /= w.w; float behind = distance(uCamPos, q) - distance(uCamPos, w.xyz);
      if (behind > 0.0 && behind < (t - was) * 1.6 + 0.10 && w.y > P.y + 0.02) { vec4 a = texelFetch(uG0, px, 0); if (a.a > 0.0 && texelFetch(uG2, px, 0).a < 0.99) { vec4 b = texelFetch(uG1, px, 0); vec3 n = unfold(b.xy); vec2 e = min(u, 1.0 - u);
        return vec4(a.rgb * a.rgb * (textureLod(uIrradiance, n, 0.0).rgb * uSkyK * a.a + uSunColor * max(dot(n, uSunDir), 0.0) * 0.45) * 0.9, smoothstep(0.0, 0.06, min(e.x, e.y))); } } }
    was = t;
  }
  return vec4(0.0);
}
#ifdef SK_TOUCH
float sk_touch(vec3 P, vec3 Ng, vec3 to){
  vec2 size = vec2(textureSize(uGZ, 0)); float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), hid = 0.0, off = distance(uCamPos, P); if (off > 9.0) return 1.0; vec3 o = P + Ng * (0.002 + 0.0012 * off);
  for (int i = 0; i < 7; i++) { float t = 0.006 * pow(1.62, float(i) + j); vec3 q = o + to * t; vec4 c = uViewProj * vec4(q, 1.0); vec2 u = c.xy / c.w * 0.5 + 0.5; if (c.w < 0.05 || u.x < 0.0 || u.x > 1.0 || u.y < 0.0 || u.y > 1.0) break;
    float z = texelFetch(uGZ, ivec2(u * size), 0).r; vec4 w = uBack * vec4(u * 2.0 - 1.0, z * 2.0 - 1.0, 1.0); float behind = distance(uCamPos, q) - distance(uCamPos, w.xyz / w.w); if (behind > 0.0015 * off && behind < 0.05 + t * 1.5) { hid = 1.0 - smoothstep(0.05, 0.17, t); break; } }
  return 1.0 - 0.85 * hid;
}
#endif
void main(){
  ivec2 p = sk_spot(); vec4 a = texelFetch(uG0, p, 0); sk_dry = uLoom.x > 1;
#if PLATE_PART == 0
  if (a.a <= 0.0 || texelFetch(uG2, p, 0).a > 0.99) discard;      /* a one there: a tree, which has a light of its own (25b) */
#endif
  vec4 b = texelFetch(uG1, p, 0), c = texelFetch(uG2, p, 0); float z = texelFetch(uGZ, p, 0).r;
  vec4 w = uBack * vec4(((vec2(p) + 0.5) / vec2(textureSize(uGZ, 0))) * 2.0 - 1.0, z * 2.0 - 1.0, 1.0);
  int code = int(c.a * 255.0 + 0.5), kind = code & 15; SKSurface s;
  s.P = w.xyz / w.w; s.albedo = a.rgb * a.rgb; s.ao = (a.a - 0.02) / 0.98; s.N = unfold(b.xy); s.Ng = unfold(b.zw); s.rough = c.r; s.thin = c.g; s.metal = (code & 16) != 0 ? 1.0 : 0.0;
  float dist = distance(uCamPos, s.P);
  /* four points side by side share what they saw of the sun, but only with those that looked the same way at the same
     thing: a neighbour that never looked has nothing to tell, and a blade in the shade would catch false sun from it */
  float family = kind >= 10 ? 8.0 + float(kind) : dot(s.Ng, uSunDir) > -0.05 || s.thin > 0.0 ? 2.0 : 4.0;
  vec2 alike = step(vec2(abs(dFdx(family)), abs(dFdy(family))), vec2(0.5)) * step(vec2(abs(dFdx(dist)), abs(dFdy(dist))), vec2(0.06 + dist * 0.03));
#if PLATE_PART == 1
  kind &= 3; s.thin = 0.0;
#elif PLATE_PART == 2
  kind = 4 | (kind & 1);
#elif PLATE_PART == 3
  kind = 8 | (kind & 7);
#endif
  if (uFeetAt.x < 1e8 && (kind == 3 || kind == 4 || kind == 5 || kind >= 8)) { float k = 1.0 - smoothstep(20.0, 27.0, distance(s.P.xz, uFeetAt.zw)); if (k > 0.0) { float up_ = kind == 3 || uOccOn < 0.5 ? 0.0 : smoothstep(0.04, 0.55, s.P.y - sk_occ(s.P.xz).a); sk_foot = mix(1.0, textureLod(uFeet, (s.P.xz - uFeetAt.xy) / 64.0, 0.0).a, k * (1.0 - up_)); } }
#ifdef SOFT_ONLY
  if (kind > 3 || s.thin > 0.0) discard;
  { int which_; if (uRoomN > 0 && sk_inRoom(s.P + s.Ng * 0.12, which_) > 0.0) { outA = vec4(0.0, 0.0, 0.0, -1.0); outB = outC = vec4(0.0); return; } }      /* under a roof: nobody may borrow from here */
#endif
#ifdef SOFT_HERE
  /* THE SOFT LIGHT, BROUGHT UP. Of the four points lit at half the size those count that are the same sort of thing, as deep and turned the same way. What was found there is given this point's own slope and own hollows.
     Where none is like it (an edge, a post, a stone in the grass) nothing is borrowed: the point works out its own, as every point did before */
  bool out_ = true;
#ifndef NO_ROOMS
  int which_; if (uRoomN > 0 && uSoftOn > 0.5 && kind <= 3) out_ = sk_inRoom(s.P + s.Ng * 0.12, which_) <= 0.0;      /* the soft light was asked for as it is out of doors: under a roof a point works out its own */
#endif
  if (uSoftOn > 0.5 && out_ && kind <= 3 && s.thin <= 0.0) {
    ivec2 t0 = p >> 1, size = textureSize(uSoft, 0).xy; float d = deep_(p), all_ = 0.0, y_ = max(dot(s.albedo, vec3(0.2126, 0.7152, 0.0722)), 0.009); vec4 A_ = vec4(0.0), B_ = vec4(0.0), C_ = vec4(0.0);
    /* even points were lit themselves, odd ones lie between two */
    ivec2 odd = p & 1; int many = 1 + odd.x + odd.y + odd.x * odd.y;
    for (int i = 0; i < many; i++) { ivec2 o = many == 4 ? ivec2(i & 1, i >> 1) : odd * i, t = t0 + o; if (any(greaterThanEqual(t, size))) continue; ivec2 q = t * 2;
      vec4 c_ = texelFetch(uG2, q, 0); int k_ = int(c_.a * 255.0 + 0.5) & 15; if (k_ != kind || c_.g > 0.0) continue;
      vec4 b_ = texelFetch(uG1, q, 0); vec3 Ng_ = unfold(b_.zw), N_ = unfold(b_.xy); float turn = dot(Ng_, s.Ng), off = abs(deep_(q) - d) / d; if (turn < 0.90 || off > 0.02) continue;
      vec4 a_ = texelFetch(uG0, q, 0), S_ = texelFetch(uSoft, ivec3(t, 0), 0); float ao_ = (a_.a - 0.02) / 0.98, n_ = max(dot(N_, s.N), 0.0), w_ = (1.0 - off * 50.0) * n_ * n_ * n_ * n_; if (n_ < K_softTurn || w_ < 0.05 || S_.a < 0.0) continue;
      vec3 a2 = a_.rgb * a_.rgb; float lift = (0.62 + 0.38 * s.N.y) / (0.62 + 0.38 * N_.y);
      vec3 own = sk_creased(s.ao * S_.a, s.albedo) / max(sk_creased(ao_ * S_.a, a2), vec3(0.05)); own *= pow(clamp(y_ / max(dot(a2, vec3(0.2126, 0.7152, 0.0722)), 0.009), 0.2, 5.0), (kind <= 2 ? -K_houseSoft : -0.5 * K_houseSoft) * sk_openLand(s.P.xz));
      A_ += vec4(S_.rgb * clamp(own * lift, 0.3, 3.0), S_.a) * w_; B_ += texelFetch(uSoft, ivec3(t, 1), 0) * w_; C_ += texelFetch(uSoft, ivec3(t, 2), 0) * w_; all_ += w_; }
    if (all_ > 0.12) { sk_softOn = true; sk_softA = A_ / all_; sk_softB = B_ / all_; sk_softC = C_ / all_; }
  }
#endif
  SKMatter m; m.s = s; m.kind = kind; m.own = c.b / 0.6; m.dist = dist; m.alike = alike; m.near_ = s.metal > 0.5; m.needle = 0.0; if (kind >= 10) m.s.metal = 0.0;
  /* what the wind moves carries with it how far it has moved */
  if (kind == 7) sk_mirror = mirror(s.P, sk_mirrorRay(s.P, normalize(uCamPos - s.P)));
  vec2 q = floor(b.zw * 255.0 + 0.5); vec3 lit_ = evaluateLighting(m);
#ifdef SOFT_ONLY
  outA = sk_softA; outB = sk_softB; outC = sk_softC;
#else
  outColor = vec4(lit_, uLoom.x > 1 ? clamp(sk_sunSeen, 0.0, 1.0) : kind >= 10 ? 2.0 + q.x * 45.0 + q.y : 1.0);
  ${SK.PERF && SK.PERF.softShow ? 'outColor.rgb = kind > 3 ? vec3(0.0, 0.0, 0.5) : s.thin > 0.0 ? vec3(0.5, 0.0, 0.5) : sk_softOn ? vec3(0.0, 0.5, 0.0) : vec3(0.5, 0.0, 0.0);' : ''}
#endif
}`;
  /* WHAT LIES WHERE, SORTED. One program that knew every kind of thing paid for all of them at every point: the card works on some thirty points at a time, and where grass, earth and boards lay among one another each point
     waited for all three. So the points are sorted first, by the depth test, and each sort is drawn by a program that knows nothing else: 1 what is solid, 2 blades, 3 herbs, ferns and litter, 4 the rest (puddles, flames, linen).
     The numbers are the same to the last bit; the bits held fast in PLATE_PART (kind &= 3) let the compiler drop what cannot happen. Whoever looks at the light through SK.SHOW and its like gets the one program for all */
  SK.PLATE_AT = [0, 0.125, 0.25, 0.5, 0.75];
  SK.GLSL_PLATE_SORT = () => `
uniform mediump sampler2D uG0, uG2; ${SK.GLSL_SPOT}
out vec4 outColor;
void main(){
  ivec2 p = sk_spot(); outColor = vec4(0.0); gl_FragDepth = 1.0; if (texelFetch(uG0, p, 0).a <= 0.0) return; vec4 c = texelFetch(uG2, p, 0); if (c.a > 0.99) return; int kind = int(c.a * 255.0 + 0.5) & 15;      /* only trees write a one there */
  gl_FragDepth = kind <= 3 ? (c.g > 0.0 ? ${SK.PLATE_AT[4]} : ${SK.PLATE_AT[1]}) : kind == 4 || kind == 5 ? ${SK.PLATE_AT[2]} : kind >= 8 ? ${SK.PLATE_AT[3]} : ${SK.PLATE_AT[4]};
}`;
  /* a light without the views of the laboratory in it (SK.SHOW, SWAP, CHECK, GREY): each of them carried the shadow maps with it once more, and the compiler wrote them all out */
  SK.GLSL_BARE = (text) => [['uShow', '0'], ['uSwap', '0'], ['uCheck', '0'], ['uGrey', '0.0']].reduce((s, [u, none]) => s.replace(new RegExp('(uniform [^;]*)\\b' + u + '\\b'), '$1' + u + '_').replace(new RegExp('\\b' + u + '\\b', 'g'), none), text); SK.inLab = () => !!(SK.CHECK || SK.SHOW || SK.SWAP || SK.GREY);
  SK.GLSL_PLATE_PART = (part) => `#define PLATE_PART ${part}\n` + SK.GLSL_BARE(SK.GLSL_PLATE_LIGHT());
  /* THE SUN BY ITSELF. Whether the sun reaches a point hardly changes from one picture to the next, and it was asked from the beginning every time, up to seventeen looks at the maps. Now the answer is kept, in a sheet of
     its own at the points the loom works at, and looked for again where the point lay in the last picture (as far off, the same sort of thing, the wind's doing taken back). Then
       what is turned from the sun       is not asked at all; leaves and blades always count as turned to it, for it shines through them
       what is settled, light or shade   is asked every fourth picture, eight by eight points together, and with a single look; only if that does not fit is the whole question put
       edges                             are asked in full in each picture: where neighbours differ by more than 0.08, in every half-shade, and wherever too little has been gathered
     After it one look round over the neighbours on the same face, wider and narrower in turn, for what has little behind it. Based on bridge.wgsl and filter.wgsl of iso-rpg-engine by SamG-Coder, MIT License */
  const SUN_HEAD = `
uniform mediump sampler2D uG0, uG1, uG2; uniform highp sampler2D uGZ, uSunWas; ${SK.GLSL_SPOT}
const float KEPT_ = 8.0, APART_ = 0.08;
vec3 unfold(vec2 p){ p = p * 2.0 - 1.0; vec3 n = vec3(p, 1.0 - abs(p.x) - abs(p.y)); float t = max(-n.z, 0.0); n.x += n.x >= 0.0 ? -t : t; n.y += n.y >= 0.0 ? -t : t; return normalize(n); }`;
  SK.GLSL_SUN_OWN = () => `
${SK.GLSL_FRAME}
${SK.GLSL_LIGHTING}
${SUN_HEAD}
uniform mat4 uBack, uWasVP; uniform float uSunKept, uSunLong; uniform int uTurn;
out vec4 outSun;      /* how much sun, how far off stands what hides it, 64 x sort + how many pictures are in it, how far the point is */
void main(){
  ivec2 p = sk_spot(); vec4 a = texelFetch(uG0, p, 0); outSun = vec4(0.0); if (a.a <= 0.0) return;
  vec4 b = texelFetch(uG1, p, 0), c = texelFetch(uG2, p, 0); vec2 size = vec2(textureSize(uGZ, 0)); float z = texelFetch(uGZ, p, 0).r; vec4 w = uBack * vec4(((vec2(p) + 0.5) / size) * 2.0 - 1.0, z * 2.0 - 1.0, 1.0);
  int code = int(c.a * 255.0 + 0.5), kind = code & 15; vec3 P = w.xyz / w.w, Ng = kind >= 10 ? vec3(0.0, 1.0, 0.0) : unfold(b.zw), at = P; float dist = distance(uCamPos, P), taps = 8.0, thin = c.g; bool near_ = (code & 16) != 0;
  if (kind == 6 || kind == 14) return;
  /* the question as evaluateLighting (07b) puts it, sort by sort */
  if (kind >= 10) { at.y += 0.015; taps = kind == 10 ? (near_ ? 8.0 : 6.0) : near_ ? 6.0 : 4.0; }
  else { if (kind == 3 || kind == 7) { at += Ng * 0.02; taps = dist < 11.0 ? 8.0 : 4.0; } else if (kind == 4) { at += uSunDir * 0.022; taps = dist < 14.0 ? 6.0 : dist < 30.0 ? 4.0 : 2.0; } else if (kind == 5) taps = 2.0; else if (kind >= 8) { at += uSunDir * 0.03; taps = 6.0; } if (dist > 34.0) taps = min(taps, 4.0); }
  float sort = kind >= 10 ? 4.0 : kind == 4 ? 3.0 : thin > 0.0 ? 2.0 : 1.0; if (kind < 10 && thin <= 0.0 && dot(Ng, uSunDir) <= -0.05) { outSun = vec4(0.0, 30.0, 63.0, dist); return; }
  /* the same spot in the last picture */
  float seen = 0.0, gap = 0.0, many = 0.0, lo = 2.0, hi = -1.0, all_ = 0.0;
  if (uSunKept > 0.5) { vec4 q = uWasVP * vec4(P, 1.0); vec2 u = q.xy / q.w * 0.5 + 0.5; if (kind >= 10) { vec2 m = (floor(b.zw * 255.0 + 0.5) - 22.0) / 22.0; u -= sign(m) * m * m * 6.0 / size; }
    if (q.w > 0.1 && u.x > 0.0 && u.y > 0.0 && u.x < 1.0 && u.y < 1.0) { vec2 s = vec2(textureSize(uSunWas, 0)), t = u * s - 0.5, o = floor(t), f = t - o; float give = (sort > 2.5 ? 0.010 : 0.015) + dist * (sort > 2.5 ? 0.004 : 0.012);
      for (int i = 0; i < 4; i++) { vec2 e = vec2(i & 1, i >> 1), g = mix(1.0 - f, f, e); vec4 v = texelFetch(uSunWas, ivec2(clamp(o + e, vec2(0.0), s - 1.0)), 0); if (floor(v.b / 64.0) != sort || abs(v.a - dist) > give) continue; float k = g.x * g.y + 0.004; seen += v.r * k; gap += v.g * k; many += mod(v.b, 64.0) * k; all_ += k; lo = min(lo, v.r); hi = max(hi, v.r); } } }
  if (all_ > 0.05) { seen /= all_; gap /= all_; many *= smoothstep(0.05, 0.4, all_) / all_; } else many = 0.0;
  bool edge = many < KEPT_ || hi - lo > APART_ || (seen > 0.04 && seen < 0.96); ivec2 tile = ivec2(gl_FragCoord.xy) >> 3; bool due = ((tile.x * 5 + tile.y * 3 + (tile.x ^ tile.y) + uTurn) & 3) == 0, whole = edge;
  if (!edge && due) whole = abs(sk_shadowFast(at + Ng * 0.02) - seen) > 0.3;
  if (whole) { float now_ = sk_shadowLooks(at, Ng, taps), g = min(sk_gap, 60.0); if (abs(now_ - seen) > 0.6 && !edge) many = 0.0; many = min(many, uSunLong); float k = 1.0 / (many + 1.0); seen = mix(seen, now_, k); gap = mix(gap, g, k); many += 1.0; }
  outSun = vec4(clamp(seen, 0.0, 1.0), gap, sort * 64.0 + min(many, 63.0), dist);
}`;
  SK.GLSL_SUN_EVEN = () => `
${SUN_HEAD}
uniform int uApart;
out vec4 outSun;
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy), top = textureSize(uSunWas, 0) - 1; vec4 c = texelFetch(uSunWas, p, 0); outSun = c; float sort = floor(c.b / 64.0), many = c.b - sort * 64.0; if (sort < 1.0 || many >= KEPT_ + 4.0) return;
  vec3 N = unfold(texelFetch(uG1, p * uLoom.xy + uLoom.zw, 0).zw); float room = 1.0 / sqrt(many + 1.0), w0 = 0.25 * many, sum = c.r * w0, all_ = w0;
  float l = texelFetch(uSunWas, clamp(p - ivec2(uApart, 0), ivec2(0), top), 0).a - c.a, r = texelFetch(uSunWas, clamp(p + ivec2(uApart, 0), ivec2(0), top), 0).a - c.a, d = texelFetch(uSunWas, clamp(p - ivec2(0, uApart), ivec2(0), top), 0).a - c.a, u = texelFetch(uSunWas, clamp(p + ivec2(0, uApart), ivec2(0), top), 0).a - c.a;
  vec2 run = vec2(l * r < 0.0 ? (abs(l) < abs(r) ? -l : r) : 0.0, d * u < 0.0 ? (abs(d) < abs(u) ? -d : u) : 0.0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { if (i == 0 && j == 0) continue; ivec2 q = clamp(p + ivec2(i, j) * uApart, ivec2(0), top); vec4 t = texelFetch(uSunWas, q, 0); if (floor(t.b / 64.0) != sort) continue;
    float off = abs(t.a - c.a - dot(run, vec2(i, j))) / (0.02 + c.a * 0.006); if (off > 3.0) continue; float f = sort > 3.5 ? 1.0 : max(dot(N, unfold(texelFetch(uG1, q * uLoom.xy + uLoom.zw, 0).zw)), 0.0); f *= f; f *= f; f *= f;
    float w = (i == 0 || j == 0 ? 0.125 : 0.0625) * (f + 0.02) * exp(-off - abs(t.r - c.r) / (room + 0.05)) * min(t.b - sort * 64.0, 16.0); sum += t.r * w; all_ += w; }
  outSun.r = sum / all_;
}`;
  SK.GLSL_SHARE = `
uniform float uGrain;
vec2 sk_share(float w){ return w >= 0.0 ? vec2(0.0, w >= 0.999 ? 2.0 : w) : vec2(1.0 + w, 2.0); }
bool sk_notMine(vec2 share){ vec2 p = gl_FragCoord.xy + uGrain; float n = fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); return n < share.x || n >= share.y; }`;

  /* what grows outside a wall does not come through it: leaf and twig are left out inside a house */
  /* a wood fire as an eye sees it that has been in the room for a while: warm, not orange (by the figures 1800 K would be 1 : .5 : .2; but half of that the eye takes for white), and its strength beside the daylight */
  SK.FIRE = [0.545, 0.42, 0.30]; SK.CANDLE = [0.64, 0.375, 0.215];      /* a wick burns redder than a heap of logs; measured against the room's own white it must come out warm, never green */
  /* how the sources of a room stand to one another: the hearth and a candle themselves, what of each is thrown back (true would be 1; a picture cannot hold the true distance between a fire and a far corner), and the camera */
  SK.ROOM = { flame: 0.215, candle: 5.0, flameBack: 6.2, candleBack: 22 /* 17 December: what came back from the walls drowned the flames themselves, every room was lit alike from all sides and nothing shone. Now light falls off from the fire into the dark */, eye: 1.66, white: [1, 0.66, 0.48], used: 0.5, calm: 0.035, pupil: 0.6, wide: 7 };      /* white: what the camera takes for white within doors, half way from daylight to a flame; so the day in a window looks cool */
  SK.GLSL_ROOMS = `
uniform int uRoomN; uniform vec4 uRoomA[${SK.ROOMS}], uRoomB[${SK.ROOMS}];
bool sk_indoors(vec3 P){ for (int i = 0; i < ${SK.ROOMS}; i++) { if (i >= uRoomN) break; vec3 d = P - uRoomA[i].xyz; vec2 l = vec2(dot(d.xz, uRoomB[i].xy), dot(d.xz, vec2(-uRoomB[i].y, uRoomB[i].x))); if (abs(l.x) < uRoomB[i].z + 0.12 && abs(l.y) < uRoomB[i].w + 0.12 && d.y > -0.4 && d.y < uRoomA[i].w + 0.3) return true; } return false; }`;
  SK.GLSL_LIGHTING = ((src) => SK.GLSL_DESK + src.replace('/*CREST*/', () => SK.GLSL_CREST))(`
uniform highp sampler2DArrayShadow uShadowMap; uniform highp sampler2DArray uShadowZ, uAOMap;
/* first layer, a kilometre at a metre a texel: canopy closed 0..1, walls near 0..1, canopy top,
   ground. The other four: how high the shade stands, see 06a-crest */
uniform highp sampler2DArray uOcc;
uniform float uOccOn;
uniform float uLeafOff, uGlowOff, uValleyOff;      /* for proofs only (08b): 1 leaves the part out */
uniform float uDayK, uWet, uGold; uniform mat4 uShadowView[4];
/* one point asks this map up to twenty times: the last answer is kept */
vec2 sk_occAt = vec2(1e9); vec4 sk_occWas = vec4(0.0);
vec4 sk_occ(vec2 xz){ if (xz == sk_occAt) return sk_occWas; sk_occAt = xz; return sk_occWas = texture(uOcc, vec3(xz / 1280.0 + 0.5, 0.0)); }
/* Is this a wood? One answer for every rule of the light (06a, FS_CLOUDS): 1 among trees, also in a gap between two crowns, 0 in the fields and the village */
vec2 sk_inAt = vec2(1e9); float sk_inWas = 0.0;
float sk_inWood(vec2 xz);
/* 1 in open land, 0 in a wood and already at its edge: the shade of houses and yards is worked out by its own rule, and no tree is touched by it */
float sk_openLand(vec2 xz){ return 1.0 - smoothstep(0.02, 0.45, sk_inWood(xz)); }
float sk_inWood(vec2 xz){ if (xz == sk_inAt) return sk_inWas; sk_inAt = xz; return sk_inWas = uOccOn > 0.5 ? textureLod(uOcc, vec3(xz / 1280.0 + 0.5, 5.0), 0.0).a : 0.0; }
/*CREST*/
uniform samplerCube uSkyCube, uIrradiance;
vec3 sk_upWas = vec3(-1.0); vec3 sk_upSky(){ if (sk_upWas.x < 0.0) sk_upWas = textureLod(uIrradiance, vec3(0.0, 1.0, 0.0), 0.0).rgb; return sk_upWas; }      /* the light of the whole sky on level ground: one number for the picture */
uniform mat4 uAOViewProj;
uniform vec4 uShadowAt[4], uShadowSize, uShadowSpan, uShadowLayer;   /* middle and sunward end of each map, half its width, its depth (metres), its sheet in the stack */
uniform float uAOOn, uShadowTurn; uniform mat4 uSkyEye; uniform float uSkyEyeOn;
uniform vec3 uSunDir, uSunColor, uGroundBounce, uFogSun, uFogTint; uniform float uAirLift; 
const float uSunQ = 3.0;      /* how finely the sun is worked out: there is one way, the finest */
uniform float uHaze, uFill, uEyeIn;      /* the last: 1 when the eye itself is in a room */
uniform vec4 uAir;             /* haze everywhere, damp in woods, mist on the ground, how forward it throws the sun */
uniform vec3 uValley;          /* valley mist: how thick, its floor, how deep it lies */
uniform vec4 uPtPos[${MAX_LIGHTS}];
uniform vec4 uPtCol[${MAX_LIGHTS}];
uniform int uPtCount; uniform int uSwap;
/* rooms: little of the sky and of the lit land reaches in. Its floor point, the
   room's two axes over the ground, its size (half width, back, front, ceiling) and how much
   of the open-air fill is left inside (1: there is no room) */
uniform int uRoomN;
uniform vec4 uRoomA[${SK.ROOMS}], uRoomB[${SK.ROOMS}], uRoomC[${SK.ROOMS}];      /* floor's middle, height | its first axis, half sizes | share of sky thrown about the room, how steep its roof is (0: a flat ceiling), first window, how many */
uniform vec4 uWinA[24], uWinB[24];                 /* middle, half width | which way it looks out (x, z), half height, how much gets in */
${SK.GLSL_WORLD}
${SK.GLSL_PROBES}/* in which room a point lies (1 well inside, 0 out of doors) */
float sk_inRoom(vec3 P, out int which){
  which = -1; float best = 0.0;
  for (int i = 0; i < ${SK.ROOMS}; i++) { if (i >= uRoomN) break; vec3 d = P - uRoomA[i].xyz; if (abs(d.x) + abs(d.z) > 16.0) continue; vec2 l = vec2(dot(d.xz, uRoomB[i].xy), dot(d.xz, vec2(-uRoomB[i].y, uRoomB[i].x)));
    float lean_ = max(0.0, -uRoomC[i].y) * d.y;      /* a tower grows narrower: below nought it is how much of each side it loses in a metre */
    float away = max(max(abs(l.x) - uRoomB[i].z, abs(l.y) - uRoomB[i].w) + lean_, max(-0.1 - d.y, d.y - uRoomA[i].w - 0.06 + abs(l.y) * max(0.0, uRoomC[i].y))), k = 1.0 - smoothstep(0.13, 0.18, away); if (k > best) { best = k; which = i; } }
  return best;
}
/* The light of a room. Every window is a bright sheet of sky above and of lit land below: what it gives to a point falls with the distance and with the slant at both
   ends, so a table under the window is bright, the far corner brown, and each thing is light on the side of the window and dark on the other. What floor and walls
   throw back, what comes through the next room and what the fire lends is worked out beforehand (06e). The eye opens for a room, yet never as far as the room is dark:
   K_roomLight is what is left to the light itself, the rest the exposure does (99), so the windows glare. shine: the windows mirrored in what is polished */
vec3 sk_bounced = vec3(0.0); float sk_within = 0.0;      /* what has been thrown back in a room at least once; and whether this point lies in one: no light of the open land is added there by anyone (07b) */
float sk_roomGain(){ return mix(2.2, K_roomLight, uEyeIn); }      /* out of doors the eye is set for the sun, and a room seen through its door is all but black */
#ifndef NO_LAMPS
float sk_lampSeen(vec3 P, vec3 Ng, int slot, vec3 at, float near_, float far_);
/* Where one thing stands on another the map of shadows is too coarse: the last hand's breadth toward the light is walked over the picture itself. A jar on its shelf, a chest by the wall, a leg on the floor are tied to what they stand on */
#ifdef SK_TOUCH
float sk_touch(vec3 P, vec3 Ng, vec3 to);
#else
float sk_touch(vec3 P, vec3 Ng, vec3 to){ return 1.0; }
#endif
#endif
vec3 sk_windows(vec3 P, vec3 N, vec3 Ng, vec3 R, float rough, int r, out vec3 shine){
  vec3 sum = vec3(0.0); shine = vec3(0.0); int a = int(uRoomC[r].z), m = a + int(uRoomC[r].w);
  vec3 sky = textureLod(uIrradiance, vec3(0.0, 1.0, 0.0), 0.0).rgb; sky = mix(dot(sky, vec3(0.3, 0.5, 0.2)) * mix(vec3(1.06, 1.0, 0.88), vec3(1.17, 0.89, 0.91), uEyeIn), sky, mix(0.75, 0.22, uEyeIn));      /* an eye that has been in the room for a while takes the light of its windows for white: else linen is mint and lime is green */
  vec3 land = mix(dot(uGroundBounce, vec3(0.3, 0.5, 0.2)) * mix(vec3(1.08, 1.0, 0.84), vec3(1.18, 0.90, 0.85), uEyeIn), uGroundBounce, mix(1.0, 0.12, uEyeIn));
  for (int i = a; i < m; i++) {
    vec3 n = vec3(uWinB[i].x, 0.0, uWinB[i].y), d = uWinA[i].xyz - P; float gain = uWinB[i].w; int slot_ = int(gain * 0.5); gain -= 2.0 * float(slot_); if (gain < 0.004) continue;
    float area = 4.0 * uWinA[i].w * uWinB[i].z, d2 = dot(d, d), l = sqrt(d2), from_ = max(dot(d, n) / l, 0.0), to_ = clamp((dot(d, N) / l + 0.06) / 1.06, 0.0, 1.0);
    vec3 L = mix(land * 0.8, sky, clamp(d.y / l * 4.0 + 0.35, 0.0, 1.0)) * gain;
#ifndef NO_LAMPS
    if (slot_ > 0 && from_ * to_ > 0.0) L *= sk_lampSeen(P, Ng, slot_ - 1, uWinA[i].xyz + n * 0.05, 0.085, 0.10) * mix(1.0, sk_touch(P, Ng, d / l), 0.7);
#endif
    sum += L * area * from_ * to_ / (3.14159 * d2 + area);
    float rn = dot(R, n); if (rn > 0.05 && rough < 0.95) { float t = dot(d, n) / rn; vec3 h = R * t - d; float b = 0.05 + rough * rough * t * 0.8, e = max(abs(dot(h, vec3(-n.z, 0.0, n.x))) - uWinA[i].w, abs(h.y) - uWinB[i].z); shine += L * smoothstep(b, -b, e) / (3.14159 * (1.0 + b * b * 6.0)); }
  }
#ifndef NO_ROOMS
  sk_bounced = sk_roomBounce(P, N, r) * K_roomBounce * sk_roomGain();
#endif
  return sum * sk_roomGain();
}

/* how much of the on-screen occlusion a surface takes. Grass lowers it: among blades the
   screen sees neighbours everywhere, and in full strength their feet turn black */
/* THE SOFT LIGHT, handed over (GLSL_SOFT below). A: what falls on a thing from all round, before its own colour, and how deep in a corner it lies. B: what it mirrors of its surroundings, and how much wood stands over it.
   C: the share of the sky a hand's breadth about it, the short shade of what touches it, how much sky is left between houses, how far the light of the yard is known. sk_softOn: it was handed over for this point */
vec4 sk_softA = vec4(0.0), sk_softB = vec4(0.0), sk_softC = vec4(0.0);
#ifdef SOFT_HERE
bool sk_softOn = false;
#else
const bool sk_softOn = false;
#endif
float sk_creaseAmount = 1.0, sk_open = 1.0;      /* the second: what share of the sky is left here, between houses (06c) */
/* to look at one part of the light alone: 1 the sun, 2 all that is not the sun, 3 the dark of creases, 4 the sun's shadow,
   5 how many stops lie between this point in full sun and in shade (a tenth for each).
   6 and 7 are whole pictures, with everything in the sun and with everything out of it: the probe of sun against shade.
   8: how much of the light of an open field comes to this point without the sun, its own creases and all (1 is shown as half) */
uniform int uShow; uniform float uGrey;
#define SK_THROUGH vec3(1.02, 1.10, 0.58)
vec3 sk_shown(vec3 sun, vec3 rest, float ao, float shadow, vec3 full){ return uShow == 1 ? sun : uShow == 2 ? rest : uShow == 3 ? vec3(ao) : uShow == 4 ? vec3(shadow) : vec3(log2(max(dot(full + rest, vec3(0.2126, 0.7152, 0.0722)), 1e-6) / max(dot(rest, vec3(0.2126, 0.7152, 0.0722)), 1e-6)) * 0.1); }
/* how much more fill upright faces get than flat ones: house walls look out over lit land, but
   a stone's flank or a bank of earth looks only at the ground beside it */
float sk_sideFill = 0.62, sk_porous = 0.0, sk_glow = 1.0;      /* the last: how much of the sun a blade lets through to the far side */
float sk_ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
/* The shadow of a fire: the things about it, drawn once into the sheet behind the sun's maps, six faces to a fire, and kept till a door moves. A fire is as big as a hand
   with fingers spread, so its shadows are soft, the softer the farther what throws them stands off */
#ifndef NO_LAMPS
float sk_lampSeen(vec3 P, vec3 Ng, int slot, vec3 at, float near_, float far_){
  vec3 d = P + Ng * 0.025 - at, a = abs(d); vec3 F, U; int f;
  if (a.x >= a.y && a.x >= a.z) { f = d.x > 0.0 ? 0 : 1; F = vec3(sign(d.x), 0.0, 0.0); U = vec3(0.0, 1.0, 0.0); } else if (a.y >= a.z) { f = d.y > 0.0 ? 2 : 3; F = vec3(0.0, sign(d.y), 0.0); U = vec3(0.0, 0.0, 1.0); } else { f = d.z > 0.0 ? 4 : 5; F = vec3(0.0, 0.0, sign(d.z)); U = vec3(0.0, 1.0, 0.0); }
  float z = dot(d, F); if (z < 0.07) return 1.0; vec2 q = vec2(dot(d, cross(F, U)), dot(d, U)) / (z * 1.06); float ref = (6.5 / (6.5 - 0.06)) * (1.0 - 0.06 / (z - 0.012 - 0.006 * z)), sum = 0.0, dice = sk_ign(gl_FragCoord.xy + uShadowTurn) * 6.2832, wide = mix(near_, far_, clamp(z / 2.5, 0.0, 1.0));
  for (int i = 0; i < 8; i++) { float r_ = sqrt((float(i) + 0.5) / 8.0) * wide, t = dice + float(i) * 2.39996; vec2 u = clamp(q + vec2(cos(t), sin(t)) * r_, -0.985, 0.985); sum += texture(uShadowMap, vec4((vec2(float(f), float(slot)) + 0.5 + 0.5 * u) * ${(682 / MAP).toFixed(7)}, 7.0, ref)); }
  return sum / 8.0;
}
#endif

/* ---------- the sun's shadows ----------
   Four maps, one inside the other, in one stack of sheets: half a centimetre a texel at the feet, a
   hand's breadth at the far wood. A point reads only the finest one it lies in; near a map's border
   some of the pixels already read the next, so there is no line where one ends.
   Everything is reckoned in metres: x and y across the light, z towards the sun. */
/* for the check of every point (07b): which parts of the light were worked out here, and which map answered for the sun */
int sk_terms = 0, sk_layer = -1; float sk_sunSeen = 1.0; uniform int uCheck; uniform float uWho;
uniform int uMapFrom;      /* for comparing the maps: the finest that may answer */
/* sk_band: how far into the band along a map's border the point lies, 0 inside to 1 at the border. Within it the next map is asked too and the two
   answers are mixed (sk_shadowLooks, sk_shadowFast): one smooth change over a strip of ground, the same in every picture. It used to be a dice thrown per pixel,
   which only the temporal pass could smooth */
float sk_band = 0.0;
int sk_sheet(vec3 P, float dice, out vec3 q){      /* the sun goes on while the maps are painted one after the other: each is asked from where the sun stood for it. dice: no longer used */
  sk_terms |= 1; sk_layer = 4; sk_band = 0.0;
  for (int i = uMapFrom; i < 4; i++) {
    q = (uShadowView[i] * vec4(P, 1.0)).xyz; vec2 e = abs(q.xy - uShadowAt[i].xy); float d = uShadowAt[i].z - q.z, m = max(e.x, e.y), edge = uShadowSize[i] * 0.99;
    if (m < edge && d > 0.0 && d < uShadowSpan[i]) { sk_layer = i; sk_band = smoothstep(uShadowSize[i] * (0.99 - (i == 0 ? 0.22 : 0.1)), edge, m); return i; }
  }
  return 4;
}
/* where P lies in map c: false if outside its depth */
bool sk_inSheet(vec3 P, int c, out vec3 q){ q = (uShadowView[c] * vec4(P, 1.0)).xyz; float d = uShadowAt[c].z - q.z; return d > 0.0 && d < uShadowSpan[c]; }
/* P on a surface that faces Ng. taps: 8 and more = ground, walls and stones; 4 = leaves and grass; 2 = one look.
   The sun is a disc half a degree across and summer haze widens it by half as much again: an edge blurs by a seventieth of the way from what casts it. First a few
   looks round about find what stands in the way; one counts only if the sun's disc, seen from here,
   could reach round it. Then as many looks as that disc is wide. Which spots are looked at turns from pixel to pixel and
   from frame to frame, and the pass that gathers frames makes one smooth edge of it */
float sk_rowSun = 1.0;      /* how much sun is left for a stem so deep in the wood, spots between the leaves included (07b) */
float sk_blur = 0.0, sk_gap = 30.0;      /* how soft the last shadow asked for was, and how far off stands what threw it */
float sk_lookIn(vec3 P, vec3 Ng, float taps, float dice, int c, vec3 q);
float sk_shadowLooks(vec3 P, vec3 Ng, float taps){
  ${SK.PERF && SK.PERF.flatShadow ? 'return 1.0;' : ''}
  taps = min(taps, 2.0 + 2.0 * uSunQ);
  float dice = sk_ign(gl_FragCoord.xy + uShadowTurn);
  vec3 q; int c = sk_sheet(P, dice, q);
  if (c > 3) return sk_farSun(P);
  float w = sk_band, lit = sk_lookIn(P, Ng, taps, dice, c, q);
  /* in the band along the border both maps answer and the two are mixed (beyond the widest, the land's own shade) */
  if (w > 0.001) { vec3 q2; float next = c < 3 ? (sk_inSheet(P, c + 1, q2) ? sk_lookIn(P, Ng, taps, dice, c + 1, q2) : lit) : sk_farSun(P); lit = mix(lit, next, w); }
  return lit;
}
float sk_lookIn(vec3 P, vec3 Ng, float taps, float dice, int c, vec3 q){
  float size = uShadowSize[c], span = uShadowSpan[c], layer = uShadowLayer[c], texel = size / ${MAP / 2}.0, over = 0.5 / size;
  vec3 n = mat3(uShadowView[c]) * Ng;
  float facing = clamp(n.z, 0.0, 1.0), steep = min(sqrt(1.0 - facing * facing) / max(facing, 0.2), 3.0);
  q += n * (min(texel * (0.7 + 0.6 * steep), 0.16) + 0.002);      /* never farther than a hand: in the widest map it came to half a step, and walls far off stood out before the shade of their own eaves */
  if (taps < 8.0) q.z += 0.018;      /* a blade or a leaf is not the plane it is taken for: it must not shade itself */
  vec2 uv = (q.xy - uShadowAt[c].xy) * over + 0.5;
  float ref = (uShadowAt[c].z - q.z - 0.003 - texel * 0.6) / span;
  float turn = dice * 6.2831853; vec2 cs = vec2(cos(turn), sin(turn));
  if (taps < 3.0) return texture(uShadowMap, vec4(uv + cs * texel * 0.6 * over, layer, ref));
  /* how the surface itself rises towards the sun across the map: a wide filter never takes a face for its own shadow */
  vec2 g = clamp(n.xy / (n.z < 0.0 ? min(n.z, -0.12) : max(n.z, 0.12)), -2.6, 2.6) / span;
  int many = int(min(taps, c == 0 ? 7.0 : 5.0)); float look = max(0.25, texel * 2.5), sum = 0.0, found = 0.0;
  for (int i = 0; i < many; i++) {
    float a = float(i) * 2.3999632, l = look * pow((float(i) + fract(dice * 7.31)) / float(many), 0.9);
    vec2 o = vec2(cs.x * cos(a) - cs.y * sin(a), cs.y * cos(a) + cs.x * sin(a)) * l;
    float gap = (ref + dot(o, g) - textureLod(uShadowZ, vec3(uv + o * over, layer), 0.0).r) * span;
    if (gap > 0.0 && l < gap * 0.0056 + texel * 1.5) { sum += gap; found += 1.0; }
  }
  /* the sun is a disc a little over half a degree wide: an edge is as soft as 0.0093 of the way its shadow has fallen.
     A fern draws its own outline on the mould beside it; a gap in a crown fifteen metres up is a soft round spot */
  float far_ = found > 0.0 ? sum / found : 0.0;      /* the crown of a tall tree is a thousand small holes: each blurs, and by the book all that is left is a grey cloud. The eye expects twigs: past a few steps the edge widens much more slowly */
  float radius = max((min(far_, 3.0) + K_sunDisc * max(far_ - 3.0, 0.0)) * 0.00465, texel * mix(1.6, 0.85, smoothstep(0.05, 0.15, texel))), lit = 0.0; sk_blur = radius; sk_gap = found > 0.0 ? sum / found : 0.0;
  /* Four looks first, spread over the whole disc: where all agree, in the open and in the deep of a shade, that is the answer, and most of a wood lies there. Only at an edge are ten more
     spent: eight alone left a weave of dots on every sunlit stem that two frames in motion could not wash out */
  int full_ = found > 0.0 ? (many > 5 ? 10 : 7) : 3, done_ = min(full_, 4); float all_ = float(full_);
  /* a wall the sun only grazes rises towards it far steeper than the slope allowed above: the wide looks met the wall itself and it wore a net of dots. What is missing is made up here, never more than a hand's breadth */
  float graze_ = max(0.0, min(sqrt(1.0 - facing * facing) / max(facing, 0.02), 24.0) - 2.6);
  for (int i = 0; i < full_; i++) {
    if (i == 4 && (lit < 0.004 || lit > 3.996)) break;
    float n_ = full_ == 10 ? float((9 + i * 7) % 10) : full_ == 7 ? float((6 + i * 4) % 7) : float(i), a = n_ * 2.3999632 + 1.1, l = radius * sqrt((n_ + fract(dice * 3.77 + 0.5)) / all_);
    vec2 o = vec2(cs.x * cos(a) - cs.y * sin(a), cs.y * cos(a) + cs.x * sin(a)) * l;
    lit += texture(uShadowMap, vec4(uv + o * over, layer, ref + dot(o, g) - min(l * graze_, 0.12) / span)); done_ = i + 1;
  }
  /* what stands a hand's breadth away and lets light through (a leaf, a blade) never throws a black hole on the ground:
     one rule for earth, grass, herbs and stones alike, so no two of them disagree */
  float close_ = found > 0.0 ? 1.0 - smoothstep(0.25, 1.1, sum / found) : 0.0;
  return mix(0.04 * close_, 1.0, lit / float(done_));
}
/* the clouds' own shadows, wide soft patches that drift over the valley down the sun */
uniform vec4 uCloudShade;      /* how deep, and where they have drifted to */
float sk_cloud(vec3 P){ ${SK.PERF && SK.PERF.flatCloud ? 'return 1.0;' : ''}
  if (uCloudShade.x <= 0.0) return 1.0;
  vec2 p = (P.xz - uSunDir.xz / max(uSunDir.y, 0.2) * P.y) / 1800.0 + uCloudShade.yz;
  float k = textureLod(uOcc, vec3(fract(p), 5.0), 0.0).b;      /* drawn once for each hour: 06a */
  /* about the walker in a wood a cloud is a thin one: the spots of sun and the shafts stay. From afar it lies on the crowns in full */
  if (k > 0.0 && uOccOn > 0.5) k *= 1.0 - 0.85 * sk_inWood(P.xz) * (1.0 - smoothstep(70.0, 190.0, distance(P.xz, uCamPos.xz)));
  return 1.0 - uCloudShade.x * 0.62 * k;      /* a summer cloud is thin: under it the meadow dims, it does not go out */
}
/* Under a tree no sun falls, and yet each blade there has its shade: the light comes down from the bright part of the sky, and the blade before it stands in
   its way. A map of its own holds what is low about the feet (grass, herbs, ferns), seen from there. x: how much of that light comes, y: how far the map is good */
int sk_kind = 0;
float sk_foot = 1.0;      /* how much sky the things that stand round this very spot leave it (21a) */
float sk_house = 0.0; vec4 sk_yard = vec4(0.0);      /* the light of the yard on this very face, by rays (06c), and how far it is known */
      /* 1 on what men have built, in open land: 07b */
float sk_skyShade = 1.0, sk_solid = 1.0;      /* sk_solid: how much of the light from all round a solid, built thing keeps; nothing shines through it, and its corners hold the dark */
vec2 sk_skyLook(vec3 P){ ${SK.PERF && SK.PERF.flatSkyLook ? 'return vec2(0.8, 1.0);' : ''}
  if (uSkyEyeOn < 0.5) return vec2(1.0, 0.0);
  vec3 q = (uSkyEye * vec4(P, 1.0)).xyz * 0.5 + 0.5; vec2 m = abs(q.xy - 0.5); float good = smoothstep(0.5, 0.465, max(m.x, m.y)) * step(q.z, 1.0);      /* the whole box, faded only over its last 40 cm: it used to give up at 9.6 m */ if (good <= 0.0) return vec2(1.0, 0.0);
  float a = sk_ign(gl_FragCoord.xy + uShadowTurn) * 6.2831853, ref = q.z - 0.0011, tight = 0.0, wide = 0.0;
  for (int i = 0; i < 4; i++) { float b = a + float(i) * 1.5707963; vec2 o = vec2(cos(b), sin(b)); float g1 = (ref - textureLod(uShadowZ, vec3(q.xy + o * 0.00022, 6.0), 0.0).r) * 24.0, g2 = (ref - 0.0004 - textureLod(uShadowZ, vec3(q.xy + o.yx * (0.0009 + 0.0007 * float(i)), 6.0), 0.0).r) * 24.0; tight += max(texture(uShadowMap, vec4(q.xy + o * 0.00042, 6.0, ref)), g1 <= 0.0 ? 0.0 : 0.85 * smoothstep(0.35, 1.2, g1)); wide += g2 <= 0.0 ? 1.0 : 0.85 * smoothstep(0.35, 1.2, g2); }
  return vec2(tight * 0.15 + wide * 0.10, good);
}
/* four pixels side by side look at different spots and then share what they saw: four times the looks for the price of one */
float sk_shadowTaps(vec3 P, vec3 Ng, float taps){
  float lit = sk_shadowLooks(P, Ng, taps); vec2 s = 0.5 - mod(floor(gl_FragCoord.xy), 2.0);
  lit += s.x * clamp(dFdx(lit), -1.0, 1.0); lit += s.y * clamp(dFdy(lit), -1.0, 1.0);
  return clamp(lit, 0.0, 1.0);
}
float sk_shadow(vec3 P, vec3 Ng){ return sk_shadowTaps(P, Ng, 9.0); }
/* one look, for fog, water, and whatever is too small to have an edge */
float sk_fastIn(int c, vec3 q){ float size = uShadowSize[c]; return texture(uShadowMap, vec4((q.xy - uShadowAt[c].xy) * 0.5 / size + 0.5, uShadowLayer[c], (uShadowAt[c].z - q.z - 0.035 - size * 0.0012) / uShadowSpan[c])); }
float sk_shadowFast(vec3 P){
  ${SK.PERF && SK.PERF.flatShadow ? 'return 1.0;' : ''}
  vec3 q; int c = sk_sheet(P, 0.3, q);
  if (c > 3) return sk_farSun(P + uSunDir * 2.4);
  float w = sk_band, lit = sk_fastIn(c, q);
  if (w > 0.001) { vec3 q2; lit = mix(lit, c < 3 ? (sk_inSheet(P, c + 1, q2) ? sk_fastIn(c + 1, q2) : lit) : sk_farSun(P + uSunDir * 2.4), w); }      /* the same band as sk_shadowLooks */
  return lit;
}

/* creases and contacts, measured on screen a frame ago and found again where this point
   stood then; where the depth no longer matches (something moved in front) there is none */
bool sk_quick = false;      /* blades and leaves: one look at the neighbours is enough */
float sk_contact = 0.0; vec3 sk_gi = vec3(0.0);       /* the short sun shadow found with it */
/* how much of the ground round about stands in the sun, 0..1: the light that comes back off it
   is what fills the shade beside a sunny yard, and what is missing deep in a wood */
vec4 sk_gather = vec4(0.0);      /* what the rays of this point brought home (09), and how far they are to be trusted */
vec3 sk_open3 = vec3(0.0);      /* which way the view is left open; nought when it is not known */
/* eight looks at the land round a point, more of them on the side the surface faces */
float sk_litAround(vec3 P, vec3 N, float turn){
  float sum = 0.0, total = 0.0;
  for (int i = 0; i < 8; i++) {
    float a = float(i) * 2.399963 + turn * 6.283185, r = 1.2 + 13.0 * pow((float(i) + fract(turn * 5.0)) / 8.0, 1.4);
    vec2 d = vec2(cos(a), sin(a));
    float w = (0.35 + max(dot(d, N.xz), 0.0) * 1.6) / (1.0 + r * 0.09);
    vec3 q = P + vec3(d.x, 0.0, d.y) * r;
    if (uOccOn > 0.5) q.y = sk_occ(q.xz).a + 0.45;
    sum += w * sk_shadowFast(q); total += w;
  }
  return sum / total;
}
float sk_screenAsk(vec3 P);
vec3 sk_screenAt = vec3(1e9); float sk_screenWas = 1.0;      /* asked twice for one point: once is enough */
float sk_screenAO(vec3 P){ if (P == sk_screenAt) return sk_screenWas; sk_screenAt = P; return sk_screenWas = sk_screenAsk(P); }
float sk_screenAsk(vec3 P){ ${SK.PERF && SK.PERF.flatAO ? 'sk_terms |= 12; sk_contact = 0.0; sk_open3 = sk_gi = vec3(0.0); sk_gather = vec4(0.0); return 0.86;' : ''}
  sk_terms |= 12; sk_contact = 0.0; sk_open3 = vec3(0.0); sk_gi = vec3(0.0); sk_gather = vec4(0.0);
  if (uAOOn < 0.5) return 1.0;
  vec4 c = uAOViewProj * vec4(P, 1.0);
  /* what was not on the screen a picture ago is as dim as such things are on the whole: left bright, it stood as a pale band with a ruled edge */
  float guess = sk_quick ? 0.58 : 0.86; if (c.w <= 0.1) { sk_contact = sk_quick ? 0.25 : 0.0; return guess; }
  vec2 uv = c.xy / c.w * 0.5 + 0.5;
  vec2 rim_ = smoothstep(vec2(0.0), vec2(0.05), min(uv, 1.0 - uv)); float known = rim_.x * rim_.y; if (known <= 0.0) { sk_contact = sk_quick ? 0.25 : 0.0; return guess; }
  /* of the four nearest points of the half-sized map the one that lies on this very thing: mixed together, the leaf washed away the shade on the earth right under it */
  vec2 size_ = vec2(textureSize(uAOMap, 0).xy), cell_ = floor(uv * size_ - 0.5), part_ = uv * size_ - 0.5 - cell_; vec4 t = vec4(0.0); float all_ = 0.0, gap = 1e5; vec2 from_ = uv, mid_ = vec2(0.0); float strict_ = 0.006 + c.w * 0.006;
  for (int i = 0; i < 4; i++) { vec2 o = vec2(i & 1, i >> 1), b = mix(1.0 - part_, part_, o); vec4 q = texelFetch(uAOMap, ivec3(clamp(cell_ + o, vec2(0.0), size_ - 1.0), 0), 0); float g = abs(c.w - q.g), w = (b.x * b.y + 0.02) / (1.0 + (g * g) / (strict_ * strict_)); w *= w > 0.0 ? 1.0 : 0.0; t += q * w; mid_ += (cell_ + o + 0.5) * w; all_ += w; gap = min(gap, g); }
  t /= max(all_, 1e-6); from_ = mid_ / max(all_, 1e-6) / size_;
  float tolerance = 0.018 + c.w * 0.012;
  /* at the rim of a leaf the map holds the leaf, not what lies behind it: ask the neighbours
     before giving up, or every blade is drawn round with a bright line */
  if (gap > tolerance) {
    vec2 px = 1.6 / vec2(textureSize(uAOMap, 0).xy);
    for (int i = 0; i < (sk_quick ? 2 : 8); i++) { float a = float(i) * (sk_quick ? 2.9 : 0.7854) + 0.4; vec2 w = uv + vec2(cos(a), sin(a)) * px * (i % 2 == 0 ? 1.0 : 2.4); vec4 q = textureLod(uAOMap, vec3(w, 0.0), 0.0); float g = abs(c.w - q.g); if (g < gap) { gap = g; t = q; from_ = w; } }
  }
  float off = clamp((gap - tolerance) / tolerance, 0.0, 1.0);
  sk_contact = mix(sk_quick ? 0.25 : 0.0, mix(t.b, sk_quick ? 0.25 : 0.0, off), known); vec4 g_ = textureLod(uAOMap, vec3(from_, 1.0), 0.0); sk_gi = g_.rgb * (1.0 - off) * known; sk_gather = textureLod(uAOMap, vec3(from_, 2.0), 0.0); sk_gather.rgb /= max(sk_gather.a, 1e-3); sk_gather.a *= (1.0 - off) * known;
  { vec2 f_ = vec2(t.a, g_.a); vec3 b_ = vec3(f_.x, 1.0 - abs(f_.x) - abs(f_.y), f_.y); if (b_.y < 0.0) b_.xz = (1.0 - abs(f_.yx)) * vec2(f_.x >= 0.0 ? 1.0 : -1.0, f_.y >= 0.0 ? 1.0 : -1.0); sk_open3 = normalize(b_) * (1.0 - off) * known; }
  return mix(guess, mix(t.r, sk_quick ? 0.50 : 0.72, off), known);
}

float sk_ggx(float NoH, float a){ float a2 = a * a; float d = NoH * NoH * (a2 - 1.0) + 1.0; return a2 / (3.14159265 * d * d); }
float sk_smith(float NoV, float NoL, float a){ return 0.5 / max(NoL * (NoV * (1.0 - a) + a) + NoV * (NoL * (1.0 - a) + a), 1e-4); }
vec3 sk_fresnel(vec3 F0, float VoH){ float f = 1.0 - VoH; float f2 = f * f; return F0 + (1.0 - F0) * f2 * f2 * f; }
vec3 sk_envBRDF(vec3 F0, float rough, float NoV){
  vec4 r = rough * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
  float a004 = min(r.x * r.x, exp2(-9.28 * NoV)) * r.x + r.y;
  vec2 ab = vec2(-1.04, 1.04) * a004 + r.zw;
  return F0 * ab.x + ab.y;
}

struct SKSurface {
  vec3 P;          /* world position */
  vec3 N;          /* shading normal (may be normal-mapped) */
  vec3 Ng;         /* geometric normal */
  vec3 albedo;     /* linear */
  float ao;        /* 0..1: baked occlusion, also how much sky is seen */
  float rough;
  float metal;
  float thin;      /* 0..1: light passes through (leaves, grass, cloth) */
};

/* Light from everywhere but the sun itself comes from one place: the light worked out for the valley (06b). Near by,
   what is on the screen adds the finest of it: the dark in a crease and the colour one thing throws on the next */
vec3 sk_creased(float ao, vec3 a){ ao = ao * mix(0.90, 1.0, ao); vec3 x = 2.04 * a - 0.33, y = -4.8 * a + 0.64, z = 2.76 * a + 0.69; return max(vec3(ao), ((ao * x + y) * ao + z) * ao); }      /* light thrown about inside a crease: what is pale never goes black */
float sk_seen(vec3 E){ return 0.5 * dot(E, vec3(0.2126, 0.7152, 0.0722)) / max(dot(textureLod(uIrradiance, vec3(0.0, 1.0, 0.0), 0.0).rgb * vec3(1.10, 1.0, 0.82) * uSkyK, vec3(0.2126, 0.7152, 0.0722)), 1e-5); }
/* The cells of the valley's light know that a shed or a gateway stands here, and the field of nooks by the houses (06c) knows it too. One multiplied by the other told it twice. The cells are a metre wide and see a shed as nearly solid (5 of a hundred where 50 get in), the nooks see no farther than the next wall: the truth lies between */
float sk_openOnce(SKWorld w, vec3 at, vec3 n, vec3 E){ if (uSwap == 40) return sk_open; vec3 L = vec3(0.2126, 0.7152, 0.0722); float v_ = clamp(dot(E, L) / max(dot(sk_openLight(at, n), L), 1e-5), 0.02, 1.0); return mix(min(1.0 / v_, max(sqrt(sk_open / v_), K_leastOpen / v_)), sk_open, max(w.wood, 1.0 - sk_openLand(at.xz))); }
/* RAIN. What lies open to the sky is darker and has a gleam. Bare earth turns to mud, nearly black brown, every clod shining toward the light; in the ruts and hollows stands a film of water no deeper than a finger, and in it the sky */
float sk_wetNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec4 h = fract(sin(vec4(dot(i, vec2(127.1, 311.7)), dot(i + vec2(1.0, 0.0), vec2(127.1, 311.7)), dot(i + vec2(0.0, 1.0), vec2(127.1, 311.7)), dot(i + vec2(1.0, 1.0), vec2(127.1, 311.7)))) * 43758.5453); return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y); }
/* a road trodden by cattle in the rain: clods and the holes between them. How high it stands at a place */
float sk_clods(vec2 p){ vec2 q = p + 0.55 * vec2(sk_wetNoise(p * 1.3 + 3.0), sk_wetNoise(p * 1.3 + 59.0)) + 0.13 * vec2(sk_wetNoise(p * 5.1 + 13.0), sk_wetNoise(p * 5.1 + 29.0)); float a = sk_wetNoise(mat2(0.80, 0.60, -0.60, 0.80) * q * 3.1), b = sk_wetNoise(mat2(0.28, -0.96, 0.96, 0.28) * q * 7.7 + 31.0), c = sk_wetNoise(mat2(0.71, 0.70, -0.70, 0.71) * q * 17.0 + 71.0); return a * 0.46 + smoothstep(0.25, 0.80, b) * 0.36 + c * 0.18; }
void sk_wetten(inout SKSurface s, float open_){
  float w_ = uWet * open_, up_ = smoothstep(-0.1, 0.75, s.Ng.y), leaf_ = smoothstep(0.02, 0.15, s.thin);
  if (sk_kind == 3 || sk_kind == 13) { float earth_ = smoothstep(0.96, 1.10, s.albedo.r / max(s.albedo.g, 1e-4)), flat_ = smoothstep(0.90, 0.985, s.Ng.y), n_ = sk_wetNoise(s.P.xz * 0.75) * 0.55 + sk_wetNoise(s.P.xz * 2.3 + 17.0) * 0.30 + sk_wetNoise(s.P.xz * 7.1 + 5.0) * 0.15;
    float film_ = earth_ * flat_ * smoothstep(0.42, 0.60, n_ + 0.42 * (1.0 - s.ao) + 1.1 * (s.N.y - 0.93)) * w_, damp_ = w_ * up_;
    s.albedo *= mix(vec3(1.0), mix(vec3(0.52, 0.53, 0.50), vec3(0.37, 0.315, 0.265), earth_), damp_); s.albedo *= 1.0 - 0.35 * film_;
    s.rough = mix(s.rough, mix(0.62, 0.31, earth_), damp_); s.rough = mix(s.rough, 0.19, film_); s.N = normalize(mix(s.N, normalize(mix(s.Ng, vec3(0.0, 1.0, 0.0), 0.75)), film_ * 0.80));
    float far_ = distance(s.P, uCamPos), trod_ = earth_ * damp_ * smoothstep(0.80, 0.95, s.Ng.y) * (1.0 - smoothstep(9.0, 24.0, far_)) * smoothstep(0.42, 0.74, sk_wetNoise(s.P.xz * 0.37 + 41.0) * 0.62 + 0.38 * sk_wetNoise(s.P.xz * 1.25 + 7.0)) * (0.35 + 0.65 * sk_wetNoise(s.P.xz * 2.6 + 23.0));      /* here and there only: most of the road is smooth, wet earth */
    if (trod_ > 0.02) { float e_ = 0.010 + 0.0016 * far_, h_ = sk_clods(s.P.xz), hx_ = sk_clods(s.P.xz + vec2(e_, 0.0)), hz_ = sk_clods(s.P.xz + vec2(0.0, e_)); vec2 sl_ = clamp(vec2(hx_ - h_, hz_ - h_) / e_ * 0.050, -0.7, 0.7); float full_ = max(film_, trod_) * smoothstep(0.40, 0.27, h_);      /* the holes hold water, the clods stand out of it */
      s.N = normalize(s.N - vec3(sl_.x, 0.0, sl_.y) * trod_ * (1.0 - 0.92 * full_)); s.albedo *= mix(1.0, mix(0.66, 1.18, smoothstep(0.25, 0.72, h_)), trod_); s.rough = mix(s.rough, mix(mix(0.36, 0.52, smoothstep(0.35, 0.75, h_)), 0.17, full_), trod_); s.ao *= mix(1.0, mix(0.72, 1.0, smoothstep(0.22, 0.5, h_)), trod_); }
    sk_porous *= 1.0 - damp_ * mix(0.5, 1.0, earth_); }
  else { float d_ = w_ * mix(up_, 1.0, leaf_ * 0.3) * smoothstep(0.1, 0.5, s.ao); s.albedo *= mix(vec3(1.0), mix(vec3(0.50, 0.48, 0.47), vec3(0.64, 0.63, 0.62), leaf_), d_); s.rough = mix(s.rough, min(s.rough, mix(0.38, 0.50, leaf_)), d_ * 0.85); sk_porous *= 1.0 - d_; } }
vec3 sk_surfaceShadowed(SKSurface s, float shadow){
#ifdef NO_ROOMS
  const int room_ = -1; const float in_ = 0.0, roofed = 1.0;
#else
  int wetIn_; float wetRoom_ = uRoomN > 0 ? sk_inRoom(s.P + s.Ng * 0.12, wetIn_) : 0.0; int room_; float in_, roofed;
#endif
#ifdef NO_ROOMS
  if (uWet > 0.0) sk_wetten(s, 1.0);
#else
  if (uWet > 0.0) sk_wetten(s, 1.0 - wetRoom_);
#endif
  if (uShow == 6) shadow = 1.0; else if (uShow == 7) shadow = 0.0;
  vec3 V = normalize(uCamPos - s.P);
  float rough = clamp(s.rough, 0.08, 1.0), a = rough * rough;
  float NoV = max(dot(s.N, V), 1e-3);
  vec3 F0 = mix(vec3(0.035), s.albedo, s.metal);
  vec3 diffuseColor = uGrey > 0.0 ? vec3(uGrey) : s.albedo * (1.0 - s.metal);
  vec3 diffuse = vec3(0.0), specular = vec3(0.0);
  float leafy = smoothstep(0.02, 0.2, s.thin);
  bool soft_ = sk_softOn; float creases; if (soft_) { creases = sk_softA.a; sk_contact = sk_softC.y; sk_gi = vec3(0.0); } else creases = mix(1.0, sk_screenAO(s.P), sk_creaseAmount * (1.0 - 0.2 * clamp(s.thin, 0.0, 1.0))); if (!soft_ && s.thin <= 0.02 && uOccOn > 0.5) creases = pow(creases, mix(1.0, 1.4, sk_inWood(s.P.xz)));      /* where one thing stands on another it is dark: foot of a stem, underside of a log */
  /* Grass in the shade of open land. What a blade hides of the sky from its neighbours was counted by the tuft, by the picture and by the map from above, one upon the other, and blades in the shade went black. Light goes through them and from one to the next: none is ever quite without */
  float blade_ = smoothstep(0.03, 0.12, s.thin) * sk_openLand(s.P.xz); float down_ = 1.0 - s.ao; float lift_ = blade_ * (sk_kind == 10 || sk_kind == 11 || sk_kind == 14 ? 0.0 : 1.0);      /* Leaves of herbs, ferns and bushes have no floor of sky and no third more light in the shade: with them the heart of a plant was as light as its rim, and it stood flat. The sun still dies away down between them (bladeDepth) */
  if (lift_ > 0.0) { s.ao = mix(s.ao, mix(K_bladeLeast, 1.0, s.ao), lift_); creases = mix(creases, mix(K_bladeLeast, 1.0, creases), lift_); }
  vec3 shine_ = vec3(0.0);
#ifdef NO_ROOMS
#else
  in_ = wetRoom_; room_ = wetIn_; roofed = 1.0 - in_;
  sk_within = in_;
  /* what corners hide belongs to the light that comes from all round; and as it comes from wood it never goes out altogether: the next board throws it back, in its own colour */
  if (in_ > 0.0) { vec3 first_ = sk_windows(s.P, s.N, s.Ng, reflect(-V, s.N), rough, room_, shine_); sk_bounced *= in_ * sk_creased(mix(1.0, s.ao * creases, K_roomCorner), diffuseColor); diffuse += in_ * first_ * mix(1.0, creases, 0.45) + sk_bounced; }
#endif
  vec3 R = reflect(-V, s.N), walled_ = vec3(0.0);
  float under_ = 0.0;
  if (soft_) { under_ = sk_softB.a; diffuse = sk_softA.rgb; specular = sk_softB.rgb; sk_skyShade = sk_softC.x; } else {
  if (roofed > 0.0) {
    /* asked for a step out of the surface, so a wall is lit by what stands before it and not by what is in it */
    vec3 at = s.P + s.Ng * 0.62 + vec3(0.0, 0.2, 0.0); SKWorld w = sk_world(at);
    under_ = w.wood; float lee_ = sk_valley(s.P); vec3 toLight = s.thin > 0.05 ? s.N : normalize(s.N + 0.85 * (sk_open3 - s.Ng * length(sk_open3)) + s.Ng * 1e-3), amb_ = sk_ambient(w, at, toLight) /* asked once: written twice it is pasted into the program twice, and the Direct3D compiler takes seconds over each copy */, E = amb_ * sk_openOnce(w, at, toLight, amb_) * lee_ * mix(1.0, 1.18, (1.0 - smoothstep(0.3, 0.7, abs(s.Ng.y))) * step(s.thin, 0.01));      /* a wall looks out over the lit yard */
    /* what a timber wall gets in the shade: the sky over the yard, and from below the light the ground throws up, so the round of a log runs softly from pale to dim and not from white to black */
    if (sk_house > 0.0) { vec3 d_ = mix(s.Ng, s.N, 0.4); d_.y *= d_.y < 0.0 ? 0.35 : 0.8; d_ = normalize(d_ + s.Ng * 1e-3); vec3 e_ = sk_ambient(w, at, d_); walled_ = (e_ * 1.1 * sk_openOnce(w, at, d_, e_) + uSunColor * max(uSunDir.y, 0.0) * 0.3183 * vec3(0.20, 0.158, 0.110) * (0.5 - 0.5 * s.Ng.y) * sk_cloud(s.P) * K_houseBounce * sk_open) * lee_; }
    /* a leaf is lit from both its sides */
    if (s.thin > 0.0 && uSwap != 12) E = mix(E, 0.62 * E + 0.38 * sk_open * lee_ * sk_ambient(w, at, -s.N), clamp(s.thin * 1.4, 0.0, 1.0));
    /* petals and pale blades: in the shade they are grey, not lamps; light goes through them and is lost between them */
    if (s.thin > 0.02) E /= 1.0 + 2.2 * max(dot(diffuseColor, vec3(0.2126, 0.7152, 0.0722)) - 0.10, 0.0);
    vec3 old_ = E * sk_creased(s.ao * creases, diffuseColor) + sk_gi * (0.5 + 0.5 * s.ao), new_ = sk_gather.rgb * sk_creased(mix(s.ao, 1.0, 0.35), diffuseColor);
    if (sk_kind >= 2) new_ = max(new_, old_ * 0.85 * under_);      /* the rays meet leaves and stop; in truth a third of the light goes on through them, and the cells know it */
    diffuse += mix(old_, new_, sk_gather.a * (1.0 - 0.45 * clamp(s.thin * 2.0, 0.0, 1.0))) * roofed * sk_solid * mix(1.0, mix(0.58, 1.0, smoothstep(0.25, 0.88, creases)), step(sk_solid, 0.999));
    vec3 env = textureLod(uSkyCube, vec3(R.x, max(R.y, 0.02), R.z), 2.0 + rough * 6.0).rgb * uSkyK, seen = sk_ambient(w, at, R), open = textureLod(uIrradiance, vec3(R.x, max(R.y, 0.0), R.z), 0.0).rgb * uSkyK; sk_terms |= 2 | 16;
    /* what is mirrored under trees is leaves with bits of sky between them: paler than the open sky */
    env = mix(env, vec3(dot(env, vec3(0.2126, 0.7152, 0.0722))) * vec3(1.06, 1.0, 0.9), min(1.4 * w.wood, 0.92));
    /* what is mirrored is sky only where sky is seen; elsewhere it is the lit surroundings */
    float sky_ = clamp((seen.b / max(open.b, 1e-3) - 0.25) * 1.5, 0.0, 1.0) * (1.0 - 0.5 * smoothstep(0.3, 0.8, rough)), horizon = clamp(1.0 + dot(R, s.Ng), 0.0, 1.0);
    seen = mix(seen, vec3(dot(seen, vec3(0.2126, 0.7152, 0.0722))) * vec3(1.06, 1.0, 0.86), 0.85 * w.wood);      /* and leaf mould, porous and damp, mirrors next to nothing */
    specular += mix(seen, env, sky_) * mix(1.0, 0.22, leafy) * sk_envBRDF(F0, rough, NoV) * horizon * horizon * clamp(pow(NoV + creases * s.ao, exp2(-16.0 * rough - 1.0)) - 1.0 + creases * s.ao, 0.0, 1.0) * roofed * sk_open * sk_solid * (1.0 - max(0.75 * w.wood * smoothstep(0.72, 0.92, rough), 0.8 * sk_porous));
  }
  /* One shade, counted once. What a thing hides of the sky from itself, what the picture finds in its corners, and what the map from above says lies over it are three
     looks at the same leaves overhead. Multiplied, they made the floor of a wood six times darker than the crowns thirty steps off; the true share lies near the darkest of the three */
  float once_ = max(under_, uSwap == 40 ? 0.0 : K_openOnce * sk_openLand(s.P.xz)); if (sk_kind >= 3 && once_ > 0.0) { float all_ = max(s.ao * creases * sk_skyShade, 0.004), one_ = min(min(s.ao, creases), sk_skyShade); diffuse *= mix(1.0, clamp(mix(all_, one_, K_shadeOnce) / all_, 1.0, 6.0), once_); }
  /* that shade the thing throws on the ground at its foot comes on top: in a wood the darkest of the three looks is the roof of leaves, and log and stem stood there without any. What the picture found already is not counted again */
  if (sk_foot < 1.0) sk_skyShade *= mix(min(1.0, sk_foot / max(creases, 0.05)), mix(sk_foot, 1.0, 0.30 * under_), 0.35 + 0.65 * under_);
  /* where hardly any sky gets in, what comes back off the next clod or leaf has been taken for light of its own by every measure above: an inch under a log is as good as night. Only the last third goes down; what keeps
     more than half of its sky keeps all of it. What light is left there has been handed on from surface to surface and is of their colour (Jimenez et al., GTAO, 2016) */
  if (uShow >= 40) { vec3 at_ = s.P + s.Ng * 0.62 + vec3(0.0, 0.2, 0.0), L_ = vec3(0.2126, 0.7152, 0.0722); float all_ = dot(sk_openLight(at_, s.N), L_);      /* for proofs: every measure of the shade alone (tools/look/tiene.py) */
    return vec3(uShow == 40 ? dot(sk_ambient(sk_world(at_), at_, s.N), L_) / max(all_, 1e-5) : uShow == 41 ? sk_open : uShow == 42 ? s.ao : uShow == 43 ? creases : uShow == 44 ? sk_solid : uShow == 45 ? sk_skyShade : uShow == 46 ? sk_foot : uShow == 47 ? dot(diffuse, L_) / max(all_, 1e-5) : sk_valley(s.P)); }
  if (K_deepShade > 0.0) { float hole_ = mix(min(min(s.ao, creases), min(sk_foot, 1.0)), s.ao * creases * min(sk_foot, 1.0), uSwap == 40 ? 1.0 : max(under_, 1.0 - sk_openLand(s.P.xz))), deep_ = smoothstep(0.02, 0.46, hole_); vec3 hue_ = diffuseColor / max(max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)), 1e-3); float much_ = K_deepShade * roofed; diffuse *= mix(vec3(1.0), pow(vec3(deep_ * 0.94 + 0.06), 1.35 - 0.45 * hue_), much_); specular *= mix(1.0, deep_, K_deepShade); }
  diffuse *= mix(mix(sk_skyShade, max(sk_skyShade, K_bladeLeast), lift_) * mix(K_openShade, K_woodShade, under_) * mix(1.0, K_bladeShade, lift_), 1.0, in_); specular *= mix(sk_skyShade, 1.0, in_);
  /* A house in its own shade. Six measures of the same corner were multiplied on it: every crack in a board and every joint went black beside pale grain, and the wall fell to pieces. On pictures of the game held up by the owner
     fine things in the shade stand 2 to 4 of L* apart, here it was 9. So: the darkest of the three looks counts, once; and what is thrown about in a crack fills it, so the drawing of the wood is held closer together than in the sun */
  if (sk_house > 0.0 && roofed > 0.0) { float one_ = mix(1.0, min(s.ao, creases), K_houseCorner) * mix(1.0, min(sk_skyShade, 1.0), K_houseEave), y_ = dot(diffuseColor, vec3(0.2126, 0.7152, 0.0722)); vec3 soft_ = walled_ * sk_creased(one_, diffuseColor) * mix(sk_solid, 1.0, 0.45) * K_houseShade * pow(clamp(y_ / 0.15, 0.06, 6.0), sk_kind <= 2 ? -K_houseSoft : -0.5 * K_houseSoft); /* beside the sun the shade on a pale wall is blue, for only the sky looks at it: measured on one wall of the game half in the sun, L* 61 and b* +2 against 37 and -6 */
    soft_ *= mix(vec3(1.0), vec3(0.90, 0.99, 1.20), K_houseCool * smoothstep(0.12, 0.42, y_)) * (sk_kind == 3 || sk_kind == 13 ? K_groundShade : 1.0); 
    /* Where the rays of the yard are known (06c) they say it all, and no measure of the same roof is laid over them: only the fine corners of a hand's breadth, which they cannot see, and what a tree overhead takes away */
    if (sk_yard.a > 0.0) { vec3 at_ = s.P + s.Ng * 0.62 + vec3(0.0, 0.2, 0.0), W_ = vec3(0.2126, 0.7152, 0.0722); float crown_ = clamp(dot(sk_ambient(sk_world(at_), at_, s.Ng), W_) / max(dot(sk_openLight(at_, s.Ng), W_) * sk_dark(0.0), 1e-5), 0.25, 1.0); crown_ = mix(1.0, sqrt(crown_), smoothstep(0.55, 0.90, sk_open));
      float fine_ = mix(1.0, min(s.ao, creases), K_houseCorner) * mix(1.0, sk_foot, 0.30); float deep_ = clamp(dot(sk_yard.rgb, W_) / max(dot(sk_openLight(at_, vec3(0.0, 1.0, 0.0)), W_) * sk_dark(0.0), 1e-5) * 1.4, 0.0, 1.0);      /* the eye that stands in the yard does not open for the back of a shed */
      vec3 ray_ = sk_yard.rgb * pow(max(deep_, 0.03), K_yardDeep) * crown_ * sk_valley(s.P) * sk_creased(fine_, diffuseColor) * K_yardShade * pow(clamp(y_ / 0.15, 0.06, 6.0), sk_kind <= 2 ? -K_houseSoft : -0.5 * K_houseSoft) * mix(vec3(1.0), vec3(0.92, 0.99, 1.14), K_houseCool * smoothstep(0.12, 0.42, y_));
      soft_ = mix(soft_, ray_, sk_yard.a); }
    diffuse = mix(diffuse, soft_, sk_house * roofed * (1.0 - under_)); }
  /* Out in the open the shade is lit by the sky alone and is next to grey, and the sun beside it is warm; under crowns the shade stays green. The other way about, yellow shade and pale sun, the village looked cold and dead (docs/grafika/06) */
  }
  float out_ = uOccOn > 0.5 ? (1.0 - under_) * (1.0 - sk_inWood(s.P.xz)) : 1.0 - under_; if (!soft_) diffuse *= mix(vec3(1.0), vec3(0.965, 0.995, 1.155), K_openCool * out_ * roofed * smoothstep(0.2, 0.45, uSunDir.y) * (1.0 - 0.75 * sk_house * sk_yard.a));
  specular += shine_ * 0.35 * sk_roomGain() * in_ * smoothstep(0.35, 0.85, s.ao * creases) * sk_envBRDF(F0, rough, NoV);

#ifdef SOFT_ONLY
  sk_softA = vec4(diffuse, creases); sk_softB = vec4(specular, under_); sk_softC = vec4(sk_skyShade, sk_contact, sk_open, sk_yard.a); return vec3(0.0);
#endif
  /* the sun */
  vec3 rest_ = diffuse, restS_ = specular; vec2 leafage_ = sk_leaves(s.P, uSunDir) * roofed;
  if (leafage_.x > 0.15 && shadow < 0.98) shadow += (1.0 - shadow) * sk_pinholes((uShadowView[0] * vec4(s.P, 1.0)).xy, leafage_.x, uTime, max(distance(uCamPos, s.P) * 0.006, 0.5 - 0.17 * uSunQ)) * smoothstep(2.5, 6.0, sk_gap) * K_fleck * sk_fleckHere(sk_poolRank(s.P, uSunDir)) * mix(0.42, 1.0, smoothstep(0.18, 0.5, uSunDir.y)) * (uShow == 7 ? 0.0 : 1.0);
  float given_ = shadow;
  float NoL = dot(s.N, uSunDir);
  /* THE DEPTH OF THE SWARD: the sun too is used up on its way down between the blades (as exp(-depth)), the more the lower it comes from. Told of the sky alone, at noon every blade was lit to its foot and a meadow lay there pale and flat */
  if (blade_ > 0.0) shadow *= mix(1.0, exp(-K_bladeDepth * down_ * down_ / clamp(0.35 + 0.65 * uSunDir.y, 0.4, 1.0)), blade_);
  shadow *= sk_cloud(s.P) * (1.0 - sk_contact * 0.95 * mix(1.0, 0.75, clamp(s.thin * 2.5, 0.0, 1.0)) * mix(0.35, 1.0, sk_creaseAmount));
  if (uShow == 12 && s.thin <= 0.0) return vec3(0.0);
  shadow = mix(shadow, smoothstep(0.08, 0.62, shadow), K_poolHard * under_) * sk_rowSun;
  vec3 radiance = uSunColor * shadow * mix(1.0, s.thin <= 0.0 ? mix(K_stemSun, K_woodSun, smoothstep(0.35, 0.75, s.Ng.y)) : K_woodSun, under_);
  radiance *= mix(vec3(1.0), vec3(1.035, 1.0, 0.86), K_openSun * out_ * smoothstep(0.2, 0.45, uSunDir.y));
  if (s.thin <= 0.0) radiance *= mix(vec3(1.0), vec3(1.045, 1.0, 0.74), K_sunGold * under_) * mix(K_wallSun * mix(vec3(1.0), vec3(1.05, 1.0, 0.84), K_wallGold), vec3(1.0), under_);
  if (NoL > 0.0 && dot(s.Ng, uSunDir) > -0.1) {
    vec3 H = normalize(uSunDir + V);
    vec3 F = mix(sk_fresnel(F0, max(dot(V, H), 0.0)), F0, 0.5 * s.thin);
    diffuse += radiance * NoL * (1.0 - F) / 3.14159265;
    specular += radiance * NoL * F * mix(1.0, 0.22, leafy) * min(sk_ggx(max(dot(s.N, H), 0.0), a) * sk_smith(NoV, NoL, a), mix(12.0, 0.6, s.thin));
  }
  sk_sunSeen = shadow; if (s.thin > 0.0) {
    sk_terms |= 32;
    /* sunlight passing through a leaf: strong when looking into the sun, on the far side */
    float into = max(dot(-V, uSunDir), 0.0), through = into * into * into * 1.7 * K_backGlow + 0.05 + max(-NoL, 0.0) * 0.5; through *= 1.0 - uGlowOff; if (uSwap == 17) through = 0.0;
    if (uShow == 12) return vec3(shadow * s.thin * through);
    diffuse += radiance * s.thin * through * sk_glow / 3.14159265 * SK_THROUGH;
  }

  if (roofed > 0.0) {
    vec3 leaves_ = sk_canopy(leafage_) * (1.0 - given_) * roofed; float clo_ = sk_skyShade * sk_cloud(s.P) * s.ao * creases * (1.0 - 0.6 * sk_contact);
    if (uShow == 11) return vec3(given_) + leaves_;
    diffuse += uSunColor * leaves_ * clo_ * K_throughLeaves * (0.30 + 0.70 * max(NoL, 0.0) + 0.5 * s.thin) / 3.14159265;
  }
  if (uShow == 8) return vec3(sk_seen(rest_));
  /* for the colour of things, each alone (tools/look/greens.py): 13 the thing itself, 14 the sun on it, 15 all that is not sun, 16 sun
     through the leaf, 17 what it is, 18 and 19 the light from above and from below */
  if (uShow > 12 && uShow < 30) { vec3 d_ = diffuseColor * radiance / 3.14159265; float into_ = max(dot(-V, uSunDir), 0.0);
    return uShow == 13 ? diffuseColor : uShow == 14 ? d_ * max(NoL, 0.0) : uShow == 15 ? diffuseColor * rest_ : uShow == 16 ? d_ * s.thin * (into_ * into_ * into_ * 1.7 + 0.05 + max(-NoL, 0.0) * 0.5) * SK_THROUGH : uShow == 17 ? vec3(s.thin > 0.03 ? 1.0 : 0.0, 0.25, distance(uCamPos, s.P) > 300.0 ? 1.0 : 0.0) : sk_ambient(sk_world(s.P), s.P, vec3(0.0, uShow == 18 ? 1.0 : -1.0, 0.0)); }
  if (uShow > 0 && uShow < 30 && uShow != 6 && uShow != 7) return sk_shown(diffuseColor * (diffuse - rest_) + specular - restS_, diffuseColor * rest_ + restS_, s.ao * creases, shadow, diffuseColor * uSunColor * max(dot(s.Ng, uSunDir), 0.0) / 3.14159265);
  /* fires and lamps */
#ifndef NO_LAMPS
  for (int i = 0; i < ${MAX_LIGHTS}; i++) {
    if (i >= uPtCount) break;
    vec3 d = uPtPos[i].xyz - s.P;
    float d2 = dot(d, d), q = d2 / (uPtPos[i].w * uPtPos[i].w);
    if (q >= 1.0) continue;
    float fall = (1.0 - q) * (1.0 - q) / (1.0 + d2 * 0.6);
    int own_ = int(uPtCol[i].a); if (own_ < 0 && (in_ < 0.5 || room_ != -own_ - 1)) continue;      /* a flame without a shadow of its own stays in its room */
    float face_ = clamp(dot(s.N, d) / sqrt(d2 + 1e-4) * 0.92 + 0.08, 0.0, 1.0); if (face_ <= 0.0) continue;
    float seen_ = own_ > 0 ? sk_lampSeen(s.P, s.Ng, own_ - 1, uPtPos[i].xyz, 0.012, 0.044) * sk_touch(s.P, s.Ng, normalize(d)) : 1.0;
    /* a worn board and a glazed pot give the flame back; not out of a joint */
    if (rough < 0.75 && in_ > 0.5) { vec3 l_ = normalize(d), h_ = normalize(l_ + V); float a2 = a * a, nh = max(dot(s.N, h_), 0.0), k_ = nh * nh * (a2 - 1.0) + 1.0; specular += uPtCol[i].rgb * fall * seen_ * clamp(dot(s.N, l_), 0.0, 1.0) * (0.04 + 0.96 * pow(1.0 - max(dot(l_, h_), 0.0), 5.0)) * min(a2 / (k_ * k_), 24.0) * 0.25 * smoothstep(0.35, 0.8, s.ao * creases); }
    diffuse += uPtCol[i].rgb * fall * face_ * mix(0.6, 1.0, creases) * (own_ > 0 ? seen_ : 1.0);
  }
#endif
  { float coat_ = smoothstep(0.7, 0.9, rough) * (1.0 - s.metal); specular = mix(specular, restS_ * K_dullSky + (specular - restS_) * K_dullSun, coat_); }
  specular *= mix(0.7, 1.0, step(0.4, s.metal));      /* the world is dust, lime and old wood: it mirrors little */
  specular *= 1.0 - s.thin * 0.2;      /* wax: a leaf gives back the sky above it */
#ifndef NO_ROOMS
  if (uShow >= 30) { vec3 i_ = sk_bounced; float y_ = room_ < 0 ? 1e9 : s.P.y - uRoomA[room_].y; bool wood_ = s.rough > 0.70 && s.rough < 0.915, floor_ = s.Ng.y > 0.8 && y_ < 0.06;
    return uShow == 30 ? diffuseColor : uShow == 31 ? diffuseColor * max(diffuse - i_, 0.0) : uShow == 32 ? diffuseColor * i_ : uShow == 33 ? vec3(s.ao * creases) : in_ < 0.5 ? vec3(0.0) : floor_ ? vec3(0.0, 1.0, 0.0) : wood_ ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 0.0, 1.0); }
#endif
  return diffuseColor * diffuse + specular;
}
vec3 sk_surface(SKSurface s){
  float shadow = (dot(s.Ng, uSunDir) > -0.05 || s.thin > 0.0) ? sk_shadow(s.P, s.Ng) : 0.0;
  return sk_surfaceShadowed(s, shadow);
}

/* aerial perspective: gentle blue-grey with distance, warmer towards the sun, thicker low down */
/* one family of greens for everything that grows. Pictures of leaves come from everywhere, some
   lime, some mint; here each is drawn towards the hue measured in photographs of summer meadows
   and woods (display 74 89 44 in sun, 46 54 27 in shade), keeping its own lightness and part of
   its own colour. What is dry, brown or in flower is left alone */
/* the leaves of trees and shrubs: a greyed olive, far duller than grass. Measured on the
   reference crowns: in the sun 104 113 95, in their own shade 37 45 35 */
${SK.GLSL_GREENS}
void sk_among(inout SKSurface s, float shadow){ float in_ = 1.0 - s.ao * mix(0.55, 1.0, min(shadow, 1.0)); s.albedo *= mix(vec3(1.0), vec3(0.94, 1.0, 0.66), in_ * smoothstep(0.02, 0.12, s.thin + 0.04));      /* deep in a sward light has gone from blade to blade: each one keeps back red as well as blue, so it is a deeper green there, not a yellower one */ s.ao = mix(s.ao, s.ao * s.ao, 0.15); }
/* The air out to ${SK.AIR_FAR} metres is worked out by itself (09a); here only the kilometres beyond it: dust and damp that
   thin out with height, and the air's own blue. It takes the colour of the sky behind it, for that is what it is */
/* the colour of lit and of shaded air, by which way one looks; the same in a wood as over a field */
vec3 sk_airHue(float mu, float lit){ return mix(vec3(1.0), mix(vec3(1.0), vec3(1.22, 1.0, 0.66), smoothstep(-0.1, 0.9, mu)), uGold * lit) * mix(mix(vec3(0.98, 1.0, 0.99), vec3(0.88, 0.97, 1.13), K_airBlue), mix(vec3(0.95, 0.99, 1.05), vec3(1.07, 1.01, 0.92), smoothstep(0.25, 0.97, mu)), lit); }
/* What the open air adds between the eye and a thing: the light of the whole sky, thrown aside by clean summer air. One answer for the first quarter kilometre (09a) and for all beyond */
#define HAZE 0.00085
/* Clean air throws the blue of the sky back as readily as forward, and with the sun in one's back all of it on the way is lit: so away from the sun the far woods stand in blue grey, row behind row,
   as they stand in gold toward it. Lit by the sky alone there was no air at all on that side */
/* How bright the sky is that one sees behind a thing, in the dark half of the day. The map that lights the land is brighter by dusk and by night than the sky as it is painted, and a haze lit by it stood white before a black
   sky (owner, 17 December). No air outshines what it stands before. uSkyShown: the painted sky beside that map, and how far it is night */
/* the sky itself, as it is painted a hand above the horizon, all the way round (06-sky, ring): what is far loses itself in this colour and in no other */
vec3 sk_behind(vec3 V){ return textureLod(uIrradiance, vec3(V.x, 0.09, V.z), 1.0).rgb; }
float sk_roof(vec3 V){ return dot(sk_behind(V), vec3(0.2126, 0.7152, 0.0722)); }
vec3 sk_under(vec3 air, vec3 V, float share){ return air * min(1.0, share * sk_roof(V) / max(dot(air, vec3(0.2126, 0.7152, 0.0722)), 1e-7)); }
vec3 sk_hazeLight(vec3 V){ float away_ = smoothstep(0.45, -0.35, dot(V, uSunDir)); return dot(sk_upSky(), vec3(0.3, 0.5, 0.2)) * mix(vec3(1.0), mix(mix(vec3(0.80, 0.98, 1.36), vec3(0.80, 0.99, 1.42), away_), vec3(0.70, 1.04, 1.16), K_airTeal), K_airBlue) * mix(vec3(1.0), mix(vec3(1.95, 1.04, 0.36), vec3(1.16, 0.98, 0.80), away_), uGold) * 0.42 * mix(1.0, K_airBack, away_) * (1.0 + 0.35 * uGold * (1.0 - away_)); }
bool sk_dry = false;      /* the air is laid on by the weave, at every point */
vec3 sk_fog(vec3 col, vec3 P){ if (uGold > 0.0) { /* the last sun comes copper through a leaf, not lime: where red and green are nearly alike and there is little blue, some green is given up for red, the brightness stays */ float q_ = col.r / max(col.g, 1e-5), l_ = dot(col, vec3(0.2126, 0.7152, 0.0722)), k_ = uGold * smoothstep(0.62, 0.95, q_) * smoothstep(1.30, 1.08, q_) * smoothstep(0.55, 0.30, col.b / max(col.g, 1e-5)); vec3 n_ = col * mix(vec3(1.0), vec3(1.07, 0.92, 1.12), k_); col = n_ * (l_ / max(dot(n_, vec3(0.2126, 0.7152, 0.0722)), 1e-6)); col = mix(col, vec3(l_) * vec3(1.30, 0.95, 0.34), 0.30 * k_) * (1.0 - 0.28 * k_); }
  if (sk_dry) return col;
  if (uSwap > 30 && uSwap < 34) return col;      /* for proofs: without the far air */
  sk_terms |= 64; vec3 d = P - uCamPos; float dist = length(d); if (dist < ${SK.AIR_FAR}.0 || (uShow > 0 && uShow != 6 && uShow != 7)) return col;
  vec3 V = d / dist, from_ = uCamPos + V * ${SK.AIR_FAR}.0; float way = dist - ${SK.AIR_FAR}.0;
  float la = exp(-max(from_.y - uValley.y, 0.0) * 0.0035), lb = exp(-max(P.y - uValley.y, 0.0) * 0.0035), dl = (P.y - from_.y) * 0.0035, low = abs(dl) < 0.02 ? 0.5 * (la + lb) : clamp((la - lb) / dl, min(la, lb), max(la, lb));
  /* no two parts of a valley have quite the same air: here it is a little thicker, there clearer, and that in broad soft drifts */
  float place_ = 0.5 + 0.5 * sin(P.x * 0.0019 + 1.4 * sin(P.z * 0.0013 + 0.7)) * sin(P.z * 0.0023 + 1.2 * sin(P.x * 0.0011 + 2.1));
  vec3 deep = (max(uAir.x, HAZE * mix(K_veil, 1.3, sk_inWood(uCamPos.xz)) * mix(K_openVeil, 1.0, sk_inWood(uCamPos.xz)) * (1.0 - 0.45 * smoothstep(0.0, 1500.0, way))) * mix(0.75, 1.0, smoothstep(300.0, 1800.0, way)) * mix(0.82, 1.22, place_) * low + vec3(1.0, 1.9, 3.0) * 1.0e-5) * way * K_farHaze * mix(1.0, K_hillThin, smoothstep(500.0, 2600.0, way));      /* from the foothills on the same clear air as before the mountains (07d): no row of hills may be hazier than the one behind it */
  if (uValley.x > 0.0002) { float a = (from_.y - uValley.y) / uValley.z, dy = (P.y - from_.y) / uValley.z, m = exp(-max(a, -1.0)) * (abs(dy) < 1e-3 ? 1.0 : (1.0 - exp(-clamp(dy, -8.0, 8.0))) / dy); deep += uValley.x * m * way * 0.5; }
  /* the air is lit as the land is: by the sky where it sees sky, by the sun where no hill, wood or cloud stands before it. Three looks on
     the way. So the haze over a shaded valley or before a dark wood stays dark, and nothing far off fades into white */
  vec3 T = exp(-deep), sky_ = textureLod(uSkyCube, normalize(vec3(V.x, max(V.y, 0.0) * 0.5 + 0.06, V.z)), 5.0).rgb * uFogTint * uAirLift; float lit_ = 1.0, open_ = 1.0, mu_ = max(dot(V, uSunDir), 0.0);
  if (uValleyOff < 0.5) { lit_ = open_ = 0.0; for (int i = 0; i < 3; i++) { vec3 q = from_ + V * way * (float(i) + 0.5) * 0.3333; lit_ += 0.3333 * sk_cloud(q) * (uOccOn > 0.5 ? smoothstep(-25.0, 12.0, q.y - sk_crest(q.xz)) : 1.0); float o = uOccOn > 0.5 ? textureLod(uOcc, vec3(clamp(q.xz / 4096.0 + 0.5, 0.001, 0.999), 6.0), 0.0).r : 1.0; open_ += 0.3333 * mix(0.35, 1.0, o * o); } }
  vec3 air = sky_ * mix(vec3(0.62, 0.70, 0.82), vec3(0.72, 0.76, 0.80), lit_) * open_ + (sky_ * mix(vec3(0.16, 0.20, 0.26), vec3(0.46, 0.40, 0.32), smoothstep(-0.2, 0.6, dot(V, uSunDir))) + uFogSun * pow(mu_, 6.0) * 1.3) * lit_;      /* the warm, pale part is sun thrown forward: only toward the sun */
  /* its colour is that of the light in it: warm toward the sun, blue away from it, cold where a hill or a wood keeps the sun off, a shade
     milkier and greener low over the damp meadows. The change is slow, so it is never seen as a change */
  air = mix(sk_hazeLight(V) * mix(0.6, 1.0, lit_), air, smoothstep(150.0, 2200.0, way));      /* it goes on where the near air ends, and takes the colour of the horizon slowly */
  air *= sk_airHue(mu_, lit_);
  /* every row of hills stands a step bluer than the row before it, not whiter: what the air throws in grows with the way, and it is the blue that it throws most. Pale and even, it lay on the far woods like milk */
  { float blue_ = smoothstep(0.0, 1100.0, way) * (1.0 - smoothstep(0.35, 0.95, mu_)); air *= mix(vec3(1.0), vec3(0.80, 0.93, 1.10) * K_fogLight, blue_); air = mix(air, vec3(dot(air, vec3(0.2126, 0.7152, 0.0722))), K_fogGrey * (1.0 - smoothstep(0.35, 0.95, mu_))); }      /* a pale blue grey, not navy (owner, 17 December) */
  air *= mix(vec3(1.0), vec3(1.01, 1.02, 0.99), exp(-max(P.y - uValley.y, 0.0) / 40.0)) * mix(vec3(0.97, 1.0, 1.03), vec3(1.03, 1.0, 0.96), place_);
  { vec3 far_ = sk_behind(V); far_ = mix(far_, vec3(dot(far_, vec3(0.2126, 0.7152, 0.0722))) * vec3(0.90, 0.99, 1.12), K_hillGrey) * K_hillAir * vec3(0.93, 0.99, 1.08); air = sk_under(mix(air, far_, smoothstep(300.0, 2200.0, way)), V, 0.80); }
  return col * T + air * (1.0 - T);
}
/* Every point shows what it was lit by. 1: what is missing is red (the parts: 1 sun and its shadow, 2 sky, 4 creases, 8 light thrown back, 16 a gleam
   that the shade dims, 32 glow through a leaf only where the sun is, 64 air). 2: which map answered for the sun, and how much of it there was */
vec3 sk_checked(vec3 lit, int need, vec3 P){
  if (uCheck == 1) return (sk_terms & need) == need ? vec3(0.02, 0.05, 0.03) + 0.10 * sqrt(dot(lit, vec3(0.2126, 0.7152, 0.0722))) : vec3(1.0, 0.0, 0.25);
  if (uCheck == 2) return (sk_layer == 0 ? vec3(1.0, 0.45, 0.10) : sk_layer == 1 ? vec3(0.95, 0.85, 0.10) : sk_layer == 2 ? vec3(0.15, 0.80, 0.20) : sk_layer == 3 ? vec3(0.10, 0.45, 1.0) : sk_layer == 4 ? vec3(0.65, 0.20, 0.95) : vec3(0.35)) * (0.06 + 0.94 * clamp(sk_sunSeen, 0.0, 1.0));
  if (uCheck == 3) return vec3(clamp(sk_sunSeen, 0.0, 1.0));
  if (uCheck == 4) return vec3(float(sk_kind), distance(uCamPos, P) * 0.001, clamp(sk_sunSeen, 0.0, 1.0));      /* for tools/range.py */
  if (uCheck == 5) return vec3(uWho);      /* whose it is, by name: tools/look/kontrola.py */
  return lit;
}
/* ---------- what the scene may ask for ----------
   A material never looks at a shadow map, the sky or the sun's colour itself: build.mjs refuses it (STEP 1 of DISTANCE-PLAN.md) */
/* the sun as a whole patch of air, water or foliage gets it and no single spot: eight looks in a ring, the turn bends with whatever asks */
vec3 sk_sunlightWide(vec3 P, float wide, float turn){ float lit = 0.0; for (int i = 0; i < 8; i++) { float a = float(i) * 0.7853982 + turn, r = i % 2 == 0 ? wide : wide * 0.47; lit += sk_shadowFast(P + vec3(cos(a) * r, 0.0, sin(a) * r)); } sk_sunSeen = lit * 0.125 * sk_cloud(P); return uSunColor * sk_sunSeen; }
vec3 sk_sunlight(vec3 P){ sk_sunSeen = sk_shadowFast(P) * sk_cloud(P); return uSunColor * sk_sunSeen; }
/* water mixes what it mirrors with what lies in it and hands over the sum; the air before it is laid on here */
vec3 sk_airBefore(vec3 col, vec3 P){ col = sk_fog(col, P); sk_kind = 30; return sk_checked(col, 67, P); }
/* the same, with the round spots of sun that fall through a crown */
vec3 sk_sunlightHoles(vec3 P){ float sun = sk_shadowFast(P); vec2 k = sk_leaves(P, uSunDir); if (k.x > 0.15 && sun < 0.99) sun = max(sun, sk_pinholes((uShadowView[0] * vec4(P, 1.0)).xy, k.x, uTime, 0.3) * sk_fleckHere(sk_poolRank(P, uSunDir))); return uSunColor * sun * sk_cloud(P); }
vec3 sk_skylight(vec3 P, vec3 n){ sk_terms |= 2; return sk_ambient(sk_world(P), P, n); }
vec3 evaluateLighting(SKSurface s, float shadow){ return sk_fog(sk_surfaceShadowed(s, shadow), s.P); }      /* shadow: how much sun comes, where the caller was told it by one of these */
vec3 evaluateLighting(SKSurface s){ return evaluateLighting(s, sk_shadowTaps(s.P + s.Ng * 0.012, s.Ng, 4.0)); }`);

  SK.createLighting = (gl) => {
    /* one stack of six sheets: the four maps as they are read, what stands still about the feet (grass and
       herbs, which sway, are painted over a copy of it again and again), and a spare one. A map is painted
       into the spare a slice a frame and takes its place when it is whole: the sun stands still, so
       nothing is lost and no frame stutters */
    gl.activeTexture(gl.TEXTURE15);
    const stack = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, stack); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.DEPTH_COMPONENT16, MAP, MAP, 8);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, v);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
    const skyView = new Float32Array(16), skyEye = new Float32Array(16); let skyEyeOn = 0;      /* the seventh: what is low about the feet, seen from the bright part of the sky */
    const sheets = [0, 1, 2, 3, 4, 5, 6, 7].map((n) => { const f = SK.glx.framebuffer(gl, () => { gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, stack, 0, n); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); }); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.clearDepth(1); gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT); return f; });
    const layer = new Float32Array([0, 1, 2, 3]); let still = 4, spare = 5, job = null;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    const views = new Float32Array(64), stillView = new Float32Array(16), viewDir = [0, 1, 2, 3].map(() => [0, 1, 0]), lightView = new Float32Array(16), LAG = [0.0030, 0.0040, 0.0065, 0.0120], at = new Float32Array(16), half = new Float32Array(4), depths = new Float32Array(RADII.map((_, i) => TOWARD[i] + AWAY[i]));
    const spotAt = RADII.map(() => [1e9, 0, 1e9]); let crestDir = [0, -1, 0], lightDir = [0, -1, 0], skyTurned = 0, sunKey = '', stillVp = null, stillAt = [0, 0, 0, 0];
    const points = [];
    /* the rooms nearest the eye (35-interiors), for the shaders */
    let roomN = 0, roomTick = -1; const rA = new Float32Array(4 * SK.ROOMS), rB = new Float32Array(4 * SK.ROOMS), rC = new Float32Array(4 * SK.ROOMS), wA = new Float32Array(96), wB = new Float32Array(96);
    const fillRooms = (sky) => {
      const R = (SK.indoor && SK.indoor.rooms) || []; roomN = R.length; let w = 0;
      R.forEach((r, i) => {
        const first = w; let skyIn = 0.004, sunIn = 0;
        for (const v of r.wins) { if (w >= 24) break; const sl = v.light ? slots.indexOf(v.light) : -1, g = (r.day || 1) * (v.gate ? 0.9 * v.gate.open : v.always ? 0.9 : v.door ? r.h.open * 0.8 : 0.9), A = 4 * v.hw * v.hh * g, d = Math.max(0, v.n[0] * sky.sunDir[0] + v.n[2] * sky.sunDir[2]); wA.set([v.p[0], v.p[1], v.p[2], v.hw], w * 4); wB.set([v.n[0], v.n[2], v.hh, g + (sl >= 0 && drawn[sl] > 5 ? 2 * (sl + 1) : 0)], w * 4); skyIn += A / r.area; sunIn += (A * d * 0.35) / r.area; w++; }
        rA.set([r.c[0], r.c[1], r.c[2], r.hy], i * 4); rB.set([r.cs, r.sn, r.hx, r.hz], i * 4); rC.set([skyIn * 0.8, r.slope, first, w - first], i * 4); void sunIn;
      });
    };
    /* the light thrown about in them (06e) */
    const net = SK.createRoomLight(gl); let netHomes = null;
    const netRooms = (sky) => { sunY = SK.sunY = sky.sunUp === undefined ? sky.sunDir[1] : sky.sunUp; const I = SK.indoor; if (!I || !I.homes) return; net.work(I.homes, sky.sunDir, SK.eye || [0, 0, 0]); const R = I.rooms || []; if (!R.length) return; void netHomes;
      const u0 = sky.up ? sky.up() : [0.35, 0.42, 0.55], gr = u0[0] * 0.3 + u0[1] * 0.5 + u0[2] * 0.2, u = u0.map((v) => gr + (v - gr) * 0.75), g_ = sky.ground.map((v, i) => v * sky.sunColor[i] * Math.max(0.25, sky.sunDir[1]) * 0.55 * 0.8), gl_ = g_[0] * 0.3 + g_[1] * 0.5 + g_[2] * 0.2, g = g_.map((v, i) => v * 0.15 + gl_ * [1.06, 1.0, 0.88][i] * 0.85) /* the meadow throws green light in at the windows; an eye that has been in the room takes it for white */, warm = [1.20, 0.875, 0.86];      /* light that has gone to and fro between timber, clay and old lime takes on their colour: without it linen looked mint */
      net.fill(R, { warm, sky: u.map((v, i) => v * warm[i]), ground: g.map((v, i) => v * warm[i]), door: u.map((v, i) => (v + g[i]) * warm[i]), sun: sky.sunColor.map((v, i) => v * 2.2 / Math.PI * [1.08, 0.94, 0.70][i]), fire: SK.FIRE.map((v) => v * SK.ROOM.flameBack / 9), candle: SK.CANDLE.map((v) => v * SK.ROOM.candleBack / 9) }); };
    /* fires that throw shadows: four places in the last sheet */
    const slots = [null, null, null, null], slotAge = [0, 0, 0, 0], drawn = [0, 0, 0, 0], SIDE = 682; let slotTick = 0, sunY = 1;
    /* the raw depths, for finding blockers */
    const rawSampler = gl.createSampler();
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.NONE]]) gl.samplerParameteri(rawSampler, k, v);
    /* until the bake arrives: open sky everywhere; until occlusion is measured: none */
    let occ = null, crest = null, crestDirty = false; const woods = () => occ;
    const noOcclusion = SK.glx.texture(gl, { target: gl.TEXTURE_2D_ARRAY, width: 1, height: 1, depth: 2, data: new Uint8Array([255, 0, 0, 255, 0, 0, 0, 255]) });
    const noWorld = SK.glx.texture(gl, { target: gl.TEXTURE_3D, width: 1, height: 1, depth: 1, data: new Uint8Array(4) }); gl.bindTexture(gl.TEXTURE_3D, null);
    const noLand = SK.glx.texture(gl, { target: gl.TEXTURE_2D_ARRAY, width: 1, height: 1, depth: 1, data: new Uint8Array([0, 0, 0, 0]) });
    gl.bindTexture(gl.TEXTURE_2D, null); gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
    const identity = SK.m4.create();
    const ptPos = new Float32Array(MAX_LIGHTS * 4), ptCol = new Float32Array(MAX_LIGHTS * 4);
    let ptCount = 0;

    const copyDepth = (from, to) => { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, sheets[from]); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, sheets[to]); gl.blitFramebuffer(0, 0, MAP, MAP, 0, 0, MAP, MAP, gl.DEPTH_BUFFER_BIT, gl.NEAREST); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); };
    /* the test range (tools/range.py): a fence of boards a stone's throw wide between the sun and the whole valley. SK.WALL = [breadth, where it starts 0..1] */
    let wallP = null, wallV = null;
    const wall = (vp, index) => {
      if (!wallP) { wallP = new SK.Program(gl, 'out vec2 vAt; void main(){ vAt = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0; gl_Position = vec4(vAt, -0.999, 1.0); }', 'in vec2 vAt; uniform vec4 uAt; uniform vec2 uWide; void main(){ if (fract((uAt.x + vAt.x * uAt.y) / uWide.x * 0.5 + uWide.y) < 0.5) discard; }', 'wall'); wallV = gl.createVertexArray(); }
      const o = SK.m4.transformPoint(SK.m4.multiply(SK.m4.create(), vp, SK.m4.invert(SK.m4.create(), lightView)), [0, 0, 0]);
      gl.bindVertexArray(wallV); gl.disable(gl.CULL_FACE); wallP.use().set('uAt', [-o[0] * RADII[index], RADII[index], 0, 0]).set('uWide', SK.WALL); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindVertexArray(null);
    };
    /* clear: whether the sheet is emptied first. By default only the first slice of a map is; slice -1 (what sways) is drawn over a copy, and
       slice -2 (the sky's eye, sheet 6) is a map of its own that must start empty every time, or old blades stay in it as the eye walks on */
    const into = (n, vp, draw, index, slice = 0, of = 1, clear = slice === 0) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, sheets[n]);
      gl.viewport(0, 0, MAP, MAP);
      gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LESS); gl.disable(gl.BLEND);
      if (clear) gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.1, 1.0);
      draw(vp, index, slice, of);
      if (SK.WALL && slice === of - 1) wall(vp, index);
      gl.disable(gl.POLYGON_OFFSET_FILL);
    };

    return { woods,
      points,
      /* all four maps anew with the next picture */
      redraw() { for (const s of spotAt) { s[0] = 1e9; s[2] = 1e9; } job = null; },
      /* something near has moved (a door): the two finest maps are painted anew, a slice a frame */
      rooms(p, f) { if (roomTick !== f.tick) { roomTick = f.tick; fillRooms(f.sky); netRooms(f.sky); } p.set('uRoomN', roomN); if (roomN) p.set('uRoomA', rA).set('uRoomB', rB); },
      touch(h) { slots.forEach((l, i) => { if (l && (!h || l.home === h)) drawn[i] = 0; }); for (const i of [0, 1]) spotAt[i] = [spotAt[i][0] + STEP[i] * 1.05, spotAt[i][1], spotAt[i][2]]; },
      /* a warm point light. colour linear [r,g,b], flicker 0..1 */
      point(pos, color, radius, intensity, flicker, o) { const in_ = !!(o && o.home); points.push(Object.assign({ p: pos.slice(), c: color.slice(), in_, r: radius, i: intensity, f: flicker || 0, own: Math.abs(Math.sin(pos[0] * 12.9 + pos[2] * 78.2) * 43758) % 100 }, o)); },
      /* one face a picture: a fire keeps its six for as long as it is among the nearest and nothing about it moves */
      lampShadows(draw, all) {
        for (let n = 0; n < 4; n++) { const l = slots[n]; if (!l || drawn[n] > 5) continue;
          const M = SK.m4, D = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
          do { const f = drawn[n]++, F = D[f], U = f === 2 || f === 3 ? [0, 0, 1] : [0, 1, 0], view = M.lookAt(M.create(), l.p, l.p.map((v, i) => v + F[i]), U), vp = M.multiply(M.create(), M.perspective(M.create(), 2 * Math.atan(1.06), 1, 0.06, 6.5), view);
            gl.bindFramebuffer(gl.FRAMEBUFFER, sheets[7]); gl.viewport(f * SIDE, n * SIDE, SIDE, SIDE); gl.enable(gl.SCISSOR_TEST); gl.scissor(f * SIDE, n * SIDE, SIDE, SIDE); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LESS); gl.disable(gl.BLEND); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2.0); draw(vp); gl.disable(gl.POLYGON_OFFSET_FILL); gl.disable(gl.SCISSOR_TEST);
          } while (all && drawn[n] < 6);
          if (!all) break; }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      },
      /* Where in the picture is a room, or the light of a lamp? Only there is light worked out by the program that knows of them, everywhere
         else by one that does not. The outcome is the same to the last point and a good part of the work is spared. The picture is cut into
         a net of squares; gives [boxes with, boxes without], each [left, bottom, right, top] in points */
      about(vp, w, h) {
        const NX = 24, NY = 14, net = new Uint8Array(NX * NY), q = new Float64Array(24), xs = (i) => i === NX ? w : Math.round(w * i / NX / 2) * 2, ys = (j) => j === NY ? h : Math.round(h * j / NY / 2) * 2;
        const add = (cx, cy, cz, rx, ry, rz, cs, sn) => {
          for (let i = 0; i < 8; i++) { const a = i & 1 ? rx : -rx, b = i & 4 ? rz : -rz, X = cx + a * cs - b * sn, Y = cy + (i & 2 ? ry : -ry), Z = cz + a * sn + b * cs; q[i * 3] = vp[0] * X + vp[4] * Y + vp[8] * Z + vp[12]; q[i * 3 + 1] = vp[1] * X + vp[5] * Y + vp[9] * Z + vp[13]; q[i * 3 + 2] = vp[3] * X + vp[7] * Y + vp[11] * Z + vp[15]; }
          let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; const put = (x, y, z) => { x0 = Math.min(x0, x / z); x1 = Math.max(x1, x / z); y0 = Math.min(y0, y / z); y1 = Math.max(y1, y / z); }, N = 0.04;
          for (let i = 0; i < 8; i++) { const a = i * 3; if (q[a + 2] > N) put(q[a], q[a + 1], q[a + 2]); for (const bit of [1, 2, 4]) { if (i & bit) continue; const b = (i | bit) * 3; if (q[a + 2] > N === q[b + 2] > N) continue; const k = (N - q[a + 2]) / (q[b + 2] - q[a + 2]); put(q[a] + (q[b] - q[a]) * k, q[a + 1] + (q[b + 1] - q[a + 1]) * k, N); } }
          if (x1 < -1 || x0 > 1 || y1 < -1 || y0 > 1 || x1 < x0) return; const px = 6 / w, py = 6 / h, cut = (v, n) => Math.max(0, Math.min(n - 1, Math.floor((v * 0.5 + 0.5) * n)));
          const a = cut(x0 - px, NX), b = cut(x1 + px, NX), c = cut(y0 - py, NY), d = cut(y1 + py, NY); for (let j = c; j <= d; j++) net.fill(1, j * NX + a, j * NX + b + 1);
        };
        for (const r of (SK.indoor && SK.indoor.rooms) || []) add(r.c[0], r.c[1] + r.hy * 0.5, r.c[2], r.hx + 0.3, r.hy * 0.5 + 0.4, r.hz + 0.3, r.cs, r.sn);
        for (let i = 0; i < ptCount; i++) { const r = ptPos[i * 4 + 3] + 0.1; add(ptPos[i * 4], ptPos[i * 4 + 1], ptPos[i * 4 + 2], r, r, r, 1, 0); }
        const out = [[], []], done = new Uint8Array(NX * NY);
        for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const o = j * NX + i; if (done[o]) continue; const v = net[o]; let a = i + 1, b = j + 1; while (a < NX && net[j * NX + a] === v && !done[j * NX + a]) a++; for (; b < NY; b++) { let all = true; for (let k = i; k < a; k++) if (net[b * NX + k] !== v || done[b * NX + k]) { all = false; break; } if (!all) break; } for (let k = j; k < b; k++) done.fill(1, k * NX + i, k * NX + a); out[v ? 0 : 1].push([xs(i), ys(j), xs(a), ys(b)]); }
        return out;
      },
      selectPoints(eye, time) {
        const R = (SK.indoor && SK.indoor.rooms) || [], nearest = points.filter((l) => Math.hypot(l.p[0] - eye[0], l.p[2] - eye[2]) < 40 && (!l.room || R.includes(l.room)) && !(l.dusk >= 0 && SK.candles(l.dusk) < 0.02)).map((l) => ({ l, d: Math.hypot(l.p[0] - eye[0], l.p[1] - eye[1], l.p[2] - eye[2]) })).sort((a, b) => a.d - b.d).slice(0, MAX_LIGHTS);
        ptCount = nearest.length; slotTick++;
        /* who may throw shadows: the two nearest flames, and the two windows of the rooms about the eye that give most light here. They stand still, so each is drawn once */
        const cast = nearest.filter((n) => n.l.shadow).slice(0, 2).map((n) => n.l); { const W = []; for (const r of R) for (const v of r.wins) if (!v.door) { const d = [eye[0] - v.p[0], eye[1] - v.p[1], eye[2] - v.p[2]], c = -(d[0] * v.n[0] + d[2] * v.n[2]), l2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2]; if (c > -0.1 && l2 < 64) W.push([v, v.hw * v.hh / (1 + l2), r]); } W.sort((a, b) => b[1] - a[1]); for (const [v, , r] of W.slice(0, 2)) { v.light = v.light || { p: [v.p[0] + v.n[0] * 0.05, v.p[1], v.p[2] + v.n[2] * 0.05], home: r.h, win: true }; cast.push(v.light); const s = slots.indexOf(v.light); if (s >= 0) slotAge[s] = slotTick; } }
        for (const l of cast) if (slots.indexOf(l) < 0) { let n = slots.indexOf(null); if (n < 0) { let old = slotTick; slots.forEach((q, i) => { if (slotAge[i] < old - 1) { old = slotAge[i]; n = i; } }); } if (n >= 0) { slots[n] = l; drawn[n] = 0; slotAge[n] = slotTick; } }
        nearest.forEach(({ l }, n) => {
          /* a fire breathes slowly and now and then jumps; every one to its own time */
          const t = time + l.own * 7, s = slots.indexOf(l), lit_ = l.dusk >= 0 ? SK.candles(l.dusk) : 1, fl = lit_ + lit_ * l.f * ((SK.noise2(t * 2.1, 3, 5) - 0.5) * 0.7 + (SK.noise2(t * 8.5, 7, 5) - 0.5) * 0.45), k = l.i * fl; if (l.home) { if (l.candle) l.home.flickC = fl; else l.home.flick = fl; } if (s >= 0) slotAge[s] = slotTick;
          ptPos.set([l.p[0], l.p[1], l.p[2], l.r], n * 4);
          const c_ = l.in_ ? l.c.map((v, i) => v * (l.candle ? SK.CANDLE : SK.FIRE)[i] / [1, 0.50, 0.21][i] * (l.candle ? SK.ROOM.candle : SK.ROOM.flame)) : l.c; ptCol.set([c_[0] * k, c_[1] * k, c_[2] * k, s >= 0 ? (drawn[s] > 5 ? s + 1 : l.room ? -1 - R.indexOf(l.room) : 0) : l.room ? -1 - R.indexOf(l.room) : 0], n * 4);
        });
      },
      /* shade beyond the maps, anew for a sun that has moved, in pieces */
      *crestSteps(sunDir) { if (!occ || !crest || Math.hypot(sunDir[0] - crestDir[0], sunDir[1] - crestDir[1], sunDir[2] - crestDir[2]) < 0.02) return; crestDir = sunDir.slice(); yield* crest.steps(crestDir, occ, true); },
      /* spots: the middles of the four maps (the first is null high above the ground). One map at a time is
         painted anew, the finest that has fallen behind first. force: all of them, now.
         draw(lightViewProj, which map, slice, of how many); slice -1: only what sways, over the rest */
      renderShadows(sunDir, spots, draw, force, tick) {
        const M = SK.m4, key = sunDir.map((v) => v.toFixed(5)).join(), turned = (d) => Math.hypot(sunDir[0] - d[0], sunDir[1] - d[1], sunDir[2] - d[2]);
        if (key !== sunKey) { if (turned(lightDir) > 0.06) { force = true; crestDirty = true; } sunKey = key; lightDir = sunDir.slice(); lightView.set(M.lookAt(M.create(), sunDir, [0, 0, 0], Math.abs(sunDir[1]) > 0.97 ? [0, 0, -1] : [0, 1, 0])); const l = Math.hypot(sunDir[0], sunDir[2]) || 1, a = sunDir[0] / l, b = sunDir[2] / l, w = [(-a * 0.64 - b * 0.77) * 0.62, 0.785, (-b * 0.64 + a * 0.77) * 0.62]; lightView.sky = w; if (force || skyTurned > 0.03) { skyTurned = 0; skyView.set(M.lookAt(M.create(), w, [0, 0, 0], [0, 1, 0])); } else skyTurned += 0.0005; }
        if (crestDirty && occ) { crestDirty = false; (crest = crest || SK.createCrest(gl)).cast(sunDir, occ); crestDir = sunDir.slice(); }
        const begin = (i) => {
          const c = M.transformPoint(lightView, spots[i]), r = RADII[i], texel = (r * 2) / MAP;
          c[0] = Math.round(c[0] / texel) * texel; c[1] = Math.round(c[1] / texel) * texel; c[2] = Math.round(c[2]);
          spotAt[i] = spots[i].slice();
          return { i, n: 0, view: lightView.slice(), dir: sunDir.slice(), at: [c[0], c[1], c[2] + TOWARD[i], 0], vp: M.multiply(M.create(), M.ortho(M.create(), c[0] - r, c[0] + r, c[1] - r, c[1] + r, -c[2] - TOWARD[i], -c[2] + AWAY[i]), lightView) };
        };
        const finish = (j) => { viewDir[j.i] = j.dir; if (j.i) views.set(j.view, j.i * 16); else stillView.set(j.view); if (j.i) { const was = layer[j.i]; layer[j.i] = spare; spare = was; at.set(j.at, j.i * 4); } else { const was = still; still = spare; spare = was; stillVp = j.vp; stillAt = j.at; } };
        const now = (i) => { if (job && job.i === i) job = null; const keep = job; const j = begin(i);
          /* a whole map in one go is so many triangles that the card puts its other things away to make room, and stays five times slower ever after: so a map at once is painted in slices too, each let finish */
          for (let n = 0; n < SLICES[i]; n++) { into(spare, j.vp, draw, i, n, SLICES[i]); gl.flush(); }      /* each slice handed to the card at once. It used to be followed by readPixels, which held the page until the card was through: a stall at every fresh map */
          finish(j); if (keep) { job = null; spotAt[keep.i] = [1e9, 0, 1e9]; } };
        const gone = (i) => (spots[i] ? Math.hypot(spots[i][0] - spotAt[i][0], spots[i][1] - spotAt[i][1], spots[i][2] - spotAt[i][2]) : 0);
        const PF = SK.PERF || {}, noAll = !!PF.noShadowMaps;
        let fresh = false;
        if (!noAll && !PF.noShadowFull) for (let i = 0; i < 4; i++) if (spots[i] && (force || gone(i) > RADII[i] * 0.6 || turned(viewDir[i]) > 0.08)) { now(i); if (!i) fresh = true; }
        if (!noAll && !PF.noShadowFull && !PF.noShadowJob) { if (!job) { let most = 1, who = -1; for (let i = 0; i < 4; i++) { const k = spots[i] ? Math.max(gone(i) / STEP[i], turned(viewDir[i]) / LAG[i]) : 0; if (k > most) { most = k; who = i; } } if (who >= 0) job = begin(who); }      /* whichever lags the most: the finest one first, always, let the wide ones fall behind until they had to be done at one blow */
          if (job && tick % 3) { const L_ = SK.STEPLOG; if (L_) L_.job = 'map' + job.i + '.' + job.n; into(spare, job.vp, draw, job.i, job.n, SLICES[job.i]); if (++job.n >= SLICES[job.i]) { const j = job; job = null; finish(j); } } }
        half.set(RADII); if (!spots[0]) { half[0] = 1e-6; spotAt[0] = [1e9, 0, 1e9]; }
        else { /* what sways, over the still map, every picture and with the picture's own wind: once in three it stood still for two pictures */
          if (!noAll && !PF.noSway) { if (!PF.noCopy) copyDepth(still, layer[0]); into(layer[0], stillVp, draw, 0, -1); } at.set(stillAt, 0); views.set(stillView, 0); }
        if (!spots[0]) skyEyeOn = 0;
        else if (!noAll && !PF.noSkyEye && (fresh || !skyEyeOn || tick % 3 === 1)) {
          const r = 12, c = M.transformPoint(skyView, spots[0]), texel = r * 2 / MAP; c[0] = Math.round(c[0] / texel) * texel; c[1] = Math.round(c[1] / texel) * texel;
          skyEye.set(M.multiply(M.create(), M.ortho(M.create(), c[0] - r, c[0] + r, c[1] - r, c[1] + r, -c[2] - 10, -c[2] + 14), skyView)); into(6, skyEye, draw, 0, -2, 1, true); skyEyeOn = 1;
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      },
      /* 1280 x 1280 half floats over the map: see uOcc */
      setOcclusion(data, size) {
        if (occ) gl.deleteTexture(occ);
        gl.activeTexture(gl.TEXTURE7);
        const five = new Float32Array(size * size * 28).fill(-500); five.set(data);
        occ = SK.glx.texture(gl, { target: gl.TEXTURE_2D_ARRAY, internal: gl.RGBA16F, format: gl.RGBA, type: gl.FLOAT, width: size, height: size, depth: 7, data: five });
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, null); crestDirty = true;
      },
      bindTextures(sky, occlusion, world) {
        const bind = (unit, target, tex) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(target, tex); };
        bind(1, gl.TEXTURE_3D, (world && world.texture) || noWorld);
        bind(0, gl.TEXTURE_2D_ARRAY, stack); gl.bindSampler(0, rawSampler);
        bind(2, gl.TEXTURE_2D_ARRAY, occlusion || noOcclusion);
        bind(3, gl.TEXTURE_2D_ARRAY, stack);
        bind(7, gl.TEXTURE_2D_ARRAY, occ || noLand);
        net.bind(); bind(5, gl.TEXTURE_CUBE_MAP, sky.cube);
        bind(6, gl.TEXTURE_CUBE_MAP, sky.irradiance);
      },
      /* unbind what the next passes write into, so no feedback loop forms */
      unbindShadow() { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_3D, null); for (const u of [0, 2, 3]) { gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(gl.TEXTURE_2D_ARRAY, null); } gl.bindSampler(0, null); },
      setUniforms(p, f) {
        const s = f.sky, seen = f.occlusion;
        if (roomTick !== f.tick) { roomTick = f.tick; fillRooms(s); netRooms(s); }
        p.set('uDark', SK.DARK || s.dark || [0.5, 0.85]).set('uValleyOff', SK.on('valley') ? 0 : 1).set('uLeafOff', SK.on('canopy') ? 0 : 1).set('uGlowOff', SK.on('glow') ? 0 : 1).set('uNave', SK.indoor && SK.indoor.nave ? 1 : 0).set('uEyeIn', SK.indoor ? SK.indoor.k : 0).set('uMapFrom', SK.MAPFROM || 0).set('uSwap', SK.SWAP || 0).set('uCheck', SK.CHECK || 0).set('uWho', SK.WHO || 0).set('uWall', SK.WALL || [0, 0]).set('uShow', (SK.SHOW || 0) < 20 || SK.SHOW >= 30 ? SK.SHOW || 0 : 0).set('uGrey', SK.GREY || 0).set('uRoomN', roomN); if (roomN) p.set('uRoomA', rA).set('uRoomB', rB).set('uRoomC', rC).set('uWinA', wA).set('uWinB', wB);
        p.set('uShadowMap', 3).set('uShadowZ', 0).set('uAOMap', 2).set('uSkyCube', 5).set('uIrradiance', 6)
          .set('uWet', s.wet || 0).set('uGold', s.gold || 0).set('uDayK', s.sunUp === undefined ? 1 : SK.smooth(-0.06, 0.12, s.sunUp)).set('uShadowView', views).set('uShadowAt', at).set('uShadowSize', half).set('uShadowSpan', depths).set('uShadowLayer', layer).set('uShadowTurn', f.aa === 'fxaa' ? 0 : ((f.tick || 0) % 64) * 5.588238)
          .set('uSkyEye', skyEye).set('uSkyEyeOn', skyEyeOn).set('uAOOn', seen && seen.ready ? 1 : 0).set('uAOViewProj', seen ? seen.viewProj : identity)
          .set('uSunDir', s.sunDir).set('uSunColor', s.sunColor.map((v) => v * 2.2))   /* on surfaces; the painted sky keeps its own */
          .set('uGroundBounce', s.ground.map((v, i) => v * s.sunColor[i] * Math.max(0.25, s.sunDir[1]) * 0.55))
          .set('uFogSun', s.sunColor.map((v) => v * 0.045 * s.haze)).set('uHaze', s.haze).set('uValley', s.valley || [0, 0, 1]).set('uFogTint', s.fogTint).set('uAir', s.air).set('uSkyK', s.skyK * (s.gain === undefined ? 1 : s.gain)).set('uWorldGain', [s.gainWorld === undefined ? 1 : s.gainWorld, s.gainNear === undefined ? 1 : s.gainNear]).set('uWorld', 1).set('uWorldAt', f.world && SK.on('bounce') ? f.world.at : [0, 0, 1, 0]).set('uWorldMid', f.world && SK.on('bounce') ? f.world.mid : [1e9, 1e9, 1, 0]).set('uWorldWide', f.world && SK.on('bounce') ? f.world.wide : [1e9, 1e9, 1, 0]).set('uAirLift', s.airLift || 1).set('uWorldNear', f.world && SK.on('bounce') ? f.world.near : [0, 0, 1, 0])
          .set('uPtPos', ptPos).set('uPtCol', ptCol).set('uPtCount', ptCount)
          .set('uCloudShade', [SK.on('clouds') ? s.shade || 0 : 0, f.time * 14 / 3600 + 0.35, f.time * 8 / 3600 + 0.2, 0]).set('uFill', s.fill || 1).set('uOcc', 7).set('uOccOn', occ ? 1 : 0);
      },
    };
  };
})();
