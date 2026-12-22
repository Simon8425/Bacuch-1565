/* Draws the trees. They are grown beforehand with ProcThreeTree (MIT, SamG-Coder and
   contributors; tools/trees) and packed in assets/trees_hero4.bin.
   A leaf has one size, in metres, at every distance. Only the way it is drawn changes:
     A  near: every twig a card of real leaves, about 10 000 a tree
     B  middle: whole boughs, whose pictures show the same leaves at the same size, and twigs at the rim
     C  far: pictures of the tree from 16 sides, eight of them from eye height, with depth, so the shape
        is built anew for every eye
     D  hillsides: the same pictures without depth
   Two neighbouring levels are both drawn over a sixth of the distance and share the pixels between
   them, each pixel belonging to exactly one, so nothing grows, shrinks or jumps. All of them are lit
   by one function. In the shadow maps stand the same leaves, turned to the sun and not to the eye. */
(() => {
  'use strict';
  const SK = window.SK;
  const GRID = 4, BIG = 512, SMALL = 256, CELL = 24, MAX = 88, STEM = 1.7;      /* pixels a picture; metres a square of trees; kinds at most; longest way from a card's stem to its corner */
  SK.treeFace = 0.35;
  const DISTANT = 320;      /* metres past which the pictures do without depth */

  /* a kind of bark: which photograph, and how light */

  /* THE SKIN OF A BEECH, one for the trees (25b) and the scanned young ones (27e). Seen close it was a smear of soft square clouds: noise drawn out along the stem shows the boxes it is made of, so here the place
     it is asked at wanders first. What makes a beech a beech lies over that: an eye under a drooping brow wherever a bough was shed, fine wrinkles round the stem, short dark lips where the skin split, dark runs of rain
     with a ragged edge, pale crusts, a green breath low down on the damp side. high_: how far each of them stands out or lies in, in metres, for the slope. Each fades before it is finer than a point of the screen */
  SK.GLSL_SKIN = `
#ifndef SKIN
#define SKIN
float bs_h(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
/* The same soft chance as eight throws of dice would give, taken from the ground's sheet of them in two looks: a stem close by asks for it thirty times a point, and worked out each time it was the dearest thing in a wood */
uniform sampler2D uGN;
float bs_n(vec3 p){ float j = floor(p.y), k = p.y - j; k = k * k * (3.0 - 2.0 * k); vec2 i = floor(p.xz), f = p.xz - i; f = (i + f * f * (3.0 - 2.0 * f) + 0.5 + j * vec2(37.0, 17.0)) / 256.0;
  return mix(textureLod(uGN, f, 0.0).r, textureLod(uGN, f + vec2(37.0, 17.0) / 256.0, 0.0).r, k); }
/* the slope a height gives a surface, from how it changes to the next point of the screen */
vec3 bs_bump(vec3 N, vec3 a, vec3 b, float h){ vec3 u = cross(b, N), v = cross(N, a); float d = dot(a, u); return normalize(abs(d) * N - sign(d) * (dFdx(h) * u + dFdy(h) * v)); }
/* c: what the photograph says; p: where; uv: about a metre to one; N: the round of the stem; foot: metres over the ground; px: metres under a point; own: four numbers of this one stem */
vec3 bs_skin(vec3 c, vec3 p, vec2 uv, vec3 N, float foot, float px, vec4 own, out float high_){
  vec3 w = vec3(bs_n(p * 2.1 + 3.0), bs_n(p * 1.7 + 23.0), bs_n(p * 5.3 + 41.0)) - 0.5; high_ = 0.0;
  float f0 = 1.0 - smoothstep(0.022, 0.060, px), f1 = 1.0 - smoothstep(0.010, 0.030, px), f3 = 1.0 - smoothstep(0.0018, 0.0065, px), soft = 0.010 + px * 1.2, own_ = (own.z - 0.5) * 0.10;
  float n2 = bs_n(p * vec3(2.6, 1.7, 2.6) + 13.0), n3 = bs_n(p * vec3(6.1, 4.6, 6.1) + 7.0), n4 = bs_n(p * 14.0 + 3.0), n5 = mix(0.5, bs_n(p * 33.0 + 29.0), f1), n4_ = mix(0.5, n4, f0), g6 = 0.0, g7 = 0.0;
  if (f3 > 0.0) { g6 = (bs_n(p * vec3(79.0, 66.0, 79.0) + 47.0) - 0.5) * f3; g7 = (bs_n(p * vec3(190.0, 150.0, 190.0) + 5.0) - 0.5) * f3; } float grit = g6 * 0.16 + g7 * 0.10;
  c *= 0.80 + 0.34 * bs_n(p * vec3(1.1, 0.45, 1.1) + 3.0);
  /* a mosaic of crusts: pale skin and dark skin that meet in a torn line, from as big as a forearm down to a coin, and on them the white ones of lichen */
  float e = n2 * 0.40 + n3 * 0.30 + n4_ * 0.20 + n5 * 0.12 + grit + own_, e2 = bs_n(p * vec3(3.4, 2.6, 3.4) + 61.0) * 0.42 + bs_n(p * vec3(8.3, 7.0, 8.3) + 71.0) * 0.28 + n4_ * 0.18 + n5 * 0.14 + grit, e3 = bs_n(p * vec3(7.7, 6.4, 7.7) + 97.0) * 0.52 + n5 * 0.22 + n4_ * 0.28 + grit * 1.2;
  float pale = smoothstep(0.50 - soft, 0.50 + soft, e), deep = smoothstep(0.56 - soft, 0.56 + soft, e2), white = smoothstep(0.61 - soft, 0.61 + soft, e3), seam = (e - 0.50) / (0.012 + px * 0.8);
  c *= mix(vec3(0.72, 0.715, 0.70), vec3(1.10, 1.11, 1.06), pale) * (1.0 - 0.20 * exp(-seam * seam) * f1); c *= mix(vec3(1.0), vec3(0.58, 0.57, 0.54), deep * (1.0 - 0.55 * pale)); c = mix(c, vec3(0.175, 0.178, 0.150) * (0.8 + 0.4 * n4), white * (0.42 + 0.30 * own.z)); high_ += 0.0012 * (pale + white) - 0.0016 * deep;
  /* where the rain runs down it: straight, with a ragged rim */
  vec3 q = p + vec3(w.z * 0.05 + w.x * 0.06, 0.0, w.y * 0.06); float run = bs_n(q * vec3(6.2, 0.20, 6.2) + 9.0) * 0.80 + bs_n(q * vec3(17.0, 0.7, 17.0) + 57.0) * 0.20; c *= mix(vec3(1.0), vec3(0.36, 0.37, 0.33), 0.80 * smoothstep(0.60, 0.70, run + (n4_ - 0.5) * 0.14 + (n5 - 0.5) * 0.08));
  /* wrinkles round the stem, long shallow ones and short sharp lips */
  float wy = p.y + w.z * 0.05 + w.x * 0.06, l1 = smoothstep(0.60, 0.76, bs_n(vec3(p.x * 5.6, wy * 24.0, p.z * 5.6) + 19.0)) * (1.0 - smoothstep(0.010, 0.026, px)), f2 = 1.0 - smoothstep(0.004, 0.011, px), l2 = f2 > 0.0 ? smoothstep(0.60, 0.74, bs_n(vec3(p.x * 7.0, wy * 62.0, p.z * 7.0) + 83.0)) * f2 : 0.0;
  c *= (1.0 - 0.42 * l1) * (1.0 - 0.45 * l2) * (1.0 + g6 * 0.34 + g7 * 0.30); high_ += 0.0009 * g6 + 0.0005 * g7 - 0.0022 * l1 - 0.0016 * l2;
  /* the eyes */
  if (foot > 0.5 && px < 0.03) { vec2 g = uv * vec2(1.25, 0.72) + own.xy * 17.0, i = floor(g), f = fract(g) - 0.5; vec3 r = vec3(bs_h(vec3(i, 3.0)), bs_h(vec3(i, 11.0)), bs_h(vec3(i, 23.0)));
    if (r.x < 0.50) { vec2 d = (f - (r.yz - 0.5) * 0.44) / vec2(1.25, 0.72); float s = 0.030 + 0.050 * fract(r.x * 17.0), on = 1.0 - smoothstep(0.014, 0.03, px); d += (w.xz) * 0.03;
      float ring = length(d * vec2(1.0, 1.65)) / s, rim = smoothstep(0.55, 0.85, ring) * smoothstep(1.25, 0.95, ring), in_ = smoothstep(0.80, 0.55, ring), brow = 0.0;
      for (int k = 0; k < 3; k++) { float y = d.y + abs(d.x) * 0.62 - s * (0.92 + 0.34 * float(k)), l = s * (2.6 - 0.5 * float(k)); brow = max(brow, exp(-y * y / (0.000026 + px * px * 0.5)) * smoothstep(l, l * 0.35, abs(d.x)) * (1.0 - 0.22 * float(k))); }
      c *= 1.0 - on * max(0.62 * rim, max(0.30 * in_, 0.55 * brow)); high_ += on * (0.006 * smoothstep(1.6, 1.0, ring) - 0.009 * rim - 0.004 * brow); } }
  return c;
}
#endif`;
  const BARKS = { old: ['bark_oak', [0.6, 0.6, 0.6]], oak: ['bark_brown', [0.62, 0.62, 0.62]], smooth: ['bark_skin', [1.0, 0.99, 0.965]], birch: ['bark_skin', [4, 1, 1]], pine: ['bark_pine', [0.8, 0.74, 0.7]], fir: ['bark_willow', [0.56, 0.49, 0.43]], willow: ['bark_willow', [0.6, 0.6, 0.6]], moss: ['bark_moss', [0.5, 0.5, 0.48]] };
  /* the small spruces in the undergrowth are fresh green and let the light through: the old ones' dark needles made black cones of them */
  const YOUNG = (t, k) => { return /^(spruce|fir)/.test(k.name) && k.height < 8 ? 1.08 : 1; };
  const kindOf = (t) => t.bark === 'plaster_white' ? 'smooth' : t.bark === 'bark_birch' ? 'birch' : t.bark === 'bark_spruce' ? (/^pine/.test(t.name) ? 'pine' : 'fir') : /^(oak_b|linden)/.test(t.name) ? 'old' : /^willow/.test(t.name) ? 'willow' : /^(ash|maple|alder)/.test(t.name) ? 'moss' : 'oak';
  const WIND = `
vec3 tr_sway(vec3 world, vec3 foot, float w, float phase, float leaf, float own, float uTime){
  float ph = phase * 6.2831;
  /* the same wind that runs through the grass (g_gust in 21-ground): gusts of some thirty steps that travel with it at three and a half metres a second. Told by two waves, not by four dice: every leaf asks */
  vec2 wd = normalize(uWind.xy + 1e-4);
  float gust = 0.55 + 0.45 * sin((uTime * 3.4 - dot(foot.xz, wd)) * 0.21 + 1.7 * sin(dot(foot.xz, vec2(-wd.y, wd.x)) * 0.09 + uTime * 0.11));
  float lean = (0.62 + 0.38 * sin(uTime * (0.9 + 0.35 * phase) + ph)) * gust;
  vec3 l = world - foot;
  world.xz += uWind.xy * w * w * lean * 0.22;
  world.xz += uWind.xy * w * gust * sin(uTime * 1.85 + ph * 2.0 + l.y * 0.62 + l.x * 0.9 - l.z * 0.7) * 0.03;
  world.y += w * gust * sin(uTime * 1.3 + ph + l.x * 1.1 + l.z * 1.3) * 0.02;
  if (leaf > 0.5) { float p = own * 6.2831 + ph; world += vec3(sin(uTime * 2.3 + p), sin(uTime * 1.9 + p * 1.7), sin(uTime * 2.1 + p * 2.3)) * 0.006 * w * (0.25 + gust * gust); }
  return world;
}`;
  const OCT = `
vec2 tr_fold(vec3 n){ n /= dot(abs(n), vec3(1.0)); if (n.z < 0.0) n.xy = (1.0 - abs(n.yx)) * mix(vec2(-1.0), vec2(1.0), step(vec2(0.0), n.xy)); return n.xy * 0.5 + 0.5; }
vec3 tr_open(vec2 p){ p = p * 2.0 - 1.0; vec3 n = vec3(p, 1.0 - abs(p.x) - abs(p.y)); n.xy -= sign(n.xy) * max(0.0, -n.z); return normalize(n); }`;

  /* ---------- leaves and bark as meshes ---------- */

  /* wood: the foot of a stem and its roots lie on the land as it is, not on a level plate */
  const vsOf = (wood, pelt) => `${wood ? '#define WOOD\n' : ''}${pelt ? '#define PELT\n' : ''}
layout(location = 0) in vec3 aPos;
layout(location = 1) in uint aBits;      /* 8 sway, leaf, bough, 6 its own number */
layout(location = 2) in vec4 aNormal;    /* bark: its slope. leaves: the way the open sky lies from here, and how much it matters (w) */
layout(location = 3) in vec4 aColor;
layout(location = 4) in vec2 aUv;
layout(location = 5) in vec4 iA;         /* x y z scale */
layout(location = 6) in vec4 iB;         /* cos, sin, dither from, dither to */
layout(location = 7) in vec4 iC;         /* tint rgb, wind phase */
layout(location = 8) in vec4 aStem;      /* from the card's stem to this corner */
layout(location = 9) in vec4 aFace;      /* which way the card looks */
${SK.GLSL_FRAME}
#ifdef WOOD
${wood ? SK.GROUND.GLSL : ''}
#endif
uniform float uScale, uStill, uFace, uGrow; uniform vec2 uButt;      /* a slim stem's foot: how much wider than the stem, and up to what height */
uniform float uThin; uniform vec4 uEgg; uniform vec3 uEggAt;      /* the same body for every level (07b, tr_body) */
uniform vec4 uCrown; uniform float uCrownUp;      /* the round of the crown: its middle, how wide and how high it reaches from there (0: ask nothing of it) */
uniform vec4 uToward;                    /* what the cards turn to: a place (w 1) or a direction (w 0) */
${SK.GLSL_MOVED_VS}
out vec3 vPos; out vec3 vNormal; out vec2 vUv; out vec3 vColor; out float vAo; out float vFoot; out float vSun; out float vPull;
uniform vec3 uSunAt;
flat out float vLeaf; flat out vec2 vFade; flat out float vOwn;
#ifdef WOOD
flat out vec4 vRind;      /* what this one stem has of its own: how light, how warm, how much grows on it, and how old it is */
out vec3 vRoot2;          /* the bark as it runs along the root, and how much of it (25c-feet): in wood the numbers of a leaf's card stand for that */
out float vAbove;         /* metres over the ground right there, not over the middle of the foot */
#endif
#ifdef PELT
uniform float uShell; out vec3 vRoot;
#else
invariant gl_Position;
#endif
/* how it is turned, and in the length of the same arrow how much broader it stands than its own kind: a stout old one, a slim young one (25-forest, t.g) */
vec2 turn_; float stout_;
vec3 turn(vec3 v){ return vec3(turn_.x * v.x + turn_.y * v.z, v.y, -turn_.y * v.x + turn_.x * v.z); }
vec3 back(vec3 v){ return vec3(turn_.x * v.x - turn_.y * v.z, v.y, turn_.y * v.x + turn_.x * v.z); }
/* a bush follows the bank it stands on: how the ground falls under it, packed into one number (see lieOf) */
/* a tree is not plumb: it leaves the ground upright and leans more the higher it gets (forest, t.lean); the same number, above those of the bushes */
vec2 lean_(float code, float y){ if (code < 1681.5) return vec2(0.0); y = max(y, 0.0); return (vec2(mod(code - 1682.0, 29.0), floor((code - 1682.0) / 29.0)) - 14.0) * 0.006 * (y - 3.0 * (1.0 - exp(-y / 3.0))); }
vec2 lie_(float code){ return code < 0.5 || code > 1681.5 ? vec2(0.0) : (vec2(mod(code - 1.0, 41.0), floor((code - 1.0) / 41.0)) - 20.0) * 0.04; }
${WIND}
${wood ? '' : SK.GLSL_CROWN_BODY + SK.GLSL_CROWN_BRICKS + '\nuniform vec4 uBrickLo; uniform vec3 uBrickSize;'}
void main(){
  stout_ = length(iB.xy); turn_ = iB.xy / stout_; vec3 at_ = aPos * uScale, off_ = vec3(0.0);
  bool leaf = (aBits >> 8u & 1u) == 1u; float butt_ = 0.0;
  /* No tree stands in the ground like a post: the slim ones too widen at the foot, in a few ribs that run out into the roots */
  if (!leaf && uButt.x > 0.0 && at_.y < uButt.y * 4.0) { float k = exp(-max(at_.y, 0.0) / uButt.y), a = atan(at_.z, at_.x); butt_ = uButt.x * k * (0.75 + 0.55 * sin(a * 3.0 + float(aBits >> 10u) * 0.0 + iC.w * 6.28) + 0.25 * sin(a * 5.0 + 1.0)); at_.xz *= 1.0 + max(butt_, 0.0); }
  /* farther off fewer shoots are drawn, each larger in step: on the screen they keep one size, and the
     crown one fullness, from here to the far side of the valley */
  if (leaf) { at_ += aStem.xyz * ${STEM.toFixed(2)} * (uGrow - 1.0); off_ = aStem.xyz * ${STEM.toFixed(2)} * uGrow; }
  /* A card seen from the side shows its leaves squeezed into strokes. It is turned on its stalk some
     way towards the eye, so that leaves are seen as leaves from wherever one stands; its size stays,
     and close by, where the turning could be noticed, so does its place */
  if (leaf && uFace > 0.0) {
    vec3 o = aStem.xyz * ${STEM.toFixed(2)} * uGrow, to = back(uToward.xyz - iA.xyz * uToward.w) / mix(1.0, iA.w, uToward.w) - at_ * uToward.w; float away = length(to); to /= away;
    vec3 n = normalize(aFace.xyz); if (dot(n, to) < 0.0) n = -n;
    vec3 m = normalize(n + to * uFace * mix(1.0, smoothstep(1.5, 9.0, away * iA.w), uToward.w)), ax = cross(n, m), by_ = cross(ax, o) + cross(ax, cross(ax, o)) / (1.0 + dot(n, m)); at_ += by_; off_ += by_;
  }
  at_.xz += off_.xz * (1.0 / stout_ - 1.0);      /* a broad crown has more leaves side by side, not broader ones */
  vec3 world = turn(at_ * iA.w * vec3(stout_, 1.0, stout_)) + iA.xyz; float ph_ = fract(iC.w); world.y += dot(lie_(floor(iC.w)), world.xz - iA.xz); world.xz += lean_(floor(iC.w), world.y - iA.y);
#ifdef WOOD
  /* the earth is heaped against a root (21a, the banks): the root itself lies on the ground as it was before that, so the heap covers its flanks instead of lifting it out. Its slope goes with the land too */
  vAbove = 9.0; vec2 tilt_ = vec2(0.0);
  if (uStill < 0.5 && ((aBits >> 8u & 3u) == 2u || world.y - iA.y < 1.4) && g_inMap(world.xz) > 0.5) { vec2 gs; float land_ = g_height(world.xz, gs), lie = (aBits >> 8u & 3u) == 2u ? float(aBits >> 10u) / 63.0 : 0.0; world.y += clamp(land_ - g_bank(world.xz) - iA.y - 0.02, -1.6, 1.6) * lie; vAbove = world.y - land_; tilt_ = gs * lie; }
#endif
  vLeaf = leaf ? float(1u + (aBits >> 9u & 1u)) : 0.0;      /* 1 a twig, 2 a whole bough */
  float own = float(aBits >> 10u) / 63.0;
  vMoved = vec2(0.0);
  if (uStill < 0.5) { vec3 rest = world; float w = float(aBits & 255u) / 255.0, f = leaf ? 1.0 : 0.0; world = tr_sway(rest, iA.xyz, w, ph_, f, own, uTime); if (uStep > 0.0) sk_moved(world, tr_sway(rest, iA.xyz, w, ph_, f, own, uTime - uStep)); }
  vPos = world; vFoot = world.y - iA.y;
  vNormal = turn(aNormal.xyz);
#ifdef WOOD
  vNormal.xz -= tilt_ * vNormal.y;
#endif
  if (butt_ > 0.0) vNormal = normalize(vNormal + vec3(0.0, 0.8 * butt_, 0.0)); vPull = aNormal.w;
  /* how much of the sun comes through the crown to this twig: the share of sky it sees, more on the side
     where the sky is open. One dot product in place of a walk through the shadow map */
  vSun = leaf ? clamp(aStem.w + aNormal.w * dot(vNormal, uSunAt), 0.0, 1.0) : 1.0;
  vUv = aUv; { float young = smoothstep(1.45, 1.6, iC.g); vColor = aColor.rgb * 2.0 * iC.rgb; vAo = mix(aColor.a, 1.0, 0.6 * young); }      /* a young tree is thin: light goes right through it, and its needles are fresh */
#ifndef WOOD
  /* The crown's shade on itself. An airy birch lets so much through that its twigs had all but one and the same sun, and the tree stood there flat and bright from rim to heart.
     So each twig asks how much crown the sun has crossed on its way to it, through the round of the tree and through the clumps of boughs within it: one line through an egg, once a corner */
  if (uCrownUp > 0.0 && uStill < 0.5) {
    vec3 r_ = vec3(uCrown.w, uCrownUp, uCrown.w), o_ = (at_ - uCrown.xyz) / r_, d_ = back(uSunAt) / r_; float A_ = dot(d_, d_), B_ = dot(o_, d_), q_ = max(B_ * B_ - A_ * (dot(o_, o_) - 1.0), 0.0), way_ = max((sqrt(q_) - B_) / A_, 0.0) / (2.0 * min(uCrown.w, uCrownUp));
    vec3 k_ = at_ * (4.2 / max(uCrown.w, 1.6)) + ph_ * 6.28; float clump_ = sin(k_.x + 1.3 * sin(k_.y * 0.9)) * sin(k_.z + 1.1 * sin(k_.x * 0.8)) * 0.5 + 0.5 * sin(k_.y * 1.7 + k_.x * 0.6);
    float in_ = smoothstep(0.95, 0.25, length(o_)); vSun *= max(exp(-1.15 * way_), 0.34) * mix(1.0, 0.82 + 0.34 * clump_, 0.35 + 0.65 * smoothstep(0.1, 0.5, way_)) * 1.15; vSun = clamp(vSun, 0.0, 1.0); vAo *= mix(1.0, 0.74, in_) * (0.95 + 0.10 * clump_);
  }
  if (leaf) { vSun *= 1.0 - uThin; vAo *= 1.0 - 0.8 * uThin; }      /* fewer and larger cards shade each other less than the many they stand for */
  /* Small broadleaf shrubs have no trunk-based crown (uCrownUp). Use their measured
     leaf envelope even up close. Keep the twig normals and the baked gaps between leaves. */
  if (leaf && uStill < 0.5) {
    float vol_ = smoothstep(30.0, 80.0, distance(world, uCamPos));
    bool shrub = uCrownUp <= 0.0 && uEgg.z < 0.5;
    if (shrub || vol_ > 0.0) {
      vec3 n_; float open_, own_;
      tr_body(at_ - uEggAt, back(uSunAt) / vec3(stout_, 1.0, stout_), uEgg, aColor.a, n_, open_, own_);
      if (shrub) {
        vSun *= mix(0.35, 1.0, own_);
        vAo *= mix(0.60, 1.0, open_);
      }
      if (vol_ > 0.0) {
        if (uBrickOn > 0.5) tr_bricks(at_ - uEggAt, back(uSunAt), uBrickLo, uBrickSize, aColor.a, open_, own_);
        vSun = mix(vSun, own_, vol_); vAo = mix(vAo, open_, vol_);
        vNormal = normalize(mix(vNormal, turn(n_), 0.6 * vol_));
      }
    }
  }
#endif
  vFade = iB.zw; vOwn = fract(own * 7.31 + ph_);
#ifdef WOOD
  vRoot2 = vec3(aStem.xy, aFace.x); vRind = vec4(fract(ph_ * vec3(17.31, 43.17, 91.73)), smoothstep(0.75, 1.30, stout_));
#endif
#ifdef PELT
  vRoot = world; vPos = world = world + (normalize(vNormal) * uShell + vec3(0.0, -0.3, 0.0) * uShell * uShell) * 0.03; if (vFoot > 3.6 || distance(world, uCamPos) > 12.0) { gl_Position = vec4(0.0, 0.0, -3.0, 1.0); return; }
#endif
  gl_Position = uViewProj * vec4(world, 1.0);
}`;
  const VS = vsOf(false);
  /* A shader that may throw a point away (discard) keeps the card from finding out what hides what before it paints, so leaves behind others are painted in full and painted over. Taken in two halves
     the same text costs each point of the screen one painting (GTX 1650, 1080p: 3 to 6 ms of 100, bark and leaves together). only_: the question whether anything is there at all, for the depth alone. sure_: the whole text without the throwing away, for where that is settled already */
  const only_ = (fs) => fs.slice(0, fs.lastIndexOf('discard;') + 8).replace(/layout\(location = \d\) out vec4 g\d;/g, '') + '\n}', sure_ = (fs) => fs.replace(/\bdiscard\b/g, '{}');
  /* the pixels a tree shares with its next level while one gives way to the other */
  const FADE = `
flat in vec2 vFade;
${SK.GLSL_SHARE}`;
  /* Where a leaf is larger than a pixel its edge is a line. Further off one point of the picture holds
     leaf and gap together, and is there or not by its share of leaf (hashed alpha, Wyman and McGuire
     2017). The dice are tied to the leaf and not to the screen: the edge stays ragged at the size of
     leaves, and walking by nothing boils */
  const CHANCE = `
float tr_hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float tr_dice(vec2 texel, float lod, float own){
  lod = max(lod, 0.0); float k = exp2(floor(lod)), f = fract(lod), a = min(f, 1.0 - f);
  float x = mix(tr_hash(floor(texel / k) + own * 57.0), tr_hash(floor(texel / (k * 2.0)) + own * 91.0 + 7.0), f);
  return a < 1e-3 ? x : x < a ? x * x / (2.0 * a * (1.0 - a)) : x < 1.0 - a ? (x - 0.5 * a) / (1.0 - a) : 1.0 - (1.0 - x) * (1.0 - x) / (2.0 * a * (1.0 - a));
}`;
  const LEAF = `
uniform mediump sampler2DArray uTreeC;
in vec2 vUv; flat in float vLeaf; flat in float vOwn;
uniform float uTwigLayer, uBoughLayer; uniform vec4 uCut[4];      /* what each smaller picture of the twigs needs to keep its leaves */
${CHANCE}
vec3 tr_at(){ return vec3(vUv, vLeaf > 1.5 ? uBoughLayer : uTwigLayer); }
float tr_lod(){ vec2 dx = dFdx(vUv) * 1024.0, dy = dFdy(vUv) * 1024.0; float a = length(dx), b = length(dy); return log2(max(max(min(a, b), max(a, b) * 0.25), 1e-3)); }
float tr_keep(float lod){ lod = clamp(lod, 0.0, 6.99); int i = int(lod), b = vLeaf > 1.5 ? 8 : 0, j = i + b; return mix(uCut[j >> 2][j & 3], uCut[(j + 1) >> 2][(j + 1) & 3], fract(lod)); }`;
  const FS_LEAF = `
${SK.GLSL_DESK}
${SK.GLSL_FRAME}
${FADE}
${LEAF}
${OCT}
uniform mediump sampler2DArray uTreeS; uniform float uNeedle;
in vec3 vPos; in vec3 vNormal; in vec3 vColor; in float vAo; in float vSun;
${SK.GLSL_MOVED_FS}
${SK.GLSL_ROOMS}
/* the finest veins: meshes as wide as the tenth part of a leaf, x how near the rim of one, y its own dice */
vec2 tr_net(vec2 q){ vec2 i = floor(q), f = q - i; float a = 9.0, b = 9.0, who = 0.0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 o = vec2(float(x), float(y)), c = i + o, h = fract(sin(vec2(dot(c, vec2(127.1, 311.7)), dot(c, vec2(269.5, 183.3)))) * 43758.5453); float d = length(o + 0.15 + 0.7 * h - f); if (d < a) { b = a; a = d; who = h.x; } else if (d < b) b = d; } return vec2(b - a, who); }
layout(location = 0) out vec4 g0; layout(location = 1) out vec4 g1; layout(location = 2) out vec4 g2;
void main(){
  if (sk_notMine(vFade) || uRoomN > 0 && sk_indoors(vPos)) discard;
  vec3 at = tr_at(); float lod = tr_lod() - 0.5, a = texture(uTreeC, at, -0.5).a;
  a *= tr_keep(lod);
  vec3 dp1 = dFdx(vPos), dp2 = dFdy(vPos), eye = uCamPos - vPos; float near = length(eye); vec3 V = eye / near, Ng = normalize(cross(dp1, dp2) + 1e-12);
  if (dot(Ng, V) < 0.0) Ng = -Ng;
  /* a card seen right along its edge is a blade, not leaves: it gives way to the others. And one before
     one's very eyes steps aside instead of filling the view */
  a *= smoothstep(0.04, 0.2, dot(Ng, V)) * smoothstep(0.4, 1.2, near);
  if (a < mix(0.45, 0.38, smoothstep(15.0, 60.0, near)) + 0.24 * uNeedle * smoothstep(0.6, -1.4, lod)) discard;      /* a needle drawn larger than its picture is a blur as broad as a feather: it is cut to its core */      /* far crowns keep their fullness; no dice: thrown anew at every step they boiled and let white sky through */
  vec4 m = texture(uTreeS, at, -0.8); vec3 t = texture(uTreeC, at, -0.8).rgb;      /* finer than the pixel: what that makes uneasy the frames to come settle, and a leaf stays a leaf */
  /* veins, ribs and worn patches: in the scans they are there but faint, for the light went through them. Close by each
     leaf's own pattern is drawn out against its own middle tone */
  float fine = 1.0 - smoothstep(7.0, 32.0, near);
  if (fine > 0.0) { vec4 mid_ = textureLod(uTreeC, at, max(lod, 0.0) + 3.2); vec3 lw = vec3(0.3, 0.6, 0.1); float was_ = dot(t, lw), m_ = dot(mid_.rgb, lw) / max(mid_.a, 0.25); t *= mix(1.0, pow(clamp(was_ / max(m_, 1e-3), 0.35, 2.4), mix(mix(0.30, 0.78, K_leafNear), 0.9, smoothstep(1.5, 6.0, near))), fine); }
  /* At arm's length the scan has nothing more to tell, and a leaf was a scrap of green paper. The net of its veins is drawn on, pale lines round meshes each of its own green; its rim is a little darker and drier */
  { float by_ = (1.0 - smoothstep(1.7, 3.8, near)) * K_leafNear * (1.0 - uNeedle); if (by_ > 0.01) { vec2 q_ = vUv * 1024.0, n1_ = tr_net(q_ / 5.2), n2_ = tr_net(q_ / 2.1 + 31.0); float soft_ = 1.0 - smoothstep(0.9, 2.2, near), rim_ = smoothstep(0.92, 0.55, textureLod(uTreeC, at, 3.0).a); t *= mix(1.0, (0.92 + 0.17 * smoothstep(0.20, 0.03, n1_.x) + 0.14 * (n1_.y - 0.5)) * mix(1.0, 0.94 + 0.16 * smoothstep(0.22, 0.04, n2_.x), soft_) * (1.0 - 0.16 * rim_), by_); t = mix(t, t * vec3(1.30, 1.0, 0.80), 0.35 * rim_ * by_); } }
  vec2 du1 = dFdx(vUv), du2 = dFdy(vUv);
  vec3 dp2p = cross(dp2, Ng), dp1p = cross(Ng, dp1), Tn = dp2p * du1.x + dp1p * du2.x, Bn = dp2p * du1.y + dp1p * du2.y;
  float inv = inversesqrt(max(max(dot(Tn, Tn), dot(Bn, Bn)), 1e-14)); vec2 nt = m.rg * 2.0 - 1.0;
  /* every leaf looks its own way, and all of them together the way their part of the crown does */
  vec3 C = normalize(vNormal), N = normalize(C * mix(0.52, 0.30, fine) + (Tn * nt.x + Bn * nt.y) * inv * mix(1.25, 1.75, fine) - Ng * (1.0 - sqrt(max(1.0 - dot(nt, nt), 0.1))) * 0.5);
  /* light and dark from leaf to leaf, and from card to card: without it a crown in the shade is one dark cloud */
  float tone = mix(0.62, 1.42, m.a) * mix(mix(0.82, 1.2, vOwn), mix(0.5, 1.75, vOwn), uNeedle);
  /* THE CROWN AS A VOLUME (25b, 07b). Past the near trees no leaf is seen by itself: the crown is one soft round body, lit on top and to the sun, darker below,
     with the dark between crowns. So from some thirty steps on the slope is the crown's own, and leaf against leaf is only a faint grain */
  float vol_ = smoothstep(30.0, 80.0, near);
  { vec4 all_ = textureLod(uTreeC, at, 8.0); float mean_ = dot(all_.rgb, vec3(0.3, 0.6, 0.1)) / max(all_.a, 0.2); t *= mix(1.0, clamp(0.096 / max(mean_, 1e-3), 0.4, 4.0), mix(0.60, 0.92, vol_)); }      /* one mean for leaves of every kind, as in the pictures */
  N = normalize(mix(N, C, 0.88 * vol_)); tone = mix(tone, 1.0, 0.88 * vol_);
  g0 = vec4(sqrt(t * vColor * tone * mix(mix(0.3, 1.06, m.b), 0.8, 0.85 * vol_)), max(vAo, 0.006));
  g1 = vec4(tr_fold(N), vSun, (floor(uNeedle + 1.5) * 64.0 + floor(m.a * 63.0)) / 255.0);
  g2 = vec4((sign(vMoved) * sqrt(min(abs(vMoved) / 6.0, 1.0)) * 22.0 + 22.0) / 255.0, m.b, 1.0);
}`;
  const RIND = `
/* no two stems of one wood are equally light: how light this one is, from its own number */
float tr_rind(float a){ return mix(0.74, 1.24, a); }`;
  const FS_BARK = `
${SK.GLSL_DESK}
${RIND}
${SK.GLSL_FRAME}
${FADE}
${OCT}
uniform sampler2DArray uAlbedo, uSurface;
uniform float uBarkLayer, uRelief; uniform vec3 uBarkTint; uniform vec3 uSunAt;
/*SCANS*/
      /* uRelief: deep furrows or a beech's skin */
${SK.GLSL_MOVED_FS}
in vec3 vPos; in vec2 vUv; in vec3 vNormal; in vec3 vColor; in float vAo; in float vFoot; flat in vec4 vRind; in vec3 vRoot2; in float vAbove;
${SK.GLSL_ROOMS}
${SK.GLSL_SKIN}
#define bk_h bs_h
#define bk_n bs_n
/* a birch: white paper, peeling in bands, with dark lips across it and black broken plates at the foot */
vec3 bk_birch(vec3 p, vec4 t, float foot){
  float g = dot(t.rgb, vec3(0.3, 0.6, 0.1)) / 0.14, a = bk_n(p * vec3(2.0, 1.3, 2.0)), lip = bk_n(p * vec3(9.0, 62.0, 9.0) + 5.0), band = bk_n(p * vec3(3.0, 15.0, 3.0) + 31.0);
  vec3 c = mix(vec3(0.36, 0.35, 0.32), vec3(0.24, 0.215, 0.18), smoothstep(0.45, 0.75, band)) * mix(0.75, 1.15, clamp(g, 0.0, 1.6) * 0.6) * (0.8 + 0.3 * a);
  c = mix(c, vec3(0.03, 0.028, 0.026), smoothstep(0.69, 0.76, lip) * 0.85);
  float plate = smoothstep(0.5, 0.66, bk_n(p * vec3(5.0, 3.0, 5.0) + 11.0) * 0.6 + bk_n(p * vec3(17.0, 9.0, 17.0)) * 0.25 + 0.42 * exp(-max(foot, 0.0) * 0.9));
  return mix(c, vec3(0.04, 0.037, 0.034) * (0.6 + 0.6 * g), plate);
}
layout(location = 0) out vec4 g0; layout(location = 1) out vec4 g1; layout(location = 2) out vec4 g2;
void main(){
  /* wood is not shared out between two levels: the stem is the same in both, and a stem full of holes is seen at once */
  if (uRoomN > 0 && sk_indoors(vPos)) discard;
  /* WHERE WOOD MEETS EARTH there is no line: crumbs, needles and leaves have crept up it by a finger or two, more here and less there. That earth is painted on the wood, with the slope of the ground.
     Torn out of it, as it was first, one looked under the bark into a hollow black trunk (22 December) */
  float px0_ = length(fwidth(vPos)), creep_ = 0.0, soil_ = 0.0; if (vAbove < 0.30) { creep_ = bk_n(vPos * vec3(6.5, 3.0, 6.5) + 5.0) * 0.50 + bk_n(vPos * 23.0 + 11.0) * 0.32 + mix(0.5, bk_n(vPos * 71.0 + 3.0), 1.0 - smoothstep(0.006, 0.016, px0_)) * 0.18; float edge_ = 0.004 + 0.060 * smoothstep(0.30, 0.72, creep_); soil_ = 1.0 - smoothstep(edge_ - 0.004, edge_ + 0.010, vAbove); }
  vec3 Ng = normalize(vNormal), dp1 = dFdx(vPos), dp2 = dFdy(vPos); vec2 bark_ = vUv, du1 = dFdx(vUv), du2 = dFdy(vUv);
  /* down the stem the furrows turn out along the roots: between the two ways of the bark the plates of one end among the plates of the other */
  { vec2 e1 = dFdx(vRoot2.xy), e2 = dFdy(vRoot2.xy); if (vRoot2.z > 0.02) { float w_ = vRoot2.z + (bk_n(vPos * vec3(17.0, 9.0, 17.0) + 31.0) * 0.6 + bk_n(vPos * 47.0 + 7.0) * 0.4 - 0.5) * 1.1 * min(1.0, 4.0 * min(vRoot2.z, 1.0 - vRoot2.z) + 0.05); if (w_ > 0.5) { bark_ = vRoot2.xy; du1 = e1; du2 = e2; } } }
  if (!gl_FrontFacing) Ng = -Ng;
  vec3 dp2p = cross(dp2, Ng), dp1p = cross(Ng, dp1), T = dp2p * du1.x + dp1p * du2.x, B = dp2p * du1.y + dp1p * du2.y;
  float inv = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-14));
  /* furrows one can look into: near by the eye's ray is followed down into the bark until it meets it, and from
     there another towards the sun, so one plate throws its shadow on the next */
  vec2 uv = bark_; float near = distance(uCamPos, vPos), lit_ = 1.0, sunk = 0.0, deep = (uBarkTint.r > 3.0 ? 0.004 : uRelief > 1.0 ? 0.030 : 0.005) * (1.0 - smoothstep(7.0, 13.0, near));
  if (deep > 0.0008) {
    float det = dot(dp1, dp2p); if (abs(det) > 1e-12) {
      vec3 gU = T / det, gV = B / det, D = (vPos - uCamPos) / near; float dn = max(-dot(D, Ng), 0.22); vec2 go = vec2(dot(D, gU), dot(D, gV)) / dn * deep; int n = int(mix(22.0, 9.0, dn)); float st = 1.0 / float(n), at = 0.0, h0 = 1.0, h1 = textureGrad(uAlbedo, vec3(uv, uBarkLayer), du1, du2).a;
      for (int i = 0; i < 22; i++) { if (i >= n || 1.0 - h1 <= at) break; at += st; uv += go * st; h0 = h1; h1 = textureGrad(uAlbedo, vec3(uv, uBarkLayer), du1, du2).a; }
      if (at > 0.0) { float over = at - (1.0 - h1), before = (1.0 - h0) - (at - st), k = clamp(over / max(over + before, 1e-4), 0.0, 1.0); uv -= go * st * k; at -= st * k; } sunk = at;
      float ln = dot(uSunAt, Ng); if (ln > 0.02) { vec2 sl = vec2(dot(uSunAt, gU), dot(uSunAt, gV)) / max(ln, 0.2) * deep; float hid = 0.0, from = 1.0 - sunk; for (int i = 1; i <= 7; i++) { float k = float(i) / 7.0 * sunk; hid = max(hid, textureGrad(uAlbedo, vec3(uv + sl * k, uBarkLayer), du1, du2).a - (from + k) - 0.03); } lit_ = 1.0 - smoothstep(0.0, 0.16, hid); }
    } }
  vec4 m = textureGrad(uSurface, vec3(uv, uBarkLayer), du1 * 0.76, du2 * 0.76); vec2 nt = (m.rg * 2.0 - 1.0) * uRelief;
  /* smooth bark seen from a few steps was one soft blur: the same skin once more, four times as fine, with its pores and hair-thin wrinkles */
  float pores_ = uRelief <= 1.0 ? 1.0 - smoothstep(7.0, 16.0, near) : 0.0; vec3 at4_ = vec3(bark_ * vec2(4.1, 3.3) + 0.13, uBarkLayer); if (pores_ > 0.0) nt += (textureGrad(uSurface, at4_, du1 * 2.6, du2 * 2.2).rg * 2.0 - 1.0) * 0.75 * pores_;
  vec3 N = normalize((T * nt.x + B * nt.y) * inv + Ng * sqrt(max(1.0 - dot(nt, nt), 0.1)));
    vec4 bt = textureGrad(uAlbedo, vec3(uv, uBarkLayer), du1 * 0.76, du2 * 0.76); float hollow = m.a; m.a = bt.a;
    vec3 c = uBarkTint.r > 3.0 ? bk_birch(vPos, bt, vFoot) * 0.8 : bt.rgb * uBarkTint; c *= mix(1.0, hollow, 0.8) * mix(1.0, 0.42, smoothstep(0.25, 0.9, sunk));
    /* the same bark once more, three times as coarse: far off, where its furrows are finer than a pixel, the
       great plates still stand out; close by, finer grain in what would be a smear */
    { float px = length(fwidth(vPos)), coarse = smoothstep(0.004, 0.02, px); vec3 w = vec3(0.3, 0.6, 0.1), q = vec3(bark_ * vec2(0.37, 0.29) + 0.31, uBarkLayer); vec2 q1_ = du1 * vec2(0.37, 0.29), q2_ = du2 * vec2(0.37, 0.29);
      float mean = dot(textureLod(uAlbedo, q, 9.0).rgb, w), big = dot(textureGrad(uAlbedo, q, q1_ * 0.574, q2_ * 0.574).rgb, w) / max(mean, 1e-3) * mix(0.75, 1.15, textureGrad(uSurface, q, q1_ * 0.707, q2_ * 0.707).a); if (uBarkTint.r < 3.0) c *= mix(1.0, clamp(big, 0.35, 1.8), 0.35 + 0.4 * coarse);
      /* bark is never soot: the darkest wet spruce still gives back some five parts in a hundred */
      if (uBarkTint.r < 3.0) c = c * 1.12 + vec3(0.021, 0.018, 0.014);
      if (pores_ > 0.0) c *= mix(1.0, clamp(pow(dot(textureGrad(uAlbedo, at4_, du1 * 2.6, du2 * 2.2).rgb, w) / max(mean, 1e-3), 1.35), 0.45, 1.6), 0.62 * pores_);
      if (px < 0.003) c *= 0.86 + 0.28 * mix(0.5, textureGrad(uAlbedo, vec3(uv * 3.7, uBarkLayer), du1 * 3.7, du2 * 3.7).a, 1.0 - smoothstep(0.0012, 0.003, px)); }
    c = mix(vec3(dot(c, vec3(0.3, 0.6, 0.1))), c, 0.62);
    /* broad changes up and round the trunk: paler where lichen sits, black where water runs down */
    float pale_ = step(uRelief, 1.0); bool skin_ = pale_ > 0.5 && uBarkTint.r < 3.0, drawn_ = skin_ && K_barkDrawn > 0.0; float high_ = 0.0, px_ = length(fwidth(vPos)), wild_ = bk_n(vPos * 2.7) * 0.6 + bk_n(vPos * 9.0) * 0.4;
    if (!drawn_) { float br = bk_n(vPos * vec3(1.6, 0.7, 1.6) + 3.0), run = bk_n(vPos * vec3(5.0, 0.4, 5.0) + 9.0); float br2 = bk_n(vPos * vec3(6.5, 2.8, 6.5) + 17.0), smooth_ = step(uRelief, 1.0); c *= mix(0.72 + 0.56 * br, (0.58 + 0.50 * br + 0.30 * br2), smooth_) * (1.0 - mix(0.4, 0.5, smooth_) * smoothstep(0.56, 0.80, run)); }
    /* no bark is blue or sea green, whatever the photograph says; and in the sun a spruce is a brown grey, not a white post */
    if (uBarkTint.r < 3.0) c *= uRelief > 1.0 ? vec3(0.74, 0.69, 0.62) : vec3(0.84, 0.82, 0.78);
    c *= min(vColor, vec3(1.15)) * mix(vec3(1.10, 1.12, 1.15), vec3(1.02, 0.98, 0.93) * 0.66 * (drawn_ ? 1.0 : 0.62 + 0.76 * bk_n(vPos * vec3(2.9, 1.1, 2.9) + 23.0)), pale_);      /* a beech is grey */
    /* A beech's skin is no grey card. Crusts of pale lichen with an edge to them, as big as a hand and as a plate, darker ones between; a bloom of green on the damp side;
       fine wrinkles round the stem; long dark stains under every old branch. Each kind fades out before it is finer than a point of the screen */
    if (drawn_) { c = mix(c, bs_skin(c, vPos, bark_, Ng, vFoot, px_, vRind, high_), K_barkDrawn); c *= mix(vec3(1.0), vec3(0.74, 0.86, 0.48), 0.62 * smoothstep(0.50, 0.64, bk_n(vPos * vec3(1.9, 0.8, 1.9) + 41.0) * 0.40 + wild_ * 0.52 - Ng.z * 0.16) * (1.0 - smoothstep(1.0, 5.0, vFoot))); }
    else if (skin_) { float px = length(fwidth(vPos)), w1 = bk_n(vPos * 4.1 + 13.0), w2 = bk_n(vPos * 13.0 + 3.0), w3 = bk_n(vPos * 41.0 + 29.0), fine_ = 1.0 - smoothstep(0.010, 0.030, px);
      float e1 = w1 * 0.62 + w2 * 0.28 + mix(0.5, w3, fine_) * 0.20, soft_ = 0.025 + px * 1.5, crust = smoothstep(0.60 - soft_, 0.60 + soft_, e1), grey_ = smoothstep(0.44 + soft_, 0.44 - soft_, e1);
      c *= 1.0 - 0.34 * grey_; c = mix(c, vec3(0.172, 0.170, 0.148) * (0.82 + 0.36 * w2), crust * 0.62);
      /* the green bloom comes in torn patches with bare skin between them; laid over a slim stem from side to side it made a painted pole of it */
      c = mix(c, c * vec3(0.80, 0.90, 0.58), 0.60 * smoothstep(0.50, 0.64, bk_n(vPos * vec3(1.9, 0.8, 1.9) + 41.0) * 0.45 + w1 * 0.30 + mix(0.5, w2, 1.0 - smoothstep(0.03, 0.09, px)) * 0.25 - Ng.z * 0.16) * (1.0 - smoothstep(1.0, 5.0, vFoot)));
      /* rain runs down it in dark threads, and the skin has split across in short dark lips */
      { float thread_ = bk_n(vPos * vec3(16.0, 0.55, 16.0) + 57.0) * 0.65 + bk_n(vPos * vec3(34.0, 1.6, 34.0) + 5.0) * 0.35, lips_ = bk_n(vPos * vec3(11.0, 74.0, 11.0) + 83.0) * 0.7 + w2 * 0.3; c *= (1.0 - 0.42 * smoothstep(0.50, 0.68, thread_) * (1.0 - smoothstep(0.012, 0.05, px))) * (1.0 - 0.50 * smoothstep(0.66, 0.76, lips_) * (1.0 - smoothstep(0.003, 0.009, px))); }
      float wr = bk_n(vPos * vec3(7.0, 46.0, 7.0) + 19.0); c *= 1.0 - 0.30 * smoothstep(0.62, 0.80, wr) * (1.0 - smoothstep(0.006, 0.018, px)); }
    if (skin_) c *= K_barkSun;
    { float l_ = dot(c, vec3(0.3, 0.6, 0.1)); c = mix(c, l_ * mix(vec3(1.16, 1.0, 0.66), vec3(1.10, 1.0, 0.70), pale_), K_barkTone); }
    /* rough bark: grey-green crusts sit on its plates, not in the furrows, in companies, most on an old stem and up to where the crown begins */
    if (pale_ < 0.5 && uBarkTint.r < 3.0 && K_barkLichen > 0.0) { float co_ = bk_n(vPos * vec3(1.3, 0.8, 1.3) + 61.0), bit_ = bk_n(vPos * 17.0 + 7.0), at_ = co_ * 0.62 + bit_ * 0.30 + m.a * 0.34 + 0.10 * vRind.w + 0.10 * vRind.z - Ng.z * 0.07, s_ = 0.03 + px_ * 1.2; c = mix(c, vec3(0.112, 0.118, 0.080) * (0.7 + 0.6 * bit_) * mix(0.6, 1.1, m.a), K_barkLichen * 0.50 * smoothstep(0.80 - s_, 0.80 + s_, at_)); }
    c *= mix(vec3(1.0), tr_rind(vRind.x) * mix(vec3(1.05, 1.0, 0.92), vec3(0.95, 1.0, 1.05), vRind.y), K_barkOwn);
    c.b = min(c.b, c.r * 0.88); c.g = min(c.g, c.r * mix(1.04, 0.97 + 0.07 * K_barkDrawn, pale_));
    /* toward the ground bark drinks: dark and damp to the knee, in tongues to the breast */
    if (vFoot < 2.2 && uBarkTint.r < 3.0) c *= mix(vec3(1.0), vec3(0.50, 0.50, 0.46), K_barkWet * smoothstep(1.0, 0.12, vFoot / (0.45 + 1.5 * wild_ * bk_n(vPos * vec3(4.0, 0.6, 4.0) + 77.0)) * 0.8));
    /* grey-green crusts of lichen in patches up the stem, faint. No moss and no band about the foot: where a stem meets the ground it is only a little darker (below) */
    if (vFoot < 4.5) {
      float patchy = wild_, al_ = smoothstep(0.35, 0.8, patchy - Ng.z * 0.15) * (1.0 - smoothstep(3.0, 4.5, vFoot));
      c = mix(c, c * vec3(0.90, 1.0, 0.78), al_ * mix(0.18, 0.06, pale_));
      /* moss only where it grows: in the hollows between the roots and on their backs, on the damp side, in small patches with an edge */
      /* and up the side the sun never sees, on one tree to the knee and on another higher than a man: a torn coat with bark showing through, thick below and running out into crumbs */
      if (K_barkMoss > 0.0 && vFoot < 3.6 && uBarkTint.r < 3.0) { float tall_ = 0.35 + 2.9 * vRind.z * vRind.z, crumb_ = bk_n(vPos * 23.0 + 3.0), m_ = patchy * 0.95 + crumb_ * 0.20 - Ng.z * 0.42 + (1.0 - m.a) * 0.10 * (1.0 - pale_) - vFoot / tall_ * 0.46 - 0.06 * pale_, s_ = 0.035 + px_ * 1.5, on2_ = K_barkMoss * smoothstep(0.70 - s_, 0.70 + s_, m_);
        c = mix(c, mix(vec3(0.020, 0.029, 0.009), vec3(0.056, 0.070, 0.022), clamp(crumb_ * 0.7 + bk_n(vPos * 71.0) * 0.6 - 0.15, 0.0, 1.0)), min(on2_, 1.0) * 0.90); high_ += 0.006 * on2_ * (0.5 + crumb_); lit_ = mix(lit_, 1.0, min(on2_, 1.0)); }
      /* and on the backs of the roots: a coat that is thick and dark in the hollows, thins out over the ridges into single cushions and crumbs, brown where it dried, with bare bark between; never one skin of paint from the trunk to the tip */
      if (vFoot < 1.5) { float whose_ = bk_n(vPos * vec3(0.17, 0.0, 0.17) + 71.0), far0_ = 1.0 - smoothstep(0.004, 0.012, px_), tuft_ = bk_n(vPos * 26.0 + 9.0), hair_ = mix(0.5, bk_n(vPos * 88.0), far0_), a_ = bk_n(vPos * vec3(4.6, 3.6, 4.6) + 51.0),
          m_ = (tuft_ - 0.5) * 0.34 + (hair_ - 0.5) * 0.20 * far0_ + patchy * 0.62 + (a_ - 0.5) * 0.50 + (1.0 - vAo) * 0.42 + max(Ng.y, 0.0) * 0.30 - Ng.z * 0.20 - max(vFoot - 0.12, 0.0) * 0.70 + 0.30 * smoothstep(0.35, 0.7, whose_) + (0.55 - m.a) * 0.24, s_ = 0.030 + px_ * 2.0, on_ = smoothstep(0.80 - s_, 0.80 + s_, m_), deep_ = smoothstep(0.80, 1.06, m_);
        vec3 coat_ = mix(vec3(0.016, 0.022, 0.008), vec3(0.043, 0.049, 0.017), clamp(tuft_ * 0.65 + hair_ * 0.75 - 0.22, 0.0, 1.0)); coat_ = mix(coat_, vec3(0.050, 0.041, 0.020) * (0.55 + 0.7 * hair_), 0.60 * smoothstep(0.52, 0.72, bk_n(vPos * 8.3 + 77.0)) * (1.0 - 0.6 * deep_)); coat_ *= mix(0.72, 1.05, a_);
        /* its rim lies in its own small shade on the bark, and it stands up over it by a few millimetres */
        c *= 1.0 - 0.30 * smoothstep(0.80 - s_ - 0.10, 0.80 - s_, m_) * (1.0 - on_); c = mix(c, coat_, on_ * mix(0.80, 0.95, deep_)); high_ += on_ * far0_ * (0.004 + 0.006 * tuft_ + 0.0035 * hair_); lit_ = mix(lit_, 1.0, on_ * 0.8); }
    }
  /* earth on the lowest hand's breadth: splashed up by the rain and trodden in, first in the furrows, last on the plates; and right down there it is always damp */
  if (vAbove < 0.30 && uBarkTint.r < 9.0) { float up_ = max(vAbove, 0.0) / (0.05 + 0.20 * smoothstep(0.25, 0.75, creep_)), k_ = clamp((1.0 - up_) * 1.9 - m.a * 0.75 + (creep_ - 0.5) * 0.8, 0.0, 1.0) * smoothstep(0.30, 0.12, vAbove); vec3 e_ = sk_mould(uAlbedo, vPos, Ng, dp1, dp2); k_ = max(k_, soil_);
    c = mix(c, e_, max(k_ * 0.86, soil_)); high_ *= 1.0 - 0.7 * k_; lit_ = mix(lit_, 1.0, k_); c *= mix(0.72, 1.0, smoothstep(0.0, 0.07, vAbove)); }
  if (px_ < 0.04) N = normalize(mix(N, bs_bump(N, dp1, dp2, high_), 1.0 - smoothstep(0.02, 0.04, px_))); N = normalize(mix(N, vec3(0.0, 1.0, 0.0), 0.65 * soil_));
  g0 = vec4(sqrt(c), max((0.35 + 0.65 * vAo) * mix(0.62, 1.0, smoothstep(0.0, 0.35, vFoot)) * mix(0.62, 1.0, smoothstep(-0.01, 0.12, vAbove)) * mix(0.45, 1.0, m.a) * (1.0 - 0.5 * sunk), 0.006)); g1 = vec4(tr_fold(N), lit_, 0.0);
  g2 = vec4((sign(vMoved) * sqrt(min(abs(vMoved) / 6.0, 1.0)) * 22.0 + 22.0) / 255.0, 0.0, 1.0);
}`;
  /* the moss round a stem's foot, as stems (see SK.GLSL_PELT) */
  const FS_PELT = `
${SK.GLSL_FRAME}
${OCT}
uniform float uShell; uniform vec3 uBarkTint;
${SK.GLSL_MOVED_FS}
in vec3 vRoot; in vec3 vPos; in vec3 vNormal; in float vAo; in float vFoot;
float bk_h(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float bk_n(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(bk_h(i), bk_h(i + vec3(1,0,0)), f.x), mix(bk_h(i + vec3(0,1,0)), bk_h(i + vec3(1,1,0)), f.x), f.y), mix(mix(bk_h(i + vec3(0,0,1)), bk_h(i + vec3(1,0,1)), f.x), mix(bk_h(i + vec3(0,1,1)), bk_h(i + vec3(1,1,1)), f.x), f.y), f.z); }
${SK.GLSL_PELT}
layout(location = 0) out vec4 g0; layout(location = 1) out vec4 g1; layout(location = 2) out vec4 g2;
void main(){
  float dist = distance(uCamPos, vRoot); if (dist > 9.0 || vFoot > 3.4 || vFoot < 0.01) discard; vec3 Ng = normalize(vNormal);
  float patchy = bk_n(vRoot * 2.7) * 0.6 + bk_n(vRoot * 9.0) * 0.4;
  float damp = smoothstep(0.5, 0.78, -Ng.z * 0.22 + max(Ng.y, 0.0) * 0.35 + patchy * 0.78 + 0.5 * exp(-max(vFoot, 0.0) * 1.5)) * (1.0 - smoothstep(0.7, 3.2, vFoot + patchy));
  float tall = damp * (0.3 + 0.9 * smoothstep(0.35, 0.7, bk_n(vRoot * 7.0 + 4.0))) * (1.0 - smoothstep(6.0, 9.0, dist)); if (tall < uShell * 0.8) discard;
  float id; if (!pelt(vRoot, 340.0, tall, uShell, 0.64, 0.36, length(fwidth(vRoot)), id)) discard;
  vec3 c = mix(vec3(0.034, 0.048, 0.012), vec3(0.082, 0.090, 0.025), smoothstep(0.3, 0.9, patchy * 0.6 + id * 0.4)) * mix(0.35, 1.15, smoothstep(0.0, 0.9, uShell / max(tall, 0.2)));
  g0 = vec4(sqrt(c), max((0.35 + 0.65 * vAo) * mix(0.38, 1.0, smoothstep(0.0, 0.40, vFoot)) * mix(0.35, 1.0, uShell / max(tall, 0.2)), 0.006)); g1 = vec4(tr_fold(normalize(Ng + (h33(floor(vRoot * 360.0)) - 0.5) * 0.9 + vec3(0.0, 0.2, 0.0))), 1.0, 0.0);
  g2 = vec4((sign(vMoved) * sqrt(min(abs(vMoved) / 6.0, 1.0)) * 22.0 + 22.0) / 255.0, 0.0, 1.0);
}`;
  /* for the sun: leaves as they are, no dice, nothing left out, the same from frame to frame */
  const FS_SUN = `
${LEAF}
in vec3 vPos;
${SK.GLSL_GAPS}
void main(){
  if (vLeaf > 0.5) {
    /* A shaft in the forest thins the canopy. Retain some actual twigs in
       the shadow map, chosen by their stable card ID, even within the shaft. */
    float lod = max(tr_lod(), 0.0);
    float coverage = texture(uTreeC, tr_at()).a * tr_keep(lod);
    if (coverage < 0.45 || (vOwn > 0.18 && sk_gapAt(vPos))) discard;
  }
}`;

  /* ---------- light: one function for every level ---------- */

  /* (worked out in src/core/07b-evaluate.js, with everything else that is lit) */
  /* One program for bark, near leaf and far crown took as long at every point as the dearest of the three. So the points are sorted first: each gets a depth that says which program is its own, and the
     card leaves out all others before the program begins. The depths are halves and quarters, which a float holds exactly, so they can be asked for with EQUAL; and as one program sorts for all, no point
     on a border is lit twice or not at all */
  const PART_AT = [0, 0.125, 0.25, 0.5, 0.75];
  const FS_SORT = `
${SK.GLSL_FRAME}
uniform mediump sampler2D uG0, uG1, uG2; uniform highp sampler2D uGZ; uniform mat4 uBack; uniform vec2 uEdges; ${SK.GLSL_SPOT}
out vec4 outColor;
void main(){
  ivec2 p = sk_spot(); outColor = vec4(0.0); gl_FragDepth = 1.0; if (texelFetch(uG0, p, 0).a <= 0.0 || texelFetch(uG2, p, 0).a < 0.99) return;      /* only trees write a one there */
  if (floor(texelFetch(uG1, p, 0).w * 255.0 + 0.5) < 64.0) { gl_FragDepth = ${PART_AT[1]}; return; }
  vec4 w = uBack * vec4(((vec2(p) + 0.5) / vec2(textureSize(uGZ, 0))) * 2.0 - 1.0, texelFetch(uGZ, p, 0).r * 2.0 - 1.0, 1.0); float d = distance(uCamPos, w.xyz / w.w);
  gl_FragDepth = d < uEdges.x ? ${PART_AT[2]} : d < uEdges.y ? ${PART_AT[3]} : ${PART_AT[4]};
}`;
  /* part: see CROWN_PART in 07b; 0, all in one, is only for comparing (?perf=wholeCrowns) */
  const FS_LIGHT = (part) => `
${SK.GLSL_FRAME}
${SK.GLSL_LIGHTING}
${OCT}
#define ONLY_CROWNS
#define CROWN_PART ${part}
${SK.GLSL_EVALUATE}
uniform mediump sampler2D uG0, uG1, uG2; uniform highp sampler2D uGZ; uniform mat4 uBack; ${SK.GLSL_SPOT}
out vec4 outColor;
void main(){
  ivec2 p = sk_spot(); vec4 a = texelFetch(uG0, p, 0); float z = texelFetch(uGZ, p, 0).r; sk_dry = uLoom.x > 1;
  vec4 w = uBack * vec4(((vec2(p) + 0.5) / vec2(textureSize(uGZ, 0))) * 2.0 - 1.0, z * 2.0 - 1.0, 1.0); vec3 P = w.xyz / w.w, across_ = dFdx(P), upward_ = dFdy(P);${part ? '' : ' if (a.a <= 0.0 || texelFetch(uG2, p, 0).a < 0.99) discard;'}
  vec4 b = texelFetch(uG1, p, 0), c = texelFetch(uG2, p, 0); vec3 V = normalize(uCamPos - P), N = tr_open(b.xy), albedo = a.rgb * a.rgb, lit;
  float code = floor(b.w * 255.0 + 0.5), kind = floor(code / 64.0), own = (code - kind * 64.0) / 63.0;
  SKMatter m; m.s.metal = 0.0; m.s.thin = 0.0; m.s.P = P; m.s.N = m.s.Ng = N; m.s.albedo = albedo; m.s.rough = 0.9; m.s.ao = a.a; m.dist = distance(uCamPos, P); m.alike = vec2(0.0); m.near_ = false; m.own = b.z;
#if CROWN_PART == 1
  sk_stem = 1.0 - step(0.5, kind);
#else
  if (kind > 2.5) { m.kind = 22; m.needle = step(0.5, own); } else if (kind > 0.5) { m.kind = 20; m.needle = kind - 1.0; }
  else
#endif
  { m.kind = 21; m.needle = 0.0;
    /* the trunk's own round, not the furrows of its bark: asked by furrow, the shadow map answers in stripes */
    vec3 f = cross(across_, upward_); f *= sign(dot(f, V)) / max(length(f), 1e-9); if (max(length(across_), length(upward_)) < 0.02 + 0.004 * m.dist && dot(f, N) > 0.35) m.s.Ng = f; }
  lit = evaluateLighting(m);
  vec2 q = floor(c.xy * 255.0 + 0.5);
  outColor = vec4(lit, uLoom.x > 1 ? clamp(sk_sunSeen, 0.0, 1.0) : 2.0 + q.x * 45.0 + q.y);
}`;

  /* ---------- taking the pictures ---------- */

  const FS_TAKE = `
${LEAF}
uniform mediump sampler2DArray uTreeS; uniform sampler2DArray uAlbedo; uniform vec3 uBarkTint; uniform float uBarkLayer;
uniform float uNeedle; in vec3 vPos; in vec3 vNormal; in vec3 vColor; in float vAo; in float vPull; uniform vec3 uMid; uniform vec4 uClump;      /* a clump's size, how strong; the small ones' size */
/* Leaves gather in rounds at the ends of boughs, and those in smaller rounds at the ends of twigs: lit on
   top and to the sun, with dark between. Near by every leaf says so itself; halved into a small picture
   leaves wash to one flat green, and only the rounds are left to see. xyz: away from the round's middle; w: 1 on it, 0 in the gap */
vec3 h3(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
vec4 clump(vec3 p){ vec3 c = floor(p), b = vec3(0.0); float d1 = 9.0, d2 = 9.0; for (int i = 0; i < 27; i++) { vec3 o = c + vec3(i % 3, (i / 3) % 3, i / 9) - 1.0, v = p - o - 0.15 - 0.7 * h3(o); float d = dot(v, v); if (d < d1) { d2 = d1; d1 = d; b = v; } else d2 = min(d2, d); } return vec4(b, smoothstep(0.0, 0.42, sqrt(d2) - sqrt(d1))); }
layout(location = 0) out vec4 outC; layout(location = 1) out vec4 outN; layout(location = 2) out vec4 outD;
void main(){
  bool leaf = vLeaf > 0.5; vec3 N = normalize(vNormal), c; float ao = vAo;
  if (leaf) {
    /* where the sky is open all round the arrow has no say: there the slope is the crown's own, round and calm */
    N = normalize(N * vPull * 1.6 + normalize((vPos - uMid) * vec3(1.0, 0.75, 1.0) + vec3(0.0, 0.01, 0.0)) * 0.6);
    vec3 at = tr_at(); vec4 t = texture(uTreeC, at); float lod = tr_lod();
    if (t.a * mix(tr_keep(lod), 1.0, smoothstep(0.5, 2.0, lod)) < mix(0.45, 0.08 + 0.84 * tr_dice(vUv * 1024.0, lod, vOwn), smoothstep(0.5, 2.0, lod))) discard;
    vec4 m = texture(uTreeS, at); c = t.rgb * vColor * mix(0.62, 1.42, m.a) * mix(0.3, 1.06, m.b) * mix(mix(0.74, 1.30, vOwn), mix(0.5, 1.75, vOwn), uNeedle);
    /* what makes a crown crisp from afar is leaf against gap. The slope and the shade are kept at half the fineness, so that contrast is laid
       into the colour itself, which has every point */
    c *= mix(0.46, 1.22, smoothstep(0.12, 0.8, vAo)) * (0.80 + 0.36 * abs(normalize(cross(dFdx(vPos), dFdy(vPos)) + 1e-12).y));
  } else { c = texture(uAlbedo, vec3(vUv, uBarkLayer)).rgb * (uBarkTint.r > 3.0 ? vec3(1.6) : uBarkTint) * vColor; if (uBarkTint.r < 3.0) c = c * 1.12 + vec3(0.021, 0.018, 0.014); ao *= 0.6; }
  if (leaf && uClump.y > 0.0) {
    vec3 q = vPos + 0.35 * sin(vPos.yzx * 1.7 / uClump.x + 1.3) * uClump.x; vec4 a = clump(q / uClump.x), b = clump(q / uClump.z + 17.0), e = clump(q / (uClump.z * 0.42) + 5.0);
    float k = uClump.y, out_ = smoothstep(0.25, 1.0, length((vPos - uMid) / uClump.w * vec3(1.0, 0.85, 1.0)));
    /* leaf by leaf the shade runs in level bands, one under every bough: from afar it is the round crown, bright
       without and dark within, and its clumps */
    ao = mix(ao, (0.56 + 0.62 * out_) * (0.86 + 0.14 * N.y), (k > 0.4 ? 0.5 : 0.1));
    N = normalize(N + (a.xyz * 1.7 + b.xyz * 1.6 + e.xyz * 0.45) * k); ao *= mix(1.0, mix(0.56, 1.18, a.w) * mix(0.54, 1.22, b.w) * mix(0.8, 1.12, e.w), k); c *= mix(1.0, mix(0.9, 1.06, a.w) * mix(0.86, 1.08, b.w) * mix(0.84, 1.12, e.w), k);
  }
  outC = vec4(sqrt(c), 1.0); outN = vec4(N * 0.5 + 0.5, 1.0); outD = vec4(gl_FragCoord.z, clamp(ao * 0.8, 0.0, 1.0), 0.0, 1.0);
}`;
  const FS_HALVE = `
uniform sampler2D uC, uN, uD; uniform int uOf;
layout(location = 0) out vec4 outC; layout(location = 1) out vec4 outN; layout(location = 2) out vec4 outD;
void main(){ ivec2 p = ivec2(gl_FragCoord.xy) * uOf; vec4 c = vec4(0.0), n = c, d = c; for (int i = 0; i < uOf * uOf; i++) { ivec2 q = p + ivec2(i % uOf, i / uOf); c += texelFetch(uC, q, 0); n += texelFetch(uN, q, 0); d += texelFetch(uD, q, 0); } float k = 1.0 / float(uOf * uOf); outC = c * k; outN = n * k; outD = d * k; }`;
  /* what is empty takes the colour, slope and depth of the leaves nearest to it, so that no rim darkens */
  const FILL = `
vec4 fill(sampler2D t, ivec2 p, int lod){ vec4 c = texelFetch(t, p, lod); vec2 uv = (vec2(p) + 0.5) / vec2(textureSize(t, lod)); for (int l = lod + 1; c.a < 0.02 && l < 8; l++) c = textureLod(t, uv, float(l)); return c.a > 0.0 ? c / c.a : vec4(0.5); }`;
  const VIEW = `
mat3 basis(vec3 d){ vec3 r = abs(d.y) > 0.999 ? vec3(1.0, 0.0, 0.0) : normalize(cross(vec3(0.0, 1.0, 0.0), d)); return mat3(r, cross(d, r), d); }
vec3 ringOf(float e){ return e < 0.36 ? vec3(0.0, 8.0, 0.11) : e < 0.86 ? vec3(8.0, 5.0, 0.60) : vec3(13.0, 3.0, 1.12); }      /* first picture, how many, how high it looks down */
vec3 sideOf(vec2 id){ float n = id.x + id.y * ${GRID}.0; vec3 r = n < 7.5 ? ringOf(0.0) : n < 12.5 ? ringOf(0.6) : ringOf(1.2); float a = (n - r.x) / r.y * 6.2831853; return vec3(cos(a) * cos(r.z), sin(r.z), sin(a) * cos(r.z)); }`;
  /* nearly everything is looked at from the ground: there it needs its points. From high above three pictures are plenty */
  const sideOf = (n) => { const [first, many, e] = n < 8 ? [0, 8, 0.11] : n < 13 ? [8, 5, 0.60] : [13, 3, 1.12], a = (n - first) / many * 2 * Math.PI; return [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)]; };
  const FS_SLOPE = `
uniform sampler2D uN, uD;
${OCT}
${FILL}
${VIEW}
uniform float uTile, uNeedled;
out vec4 outS;
/* mean depth and mean shade round a spot, leaves only */
vec2 round_(vec2 uv, float l){ vec4 c = textureLod(uD, uv, l); return c.xy / max(c.a, 0.04); }
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy); vec2 size = vec2(textureSize(uD, 1)), uv = (vec2(p) + 0.5) / size, id = floor(uv * ${GRID}.0), lo = (id + 4.0 / uTile) / ${GRID}.0, hi = (id + 1.0 - 4.0 / uTile) / ${GRID}.0;
  vec3 n = fill(uN, p, 1).xyz * 2.0 - 1.0; vec2 d = fill(uD, p, 1).xy;
  /* A crown from afar is read by its clumps: each a round of leaves, lit on one side, with a dark gap behind it.
     They come from how deep the leaves lie: the slope of that, smoothed, and what stands out of its surroundings.
     The shade worked out leaf by leaf runs in level bands, one under every bough; here it is spread out round about */
  float L = log2(uTile) - 5.4, broad = 1.0 - 0.6 * uNeedled; vec2 k = vec2(exp2(L) * 0.75) / (uTile * ${GRID}.0), a = round_(clamp(uv, lo, hi), L), b = round_(clamp(uv, lo, hi), L + 1.4);
  float gx = round_(clamp(uv + vec2(k.x, 0.0), lo, hi), L).x - round_(clamp(uv - vec2(k.x, 0.0), lo, hi), L).x, gy = round_(clamp(uv + vec2(0.0, k.y), lo, hi), L).x - round_(clamp(uv - vec2(0.0, k.y), lo, hi), L).x;
  vec2 g = vec2(gx, gy) / (2.0 * k.x * ${GRID}.0); g *= 0.9 / (1.0 + 0.35 * length(g));
  vec3 clump = basis(sideOf(id)) * normalize(vec3(g, 0.8)); n = normalize(normalize(n + vec3(0.0, 1e-3, 0.0)) * 0.8 + clump * 0.45 * broad);
  float out_ = (a.x - d.x) * 7.0 + (b.x - a.x) * 9.0, ao = d.y * 1.25 * clamp(1.0 + out_ * (0.4 + 0.2 * uNeedled), 0.3, 1.5);
  outS = vec4(tr_fold(n), d.x, clamp(ao, 0.0, 1.0));
}`;
  /* BC3, worked out by the graphics card itself: a quarter of the memory */
  const FS_PACK = `
uniform sampler2D uC; uniform int uLod;
${FILL}
out highp uvec4 outB;
uint c565(vec3 c){ uvec3 q = uvec3(clamp(c, 0.0, 1.0) * vec3(31.0, 63.0, 31.0) + 0.5); return q.r << 11u | q.g << 5u | q.b; }
vec3 e565(uint q){ return vec3(float(q >> 11u), float(q >> 5u & 63u), float(q & 31u)) / vec3(31.0, 63.0, 31.0); }
void main(){
  ivec2 at = ivec2(gl_FragCoord.xy) * 4; vec4 t[16]; vec3 lo = vec3(1.0), hi = vec3(0.0); float a0 = 0.0, a1 = 1.0;
  for (int i = 0; i < 16; i++) { ivec2 p = at + ivec2(i & 3, i >> 2); float a = texelFetch(uC, p, uLod).a; t[i] = vec4(fill(uC, p, uLod).rgb, a); lo = min(lo, t[i].rgb); hi = max(hi, t[i].rgb); a0 = max(a0, a); a1 = min(a1, a); }
  vec3 inset = (hi - lo) / 16.0; uint q0 = c565(hi - inset), q1 = c565(lo + inset); if (q0 < q1) { uint s = q0; q0 = q1; q1 = s; } if (q0 == q1) { if (q1 > 0u) q1--; else q0++; }
  vec3 e0 = e565(q0), e1 = e565(q1), d = e0 - e1; float dd = max(dot(d, d), 1e-6); uint bits = 0u;
  for (int i = 0; i < 16; i++) { float f = clamp(dot(t[i].rgb - e1, d) / dd, 0.0, 1.0); int k = int(f * 3.0 + 0.5); bits |= (k == 3 ? 0u : k == 0 ? 1u : k == 2 ? 2u : 3u) << uint(i * 2); }
  uint A0 = uint(a0 * 255.0 + 0.5), A1 = uint(a1 * 255.0 + 0.5); if (A0 == A1) { if (A1 > 0u) A1--; else A0++; } uint w0 = A0 | A1 << 8u, w1 = 0u; float A = float(A0) / 255.0, D = float(A0 - A1) / 255.0;
  for (int i = 0; i < 16; i++) { int k = int(clamp((A - t[i].a) / D, 0.0, 1.0) * 7.0 + 0.5); uint v = k == 0 ? 0u : k == 7 ? 1u : uint(k + 1); int b = 16 + i * 3; if (b < 32) { w0 |= v << uint(b); if (b > 29) w1 |= v >> uint(32 - b); } else w1 |= v << uint(b - 32); }
  outB = uvec4(w0, w1, q0 | q1 << 16u, bits);
}`;

  /* ---------- a tree as one card ---------- */

  const VS_CARD = `
layout(location = 0) in vec2 aQuad;
layout(location = 5) in vec4 iA;
layout(location = 6) in vec4 iB;
layout(location = 7) in vec4 iC;
uniform mat4 uViewProj;
uniform vec3 uCamPos, uFlat;             /* uFlat: the one direction everything is seen from (the sun's maps); 0: from the eye */
uniform vec4 uBalls[${MAX}], uWide[${MAX}], uEggs[${MAX}], uEggsAt[${MAX}], uBrickLos[${MAX}], uBrickSizes[${MAX}]; flat out vec4 vBrickLo; flat out vec3 vBrickSize;      /* the body of the crown (07b, tr_body): its size; its middle, and how light its leaves are painted */
           /* of every kind: middle and radius of its pictures; how far it reaches sideways and up, as shares of that; its layer; needles or not */
out vec3 vAt; out vec2 vFlat;
uniform mediump sampler2DArray uPicC; flat out float vEven;      /* what brings its kind to the one mean of the wood; asked once a tree */
flat out vec3 vEye, vMid; flat out vec4 vTurn; flat out float vExt; flat out vec3 vTint; flat out vec2 vFade; flat out float vOwn; flat out vec2 vPic, vReach; flat out vec4 vEgg, vEggAt; flat out float vPaint;
/* how it is turned, and in the length of the same arrow how much broader it stands than its own kind: a stout old one, a slim young one (25-forest, t.g) */
vec2 turn_; float stout_;
vec3 turn(vec3 v){ return vec3(turn_.x * v.x + turn_.y * v.z, v.y, -turn_.y * v.x + turn_.x * v.z); }
vec3 back(vec3 v){ return vec3(turn_.x * v.x - turn_.y * v.z, v.y, turn_.y * v.x + turn_.x * v.z); }
/* a bush follows the bank it stands on: how the ground falls under it, packed into one number (see lieOf) */
/* a tree is not plumb: it leaves the ground upright and leans more the higher it gets (forest, t.lean); the same number, above those of the bushes */
vec2 lean_(float code, float y){ if (code < 1681.5) return vec2(0.0); y = max(y, 0.0); return (vec2(mod(code - 1682.0, 29.0), floor((code - 1682.0) / 29.0)) - 14.0) * 0.006 * (y - 3.0 * (1.0 - exp(-y / 3.0))); }
vec2 lie_(float code){ return code < 0.5 || code > 1681.5 ? vec2(0.0) : (vec2(mod(code - 1.0, 41.0), floor((code - 1.0) / 41.0)) - 20.0) * 0.04; }
${VIEW}
void main(){
  stout_ = length(iB.xy); turn_ = iB.xy / stout_; vec3 wide_ = vec3(stout_, 1.0, stout_);
  int v = int(floor(iC.w)); vec4 ball = uBalls[v], wide = uWide[v];
  float size_ = mod(iA.w, 4.0); float code_ = floor(iA.w / 4.0); vec2 on_ = lie_(code_);
  vMid = turn(ball.xyz * size_ * wide_) + iA.xyz; vec2 lean_m = lean_(code_, vMid.y - iA.y); vMid.xz += lean_m; vExt = ball.w * size_; vPic = wide.zw; vReach = wide.xy; vEgg = uEggs[v]; vBrickLo = uBrickLos[v]; vBrickSize = uBrickSizes[v].xyz; vEggAt = vec4(ball.xyz - uEggsAt[v].xyz, ball.w);
  bool fl = dot(uFlat, uFlat) > 0.5; vec3 to = fl ? uFlat : uCamPos - vMid; float d2 = dot(to, to);
  vEye = back(normalize((fl ? uFlat : to) / wide_));
  float zoom = fl ? 1.0 : inversesqrt(max(0.5, 1.0 - vExt * vExt / d2)), up = clamp(abs(vEye.y), 0.0, 1.0);
  /* the card is cut to the tree: every pixel of empty air beside it costs as much as one full of leaves */
  vec2 trim = min(vec2(1.0), vec2(wide.x, wide.y * sqrt(1.0 - up * up) + wide.x * up) * 1.04 + 0.01);
  vFlat = aQuad * trim * zoom; vAt = basis(vEye) * vec3(vFlat, 0.0); vFlat *= vExt;
  vTurn = vec4(turn_, stout_, 0.0); vTint = iC.rgb; vFade = iB.zw; vOwn = fract(iC.w);
  { float mean_ = 0.0; for (int i = 0; i < 4; i++) { vec3 c = textureLod(uPicC, vec3((vec2(float(i), 1.0) + 0.5) / ${GRID}.0, vPic.x), 6.0).rgb; mean_ += 0.25 * dot(c * c, vec3(0.3, 0.6, 0.1)); } vPaint = uEggsAt[v].w; vEven = vPaint / max(mean_, 1e-3); }
  vec3 stands_ = vMid + turn(vAt) * wide_ * vExt; stands_.y += dot(on_, stands_.xz - iA.xz); stands_.xz += lean_(code_, stands_.y - iA.y) - lean_m; gl_Position = uViewProj * vec4(stands_, 1.0);
#ifdef FRONT
  /* each point of the crown says for itself how far off it is, so the card could not know before the end of the work that another crown stands in front of it, and every hidden tree was worked out whole. The card is said to lie where
     the crown is nearest to the eye; no point of it is nearer (depth_greater), and what is hidden even there is passed over at once. Where it stands on the screen does not change */
  if (!fl) { vec4 front_ = uViewProj * vec4(stands_ + normalize(uCamPos - stands_) * vExt * max(stout_, 1.0) * 1.25, 1.0); if (front_.w > 0.1) gl_Position.z = min(gl_Position.z, front_.z / front_.w * gl_Position.w); }
  vScreen = gl_Position.xyw;
#endif
}`;
  const CARD = `
uniform mediump sampler2DArray uPicC, uPicS; uniform vec3 uFlat; uniform float uTile;
in vec3 vAt; in vec2 vFlat;
flat in vec3 vEye, vMid; flat in vec4 vTurn; flat in float vExt, vEven; flat in vec3 vTint; flat in float vOwn; flat in vec2 vPic, vReach; flat in vec4 vEgg, vEggAt; flat in float vPaint;
${OCT}
${VIEW}
${CHANCE}
float tr_raw = 0.0;      /* the shade as the picture holds it, with nothing drawn out of it */
float tr_calm = 0.0;      /* 0: leaves, 1: the crown as one soft body (set by who draws) */
vec3 turn(vec3 v){ return vec3(vTurn.x * v.x + vTurn.y * v.z, v.y, -vTurn.y * v.x + vTurn.x * v.z); }
vec3 back(vec3 v){ return vec3(vTurn.x * v.x - vTurn.y * v.z, v.y, vTurn.y * v.x + vTurn.x * v.z); }
vec2 coord(vec2 id, vec2 xy){ return (id + clamp(xy * 0.5 + 0.5, vec2(0.6 / uTile), vec2(1.0 - 0.6 / uTile))) / ${GRID}.0; }
/* Which of the three nearest pictures a tree shows. They are taken some way apart and do not lie
   over one another: mixed in one crown, by patches or by chance, they smear it sideways. So a tree shows
   one picture, whole and sharp, and each changes it at another moment, within a step or two */
vec2 whichOf(vec3 eye){
  float e = asin(clamp(normalize(eye).y, 0.0, 1.0)); vec3 r = ringOf(e + (fract(vOwn * 13.7) - 0.5) * 0.16);
  float n = r.x + mod(floor(atan(eye.z, eye.x) / 6.2831853 * r.y + 0.5 + (fract(vOwn * 31.3) - 0.5) * 0.3), r.y); return vec2(mod(n, ${GRID}.0), floor(n / ${GRID}.0));
}
/* what the eye meets there. rgb, and where */
bool look(vec3 ray, int steps, float edge, out vec3 colour, out vec4 s, out float deep){
  vec2 id = whichOf(vEye); mat3 f = transpose(basis(sideOf(id))); vec3 q = f * vAt, v = f * ray; float den = max(0.35, v.z);
  float px = length(fwidth(vAt)) * 0.5 / ${GRID}.0 * mix(0.46, 0.55, tr_calm); vec2 gx = vec2(px, 0.0), gy = vec2(0.0, px); vec2 xy = q.xy; float z = 0.0;
  /* the picture is bent to the eye by the round shape of the crown only: bent by the depth of every leaf, as it
     was, the crown is torn into streaks */
  float flat_ = log2(uTile) - 3.6; for (int i = 0; i < steps; i++) { z = 1.0 - 2.0 * textureLod(uPicS, vec3(coord(id, xy * 0.8), vPic.x), flat_).b; xy = q.xy + v.xy * ((z - q.z) / den) * 0.8; }
  vec3 at = vec3(coord(id, xy), vPic.x); vec4 c = textureGrad(uPicC, at, gx, gy); float lod = log2(max(px * uTile * ${GRID}.0, 1e-4));
  c.a *= 1.0 + 0.10 * clamp(lod - 1.0, 0.0, 4.0) * tr_calm;
  if (c.a < (edge)) return false;
  s = textureGrad(uPicS, at, gx, gy); tr_raw = s.a;
  /* halving a picture four times washes the leaves together: what each spot differs from its surroundings
     by is doubled, in colour and in shade, so a crown keeps its grain of leaf and gap */
  vec3 soft = textureLod(uPicC, at, max(lod, 0.0) + 2.5).rgb; colour = clamp(c.rgb + (c.rgb - soft) * mix(1.0, 0.45, smoothstep(0.0, 1.5, lod)), 0.30 * c.rgb, vec3(1.0)); s.a = clamp(s.a + (s.a - textureLod(uPicS, at, max(lod, 0.0) + 2.0).a) * 0.6, s.a * 0.2, 1.0);
    /* leaf against gap, as fine as the picture has it, goes into how much light the spot gets, of sun and sky alike: that grain is what tells a crown from a cushion */
  { vec3 lw = vec3(0.3, 0.6, 0.1); float g_ = clamp(dot(c.rgb, lw) / max(dot(soft, lw), 0.02), 0.55, 1.6); s.a = clamp(s.a * pow(g_, mix(4.0, 2.6, tr_calm)), 0.02, 1.0); }
  deep = clamp((1.0 - 2.0 * s.b - q.z) / den, -1.0, 1.0); return true;
}`;
  const FS_CARD = (far, early) => `${early ? '#extension GL_EXT_conservative_depth : require\nlayout(depth_greater) out highp float gl_FragDepth;\n' : ''}
${SK.GLSL_DESK}
${RIND}
${SK.GLSL_FRAME}
uniform vec3 uSunAt; uniform float uOuter;      /* 1: looked at from open land */
${FADE}
${CARD}
${SK.GLSL_CROWN_BODY}
${SK.GLSL_CROWN_BRICKS}
flat in vec4 vBrickLo; flat in vec3 vBrickSize;
layout(location = 0) out vec4 g0; layout(location = 1) out vec4 g1; layout(location = 2) out vec4 g2;
float sprigs(vec2 q){ vec2 i_ = floor(q), f_ = q - i_; f_ = f_ * f_ * (3.0 - 2.0 * f_); vec4 h_ = fract(sin(vec4(dot(i_, vec2(127.1, 311.7)), dot(i_ + vec2(1, 0), vec2(127.1, 311.7)), dot(i_ + vec2(0, 1), vec2(127.1, 311.7)), dot(i_ + vec2(1, 1), vec2(127.1, 311.7)))) * 43758.5453); return (mix(mix(h_.x, h_.y, f_.x), mix(h_.z, h_.w, f_.x), f_.y) - 0.5) * 2.0; }
void main(){
  ${far ? '' : 'if (sk_notMine(vFade)) discard;'}
  vec3 wide_ = vec3(vTurn.z, 1.0, vTurn.z), ray = normalize(back((uCamPos - vMid) / wide_) / vExt - vAt), c; vec4 s; float deep;
  /* leaf or gap is decided anew with every picture about one and the same line: laid over one another they give an edge that is smooth and
     still sharp. Dice tied to the leaf, as they were, stood there as square dots for good */
  float line_ = 0.37 + mix(0.14, 0.42, smoothstep(60.0, 200.0, distance(uCamPos, vMid))) * (fract(52.9829189 * fract(dot(gl_FragCoord.xy + uGrain, vec2(0.06711056, 0.00583715)))) - 0.5);
  float vol_ = smoothstep(30.0, 80.0, distance(uCamPos, vMid)); tr_calm = vol_;
  if (!look(ray, 0, line_, c, s, deep)) discard;
  vec3 n = tr_open(s.rg), at3 = vAt + ray * deep;${far ? '' : ' vec4 clip = uViewProj * vec4(vMid + turn(at3) * wide_ * vExt, 1.0); gl_FragDepth = clamp(0.5 + 0.5 * clip.z / clip.w, 0.0, 1.0);'}
  /* and where a point of the picture is broader than one of the screen the clusters of leaves are drawn on, each a little lighter or darker: else a tree a hundred steps off is a soft smear beside the sharp one before it */
  float leaf_ = 1.0; { float px_ = length(fwidth(vFlat)) * 0.7; for (int i = 0; i < 2; i++) { float cell_ = i == 0 ? 0.46 : 0.19, on_ = 1.0 - smoothstep(0.35, 0.95, px_ / cell_); if (on_ <= 0.0) continue; vec2 q_ = vFlat / cell_ + vOwn * 57.0, i_ = floor(q_), f_ = q_ - i_; f_ = f_ * f_ * (3.0 - 2.0 * f_);
    vec4 h_ = fract(sin(vec4(dot(i_, vec2(127.1, 311.7)), dot(i_ + vec2(1, 0), vec2(127.1, 311.7)), dot(i_ + vec2(0, 1), vec2(127.1, 311.7)), dot(i_ + vec2(1, 1), vec2(127.1, 311.7)))) * 43758.5453); leaf_ *= 1.0 + (mix(mix(h_.x, h_.y, f_.x), mix(h_.z, h_.w, f_.x), f_.y) - 0.5) * on_ * (i == 0 ? 0.9 : 0.8); } }
  /* FROM OPEN LAND A CROWN IS WHAT ITS MESH IS. Laid beside the meshes at the same distance (K S1, 17 December) the pictures had the right mean and everything else wrong: their shade runs in level bands, one under every bough,
     and drawn out as it was it made a wood of stacked cushions, hard and cut out. A mesh from there has next to none of that: the broad light of its cells (06f), and over it sprig against sprig, as fine as the screen can show.
     So here too: sprigs fast to the tree, never finer than a sprig nor than a point of the screen, some standing out and some lying deeper in the crown */
  float far_ = length(fwidth(vFlat)), sprig_ = 0.0; if (uOuter > 0.0) { float m_ = log2(max(far_ * 1.1, 0.15)), e_ = floor(m_), b_ = m_ - e_; vec2 q_ = vFlat + vOwn * 57.0; sprig_ = mix(sprigs(q_ * exp2(-e_)), sprigs(q_ * exp2(-e_ - 1.0) + 7.3), b_) / sqrt(1.0 - 2.0 * b_ * (1.0 - b_)) * mix(0.35, 1.0, smoothstep(0.03, 0.13, far_)) * mix(1.0, 0.6, vPic.y); }
  /* a bough seen between the leaves is dark wood: painted in the colour of leaves, as it was, it stood in the crown like a pale skeleton */
  float wood_ = smoothstep(0.94, 1.06, c.r / max(c.g, 1e-3)) * vol_ * (1.0 - vPic.y);
  /* the stem below the crown is wood and nothing else: bark has nearly as much blue in it as green, a leaf has half. It is lit as a stem is, in its own colour, with none of a leaf's green glow */
  bool stem_ = vPic.y < 0.5 ? c.b > 0.80 * c.g : c.r > 0.97 * c.g && (uOuter < 0.5 || length(at3.xz) < 0.10); if (stem_) { float l_ = dot(c, vec3(0.3, 0.6, 0.1)); c = vec3(1.07, 1.0, 0.90) * clamp(l_ * mix(1.0, 0.78, uOuter * vol_), mix(0.16, 0.12, uOuter * vol_), mix(0.46, 0.33, uOuter * vol_)) * mix(1.0, sqrt(tr_rind(fract(vOwn / 1.01 * 17.31))), K_barkOwn); }
  /* The picture was taken with the shade of leaf on leaf laid into its colour, for that has every point and the shade but half of them. Here the two are parted again: the paint is that of the leaves the meshes wear, one
     lightness for a whole kind with a faint grain, and all light and dark goes to how the spot lies. Left in the paint as well it was counted twice, and a tree grew half as light again the moment its picture took over */
  else { vec3 w_ = vec3(0.3, 0.6, 0.1); c *= c; float l_ = max(dot(c, w_), 1e-4), rel_ = clamp(l_ * vEven / max(vPaint, 1e-4), 0.2, 3.0); float out_ = 0.0; c *= vPaint / l_ * pow(rel_, mix(0.25, 0.95, min(out_, 1.0))) * mix(1.0, pow(leaf_, 1.2), out_) * (1.0 + 0.25 * sprig_ * uOuter * vol_) * mix(1.0, mix(0.45, 0.8, uOuter), wood_); c = sqrt(c); }
  vec3 nb_; float open_, own_, ao_ = clamp(s.a * leaf_, 0.0, 1.0); if (uOuter > 0.0) { float k_ = uOuter * vol_; ao_ = mix(ao_, clamp(mix(K_outOpen, tr_raw, K_outLeaf * (1.0 - 0.6 * smoothstep(0.05, 0.16, far_))) * (1.0 + K_outSprig * sprig_), 0.0, 1.0), k_); at3 -= ray * max(0.0, 0.5 + 0.5 * sprig_) * 0.15 * k_; } tr_body(at3 * vEggAt.w + vEggAt.xyz, back(uSunAt) / wide_, vEgg, ao_, nb_, open_, own_); if (uBrickOn > 0.5) tr_bricks(at3 * vEggAt.w + vEggAt.xyz, back(uSunAt), vBrickLo, vBrickSize, ao_, open_, own_);
  own_ = mix(pow(own_, 0.55), own_ * 0.92, vol_); open_ = min(open_ * 1.10, 1.0); own_ += (1.0 - own_) * 0.20 * vol_ * smoothstep(5.6, 3.2, vEgg.w) * max(dot(normalize(uSunAt), normalize(vMid - uCamPos)), 0.0);      /* through a thin bush the eye, looking into the sun, sees the lit leaves of its far side as well; the picture has shut those gaps */ n = normalize(mix(n, nb_, mix(0.6, 0.85, uOuter) * vol_)); open_ *= mix(1.0, mix(0.55, 0.85, uOuter), wood_);
  g0 = vec4(stem_ ? c : c * sqrt(vTint), max(mix(s.a, open_, vol_), 0.006)); g1 = vec4(tr_fold(normalize(turn(n))), stem_ ? mix(1.0, own_, uOuter) : own_, (stem_ ? 0.0 : floor(vPic.y + 1.5) * 64.0 + 40.0) / 255.0);      /* a leaf is a leaf, on a picture as on a twig: one code, one light */ g2 = vec4((stem_ ? 21.0 : 22.0) / 255.0, (stem_ ? 21.0 : 22.0) / 255.0, 0.0, 1.0);
}`;
  const FS_CARD_SUN = `
uniform mat4 uViewProj;
${CARD}
${SK.GLSL_GAPS}
void main(){ vec3 c; vec4 s; float deep; if (!look(vEye, 1, 0.5, c, s, deep)) discard; vec3 hit_ = vMid + turn(vAt + vEye * deep) * vec3(vTurn.z, 1.0, vTurn.z) * vExt; if (gp_h(floor(vFlat * 3.0) + vOwn) > 0.18 && sk_gapAt(hit_)) discard; vec4 clip = uViewProj * vec4(hit_, 1.0); gl_FragDepth = clamp(0.5 + 0.5 * clip.z / clip.w, 0.0, 1.0); }`;

  /* ---------- reading the file ---------- */

  /* reads assets/trees_hero4.bin: { trees: [{ name, height, radius, trunk, ... }], byName } */
  SK.loadTrees = async () => {
    const res = await fetch(SK.treesUrl || 'assets/trees_hero4.bin'); if (!res.ok) throw new Error('assets/trees_hero4.bin is missing');
    const buf = await res.arrayBuffer(), n = new DataView(buf).getUint32(0, true);
    const meta = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), base = 4 + n;
    const part = ([at, len]) => new Uint8Array(buf, base + at, len);
    const picture = (r) => createImageBitmap(new Blob([part(r)], { type: 'image/webp' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const textures = await Promise.all(meta.textures.map(async (t) => ({ c: await picture(t.c), s: await picture(t.s), cut: t.cut, far: t.far }))), kinds = meta.species.length;
    /* a tree that died standing is the wood of a living one and not one leaf: the same mesh, its leaves left out. Their names begin as that of the dead spruce does, so nobody counts on a crown there (25-forest, 06b) */
    for (const [of, name] of [['beech_x', 'snag_b'], ['oak_w', 'snag_o']]) { const t = meta.trees.find((q) => q.name === of); if (t) meta.trees.push(Object.assign({}, t, { name, levels: t.levels.map((l) => Object.assign({}, l, { i: [l.i[0], l.woodTris * 12] })) })); }
    const byName = {}; meta.trees.forEach((t, i) => { byName[t.name] = i; t.kind_ = kindOf(t); for (const l of t.levels) { l.vertices = part(l.v); l.indices = part(l.i); } });
    if (SK.treeFeetBegin) SK.treeFeetBegin(meta.trees);
    return { trees: meta.trees, textures, byName, kinds };
  };

  const plane = new Float32Array(24);
  const six = SK.m4.sixPlanes(), planesOf = (m) => { const f = SK.m4.planes(m, six); for (let i = 0; i < 6; i++) { const p = f[i]; for (let a = 0; a < 4; a++) plane[i * 4 + a] = p[a]; } };
  /* 0 outside, 1 cut by the edge, 2 wholly inside */
  const inView = (x, y, z, r) => { let k = 2; for (let i = 0; i < 24; i += 4) { const d = plane[i] * x + plane[i + 1] * y + plane[i + 2] * z + plane[i + 3]; if (d < -r) return 0; if (d < r) k = 1; } return k; };

  /* trees: { v (kind), x, y, z, s, yaw, phase, tint } */
  /* What is left between a picture and the mesh it stands for, measured kind by kind (tools/look/lodtest.py): how light its leaves are painted */
  const FIT = [[/^juniper/, 0.54], [/^hazel_c/, 1.32], [/^hazel/, 1.26], [/^oak_y/, 1.65], [/^elder/, 1.26], [/^rose/, 1.10], [/^thorn/, 1.55], [/^sallow/, 1.24], [/^cherry/, 1.10], [/^willow/, 0.84], [/^linden/, 0.88], [/^apple/, 0.92], [/^alder/, 0.94], [/^ash/, 0.96], [/^spruce/, 1.02], [/./, 1]];
  /* the light of the crowns takes the Direct3D compiler 38 s, and its text is known now: begun when the page starts and not when the wood is built, twenty-five seconds in, the first picture need not wait for it (01-gl, expect) */
  const LIGHTS = [1, 2, 3, 4].map((n) => [SK.GLSL_FULLSCREEN_VS, SK.GLSL_BARE(FS_LIGHT(n)), 'trees-light-' + ['bark', 'near', 'middle', 'far'][n - 1]]);
  if (SK.Program.expect) for (const q of LIGHTS) SK.Program.expect(...q);
  SK.treeRenderer = (ctx, lib, trees, beyond) => {
    const { gl, engine } = ctx, T = lib.trees, V = T.length, M = SK.m4, needled = (t) => (t.species === 4 || t.species === 5 ? 1 : 0);
    if (V > MAX) throw new Error('more kinds of tree than the shader has room for');
    const P = (vs, fs, name) => new SK.Program(gl, vs, fs, name), plain = 'layout(location = 0) in vec2 aQuad; void main(){ gl_Position = vec4(aQuad, 0.0, 1.0); }';
    const VSW = vsOf(true), barkP = P(VSW, FS_BARK.replace('/*SCANS*/', SK.GLSL_SCANS), 'trees-bark'), peltP = P(vsOf(true, true), FS_PELT, 'trees-moss'), sunBarkP = P(VSW, FS_SUN, 'trees-sun-bark'), sunP = P(VS, FS_SUN, 'trees-sun'), sortP = P(SK.GLSL_FULLSCREEN_VS, FS_SORT, 'trees-sort'), lightP = LIGHTS.map((q) => P(...q)), wholeOf = () => wholeP || (wholeP = P(SK.GLSL_FULLSCREEN_VS, FS_LIGHT(0), 'trees-light')); let wholeP = SK.PERF && SK.PERF.wholeCrowns ? P(SK.GLSL_FULLSCREEN_VS, FS_LIGHT(0), 'trees-light') : null;      /* made when a view of the laboratory first asks for it */
    /* leaves in two halves, the depth and then the paint; and the bark for where no bough can reach into a room. SK.perf('treeWhole'): in one, as before (made only when asked for) */
    const leafHalves = [P(VS, only_(FS_LEAF), 'trees-leaves-depth'), P(VS, sure_(FS_LEAF), 'trees-leaves-sure')], barkSure = P(VSW, sure_(FS_BARK.replace('/*SCANS*/', SK.GLSL_SCANS)), 'trees-bark-sure'); let leafP = null; const leafWhole = () => leafP || (leafP = P(VS, FS_LEAF, 'trees-leaves'));
    let cardOld = null; /* Direct3D takes no nearest depth from a program that reads where on the screen it is: told by the corners instead */
      cardNew = SK.earlyDepth ? P('#define FRONT\nout vec3 vScreen;\n' + VS_CARD, FS_CARD(false, true).replace(/gl_FragCoord/g, 'tr_frag').replace('highp float gl_FragDepth;\n', 'highp float gl_FragDepth;\nin vec3 vScreen; uniform vec2 uScreen; vec4 tr_frag = vec4(0.5);\n').replace('void main(){', 'void main(){ tr_frag.xy = floor((vScreen.xy / vScreen.z * 0.5 + 0.5) * uScreen) + 0.5;'), 'trees-far-early') : null, cardOf = () => cardNew && !SK.NOEARLY ? cardNew : cardOld || (cardOld = P(VS_CARD, FS_CARD(false), 'trees-far')), distantP = P(VS_CARD, FS_CARD(true), 'trees-distant'), cardSunP = P(VS_CARD, FS_CARD_SUN, 'trees-far-sun');
    const unit = (n, target, tex) => { gl.activeTexture(gl.TEXTURE0 + n); gl.bindTexture(target, tex); };
    const array = (key, srgb, size) => {
      const set = lib.textures, s = SK.pack.stack(gl, { size, layers: set.length, levels: 8, srgb, plain: !srgb /* the lie of every needle: packed it came out 28 to 32 dB, too coarse, and it is small */, aniso: SK.sown && SK.sown('sharp') ? 8 : 4 }); set.forEach((t, i) => s.put(i, t[key])); return s.finish();
    };
    const texC = array('c', true, 1024), texS = array('s', false, 1024);

    /* the feet of those kinds that grow here (25c-feet) */
    { const grown = new Set(trees.map((t) => t.v)); T.forEach((t, i) => { if (grown.has(i) && SK.treeFeet) SK.treeFeet(t); }); }
    const instances = gl.createBuffer();
    const hook = () => { for (let c = 0; c < 3; c++) { gl.enableVertexAttribArray(5 + c); gl.vertexAttribDivisor(5 + c, 1); } };
    for (const t of T) {
      /* the line of the stem, for what sits on it: its middle and its thickness, hand by hand up to seven metres */
      { const l = t.levels[0], d = new DataView(l.vertices.buffer, l.vertices.byteOffset, l.vertices.byteLength), B = []; for (let o = 0; o + 28 <= d.byteLength; o += 28) { const bits = d.getUint16(o + 6, true); if (bits >> 8 & 3) continue; const x = d.getInt16(o, true) * t.scale, y = d.getInt16(o + 2, true) * t.scale, z = d.getInt16(o + 4, true) * t.scale; if (y < 0.4 || y > 9 || Math.hypot(x, z) > t.trunk * 2.4 + 0.12 + y * 0.03) continue; const b = B[Math.floor(y / 0.35)] || (B[Math.floor(y / 0.35)] = [0, 0, 0, 0, 0, 0, 0]); b[0] += x; b[1] += y; b[2] += z; b[3]++; b[4] += x * x; b[5] += z * z; } t.stem = B.filter((b) => b && b[3] > 5).map((b) => { const n = b[3], x = b[0] / n, z = b[2] / n; return [b[1] / n, x, z, Math.sqrt(Math.max(b[4] / n - x * x + b[5] / n - z * z, 1e-4))]; }); }
      /* the body of its leaves and how light they are painted, read off the leaves themselves: so the mesh and the picture ask one and the same egg (07b, tr_body) */
      { const l = t.levels[0], d = new DataView(l.vertices.buffer, l.vertices.byteOffset, l.vertices.byteLength), X = [], Y = [], Z = []; let paint = 0; for (let o = 0; o + 28 <= d.byteLength; o += 28 * 12) { if (!(d.getUint16(o + 6, true) >> 8 & 1)) continue; X.push(d.getInt16(o, true) * t.scale); Y.push(d.getInt16(o + 2, true) * t.scale); Z.push(d.getInt16(o + 4, true) * t.scale); paint += (d.getUint8(o + 12) * 0.3 + d.getUint8(o + 13) * 0.6 + d.getUint8(o + 14) * 0.1) / 127.5; }
        const n = X.length, at = (a, k) => a.slice().sort((p, q) => p - q)[Math.min(n - 1, Math.floor(n * k))]; if (n > 20) { const cx = X.reduce((a, b) => a + b, 0) / n, cz = Z.reduce((a, b) => a + b, 0) / n, lo = at(Y, 0.03), hi = at(Y, 0.97); t.eggAt = [cx, (lo + hi) / 2, cz, paint / n * 0.0380 * SK.mix(1.04, 0.71, SK.smooth(2.2, 5.5, t.height)) * (FIT.find((f) => f[0].test(t.name)) || FIT[FIT.length - 1])[1]]; t.egg = [Math.max(0.2, at(X.map((x, i) => Math.hypot(x - cx, Z[i] - cz)), 0.93)), Math.max(0.2, (hi - lo) / 2 * 1.05), needled(t), needled(t) ? 7.0 : SK.mix(2.6, 7.5, SK.smooth(1.5, 12, t.height))]; } else { t.egg = [1, 1, 0, 3]; t.eggAt = [0, 1, 0, 0.05]; } }
      t.profile = SK.leafProfile(t); if (SK.crownBricks.wanted) SK.crownBricks.add(T.indexOf(t), t, t.levels[0]); const { cut, far } = lib.textures[t.species]; t.cuts = new Float32Array([...cut, ...far]);
      for (const l of t.levels) {
        l.vao = gl.createVertexArray(); gl.bindVertexArray(l.vao); const F = l.feet, vb_ = F ? SK.footBuffer(gl, gl.ARRAY_BUFFER, [l.vertices, F.bytes]) : SK.glx.buffer(gl, l.vertices);
        const at = (i, n, type, norm, off) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, type, norm, 28, off); };
        at(0, 3, gl.SHORT, false, 0); gl.enableVertexAttribArray(1); gl.vertexAttribIPointer(1, 1, gl.UNSIGNED_SHORT, 28, 6);
        at(2, 4, gl.BYTE, true, 8); at(3, 4, gl.UNSIGNED_BYTE, true, 12); at(4, 2, gl.HALF_FLOAT, false, 16); at(8, 4, gl.BYTE, true, 20); at(9, 4, gl.BYTE, true, 24);
        /* two bytes a corner where they can tell them all apart, the new foot's among them */
        const few = l.vertices.byteLength / 28 + (F ? F.bytes.byteLength / 28 : 0) <= 65535, slim_ = (r) => few ? Uint16Array.from(r instanceof Uint32Array ? r : new Uint32Array(r.slice().buffer)) : r; l.type = few ? gl.UNSIGNED_SHORT : gl.UNSIGNED_INT; l.wide = few ? 2 : 4;
        const leaves_ = l.indices.subarray(l.woodTris * 12), ix_ = F ? SK.footBuffer(gl, gl.ELEMENT_ARRAY_BUFFER, [slim_(F.ix), slim_(leaves_)]) : SK.glx.buffer(gl, slim_(l.indices), gl.STATIC_DRAW, gl.ELEMENT_ARRAY_BUFFER); hook(); gl.bindVertexArray(null);
        /* the same points for the wood alone: what in a leaf is its card, in a root is the way its bark runs (25c-feet) */
        l.woodVao = gl.createVertexArray(); gl.bindVertexArray(l.woodVao); gl.bindBuffer(gl.ARRAY_BUFFER, vb_); at(0, 3, gl.SHORT, false, 0); gl.enableVertexAttribArray(1); gl.vertexAttribIPointer(1, 1, gl.UNSIGNED_SHORT, 28, 6); at(2, 4, gl.BYTE, true, 8); at(3, 4, gl.UNSIGNED_BYTE, true, 12); at(4, 2, gl.HALF_FLOAT, false, 16); at(8, 2, gl.HALF_FLOAT, false, 20); at(9, 4, gl.BYTE, true, 24); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ix_); hook(); gl.bindVertexArray(null);
        l.wood = F ? F.ix.length : l.woodTris * 3; l.count = l.wood + leaves_.byteLength / 4; if (F && l.steps) l.steps = F.steps; l.vertices = l.indices = l.feet = null;
      }
    }
    const corners = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]);
    const quadOf = (withTrees) => { const q = gl.createVertexArray(); gl.bindVertexArray(q); SK.glx.buffer(gl, corners); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0); if (withTrees) hook(); gl.bindVertexArray(null); return q; };
    const quad = quadOf(false), cards = quadOf(true);

    const TOWARD = [0, 0, 0, 1];
    const setTree = (p, t, grow) => p.set('uGrow', grow || 1).set('uFace', needled(t) ? 0.12 + ((grow || 1) - 1) * 0.3 : SK.treeFace + ((grow || 1) - 1) * 0.75).set('uScale', t.scale).set('uTwigLayer', t.species).set('uBoughLayer', t.species).set('uCut[0]', t.cuts).set('uCut', t.cuts).set('uNeedle', needled(t)).set('uCrown', [t.crown[0], t.crown[1], t.crown[2], Math.max(t.radius * 0.92, 0.3)]).set('uEgg', t.egg).set('uEggAt', t.eggAt.slice(0, 3)).set('uBricks', SK.crownBricks.UNIT).set('uBrickOn', t.brick ? SK.crownBricks.on : 0).set('uBrickLo', t.brickLo || [0, 0, 0, 0]).set('uBrickSize', t.brickSize || [0, 0, 0]).set('uCrownUp', needled(t) || t.height < 4 ? 0 : (t.height - t.crown[1]) * 1.08);
    const setBark = (p, t) => p.set('uScale', t.scale).set('uBarkLayer', SK.scans.at[BARKS[t.kind_][0]].layer).set('uBarkTint', BARKS[t.kind_][1]).set('uRelief', t.kind_ === 'smooth' ? 0.7 : 1.35).set('uButt', !t.footed && t.height > 5 && t.trunk < 0.24 ? [t.trunk < 0.17 ? 1.0 : 0.5, 0.16 + t.trunk * 0.9] : [0, 1]);

    /* ---------- take the pictures ---------- */
    /* what the card has packed is laid where it belongs some kinds later: by then it is done and the page need not wait for it. All of them kept until the end were a gigabyte and more of main memory at the
       very moment there was least of it */
    let sheet_ = null; const fetch_ = (w) => {
      const long_ = w.parts.reduce((n, p) => n + p[1] * p[1], 0); if (!sheet_ || sheet_.length < long_) sheet_ = new Uint8Array(long_);      /* one sheet for all of them: a new one each time was 1.2 GB that nobody swept up */
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, w.box); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, sheet_, 0, long_); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); gl.deleteBuffer(w.box);
      unit(15, gl.TEXTURE_2D_ARRAY, w.to); for (const [k, q, from] of w.parts) gl.compressedTexSubImage3D(gl.TEXTURE_2D_ARRAY, k, 0, 0, w.layer, q, q, 1, FMT, sheet_.subarray(from, from + q * q)); gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
    };
    const groups = [{ tile: BIG, who: [] }, { tile: SMALL, who: [] }]; T.forEach((t, i) => { t.group = t.height > 5 ? 0 : 1; /* a bush under five metres is a mesh to 34 m, and beyond that at most 130 points high: 256 hold it twice over */ t.layer = groups[t.group].who.push(i) - 1; });
    const balls = new Float32Array(MAX * 4), wides = new Float32Array(MAX * 4), eggs = new Float32Array(MAX * 4), eggsAt = new Float32Array(MAX * 4), brickLos = new Float32Array(MAX * 4), brickSizes = new Float32Array(MAX * 4), waiting_ = []; let FMT = 0;
    {
      const s3 = gl.getExtension('WEBGL_compressed_texture_s3tc'), OVER = 2, top = BIG * GRID, take = P(VS, FS_TAKE, 'trees-take'), halve = P(plain, FS_HALVE, 'trees-halve'), slope = P(plain, FS_SLOPE, 'trees-slope'), pack = s3 && P(plain, FS_PACK, 'trees-pack');
      const one = new Float32Array([0, 0, 0, 1, 1, 0, 0, 1.01, 1, 1, 1, 0]); FMT = s3 && s3.COMPRESSED_RGBA_S3TC_DXT5_EXT;
      const plate = (size, levels) => { const t = gl.createTexture(); unit(15, gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, levels, gl.RGBA8, size, size); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, levels > 1 ? gl.LINEAR_MIPMAP_NEAREST : gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); return t; };
      const frameOf = (texs, depth) => { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); texs.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0)); if (depth) gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth); gl.drawBuffers(texs.map((_, i) => gl.COLOR_ATTACHMENT0 + i)); return f; };
      const fine = [0, 1, 2].map(() => plate(top * OVER, 1)), z = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, z); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, top * OVER, top * OVER); const fineF = frameOf(fine, z);
      for (const g of groups) {
        const size = g.tile * GRID, levels = Math.log2(g.tile) - 2, half = size / 2, layers = Math.max(1, g.who.length), mids = [0, 1, 2].map(() => plate(size, Math.log2(size) + 1)), midF = frameOf(mids);
        const store = (fmt, sz, n) => { const t = gl.createTexture(); unit(15, gl.TEXTURE_2D_ARRAY, t); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, n, fmt, sz, sz, layers); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.bindTexture(gl.TEXTURE_2D_ARRAY, null); return t; };
        g.C = store(s3 ? FMT : gl.RGBA8, size, levels); g.S = store(gl.RGBA8, half, levels - 1);
        const out = gl.createFramebuffer(); let blocks = null, blocksF = null; if (s3) { blocks = gl.createTexture(); unit(15, gl.TEXTURE_2D, blocks); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32UI, size / 4, size / 4); blocksF = frameOf([blocks]); }
        g.who.forEach((v, layer) => {
          const t = T[v], mid = [t.crown[0], t.height / 2, t.crown[2]], r = (t.ball = Math.hypot(t.height / 2, t.radius) * 1.02); t.mid = mid;
          eggs.set(t.egg, v * 4); eggsAt.set(t.eggAt, v * 4); if (t.brick) { brickLos.set(t.brickLo, v * 4); brickSizes.set(t.brickSize, v * 4); } balls.set([...mid, r], v * 4); wides.set([Math.min(1, (t.radius * 1.04 + Math.hypot(t.crown[0], t.crown[2])) / r), Math.min(1, t.height / 2 / r), layer, needled(t)], v * 4);
          gl.bindFramebuffer(gl.FRAMEBUFFER, fineF); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LESS); gl.viewport(0, 0, top * OVER, top * OVER); gl.clearColor(0, 0, 0, 0); gl.clearDepth(1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
          /* one sees through an airy crown from beneath; from across the valley it must still close into a round head: there its leaves are taken larger */
          take.use(); setTree(take, t, !t.hero ? 1 : t.height > 8 ? 1.14 : t.height > 4 ? 1.15 : 1.06); setBark(take, t); take.set('uClump', [Math.max(0.5, t.radius * 0.42), needled(t) ? 0.15 : 0.5, needled(t) ? 0.42 : Math.max(0.22, t.radius * 0.15), Math.max(t.radius, 0.5)]).set('uStill', 1).set('uFace', needled(t) ? 0.35 : 1.2).set('uMid', mid).set('uTreeC', 13).set('uTreeS', 14).set('uAlbedo', 8); unit(13, gl.TEXTURE_2D, null); unit(14, gl.TEXTURE_2D, null); unit(13, gl.TEXTURE_2D_ARRAY, texC); unit(14, gl.TEXTURE_2D_ARRAY, texS); unit(8, gl.TEXTURE_2D_ARRAY, SK.scans.A);
          const l = t.levels[0]; gl.bindVertexArray(l.vao); gl.bindBuffer(gl.ARRAY_BUFFER, instances); gl.bufferData(gl.ARRAY_BUFFER, one, gl.STREAM_DRAW); for (let c = 0; c < 3; c++) gl.vertexAttribPointer(5 + c, 4, gl.FLOAT, false, 48, c * 16);
          const w = g.tile * OVER;
          for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) {
            const d = sideOf(j * GRID + i);
            const view = M.lookAt(M.create(), [mid[0] + d[0] * 2 * r, mid[1] + d[1] * 2 * r, mid[2] + d[2] * 2 * r], mid, d[1] > 0.999 ? [0, 0, -1] : [0, 1, 0]), vp = M.multiply(M.create(), M.ortho(M.create(), -r, r, -r, r, r, 3 * r), view);
            gl.viewport(i * w, j * w, w, w); take.set('uViewProj', vp).set('uToward', [d[0], d[1], d[2], 0]); gl.drawElementsInstanced(gl.TRIANGLES, l.count, l.type, 0, 1);
          }
          gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(quad); unit(13, gl.TEXTURE_2D_ARRAY, null); unit(14, gl.TEXTURE_2D_ARRAY, null); unit(8, gl.TEXTURE_2D_ARRAY, null);
          const show = (p, texs) => { texs.forEach(([name, tex], i) => { unit(12 + i, gl.TEXTURE_2D, tex); p.set(name, 12 + i); }); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); };
          gl.bindFramebuffer(gl.FRAMEBUFFER, midF); gl.viewport(0, 0, size, size); show(halve.use().set('uOf', OVER), [['uC', fine[0]], ['uN', fine[1]], ['uD', fine[2]]]);
          for (const m of mids) { unit(15, gl.TEXTURE_2D, m); gl.generateMipmap(gl.TEXTURE_2D); } gl.bindTexture(gl.TEXTURE_2D, null);
          gl.bindFramebuffer(gl.FRAMEBUFFER, out); gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, g.S, 0, layer); gl.viewport(0, 0, half, half); show(slope.use().set('uTile', g.tile).set('uNeedled', needled(t)), [['uN', mids[1]], ['uD', mids[2]]]);
          let at_ = 0; const parts_ = [], box_ = s3 ? gl.createBuffer() : null; if (s3) { gl.bindBuffer(gl.PIXEL_PACK_BUFFER, box_); gl.bufferData(gl.PIXEL_PACK_BUFFER, size * size * 4 / 3 | 0, gl.STREAM_READ); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); waiting_.push({ box: box_, parts: parts_, to: g.C, layer }); }
          if (s3) for (let k = 0; k < levels; k++) {
            const q = size >> k; gl.bindFramebuffer(gl.FRAMEBUFFER, blocksF); gl.viewport(0, 0, q / 4, q / 4); show(pack.use().set('uLod', k), [['uC', mids[0]]]);
            /* the packed picture is fetched later (fetch_, below): asked for at once, the page stood and waited for the card after every one of them, five seconds of every loading */
            gl.bindBuffer(gl.PIXEL_PACK_BUFFER, box_); gl.readPixels(0, 0, q / 4, q / 4, gl.RGBA_INTEGER, gl.UNSIGNED_INT, at_); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); parts_.push([k, q, at_]); at_ += q * q;
          }
          for (let i = 12; i < 15; i++) unit(i, gl.TEXTURE_2D, null);
          gl.flush(); if (waiting_.length > 5) fetch_(waiting_.shift());
        });
        unit(15, gl.TEXTURE_2D_ARRAY, g.S); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); gl.bindTexture(gl.TEXTURE_2D_ARRAY, null); if (SK.pack.can(gl)) g.S = SK.pack.whole(gl, g.S, { size: half, layers, levels: levels - 1, wrap: gl.CLAMP_TO_EDGE });
        gl.bindFramebuffer(gl.FRAMEBUFFER, null); for (const f of [midF, out, blocksF]) if (f) gl.deleteFramebuffer(f); for (const m of [...mids, blocks]) if (m) gl.deleteTexture(m);
      }
      gl.deleteFramebuffer(fineF); gl.deleteRenderbuffer(z); for (const t of fine) gl.deleteTexture(t); gl.bindVertexArray(null);
    }

    SK.fetchPictures = () => { while (waiting_.length) fetch_(waiting_.shift()); sheet_ = null; };
    /* ---------- squares of trees ---------- */
    /* All trees lie in one table, square by square and in each the tall before the small, twelve numbers a
       tree as the graphics card reads them. A frame only copies rows; nothing is made anew */
    /* a low wide bush on a bank must lie along it: else its uphill side is buried and its downhill side hangs in the air, bare rods and all */
    const lieOf = (t, v) => { if (t.lean) { const c = t.lean.map((a) => SK.clamp(Math.round(a / 0.006), -14, 14) + 14); return c[0] === 14 && c[1] === 14 ? 0 : 1682 + c[0] + 29 * c[1]; } if (!/^(hazel|thorn|rose|elder|sallow|brake|juniper)/.test(v.name)) return 0; const e = Math.max(0.5, v.radius * t.s * 0.6), h = SK.land.height, f = (a, b) => Math.max(0, Math.min(40, Math.round((a - b) / (2 * e) / 0.04) + 20)), x = f(h(t.x + e, t.z), h(t.x - e, t.z)), z = f(h(t.x, t.z + e), h(t.x, t.z - e)); return x === 20 && z === 20 ? 0 : 1 + x + 41 * z; };
    const N = trees.length, lies = new Int32Array(N), rows = new Float32Array(N * 12), info = new Float32Array(N * 8), cells = [];      /* info: x, middle height, z, radius, A gives way at, B gives way at, crown's half width, top */
    {
      const by = new Map(); for (const t of trees) { const k = Math.floor(t.x / CELL) * 4096 + Math.floor(t.z / CELL); let c = by.get(k); if (!c) by.set(k, (c = [])); c.push(t); t.g = t.g || 1; t.cos = Math.cos(t.yaw) * t.g; t.sin = Math.sin(t.yaw) * t.g; t.h = T[t.v].height * t.s; t.br = T[t.v].ball * t.s * Math.max(1, t.g) + (t.lean ? Math.hypot(t.lean[0], t.lean[1]) * t.h : 0); t.cy = t.y + t.h / 2; }
      let n = 0;
      for (const list of by.values()) {
        list.sort((a, b) => T[a.v].group - T[b.v].group); const c = { from: n, split: n, to: 0, x: 0, y: 0, z: 0, r: 0, d: 0 };
        for (const t of list) { c.x += t.x / list.length; c.y += t.cy / list.length; c.z += t.z / list.length; }
        for (const t of list) {
          const v = T[t.v], big = SK.smooth(2, 12, t.h); c.r = Math.max(c.r, Math.hypot(t.x - c.x, t.cy - c.y, t.z - c.z) + t.br); if (!v.group) c.split = n + 1;
          rows.set([t.x, t.y, t.z, t.s, t.cos, t.sin, 0, 1.01, t.tint[0] * YOUNG(t, T[t.v]), t.tint[1] * YOUNG(t, T[t.v]), t.tint[2] * YOUNG(t, T[t.v]), t.v + t.phase * 0.99], n * 12); t.row = n; lies[n] = lieOf(t, v);
          info.set([t.x, t.cy, t.z, t.br, SK.mix(17, 30, big), SK.mix(34, 60, big), v.radius * t.s * t.g * 0.5, t.y + t.h], n * 8); n++;
        }
        c.to = n; cells.push(c);
      }
    }
    /* what is drawn this time: buckets of rows, one for every kind at level A and B, then the pictures */
    /* five ways to draw a tree: A every shoot; B, B2, B3 a smaller share of them, larger; then pictures */
    const STEPS = [[0, 1, 1], [1, 1, 1], [1, 0.66, 1.23], [1, 0.40, 1.58]], LV = STEPS.length, PICS = V * LV, BUCKETS = PICS + 4, cap = N * 2 + 64, qRow = new Int32Array(cap), qBucket = new Uint16Array(cap), qFrom = new Float32Array(cap), qTo = new Float32Array(cap), count = new Int32Array(BUCKETS), start = new Int32Array(BUCKETS + 1), near_ = new Float32Array(BUCKETS), order = new Uint16Array(BUCKETS);
    let scratch = new Float32Array(cap * 12), q = 0, tally = 0, drawn = 0, focal = 900;
    const begin = () => { q = 0; count.fill(0); near_.fill(1e9); };
    const push = (b, row, from, to, d) => { qRow[q] = row; qBucket[q] = b; qFrom[q] = from; qTo[q++] = to; count[b]++; if (d < near_[b]) near_[b] = d; };
    const hand = () => {
      start[0] = 0; for (let b = 0; b < BUCKETS; b++) start[b + 1] = start[b] + count[b]; count.fill(0);
      for (let i = 0; i < q; i++) { const b = qBucket[i], o = (start[b] + count[b]++) * 12, r = qRow[i] * 12; scratch[o] = rows[r]; scratch[o + 1] = rows[r + 1]; scratch[o + 2] = rows[r + 2]; scratch[o + 3] = rows[r + 3]; scratch[o + 4] = rows[r + 4]; scratch[o + 5] = rows[r + 5]; scratch[o + 8] = rows[r + 8]; scratch[o + 9] = rows[r + 9]; scratch[o + 10] = rows[r + 10]; scratch[o + 11] = rows[r + 11]; scratch[o + 6] = qFrom[i]; scratch[o + 7] = qTo[i]; const lie = lies[qRow[i]]; if (b < PICS) scratch[o + 11] = lie + (rows[r + 11] % 1) / 1.01; else if (lie) scratch[o + 3] += lie * 4; }
      gl.bindBuffer(gl.ARRAY_BUFFER, instances); gl.bufferData(gl.ARRAY_BUFFER, scratch, gl.STREAM_DRAW, 0, Math.max(12, q * 12));
      for (let b = 0; b < PICS; b++) { let j = b; while (j && near_[order[j - 1]] > near_[b]) { order[j] = order[j - 1]; j--; } order[j] = b; }
    };
    const from_ = (first) => { gl.bindBuffer(gl.ARRAY_BUFFER, instances); for (let c = 0; c < 3; c++) gl.vertexAttribPointer(5 + c, 4, gl.FLOAT, false, 48, first * 48 + c * 16); };
    /* bark down to the twigs that are still a third of a pixel thick from here */
    const woodTo = (l, d) => { if (!l.steps || !(d > 0)) return l.wood; const least = 0.3 * d / focal; let n = 0; for (const [r, at] of l.steps) { if (r < least && n) break; n = at; } return n; };
    const meshes = (p, part) => { for (const _ of meshParts(p, part)); };
    const meshParts = function* (p, part) {
      let since = 0;
      for (let i = 0; i < PICS; i++) {
        const b = order[i], n = count[b]; if (!n) continue; const t = T[b % V], [lv, share_, grow_] = STEPS[Math.floor(b / V)], nd = needled(t), share = nd ? Math.pow(share_, 0.6) : share_, grow = nd ? 1 + (grow_ - 1) * 0.5 : grow_, l = t.levels[lv], some = Math.floor((l.count - l.wood) / 6 * share) * 6;
        const first = part === 'leaves' ? l.wood : 0, many = part === 'leaves' ? some : part === 'bark' ? woodTo(l, near_[b]) : part === 'pelt' ? (near_[b] < 8 && t.name[0] !== 'b' ? woodTo(l, 45) : 0) : 0; if (!many) continue;
        if (part !== 'leaves') setBark(p, t).set('uGrow', 1); else setTree(p, t, grow).set('uThin', lv ? 0.05 : 0);
        gl.bindVertexArray(part === 'bark' || part === 'pelt' ? l.woodVao : l.vao); from_(start[b]); gl.drawElementsInstanced(gl.TRIANGLES, many, l.type, first * l.wide, n); tally += many / 3 * n; drawn++;
        since += many / 3 * n; if (since > 4e5) { yield since / 4e5; since = 0; p.use(); }
      }
    };
    /* the shapes of the kinds are the same for good once the trees are read: they go to a program once, not again for every square of the far country */
    const setCards = (p, g) => { if (p.shapes) { p.set('uBrickOn', SK.crownBricks.on).set('uTile', groups[g].tile); return; } p.shapes = true; p.set('uBalls[0]', balls).set('uBalls', balls).set('uWide[0]', wides).set('uWide', wides).set('uEggs[0]', eggs).set('uEggs', eggs).set('uEggsAt[0]', eggsAt).set('uEggsAt', eggsAt).set('uBricks', SK.crownBricks.UNIT).set('uBrickOn', SK.crownBricks.on).set('uBrickLos[0]', brickLos).set('uBrickLos', brickLos).set('uBrickSizes[0]', brickSizes).set('uBrickSizes', brickSizes).set('uTile', groups[g].tile); };
    const pictures = (p, g, b) => { if (!count[b]) return; unit(13, gl.TEXTURE_2D_ARRAY, groups[g].C); unit(14, gl.TEXTURE_2D_ARRAY, groups[g].S); setCards(p, g); gl.bindVertexArray(cards); from_(start[b]); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count[b]); tally += 2 * count[b]; drawn++; };

    /* the country beyond the map: trees no one can walk up to, laid out once in big squares */
    const FAR = 128, farCells = []; let farVao = null;
    if (beyond && beyond.length) {
      const by = new Map(); for (const t of beyond) { const big = Math.hypot(t.x, t.z) > 1200 ? 4 : 1, k = T[t.v].group + ':' + big + ':' + Math.floor(t.x / FAR / big) + ':' + Math.floor(t.z / FAR / big); if (!by.has(k)) by.set(k, []); by.get(k).push(t); }
      const all = new Float32Array(beyond.length * 12); let n = 0;
      for (const list of by.values()) {
        const c = { from: n, n: list.length, g: T[list[0].v].group, x: 0, y: 0, z: 0, r: 0, d: 0 };
        for (const t of list) { const v = T[t.v]; const g = t.g || 1; all.set([t.x, t.y, t.z, t.s, Math.cos(t.yaw) * g, Math.sin(t.yaw) * g, 0, 1.01, t.tint[0] * YOUNG(t, T[t.v]), t.tint[1] * YOUNG(t, T[t.v]), t.tint[2] * YOUNG(t, T[t.v]), t.v + t.phase * 0.99], n++ * 12); c.x += t.x / list.length; c.y += (t.y + v.height / 2) / list.length; c.z += t.z / list.length; }
        for (const t of list) c.r = Math.max(c.r, Math.hypot(t.x - c.x, t.y - c.y, t.z - c.z) + T[t.v].ball * t.s * 2); farCells.push(c);
      }
      farVao = quadOf(true); gl.bindVertexArray(farVao); farVao.buffer = SK.glx.buffer(gl, all); gl.bindVertexArray(null);
    }
    const beyondMap = (p, cam) => {
      if (!farVao) return; for (const c of farCells) c.d = Math.hypot(c.x - cam[0], c.z - cam[2]) + c.g * 1e6; nearFirst(farCells);
      gl.bindVertexArray(farVao); gl.bindBuffer(gl.ARRAY_BUFFER, farVao.buffer); let g = -1;
      for (const c of farCells) { if (!inView(c.x, c.y, c.z, c.r)) continue; if (c.g !== g) { g = c.g; unit(13, gl.TEXTURE_2D_ARRAY, groups[g].C); unit(14, gl.TEXTURE_2D_ARRAY, groups[g].S); setCards(p, g); } for (let a = 0; a < 3; a++) gl.vertexAttribPointer(5 + a, 4, gl.FLOAT, false, 48, c.from * 48 + a * 16); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, c.n); tally += 2 * c.n; drawn++; }
    };
    /* almost in order from the frame before, so this is one look down the list */
    const nearFirst = (list) => { for (let i = 1; i < list.length; i++) { const c = list[i]; let j = i; while (j && list[j - 1].d > c.d) { list[j] = list[j - 1]; j--; } list[j] = c; } };
    const clean = () => { for (let n = 11; n < 15; n++) { unit(n, gl.TEXTURE_2D, null); unit(n, gl.TEXTURE_2D_ARRAY, null); } };
    const level = new Int8Array(N).fill(-1), before = new Int8Array(N), share = new Float32Array(N).fill(1), looked = new Int32Array(N).fill(-9); let round = 0, clock = 0;
    const last = { near: 0, mid: 0, far: 0 }, back_ = M.create(), NOWHERE = [0, 0, 0];

    /* Trees and bushes that stand by themselves in the open, by a house, on a balk: there are few of them and each is looked at, so each keeps its leaves twice as far as one in a wood does. Read off the land once */
    const LONE = { ultra: 1.9, stredny: 1.3 }[SK.PROFILE.key] || 1, lone = new Float32Array(N).fill(1); if (LONE > 1 && SK.land && SK.land.forest) for (let r = 0; r < N; r++) if (SK.land.forest(info[r * 8], info[r * 8 + 2]).k < 0.25) lone[r] = info[r * 8 + 3] < 4.5 ? 1 + (LONE - 1) * 3.2 : LONE;      /* a bush is small, so its picture came soonest of all: from across the village every hedge was a row of green clods */
    SK.treeAudit = { info, rows, kinds: T, level, share, before, last, levels: LV, focal: () => focal };
    engine.addCustom({
      name: 'trees', layer: 'opaque', castShadow: true, sliced: true,
      draw(frame) { for (const _ of this.steps(frame)); },
      *steps(frame) {
        const cam = frame.camPos, k = SK.clamp(((frame.lod || frame.proj)[5] || 1.73) / 1.73, 0.85, 2.4), off = SK.OFF || {}, only = SK.treeLevel;      /* treeLevel 0..2: everything at one level, to compare them */
        focal = (frame.lod || frame.proj)[5] * engine.size[1] * 0.5; SK.crownBricks.bind(gl, frame.sky); planesOf(frame.viewProj); begin(); last.near = last.mid = last.far = 0;
        clock = frame.time; round++;
        for (const c of cells) c.d = Math.hypot(c.x - cam[0], c.y - cam[1], c.z - cam[2]) - c.r; nearFirst(cells);
        for (const c of cells) {
          const seen = inView(c.x, c.y, c.z, c.r); if (!seen) continue;
          if (c.d > 262 * k && only === undefined) { if (!c.away) { c.away = true; level.fill(LV, c.from, c.to); share.fill(1, c.from, c.to); } const D = c.d > DISTANT * k ? 2 : 0; for (let r = c.from; r < c.to; r++) push(PICS + D + (r < c.split ? 0 : 1), r, 0, 1.01, c.d); last.far += c.to - c.from; continue; }
          c.away = false;
          for (let r = c.from; r < c.to; r++) {
            if (SK.treeOnly !== undefined && r !== SK.treeOnly) continue;      /* one tree alone, for laying its levels side by side (tools/lod) */
            const o = r * 8; if (seen < 2 && !inView(info[o], info[o + 1], info[o + 2], info[o + 3])) continue;
            const d = Math.max(0, Math.hypot(info[o] - cam[0], Math.max(0, cam[1] - info[o + 7]), info[o + 2] - cam[2]) - info[o + 6]), kind = Math.floor(rows[r * 12 + 11]), g = T[kind].group;
            /* Which level, by how big the tree is on the screen (k: the field of view; ePic: points). Within 8 % either side of each line both levels are drawn and the
               coarser one comes in with the distance, the same in every picture; it was a dissolve of a third of a second, begun anew whenever the tree had been out of sight for three pictures */
            const e0 = info[o + 4], e1 = info[o + 5];
            /* its picture takes over where that has as many points as the screen would give the tree: nearer it would be soft, farther the leaves are paid for and not seen */
            const ePic = SK.clamp(2 * info[o + 3] * focal / (g ? 190 : 230) / k, e1 * 0.9, e1 * 4.6) * lone[r];
            const E = (j) => (j === 0 ? e0 : j === 1 ? e1 : j === 2 ? Math.min(e1 * 2.1, ePic * 0.8) : ePic) * k; let to = LV;
            for (let j = 0; j < LV; j++) if (only !== undefined ? only <= j : d < E(j)) { to = j; break; }
            level[r] = to; looked[r] = round; const put = (j, from, upTo) => { push(j < LV ? j * V + kind : PICS + g, r, from, upTo, d); if (j >= LV) last.far++; else if (j) last.mid++; else last.near++; };
            let fine = -1, coarse = -1, s = 1;      /* s: the coarser level's share */
            if (only === undefined && !frame.cut) {
              if (to > 0 && d < E(to - 1) * 1.08) { fine = to - 1; coarse = to; s = 0.5 + 0.5 * (d / E(to - 1) - 1) / 0.08; }      /* just past a line */
              else if (to < LV && d > E(to) * 0.92) { fine = to; coarse = to + 1; s = 0.5 * (d / E(to) - 0.92) / 0.08; }      /* nearing the next */
            }
            if (fine < 0) put(to, 0, 1.01); else { s = SK.clamp(s, 0, 1); if (s > 0.004) put(coarse, 0, s); if (s < 0.996) put(fine, s, 1.01); }
          }
        }
        tally = 0; drawn = 0; hand();
        const still = frame.aa !== 'temporal', step = still || frame.cut ? 0 : frame.dt || 0, grain = still ? 0 : (frame.tick % 32) * 5.588238;      /* the dice of every leaf's edge fall anew each picture: thrown once for good they stood on the screen as a raster of dots no smoothing could take away */
        gl.disable(gl.CULL_FACE); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LESS); clean(); engine.plates(); frame.oneSheet = !SK.NOONESHEET && !SK.PARTSOFT && !off.light && engine.loom()[0] === 1;
        TOWARD[0] = cam[0]; TOWARD[1] = cam[1]; TOWARD[2] = cam[2]; TOWARD[3] = 1;
        const two = !(SK.PERF && SK.PERF.treeWhole), woods = two ? [barkP, barkSure] : [barkP], leaves = two ? leafHalves : [leafWhole()]; for (const p of [...woods, ...leaves, peltP]) p.use().set('uSunAt', frame.sky.sunDir).set('uViewProj', frame.viewProj).set('uCamPos', cam).set('uTime', frame.time).set('uWind', frame.wind).set('uStep', step).set('uGrain', grain).set('uScreen', engine.size).set('uStill', 0).set('uFace', SK.treeFace).set('uToward', TOWARD);
        let indoors = 0; for (const p of [...woods, ...leaves]) { p.use(); indoors = engine.lighting.rooms(p, frame); }
        const wood = indoors || !two ? barkP : barkSure;      /* only by a house can a bough reach into a room and be cut there */
        /* the depth first and nothing else, then the paint where the depth is the very same */
        const half = (i, of) => { if (of < 2) return; gl.colorMask(!!i, !!i, !!i, !!i); gl.depthMask(!i); gl.depthFunc(i ? gl.EQUAL : gl.LESS); }, whole = () => { gl.colorMask(true, true, true, true); gl.depthMask(true); gl.depthFunc(gl.LESS); };
        let told = 0; const mark = (n) => { engine.stats.triangles += tally - told; told = tally; engine.prof.mark(n); }; mark('tree bark'); if (!off.mesh) {
          wood.use().set('uAlbedo', 8).set('uSurface', 9); SK.scans.bind(8, 9); SK.GROUND.bind(gl, wood); meshes(wood, 'bark'); clean(); mark('tree leaves'); yield 10; engine.again(true); let nth = 0; unit(8, gl.TEXTURE_2D_ARRAY, engine.textures.albedo); unit(9, gl.TEXTURE_2D_ARRAY, engine.textures.surface);
          unit(13, gl.TEXTURE_2D_ARRAY, texC); unit(14, gl.TEXTURE_2D_ARRAY, texS); for (let i = 0; i < leaves.length; i++) { const p = leaves[i].use().set('uTreeC', 13).set('uTreeS', 14); half(i, leaves.length); for (const w of meshParts(p, 'leaves')) { whole(); yield w * Math.max(2.5, 9 / ++nth) / leaves.length; engine.again(true); half(i, leaves.length); p.use(); } } whole();
        }
        mark('tree pictures'); const cardP = cardOf(); for (const p of [cardP, distantP]) p.use().set('uSunAt', frame.sky.sunDir).set('uViewProj', frame.viewProj).set('uCamPos', cam).set('uFlat', NOWHERE).set('uGrain', grain).set('uPicC', 13).set('uPicS', 14).set('uOuter', 1 - (frame.woodish || 0)).set('uScreen', engine.size);
        cardP.use(); if (!off.card) { pictures(cardP, 0, PICS); pictures(cardP, 1, PICS + 1); }
        distantP.use(); if (!off.distant) { pictures(distantP, 0, PICS + 2); pictures(distantP, 1, PICS + 3); } if (!off.beyond) beyondMap(distantP, cam);
        clean(); gl.bindVertexArray(null); if (!frame.oneSheet) { mark('tree light'); yield 6; engine.again(true); this.light(frame); } else mark('models');
        engine.stats.drawCalls += drawn; engine.stats.triangles += tally - told;
      },
      /* The crowns' own light. Where every point of the screen is lit it waits until houses, grass and ground stand in the same plates (08): a crown behind a wall is then never lit at all. SK.NOONESHEET = true: at once, as before */
      light(frame) {
        const off = SK.OFF || {}; if (frame.oneSheet) engine.prof.mark('tree light'); { M.invert(back_, frame.viewProj); const light = (p, more, part) => { p.use(); engine.bindFrame(p); p.set('uBack', back_); engine.light(p, 11, off.light, null, more, part); };
          if (SK.inLab() || wholeP && SK.PERF.wholeCrowns) light(wholeOf());
          else {
            /* the light of far crowns turned down on the desk: then every leaf goes to the program that knows both */
            sortP.use().set('uCamPos', frame.camPos).set('uBack', back_).set('uEdges', SK.LIGHT.values[SK.LIGHT.names.indexOf('crownFarOn')] < 1 ? [-1, 1e9] : [36, 50]);
            gl.colorMask(false, false, false, false); engine.light(sortP, 11, off.light, null, true, { sorts: true }); gl.colorMask(true, true, true, true);
            lightP.forEach((p, i) => light(p, i < 3, { at: PART_AT[i + 1] }));
          } }
        clean(); gl.bindVertexArray(null);
      },
      /* Round the walker real leaves, then boughs, and where a leaf is finer than the map, pictures taken
         from the sun. Which of them, goes by how wide the map is */
      drawShadow(frame, vp, index, slice, of) {
        if (SK.OFF && SK.OFF.shadow) return;
        const cam = frame.camPos, sun = frame.sky.sunDir, wide = 1 / Math.hypot(vp[0], vp[4], vp[8]); planesOf(vp);
        /* which trees, and at what level: the wood always as it stands before the eye. A coarser stem runs a hand's breadth beside the true one, and laid its shadow on it:
           whole trunks went dark the moment another map answered for them */
        const choose = (wood) => {
          begin();
          for (const c of cells) {
            if (!inView(c.x, c.y, c.z, c.r)) continue;
            for (let r = c.from; r < c.to; r++) {
              if (of > 1 && r % of !== slice) continue;      /* by its own number, never by its turn in the list: the list is sorted anew as one walks, and between two slices a tree fell out, so its shadow came and went */
              const o = r * 8; if (!inView(info[o], info[o + 1], info[o + 2], info[o + 3])) continue;
              const kind = Math.floor(rows[r * 12 + 11]), d = Math.hypot(info[o] - cam[0], info[o + 2] - cam[2]);
              const seenAt = level[r];      /* the level the eye has it at: the shadow is thrown by the same shape (a picture before the eye: the coarsest boughs). A tree the eye has not met yet goes by the map's width, as before */
              if (wide > 130) push(PICS + T[kind].group, r, 0, 1.01, d); else push((wood && (wide < 34 || d < 62) || wide < 14 && info[o + 7] - rows[r * 12 + 1] < 5 ? 0 : seenAt >= 0 ? Math.min(seenAt, LV - 1) * V : wide < 34 ? V : wide < 110 ? 2 * V : 3 * V) + kind, r, 0, 1.01, d);
            }
          }
          hand();
        };
        choose(true);
        tally = 0; drawn = 0; focal = 1024 / wide; gl.disable(gl.CULL_FACE); clean(); const wood = engine.lighting.woods && engine.lighting.woods(), gaps = (p) => { if (wood) unit(12, gl.TEXTURE_2D_ARRAY, wood); p.set('uGapWood', 12).set('uGapSun', wood ? [sun[0], sun[1], sun[2]] : [0, 0, 0]); }; TOWARD[0] = sun[0]; TOWARD[1] = sun[1]; TOWARD[2] = sun[2]; TOWARD[3] = 0;
        if (wide <= 130) { for (const p of [sunBarkP, sunP]) p.use().set('uViewProj', vp).set('uCamPos', cam).set('uTime', frame.time).set('uWind', frame.wind).set('uStep', 0).set('uStill', 0).set('uFace', SK.treeFace).set('uToward', TOWARD).set('uTreeC', 13); sunBarkP.use(); gaps(sunBarkP); SK.GROUND.bind(gl, sunBarkP); meshes(sunBarkP, 'bark'); clean(); choose(false); sunP.use(); unit(13, gl.TEXTURE_2D_ARRAY, texC); gaps(sunP); meshes(sunP, 'leaves'); }
        else { cardSunP.use().set('uViewProj', vp).set('uCamPos', cam).set('uFlat', sun).set('uPicC', 13).set('uPicS', 14); gaps(cardSunP); pictures(cardSunP, 0, PICS); pictures(cardSunP, 1, PICS + 1); }
        clean(); gl.bindVertexArray(null);
        engine.stats.shadowCalls += drawn; engine.stats.shadowTriangles += tally;
      },
    });
    return { last, cells, rows, info };
  };
})();
