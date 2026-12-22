/* Stone. Rocks are scans of real ones (Poly Haven, CC0; tools/rocks/photo.py): four rock faces, outcrops,
   slabs, boulders, each in three or four levels of detail, with its own photograph (assets/stones.bin). Here they
   are placed where stone would lie, drawn, and given feet: SK.rockTop(x, z) is the height of
   the stone one could stand on. What level is drawn follows from its size on the screen, and
   levels melt into one another, so nothing ever jumps. */
(() => {
  'use strict';
  const SK = window.SK;
  /* A stone that stands in a stream or at its side knows how high the water comes (in its third tone: 4 for every centimetre, from four metres below its own foot) */
  const BROOK = 'float q_ = iC.r > 5.0 ? 0.0 : floor(iC.b / 4.0); vTone = vec3(iC.rg, iC.b - q_ * 4.0); vBrook = q_ > 0.0 ? iA.y + (q_ - 400.0) * 0.01 : -1e6;';
  /* Moss keeps clear of what the stream scours: none under water or a hand over it, and above that in cushions with bare stone between them, not as a carpet */
  const BROOK_MOSS = `float brookMoss(float h, vec3 P, float small, float cush){ return mix(1.0, smoothstep(0.10, 0.34, h + (small - 0.5) * 0.36) * smoothstep(0.36, 0.52, n3(P * 1.45 + 23.0) * 0.62 + cush * 0.38), K_brookStone); }`;
  const VS = (G) => `
uniform vec3 uWind;
${G.GLSL}
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec2 aShade;
layout(location = 2) in vec4 aNormal;
layout(location = 3) in vec2 aUv;
layout(location = 5) in vec4 iA;      /* where, and how big */
layout(location = 6) in vec4 iB;      /* turned (quaternion) */
layout(location = 7) in vec4 iC;      /* its tone, and which dither share it keeps */
uniform mat4 uViewProj; uniform vec3 uLo, uSpan;
out vec2 vUv; out float vRim; out vec3 vPos; out vec3 vNormal; out vec2 vShade; flat out vec3 vTone; flat out vec2 vFade; out float vFoot; out float vOver; flat out float vLoose; flat out float vFiner; flat out float vBrook;
vec3 turn(vec3 v){ return v + 2.0 * cross(iB.xyz, cross(iB.xyz, v) + iB.w * v); }
void main(){
  vUv = aUv; vRim = aNormal.w; vPos = turn((uLo + aPos * uSpan) * iA.w) + iA.xyz; vNormal = turn(aNormal.xyz); vShade = aShade; ${BROOK} vFoot = -1e6; vLoose = fract(iA.x * 7.31 + iA.z * 3.17); vFiner = iC.r > 5.0 ? 3.4 : clamp(0.75 / iA.w, 1.0, 3.0);
  /* what lies loose on a way lies on its real shape: in the rut, on the crust */
  if (iC.r <= 5.0 && iA.w < 0.9) vPos.y += g_fine(iA.xz).r - g_bank(iA.xz) - 0.03;      /* the earth heaped against it (21a) covers its foot and does not lift it */
  if (iC.r > 5.0) { vPos.y += g_fine(iA.xz).r - g_bank(iA.xz); vec2 gs_; vFoot = g_height(vPos.xz, gs_); }
  { vec2 gt_; vOver = g_inMap(vPos.xz) > 0.5 ? vPos.y - g_height(vPos.xz, gt_) : 9.0; }      /* over the ground as it truly lies there, its humps and heaps and all */
  vFade = iC.w >= 0.0 ? vec2(0.0, iC.w) : vec2(1.0 + iC.w, 1.01);
  gl_Position = uViewProj * vec4(vPos, 1.0);
}`;
  const VS_MOSS = (G) => `
uniform vec3 uWind;
${G.GLSL}
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec2 aShade;
layout(location = 2) in vec4 aNormal;
layout(location = 5) in vec4 iA;      /* where, and how big */
layout(location = 6) in vec4 iB;      /* turned (quaternion) */
layout(location = 7) in vec4 iC;      /* its tone, and which dither share it keeps */
uniform mat4 uViewProj; uniform float uShell; uniform vec3 uLo, uSpan;
out vec3 vRoot; out vec3 vPos; out vec3 vNormal; out vec2 vShade; flat out vec3 vTone; flat out vec2 vFade; out float vFoot; out float vOver; flat out float vLoose; flat out float vFiner; flat out float vBrook;
vec3 turn(vec3 v){ return v + 2.0 * cross(iB.xyz, cross(iB.xyz, v) + iB.w * v); }
void main(){
  vPos = turn((uLo + aPos * uSpan) * iA.w) + iA.xyz; vNormal = turn(aNormal.xyz); vShade = aShade; ${BROOK} vFoot = -1e6; vLoose = fract(iA.x * 7.31 + iA.z * 3.17); vFiner = iC.r > 5.0 ? 3.4 : clamp(0.75 / iA.w, 1.0, 3.0);
  /* what lies loose on a way lies on its real shape: in the rut, on the crust */
  if (iC.r <= 5.0 && iA.w < 0.9) vPos.y += g_fine(iA.xz).r - g_bank(iA.xz) - 0.03;      /* the earth heaped against it (21a) covers its foot and does not lift it */
  if (iC.r > 5.0) { vPos.y += g_fine(iA.xz).r - g_bank(iA.xz); vec2 gs_; vFoot = g_height(vPos.xz, gs_); }
  { vec2 gt_; vOver = g_inMap(vPos.xz) > 0.5 ? vPos.y - g_height(vPos.xz, gt_) : 9.0; }      /* over the ground as it truly lies there, its humps and heaps and all */
  vFade = iC.w >= 0.0 ? vec2(0.0, iC.w) : vec2(1.0 + iC.w, 1.01);
  /* the same stone once more, a little fatter: each shell shows only the moss stems that reach so high */
  vRoot = vPos; { vec3 n = normalize(vNormal); vPos += (n * uShell + vec3(0.0, -0.22, 0.0) * uShell * uShell) * 0.034 * min(1.0, iA.w * 1.6); }
  gl_Position = uViewProj * vec4(vPos, 1.0);
}`;
  /* moss as stems: the thing is drawn again and again, each time a little fatter, and every such shell shows only
     the stems that reach so high. Stones, dead wood and the feet of trees all wear it (24, 25b) */
  SK.GLSL_PELT = `
vec3 h33(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
/* how near the next stem stands, and which one it is */
/* eight cells are enough: a stem keeps a little off the wall of its own, and nobody asks for one farther off than .64. */
vec2 stem(vec3 p, out float id){ vec3 c = floor(p - 0.5), f = p - c; float a = 9.0; id = 0.0; for (int i = 0; i < 8; i++) { vec3 g = vec3(i & 1, (i >> 1) & 1, i >> 2), o = h33(c + g); vec3 d = g + 0.14 + 0.72 * o - f; float l = dot(d, d); if (l < a) { a = l; id = fract(o.x * 7.0 + o.z * 3.0); } } return vec2(sqrt(a), id); }
/* Stems stand in no rows: the rows of the cells are bent and bunched before anyone is asked. And a stem is no smooth peg: its little leaves stand out, so its rim is torn (px: metres under a point; finer than that it is not drawn) */
bool pelt(vec3 P, float many, float tall, float shell, float wide, float thin, float px, out float id){
  vec3 q = P * many + sin(P.yzx * vec3(71.0, 83.0, 67.0) + 2.2 * sin(P.zxy * vec3(37.0, 29.0, 43.0))) * 1.25; float near_ = stem(q, id).x, reach = tall * (0.40 + 0.80 * id * (2.0 - id) * 0.95); if (reach < shell) return false;
  float leaf = (h33(floor(q * 4.3)).x - 0.5) * 0.34 * (1.0 - smoothstep(0.12, 0.45, px * many * 0.9)); return near_ + leaf < mix(wide, thin, shell / max(reach, 0.01)); }`;
  const FS_MOSS = (G) => `
${SK.GLSL_FRAME}
${SK.GLSL_LIGHTING}
#define G_BASE
${G.GLSL}
uniform float uBasalt, uShell;
in vec3 vRoot; in vec3 vPos; in vec3 vNormal; in vec2 vShade; flat in vec3 vTone; flat in vec2 vFade; in float vFoot; in float vOver; flat in float vLoose; flat in float vFiner; flat in float vBrook;
${SK.GLSL_PLATES}
float n3(vec3 p){ float z = p.y * 1.0, i = floor(z), f = z - i; f = f * f * (3.0 - 2.0 * f); return mix(g_noise(p.xz + i * vec2(37.0, 17.0)), g_noise(p.xz + (i + 1.0) * vec2(37.0, 17.0)), f); }
${SK.GLSL_PELT}
${BROOK_MOSS}
void main(){
  float dist = distance(uCamPos, vRoot), thin_ = length(fwidth(vRoot)), far_ = 1.0 - smoothstep(3.5, 5.5, dist); vec3 Ng = normalize(vNormal), P = vRoot; if (vFiner > 1.0) P = vRoot * vFiner + vLoose * vec3(17.0, 5.0, 11.0);
  /* where no stem can reach this shell whatever the noise says (in a hollow, on an underside, too far off), nothing is asked */
  if (vShade.x <= 0.1 || Ng.y < -0.67 || 1.3 * far_ < uShell * 0.8) discard;
  float mid = n3(P * 0.55 + 11.0), small = n3(P * 2.6), wood = uOccOn > 0.5 ? sk_occ(vRoot.xz).r : 0.0, cush0 = n3(P * 6.5 + 2.0);
  float above = vOver, low = 1.0 - smoothstep(0.0, 0.9, above + (mid - 0.5) * 0.9);
  float moss = smoothstep(0.74, 0.86, mid * 0.55 + small * 0.35 + low * 0.35 + 0.18 * max(0.0, dot(Ng, normalize(vec3(0.25, 0.5, -0.8))))) * smoothstep(-0.25, 0.5, Ng.y);
  moss = max(moss, smoothstep(0.35, 0.75, wood) * smoothstep(0.50, 0.57, Ng.y * 0.60 + (mid - 0.5) * 1.0 + (small - 0.5) * 0.55 + (cush0 - 0.5) * 0.25)) * smoothstep(0.1, 0.4, vShade.x);
  if (vBrook > -1e5) moss *= brookMoss(vRoot.y - vBrook, P, small, cush0);
  float tall = moss * (0.35 + 0.95 * smoothstep(0.3, 0.7, cush0)) * far_; if (tall < uShell * 0.8) discard;
  float id; if (!pelt(vRoot, 270.0, tall, uShell, 0.64, 0.20, thin_, id)) discard;
  SKSurface s; vec3 dry = mix(vec3(0.047, 0.064, 0.021), vec3(0.094, 0.104, 0.042), smoothstep(0.42, 0.75, small * 0.7 + id * 0.35));
  { float off_ = smoothstep(1.5, 4.0, dist); s.albedo = dry * mix(mix(0.24, 0.80, off_), mix(1.5, 1.05, off_), smoothstep(0.0, 0.85, uShell / max(tall, 0.2))) * mix(mix(0.62, 1.30, id), 1.0, off_) * mix(vec3(1.0), vec3(1.06, 0.99, 0.84), smoothstep(0.50, 0.72, n3(P * 9.0 + 31.0)));      /* one stem lighter than the next, and here and there a patch gone yellow brown in the dry */ }
  vec3 j = h33(floor(vRoot * 230.0)) - 0.5; s.N = normalize(Ng + j * 0.9 + vec3(0.0, 0.25, 0.0)); s.Ng = Ng; s.P = vPos; s.rough = 0.95; s.metal = 0.0; s.thin = 0.5;
  s.ao = vShade.x * mix(0.35, 1.0, uShell / max(tall, 0.2)); sk_plate(s, 1.0, 1);
}`;
  const FS = (G) => `
${SK.GLSL_FRAME}
${SK.GLSL_LIGHTING}
#define G_BASE
${G.GLSL}
uniform mediump sampler2DArray uAlbedo, uSurface, uStone, uStoneB; uniform float uBasalt, uLayer;
in vec2 vUv; in float vRim;
${SK.GLSL_SCANS}
in vec3 vPos; in vec3 vNormal; in vec2 vShade; flat in vec3 vTone; flat in vec2 vFade; in float vFoot; in float vOver; flat in float vLoose; flat in float vFiner; flat in float vBrook;
${SK.GLSL_PLATES}
${SK.GLSL_LICHEN}
${SK.GLSL_SHARE}
/* noise in three dimensions from slices of the ground's noise picture */
float n3(vec3 p){ float z = p.y * 1.0, i = floor(z), f = z - i; f = f * f * (3.0 - 2.0 * f); return mix(g_noise(p.xz + i * vec2(37.0, 17.0)), g_noise(p.xz + (i + 1.0) * vec2(37.0, 17.0)), f); }
${BROOK_MOSS}
vec3 gW;
/* a photographed face, laid on from three sides; n is the bump it adds */
void face(float L, vec3 p, float size, out vec3 c, out vec3 n, out float h){
  vec3 q = p / size, ax = vec3(q.zy, L), ay = vec3(q.xz, L), az = vec3(q.xy, L); c = vec3(0.0); n = vec3(0.0); h = 0.0;
  if (gW.x > 0.02) { vec4 a = texture(uAlbedo, ax), s = texture(uSurface, ax); vec2 b = s.rg * 2.0 - 1.0; c += a.rgb * mix(1.0, s.a, 0.7) * gW.x; h += a.a * gW.x; n += vec3(0.0, b.y, b.x) * gW.x; }
  if (gW.y > 0.02) { vec4 a = texture(uAlbedo, ay), s = texture(uSurface, ay); vec2 b = s.rg * 2.0 - 1.0; c += a.rgb * mix(1.0, s.a, 0.7) * gW.y; h += a.a * gW.y; n += vec3(b.x, 0.0, b.y) * gW.y; }
  if (gW.z > 0.02) { vec4 a = texture(uAlbedo, az), s = texture(uSurface, az); vec2 b = s.rg * 2.0 - 1.0; c += a.rgb * mix(1.0, s.a, 0.7) * gW.z; h += a.a * gW.z; n += vec3(b.x, b.y, 0.0) * gW.z; }
}
void main(){
  if (sk_notMine(vFade)) discard;
  /* no stone ends in a line on the ground: crumbs, needles and leaves have crept a finger up it, here more, there less, and that edge is torn out of the stone, so the very ground shows (as at the feet of the trees, 25b) */
  float px0_ = length(fwidth(vPos)), creep_ = 0.5, soil_ = 0.0; if (vOver < 0.22 && vBrook < -1e5) { creep_ = n3(vPos * vec3(7.5, 3.0, 7.5) + 5.0) * 0.45 + n3(vPos * 24.0 + 11.0) * 0.33 + mix(0.5, n3(vPos * 73.0 + 3.0), 1.0 - smoothstep(0.006, 0.016, px0_)) * 0.22; float rim_ = 0.003 + 1.2 * (vTone.r > 5.0 ? 0.010 : 0.045) * smoothstep(0.36, 0.72, creep_); soil_ = 1.0 - smoothstep(rim_ - 0.004, rim_ + 0.010, vOver); }
  vec3 Ng = normalize(vNormal), P = vPos; float dist = distance(uCamPos, P); bool loose = vTone.r > 5.0;
  /* a fist of stone has finer veins than a cliff: its pictures are laid on smaller, and each from another spot */
  if (vFiner > 1.0) P = vPos * vFiner + vLoose * vec3(17.0, 5.0, 11.0);
  gW = pow(abs(Ng), vec3(5.0)); gW = max(gW / (gW.x + gW.y + gW.z) - 0.02, 0.0); gW /= gW.x + gW.y + gW.z;
  /* the photo is laid on askew, so its repeats follow no wall */
  vec4 o1 = texture(uStone, vec3(vUv, uLayer)), o2 = texture(uStoneB, vec3(vUv, uLayer)); vec3 nm_ = vec3(0.0);
  { vec3 d1 = dFdx(vPos), d2 = dFdy(vPos); vec2 u1 = dFdx(vUv), u2 = dFdy(vUv); vec3 b2 = cross(d2, Ng), b1 = cross(Ng, d1), T = b2 * u1.x + b1 * u2.x, B = b2 * u1.y + b1 * u2.y; float k = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-14)); vec2 b = o2.rg * 2.0 - 1.0; nm_ = (T * b.x + B * b.y) * k; }
  vec3 p = vec3(P.x + P.y * 0.23, P.y - P.x * 0.17 + P.z * 0.11, P.z - P.y * 0.19);
  vec3 c1, n1, c2, n2; float h1, h2;
  float foot_ = loose ? vPos.y - vFoot : 9.0, far = smoothstep(30.0, 140.0, dist), ao = vShade.x, edge = vShade.y * 2.0 - 1.0;
  float big = n3(P * 0.12 + 3.0), mid = n3(P * 0.55 + 11.0), small = n3(P * 2.6), fine = n3(P * 9.0);
  /* its own photograph, whole: colour, slope, hollows */
  vec3 c = o1.rgb * mix(0.55, 1.0, o2.a); n1 = nm_; h1 = o1.a;
  { float rim_ = smoothstep(0.22, 0.5, vRim + (small - 0.5) * 0.3 + (fine - 0.5) * 0.12); if (rim_ > 0.01) { face(S_face, p, 1.7, c2, n2, h2); float l1 = dot(textureLod(uStone, vec3(0.5, 0.5, uLayer), 10.0).rgb, vec3(0.3, 0.6, 0.1)); c2 *= l1 / 0.16; c = mix(c, c2, rim_); n1 = mix(n1, n2, rim_); h1 = mix(h1, h2, rim_); o2 = mix(o2, vec4(o2.rg, 0.85, 1.0), rim_); } }
  /* the stone's own grain goes on below the photograph, so it stays crisp with one's nose to it */
  if (dist < 70.0) { vec3 c3, n3_; float h3, k = 1.0 - smoothstep(30.0, 70.0, dist); face(S_face, p + 4.3, mix(0.62, 2.4, smoothstep(7.0, 20.0, dist)), c3, n3_, h3); /* a great face has fewer points to the metre than a stone in the hand: it needs more of it */ k *= uBasalt > 0.5 ? 1.0 : 0.75; c *= mix(1.0, clamp(dot(c3, vec3(0.333)) / 0.15, 0.45, 1.6), k * 0.85); n1 += n3_ * 0.95 * k; }
  /* Scoured by the stream a stone shows its grain: once more, small, for who kneels at the water */
  float brook_ = vBrook > -1e5 ? vPos.y - vBrook : 9.0;
  if (brook_ < 8.0 && dist < 14.0 && K_brookStone > 0.0) { vec3 c3, n3_; float h3, k = K_brookStone * (1.0 - smoothstep(7.0, 14.0, dist)); face(S_face, p + 1.7, 0.21, c3, n3_, h3); c *= mix(1.0, clamp(dot(c3, vec3(0.333)) / 0.15, 0.40, 1.7), k * 0.75); n1 += n3_ * 1.1 * k; }
  /* stones trodden loose on a way (marked by their tone) stay clean and dusty */
  vec3 tone = loose ? vTone - 10.0 : vTone; c *= mix(vec3(1.0), tone, loose ? 0.95 : 0.6) * (0.84 + 0.24 * big + 0.08 * mid);
  float h = h1; c = mix(c, vec3(dot(c, vec3(0.3, 0.6, 0.1))) * vec3(1.06, 1.0, 0.90), loose ? 0.3 : 0.0);
  /* what years do to it: iron stains, black streaks where water runs, pale crusts of lichen on
     the weathered faces, worn bright edges, dirt in the cracks */
  float warm = smoothstep(0.52, 0.74, mid * 0.5 + n3(P * vec3(0.4, 0.16, 0.4) + 31.0) * 0.5);
  c = mix(c, c * vec3(1.08, 1.01, 0.92), warm * 0.25);
  float side = 1.0 - smoothstep(0.35, 0.75, abs(Ng.y));
  float run = smoothstep(0.56, 0.78, n3(vec3(P.x * 1.5, P.y * 0.09, P.z * 1.5) + 7.0)) * side;
  c *= 1.0 - 0.4 * run * smoothstep(0.35, 0.6, big + 0.1);
  c *= 1.0 + clamp(edge, -0.6, 0.6) * 0.25; c = mix(vec3(dot(c, vec3(0.3, 0.6, 0.1))) * vec3(1.04, 1.0, 0.90), c, 0.42);
  /* joints and flakes: what still draws a boulder ten steps off, when its grain is finer than a point */
  { vec3 w_ = vec3(small, mid, n3(P * 2.6 + 19.0)) * 0.55; float a_ = abs(n3(P * vec3(1.5, 2.3, 1.5) + w_ + 41.0) - 0.5), b_ = abs(n3(P * vec3(3.4, 5.2, 3.4) + w_ * 1.6 + 7.0) - 0.5), p_ = length(fwidth(vPos)) * vFiner;
    c *= 1.0 - (loose ? 0.2 : 0.55) * (1.0 - smoothstep(0.010, 0.035 + p_ * 2.0, a_)) * smoothstep(0.30, 0.55, big + (mid - 0.5) * 0.6); c *= 1.0 - (loose ? 0.1 : 0.34) * (1.0 - smoothstep(0.015, 0.06 + p_ * 3.0, b_)) * (1.0 - smoothstep(0.03, 0.10, p_)); c *= 0.80 + 0.44 * small; }      /* grey stone with a breath of rust in it, never an orange lump */
  c *= mix(0.55, 1.0, smoothstep(0.06, 0.45, ao));
  if (uOccOn > 0.5) c *= mix(vec3(1.0), vec3(0.56, 0.55, 0.52), smoothstep(0.2, 0.6, sk_occ(vPos.xz).r));      /* stone that never dries is dark */
  if (uOccOn > 0.5 && K_greyGround > 0.0) { float w_ = smoothstep(0.10, 0.40, sk_occ(vPos.xz).r) * K_greyGround, l_ = dot(c, vec3(0.3, 0.6, 0.1)); c = mix(c, mix(c, l_ * vec3(1.14, 0.98, 0.68), 0.6) * mix(1.0, 0.66, smoothstep(0.05, 0.18, l_)), w_); }
  /* moss in the shade and low down; turf wherever earth could gather */
  float above = loose ? 9.0 : vOver;
  float low = 1.0 - smoothstep(0.0, 0.9, above + (mid - 0.5) * 0.9);
  float moss = 0.86 * smoothstep(0.73, 0.86, mid * 0.55 + small * 0.35 + (0.5 - h) * 0.4 + low * 0.35 + 0.18 * max(0.0, dot(Ng, normalize(vec3(0.25, 0.5, -0.8)))) - uBasalt * 0.04) * smoothstep(-0.25, 0.5, Ng.y) * (loose ? 0.0 : 1.0);
  /* in the woods it wears a pelt: olive gold on the back, thinning to bare stone down the sides */
  float wood = uOccOn > 0.5 ? sk_occ(vPos.xz).r : 0.0, cush0 = n3(P * 6.5 + 2.0);
  moss = max(moss, loose ? 0.0 : smoothstep(0.35, 0.75, wood) * smoothstep(0.50, 0.57, Ng.y * 0.60 + (mid - 0.5) * 1.0 + (small - 0.5) * 0.55 + (cush0 - 0.5) * 0.25 + (0.5 - h) * 0.4));
  if (brook_ < 8.0) moss *= brookMoss(brook_, P, small, cush0);
  /* its pelt has cushions, tufts and tips: at each distance as fine as the eye can still part */
  float px_ = length(fwidth(vPos)) * vFiner, cush = 0.5, tuft = 0.5;
  if (moss > 0.01) { cush = cush0 * 0.6 + n3(P * 15.0) * 0.4; tuft = mix(0.5, n3(P * 34.0), 1.0 - smoothstep(0.006, 0.02, px_)) * 0.55 + mix(0.5, n3(P * 110.0), 1.0 - smoothstep(0.002, 0.006, px_)) * 0.45;
  tuft = clamp(tuft * 0.75 + (cush - 0.25) * 0.5, 0.0, 1.0); }
  if (moss > 0.01) { vec3 mt = texture(uAlbedo, vec3(p.xz / Z_moss * 1.6, S_moss)).rgb; float ml = clamp(dot(mt, vec3(0.3, 0.6, 0.1)) / 0.072, 0.4, 1.9); c = mix(c, mix(vec3(0.034, 0.041, 0.015), mix(vec3(0.052, 0.068, 0.024), vec3(0.085, 0.096, 0.04), smoothstep(0.45, 0.8, small)), fine) * ml * (0.60 + 0.42 * tuft), moss * 0.88); }
  /* last year's leaves and needles lie in its folds */
  float fell_ = wood < 0.02 ? 0.0 : smoothstep(0.62, 0.7, n3(P * 21.0 + 5.0) * 0.6 + n3(P * 4.0 + 9.0) * 0.4) * smoothstep(0.55, 0.85, Ng.y) * wood * (1.0 - smoothstep(0.01, 0.03, px_)); c = mix(c, vec3(0.12, 0.08, 0.045) * (0.6 + 0.8 * fine), fell_ * 0.8);
  float turf = smoothstep(0.88, 0.99, Ng.y + (mid - 0.5) * 0.3 + (small - 0.5) * 0.24 + (fine - 0.5) * 0.16 + (0.5 - h) * 0.2) * smoothstep(0.25, 0.5, ao) * uBasalt * (loose ? 0.0 : 1.0);
  vec3 sod = mix(vec3(0.052, 0.07, 0.024), vec3(0.15, 0.125, 0.06), smoothstep(0.35, 0.7, big * 0.5 + small * 0.5)) * (0.7 + 0.6 * fine);
  if (turf > 0.01) { vec3 q = texture(uAlbedo, vec3(p.xz / Z_moss, S_moss)).rgb, d_ = texture(uAlbedo, vec3(p.zx / Z_turf, S_turf)).rgb; sod = mix(q, d_, smoothstep(0.4, 0.6, small)) * mix(vec3(0.9, 0.9, 0.8), vec3(1.15, 1.0, 0.86), big); }
  c = mix(c, sod, turf);
  c = mix(c, c * vec3(0.62, 0.55, 0.45), (1.0 - smoothstep(0.0, 0.16, above + (small - 0.5) * 0.14)) * 0.8);   /* earth clinging to its foot */
  /* and lying on it in crumbs, thick at the very ground, thinning out upwards into single grains in the pits */
  vec3 dx_ = dFdx(vPos), dy_ = dFdy(vPos);      /* asked for outside the branch: inside, a point whose neighbour stays out has no slope to go by */
  if (above < 0.20 && vBrook < -1e5) { float k_ = clamp((1.0 - max(above, 0.0) / (0.03 + 0.13 * smoothstep(0.25, 0.75, creep_))) * 1.7 - h * 0.6 + (creep_ - 0.5) * 0.9, 0.0, 1.0); k_ = max(k_, soil_); c = mix(c, sk_mould(uAlbedo, vPos, Ng, dx_, dy_), max(k_ * 0.85, soil_)); moss *= 1.0 - 0.6 * k_; }
  if (loose) {
    /* the dust of the way lies on its back and the earth of the way holds its foot */
    vec3 dust_ = vec3(0.205, 0.163, 0.118) * (0.8 + 0.4 * small); c = mix(c, dust_, 0.3 * smoothstep(0.45, 0.95, Ng.y + (mid - 0.5) * 0.6));
    c = mix(c, dust_ * vec3(0.5, 0.47, 0.43), (1.0 - smoothstep(0.002, 0.03, foot_ + (small - 0.5) * 0.02)) * 0.9);
  }
  /* what lies in the stream wears a thin brown film of algae, and where it is wet it is smooth */
  float damp_ = brook_ < 8.0 ? K_brookStone * (1.0 - smoothstep(0.03, 0.20, brook_ + (small - 0.5) * 0.22)) : 0.0; if (damp_ > 0.0) c *= mix(vec3(1.0), vec3(0.88, 0.80, 0.55), damp_ * (1.0 - smoothstep(-0.02, 0.05, brook_)) * smoothstep(0.35, 0.6, mid * 0.5 + fine * 0.5 + 0.1));
  SKSurface s;
  vec3 b = n1 * 1.15; b += (vec3(n3(P * 9.0 + vec3(0.25, 0.0, 0.0)), 0.5, n3(P * 9.0 + vec3(0.0, 0.0, 0.25))) - vec3(fine, 0.5, fine)) * 0.35 * (1.0 - smoothstep(6.0, 22.0, dist));
  if (moss > 0.01) b += (vec3(n3(P * 15.0 + vec3(0.3, 0.0, 0.0)), 0.5, n3(P * 15.0 + vec3(0.0, 0.0, 0.3))) - vec3(n3(P * 15.0), 0.5, n3(P * 15.0))) * 1.3 * moss * (1.0 - smoothstep(0.01, 0.035, px_));
  s.N = normalize(Ng + (b - Ng * dot(b, Ng)) * (1.0 - 0.6 * turf)); s.Ng = Ng; s.P = vPos; s.albedo = c;
  s.rough = mix(clamp(o2.b, 0.62, 0.97) - 0.08 * run, 0.96, max(moss, turf)); s.rough = mix(s.rough, 0.24 + 0.2 * fine, damp_ * 0.9 * (1.0 - moss)); s.metal = 0.0; s.thin = 0.15 * turf;
  s.ao = ao * mix(0.5, 1.0, o2.a) * mix(0.6, 1.0, smoothstep(-0.05, 0.5, above)) * (loose ? mix(0.4, 1.0, smoothstep(0.0, 0.05, foot_)) : 1.0);
  sk_plate(s, 1.0, 1);
}`;
  const FS_DEPTH = `flat in vec2 vFade; void main(){}`;

  /* tufts on the ledges */
  const VS_TUFT = `
layout(location = 0) in vec4 aBlade;       /* side, height, which, bend */
layout(location = 5) in vec4 iA; layout(location = 6) in vec4 iB;
uniform mat4 uViewProj; uniform vec3 uCamPos; uniform float uTime; uniform vec3 uWind;
out vec3 vPos; out vec3 vNormal; out vec3 vColor; out float vUp;
void main(){
  float d = distance(uCamPos, iA.xyz), keep = 1.0 - smoothstep(90.0, 170.0, d), a = aBlade.z * 2.4 + iB.x * 6.28, t = aBlade.y;
  vec3 out_ = vec3(cos(a), 0.0, sin(a)), V = normalize(uCamPos - iA.xyz), side = normalize(vec3(V.z, 0.0, -V.x));
  float L = iA.w * (0.55 + 0.45 * fract(aBlade.z * 0.618 + iB.x)) * keep, w = 0.0045 * iA.w * (1.0 + d * 0.1) * (1.0 - t * t);
  float gust = 0.5 + 0.5 * sin(uTime * 1.9 + iA.x * 0.5 + iA.z * 0.3 + iB.x * 9.0);
  vec3 p = iA.xyz + out_ * (0.06 + aBlade.w * t * t * 0.75) * L + vec3(0.0, t * L * (1.0 - 0.3 * aBlade.w * t), 0.0) + side * aBlade.x * w + vec3(uWind.x, 0.0, uWind.y) * t * t * L * (0.06 + 0.16 * gust) * 0.6;
  vPos = p; vUp = t; vNormal = normalize(vec3(0.0, 1.0, 0.0) + out_ * 0.35 + V * 0.25); vColor = mix(vec3(0.05, 0.08, 0.026), vec3(0.2, 0.17, 0.075), clamp(iB.y + t * 0.35, 0.0, 1.0)) * (0.8 + 0.4 * iB.z);
  gl_Position = uViewProj * vec4(p, 1.0);
}`;
  const FS_TUFT = `
${SK.GLSL_FRAME}
${SK.GLSL_LIGHTING}
in vec3 vPos; in vec3 vNormal; in vec3 vColor; in float vUp;
${SK.GLSL_PLATES}
void main(){ SKSurface s; s.albedo = vColor; s.N = s.Ng = normalize(vNormal); s.P = vPos; s.rough = 0.85; s.metal = 0.0; s.thin = 0.45; s.ao = mix(0.35, 1.0, vUp);
  sk_plate(s, 1.0, 9); }`;

  SK.loadRocks = async () => {
    const res = await fetch('assets/rocks_scanned.bin'); if (!res.ok) throw new Error('assets/rocks_scanned.bin is missing');
    const buf = await res.arrayBuffer(), n = new DataView(buf).getUint32(0, true), meta = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), base = 4 + n, by = {};
    for (const r of meta.rocks) {
      by[r.name] = r; r.span = r.hi.map((v, i) => v - r.lo[i]); r.ball = Math.hypot(...r.span) / 2;
      for (const l of r.levels) { l.vb = new Uint8Array(buf, base + l.v[0], l.v[1]); l.ib = new Uint8Array(buf, base + l.i[0], l.i[1]); }
      r.topData = new Int16Array(buf, base + r.top.at[0], r.top.at[1] / 2); if (r.ledges) r.ledgeData = new Float32Array(buf, base + r.ledges.at[0], r.ledges.at[1] / 4);
    }
    return by;
  };

  const turn = (q, v) => { const [x, y, z, w] = q, a = y * v[2] - z * v[1] + w * v[0], b = z * v[0] - x * v[2] + w * v[1], c = x * v[1] - y * v[0] + w * v[2]; return [v[0] + 2 * (y * c - z * b), v[1] + 2 * (z * a - x * c), v[2] + 2 * (x * b - y * a)]; };
  const quat = (yaw, tx, tz) => { const c = Math.cos(yaw / 2), s = Math.sin(yaw / 2), l = Math.hypot(1, tx / 2, tz / 2), a = [tx / 2 / l, 0, tz / 2 / l, 1 / l]; return [a[0] * c - a[2] * s, a[3] * s, a[2] * c + a[0] * s, a[3] * c]; };

  SK.module({
    name: 'rocks', label: 'the rocks', order: 23,
    async build(ctx) {
      const { gl, engine, land, layout: L } = ctx, lib = await SK.loadRocks(), G = SK.GROUND, r = SK.rng(1451), list = [], n2 = SK.noise2;
      const slope = (x, z) => [(land.height(x + 0.8, z) - land.height(x - 0.8, z)) / 1.6, (land.height(x, z + 0.8) - land.height(x, z - 0.8)) / 1.6];
      const add = (rock, x, y, z, o) => { const q = o || {}, R = lib[rock], s = q.s || 1, t = { R, x, y, z, s, yaw: q.yaw || 0, q: quat(q.yaw || 0, q.tx || 0, q.tz || 0), tone: q.tone || [1, 1, 1], ball: R.ball * s }; if (!(L.aditCut && Math.abs(x - L.adit.x) < 14 && Math.abs(z - L.adit.z) < 14 && L.aditCut(x, z, Math.min(1.2, R.ball * s * 0.6)))) list.push(t); return t; };
      const grey = (k) => { const a = k * (0.82 + r() * 0.36), w = (r() - 0.5) * 0.1; return [a * (1 + w), a, a * (1 - w)]; };
      const grey2 = (d) => { const a = 0.82 + d() * 0.3, w = (d() - 0.5) * 0.1; return [a * (1 + w), a, a * (1 - w)]; };
      const one = (a) => a[Math.floor(r() * a.length)], BOULDERS = ['boulder_a', 'boulder_b', 'boulder_c', 'boulder_d', 'boulder_e', 'boulder_f', 'boulder_g', 'boulder_h'], SLABS = ['slab_a', 'slab_b', 'slab_c'], OUT = ['outcrop_a', 'outcrop_b'];
      /* a stone lies in the ground, not on it: a third or more of it is below */
      const lay = (kind, x, z, s, sink, tone) => { const g = slope(x, z), q_ = Math.max(0, Math.hypot(g[0], g[1]) - 0.35); return add(kind, x, land.height(x, z) - s * (sink + q_ * 0.5), z, { s, yaw: r() * 6.283, tx: g[1] * 0.55 + (r() - 0.5) * 0.3, tz: -g[0] * 0.55 + (r() - 0.5) * 0.3, tone }); };
      const free = (x, z, m) => Math.abs(x) < 600 && Math.abs(z) < 600 && !land.blocked(x, z, m) && !((land.fieldAt(x, z) || 0).k > 0);
      const BASALT = [1.0, 0.94, 0.88];
      /* The castle's rock. Real faces are set into the hill one beside another, the great ones first and smaller ones in the gaps:
         each leans back a little less than the ground does, so it stands out of the slope at its head and goes under at its foot, and what
         is left between them is ledge, scree and grass */
      const mulq = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
      const R_ = (k) => lib[k].span[1] / 2;
      const face = (kind, x, z, s, o) => { const w = o || {}, e = Math.max(0.8, R_(kind) * 0.35 * s), g = [(land.height(x + e, z) - land.height(x - e, z)) / (2 * e), (land.height(x, z + e) - land.height(x, z - e)) / (2 * e)], st = Math.hypot(g[0], g[1]), yaw = Math.atan2(-g[0], -g[1]) + (w.turn || 0), lean = Math.PI / 2 - Math.min(1.45, Math.atan(st) + (w.up === undefined ? 0.3 : w.up)), roll = w.roll || 0;
        const q = mulq(mulq([0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)], [Math.sin(-lean / 2), 0, 0, Math.cos(lean / 2)]), [0, 0, Math.sin(roll / 2), Math.cos(roll / 2)]), d = w.out || 0, t = add(kind, x + Math.sin(yaw) * d, land.height(x, z) + (w.y || 0) * s, z + Math.cos(yaw) * d, { s, yaw, tone: w.tone || BASALT }); t.q = q; t.face = true; return t; };
      { const C = L.crag, rf = SK.rng(5077), one3 = (a) => a[Math.floor(rf() * a.length)], put = [], road = (x, z) => { const w = land.roadDist(x, z); return w.d - w.width / 2; }, inside = (x, z) => { const P = L.castleRing; let in_ = false, d = 1e9; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [ax, az] = P[j], [bx, bz] = P[i], dx = bx - ax, dz = bz - az, f = SK.clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1); d = Math.min(d, Math.hypot(x - ax - dx * f, z - az - dz * f)); if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) in_ = !in_; } return in_ ? -d : d; };
        const tone = () => { const a = 0.84 + rf() * 0.24; return [a, a * 0.99, a * 0.96]; };
        /* One old face of jointed grey rock high on each steep side, never where one walks close by it */
        for (let k = 0; k < 500; k++) { const a = rf() * 6.283, d = Math.sqrt(rf()) * 62, x = C.x + Math.cos(a) * d * 1.15, z = C.z + Math.sin(a) * d, s = 0.5 + rf() * 0.2, st = Math.hypot((land.height(x + 2, z) - land.height(x - 2, z)) / 4, (land.height(x, z + 2) - land.height(x, z - 2)) / 4); if (inside(x - C.x, z - C.z) < 5 || st < 0.7 || road(x, z) < 15 || put.some((p) => Math.hypot(p[0] - x, p[1] - z) < 15)) continue; put.push([x, z, 5]); face('face_b', x, z, s, { up: 0.1 + rf() * 0.2, turn: (rf() - 0.5) * 0.3, roll: (rf() - 0.5) * 0.16, out: -0.12 * s, y: -0.6, tone: tone() }); }
        /* The rest of the hill breaks out as blocks: bedrock parted along its joints, all lying the same way, the great ones shoulder to
           shoulder and the smaller wedged between and below them */
        const BLOCKS = ['boulder_a', 'boulder_a', 'boulder_b', 'slab_a', 'boulder_d', 'boulder_f', 'boulder_a', 'slab_c'], dip = 0.1, held = [];
        for (const [lo, hi, tries, gap, off, need, by] of [[1.3, 2.3, 9000, 0.5, 2.6, 0.98, 0.8], [0.75, 1.3, 16000, 0.5, 1.6, 0.92, 0.6], [0.32, 0.75, 26000, 0.55, 0.9, 0.86, 0.5]]) for (let k = 0; k < tries; k++) {
          const a = rf() * 6.283, d = Math.sqrt(rf()) * 60, x = C.x + Math.cos(a) * d * 1.15, z = C.z + Math.sin(a) * d, s = lo + (hi - lo) * Math.pow(rf(), 1.6), rad = 1.2 * s, g = slope(x, z), st = Math.hypot(g[0], g[1]);
          if (st < need || n2(x / 9, z / 9, 671) * 0.6 + n2(x / 3, z / 3, 675) * 0.4 < 0.36 || inside(x - C.x, z - C.z) < off || road(x, z) < rad * by + 0.6 || put.some((p) => Math.hypot(p[0] - x, p[1] - z) < p[2] + rad * 0.5) || held.some((p) => Math.hypot(p[0] - x, p[1] - z) < (p[2] + rad) * gap)) continue; held.push([x, z, rad]);
          /* its back lies level with the turf above, its face stands free, its foot is in the ground below */
          const kind = one3(BLOCKS), R = lib[kind], ux = g[0] / st, uz = g[1] / st, above = land.height(x + ux * rad * 0.75, z + uz * rad * 0.75), below = Math.min(land.height(x - ux * rad * 0.8, z - uz * rad * 0.8), land.height(x - ux * rad * 0.5 - uz * rad * 0.6, z - uz * rad * 0.5 + ux * rad * 0.6), land.height(x - ux * rad * 0.5 + uz * rad * 0.6, z - uz * rad * 0.5 - ux * rad * 0.6));
          const down = Math.atan2(-g[0], -g[1]), yaw = Math.round((down - 0.4) / (Math.PI / 2)) * (Math.PI / 2) + 0.4 + (rf() - 0.5) * 0.3, y = Math.min(above - R.hi[1] * s * (0.86 - rf() * 0.2), below - R.lo[1] * s - 0.12 * s), t = add(kind, x, y, z, { s, yaw, tone: tone() }); t.q = quat(yaw, dip + (rf() - 0.5) * 0.16, (rf() - 0.5) * 0.16);
        }
        /* what has broken off lies below: blocks first, then rubble that runs out between the tufts */
        for (let k = 0; k < 900; k++) { const a = rf() * 6.283, d = 24 + rf() * 46, x = C.x + Math.cos(a) * d * 1.1, z = C.z + Math.sin(a) * d, s = 0.1 + Math.pow(rf(), 3.2) * 1.1, g = slope(x, z), st = Math.hypot(g[0], g[1]); if (st > 0.8 || inside(x - C.x, z - C.z) < s + 1.2 || road(x, z) < s * 1.4 + 0.3 || n2(x / 7, z / 7, 673) < 0.42) continue; lay(one3(BOULDERS), x, z, s, 0.3, tone()); }
        for (let k = 0; k < 26; k++) { const a = rf() * 6.283, d = 34 + rf() * 22, x = C.x + Math.cos(a) * d * 1.15, z = C.z + Math.sin(a) * d, s = 0.35 + rf() * 0.45; if (inside(x - C.x, z - C.z) < 6 || road(x, z) < 5 * s + 1 || !free(x, z, 3 * s)) continue; lay(one3(OUT), x, z, s, 0.3, tone()); } }
      /* outcrops where the valley sides are steep, with their litter below */
      for (let k = 0; k < 1700; k++) {
        const x = (r() - 0.5) * 980, z = (r() - 0.5) * 980, g = slope(x, z), st = Math.hypot(g[0], g[1]); if (st < 0.34 || n2(x / 46, z / 46, 611) < 0.6 || !free(x, z, 4) || list.some((t) => t.ball > 3 && Math.hypot(t.x - x, t.z - z) < 13)) continue;
        const tone = grey(1.25), o = lay(one(OUT), x, z, 0.55 + r() * 0.6, 0.45, tone); o.q = quat(Math.atan2(g[0], g[1]) + (r() - 0.5) * 0.5, (r() - 0.5) * 0.2, (r() - 0.5) * 0.2);
        for (let i = 0; i < 9; i++) { const d = 3 + r() * 11, a = Math.atan2(-g[1], -g[0]) + (r() - 0.5) * 1.6, u = x + Math.cos(a) * d, v = z + Math.sin(a) * d, s = 0.12 + Math.pow(r(), 2.2) * 0.6; if (free(u, v, s + 0.3)) lay(one(BOULDERS), u, v, s, 0.35, tone.map((q) => q * (0.9 + r() * 0.2))); }
      }
      /* flat grey stones coming up through the meadow, in families */
      for (let k = 0; k < 1500; k++) {
        const x = (r() - 0.5) * 1180, z = (r() - 0.5) * 1180; if (n2(x / 30, z / 30, 621) < 0.64 || land.forest(x, z).k > 0.4 || !free(x, z, 2.4)) continue;
        const tone = grey(1.15), dir = r() * 3.14;
        for (let i = 0, m = 2 + Math.floor(r() * 4); i < m; i++) { const u = x + Math.cos(dir) * i * (1 + r()) + (r() - 0.5), v = z + Math.sin(dir) * i * (1 + r()) + (r() - 0.5), s = 0.3 + Math.pow(r(), 1.8) * 1.0; if (!free(u, v, s + 0.3)) continue; const t = lay(r() < 0.5 ? one(SLABS) : one(BOULDERS), u, v, s, 0.12, tone); if (r() < 0.8) t.q = quat(dir + (r() - 0.5) * 0.5, slope(u, v)[1] * 0.7, -slope(u, v)[0] * 0.7); }
      }
      /* great stones lying about in the woods, sunk and mossed over, with small ones round them */
      for (let k = 0; k < 3700; k++) { const x = (r() - 0.5) * 1180, z = (r() - 0.5) * 1180; if (land.forest(x, z).k < 0.2 || n2(x / 30, z / 30, 641) < 0.42 || !free(x, z, 2.4) || list.some((t) => t.ball > 1.6 && Math.hypot(t.x - x, t.z - z) < 6.5)) continue; const tone = grey(0.95), s = 0.6 + Math.pow(r(), 1.5) * (k % 4 ? 1.7 : 3.2); lay(one(BOULDERS), x, z, s, 0.4, tone); for (let i = 0; i < 5; i++) { const a = r() * 6.28, d = s * (1.2 + r() * 2), u = x + Math.cos(a) * d, v = z + Math.sin(a) * d, q = 0.12 + Math.pow(r(), 2) * 0.4; if (free(u, v, q + 0.3)) lay(one(BOULDERS), u, v, q, 0.35, tone.map((e) => e * (0.9 + r() * 0.2))); } }
      /* old stone runs: a score of blocks that once came down together and lie where they stopped, one great one among many small.
         They have their own dice, and the trees are sown as if they were not there (25-forest clears them afterwards) */
      { const r2 = SK.rng(8807), runs = [], one2 = (a) => a[Math.floor(r2() * a.length)]; for (let k = 0; k < 5200; k++) {
        const x = (r2() - 0.5) * 1160, z = (r2() - 0.5) * 1160; if (land.forest(x, z).k < 0.5 || n2(x / 38, z / 38, 661) < 0.47 || runs.some((q) => Math.hypot(q[0] - x, q[1] - z) < 24)) continue; runs.push([x, z]);
        const g = slope(x, z), st = Math.hypot(g[0], g[1]), dir = st > 0.08 ? Math.atan2(g[1], g[0]) : r2() * 6.283, tone = grey2(r2), m = 7 + Math.floor(r2() * 10), put = []; for (let i = 0; i < m; i++) { const u = (r2() + r2() - 1) * 6.5, v = (r2() + r2() - 1) * 2.6, s = i ? 0.22 + Math.pow(r2(), 1.9) * 1.1 : 1.1 + r2() * 0.9, X = x + Math.cos(dir) * u - Math.sin(dir) * v, Z = z + Math.sin(dir) * u + Math.cos(dir) * v, way = land.roadDist(X, Z), kind = s > 0.5 && r2() < 0.25 ? one2(SLABS) : one2(BOULDERS), yaw = r2() * 6.283, t1 = r2(), t2 = r2(), sink = 0.16 + r2() * 0.2, shade = 0.88 + r2() * 0.24;
          if (!free(X, Z, s + 0.4) || way.d < way.width / 2 + s * 1.3 + 0.5 || land.riverDist(X, Z).d < 1.5 || put.some((q) => Math.hypot(q[0] - X, q[1] - Z) < (q[2] + s) * 0.62)) continue; put.push([X, Z, s]); const G_ = slope(X, Z); add(kind, X, land.height(X, Z) - s * sink, Z, { s, yaw, tx: G_[1] * 0.55 + (t1 - 0.5) * 0.4, tz: -G_[0] * 0.55 + (t2 - 0.5) * 0.4, tone: tone.map((e) => e * shade) }).late = true; } } }
      /* beside the ways through the woods: a great mossed block here, a family of three there, gravel and cobbles at their feet */
      for (const w of L.roads) { if (w.quiet) continue; if (w.width < 1.2) continue; const len = w.len[w.len.length - 1]; for (let a = 6; a < len; a += 11 + r() * 13) { const q = SK.lineAt(w, a), sd = r() < 0.5 ? -1 : 1, big = 0.7 + Math.pow(r(), 1.7) * 1.5, o = w.width / 2 + big * 1.15 + 0.4 + r() * 2.6, x = q.x - q.tz * sd * o, z = q.z + q.tx * sd * o; if (land.forest(x, z).k < 0.22 || !free(x, z, big + 0.3) || list.some((t) => !t.late && t.ball > 1.2 && Math.hypot(t.x - x, t.z - z) < 4)) continue; const tone = grey(1.0); lay(one(BOULDERS), x, z, big, 0.34, tone);
        for (let i = 0, m = 3 + Math.floor(r() * 5); i < m; i++) { const b = r() * 6.28, d = big * (0.95 + r() * 1.3), u = x + Math.cos(b) * d, v = z + Math.sin(b) * d, s = 0.10 + Math.pow(r(), 2.2) * 0.55; if (free(u, v, s + 0.1)) lay(one(BOULDERS), u, v, s, 0.3, tone.map((e) => e * (0.88 + r() * 0.24))); } } }
      /* what wheels and rain have washed out of the ways. Three kinds: flat ribs of the rock itself that the way has worn down to,
         cobbles bedded to their shoulders in drifts and along the sides, and the broken small stuff lying among them.
         They are kept apart from the great stones: there are many, and only those near the eye are ever looked at */
      const loose = new Map(), LC = 8; let looseN = 0;
      const tones = [[0.95, 0.92, 0.88], [0.82, 0.80, 0.77], [1.06, 0.97, 0.84], [1.2, 1.15, 1.06], [0.94, 0.84, 0.72], [0.72, 0.71, 0.7]];
      const drop = (kind, x, z, s, sink, flat, pale) => {
        if (Math.abs(x) > 600 || Math.abs(z) > 600) return; const W = land.riverDist(x, z); if (W.d < W.half + 0.4) return;
        const g = slope(x, z); if (Math.hypot(g[0], g[1]) > 0.6) return;      /* nothing loose lies on a bank */
        const R = lib[kind], yaw = r() * 6.283, tilt = flat ? 0.1 : 0.75, q = quat(yaw, g[1] * 0.8 + (r() - 0.5) * tilt, -g[0] * 0.8 + (r() - 0.5) * tilt), u = r(), k = 0.8 + r() * 0.4, t = pale ? [1.62, 1.56, 1.44] : tones[u < 0.34 ? 0 : u < 0.56 ? 1 : u < 0.76 ? 2 : u < 0.84 ? 3 : u < 0.93 ? 4 : 5];
        const T_ = { R, x, y: 0, z, s, yaw, q, tone: t.map((v) => 10 + v * k), ball: R.ball * s, loose: true }, key = Math.floor(x / LC) * 4096 + Math.floor(z / LC);
        const c = turn(q, R.lo.map((v, i) => (v + R.hi[i]) / 2)), tall = [0, 1, 2].reduce((a, i) => a + Math.abs(turn(q, [0, 1, 2].map((j) => (j === i ? R.span[i] / 2 : 0)))[1]), 0) * 0.82;
        T_.x -= c[0] * s; T_.z -= c[2] * s; T_.y = land.height(x, z) + s * (tall * (1 - 2 * sink) - c[1]); x = T_.x; z = T_.z;      /* its own middle lies on the spot, sunk by a share of how high it really stands */
        T_.mid = [x + c[0] * s, T_.y + c[1] * s, z + c[2] * s]; if (!loose.has(key)) loose.set(key, []); loose.get(key).push(T_); looseN++;
      };
      const near_ = (w, q, o, j) => [q.x - q.tz * o + (r() - 0.5) * j, q.z + q.tx * o + (r() - 0.5) * j];
      for (const w of L.roads) { if (w.quiet) continue;
        if (w.width < 1.1) continue; const len = w.len[w.len.length - 1], half = (w.width / 2) * (w.width > 2.4 ? 0.68 : w.width > 1.7 ? 0.78 : 0.9), big = w.width > 1.9 ? 1 : 0.75;
        for (let a = 2; a < len; a += 0.34) {
          const q = SK.lineAt(w, a), n = n2(a / 5.2, w.width * 31, 651) * 0.6 + n2(a / 1.5, w.width * 17, 653) * 0.4, drift = SK.smooth(0.36, 0.62, n);
          for (let c_ = 0, many = 0.75 + drift * 2.3; c_ < many; c_++) { if (r() > 0.34) continue;      /* a cobble, and what broke off it close by */
            const side = r() < 0.5 ? -1 : 1, o = side * half * (r() < 0.78 ? 0.8 + 0.75 * r() : r() * 0.8), [x, z] = near_(w, q, o, 0.3), s = (0.024 + Math.pow(r(), 2.4) * 0.1) * big; drop(one(BOULDERS), x, z, s, 0.42 + r() * 0.3, r() < 0.6);
            for (let k = 0, m = Math.floor(r() * (1.5 + drift * 4)); k < m; k++) { const b = r() * 6.283, e = s * (1.1 + r() * 4) + 0.03; drop(one(BOULDERS), x + Math.cos(b) * e, z + Math.sin(b) * e, 0.009 + Math.pow(r(), 2) * 0.022, 0.3 + r() * 0.3); }
          }
        }
        /* where the ground was soft someone once threw in a load of fieldstones: they lie bedded shoulder to shoulder,
           trodden round, only their crowns still out of the earth */
        for (let a = 3 + r() * 14; a < len; a += 16 + r() * 34) {
          const R0 = 0.55 + r() * 1.0, o0 = (r() - 0.5) * half * 1.3, here = [], want = Math.round(R0 * R0 * 46);
          for (let k = 0; k < want * 2 && here.length < want; k++) { const b = r() * 6.283, d = Math.sqrt(r()), u = a + Math.cos(b) * d * R0 * 1.9, o = o0 + Math.sin(b) * d * R0 * 0.85; if (u < 1 || u > len - 1 || Math.abs(o) > half * 1.25) continue; const s = (0.03 + Math.pow(r(), 1.9) * 0.085) * (1.1 - 0.45 * d), reach = s * 1.15;
            if (here.some((p) => Math.hypot(p[0] - u, p[1] - o) < (p[2] + reach) * 0.86)) continue; here.push([u, o, reach]); const q = SK.lineAt(w, u); drop(one(BOULDERS), q.x - q.tz * o, q.z + q.tx * o, s, 0.56 + r() * 0.2, true, r() < 0.12); }
        }
        /* what was in the way was thrown aside: pale field stones in loose heaps along the edge, half grown over, a few rolled back into the way */
        if (w.width > 2.2) for (let a = 5 + r() * 14; a < len; a += 13 + r() * 26) {
          const sd = r() < 0.5 ? -1 : 1, m = 7 + Math.floor(r() * 17), long = 0.8 + r() * 1.8, at0 = w.width / 2 + 0.15 + r() * 0.35;
          for (let k = 0; k < m; k++) { const u = a + (r() + r() - 1) * long, o = sd * (at0 + (r() + r() - 1) * 0.5), q = SK.lineAt(w, Math.max(0.5, Math.min(len - 0.5, u))), s = 0.045 + Math.pow(r(), 2.3) * 0.17; drop(one(BOULDERS), q.x - q.tz * o, q.z + q.tx * o, s, 0.36 + r() * 0.25, r() < 0.5, true); }
          if (r() < 0.7) for (let k = 0; k < 3; k++) { const o = sd * at0 * r() * 0.8, q = SK.lineAt(w, Math.max(0.5, Math.min(len - 0.5, a + (r() - 0.5) * 3))); drop(one(BOULDERS), q.x - q.tz * o, q.z + q.tx * o, 0.05 + r() * 0.07, 0.35 + r() * 0.2, false, true); }
        }
        /* ribs of bedrock, worn flat by a thousand wheels, lying across the way in a handful */
        for (let a = 4 + r() * 9; a < len; a += 10 + r() * 22) {
          if (n2(a / 23, w.width * 13, 657) < 0.33) continue; const q = SK.lineAt(w, a), o0 = (r() < 0.5 ? -1 : 1) * half * (r() < 0.8 ? 0.85 + r() * 0.75 : r() * 0.7), pale = r() < 0.75;
          for (let k = 0, m = 3 + Math.floor(r() * 5); k < m; k++) { const [x, z] = near_(w, SK.lineAt(w, Math.min(len, Math.max(0, a + (r() - 0.5) * 4))), o0, 1.1), s = (0.055 + Math.pow(r(), 1.8) * 0.13) * big; drop(one(SLABS), x, z, s, 0.5 + r() * 0.3, true, pale && r() < 0.6); }
        }
      }
      const looseNear = (cam, far, f) => { const i0 = Math.floor((cam[0] - far) / LC), i1 = Math.floor((cam[0] + far) / LC), j0 = Math.floor((cam[2] - far) / LC), j1 = Math.floor((cam[2] + far) / LC); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const c = loose.get(i * 4096 + j); if (c) for (const t of c) f(t); } };
      /* stones picked off the ploughland, thrown along the balks */
      for (const B of L.balks) { const tone = grey(1.4), rich = r(); for (let i = 1; i < B.length; i++) { if (n2(i / 5, B[0][0], 627) > 0.3 + rich * 0.35) continue; for (let k = 0, m = 1 + Math.floor(r() * 4); k < m; k++) { const x = B[i][0] + (r() - 0.5) * 2.6, z = B[i][1] + (r() - 0.5) * 2.6, s = 0.13 + Math.pow(r(), 2.4) * 0.5; if (free(x, z, s + 0.3)) lay(one(BOULDERS), x, z, s, 0.25, tone.map((q) => q * (0.9 + r() * 0.2))); } } }
      /* the creek rolls its stones: banks and bed */
      for (const W of L.waterLines) { const P = W.pts;
      for (let i = 1; i < P.length; i++) { const [x0, z0] = P[i - 1], [x1, z1] = P[i]; if (Math.max(Math.abs(x1), Math.abs(z1)) > 496) continue; const l = Math.hypot(x1 - x0, z1 - z0) || 1, w = land.riverDist(x1, z1).half, at_ = L.glade && Math.hypot(x1 - L.glade.x, z1 - L.glade.z) < 30, many = (at_ ? 4 : 1) + Math.floor(5 * SK.smooth(0.35, 0.75, n2(i / 7, 3, 631)));
        for (let k = 0; k < many; k++) { const o = (r() + r() - 1) * (w + 1.5), x = x1 - ((z1 - z0) / l) * o + (r() - 0.5) * 2, z = z1 + ((x1 - x0) / l) * o + (r() - 0.5) * 2, s = (0.1 + Math.pow(r(), 3) * 0.75) * (W.n ? 0.6 : 1), t = land.roadDist(x, z); if (t.d < t.width / 2 + 0.6) continue; lay(one(BOULDERS), x, z, s, 0.25, grey(1.35)); }
        /* in a wood the brook runs between great mossed blocks, half in the bank and half in the water, with their broken-off pieces about them */
        if (land.forest(x1, z1).k > 0.2 && r() < (at_ ? 0.95 : 0.62)) { const sd = r() < 0.5 ? -1 : 1, s = 0.32 + Math.pow(r(), 1.6) * 0.85, o = (w + (r() - 0.35) * 0.9) * sd, x = x1 - ((z1 - z0) / l) * o, z = z1 + ((x1 - x0) / l) * o, t = land.roadDist(x, z); if (t.d > t.width / 2 + s + 0.3 && !list.some((e) => e.ball > 0.6 && Math.hypot(e.x - x, e.z - z) < s + 0.5)) { const tone = grey(1.05); lay(one(BOULDERS), x, z, s, 0.22, tone); for (let k = 0; k < 4; k++) { const b = r() * 6.28, d = s * (0.95 + r() * 1.2), q = 0.08 + r() * r() * 0.3; lay(one(BOULDERS), x + Math.cos(b) * d, z + Math.sin(b) * d, q, 0.25, tone.map((e) => e * (0.88 + r() * 0.24))); } } } } }

      /* about the bridge in the wood great blocks have come to rest, shouldering the water from side to side: each with its
         back in the bank, its foot in the stream and its broken-off pieces below it */
      { const c = L.crossings.find((q) => q.road.id === 'brook'); if (c) { const W = c.w.line, a0 = c.w.along;
        for (const [da, o, s] of [[3.4, 1.5, 0.75], [4.6, -1.2, 0.5], [6.2, 1.9, 1.1], [7.3, -1.9, 0.85], [9.4, 0.6, 0.42], [11.0, -2.1, 1.25], [12.6, 1.7, 0.7], [15.2, 1.3, 0.95], [17.5, -1.4, 0.7], [20.5, 2.2, 1.3], [23.5, -1.7, 0.9], [-3.2, -1.6, 0.8], [-4.8, 1.3, 0.55], [-6.6, -2.2, 1.2], [-8.1, 1.7, 0.8], [-10.4, -0.7, 0.45], [-12.4, 2.0, 1.1], [-14.8, -1.6, 0.75], [-18.2, 1.9, 1.15], [-21.6, -1.9, 0.9]]) {
          const q = SK.lineAt(W, a0 + da), x = q.x - q.tz * o, z = q.z + q.tx * o, t = land.roadDist(x, z); if (t.d < t.width / 2 + s * 0.8) continue; const tone = grey(1.12); lay(one(BOULDERS), x, z, s, 0.16, tone);
          for (let k = 0; k < 7; k++) { const b = r() * 6.283, e = s * (0.75 + r() * 0.9), v = s * (0.1 + Math.pow(r(), 2) * 0.32), px = x + Math.cos(b) * e, pz = z + Math.sin(b) * e, tt = land.roadDist(px, pz); if (tt.d > tt.width / 2 + v) lay(one(BOULDERS), px, pz, v, 0.2, tone.map((m) => m * (0.85 + r() * 0.3))); } } } }

      /* ---------- feet, grass and shade ---------- */
      for (const t of list) if (t.face) { const R = t.R, l = R.levels[Math.min(2, R.levels.length - 1)], dv = new DataView(l.vb.buffer, l.vb.byteOffset, l.vb.byteLength), ix = new Uint16Array(l.ib.slice().buffer), n = l.vb.byteLength / 20, P = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const p = turn(t.q, [0, 1, 2].map((a) => (R.lo[a] + R.span[a] * (dv.getUint16(i * 20 + a * 2, true) / 65535)) * t.s)); P[i * 3] = p[0]; P[i * 3 + 1] = p[1]; P[i * 3 + 2] = p[2]; }
        const c = 0.3, rr = Math.ceil(t.ball / c) + 1, w = rr * 2 + 1, net = new Float32Array(w * w).fill(-1e9); for (let i = 0; i < ix.length; i += 3) { const [a, b, e] = [ix[i] * 3, ix[i + 1] * 3, ix[i + 2] * 3], m = Math.min(9, 1 + Math.ceil(Math.max(Math.hypot(P[a] - P[b], P[a + 2] - P[b + 2]), Math.hypot(P[a] - P[e], P[a + 2] - P[e + 2])) / c * 1.4)); for (let u = 0; u <= m; u++) for (let v = 0; v + u <= m; v++) { const f = u / m, g = v / m, h = 1 - f - g, x = Math.round((P[a] * h + P[b] * f + P[e] * g) / c) + rr, z = Math.round((P[a + 2] * h + P[b + 2] * f + P[e + 2] * g) / c) + rr, y = P[a + 1] * h + P[b + 1] * f + P[e + 1] * g; if (x >= 0 && z >= 0 && x < w && z < w && y > net[z * w + x]) net[z * w + x] = y; } } t.net = { c, rr, w, net }; }
      /* two coarser shapes for a small picture: five hundred triangles on a stone four points wide only glittered */
      if (SK.PROFILE.far < 1) for (const R of Object.values(lib)) {
        const l = R.levels[R.levels.length - 1], n = l.vb.byteLength / 20, dv = new DataView(l.vb.buffer, l.vb.byteOffset, l.vb.byteLength), ib = l.wide ? new Uint32Array(l.ib.slice().buffer) : new Uint16Array(l.ib.slice().buffer), P = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) P[i] = R.lo[i % 3] + R.span[i % 3] * (dv.getUint16(((i / 3) | 0) * 20 + (i % 3) * 2, true) / 65535);
        R.fine = R.levels.length; let from = ib.length / 3; for (const want of from > 560 ? [0.4, 0.1] : [0.25, 0.07]) { let a = R.ball * 0.02, b = R.ball, best = null; for (let k = 0; k < 9; k++) { const m = (a + b) / 2, c = SK.coarse(P, ib, m, (i) => (dv.getUint16(i * 20 + 16, true) >> 12) * 16 + (dv.getUint16(i * 20 + 18, true) >> 12)); if (c.idx.length / 3 > from * want) a = m; else { b = m; best = c; } } if (!best || best.idx.length < 24) continue;
          const vb = new Uint8Array(best.who.length * 20), o = new DataView(vb.buffer); best.who.forEach((i, v) => { vb.set(new Uint8Array(l.vb.buffer, l.vb.byteOffset + i * 20, 20), v * 20); for (let e = 0; e < 3; e++) o.setUint16(v * 20 + e * 2, SK.clamp(Math.round((best.places[v * 3 + e] - R.lo[e]) / R.span[e] * 65535), 0, 65535), true); }); R.levels.push({ vb, ib: new Uint8Array(new Uint16Array(best.idx).buffer), n: best.idx.length, wide: false, far: true }); }
      }
      const cellsOf = new Map(), SQ = 8;
      for (const t of list) { const R = t.ball, k0 = Math.floor((t.x - R) / SQ), k1 = Math.floor((t.x + R) / SQ), j0 = Math.floor((t.z - R) / SQ), j1 = Math.floor((t.z + R) / SQ); for (let j = j0; j <= j1; j++) for (let i = k0; i <= k1; i++) { const k = i * 4096 + j; if (!cellsOf.has(k)) cellsOf.set(k, []); cellsOf.get(k).push(t); } t.cos = Math.cos(-t.yaw); t.sin = Math.sin(-t.yaw); }
      SK.rockTop = (x, z, early) => {
        const c = cellsOf.get(Math.floor(x / SQ) * 4096 + Math.floor(z / SQ)); if (!c) return -1e9;
        let best = -1e9;
        for (const t of c) {
          if (early && t.late) continue;
          if (t.net) { const N_ = t.net, u = (x - t.x) / N_.c + N_.rr, v = (z - t.z) / N_.c + N_.rr, i = Math.floor(u), j = Math.floor(v); if (i < 0 || j < 0 || i >= N_.w - 1 || j >= N_.w - 1) continue; const D = N_.net, a = D[j * N_.w + i], b = D[j * N_.w + i + 1], e = D[(j + 1) * N_.w + i], f = D[(j + 1) * N_.w + i + 1]; if (Math.min(a, b, e, f) < -1e8) continue; const fu = u - i, fv = v - j; best = Math.max(best, t.y + a * (1 - fu) * (1 - fv) + b * fu * (1 - fv) + e * (1 - fu) * fv + f * fu * fv); continue; }
          const dx = (x - t.x) / t.s, dz = (z - t.z) / t.s, inv = [-t.q[0], -t.q[1], -t.q[2], t.q[3]], p = turn(inv, [dx, 0, dz]), T_ = t.R.top, u = (p[0] - t.R.lo[0]) / T_.cell - 0.5, v = (p[2] - t.R.lo[2]) / T_.cell - 0.5, i = Math.floor(u), j = Math.floor(v);
          if (i < 0 || j < 0 || i >= T_.w - 1 || j >= T_.h - 1) continue;
          const D = t.R.topData, a = D[j * T_.w + i], b = D[j * T_.w + i + 1], e = D[(j + 1) * T_.w + i], f = D[(j + 1) * T_.w + i + 1]; if (Math.min(a, b, e, f) < -20000) continue;
          const fu = u - i, fv = v - j, h = (a * (1 - fu) * (1 - fv) + b * fu * (1 - fv) + e * (1 - fu) * fv + f * fu * fv) / 100;
          best = Math.max(best, t.y + turn(t.q, [p[0], h, p[2]])[1] * t.s);
        }
        return best;
      };
      SK.floors.add((x, z, ground) => { const y = SK.rockTop(x, z); return y > ground - 0.02 ? { y, head: Infinity } : null; });
      { const M = G.MAP; for (const t of list) { const R = t.ball; for (let j = Math.max(0, Math.floor((t.z - R - M.z0) / M.step)); j <= Math.min(M.h - 1, Math.ceil((t.z + R - M.z0) / M.step)); j++) for (let i = Math.max(0, Math.floor((t.x - R - M.x0) / M.step)); i <= Math.min(M.w - 1, Math.ceil((t.x + R - M.x0) / M.step)); i++) { const k = j * M.w + i, x = M.x0 + i * M.step, z = M.z0 + j * M.step; if (SK.rockTop(x, z) > G.H[k] + 0.04) { G.C[k * 4] = 0; G.F[k * 2] = 0; } } } }
      /* which of them stand in a stream or where its splashes reach */
      for (const t of list) { if (t.loose || /^(face|outcrop)/.test(t.R.name)) continue; const q = land.riverDist(t.x, t.z); if (!q.line || q.d - q.half > t.ball + 0.5) continue; const up = Math.round((q.level - t.y) * 100) + 400; if (up > 250 && up < 700) t.brook = up * 4; }
      SK.walls = SK.walls || [];
      SK.LEDGES = [];
      for (const t of list) if (t.R.ledgeData) { const D = t.R.ledgeData; for (let i = 0; i < D.length; i += 5) { const p = turn(t.q, [D[i] * t.s, D[i + 1] * t.s, D[i + 2] * t.s]); const x = p[0] + t.x, y = p[1] + t.y, z = p[2] + t.z; if (y > land.height(x, z) + 0.4) SK.LEDGES.push({ x, y, z, up: D[i + 3], open: D[i + 4] }); } }

      /* ---------- drawing ---------- */
      const program = new SK.Program(gl, VS(G), FS(G), 'rocks'), depth = new SK.Program(gl, VS(G), FS_DEPTH, 'rocks-depth'), pelt = new SK.Program(gl, VS_MOSS(G), FS_MOSS(G), 'rock-moss'), SHELLS = 9, buffer = gl.createBuffer(), kinds = Object.values(lib);
      /* A cliff seen from its foot is a hundred and seventy thousand triangles in one piece, which the graphics
         driver cannot keep in its fast memory: once drawn, every later frame was four times slower. It is cut
         into blocks of a few metres with short indices, and the blocks out of sight are not drawn at all. */
      const cut = (l, R) => {
        const V = new DataView(l.vb.buffer, l.vb.byteOffset, l.vb.byteLength), ib = new Uint32Array(l.ib.slice().buffer), at = (v, a) => R.lo[a] + R.span[a] * (V.getUint16(v * 20 + a * 2, true) / 65535), src = new Uint8Array(l.vb.buffer, l.vb.byteOffset, l.vb.byteLength), parts = [];
        const split = (tris) => {
          const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const t of tris) for (let a = 0; a < 3; a++) { const c = at(ib[t * 3], a); if (c < lo[a]) lo[a] = c; if (c > hi[a]) hi[a] = c; }
          if (tris.length > 9000) { let a = 0; for (let b = 1; b < 3; b++) if (hi[b] - lo[b] > hi[a] - lo[a]) a = b; const key = new Map(); for (const t of tris) key.set(t, at(ib[t * 3], a)); tris.sort((x, y) => key.get(x) - key.get(y)); const h = tris.length >> 1; split(tris.slice(0, h)); split(tris.slice(h)); return; }
          tris.sort((x, y) => x - y); const map = new Map(), idx = new Uint16Array(tris.length * 3); let n = 0; for (const t of tris) for (let e = 0; e < 3; e++) { const v = ib[t * 3 + e]; let m = map.get(v); if (m === undefined) map.set(v, m = map.size); idx[n++] = m; }
          const vb = new Uint8Array(map.size * 20); for (const [v, m] of map) vb.set(src.subarray(v * 20, v * 20 + 20), m * 20);
          const c = [0, 1, 2].map((a) => (lo[a] + hi[a]) / 2); let ball = 0; for (const v of map.keys()) ball = Math.max(ball, Math.hypot(at(v, 0) - c[0], at(v, 1) - c[1], at(v, 2) - c[2]));
          parts.push({ vb, ib: idx, n: idx.length, wide: false, c, ball });
        };
        split(Array.from({ length: ib.length / 3 }, (_, i) => i)); return parts;
      };
      for (const R of kinds) for (const l of R.levels) if (l.wide) l.parts = cut(l, R);
      kinds.forEach((R, k) => { R.k = k; for (const l of R.levels.flatMap((q) => q.parts || [q])) {
        l.vao = gl.createVertexArray(); gl.bindVertexArray(l.vao); SK.glx.buffer(gl, l.vb);
        gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.UNSIGNED_SHORT, true, 20, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.UNSIGNED_BYTE, true, 20, 6); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.SHORT, true, 20, 8); gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 2, gl.UNSIGNED_SHORT, true, 20, 16);
        SK.glx.buffer(gl, l.ib, gl.STATIC_DRAW, gl.ELEMENT_ARRAY_BUFFER); for (let a = 5; a < 8; a++) { gl.enableVertexAttribArray(a); gl.vertexAttribDivisor(a, 1); } gl.bindVertexArray(null); l.vb = l.ib = null;
      } });
      const lists = kinds.map((R) => R.levels.map(() => []));
      let data = new Float32Array(12 * 1024);
      const block = (l, t, pl) => { const c = turn(t.q, l.c), x = t.x + c[0] * t.s, y = t.y + c[1] * t.s, z = t.z + c[2] * t.s, r_ = l.ball * t.s; for (let i = 0; i < 6; i++) { const p = pl[i]; if (p[0] * x + p[1] * y + p[2] * z + p[3] < -r_) return false; } return true; };
      const nearer = (p, q) => p.off - q.off, order = [], flush = (p, pl, shells, cam) => {
        let total = 0; for (const a of lists) for (const b of a) total += b.length / 2; if (!total) return [0, 0]; if (total * 12 > data.length) data = new Float32Array(total * 16);
        let n = 0; const runs = [];
        for (let k = 0; k < kinds.length; k++) for (let l = 0; l < lists[k].length; l++) { const a = lists[k][l]; if (!a.length) continue; runs.push([kinds[k], kinds[k].levels[l], n, a.length / 2, a[0]]); for (let i = 0; i < a.length; i += 2) { const t = a[i]; const o = n++ * 12, q = t.q, g = t.tone; data[o] = t.x; data[o + 1] = t.y; data[o + 2] = t.z; data[o + 3] = t.s; data[o + 4] = q[0]; data[o + 5] = q[1]; data[o + 6] = q[2]; data[o + 7] = q[3]; data[o + 8] = g[0]; data[o + 9] = g[1]; data[o + 10] = g[2] + (t.brook || 0); data[o + 11] = a[i + 1]; } }
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, n * 12), gl.STREAM_DRAW);
        if (cam) { const far_ = (t) => Math.hypot(t.mid[0] - cam[0], t.mid[1] - cam[1], t.mid[2] - cam[2]) - t.ball; runs.sort((p, q) => far_(p[4]) - far_(q[4])); }
        let tris = 0; gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
        for (let sh = shells || 1; sh > 0; sh--) {      /* the outermost shell first: what its stems hide is not worked out in the eight below */
          if (shells) p.set('uShell', sh / shells); for (const [R, big, from, m, t] of runs) { if (shells && cam && 1.3 * (1 - SK.smooth(3.5, 5.5, Math.hypot(t.mid[0] - cam[0], t.mid[1] - cam[1], t.mid[2] - cam[2]) - t.ball)) < (sh / shells) * 0.8) continue;      /* no stem on the nearest stone of this kind is that high */ p.set('uLo', R.lo).set('uSpan', R.span).set('uBasalt', /^(face|outcrop)/.test(R.name) ? 1 : 0).set('uLayer', R.layer); for (const l of big.parts || [big]) { if (big.parts && pl && m === 1 && !block(l, t, pl)) continue; gl.bindVertexArray(l.vao); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); for (let a = 0; a < 3; a++) gl.vertexAttribPointer(5 + a, 4, gl.FLOAT, false, 48, from * 48 + a * 16); gl.drawElementsInstanced(gl.TRIANGLES, l.n, l.wide ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, 0, m); tris += (l.n / 3) * m; } } }
        gl.disable(gl.CULL_FACE); gl.bindVertexArray(null); return [runs.length, tris];
      };
      const six = SK.m4.sixPlanes(), planesOf = (m) => SK.m4.planes(m, six);
      const seen = (pl, t) => { const m = t.mid; for (let i = 0; i < 6; i++) { const p = pl[i]; if (p[0] * m[0] + p[1] * m[1] + p[2] * m[2] + p[3] < -t.ball) return false; } return true; };
      for (const t of list) { const c = turn(t.q, t.R.lo.map((v, i) => (v + t.R.hi[i]) / 2)); t.mid = [t.x + c[0] * t.s, t.y + c[1] * t.s, t.z + c[2] * t.s]; }
      /* squares of ground, so that what is behind one's back or too far off to be seen is passed over in one step */
      const WIDE = 40, squares = new Map(); for (const t of list) { const key = Math.floor(t.mid[0] / WIDE) * 4096 + Math.floor(t.mid[2] / WIDE); let s = squares.get(key); if (!s) squares.set(key, (s = { list: [], lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9], big: 0 })); s.list.push(t); s.big = Math.max(s.big, t.ball); for (let a = 0; a < 3; a++) { s.lo[a] = Math.min(s.lo[a], t.mid[a] - t.ball); s.hi[a] = Math.max(s.hi[a], t.mid[a] + t.ball); } }
      for (const c of loose.values()) { const s = { list: c, lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9], big: 0, loose: true }; for (const t of c) { s.big = Math.max(s.big, t.ball); for (let a = 0; a < 3; a++) { s.lo[a] = Math.min(s.lo[a], t.mid[a] - t.ball); s.hi[a] = Math.max(s.hi[a], t.mid[a] + t.ball); } } c.square = s; }
      /* where each lies and how big it is, close together in one row of numbers: most are turned away by these alone */
      const boxes = [...squares.values()]; for (const s of [...boxes, ...[...loose.values()].map((c) => c.square)]) { const at = (s.at = new Float32Array(s.list.length * 4)); s.list.forEach((t, i) => { at[i * 4] = t.mid[0]; at[i * 4 + 1] = t.mid[1]; at[i * 4 + 2] = t.mid[2]; at[i * 4 + 3] = t.ball; }); }
      const side = new Float64Array(24);
      /* a level is good enough until its triangles are about three pixels wide */
      for (const R of kinds) R.reach = /^(face|outcrop)/.test(R.name) ? [2.6, 9, 26].map((v) => v * R.ball) : R.levels.filter((l) => !l.far).slice(0, -1).map((_, i) => R.ball * (i ? 34 : 9));
      if (SK.PROFILE.far < 1) for (const R of kinds) R.reach = R.reach.map((v, i) => v * SK.PROFILE.far * (i ? 1 : SK.PROFILE.far));
      /* grass on the ledges */
      const tuftProgram = new SK.Program(gl, VS_TUFT, FS_TUFT, 'ledge-grass'), blade = [], bi = [];
      for (let b = 0; b < 16; b++) { const o = blade.length / 4, bend = 0.25 + SK.hash2(b, 3, 5) * 0.9; for (const t of [0, 0.4, 0.75]) blade.push(-1, t, b, bend, 1, t, b, bend); blade.push(0, 1, b, bend); for (let k = 0; k < 2; k++) bi.push(o + k * 2, o + k * 2 + 1, o + k * 2 + 2, o + k * 2 + 2, o + k * 2 + 1, o + k * 2 + 3); bi.push(o + 4, o + 5, o + 6); }
      const spots = []; for (const p of SK.LEDGES) if (n2(p.x / 2.3, p.z / 2.3, 677) > 0.5) for (let k = 0; k < 2; k++) { const x = p.x + (r() - 0.5) * 0.5, z = p.z + (r() - 0.5) * 0.5, y = SK.rockTop(x, z); if (Math.abs(y - p.y) > 0.5) continue; spots.push(x, y - 0.03, z, 0.14 + r() * 0.26, r(), 0.3 + r() * 0.7, r(), 0); }
      const tuftVao = gl.createVertexArray(); gl.bindVertexArray(tuftVao); SK.glx.buffer(gl, new Float32Array(blade)); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0); SK.glx.buffer(gl, new Float32Array(spots)); for (let a = 0; a < 2; a++) { gl.enableVertexAttribArray(5 + a); gl.vertexAttribPointer(5 + a, 4, gl.FLOAT, false, 32, a * 16); gl.vertexAttribDivisor(5 + a, 1); } SK.glx.buffer(gl, new Uint16Array(bi), gl.STATIC_DRAW, gl.ELEMENT_ARRAY_BUFFER); gl.bindVertexArray(null);
      /* a stone is longer than it is broad, and a part of it is in the ground */
      const footOf = (t) => { const S = t.R.span, c = turn(t.q, t.R.lo.map((v, i) => (v + t.R.hi[i]) / 2)), long = S[0] > S[2] ? 0 : 2, w = turn(t.q, long ? [0, 0, 1] : [1, 0, 0]), R = S[2 - long] * 0.5 * t.s * 0.80, l = Math.max(0, S[long] * 0.5 * t.s * 0.80 - R), x = t.x + c[0] * t.s, z = t.z + c[2] * t.s; return { x0: x - w[0] * l, z0: z - w[2] * l, x1: x + w[0] * l, z1: z + w[2] * l, R, h: S[1] * t.s * 0.6 }; };
      const stats = (SK.ROCKS = { feet: () => { const o = list.map(footOf); for (const c of loose.values()) for (const t of c) o.push(footOf(t)); return o; }, list, lib, calls: 0, tris: 0, loose: looseN });
      engine.addCustom({
        name: 'rocks', castShadow: true, plates: true,
        draw(frame) {
          const cam = frame.camPos, pl = planesOf(frame.viewProj), zoom = SK.clamp(((frame.lod || frame.proj)[5] || 1.73) / 1.73, 0.8, 3), points = (frame.lod || frame.proj)[5] * engine.size[1] * 0.5; for (const a of lists) for (const b of a) b.length = 0;
          for (let i = 0; i < 24; i++) side[i] = pl[i >> 2][i & 3]; const small = SK.PROFILE.far < 1 ? 0.9 / points * zoom : 0;      /* a stone narrower than a point of a small picture comes and goes as one walks: it is left out */
          const each = (t, D) => {
            const size_ = (t.ball / D) * zoom, d = Math.max(0, D - t.ball * 0.6) / zoom, R = t.R, L_ = lists[R.k]; const keep = t.hl === undefined ? 0 : t.hl; let l = 0; while (l < R.reach.length && d > R.reach[l] * t.s * (t.loose ? 1.5 : 1) * (l < keep ? 0.92 : 1.06)) l++;
            if (R.fine && l === R.reach.length) { const p = t.ball / D * points; if (p < 15 * (keep > l ? 1.08 : 0.94) && R.levels.length > l + 1) { l++; if (p < 7 * (keep > l ? 1.08 : 0.94) && R.levels.length > l + 1) l++; } }      /* by the points it covers in the picture that is drawn: three or four to a triangle */
            if (size_ < Math.max(small, 0.0012 * (t.loose ? 2.4 : 1)) * (keep < 0 ? 1.25 : 1)) l = -1; if (l < 0 && keep < 0) { t.hk = frame.tick; return; }
            SK.handOver(t, l, frame, (at, share) => L_[at].push(t, share === 1 ? 1.01 : share));
          };
          const through = (s) => {
            const x0 = Math.max(s.lo[0] - cam[0], 0, cam[0] - s.hi[0]), z0 = Math.max(s.lo[2] - cam[2], 0, cam[2] - s.hi[2]), least = Math.max(s.loose ? 0.0026 : 0.0009, small * 0.9) / zoom; if (s.big < least * Math.sqrt(x0 * x0 + z0 * z0) || !SK.m4.visible(frame.planes, s.lo, s.hi)) return;
            const at = s.at, all = s.list; for (let i = 0, o = 0; i < all.length; i++, o += 4) {
              const x = at[o], y = at[o + 1], z = at[o + 2], r_ = at[o + 3], a = x - cam[0], b = y - cam[1], c = z - cam[2], D = Math.sqrt(a * a + b * b + c * c); if (r_ < least * D) continue;
              let out = false; for (let q = 0; q < 24; q += 4) if (side[q] * x + side[q + 1] * y + side[q + 2] * z + side[q + 3] < -r_) { out = true; break; } if (!out) each(all[i], D);
            }
          };
          for (const s of boxes) through(s);
          { const far = 48, i0 = Math.floor((cam[0] - far) / LC), i1 = Math.floor((cam[0] + far) / LC), j0 = Math.floor((cam[2] - far) / LC), j1 = Math.floor((cam[2] + far) / LC); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const c = loose.get(i * 4096 + j); if (c) through(c.square); } }
          /* the nearest first, within a kind and from kind to kind: a stone behind another one is then not painted at all */
          for (const k of lists) for (const a of k) if (a.length > 2) { const n = a.length >> 1; order.length = n; for (let i = 0; i < n; i++) { const t = a[i * 2], m = t.mid, x = m[0] - cam[0], y = m[1] - cam[1], z = m[2] - cam[2]; t.off = Math.sqrt(x * x + y * y + z * z) - t.ball; t.part = a[i * 2 + 1]; order[i] = t; } order.sort(nearer); for (let i = 0; i < n; i++) { a[i * 2] = order[i]; a[i * 2 + 1] = order[i].part; } }
          program.use(); engine.bindFrame(program); G.bind(gl, program); SK.scans.bind(8, 9); program.set('uAlbedo', 8).set('uSurface', 9).set('uStone', 10).set('uStoneB', 15); SK.stoneScans.bind(10, 15);
          const o = flush(program, pl, 0, cam); stats.calls = o[0]; stats.tris = o[1]; gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D_ARRAY, null); gl.activeTexture(gl.TEXTURE10); gl.bindTexture(gl.TEXTURE_2D_ARRAY, engine.textures.foliage);
          /* the stones within a few steps get their moss as stems one can see between */
          for (const k of lists) for (const a of k) { let n = 0; for (let i = 0; i < a.length; i += 2) { const t = a[i]; if (a[i + 1] >= 1 && !t.loose && t.ball > 0.12 && !/^face/.test(t.R.name) && Math.hypot(t.mid[0] - cam[0], t.mid[1] - cam[1], t.mid[2] - cam[2]) - t.ball < 5.5) { a[n++] = t; a[n++] = a[i + 1]; } } a.length = n; }
          pelt.use(); engine.bindFrame(pelt); G.bind(gl, pelt); const o2 = flush(pelt, pl, SHELLS, cam); o[0] += o2[0]; o[1] += o2[1];
          gl.activeTexture(gl.TEXTURE8); gl.bindTexture(gl.TEXTURE_2D_ARRAY, engine.textures.albedo); gl.activeTexture(gl.TEXTURE9); gl.bindTexture(gl.TEXTURE_2D_ARRAY, engine.textures.surface);
          const c = L.crag; if (Math.hypot(cam[0] - c.x, cam[2] - c.z) < 200) { tuftProgram.use(); engine.bindFrame(tuftProgram); gl.bindVertexArray(tuftVao); gl.drawElementsInstanced(gl.TRIANGLES, bi.length, gl.UNSIGNED_SHORT, 0, spots.length / 8); gl.bindVertexArray(null); o[0]++; o[1] += (bi.length / 3) * (spots.length / 8); }
          engine.stats.drawCalls += o[0]; engine.stats.triangles += o[1];
        },
        drawShadow(frame, vp, index) {
          const pl = planesOf(vp); for (const a of lists) for (const b of a) b.length = 0;
          const least = [0, 0.10, 0.28, 0.8][index]; for (const s of boxes) { if (s.big < least || !SK.m4.visible(pl, s.lo, s.hi)) continue; for (const t of s.list) { if (t.ball < least || !seen(pl, t)) continue; const n = t.R.fine || t.R.levels.length; lists[t.R.k][Math.min(n - 1, index === 0 ? 1 : n - 2)].push(t, 1.01); } }
          if (index < 2) looseNear(frame.camPos, index ? 24 : 12, (t) => { if (t.ball < (index ? 0.09 : 0.03) || !seen(pl, t)) return; lists[t.R.k][index ? 2 : 1].push(t, 1.01); });
          depth.use().set('uViewProj', vp); G.bind(gl, depth); const o = flush(depth, pl); engine.stats.shadowCalls += o[0]; engine.stats.shadowTriangles += o[1];
        },
      });
    },
  });
})();
