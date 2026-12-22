/* The one place where anything in the valley is lit (DISTANCE-PLAN.md, step 1). A material says what it is: colour, slope, roughness, how
   much light comes through it. Here, and nowhere else, the sun meets its shadow, the sky is dimmed by what hides it, a leaf glows if the
   sun gets to it, and the air comes in between. build.mjs stops if a scene file does any of this by itself.
   Kinds: as in SK.GLSL_GREENS for what is written on the plates; 20 a tree's leaves and needles, 21 its bark, 22 small leaves on a trunk */
(() => {
  'use strict';
  const SK = window.SK;
  /* THE BODY OF A CROWN, asked the same way by every level of detail: by the meshes at the corner of a leaf (25b, VS), by the pictures at the spot the eye meets (25b, FS_CARD). So a tree does not turn into
     another one when its picture takes over.
     p from the middle of the crown, sun: toward the sun, both in the tree's own metres and turned as the tree is; egg: how wide, how high, slim above (1 a spruce), leaves over a square metre of ground (LAI).
     own: how much of the sun is left after its way through the leaves, exp(-0.5 tau), tau the leaves it has crossed; open: 1 on the outermost leaves, falling to the heart; ao: how the leaves lie there, as it was baked,
     the grain laid over both, never holes */
  SK.GLSL_CROWN_BODY = `
void tr_body(vec3 p, vec3 sun, vec4 egg, float ao, out vec3 n, out float open, out float own){
  vec3 r = vec3(egg.x, egg.y, egg.x); r.xz *= mix(1.0, mix(1.0, 0.34, smoothstep(-0.8, 0.9, p.y / egg.y)), egg.z);
  vec3 o = p / r, d = sun / r; float l = length(o); n = normalize(o / r * egg.x + vec3(0.0, 0.25, 0.0)); o *= min(1.0, 0.97 / max(l, 1e-3));
  float A = dot(d, d), B = dot(o, d), q = max(B * B - A * (dot(o, o) - 1.0), 0.0), tau = max((sqrt(q) - B) / A, 0.0) / (2.0 * min(egg.x, egg.y)) * egg.w;
  float grain = mix(0.34, 1.42, smoothstep(0.08, 0.82, ao)); own = clamp(exp(-0.5 * tau) * grain, 0.0, 1.0);
  open = clamp((0.16 + 0.84 * smoothstep(0.35, 1.0, l)) * (0.40 + 0.60 * smoothstep(-0.9, 0.8, o.y)) * grain, 0.006, 1.0);
}`;
  SK.GLSL_LEAF_LIGHT = `
/* Average transmittance over a spray, with an extra depth sample on the leaf itself.
   The shadow map stores the first blocker in sun space. Bias in proportion to its
   texel size, independent of how far the eye is from the leaf. */
float tr_deep(vec3 P, float thick){
  ${SK.PERF && SK.PERF.flatCrownShadow ? 'return 1.0;' : ''}
  vec3 q; int c = sk_sheet(P, 0.3, q); if (c > 3) return sk_farSun(P + uSunDir * 1.5) * 0.7;
  float size = uShadowSize[c], over = 0.5 / size, texel = 2.0 * size / float(textureSize(uShadowZ, 0).x);
  vec2 uv = (q.xy - uShadowAt[c].xy) * over + 0.5;
  float ref = uShadowAt[c].z - q.z - K_leafSkin - 1.5 * texel;
  float off_ = length(P - uCamPos), w = max(max(0.045, texel), K_crownMass * max(off_ - 14.0, 0.0));
  int looks_ = off_ < 36.0 ? 6 : off_ < 90.0 ? 4 : 3;
  float sum = 0.0;
  vec2 ray_ = vec2(1.0, 0.0);
  const mat2 gold_ = mat2(-0.7373688, 0.6754903, -0.6754903, -0.7373688);
  for (int i = 0; i < looks_; i++, ray_ = gold_ * ray_) {
    float l = w * sqrt((float(i) + 0.5) / float(looks_));
    float depth = textureLod(uShadowZ, vec3(uv + ray_ * l * over, uShadowLayer[c]), 0.0).r * uShadowSpan[c];
    sum += exp(-max(ref - depth, 0.0) * thick);
  }
  float light = sum / float(looks_);
  if (K_crownLeaf > 0.0 && thick > 2.0) {
    float depth = textureLod(uShadowZ, vec3(uv, uShadowLayer[c]), 0.0).r * uShadowSpan[c];
    float centre = exp(-max(ref - depth, 0.0) * thick);
    light = mix(light, centre, K_crownLeaf * (1.0 - smoothstep(12.0, 50.0, off_)));
  }
  return light;
}
/* A crown is a cloud of leaves. vis says how much sun comes through it to this twig, ao how much sky:
   both fall smoothly from the rim to the heart, so light lies on a crown in broad soft masses and not as
   a grain of black and white leaves. The shadow map only adds what other things throw on it */
float tr_soft = 0.0;      /* sun that goes on through the leaves: what the same way through the crown leaves of light that has already been handed on. Set by who asks (below) */
vec3 tr_leafLight(vec3 P, vec3 N, vec3 V, vec3 albedo, float ao, float vis, float shadow, float needle, float cloud){
  shadow = mix(shadow, 0.8 * pow(clamp(shadow * 1.25, 0.0, 1.0), K_farDepth), smoothstep(8.0, 22.0, length(P - uCamPos)));      /* a whole spray of leaves is asked at once there, and its mean is grey all through: drawn apart again into lit rims and a dark heart */
  if (uSwap == 13) shadow = min(shadow, sk_shadowLooks(P, N, 8.0));      /* 11 to 16: one suspect at a time taken away (gate 0) */
  float NoL = dot(N, uSunDir), sun = mix(0.05, 1.0, vis) * shadow * cloud;
  float into_ = clamp(dot(-V, normalize(uSunDir + N * 0.35)), 0.0, 1.0), against = mix(pow(into_, 6.0), 0.45 * into_ * into_, K_glowWide);      /* seen through: the light is bent on its way by how the leaf leans */
  /* summer leaves of every kind lie close together in hue: one is a little warmer, one a little bluer, none is mustard or mint */
  float far_ = length(P - uCamPos), near_ = 1.0 - smoothstep(10.0, 45.0, far_), among = 0.0;
  /* a wood is lit from above: the tops stand in the sun, and with every metre down among the neighbours there is less of it, and less sky, until
     between two crowns it is night. How far down this twig hangs, 0 at the roof of the wood, 1 at its floor */
  vec4 roof_ = uOccOn > 0.5 ? sk_occ(P.xz) : vec4(0.0); among = max(roof_.r, 0.85 * sk_inWood(P.xz));      /* a tree in a gap of the wood is a tree of the wood: taken for one in a field it was painted over with the grey olive of a hill seen from afar */ float tall_ = (P.y - roof_.a) / max(roof_.b, 5.0); float inEye_ = uOccOn > 0.5 ? textureLod(uOcc, vec3(uCamPos.xz / 1280.0 + 0.5, 5.0), 0.0).a * among : 0.0, vol_ = smoothstep(30.0, 80.0, far_) * (1.0 - K_ownFar * inEye_);
  float mult_ = mix(1.30, 1.95, max(needle, among));
  sun *= mix(mult_ * mix(0.68, 1.0 + 0.16 * (1.0 - smoothstep(30.0, 160.0, far_)), among), 1.08, vol_);
  /* A leaf is a leaf wherever its tree stands. What the neighbours do to it (shade from above, dusk lower down) is a matter of the wood (among); its colour, what it lets through and how it glows is not (kin).
     All of it hung on the map of the woods once, and a linden in the village had two thirds of the sun and a quarter of the glow of its sister in the wood (owner, 16 December) */
  float kin = max(among, K_openLeaf); vol_ *= 1.0 - 0.75 * K_openLeaf * (1.0 - among) * (1.0 - smoothstep(60.0, 170.0, far_));
  sun *= mix(1.0, mix(0.05, 1.0, pow(vis, K_farPow)) / mix(0.05, 1.0, vis), 0.8 * vol_ * (1.0 - needle));
  /* a spruce is no blacker than a beech: from afar it is told by its shape */
  if (vol_ * needle > 0.0) { float k_ = 0.8 * vol_ * needle; sun *= mix(1.0, mix(0.05, 1.0, sqrt(vis)) / mix(0.05, 1.0, vis), k_); ao = mix(ao, sqrt(ao), 0.7 * k_); }      /* under the crowns the sunlit leaf stands out more than at the wood's edge */
  float sink_ = smoothstep(1.0, 0.35, tall_) * smoothstep(0.30, 0.85, among) * smoothstep(34.0, 120.0, far_) * 0.62;      /* it sets in long before the maps of shadow grow coarse, so no line is seen where they end */
  float st_, own_;
  { float g = max(albedo.g, 1e-4), q = dot(albedo, vec3(0.3, 0.6, 0.1)); vec3 h = vec3(mix(0.62, 0.60, needle) + (albedo.r / g - 0.625) * 0.40, 1.0, mix(0.32, 0.38, needle) + (albedo.b / g - 0.325) * 0.40);
    /* needles are a blue green, broad leaves a yellow one; and one stand is drier, older or damper than the next */
    st_ = sin(P.x * 0.052 + 1.7 * sin(P.z * 0.031)) * sin(P.z * 0.047 + 1.3 * sin(P.x * 0.023 + 2.0)); own_ = sin(P.x * 0.31 + P.z * 0.17) * sin(P.z * 0.27 - P.x * 0.13);
    /* here and there a twig is turning: by late summer every beech has a few that are straw yellow already */
    float twig_ = sin(P.x * 3.1 + 2.0 * sin(P.y * 2.3)) * sin(P.z * 2.9 + 1.7 * sin(P.x * 1.9)) * sin(P.y * 3.3 + P.z * 0.7); h *= mix(vec3(1.0), vec3(1.26, 1.0, 0.80), smoothstep(0.28, 0.62, twig_) * near_ * kin * (1.0 - needle));
    /* under a closed roof the light itself is green: there the leaf is the warmer. A tree in the open is plain summer green */
    h *= mix(mix(vec3(1.0, 1.0, 0.98), vec3(1.02, 1.0, 0.98), kin), vec3(0.98, 1.0, 0.98), needle) * (1.0 + (st_ * 0.75 + own_ * 0.5) * mix(vec3(0.07, 0.0, -0.10), vec3(0.11, 0.0, -0.14), kin)); q *= 1.0 + 0.11 * st_ + 0.13 * own_;
    /* nor is one wood much lighter than the next: light and dark in a forest come from the sun, not from the kind */
    q = 0.056 * pow(max(q, 1e-4) / 0.056, mix(0.7, 0.95, near_)) * (1.0 + 0.22 * near_);
    /* and across a valley beech and spruce draw a little together, yet each kind is still told from the other */
    float off = smoothstep(45.0, 230.0, length(P - uCamPos)); q *= mix(1.0, mix(0.74, 1.0, needle), off); h = mix(h, vec3(0.58, 1.0, 0.42), off * 0.30 * needle);
    /* a broad leaf in the sun is a greyed olive, never lime: crowns measured in the reference are far duller than grass, and the farther the more so */
    h = mix(h, mix(vec3(0.65, 1.0, 0.46), vec3(0.58, 1.0, 0.36), kin), (1.0 - needle) * mix(mix(0.42, 0.62, kin), 0.80, off));      /* that holds for crowns seen from the open; under them the leaf is a full green */ h = mix(h, vec3(0.74, 1.0, 0.62), needle * off * 0.35 * (1.0 - kin));
    /* needles: dull, grey with wax, lighter at the young tips than in the heart */
    h = mix(h, mix(vec3(0.62, 1.0, 0.46), vec3(0.70, 1.0, 0.42), off), needle * 0.6); q *= mix(1.0, mix(1.22, 1.02, off) + 0.06 * smoothstep(0.35, 0.95, ao) + K_needleTip * (smoothstep(0.30, 0.90, ao) - 0.5), needle);
    albedo = h * q / dot(h, vec3(0.3, 0.6, 0.1)); }
  /* among other crowns a leaf hangs in dim light that has already been through many: it shows dull and dark, the glow is
     left to those the sun finds */
  albedo = mix(mix(vec3(dot(albedo, vec3(0.3, 0.6, 0.1))), albedo, 0.78) * vec3(1.09, 1.0, 1.0), albedo, kin);      /* seen from the open, in full light, a crown is a greyed yellow olive: a fifth less colour than under the roof, and a little more red. Never lime */
  /* THE CROWN AS A VOLUME: past the near trees the wood has one colour, a muted deep green, a spruce a shade darker and bluer than a beech and no more; every few
     trees differ by a little, and the leaf's own colour is left only as a faint grain. Nothing lime, nothing yellow, nothing black */
  float one_ = max(vol_, 0.50 * (1.0 - kin));      /* a tree by the way keeps more of its own, but belongs to the same wood */
  if (one_ > 0.0) { float grain_ = pow(clamp(dot(albedo, vec3(0.3, 0.6, 0.1)) / 0.056, 0.50, 1.55), mix(0.8, 0.90, vol_)) * mix(1.10, 1.0, vol_);
    vec3 wood_ = mix(vec3(0.0385, 0.0500, 0.0262), vec3(0.0335, 0.0452, 0.0265), needle) * (1.0 + 0.09 * own_ + 0.06 * st_) * mix(vec3(1.0), vec3(1.05, 1.0, 0.93), 0.5 * own_);
    albedo = mix(albedo, wood_ * grain_, one_); }
  if (uGrey > 0.0) albedo = vec3(uGrey);
  if (uSwap == 32) return vec3(length(P - uCamPos) * 0.001);
  if (uSwap == 3) return vec3(sk_shadowLooks(P, uSunDir, 8.0));
  if (uSwap == 1 || uSwap == 2) { SKSurface s; s.P = P; s.N = s.Ng = N; s.albedo = albedo * vec3(0.95, 0.95, 0.92); s.ao = uSwap > 1 ? 1.0 : ao; s.rough = 0.85; s.metal = s.thin = 0.0; return sk_surfaceShadowed(s, dot(N, uSunDir) > -0.05 ? sk_shadowLooks(P, N, 8.0) : 0.0); }
  /* leaves of the sun and leaves of the shade: outside on a crown they are small, thick and yellow green, within broad, thin, darker and bluer. How much of its own crown hangs over a leaf says which it is */
  /* and none of them is painted darker than a living leaf is (K_leafPaint), drawn up and not cut off, so its veins stay */
  { float p_ = dot(albedo, vec3(0.2126, 0.7152, 0.0722)); if (p_ < K_leafPaint) albedo *= mix(1.0, pow(K_leafPaint / max(p_, 0.004), 0.75), K_crownPaint * (1.0 - smoothstep(30.0, 60.0, far_))); }
  albedo *= mix(vec3(1.0), mix(vec3(0.84, 0.94, 1.06), vec3(1.08, 1.03, 0.78), smoothstep(0.18, 0.80, vis)), K_leafTwo * (1.0 - 0.55 * needle));
  vec3 a = albedo * vec3(0.95, 0.95, 0.92), through = a * mix(vec3(1.03, 1.10, 0.78), vec3(1.0, 1.08, 0.76), needle), S = uSunColor * sun / 3.14159265; float leafSun_ = mix(1.0, K_leafSun, max(sk_trueWood(P.xz), K_openLeaf)); S *= leafSun_;      /* the sun on leaves has a number of its own: the one on the floor (K_woodSun) is held down so that litter does not burn white, and crowns must not pay for it */
  /* sky, lit ground, and the sun gone on from leaf to leaf: all of it is in the light worked out for the valley */
  /* leaf over leaf: the dark in the gaps between them, and the thin shadow one lays on the next */
  float gap = 0.72; /* what the eye can no longer tell apart far off is there all the same: a far crown is as dark within as a near one */ { float seen_ = 0.84; sk_contact = 0.0; sk_gi = vec3(0.0); if (far_ < 150.0) seen_ = mix(clamp(sk_screenAO(P) * 1.05, 0.0, 1.0), 0.84, smoothstep(110.0, 150.0, far_)); else sk_terms |= 12;      /* across a field the corner between two leaves is finer than a pixel */ gap = mix(mix(0.72, 0.90, vol_) * mix(1.0, seen_, 0.5), seen_, near_ * (0.95 - 0.35 * needle)); float twig_ = 1.0 - mix(0.80, 0.62, near_) * sk_contact; sun *= twig_; S *= twig_; }
  ao *= gap; S *= 1.0 - 0.15 * among;
  /* the tops and the sunward rims of crowns catch the sun first and warmest, a yellow olive over the cool dark within: much when it stands low, a little at noon */
  { float top_ = smoothstep(0.45, 1.0, tall_) * smoothstep(0.3, 0.9, vis) * smoothstep(20.0, 70.0, far_) * mix(0.5, 1.0, 1.0 - smoothstep(0.25, 0.75, uSunDir.y)); S *= mix(vec3(1.0), vec3(1.13, 1.04, 0.92), top_); }
  /* Light does not die in the first hollow it falls into: a leaf gives on half of what it gets, by its face and through its back, and so do all
     those round it. The sum of all these goings-on is a geometric row, ao / (1 - (1 - ao) * given on) (after Jimenez et al., GTAO, 2016). Green is given on
     the most, so the depth of a crown is a dark green and never a hole */
  vec3 on_ = mix(vec3(0.42, 0.66, 0.24), vec3(0.34, 0.52, 0.30), needle); float ao_ = mix(ao, ao * sqrt(ao), among * (1.0 - 0.6 * smoothstep(60.0, 220.0, far_))) * 0.94 + 0.06; /* A bush is another matter than a crown: its leaves hang down to the ground on every side, nothing comes in from below, so a step into it dusk begins. The least that was right
     for a crown lit it from rim to heart alike, and one saw a wall of leaves and no inside */
  float bush_ = uOccOn > 0.5 ? (1.0 - 0.80 * needle) * (1.0 - smoothstep(2.4, 5.5, P.y - roof_.a)) * (1.0 - smoothstep(50.0, 110.0, far_)) : 0.0, dusk_ = mix(1.0, K_bushHeart + (1.0 - K_bushHeart) * smoothstep(0.10, 0.62, ao) * mix(0.78, 1.0, smoothstep(0.2, 2.0, P.y - roof_.a)), bush_);
  ao_ = max(ao_, mix(mix(mix(0.40, 0.16, bush_), K_crownHeartFar, smoothstep(12.0, 32.0, far_)) * among, mix(K_farHeart, min(K_farHeart, 0.34), smoothstep(160.0, 600.0, far_)), vol_)); vec3 leaves_ = ao_ / (1.0 - (1.0 - ao_) * on_) * 1.08; SKWorld w = sk_world(P);
  /* the cells of the valley's light are metres wide: one that lies in a thicket answers with night for every leaf in it. Some sky always finds its way down between leaves, so there is a least */
  vec3 least_ = dot(sk_upSky(), vec3(0.2126, 0.7152, 0.0722)) * uSkyK * vec3(0.84, 1.02, 0.80) * mix(0.13, 0.20, clamp(N.y * 0.5 + 0.5, 0.0, 1.0)) * mix(1.0, K_crownLeastFar, among * smoothstep(10.0, 30.0, far_) * (1.0 - smoothstep(150.0, 300.0, far_)));
  vec3 up = normalize(N + vec3(0.0, 0.35, 0.0)), sky_ = max(sk_ambient(w, P, up), least_), lit = (a * sky_ + (uSwap == 12 ? vec3(0.0) : through * mix(0.9, 0.8, among) * (far_ > 150.0 ? sky_ * 0.62 : mix(sk_ambient(w, P, -up), sky_ * 0.62, smoothstep(110.0, 150.0, far_))))) * leaves_ * mix(vec3(1.0), mix(vec3(0.69, 0.92, 0.70), vec3(1.0, 1.22, 1.02), needle), among) * sk_valley(P)      /* measured on a photograph of a beech wood: a leaf in the shade gives 54 parts red to 100 green, one in the sun 67 to 72 */ + a * sk_gi * 0.8 * near_;
  /* looked at from within, the wood darkens with every row of stems: what is lit far in is a bough here and there */
  float in_ = smoothstep(0.6, 1.0, roof_.r) * (1.0 - smoothstep(0.75, 1.05, tall_)), bough_ = sk_poolBough(P, uSunDir), inw_ = in_ * sk_trueWood(P.xz) * (1.0 - K_poolTear * smoothstep(0.40, 0.85, tall_));      /* the top of a crown stands in the sun anyway: a hole in the roof has its say only under the roof */
  S *= mix(1.0, 1.08, among * near_ + among * (1.0 - near_) * 0.6) * mix(1.0, mix(K_poolShade, K_poolCrown, bough_), inw_ * smoothstep(9.0, 32.0, far_)); shadow *= mix(1.0, mix(0.3, 1.0, bough_), inw_ * smoothstep(9.0, 32.0, far_)); S *= mix(1.0, mix(0.28, 0.72, vol_), sink_); shadow *= mix(1.0, 0.15, sink_); lit *= mix(vec3(1.0), mix(vec3(0.46, 0.48, 0.50), vec3(0.84, 0.86, 0.86), vol_), sink_); lit *= 1.0 - K_crownDim * in_ * smoothstep(12.0, 34.0, far_) * (1.0 - smoothstep(120.0, 260.0, far_));      /* and the brightest of them there are three stops over the middle, not four */
  /* A wooded hill is far darker than the leaves it is made of: one sees into the gaps between the crowns, and the farther off, the more of that dark goes into every point (a beech leaf gives back ten parts of a
     hundred, a whole beech wood from afar four or five). Lit as single trees are, the hills stood three times as bright as the trees before them and looked as if milk lay on them */
  { float hill_ = mix(1.0, K_farWood, smoothstep(90.0, 520.0, far_)); lit *= hill_; S *= hill_; }
  /* A crown is dark within from wherever one looks at it. Near by single leaves say so; from twenty steps on that was lost, every point of the crown got the same share of the sky, and the trees at the edge of a wood stood
     there like cut felt. How many metres of leaves lie between here and the sun is known already (tr_deep): the same number dims the sky in the depth of the crown. No further look at any map */
  { float core_ = smoothstep(0.02, 0.62, max(shadow, 0.0) * (0.35 + 0.65 * vis)) ; float least_c = mix(K_farCore, 1.0, 0.55 * needle); lit *= mix(1.0, least_c + (1.0 - least_c) * core_, smoothstep(8.0, 22.0, far_) * (1.0 - smoothstep(260.0, 700.0, far_))); }
  lit *= dusk_; S *= mix(1.0, dusk_, 0.35);
  /* a tree that stands in open land has the whole sky round it: its shaded side is dim and cool, and never a black cut-out before the sunlit meadow (as tr_crownFar has it for the trees beyond) */
  { float outer = (1.0 - sk_inWood(uCamPos.xz)) * (1.0 - 0.6 * among); if (outer > 0.0) { vec3 up_ = sk_upSky() * uSkyK; lit += a * outer * K_outSky * mix(0.8, 1.9, needle) * mix(vec3(dot(up_, vec3(0.2126, 0.7152, 0.0722))), up_, 0.55) * (0.34 + 0.66 * smoothstep(-0.7, 0.9, N.y)) * mix(0.7 * K_outHeart, 1.0, smoothstep(0.05, 0.75, ao)) * sk_valley(P); } }
  /* From fifteen steps on a crown is read by its boughs: each is light where its outer leaves stand and dark in the gaps behind them. The hollows (ao) know where those are, so the sun is dealt out by them, and the whole of it
     is held lower than on a single leaf: what burned there was pale, one tone from rim to rim, and one seemed to look through the tree */
  float carve_ = 1.0; { float c_ = smoothstep(12.0, 30.0, far_) * (1.0 - smoothstep(170.0, 320.0, far_)) * (1.0 - 0.55 * needle); carve_ = mix(1.0, K_crownMid * mix(1.0, clamp(pow(clamp(ao / 0.46, 0.0, 1.6), 1.6), 0.10, 1.45), K_crownCarve), c_); S *= carve_; }
  if (K_deepShade > 0.0) { float deep_ = smoothstep(0.03, 0.40, ao); lit *= mix(vec3(1.0), pow(vec3(deep_ * 0.93 + 0.07), vec3(1.15, 0.95, 1.25)), K_deepShade * mix(0.35, 1.0, bush_) * (1.0 - smoothstep(60.0, 140.0, far_))); }      /* the heart of a bush: outer leaves light, inner ones dark */
  lit *= 1.0 + K_needleNear * needle * (1.0 - smoothstep(6.0, 24.0, far_));
  /* THE DEPTH OF A CROWN. What the sun loses on its way in is not gone: it goes on from leaf to leaf, greener with each, and fills the crown. How much of it there is at this spot the cells know already (w, read above): much
     beside a lit bough, little in a thicket. So the dark in a crown is a deep green with its drawing in it, and no least light is laid over anything */
  /* In the open the sky already fills the gaps between twigs. Only in a stand
     of trees does a leaf receive the full bounce from surrounding crowns. */
  if (K_crownInner > 0.0) lit += a * vec3(0.80, 1.0, 0.66) * dot(vec3(w.r.x, w.g.x, w.b.x), vec3(0.2126, 0.7152, 0.0722)) * K_crownInner * mix(0.4, 1.0, among) * w.k * (0.22 + 0.78 * ao) * (0.75 + 0.25 * N.y) * mix(0.6, 1.0, kin) * (1.0 - smoothstep(60.0, 160.0, far_));
  /* a spruce by a house or in a field: its outer twigs stand before the whole sky, and it showed them as black as its heart */
  if (K_needleRim > 0.0 && needle > 0.0) lit += a * dot(sk_upSky(), vec3(0.2126, 0.7152, 0.0722)) * uSkyK * vec3(0.86, 1.0, 0.94) * K_needleRim * needle * (1.0 - sk_trueWood(P.xz)) * smoothstep(0.12, 0.70, ao) * (0.35 + 0.65 * smoothstep(-0.5, 0.9, N.y)) * 0.30;
  sk_terms |= 16 | 32; vec3 rest_ = lit;      /* its gleam is dimmed by the same shade, and it glows only where the sun gets in */
  /* A tree in the open is light on its sunny side and dim within. The glow through its leaves and the light of the sky knew nothing of how deep a leaf hangs, so an airy birch
     shone alike from rim to heart; and a leaf turned from the sun got nothing at all and stood there black. Now the depth counts for all three, and the sun wraps round a thin leaf */
  float open_ = (1.0 - among) * (1.0 - vol_), deep_ = mix(1.0, 0.42 + 0.58 * smoothstep(0.08, 0.75, vis), open_); lit *= deep_ * mix(1.0, K_openBody, open_ * smoothstep(9.0, 26.0, far_)); S *= mix(1.0, K_needleSun, needle * (1.0 - vol_) * (1.0 - 0.6 * among));
  lit += a * S * mix(max(NoL, 0.0) * 0.95 + 0.03, pow(clamp(NoL * 0.55 + 0.45, 0.0, 1.0), 1.5), max(K_farWrap * max(vol_, 0.62 * open_), K_crownCalm * smoothstep(16.0, 44.0, far_)));
  /* Reflection and transmission share the same shadow and the same path through the crown. */
  float lamp = (1.0 - uGlowOff) * vis * shadow * 0.74 * cloud * (clamp(0.20 - NoL * 0.8, 0.0, 0.9) * 0.32 * mix(1.0, K_crownLamp, smoothstep(10.0, 26.0, far_)) + against * 1.95 * (0.4 + 0.6 * smoothstep(0.35, -0.25, NoL))) * (1.0 - 0.6 * needle); if (uShow == 12) return vec3(lamp * 0.5);
  lamp *= carve_; if (uSwap == 17) lamp = 0.0;
  /* Seen from outside a whole crown stands before the sun, not one leaf: what comes through is the thin rim of it, and the deeper a spray hangs the less. Every leaf had its full glow at any distance, and the first trees of a wood stood there as if chalked */
  { float g_ = smoothstep(8.0, 24.0, far_) * step(0.001, 1.0 - K_edgeGlow); lamp *= mix(1.0, mix(1.0, K_edgeGlow, kin) * smoothstep(0.10, 0.95, clamp(shadow * 1.25, 0.0, 1.0)) * mix(0.25, 1.0, smoothstep(0.15, 0.80, ao)) * 1.15, g_); }
  lit += a * mix(vec3(1.05, 1.11, 0.72), vec3(0.96, 1.08, 0.72), needle) * mix(vec3(1.0), vec3(1.05, 1.12, 0.80), kin * (1.0 - needle)) * uSunColor / 3.14159265 * lamp * leafSun_ * K_backGlow * mix(mix(mix(vec3(0.34, 0.40, 0.46), vec3(0.41, 0.40, 0.22), K_farWarm) * K_farGlow, vec3(1.0), kin), mix(vec3(0.22), vec3(0.23, 0.22, 0.13), K_farWarm) * K_farGlow, smoothstep(24.0, 85.0, far_));
  if (uShow > 12) return uShow == 13 ? a : uShow == 14 ? a * S * max(NoL, 0.0) : uShow == 15 ? rest_ : uShow == 16 ? a * mix(vec3(1.06, 1.22, 0.62), vec3(0.94, 1.10, 0.66), needle) * uSunColor * lamp : uShow == 17 ? vec3(0.5, needle > 0.5 ? 0.5 : 1.0, distance(uCamPos, P) > 300.0 ? 1.0 : 0.0) : sk_ambient(w, P, vec3(0.0, uShow == 18 ? 1.0 : -1.0, 0.0));
  if (uShow == 8) return vec3(sk_seen(rest_ / max(a, vec3(1e-4)) * 0.5));
  if (uShow > 0 && uShow != 6 && uShow != 7) return sk_shown(lit - rest_, rest_, ao, sun, a * uSunColor / 3.14159265 * max(NoL, 0.0));
  /* THE SUN GOES THROUGH. A leaf passes on about as much as it throws back, and what is handed on goes forward: it fades with the metres of leaves far slower than the straight sun does (the octaves by which clouds
     are lit: Wrenninge, 2013). Near crowns had only a narrow glow about the sun, a quarter of what a leaf passes, and nothing beyond the first leaf: the rim burned lemon and one step behind it was night. So: a leaf
     with the sun at its back is lit through, wherever one stands; and the depth of the crown is filled with a soft green light that falls evenly from the sunny side to the lee */
  if (uSunDir.y > -0.05 && uSwap != 18) { float hang_ = mix(1.0, 0.45, sink_) * mix(1.0, K_leafWood, inw_ * smoothstep(9.0, 32.0, far_)); vec3 S0 = uSunColor * cloud * leafSun_ / 3.14159265 * hang_ * mix(1.0, K_farWood, smoothstep(90.0, 520.0, far_));
    float first_ = clamp(vis * shadow * 1.1, 0.0, 1.0) * (0.10 + 0.90 * clamp(-NoL, 0.0, 1.0)) * mix(1.0, 0.55, needle) * mix(1.0, sqrt(carve_), 0.5);
    float next_ = pow(clamp(vis, 0.0, 1.0), 0.42) * clamp(tr_soft, 0.0, 1.0) * (0.35 + 0.65 * smoothstep(0.02, 0.55, ao)) * mix(0.80, 1.55, into_ * into_) * (0.80 + 0.20 * N.y);
    lit += a * S0 * (vec3(0.98, 1.06, 0.74) * first_ * K_leafPass + mix(vec3(0.52, 0.66, 0.38), vec3(0.42, 0.52, 0.34), needle) * next_ * K_leafOn); }
  /* the wax: a whole group of leaves turned to the sun gleams together */
  vec3 H = normalize(V + uSunDir); float g = max(dot(N, H), 0.0); g *= g; g *= g; g *= g;
  lit += uSunColor * sun * smoothstep(0.35, 0.8, vis) * g * 0.0038 * (1.0 - 0.7 * among) * (1.0 - smoothstep(15.0, 40.0, far_)) * (1.0 - 0.6 * needle) * smoothstep(0.0, 0.3, NoL);
  return lit;
}`;
  /* A CROWN FROM AFAR. Not leaves but one body of them. The sun goes in, and what is left of it falls with every metre (sun: what came through this crown, worked out from its round by who draws it);
     what it loses is not gone but handed on from leaf to leaf and fills the depth with a dim green (the second and third going-on, as clouds are lit); the sky comes in from above. Its neighbours throw
     their shade on it whole. So there is one lit side, one long passage and one dark side, and the grain of the leaves lies evenly over all three */
  SK.GLSL_CROWN_FAR = `
vec3 tr_crownFar(vec3 P, vec3 N, vec3 V, vec3 albedo, float open, float sun, float needle){
  const vec3 w_ = vec3(0.2126, 0.7152, 0.0722); float d = length(P - uCamPos);
  vec4 roof = uOccOn > 0.5 ? sk_occ(P.xz) : vec4(0.0); float among = max(roof.r, 0.85 * sk_inWood(P.xz)), tall = (P.y - roof.a) / max(roof.b, 5.0);
  float own_ = sin(P.x * 0.31 + P.z * 0.17) * sin(P.z * 0.27 - P.x * 0.13), st_ = sin(P.x * 0.052 + 1.7 * sin(P.z * 0.031)) * sin(P.z * 0.047 + 1.3 * sin(P.x * 0.023 + 2.0));
  float outer = 1.0 - sk_inWood(uCamPos.xz), grain = pow(clamp(dot(albedo, vec3(0.3, 0.6, 0.1)) / 0.056, mix(0.45, 0.22, outer), mix(1.8, 2.6, outer)), mix(0.8, 1.0, outer));
  vec3 a = mix(vec3(0.029, 0.0442, 0.0222), vec3(0.0285, 0.0375, 0.0240), needle) * grain * (1.0 + 0.12 * own_ + 0.07 * st_) * mix(vec3(1.0), vec3(1.07, 1.0, 0.94), 0.6 * own_);
  a = sk_fresh(a, (1.0 - sk_inWood(uCamPos.xz)) * (1.0 - smoothstep(30.0, 140.0, d)));      /* colour goes with every hundred steps, it never grows */
  /* from open land a wood is a crowd of single trees, a yellow one beside a blue one, and its leaves are as light as leaves are */
  if (outer > 0.0) { vec2 j_ = floor(P.xz / 7.0 + 0.8 * vec2(sin(P.z * 0.21), sin(P.x * 0.19))); vec2 h_ = fract(sin(vec2(dot(j_, vec2(127.1, 311.7)), dot(j_, vec2(269.5, 183.3)))) * 43758.5453) - 0.5; a *= mix(vec3(1.0), K_outPaint * mix(K_outBush, 1.0, smoothstep(1.5, 7.0, P.y - roof.a)) * (1.0 + 0.34 * K_outKinds * h_.x) * mix(vec3(1.0), h_.y > 0.0 ? vec3(1.13, 1.0, 0.86) : vec3(0.90, 1.0, 1.10), K_outKinds * abs(h_.y) * 1.6), outer); }
  if (uGrey > 0.0) a = vec3(uGrey);
  /* The model already accounts for this crown. Compare it with the shadow at the
     receiver so even a neighbour closer than the radius of the crown can occlude it. */
  float high0_ = smoothstep(0.2, 0.9, tall);
  float other = tr_deep(P, 0.55), cloud = sk_cloud(P), NoL = dot(N, uSunDir);
  float t1 = min(sun, other), t2 = pow(sun, 0.35) * mix(other, pow(max(other, 0.0), 0.45), K_farOn);
  /* the sun comes to a crown among others through holes in the roof: here a bough stands in it whole, the next not at all. The soft look above gives both the mean, and the rows behind one another were one dark felt */
  { float k = K_crownFleck * sk_trueWood(P.xz) * sk_inWood(uCamPos.xz) * smoothstep(0.35, 0.8, among) * (1.0 - smoothstep(120.0, 260.0, d)) * (1.0 - K_poolTear * smoothstep(0.40, 0.85, tall)); float f = sk_poolBough(P, uSunDir); t1 *= mix(1.0, mix(mix(K_poolShade * 1.4, 1.0, f), 0.45 + 1.9 * f, K_poolTwice), k); t1 += K_poolTwice * k * f * 0.30 * K_poolCrown * sun * smoothstep(0.01, 0.20, other + 0.06 * high0_); }
  /* the same as under THE DEPTH OF A CROWN near by: outer leaves of a bough take the sun, the gaps between boughs do not (K_crownCarve), and the whole is held under what burns pale (K_crownMid) */
  { float c_ = K_crownMid * mix(1.0, clamp(pow(clamp(open / 0.52, 0.0, 1.6), 2.2), 0.06, 1.5), K_crownCarve), w_ = (1.0 - 0.55 * needle) * (1.0 - smoothstep(170.0, 320.0, d));
    /* Seen from open land this went out at three hundred metres: near trees had light boughs and dark gaps, the wood behind them was one even felt (owner, 17 December). It goes on now, told by how open the spot is and by how much sun gets there through its own crown */
    float o_ = K_outCarve * outer * smoothstep(60.0, 200.0, d), g_ = clamp(open / K_outMid, 0.0, 1.35) * clamp(sun / 0.42, 0.0, 1.35); float f_ = mix(1.0, clamp(pow(g_, 1.5), 0.03, 1.7), min(o_, 1.0));
    t1 *= mix(mix(1.0, c_, w_), f_, min(o_, 1.0)); t2 *= mix(mix(1.0, mix(1.0, c_, 0.7), w_), mix(1.0, f_, 0.6), min(o_, 1.0)); }
  vec3 on = mix(vec3(0.50, 0.66, 0.26), vec3(0.40, 0.54, 0.32), needle), S = uSunColor * cloud / 3.14159265 * mix(1.0, K_leafSun, max(sk_trueWood(P.xz), K_openLeaf * (1.0 - smoothstep(150.0, 500.0, d))));
  vec3 lit = S * t1 * mix(0.26, 1.0, smoothstep(-0.45, 0.95, NoL)) * K_crownSun * mix(1.0, K_outSun, outer) + S * on * t2 * K_crownOn;
  float into = pow(clamp(dot(-V, uSunDir), 0.0, 1.0), 4.0); lit += S * vec3(0.90, 0.96, 0.50) * into * t1 * smoothstep(0.25, 0.85, open) * (1.0 - 0.6 * needle) * K_crownBack * mix(0.55, 1.0, max(sk_inWood(uCamPos.xz), K_openLeaf));      /* only through the outer leaves: what is left of the sun there (t1) times how far out the spot lies (open). No crown ever glows whole */
  /* a wood is open to the sky at its roof only: the farther down among the neighbours, the less of it */
  float high = mix(1.0, smoothstep(-0.15, 0.95, tall), 0.75 * smoothstep(0.25, 0.8, among)), see = mix(K_crownDeep, 1.0, open) * mix(0.45, 1.0, high);
  vec3 sky = sk_ambient(sk_world(P), P, normalize(N + vec3(0.0, 0.7, 0.0))), least = dot(sk_upSky(), w_) * uSkyK * vec3(0.90, 1.0, 0.98) * 0.30; sky = max(sky, least);
  lit += mix(vec3(dot(sky, w_)) * vec3(0.90, 1.0, 1.10), sky, 0.35) * see * K_crownDay * sk_valley(P);
  if (outer > 0.0) { vec3 up_ = sk_upSky() * uSkyK; lit += outer * K_outSky * mix(vec3(dot(up_, w_)), up_, 0.55) * (0.34 + 0.66 * smoothstep(-0.7, 0.9, N.y)) * mix(K_outHeart, 1.0, open) * mix(0.5, 1.0, high) * sk_valley(P); }
  if (K_crownInner > 0.0) { SKWorld c_ = sk_world(P); lit += vec3(0.80, 1.0, 0.66) * dot(vec3(c_.r.x, c_.g.x, c_.b.x), w_) * K_crownInner * mix(0.4, 1.0, among) * c_.k * (0.22 + 0.78 * open) * (0.75 + 0.25 * N.y) * max(among * sk_trueWood(uCamPos.xz), 0.6 * K_openLeaf) * (1.0 - smoothstep(60.0, 160.0, d)); }
  { float back = smoothstep(0.10, 0.90, N.y); lit += dot(sk_upSky(), w_) * uSkyK * vec3(0.96, 1.0, 0.98) * back * back * open * open * high * K_crownTop; }
  lit *= mix(1.0, mix(1.0 - K_cloudHill, 1.0, cloud), smoothstep(250.0, 700.0, d));      /* the shadow of a cloud on a far slope takes the bright part of its sky as well: told by the sun alone it was not seen at all */
  vec3 c = a * lit * mix(1.0, mix(1.0, mix(K_farWood, K_outWood, outer), 0.35), smoothstep(160.0, 700.0, d)); c.r = min(c.r, c.g * 0.98);      /* in the last sun a leaf turns golden, never brown */
  if (K_crownMint < 1.1) { float s_ = clamp(1.6 * t1, 0.0, 1.0); c.b = min(c.b, c.g * mix(K_crownMint, K_crownMint * 0.74, s_)); c.r = max(c.r, c.g * mix(0.0, K_leafSunR - 0.02, s_)); }      /* and no crown is mint: the sky that lies on it is blue, what comes back off leaves is not */
  if (uShow > 0) return uShow == 13 ? a : uShow == 1 ? a * S * t1 : uShow == 2 ? a * (lit - S * t1) : uShow == 3 ? vec3(open) : uShow == 4 ? vec3(other) : c;
  return c;
}`;
  SK.GLSL_EVALUATE = `
/* What grows in the open has more colour in its leaf than what grows under trees: thick, full of sap, yellow green. Measured (docs/grafika/06): grass, bushes and leaves in the sun of a village should have a chroma of 25 to 32 and had
   12 to 22. It is in the paint, so the sun brings it out and nothing else turns */
vec3 sk_fresh(vec3 a, float k){ float g_ = smoothstep(0.96, 1.12, a.g / max(a.r, 1e-4)) * smoothstep(1.0, 1.25, a.g / max(a.b, 1e-4)) * k * K_openGreen; if (g_ <= 0.0) return a; float l = dot(a, vec3(0.2126, 0.7152, 0.0722)); vec3 c = max(vec3(l) + (a - vec3(l)) * (1.0 + g_), vec3(0.0)); c.b = max(c.b, 0.16 * l); return c * l / max(dot(c, vec3(0.2126, 0.7152, 0.0722)), 1e-5); }
${SK.GLSL_LEAF_LIGHT}
#ifndef NO_CROWNS
${SK.GLSL_CROWN_FAR}
#endif
${SK.GLSL_NOOK}
/* A leaf has a skin of wax: it is green only where it does not shine. It mirrors four parts of a hundred looked at straight and nearly all seen aslant, like every thing that is no metal; what it
   mirrors under trees is dark leaves, and here and there a hole of sky between them, so in a wood one leaf flashes silver and its neighbour does not. The sun lies on it as a soft patch.
   Laid on last, over the green: a gleam has the colour of the light, not of the leaf. rough: beech and bilberry 0.42, nettle and fern 0.6 */
vec3 sk_wax(vec3 P, vec3 N, vec3 V, float sun, float ao, float rough, float far_){
  float near_ = 1.0 - smoothstep(16.0, 42.0, far_); if (near_ <= 0.0) return vec3(0.0); vec3 w_ = vec3(0.2126, 0.7152, 0.0722);
  float NoV = clamp(dot(N, V), 0.04, 1.0); vec3 R = reflect(-V, N), gives = sk_envBRDF(vec3(0.04), rough, NoV), about = vec3(dot(sk_ambient(sk_world(P), P, R), w_)) * vec3(0.88, 1.0, 0.72);
  float hole = 0.0; if (R.y > 0.02) { vec3 D = normalize(R + vec3(0.0, 0.12, 0.0)); vec2 l = sk_leaves(P, D); float fine = 0.5 + 0.5 * sin(P.x * 5.1 + D.x * 23.0 + 1.7 * sin(P.z * 4.3 + D.z * 19.0)) * sin(P.z * 5.7 + D.z * 21.0 + 1.3 * sin(P.x * 3.9)); hole = smoothstep(0.02, 0.30, R.y) * mix(1.0, exp(-0.75 * l.x) * mix(0.05, 1.25, fine * fine), smoothstep(0.05, 0.4, l.x)); }
  vec3 sky = textureLod(uSkyCube, vec3(R.x, max(R.y, 0.05), R.z), 2.0 + rough * 5.0).rgb * uSkyK; sky = dot(sky, w_) * vec3(0.97, 1.0, 0.80); sky = min(sky, about * mix(3.2, 40.0, 1.0 - sk_inWood(P.xz)));      /* under a roof of leaves no hole is the whole sky: never more than three times what stands about it */
  vec3 c = mix(about, max(sky, about), clamp(hole, 0.0, 1.0)) * gives * clamp(ao * 1.15, 0.0, 1.0) * K_waxSky;
  float NoL = dot(N, uSunDir); if (NoL > 0.0 && sun > 0.0) { vec3 H = normalize(V + uSunDir); float a = rough * rough; c += uSunColor * sun * NoL * min(sk_ggx(max(dot(N, H), 0.0), a) * sk_smith(NoV, NoL, a), 1.6) * sk_fresnel(vec3(0.04), max(dot(V, H), 0.0)) * K_waxSun; }
  return c * near_;
}
/* The gleam of a bush or a herb. Its leaves are turned every way about their twig, and the normal kept for them is mostly the round of the whole plant: asked with that, every leaf on top was the same
   mirror held aslant to the sky, and the whole top of a bush lay under one pale glaze in sun and shade alike (owner, 19 December: "the reflection is covering all of them, not just some edges").
   So: the leaves one sees face one a little more than the round says, which takes the glare of grazing light away; and only some of them, leaf-sized patches, catch the sun and the sky, the rest
   stay green. From some steps on, where a leaf is finer than the eye, their mean is left: about half the old gleam */
vec3 sk_waxLeaf(vec3 P, vec3 N, vec3 V, float sun, float ao, float rough, float far_){
  float a = sin(P.x * 61.0 + 2.3 * sin(P.z * 47.0 + P.y * 29.0)) * sin(P.z * 59.0 + 1.9 * sin(P.y * 53.0 - P.x * 23.0)), b = sin(P.y * 43.0 + 2.0 * sin(P.x * 19.0 - P.z * 17.0)), n = 0.5 + 0.34 * a + 0.16 * b;
  float few = mix(smoothstep(0.54, 0.80, n) * 2.0, 0.5, smoothstep(9.0, 28.0, far_));
  return few <= 0.0 ? vec3(0.0) : sk_wax(P, normalize(N + V * 0.55), V, sun, ao, rough, far_) * few;
}
/* a gleam laid on a leaf: never much more than what the leaf gives anyway (top), part of its colour the leaf's own, and faint (into) where one looks towards the sun */
vec3 sk_laid(vec3 lit, vec3 g, float top, float into, vec3 V){ const vec3 w = vec3(0.2126, 0.7152, 0.0722); float l0 = max(dot(lit, w), 1e-5), g0 = dot(g, w); g *= mix(1.0, into, smoothstep(0.05, 0.80, dot(-V, uSunDir))) / (1.0 + g0 / (l0 * top)); return lit + mix(g, dot(g, w) * lit / l0, 0.5); }
/* Leaf lies over leaf. In a herb or a young bush, sun or not, one leaf stands in the light and the next behind it in its shade, and what the first lets through the second swallows. The map of shadows is too coarse for that from
   a few steps on: every leaf of a nettle shone alike, and the plant stood there like a lamp. Patches as large as a leaf, which run into their mean when they grow finer than the picture */
/* bark in a wood is tan, never slate; moss on it stays moss */
vec3 sk_barkTan(vec3 a, vec3 P){ return mix(vec3(1.0), mix(vec3(1.0), vec3(1.20, 0.985, 0.84), K_barkWarm), smoothstep(1.12, 1.0, a.g / max(a.r, 1e-4)) * sk_inWood(P.xz)); }
float sk_leafOver(vec3 P, float ao, float far_){ float a = sin(P.x * 57.0 + 1.9 * sin(P.z * 41.0 + P.y * 23.0)) * sin(P.z * 53.0 + 1.7 * sin(P.y * 47.0 - P.x * 19.0)), b = sin(P.y * 39.0 + 2.1 * sin(P.x * 17.0 - P.z * 13.0)), n = 0.5 + 0.34 * a + 0.16 * b;
  float hid = smoothstep(0.30, 0.62, n + 0.35 * (ao - 0.6)); return mix(hid, 0.5 * smoothstep(0.1, 0.8, ao) + 0.12, smoothstep(45.0, 110.0, far_)); }
/* Twenty steps off one no longer sees the gleam of a single leaf, but the crown still has it: thousands of small mirrors, each turned a little otherwise, add up to one broad soft sheen that lies on its
   top and on the flanks turned to the sun, and from every side a faint one of the sky. Near by the wax of each leaf says it (above); it ended at forty steps and the crowns beyond stood there like cut felt.
   The lobe is as wide as the leaves are strewn. Light of the sun only where the sun comes; that of the sky only as far as the twig sees it; its colour a little warmer than the sky, or crowns turn grey */
vec3 sk_sheen(vec3 N, vec3 V, float sun, float ao, float high_, float needle, float far_){
  float k = smoothstep(13.0, 32.0, far_) * mix(1.0, 0.30, smoothstep(55.0, 190.0, far_)) * (1.0 - 0.45 * needle); if (k <= 0.0) return vec3(0.0);
  float NoV = clamp(dot(N, V), 0.08, 1.0), NoL = dot(N, uSunDir), up_ = smoothstep(-0.25, 0.95, N.y), rim_ = 1.0 - NoV; rim_ *= rim_; rim_ *= rim_;
  vec3 c = vec3(0.98, 1.0, 0.84) * dot(sk_upSky(), vec3(0.2126, 0.7152, 0.0722)) * uSkyK * (0.026 + 0.085 * rim_) * up_ * ao * ao * (0.25 + 0.75 * high_) * K_sheenSky;
  if (NoL > 0.0 && sun > 0.0) { vec3 H = normalize(V + uSunDir); float a = mix(0.42, 0.55, smoothstep(30.0, 90.0, far_)); c += uSunColor * sun * NoL * sk_ggx(max(dot(N, H), 0.0), a) * sk_smith(NoV, NoL, a) * sk_fresnel(vec3(0.04), max(dot(V, H), 0.0)) * (0.45 + 0.55 * high_) * K_sheenSun; }
  return c * k;
}
/* One place, one shade. Leaves of young trees, herbs, grass and ground each come to their light by their own road, and under one and the same tree some ended up three times as bright as
   their neighbours. Here they are held to what the place itself holds: what stands out above it in the shade is pressed down to it, its drawing kept; where the sun comes in it may shine */
/* What comes down through thousands of leaves, from every side at once: one rule for the crowns of old trees, for young beeches and for what grows at their feet. Only the small ones had it,
   and so at one and the same place a young beech gave four times the light of the crown over it: one a lamp, the other a black cut-out. high_: 1 for leaves held up in the air, 0 for what lies low */
vec3 sk_underLeaves(vec3 P, vec3 N, float ao, float sun, float high_){
  return dot(sk_upSky(), vec3(0.2126, 0.7152, 0.0722)) * uSkyK * vec3(1.0, 1.02, 0.80) * K_underLeaf * (1.0 + high_ * smoothstep(0.25, 1.1, P.y - sk_occ(P.xz).a)) * sk_inWood(P.xz) * mix(0.42 + 0.58 * ao, 0.14 + 0.86 * ao, high_) * mix(0.66 + 0.34 * N.y, 0.56 + 0.44 * N.y, high_) * (1.0 - 0.5 * min(sun, 1.0));
}
/* A stem in the shade is no flat board: one side looks to the opening the light comes from, the other into the dark of the wood. The cells know the way the light comes from, but lit a round stem so evenly that it read as grey card */
float sk_stemRound(vec3 P, vec3 N, float sun){
  SKWorld w = sk_world(P); vec3 d = w.g.yzw / max(w.g.x, 1e-5) * 2.6 + vec3(uSunDir.x, 0.0, uSunDir.z) * 0.30; d.y *= 0.4; d /= max(length(d), 1.0);
  return mix(1.0 + K_stemRound * dot(N, d) * (1.0 - 0.6 * abs(N.y)), 1.0, clamp(sun, 0.0, 1.0));
}
vec3 sk_oneShade(vec3 lit, vec3 colour, vec3 P, float sun, float far_){
  if (uShow != 0 || uOccOn < 0.5) return lit; vec4 oc = sk_occ(P.xz); float in_ = sk_inWood(P.xz) * (1.0 - smoothstep(2.5, 6.0, P.y - oc.a)) * (1.0 - smoothstep(30.0, 60.0, far_)) * (1.0 - smoothstep(0.02, 0.22, sun)); if (in_ <= 0.0) return lit;
  vec3 w_ = vec3(0.2126, 0.7152, 0.0722); float has = dot(lit, w_) / max(dot(colour, w_), 0.012), place = dot(sk_ambient(sk_world(P), P, vec3(0.0, 1.0, 0.0)), w_) * K_shadeTop;
  return has > place ? lit * mix(1.0, (place + (has - place) * 0.22) / has, in_) : lit;
}
/* how brown a thing is: litter, earth, rotten wood 1; stone, beech bark, leaves 0 */
float sk_tawnyOf(vec3 a){ return smoothstep(1.08, 1.30, a.r / max(a.g, 1e-4)) * smoothstep(1.05, 1.45, a.g / max(a.b, 1e-4)); }
/* Light that lies among brown things goes from one to the next and loses blue and green each time: the deeper the shade, the deeper the brown. Lightness stays */
vec3 sk_deepBrown(vec3 lit, vec3 colour, float tawny, float sun){ float k = K_litterDeep * tawny * (1.0 - clamp(sun, 0.0, 1.0)); if (k <= 0.0) return lit; const vec3 w = vec3(0.2126, 0.7152, 0.0722);
  vec3 t = pow(max(colour, vec3(1e-4)) / max(colour.r, 1e-4), vec3(k)), c = lit * t; return c * dot(lit, w) / max(dot(c, w), 1e-6); }
/* what the crowns overhead throw down on a thing under them (06b, sk_overhead): green, broad and soft, from the side where the roof is bright. It comes from all over the roof, so it reaches into every hollow a little, and a wood with
   few holes over it has less of it, though not in the same measure (the root): its leaves are lit from above as well. Brown things give it back brown (see above) */
vec3 sk_roofGlow(vec3 P, vec3 N, float ao, float sun, vec3 tint){ if (K_roofGlow <= 0.0 || uOccOn < 0.5) return vec3(0.0); float in_ = sk_trueWood(P.xz); if (in_ <= 0.0) return vec3(0.0); vec4 c = sk_overhead(P);
  float l = length(c.yzw), side = l > 1e-5 ? 1.0 + K_roofSide * dot(normalize(c.yzw / l + vec3(0.0, 0.6, 0.0)), N) : 1.0; return tint * sqrt(c.x * 0.7) * side * K_roofGlow * in_ * (0.62 + 0.38 * ao) * (1.0 - 0.8 * min(sun, 1.0)); }
/* a spot of sun on the litter is a warm lamp that stands on the ground: foot of a stem, flank of a stone. The cells hold it (more red than green arrives there), what they say is only spoken clearly */
vec3 sk_spotWarm(vec3 P, vec3 N, float ao, float sun){ if (K_spotWarm <= 0.0 || uOccOn < 0.5) return vec3(0.0); SKWorld w = sk_world(P); vec3 from = w.r.yzw; float l = length(from);
  return vec3(1.22, 0.95, 0.58) * max(w.r.x - 0.92 * w.g.x, 0.0) * K_spotWarm * w.k * ao * (1.0 - min(sun, 1.0)) * (l > 1e-6 ? clamp(0.6 + 0.8 * dot(from / l, N), 0.0, 1.4) : 0.6) * sk_trueWood(P.xz); }
struct SKMatter { SKSurface s; int kind; float own, dist, needle; vec2 alike; bool near_; };      /* own: the shade a thing throws on itself; alike: neighbours that may share what they saw */
vec4 sk_mirror = vec4(0.0);      /* what a puddle throws back of the things about it: colour, how surely */
vec3 sk_mirrorRay(vec3 P, vec3 V){ vec2 w = vec2(sin(P.x * 23.0 + P.z * 9.0) + sin(P.z * 41.0 - P.x * 13.0), sin(P.z * 27.0 - P.x * 7.0) + sin(P.x * 37.0 + P.z * 17.0)) * 0.0035; return reflect(-V, normalize(vec3(w.x, 1.0, w.y))); }
/* The desk ratios are linear-light RGB. Retain luminance when limiting hue,
   and let skylight contribute more blue on the shaded side. */
vec3 sk_verdure(vec3 c, float sun, float k){
  float green = smoothstep(1.0, 1.22, c.g / max(c.r, 1e-5)) * smoothstep(1.0, 1.4, c.g / max(c.b, 1e-5)); if (green * k <= 0.0) return c;
  vec3 h = mix(vec3(K_greenShadeR, 1.0, K_greenShadeB), vec3(K_greenSunR, 1.0, K_greenSunB), clamp(sun, 0.0, 1.0)); c = mix(c, dot(c, vec3(0.2126, 0.7152, 0.0722)) / dot(h, vec3(0.2126, 0.7152, 0.0722)) * h, green * k * K_greenHold);
  /* and inside these bounds every plant may be as green as it likes */
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); vec3 in_ = vec3(clamp(c.r, c.g * mix(K_greenLow, 0.50, clamp(sun, 0.0, 1.0)), c.g * mix(K_greenHigh, 0.80, clamp(sun, 0.0, 1.0))), c.g, clamp(c.b, c.g * mix(K_greenShadeLow, 0.22, clamp(sun, 0.0, 1.0)), c.g * mix(K_greenShadeTop, K_greenBlue, clamp(sun, 0.0, 1.0))));      /* and shade may be bluer than light: on the owner's pictures the dark of a crown has nearly as much blue as green and its lit leaves a third. One hue for both made the wood one loud yellow green */ in_ *= l / max(dot(in_, vec3(0.2126, 0.7152, 0.0722)), 1e-6); return mix(c, in_, green * min(k * 1.6, 1.0));
}
/* Grass and grassy ground. The bounds above were measured on photographs, which are sRGB, and laid on linear light: their 85 red to 100 green in the sun
   is 70 here, and the sun's hue (102 red, 66 at the least) gave every sunlit meadow the yellow green of lime. Grass has its own bounds, in linear light:
   in the sun 40 to 62 red and 14 to 38 blue to 100 green, in the shade, where the light is the sky's, 30 to 52 and 24 to 58. Inside them the light decides.
   The same bounds hold for herbs, bushes and the leaves of trees (owner, 19 December: the leaves were yellowish as the grass had been): one deep summer green for all that grows */
vec3 sk_grassHue(vec3 c, float sun){
  float green = smoothstep(1.0, 1.22, c.g / max(c.r, 1e-5)) * smoothstep(1.0, 1.4, c.g / max(c.b, 1e-5)); if (green <= 0.0) return c;
  float s = clamp(sun, 0.0, 1.0); const vec3 w = vec3(0.2126, 0.7152, 0.0722); float l = dot(c, w);
  /* (the highest red in the sun was 0.62: the screen's own curve lifts the red of a bright green, and leaves in full sun came out at 0.70 and more, yellow. 0.55 comes out at about 0.62) */
  vec3 b = vec3(clamp(c.r, c.g * mix(0.30, 0.38, s), c.g * mix(0.46, 0.55, s)), c.g, clamp(c.b, c.g * mix(0.24, 0.14, s), c.g * mix(0.58, 0.36, s)));
  b *= l / max(dot(b, w), 1e-6); return mix(c, b, green);
}
/* a gleam on a blade of grass: the skin of wax mirrors the sky and the sun in their own colour, which is what makes a meadow look silver and grey green from afar.
   sk_laid gave half of it the green of the blade, and the meadow stayed one painted green */
vec3 sk_laidOwn(vec3 lit, vec3 g, float top, float into, vec3 V){ const vec3 w = vec3(0.2126, 0.7152, 0.0722); float l0 = max(dot(lit, w), 1e-5), g0 = dot(g, w); return lit + g * mix(1.0, into, smoothstep(0.05, 0.80, dot(-V, uSunDir))) / (1.0 + g0 / (l0 * top)); }
/* how much of the full sun a thing really got, read off its light: for the colour of leaves, whatever the maps said */
float sk_sunShare(vec3 lit, vec3 albedo){ const vec3 w = vec3(0.2126, 0.7152, 0.0722); return smoothstep(0.10, 0.50, dot(lit, w) / max(dot(albedo, w), 0.012) * 3.1416 / max(dot(uSunColor, w), 1e-4)); }
/* the sun's shadow as the sheet of its own has it (07, GLSL_SUN_OWN), or asked here and now */
#ifdef SOFT_ONLY
#define SUN_HERE 0.0
float sk_sunOf(vec3 P, vec3 Ng, float taps){ return 0.0; }      /* the soft light is asked for alone */
#elif defined(SUN_OWN)
#define SUN_HERE 0.0
float sk_sunOf(vec3 P, vec3 Ng, float taps){ vec4 v = texelFetch(uSunSeen, ivec2(gl_FragCoord.xy), 0); sk_terms |= 1; sk_gap = v.g; return v.r; }
#else
#define SUN_HERE 1.0
float sk_sunOf(vec3 P, vec3 Ng, float taps){ ${SK.PERF && SK.PERF.flatShadow ? 'return 1.0;' : 'return sk_shadowLooks(P, Ng, taps);'} }
#endif
/* The light of the trees comes in four programs (25b, FS_LIGHT), each with only what its points can need: 1 bark, 2 leaves nearer than 36 m, 3 leaves from 36 to 50 m, where the near rule goes over into that of the
   crown from afar, 4 leaves beyond. The picture is the same as from one program that knew it all (0), at less than half the time: a card gives every point as much room as the longest way through a program needs */
#ifndef CROWN_PART
#define CROWN_PART 0
#endif
float sk_stem = 1.0;      /* 1 on bark. Points of a square of four that are not lit here run along all the same, so that differences can be taken */
vec3 evaluateLighting(SKMatter m){
  float bushy_ = 0.0; SKSurface s = m.s; int kind = m.kind; float own = m.own, dist = m.dist, taps = 8.0; vec2 alike = m.alike; vec3 at = s.P, lit;
  sk_kind = kind >= 20 && m.needle > 0.5 ? 23 : kind;
  float afield_ = uOccOn > 0.5 ? 1.0 - sk_inWood(s.P.xz) : 1.0; if (uShow == 0 && (kind == 3 || kind == 4 || kind >= 8 && kind != 12 && kind != 13 && kind != 21)) s.albedo = sk_fresh(s.albedo, afield_ * (m.needle > 0.5 ? 0.4 : 1.0));
  /* leaves of trees have a program of their own, and so has everything else: one that knew of both was three times as slow at either */
#ifndef NO_CROWNS
  if (kind >= 20) {
    vec3 V = normalize(uCamPos - s.P);
#if CROWN_PART == 0
    if (kind == 21)
#endif
#if CROWN_PART < 2
    { { float p_ = dot(s.albedo, vec3(0.2126, 0.7152, 0.0722)); if (p_ > K_barkTop) s.albedo *= pow(K_barkTop / p_, 0.80); s.albedo *= sk_barkTan(s.albedo, s.P); } s.rough = min(s.rough, 0.86); float sh_ = sk_shadowLooks(s.P + uSunDir * 0.06 + s.Ng * 0.02, s.Ng, 8.0);
      /* four points side by side share what they saw, as on the ground, but only on one and the same stem */
      { vec2 q_ = 0.5 - mod(floor(gl_FragCoord.xy), 2.0); float one_ = 1.0 - smoothstep(0.010, 0.030, max(length(dFdx(s.P)), length(dFdy(s.P))) / max(dist, 1.0)); vec2 stem_ = vec2(1.0);
#if CROWN_PART == 1
        stem_ -= vec2(abs(dFdx(sk_stem)), abs(dFdy(sk_stem)));      /* a leaf beside it has no say */
#endif
        sh_ = clamp(sh_ + one_ * (q_.x * stem_.x * clamp(dFdx(sh_), -1.0, 1.0) + q_.y * stem_.y * clamp(dFdy(sh_), -1.0, 1.0)), 0.0, 1.0); }
      /* Far in a wood the sun finds a bough here and there and little else. The leaves there knew it, the stems between them did not: two in three of them stood in full sun, pale posts before dark leaves.
         One and the same rule for both now (in_ and bough_ above, tr_leafLight), seen from within only */
      float row_ = 0.0; if (uOccOn > 0.5) { vec4 r_ = sk_occ(s.P.xz); row_ = smoothstep(0.30, 0.75, max(r_.r, sk_inWood(s.P.xz))) * (1.0 - smoothstep(0.8, 1.1, (s.P.y - r_.a) / max(r_.b, 14.0))) * smoothstep(14.0, 30.0, dist) * sk_inWood(uCamPos.xz);
        float pool_ = sk_poolLit(s.P, uSunDir); sk_rowSun = mix(1.0, mix(0.10, 1.0, pool_), row_ * K_stemDeep); }
      float cool_ = 0.0; vec3 warm_ = vec3(0.0);
      /* a bough hangs in its own crown: the leaves before it take the sun from it as they take it from one another. The far maps do not know them, and in the last light every bough of the valley glowed through its tree */
      if (dist > 18.0) sh_ *= mix(1.0, own * min(1.0, 0.12 + 1.1 * tr_deep(s.P + uSunDir * 0.35, 1.3)), smoothstep(18.0, 40.0, dist) * (1.0 - sk_inWood(uCamPos.xz)));
      lit = sk_surfaceShadowed(s, sh_ * mix(own, 1.0, smoothstep(9.0, 13.0, dist))) * (1.0 - K_stemDim * row_ * (1.0 - clamp(sh_ * sk_rowSun, 0.0, 1.0)));
      /* a stem stands between two lights: the cool sky that finds its way down, and the warm glow of the leaf litter at its foot. The cells are too
         coarse to hold either against a round trunk */
      { float sky_ = dot(sk_upSky(), vec3(0.2126, 0.7152, 0.0722)) * uSkyK, high_ = uOccOn > 0.5 ? s.P.y - sk_occ(s.P.xz).a : 3.0, low_ = 1.0 - smoothstep(0.6, 2.5, high_);
        lit += s.albedo * sk_roofGlow(s.P, s.N, s.ao, sk_sunSeen, mix(vec3(0.92, 1.0, 0.80), vec3(0.84, 1.0, 1.08), K_stoneCool));
        warm_ = s.albedo * sk_spotWarm(s.P, s.N, s.ao, sk_sunSeen);
        cool_ = K_stoneCool * sk_trueWood(s.P.xz) * (1.0 - sk_tawnyOf(s.albedo)); { vec3 pale_ = max(s.albedo, vec3(0.004)), on_ = lit / pale_; float l_ = dot(on_, vec3(0.2126, 0.7152, 0.0722)); lit = mix(lit, pale_ * l_ * mix(vec3(1.06, 1.0, 0.86), vec3(0.93, 1.0, 1.02), cool_), 0.70 * (1.0 - min(sk_sunSeen, 1.0))); }      /* bark in the shade is brown and grey. Left as it came, the sky dyed every root blue */
        vec3 sky_h = mix(vec3(0.92, 1.04, 0.82), vec3(0.82, 1.0, 1.10), cool_) * (0.5 + 0.5 * s.N.y), earth_h = mix(mix(vec3(1.34, 0.95, 0.60), vec3(1.02, 0.98, 0.88), cool_), vec3(0.96, 0.92, 0.78), smoothstep(0.0, 0.25, (s.albedo.g - s.albedo.r) / max(s.albedo.g, 1e-4) + 0.12)) * (0.5 - 0.5 * s.N.y);      /* moss stays green in it */
        lit += s.albedo * sky_ * (sky_h + earth_h) * mix(0.21, 0.115, smoothstep(7.0, 14.0, dist)) * (1.0 - K_stemDim * row_) * K_stemLight * (0.15 + 0.85 * s.ao * s.ao) * (0.8 + 0.2 * dot(s.N, normalize(vec3(uSunDir.x, 0.0, uSunDir.z))));
        if (uShow == 0) lit += s.albedo * uSunColor * (sk_sunSeen * max(dot(s.N, uSunDir), 0.0) * 0.3183) * vec3(0.24, 0.17, 0.07); }
      { float moss_ = smoothstep(1.04, 1.25, s.albedo.g / max(s.albedo.r, 1e-4)); vec3 k_ = lit; cool_ *= 1.0 - clamp(sk_sunSeen, 0.0, 1.0); k_.g = min(k_.g, k_.r * mix(0.95, 1.06, cool_)); k_.b = min(k_.b, k_.r * mix(0.88, 1.06, cool_)); k_.b = mix(k_.b, max(k_.b, k_.g * K_shadeCool * 0.95), 0.9 * (1.0 - min(sk_sunSeen, 1.0)) * sk_inWood(s.P.xz)); lit = mix(k_, lit, moss_); }      /* bark is never greener or bluer than it is red, whatever falls on it; in the shade it is a cooler brown than in the sun */
      if (uShow == 0 && uOccOn > 0.5) lit *= sk_stemRound(s.P, s.N, sk_sunSeen);
      if (uShow == 0) lit += warm_;
      return sk_checked(sk_fog(lit, s.P), 95, s.P); }
#endif
#if CROWN_PART == 4
    vec3 far_l = tr_crownFar(s.P, s.N, V, s.albedo, s.ao, own, m.needle); sk_terms |= 127; if (uShow == 0) far_l = sk_grassHue(far_l, sk_sunShare(far_l, s.albedo)); return sk_checked(sk_fog(far_l, s.P), 127, s.P);
#elif CROWN_PART != 1
#if CROWN_PART != 2
    float far_c = K_crownFarOn * smoothstep(36.0, 50.0, dist); vec3 far_l = far_c > 0.0 ? tr_crownFar(s.P, s.N, V, s.albedo, s.ao, own, m.needle) : vec3(0.0);
    if (far_c >= 1.0) { sk_terms |= 127; if (uShow == 0) far_l = sk_grassHue(far_l, sk_sunShare(far_l, s.albedo)); return sk_checked(sk_fog(far_l, s.P), 127, s.P); }
#endif
    if (kind == 22) tr_soft = tr_deep(s.P, 2.4);
    float shadow = kind == 22 ? tr_soft * (0.28 + 0.54 * smoothstep(0.12, 0.62, s.ao))
                              : dist < 7.0 ? -1.0 : tr_deep(s.P, mix(3.2, 3.6, m.needle));
    float vis = kind == 22 ? mix(clamp(s.ao + 0.55 * sqrt(s.ao) * (dot(s.N, uSunDir) - 0.4 * s.N.y), 0.0, 1.0), own, smoothstep(30.0, 80.0, dist)) : own;
    /* before the eyes a leaf takes the shade as the ground does, with a soft edge: asked for its depth in the crown, the squares of the map lay on it like mosaic */
    if (kind != 22 && dist < 11.0) { float soft_ = sk_shadowLooks(s.P + uSunDir * 0.02, dot(s.N, uSunDir) < 0.0 ? -s.N : s.N, 6.0); shadow = shadow < 0.0 ? soft_ : mix(soft_, shadow, smoothstep(7.0, 11.0, dist)); }
    sk_sunSeen = shadow;
    tr_soft = pow(clamp(kind == 22 ? tr_soft : shadow, 0.0, 1.0), 0.40); if (kind != 22 && dist < 11.0) tr_soft = mix(tr_deep(s.P, 1.25), tr_soft, smoothstep(7.0, 11.0, dist));      /* close by the shade is asked for leaf by leaf and knows no depth: there the map is asked again, by its metres */
    float cloud = sk_cloud(s.P);
    lit = tr_leafLight(s.P, s.N, V, s.albedo, s.ao, vis, shadow, m.needle, cloud);
    /* Sky fill can be bright even on the shaded side. Only direct light warms the leaf. */
    float sunny_ = shadow * vis * cloud;
    /* across the valley a leaf in shade is a dull grey green, never emerald. Close by it keeps its own: half its colour taken away there made the whole wood look dusted over */
    { float l_ = dot(lit, vec3(0.2126, 0.7152, 0.0722)), far_ = smoothstep(35.0, 170.0, dist); lit = mix(l_ * mix(vec3(0.90, 1.04, 0.76), vec3(0.96, 1.0, 0.96), far_), lit, mix(mix(0.84, 0.50, far_), mix(1.0, 0.88, far_), clamp(sunny_ * 1.4, 0.0, 1.0))); /* on photographs of a spruce wood in July a needle gives, sun or shade, 80 parts red and 40 blue to 100 green; a broad leaf 72 and 30. Sky light made them mint */
      lit = sk_verdure(lit, sunny_ * 1.3 - 0.1 * m.needle, (m.needle > 0.5 ? 0.88 : 0.74) * (1.0 - 0.35 * far_));
      /* a needle held before the eyes is an olive green: the film that darkens the shade takes red out first and left it emerald */
      if (m.needle > 0.5) { float q_ = dot(lit, vec3(0.2126, 0.7152, 0.0722)); vec3 n_ = vec3(max(lit.r, lit.g * K_needleRed), lit.g, clamp(lit.b, lit.g * mix(mix(0.54, 0.36, K_crownPaint), 0.40, clamp(sunny_ * 1.3, 0.0, 1.0)), lit.g * mix(mix(0.76, 0.50, K_crownPaint), 0.52, clamp(sunny_ * 1.3, 0.0, 1.0)))); lit = n_ * q_ / max(dot(n_, vec3(0.2126, 0.7152, 0.0722)), 1e-6); } }
    if (uOccOn > 0.5 && uShow == 0) lit += s.albedo * sk_underLeaves(s.P, s.N, 0.30 + 0.70 * s.ao, shadow * vis, 1.0) * K_crownUnder * (1.0 - 0.6 * m.needle) * mix(1.0, 0.45, smoothstep(10.0, 34.0, dist)) * (1.0 - smoothstep(60.0, 140.0, dist));      /* the farther rows stand darker, one behind the other: that is the depth of a wood */
    if (kind != 22) lit = sk_oneShade(lit, s.albedo, s.P, shadow * vis, dist);
    if (uShow == 0 && kind != 22) lit = sk_laid(lit, sk_waxLeaf(s.P, dot(s.N, V) < 0.0 ? -s.N : s.N, V, shadow * vis, s.ao, m.needle > 0.5 ? 0.55 : 0.42, dist) * (m.needle > 0.5 ? 0.35 : 1.0), 0.7, 0.35, V);      /* and never more than 0.7 of what the leaf gives (1.1: a bush in the sun was twice as light on top, and pale) */
    vec3 gleam_ = vec3(0.0);
    /* the whole sky stands over a wood, not only the sun: what lies high in a crown and looks up is lit by it, in the sun's lee as well */
    if (uShow == 0 && uOccOn > 0.5) { vec4 o_ = sk_occ(s.P.xz); float high_ = mix(1.0, smoothstep(0.15, 0.95, (s.P.y - o_.a) / max(o_.b, 4.0)), smoothstep(0.05, 0.4, o_.r)), out_ = 1.0 - 0.85 * sk_inWood(uCamPos.xz);
      lit += s.albedo * dot(sk_upSky(), vec3(0.2126, 0.7152, 0.0722)) * uSkyK * vec3(0.92, 1.0, 1.10) * K_crownSky * high_ * out_ * (0.30 + 0.70 * smoothstep(-0.5, 0.9, s.N.y)) * s.ao * smoothstep(8.0, 25.0, dist); gleam_ = sk_sheen(s.N, V, shadow * vis, s.ao, high_, m.needle, dist);
      { float back_ = smoothstep(0.05, 0.85, s.N.y); lit += s.albedo * dot(sk_upSky(), vec3(0.2126, 0.7152, 0.0722)) * uSkyK * vec3(1.00, 1.01, 0.84) * K_topLight * mix(1.6, 0.0, smoothstep(35.0, 75.0, dist)) * back_ * back_ * mix(0.35, 1.0, high_) * s.ao * smoothstep(0.10, 0.60, s.ao) * mix(1.0, 0.45, 1.0 - out_) * smoothstep(8.0, 22.0, dist) * (1.0 - 0.35 * m.needle); } }
    /* a bush in the open, close by and in full sun: a greyed olive, as light as the grass beside it and no lighter */
    if (uShow == 0 && afield_ > 0.0 && m.needle < 0.5) { float k_ = afield_ * (1.0 - sk_inWood(uCamPos.xz)) * (1.0 - smoothstep(60.0, 160.0, dist)), l_ = dot(lit, vec3(0.2126, 0.7152, 0.0722)); bushy_ = k_; lit *= mix(1.0, 1.0 / (1.0 + K_bushTop * l_), k_); }
    if (uShow == 0) { float q_ = dot(lit, vec3(0.2126, 0.7152, 0.0722)); { float s_ = clamp(sunny_ * 1.3, 0.0, 1.0); float by_ = 1.0 - smoothstep(60.0, 190.0, dist); lit.b = min(lit.b, lit.g * mix(mix(K_greenShadeTop, K_leafShadeB, by_), mix(0.56, K_greenBlue, by_), s_)); lit.r = min(lit.r, lit.g * mix(1.2, mix(K_leafShadeR, 1.2, s_), by_)); lit.r = max(lit.r, lit.g * mix(K_greenLow, mix(K_leafSunR - 0.12, K_leafSunR, by_ * (1.0 - m.needle)), s_)); } lit *= q_ / max(dot(lit, vec3(0.2126, 0.7152, 0.0722)), 1e-6); }      /* no bush is teal, whatever sky lies on it */
    if (bushy_ > 0.0) { float l_ = dot(lit, vec3(0.2126, 0.7152, 0.0722)); lit = mix(lit, l_ * vec3(0.60, 1.10, 0.52), K_bushGrey * bushy_); }      /* towards a dull green: towards plain grey its red rose and every bush in the open was a pale olive */
    /* laid on last: a gleam has the colour of the light. It lies on the leaves, it does not bleach them: never much more than what the crown gives anyway, half of its colour the leaf's own,
       and faint where one looks towards the sun, for there the light comes through the leaves and not off them (a whole edge of the wood stood there as if it were in white blossom) */
    if (uShow == 0) lit = sk_laid(lit, gleam_, 0.60, K_gleamInto, V);
#if CROWN_PART != 2
    lit = mix(lit, far_l, far_c);
#endif
    if (uShow == 0) lit = sk_grassHue(lit, sk_sunShare(lit, s.albedo));      /* last of all the bounds of a living green (above): the rules before them asked of a sunlit leaf at least 86 red to 100 green, in linear light a yellow green */
    sk_terms |= 2; return sk_checked(sk_fog(lit, s.P), 127, s.P);
#endif
  }
#endif
#ifdef ONLY_CROWNS
  return vec3(0.0);
#else
  if (kind == 6) { sk_terms = 127; return sk_checked(sk_fog(s.albedo * 5.0, s.P), 95, s.P); }      /* a flame is its own light */
  sk_open = sk_softOn ? sk_softC.z : sk_nook(s.P, kind >= 10 ? vec3(0.0, 1.0, 0.0) : s.Ng); 
  /* A wall, a beam, a stone, a fence: solid, so nothing comes through it and nothing is thrown about in it as among leaves. In the shade it keeps less than
     half of what the cells say, for those know the yard and not the corner; less still under an eave, between two logs and at the foot of a wall. What looks up at the sky keeps more */
  sk_house = (kind <= 3 || kind == 13) && uSwap != 40 ? sk_openLand(s.P.xz) * (kind == 0 || kind == 3 ? 1.0 : 0.75) * (1.0 - smoothstep(60.0, 160.0, dist) * 0.5) : 0.0; sk_yard = vec4(0.0); if (sk_softOn) sk_yard.a = sk_softC.w; else if (sk_house > 0.0) { float seen_; sk_yard = sk_yardLight(s.P, s.Ng, normalize(mix(s.Ng, s.N, 0.55) + s.Ng * 1e-3), seen_); if (uShow == 49) return sk_yard.rgb; }
  if (kind <= 2) { float v_ = sk_open * s.ao, up_ = smoothstep(0.25, 0.75, s.Ng.y); sk_solid = mix(mix(0.30, 0.62, smoothstep(0.08, 0.80, v_)), mix(0.45, 0.90, smoothstep(0.1, 0.8, v_)), up_);
    /* and where it stands on the ground it darkens down to the line where the two touch */
    if (kind == 1) sk_solid = mix(sk_solid, 1.0, 0.35);      /* a stone in the open is round about in light thrown up by the pale earth */
    float free_ = smoothstep(0.50, 0.85, sk_open); sk_solid = mix(sk_solid, mix(0.92, 1.12, up_), 0.8 * free_);      /* what lies in the open, a stone, a log, has the whole sky over it and pale earth round it: only its underside is dark */
    if (uOccOn > 0.5) sk_solid *= mix(0.60, 1.0, max(max(smoothstep(0.0, 0.6, s.P.y - sk_occ(s.P.xz).a), 0.7 * up_), free_)); }
  else if (kind == 3 || kind == 4) sk_solid = mix(0.72, 1.0, smoothstep(0.15, 0.75, sk_open));      /* the ground along a wall, under an eave, behind a fence */
  /* for proofs (VEGETATION-LIGHT.md, gate 0): whatever grows is lit as a wall is, with nothing of its own. 1: with the shade worked into it, 2: without */
  if (uSwap == 32) return vec3(dist * 0.001);      /* how far, in kilometres */
  if (uSwap == 3) return vec3(sk_shadowLooks(s.P, uSunDir, 8.0));      /* does the sun reach this spot at all, whichever way it faces */
#ifdef PROOFS
  if ((uSwap == 1 || uSwap == 2) && (kind == 4 || kind >= 8)) {
    s.Ng = s.N; s.metal = 0.0; s.thin = 0.0; s.rough = 0.85; if (uSwap > 1) s.ao = 1.0; sk_sideFill = 0.62;
    float sw = dot(s.Ng, uSunDir) > -0.05 ? sk_shadowLooks(s.P, s.Ng, 8.0) : 0.0; return evaluateLighting(s, sw);
  }
#endif
  /* What grows on a slope that lies turned from the sun lies in the slope's own shade: a blade there is not lit as if it stood on the level. One rule for grass,
     herbs, ferns, reeds and litter: the sun they get is measured by how the land under them faces it */
  float lee_ = 1.0;
  if ((kind == 4 || kind == 5 || kind >= 8) && uOccOn > 0.5) { vec2 fall_ = vec2(sk_occ(s.P.xz + vec2(1.1, 0.0)).a - sk_occ(s.P.xz - vec2(1.1, 0.0)).a, sk_occ(s.P.xz + vec2(0.0, 1.1)).a - sk_occ(s.P.xz - vec2(0.0, 1.1)).a) / 2.2; lee_ = mix(0.10, 1.0, smoothstep(0.02, 0.34, dot(normalize(vec3(-fall_.x, 1.0, -fall_.y)), uSunDir))); }
  /* No living leaf is darker than a twenty-fifth of white (measured: 4 to 10 of a hundred, by kind and age). Painted darker, bilberry and ivy fell out of the picture as black holes whatever light stood on them */
  if (kind == 4 || kind == 10 || kind == 11 || kind == 14 || (kind >= 20 && kind != 21 && dist < 30.0)) { float p_ = dot(s.albedo, vec3(0.2126, 0.7152, 0.0722)); if (p_ < K_leafPaint) s.albedo *= pow(K_leafPaint / max(p_, 0.004), 0.55 * (kind >= 20 ? 1.0 - smoothstep(15.0, 30.0, dist) : kind == 11 ? 1.0 - 0.85 * smoothstep(0.42, 0.53, s.thin) : 1.0)); }      /* a young beech before the eyes keeps its drawing: lifted point by point its ribs were gone and every leaf one flat green */
  if (kind == 2 || kind == 12) { float p_ = dot(s.albedo, vec3(0.2126, 0.7152, 0.0722)); if (p_ > K_barkTop) s.albedo *= pow(K_barkTop / p_, 0.80); s.albedo *= sk_barkTan(s.albedo, s.P); }
  /* and none is lighter than one in fourteen: young beech and hazel in the sun lay before the eyes as flat lime discs */
  if (kind == 10 || kind == 11 || kind == 14) { float p_ = dot(s.albedo, vec3(0.2126, 0.7152, 0.0722)); if (p_ > K_leafTop) s.albedo *= pow(K_leafTop / p_, 0.6); }
  float shadow = 0.0; vec3 colour = s.albedo, V = normalize(uCamPos - s.P);
  /* each blade, herb, stone and crumb of ground has its shade from the sky as well, most of all where the sun never comes */
  if (kind != 7 && !sk_softOn) { vec2 k_ = sk_skyLook(s.P + (kind == 4 ? vec3(0.0, 0.012, 0.0) : s.Ng * 0.008)); sk_skyShade = mix(kind == 4 ? 0.72 : 1.0, kind == 4 ? mix(0.20, 1.55, k_.x) : mix(kind >= 10 ? 0.50 : 0.36, kind >= 10 ? 1.25 : 1.06, k_.x), k_.y); if (uShow == 9) return vec3(k_.x); }
  if (kind >= 10) {
    bool near_ = m.near_, fern = kind == 10 || kind == 14; s.Ng = vec3(0.0, 1.0, 0.0); sk_quick = true; if (kind == 13) sk_sideFill = 0.1;
    float sh = kind == 14 ? sk_shadowFast(s.P + vec3(0.0, 0.05, 0.0)) : sk_sunOf(s.P + vec3(0.0, 0.015, 0.0), s.Ng, fern ? (near_ ? 8.0 : 6.0) : (near_ ? 6.0 : 4.0)), k = own;
    { vec2 q = (0.5 - mod(floor(gl_FragCoord.xy), 2.0)) * alike * SUN_HERE; sh = clamp(sh + q.x * clamp(dFdx(sh), -1.0, 1.0) + q.y * clamp(dFdy(sh), -1.0, 1.0), 0.0, 1.0); }
    if (uShow == 10) return vec3(sk_blur * 10.0);
    sk_skyShade *= mix(0.66, 1.0, clamp(sh, 0.0, 1.0));      /* and out of the sun a herb is as dim as the ground it stands on, never a lamp */
    if (!fern) sh *= own;
    if (fern || kind == 11) sk_among(s, sh);
    shadow = sh * k * lee_; if (uShow == 0 && s.thin > 0.02) { float over_ = sk_leafOver(s.P, s.ao, dist); shadow *= mix(1.0, mix(0.22, 1.0, over_), smoothstep(3.0, 9.0, dist)); sk_glow = 0.50 * mix(1.0, over_, 0.6); }
  } else {
  if (kind == 1) sk_sideFill = 0.35; else if (kind == 2) sk_sideFill = 0.3; else if (kind == 3 || kind == 7) { sk_sideFill = 0.2; sk_porous = kind == 3 ? smoothstep(0.7, 0.9, s.rough) : 0.0; at += s.Ng * 0.02; taps = dist < 11.0 ? 8.0 : 4.0; }
  else if (kind == 4) { sk_creaseAmount = 0.9; sk_glow = mix(0.95, 0.5, smoothstep(0.98, 1.16, s.albedo.g / max(s.albedo.r, 1e-4))); { float into_ = smoothstep(0.35, 0.95, dot(-V, uSunDir)); s.albedo *= mix(vec3(1.0), vec3(0.74, 0.90, 0.86), into_ * smoothstep(0.98, 1.16, s.albedo.g / max(s.albedo.r, 1e-4))); } sk_quick = uSwap != 18; if (uSwap != 19) at += uSunDir * 0.022; taps = uSwap == 19 ? 8.0 : 2.0 + 2.0 * floor(2.0 * sk_grassNear(dist) + 0.5); }      /* 6, 4, 2 looks, on the same band as everything else about grass */
  else if (kind == 5) taps = 2.0; else if (kind == 8 || kind == 9) { at += uSunDir * 0.03; taps = 6.0; }
  else if (kind == 0 && s.thin > 0.5) { at += uSunDir * 0.075; sk_glow = 1.5; }      /* a sheet of linen over poles: the sun on its upper side comes through, and the side one sees from below is not in the shadow of its own upper side */
  if (dist > 34.0) taps = min(taps, 4.0);
  sk_terms |= 1;      /* a face turned from the sun has its answer too: none */
  if (dot(s.Ng, uSunDir) > -0.05 || s.thin > 0.0) {
    shadow = sk_sunOf(at, s.Ng, taps);
    /* four points side by side share what they saw, but only where they lie on one and the same thing */
    if (taps > 3.0 && SUN_HERE > 0.5) { vec2 q = 0.5 - mod(floor(gl_FragCoord.xy), 2.0); float dx = dFdx(shadow), dy = dFdy(shadow); q *= alike; shadow = clamp(shadow + q.x * clamp(dx, -1.0, 1.0) + q.y * clamp(dy, -1.0, 1.0), 0.0, 1.0); }
  }
  if (uShow == 10) return vec3(sk_blur * 10.0);
  /* the sun comes down between blades and leaves only so far: their tips stand in it, their feet do not */
  if (kind == 4 && uSwap != 16) s.ao = mix(0.34, 1.0, s.ao);      /* between blades it is dim, not black: light goes through them and on */
  /* Near by each blade is for itself: it stands in the sun or in the shadow of the blade before it, and there is little between the two. That hard change from
     bright to dark, blade by blade, is what makes a meadow deep; a shade spread evenly over all of it makes a carpet */
  if (kind == 4) { float crisp_ = sk_grassNear(dist); shadow = mix(shadow * mix(K_tuftSoft, 1.0, smoothstep(0.3, 0.72, s.ao)), smoothstep(0.16, 0.74, shadow), crisp_); s.ao *= mix(1.0, mix(mix(0.62, 0.40, crisp_), 1.0, smoothstep(0.05, 0.7, shadow * own)), 0.9); }      /* in the shade no lit blades throw light into the stand: a little less of it there, the floors are low enough now */ else if (kind == 8 || kind == 9) shadow *= mix(0.3, 1.0, smoothstep(0.1, 0.75, s.ao));
  shadow *= own * lee_; colour = s.albedo;
  /* Light scattered between neighbouring leaves. */
  if (uShow == 0 && (kind == 8 || kind == 9)) { float over_ = sk_leafOver(s.P, s.ao, dist); shadow *= mix(1.0, mix(0.22, 1.0, over_), smoothstep(3.0, 9.0, dist)); sk_glow = 0.45 * mix(1.0, over_, 0.6); }
  if (kind == 8 || kind == 9) sk_among(s, shadow);
  if (kind == 4) {
    /* Living blades in shade see mostly sky. Keep the straw, seed heads and grain
       on the same plate warm, and retain occlusion between blades. */
    float green = smoothstep(1.0, 1.18, colour.g / max(colour.r, 1e-4));
    sk_among(s, shadow);
    s.albedo = mix(s.albedo, colour * mix(vec3(0.76, 0.84, 1.06), vec3(0.76, 0.9, 1.08), min(shadow, 1.0)), green);
  }
  }
  if (uOccOn > 0.5) { float wood_ = sk_inWood(s.P.xz); if (kind == 3 || kind == 2 || kind == 13) s.albedo *= mix(vec3(1.0), vec3(1.17, 1.07, 0.93) * mix(vec3(1.03, 1.0, 0.95), vec3(1.0), clamp(shadow, 0.0, 1.0)), wood_ * smoothstep(1.0, 1.12, s.albedo.r / max(s.albedo.g, 1e-4))); }      /* leaf mould is a rusty brown */
  if (uOccOn > 0.5 && s.thin > 0.05) shadow *= mix(1.0, 0.80, sk_inWood(s.P.xz));      /* ferns and saplings as the crowns above them */
  /* pale litter, dry earth and stone under the trees: the sun on them burned to white. Drawn in as bark and leaves are (K_barkTop, K_leafTop); only in a wood, the roads of the village keep their light */
  float true_ = uOccOn > 0.5 ? sk_trueWood(s.P.xz) : 0.0; if (kind == 1 || kind == 3 || kind == 13) { float p_ = dot(s.albedo, vec3(0.2126, 0.7152, 0.0722)); if (p_ > K_floorTop) s.albedo *= mix(1.0, pow(K_floorTop / p_, 0.75), true_);
    /* a stone by the road is no bone: dust, lichen and cart grease lie on it, and it is hardly lighter than the dry earth about it */
    if (kind == 1 && p_ > K_stoneTop) s.albedo *= mix(vec3(1.0), vec3(1.07, 1.0, 0.86) * pow(K_stoneTop / p_, 0.8), 1.0 - true_); }
  float pale_ = 1.0; if (kind == 2 || kind == 12) pale_ = mix(1.0, pow(min(K_deadTop / max(dot(s.albedo, vec3(0.2126, 0.7152, 0.0722)), 1e-4), 1.0), 0.85), true_);      /* a fallen trunk in a pool of sun: pale and smooth as it is, it burned like a lamp among dark herbs. In the shade it stays as it is (below) */
  sk_tawny = kind <= 3 || kind == 5 || kind == 13 ? sk_tawnyOf(s.albedo) * true_ : 0.0;
  float wooded_ = uOccOn > 0.5 && (kind == 1 || kind == 2 || kind == 3 || kind == 12 || kind == 13) ? sk_inWood(s.P.xz) : 0.0;
  lit = sk_surfaceShadowed(s, shadow);      /* called in one place only: every further call is a whole copy of it in the program */
  if (sk_within > 0.5) return sk_checked(sk_fog(lit, s.P), s.thin > 0.0 ? 127 : 95, s.P);      /* in a room there is the light of its openings and flames and nothing else: all that follows belongs to the open land */
  if (true_ > 0.0 && uShow == 0 && kind != 0 && kind != 7) lit += (s.thin > 0.02 ? colour : s.albedo) * sk_roofGlow(s.P, s.N, s.ao * mix(0.5, 1.0, sk_skyShade), shadow, kind == 4 || kind >= 10 && kind != 12 && kind != 13 ? vec3(0.74, 1.0, 0.62) * K_roofHerb : kind == 1 || kind == 12 ? mix(vec3(0.92, 1.0, 0.80), vec3(0.88, 1.0, 1.02), K_stoneCool) : mix(vec3(0.74, 1.0, 0.62), vec3(1.12, 1.0, 0.66), sk_tawny));
  /* the floor of a wood is lit by itself: every patch of sun on the litter throws a warm light on the shade beside it */
  if (wooded_ > 0.0) lit += s.albedo * dot(sk_upSky(), vec3(0.2126, 0.7152, 0.0722)) * uSkyK * sk_skyShade * vec3(1.08, 1.0, 0.82) * K_floorWarm * wooded_ * s.ao * sk_creased(sk_screenAO(s.P), s.albedo);
  if (wooded_ > 0.0 && uShow == 0) lit += s.albedo * uSunColor * (sk_sunSeen * max(dot(s.N, uSunDir), 0.0) * 0.3183 * wooded_) * vec3(0.20, 0.155, 0.08);
  /* what grows under the trees stands in light that has come down through thousands of leaves, from every side at once. The cells of the valley's light are far too
     coarse to hold it among stems and herbs: without this a herb in the shade was a black cut-out on the litter, and its neighbour in the sun a lamp */
  if (uOccOn > 0.5 && s.thin > 0.02 && uShow == 0) lit += colour * sk_skyShade * sk_underLeaves(s.P, s.N, s.ao, shadow, smoothstep(0.1, 0.3, s.thin));
  /* against the light a blade glows with the sun that comes through it, tips most */
  if (kind == 4) { float back = pow(max(dot(-V, uSunDir), 0.0), 2.0); lit += colour * uSunColor * back * sk_cloud(s.P) * shadow * s.thin * 0.16 * vec3(0.86, 1.08, 0.50); }
  /* bare earth and stones in the shade keep the brown of earth: left to the sky alone a shadow on a pale road looked like a pool of water. On pictures such shade has 0.5 to 1.0 blue to its green, and red at least as much as green */
  if ((kind == 3 || kind == 13 || kind == 1) && uShow == 0) { float q_ = dot(lit, vec3(0.2126, 0.7152, 0.0722)), bare_ = smoothstep(0.98, 1.10, colour.r / max(colour.g, 1e-4)); vec3 e_ = vec3(max(lit.r, lit.g * 1.04), lit.g, min(lit.b, lit.g * (kind == 1 ? mix(0.84, 1.0, K_stoneCool * true_) : mix(0.84, 0.97, K_openCool * afield_)))); e_ *= q_ / max(dot(e_, vec3(0.2126, 0.7152, 0.0722)), 1e-6); lit = mix(lit, e_, bare_ * (1.0 - 0.7 * min(shadow, 1.0))); }
  /* the side of a house or a roof turned from the sun looks out on a whole bright sky and a lit meadow: it is dim, never black */
  /* a small thing lying on open ground: pale earth all round it and the whole sky above. Its far side is in shade, not black */
  if (kind <= 2 && uShow == 0 && uOccOn > 0.5) { float low_ = 1.0 - smoothstep(0.12, 0.45, s.P.y - sk_occ(s.P.xz).a); low_ *= 1.0 - 0.7 * sk_house * sk_yard.a; if (low_ > 0.0) lit += colour * dot(sk_upSky(), vec3(0.2126, 0.7152, 0.0722)) * uSkyK * vec3(1.06, 1.0, 0.90) * 0.17 * low_ * smoothstep(0.45, 0.8, sk_open) * (0.5 + 0.5 * s.ao) * (1.0 - 0.8 * min(shadow, 1.0)); }
  if (kind == 0 && uShow == 0) { float q_ = dot(lit, vec3(0.2126, 0.7152, 0.0722)); lit.g = min(lit.g, lit.r * mix(1.6, 1.0, smoothstep(1.0, 0.88, colour.g / max(colour.r, 1e-4)))); lit.b = min(lit.b, max(lit.g * mix(1.4, 0.90, smoothstep(1.0, 0.88, colour.g / max(colour.r, 1e-4))), 1e-6)); lit *= q_ / max(dot(lit, vec3(0.2126, 0.7152, 0.0722)), 1e-6); }      /* brown timber under an eave stood yellow green in the light of the grass before it */
  if (kind == 0 && uShow == 0) lit += (1.0 - sk_house * sk_yard.a) * colour * dot(sk_upSky(), vec3(0.2126, 0.7152, 0.0722)) * uSkyK * vec3(1.02, 1.0, 0.94) * mix(0.05, 0.22, smoothstep(0.2, 0.55, s.Ng.y)) * smoothstep(0.35, 0.8, sk_open) * (0.3 + 0.7 * s.ao) * (1.0 - min(shadow, 1.0));
  /* a puddle: muddy water that shows its own brown when one looks down into it, and what stands about it when one looks along it */
  if (kind == 7) {
    vec3 R = sk_mirrorRay(s.P, V); float g = 0.022 + 0.978 * pow(1.0 - clamp(V.y, 0.0, 1.0), 5.0), wood_ = sk_inWood(s.P.xz);
    vec3 sky_ = min(textureLod(uSkyCube, vec3(R.x, max(R.y, 0.03), R.z), 1.0).rgb, vec3(0.62, 0.72, 0.86) * 0.62), bush_ = vec3(0.030, 0.036, 0.020) * (0.6 + 0.4 * uSkyK);
    sky_ = mix(sky_, bush_, max((1.0 - smoothstep(0.05, 0.24, R.y)) * 0.85, wood_ * 0.82));
    /* the body of it, lit like earth: no second sky on it, or it turns violet */
    lit = s.albedo * (sk_upSky() * vec3(1.06, 1.0, 0.84) * uSkyK * sk_skyShade * 0.9 + uSunColor * shadow * max(uSunDir.y, 0.0) * 0.3183);
    lit = mix(min(lit, vec3(0.30)), mix(sky_, sk_mirror.rgb, sk_mirror.a), smoothstep(0.3, 0.14, s.rough) * clamp(g * 1.15, 0.0, 0.72)); }
  /* No point of a thing in a wood by day is without light: what the leaves about it let through and throw on reaches into every bush. Below that least share it is eased up, the more the
     deeper it lay; what stands above it stays as it is, so the dark between the leaves keeps its drawing (tools/look/kontrola.py: DARK) */
  if (uShow == 0 && uOccOn > 0.5 && kind != 0 && kind != 7) { float in_ = sk_inWood(s.P.xz); vec3 w_ = vec3(0.2126, 0.7152, 0.0722);
    float p_ = max(dot(colour, w_), 0.012), l_ = dot(lit, w_) / p_, least_ = dot(sk_upSky(), w_) * uSkyK * (1.0 - 0.8 * smoothstep(9.0, 22.0, dist)) * (kind == 3 || kind == 1 ? K_floorLeast : kind == 4 || kind >= 10 ? K_herbLeast : K_woodLeast) * (0.10 + 0.90 * s.ao) * (0.70 + 0.30 * s.N.y); lit += colour * vec3(1.10, 1.0, 0.70) * max(least_ - l_, 0.0) * 0.8 * in_; if (kind == 4 || kind >= 10) lit *= 1.0 + K_herbLift * in_ * (1.0 - min(shadow, 1.0)) * (1.0 - smoothstep(9.0, 22.0, dist)); }
  if (uShow == 0 && pale_ < 1.0) lit *= mix(1.0, pale_, max(smoothstep(0.05, 0.6, shadow), 0.5 * (1.0 - smoothstep(0.25, 0.5, uSunDir.y))));      /* toward evening the eye is open wide, and the trunk before one's feet was the brightest thing in the wood, shade or no shade */
  if (uShow == 0 && (kind == 2 || kind == 12) && uOccOn > 0.5) { float moss_ = smoothstep(1.02, 1.2, s.albedo.g / max(s.albedo.r, 1e-4)); vec3 k_ = lit; k_.g = min(k_.g, k_.r * K_barkGreen); k_.b = min(k_.b, k_.r * mix(0.98, 0.86, min(shadow, 1.0))); lit = mix(k_, lit, moss_); }
  /* earth, needles and dead wood in the shade: brown with grey in it (128 : 100 : 63 on two woods, 165 : 100 : 45 on thirteen others measured on 15 December, tools/look/materialy.py: litter in the shade is as full of rust as litter in the sun). Between the two, nearer the second */
  if (uShow == 0 && (kind == 2 || kind == 3 || kind == 5 || kind == 12) && uOccOn > 0.5) lit.g = mix(lit.g, max(lit.g, lit.r * K_shadeRust), 0.9 * sk_inWood(s.P.xz) * (1.0 - min(shadow, 1.0)));      /* green first, then blue: blue alone turned the shade on the litter purple */
  if (uShow == 0 && (kind == 2 || kind == 3 || kind == 5 || kind == 12) && uOccOn > 0.5) lit.b = mix(lit.b, max(lit.b, lit.g * K_shadeCool), 0.92 * sk_inWood(s.P.xz) * (1.0 - min(shadow, 1.0)) * smoothstep(1.04, 0.96, lit.g / max(lit.r, 1e-5)));
  if (uShow == 0 && sk_tawny > 0.0) lit = sk_deepBrown(lit, s.albedo, sk_tawny, shadow);
  if (uShow == 0 && kind != 0 && kind != 7 && kind != 12 && kind != 13) lit = kind == 3 || kind == 4 ? mix(sk_verdure(lit, shadow * 1.3, kind == 4 ? 0.50 : 0.40), sk_grassHue(lit, shadow * 1.3), 0.35) : sk_grassHue(lit, shadow * 1.3);      /* herbs, ferns and young trees in the deep green; grass and grassy ground a third of the way towards it, over their own bounds */
  if (uShow == 0 && (kind == 1 || kind == 2) && true_ > 0.0) lit += s.albedo * sk_spotWarm(s.P, s.N, s.ao, shadow);
  if (uShow == 0 && (kind == 12 || kind == 2) && uOccOn > 0.5) lit *= sk_stemRound(s.P, s.N, shadow);
  if (kind == 1 || kind == 4 || kind >= 10) lit = sk_oneShade(lit, colour, s.P, shadow, dist);      /* a stone in the shade too: pale as it is, it stood there like a lamp */
  if (uShow == 0 && (kind == 4 || kind == 10 || kind == 11 || kind == 14) && s.thin > 0.02) { vec3 g_ = (kind == 4 ? sk_wax(s.P, dot(s.N, V) < 0.0 ? -s.N : s.N, V, shadow, s.ao * s.ao * sk_screenAO(s.P), 0.60, dist) : sk_waxLeaf(s.P, dot(s.N, V) < 0.0 ? -s.N : s.N, V, shadow, s.ao * s.ao * sk_screenAO(s.P), kind == 11 ? 0.52 : 0.60, dist)) * vec3(0.94, 1.0, 0.84) * (kind == 11 ? 0.42 : 0.45) * min(sk_skyShade, 1.0); lit = sk_laid(lit, g_, 0.8, 0.35, V); }      /* low down, leaf over leaf, most of what one mirrors is the back of the next */
  return sk_checked(sk_fog(lit, s.P), s.thin > 0.0 ? 127 : 95, s.P);
#endif
}`;
})();
