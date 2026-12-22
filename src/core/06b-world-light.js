/* The light of the whole valley, worked out and not guessed.
   The walked land is cut into cells a step and a half wide, thirty-two layers of them from the grass to above the
   tallest crown. First every cell learns what stands in it: how thick the leaves are and of what colour, walls, roofs.
   Then light is sent through it: how much sun reaches each cell; then from each cell the eye goes out in every
   direction and adds up what it meets, sky in the gaps, lit leaves, a sunny wall, the ground; and all that again, for
   light goes on from leaf to leaf. What is kept is how much light arrives in a cell and from which side, for red,
   green and blue apart (spherical harmonics, two bands). Trunks, leaves, grass, walls and the air itself are lit by it.
   So a wood is green and dark within and bright towards its glades because its leaves are, and for no other reason. */
(() => {
  'use strict';
  const SK = window.SK;
  const N = 288, H = 32, CELLS = [0.72, 1.65, 3.5], TOP = 36, POW = 1.35, SOLID = 2.0;      /* three nets: one fine enough for a lane, an eave and a yard, one over the village and its fields, and one over the whole valley, where the woods are. They lie above each other in one volume */

  /* SHEETS OF ONE VOLUME INTO ANOTHER, DRAWN (packSheets). gl.copyTexSubImage3D does it in one call a sheet, and that is how it was done. But under Direct3D (Chrome and Edge on Windows, through ANGLE) each such call
     holds the card and the page until the sheet has gone round by the processor: the 336 of the near net (07c) stopped everything for twelve seconds whenever that net was worked out anew, which is at the
     first step one walks and every few steps after, and the 864 of each wide net did the same whenever the moving sun had been followed once round. A drawn copy never leaves the card.
     w, h: the size of a sheet; n: how many for one colour, red, green and blue one after the other; y: how far up in the volume they are laid */
  /* TWO NUMBERS OF FOUR INSTEAD OF THREE. What arrives in a cell was kept as four numbers for red, four for green and four for blue: how much, and from which side. Every lit point read all three, up to three nets
     deep, and that was an eighth to a fifth of the whole picture (docs/perf, F4). But light does not come from one side for red and from quite another for blue: the three point nearly the same way, and what sets them apart is
     that the sky above is bluer than the ground below. So this is kept, and read in two:
       A (sheets 0 to N)   how much red, how much blue, and how much more red, how much more blue comes from above than the common direction says
       B (sheets N to 2 N) the common direction (weighed as the eye weighs colours), how much green
     Every one of them is a plain sum of light, so cells may be blended, and nets too, before it is taken apart again (sk_unpack). B by itself is what the light under the roof asks for (sk_overhead) */
  const LUMA = 'const vec3 LUMA_ = vec3(0.2126, 0.7152, 0.0722);';
  let packer = null;
  SK.packSheets = (gl, from, to, w, h, n, y) => {
    if (!packer) packer = { p: new SK.Program(gl, SK.GLSL_FULLSCREEN_VS, `uniform highp sampler3D uFrom; uniform int uZ, uY, uN; layout(location = 0) out vec4 outA; layout(location = 1) out vec4 outB; ${LUMA}
void main(){ ivec3 c = ivec3(int(gl_FragCoord.x), int(gl_FragCoord.y) - uY, uZ); vec4 r = texelFetch(uFrom, c, 0), g = texelFetch(uFrom, c + ivec3(0, 0, uN), 0), b = texelFetch(uFrom, c + ivec3(0, 0, 2 * uN), 0);
  vec3 d = LUMA_.r * r.yzw + LUMA_.g * g.yzw + LUMA_.b * b.yzw; float l = max(dot(vec3(r.x, g.x, b.x), LUMA_), 1e-7); outA = vec4(r.x, b.x, r.z - d.y * r.x / l, b.z - d.y * b.x / l); outB = vec4(d, g.x); }`, 'sheet-pack'), fbo: gl.createFramebuffer(), vao: gl.createVertexArray() };
    gl.bindFramebuffer(gl.FRAMEBUFFER, packer.fbo); gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]); gl.viewport(0, y, w, h); gl.bindVertexArray(packer.vao);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.disable(gl.SCISSOR_TEST); gl.depthMask(false); gl.colorMask(true, true, true, true);
    gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_3D, from); const p = packer.p.use().set('uFrom', 15).set('uY', y).set('uN', n);
    for (let z = 0; z < n; z++) { for (let i = 0; i < 2; i++) gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, to, 0, z + i * N); p.set('uZ', z); gl.drawArrays(gl.TRIANGLES, 0, 3); }
    for (let i = 0; i < 2; i++) gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, null, 0, 0); gl.bindTexture(gl.TEXTURE_3D, null); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindVertexArray(null);
  };

  /* a fourth net goes along with the eye (07c); it lies above the three in the same volume */
  const NEAR = SK.NEAR_NET = { N, H, M: 112, MH: 40, MC: 0.4, MY: 0.45, LAYERS: CELLS.length }, TALL = H * CELLS.length + NEAR.MH;
  const COMMON = `
const float TOP_ = ${TOP}.0, POW_ = ${POW};
float sk_floorOf(float h){ return pow(clamp(h / TOP_, 0.0, 1.0), 1.0 / POW_); }`;
  SK.GLSL_WORLD = SK.GLSL_DESK + `
uniform highp sampler3D uWorld; uniform vec4 uWorldAt, uWorldMid, uWorldWide, uWorldNear; uniform float uSkyK; uniform vec2 uWorldGain;      /* its corner (x, z), 1 / size, 1 when there is one; how bright the sky is for things */
${COMMON}
struct SKWorld { vec4 r, g, b; float k, wood, near_; };
#define NEAR_H_ ${(NEAR.MH * NEAR.MY).toFixed(3)}
#define NEAR_U_ ${(NEAR.M / N).toFixed(8)}
#define NEAR_O_ ${(NEAR.M / (N * 2)).toFixed(8)}
#define NEAR_Y_ ${H * CELLS.length}.0
#define NEAR_N_ ${NEAR.MH}.0
#define NEAR_T_ ${TALL}.0
${LUMA}
const vec3 PACK_B = vec3(0.0, 0.0, 0.5);
void sk_net(inout vec4 A, inout vec4 B, vec2 u, float y, float net, float k){ k *= uWorldGain.x; vec3 v = vec3(u.x, (net + y) * ${(H / TALL).toFixed(8)}, clamp(u.y, 0.5 / ${N}.0, 1.0 - 0.5 / ${N}.0) * 0.5); A += k * textureLod(uWorld, v, 0.0); B += k * textureLod(uWorld, v + PACK_B, 0.0); }
void sk_unpack(inout SKWorld w, vec4 A, vec4 B){
  float l = max(dot(vec3(A.x, B.w, A.y), LUMA_), 1e-7); vec3 r = B.xyz * (A.x / l) + vec3(0.0, A.z, 0.0), b = B.xyz * (A.y / l) + vec3(0.0, A.w, 0.0);
  w.r = vec4(A.x, r); w.b = vec4(A.y, b); w.g = vec4(B.w, (B.xyz - LUMA_.r * r - LUMA_.b * b) / LUMA_.g); }
/* the three nets about the village, still packed */
void sk_widePacked(vec3 P, inout SKWorld w, out vec4 A, out vec4 B){
  A = B = vec4(0.0); w.k = w.wood = w.near_ = 0.0; if (uWorldAt.w < 0.5) return;
  vec2 u = (P.xz - uWorldAt.xy) * uWorldAt.z, m = (P.xz - uWorldMid.xy) * uWorldMid.z, f = (P.xz - uWorldWide.xy) * uWorldWide.z;
  float eu = min(min(u.x, 1.0 - u.x), min(u.y, 1.0 - u.y)), em = min(min(m.x, 1.0 - m.x), min(m.y, 1.0 - m.y)), ef = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)), far_ = max(eu, max(em, ef)); if (far_ <= 0.0) return;
  vec4 oc_ = sk_occ(P.xz); float h = P.y - oc_.a; w.wood = oc_.r; w.k = smoothstep(0.0, 0.04, far_) * (1.0 - smoothstep(TOP_ * 0.82, TOP_, h)); if (w.k <= 0.0) return;
  float y = clamp(sk_floorOf(h), 0.5 / ${H}.0, 1.0 - 0.5 / ${H}.0), a = smoothstep(0.0, 0.05, eu), b = (1.0 - a) * smoothstep(0.0, 0.04, em), c = 1.0 - a - b;
  if (a > 0.0) sk_net(A, B, u, y, 0.0, a); if (b > 0.0) sk_net(A, B, m, y, 1.0, b); if (c > 0.0) sk_net(A, B, f, y, 2.0, c);
}
SKWorld sk_wideWorld(vec3 P){ SKWorld w; vec4 A, B; sk_widePacked(P, w, A, B); sk_unpack(w, A, B); return w; }
SKWorld sk_worldAsk(vec3 P){
  ${SK.PERF && SK.PERF.flatWorld ? 'SKWorld w0; w0.r = w0.g = w0.b = vec4(0.0); w0.k = w0.wood = w0.near_ = 0.0; return w0;' : ''}
  /* wholly inside the fine net the wide ones have no say: they are not asked then */
  if (uWorldNear.w > 0.5) { vec2 u_ = (P.xz - uWorldNear.xy) * uWorldNear.z; float e_ = min(min(u_.x, 1.0 - u_.x), min(u_.y, 1.0 - u_.y)), h_ = (P.y - sk_occ(P.xz).a) / NEAR_H_;
    if (e_ >= 0.14 && h_ <= 0.80) { SKWorld w; vec3 v = vec3(u_.x * NEAR_U_, (NEAR_Y_ + clamp(h_ * NEAR_N_, 0.5, NEAR_N_ - 0.5)) / NEAR_T_, u_.y * NEAR_O_); sk_unpack(w, textureLod(uWorld, v, 0.0) * uWorldGain.y, textureLod(uWorld, v + PACK_B, 0.0) * uWorldGain.y); w.k = w.near_ = 1.0; w.wood = sk_occ(P.xz).r; return w; } }
  SKWorld w; vec4 A, B; sk_widePacked(P, w, A, B);
  if (uWorldNear.w > 0.5) { vec2 u = (P.xz - uWorldNear.xy) * uWorldNear.z; float e = min(min(u.x, 1.0 - u.x), min(u.y, 1.0 - u.y)); if (e > 0.0) { float h = (P.y - sk_occ(P.xz).a) / NEAR_H_, n = smoothstep(0.0, 0.14, e) * (1.0 - smoothstep(0.80, 0.98, h));
    if (n > 0.0) { vec3 v = vec3(u.x * NEAR_U_, (NEAR_Y_ + clamp(h * NEAR_N_, 0.5, NEAR_N_ - 0.5)) / NEAR_T_, u.y * NEAR_O_); A = mix(A, uWorldGain.y * textureLod(uWorld, v, 0.0), n); B = mix(B, uWorldGain.y * textureLod(uWorld, v + PACK_B, 0.0), n); w.k = mix(w.k, 1.0, n); w.near_ = n; } } }
  sk_unpack(w, A, B); return w;
}
/* the same place is asked by the light, by the gleam and by the shade: worked out once */
SKWorld sk_worldWas; vec3 sk_worldAt = vec3(1e9);
/* a hand's breadth away it is the same place: the cells are forty times as wide */
SKWorld sk_world(vec3 P){ vec3 d_ = P - sk_worldAt; if (dot(d_, d_) < 0.03) return sk_worldWas; sk_worldAt = P; sk_worldWas = sk_worldAsk(P); return sk_worldWas; }
/* light that falls on a face turned to n, out of one colour's two bands: never below nought, however one-sided it is */
float sk_side(vec4 c, vec3 n){ float a0 = max(c.x, 1e-5), l = length(c.yzw); if (l < 1e-6) return a0; float q = clamp(0.5 + 0.5 * dot(c.yzw, n) / l, 0.0, 1.0), k = min(l / a0 * K_cellAim, 0.97), p = 1.0 + 2.0 * k, a = (1.0 - k) / (1.0 + k); return a0 * (a + (1.0 - a) * (p + 1.0) * pow(q, p)); }
/* beyond the worked-out land: the open sky, the lit ground, and under far crowns what is left of both */
vec3 sk_openLight(vec3 P, vec3 n){
  vec3 E = textureLod(uIrradiance, n, 0.0).rgb * vec3(0.94, 1.0, 1.04) * uSkyK * (0.5 + 0.5 * smoothstep(-0.9, 0.5, n.y)) + uGroundBounce * (0.5 - 0.5 * n.y);
  if (uOccOn > 0.5) { vec4 oc = sk_occ(P.xz); float in_ = oc.r * (1.0 - smoothstep(0.3, 1.0, (P.y - oc.a) / max(oc.b, 4.0))); E *= exp(-in_ * vec3(1.75, 1.45, 1.95)); }
  return E;
}
/* the cells know one green for a whole crown; in truth bark, earth and dry leaves stand among it */
vec3 sk_sober(vec3 E, float wood, float near_){ float l = dot(E, vec3(0.2126, 0.7152, 0.0722)); float g = smoothstep(0.02, 0.3, (E.g - max(E.r, E.b)) / max(E.g, 1e-4)); return mix(l * mix(vec3(0.99, 1.0, 1.0), vec3(0.94, 1.0, 0.94), wood), E, mix(mix(0.88, K_cellHue, max(g, wood)), 0.90, near_));      /* under crowns the light has come through leaves and off them: it is green, and the shade with it. Held nearly grey, a third of the dark in a wood had no colour at all; on a photograph a fifth */ }
/* How dark the shade is. The sky gives a place in the shade a seventh to a tenth of what the sun gives the ground beside it, not a
   third: so every shadow stands out, a tree's as well as a house's. A wood, where all is shade, is left nearly as it is */
/* Under the roof of a wood what reaches the shade has come through leaves, and past them from a blue sky: red is what the leaves keep back. So the shade there is a cool green, on litter and bark as well as on leaves
   (four woods of KCD2: the whole picture leans to a* -3.3 to -4.4, b* 3 to 6). In a village no leaves hang over the shade and it stays as the sky and the warm ground make it: the map of the woods says which (sk_trueWood) */
float sk_tawny = 0.0;      /* how brown the thing is that is being lit: set by evaluateLighting (07b) */
vec3 sk_underRoof(vec3 P){ return mix(vec3(1.0), vec3(1.0 - 0.26 * K_shadeGreen, 1.0 + 0.045 * K_shadeGreen, 1.0 + 0.20 * K_shadeBlue), sk_trueWood(P.xz) * (1.0 - K_tawnyHold * sk_tawny)); }
/* THE LIGHT UNDER THE ROOF. What lies in the shade of a wood is lit by the leaves above it, and those are bright where the sun strikes them and dark where it does not. The widest net knows it: its green, asked eight metres
   overhead, is the brightness of the crowns there (first number) and the side it comes from (the other three). Cells three and a half metres wide: broad and calm, as that light is. One look at one map */
vec4 sk_overhead(vec3 P){ vec2 f = (P.xz - uWorldWide.xy) * uWorldWide.z; if (uWorldAt.w < 0.5 || min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)) < 0.01) return vec4(0.0);
  float y = clamp(sk_floorOf(P.y - sk_occ(P.xz).a + 8.0), 0.5 / ${H}.0, 1.0 - 0.5 / ${H}.0); return uWorldGain.x * textureLod(uWorld, vec3(f.x, (${CELLS.length - 1}.0 + y) * ${(H / TALL).toFixed(8)}, clamp(f.y, 0.5 / ${N}.0, 1.0 - 0.5 / ${N}.0) * 0.5 + 0.5), 0.0).wxyz; }
uniform vec2 uDark; float sk_dark(float wood){ return mix(uDark.x, uDark.y, smoothstep(0.15, 0.7, wood)); }
/* all of it over pi, as it falls on a face turned to n */
vec3 sk_ambient(SKWorld w, vec3 P, vec3 n){ vec3 E = w.k < 0.999 ? sk_openLight(P, n) : vec3(0.0); vec3 under_ = sk_underRoof(P); E *= under_; if (w.k <= 0.0) return E * sk_dark(w.wood);
  /* a cell of close-set twigs is darker in its middle than at the twig one looks at, which always has some opening before it: a little of the open light reaches every one */
  vec3 L = sk_sober(vec3(sk_side(w.r, n), sk_side(w.g, n), sk_side(w.b, n)), w.wood, w.near_) * mix(1.0, K_cellGain, w.wood); float l = dot(L, vec3(0.2126, 0.7152, 0.0722)), least = mix(0.09, K_cellLeast, w.wood) * dot(textureLod(uIrradiance, vec3(0.0, 1.0, 0.0), 0.0).rgb, vec3(0.2126, 0.7152, 0.0722)) * uSkyK * (0.62 + 0.38 * n.y) * sk_dark(w.wood) * (1.0 - 0.35 * w.near_ * (1.0 - w.wood));      /* the floor of a wood sees a third of what its crowns do, near the eye as far from it: one rule for both, or the wood stands lit behind a black foreground */
  L += max(least - l, 0.0) * mix(vec3(0.97, 1.0, 1.03), vec3(0.90, 1.0, 0.98), w.wood); float d_ = sk_dark(w.wood); return mix(E * d_, L * under_, w.k); }
/* and as it fills the air, from all sides at once */
vec3 sk_airLight(SKWorld w, vec3 P){ vec3 E = w.k < 0.999 ? 0.5 * (sk_openLight(P, vec3(0.0, 1.0, 0.0)) + sk_openLight(P, vec3(0.0, -1.0, 0.0))) : vec3(0.0); return mix(E, vec3(w.r.x, w.g.x, w.b.x) / mix(sk_dark(w.wood), 1.0, 0.35), w.k) * sk_underRoof(P); }`;

  const VS = `void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
  const HEAD = `${COMMON}
uniform highp sampler3D uMatter; uniform highp sampler2D uLand; uniform int uZ, uRow; uniform vec3 uSun, uSunE; uniform float CELL_;
const float N_ = ${N}.0, H_ = ${H}.0;
/* a cell's middle; places are counted from the corner, heights from the lowest land */
vec3 cell(vec2 at, int z, out float ground){ vec2 u = vec2(at.x, float(z) + 0.5) / N_; ground = textureLod(uLand, u, 0.0).a; return vec3(u.x * N_ * CELL_, ground + pow(at.y / H_, POW_) * TOP_, u.y * N_ * CELL_); }
vec3 in3(vec3 p, float h){ return vec3(p.x, 0.0, p.z) / (N_ * CELL_) + vec3(0.0, clamp(sk_floorOf(h), 0.5 / H_, 1.0 - 0.5 / H_), 0.0); }
bool away(vec3 p, float h){ return h > TOP_ || p.x < 0.0 || p.z < 0.0 || p.x > N_ * CELL_ || p.z > N_ * CELL_; }
float thick(float a){ return a * a * ${SOLID.toFixed(1)}; }`;
  /* how much of the sun comes down to each cell */
  const FS_SUN = `${HEAD}
uniform highp sampler2D uTrees, uPoolMap, uWoods; uniform vec3 uFrom;
${SK.GLSL_GAPFN}
out vec4 outColor;
void main(){
  float g; vec3 p = cell(gl_FragCoord.xy, uZ, g); float t = 0.35 * CELL_, ds = 0.75 * CELL_, deep = 0.0, hard = 0.0;
  for (int i = 0; i < 34; i++) { vec3 q = p + uSun * (t + ds * 0.5); float h = q.y - textureLod(uLand, q.xz / (N_ * CELL_), 0.0).a; if (away(q, h)) break; if (h < -0.4) { deep = hard = 20.0; break; } float k_ = thick(textureLod(uMatter, in3(q, h), 0.0).a) * ds; deep += k_; hard += k_ * smoothstep(0.8, 1.6, k_ / ds); t += ds; ds *= 1.06; if (deep > 7.0) break; }
  /* through the gaps between the boughs the sun comes down whole, the same gaps that lie on the ground as spots (06a) */
  float open = 0.0, wood = min(textureLod(uTrees, p.xz / (N_ * CELL_), 0.0).r, textureLod(uWoods, (uFrom.xz + p.xz) / 1280.0 + 0.5, 0.0).r); if (wood > 0.1) for (int i = 0; i < 9; i++) { vec3 q_ = uFrom + p + vec3(i % 3 - 1, 0.0, i / 3 - 1) * 0.33 * CELL_; open += sk_poolOpen(textureLod(uPoolMap, sk_poolSpot(q_, uSun), 0.0).r, q_, wood) ? 0.1111 : 0.0; }
  outColor = vec4(mix(exp(-deep), exp(-hard - 0.12 * (deep - hard)), open));
}`;
  /* what each cell sends on: lit by the sun, and by what has already been gathered. rgb: light, a: how thick it is */
  const FS_SOURCE = `${HEAD}
uniform highp sampler3D uReach, uSoFar; uniform float uMore;
out vec4 outColor;
void main(){
  ivec3 c = ivec3(ivec2(gl_FragCoord.xy), uZ); vec4 m = texelFetch(uMatter, c, 0); float s = texelFetch(uReach, c, 0).r, dense = thick(m.a), wall = smoothstep(0.5, 1.2, dense);
  vec3 all = vec3(0.0); if (uMore > 0.5) { all.rb = texelFetch(uSoFar, c + ivec3(0, uRow, 0), 0).xy; all.g = texelFetch(uSoFar, c + ivec3(0, uRow, ${N}), 0).w; }
  outColor = vec4(m.rgb * m.rgb * (uSunE * s * 0.0796 * (1.0 - wall) + all), dense);
}`;
  const FS_GROUND = `${HEAD}
${LUMA}
uniform highp sampler3D uReach, uSoFar; uniform float uMore;
out vec4 outColor;
void main(){
  ivec2 c = ivec2(gl_FragCoord.xy); vec4 l = texelFetch(uLand, c, 0); float s = 0.5 * (texelFetch(uReach, ivec3(c.x, 0, c.y), 0).r + texelFetch(uReach, ivec3(c.x, 1, c.y), 0).r); vec3 all = vec3(0.0);
  if (uMore > 0.5) { vec4 A = texelFetch(uSoFar, ivec3(c.x, 1 + uRow, c.y), 0), B = texelFetch(uSoFar, ivec3(c.x, 1 + uRow, c.y + ${N}), 0); float k = B.y / max(dot(vec3(A.x, B.w, A.y), LUMA_), 1e-7), r = k * A.x + A.z, b = k * A.y + A.w; all = max(vec3(A.x + 2.0 * r, B.w + 2.0 * (B.y - LUMA_.r * r - LUMA_.b * b) / LUMA_.g, A.y + 2.0 * b), 0.0); }
  outColor = vec4(l.rgb * (uSunE * s * uSun.y * 0.3183 + all), 1.0);
}`;
  const FS_GATHER = (dirs) => `${HEAD}
uniform highp sampler3D uSource, uReach; uniform highp sampler2D uFloor, uTrees; uniform vec2 uDark; uniform float uTurn; uniform samplerCube uSky; uniform float uSkyK; uniform vec3 uFloorOpen;
layout(location = 0) out vec4 outR; layout(location = 1) out vec4 outG; layout(location = 2) out vec4 outB;
void main(){
  float g0; vec2 at_ = gl_FragCoord.xy - vec2(0.0, float(uRow)); vec3 p = cell(at_, uZ, g0); float h0 = p.y - g0, sky_ = uSkyK * mix(uDark.x, uDark.y, smoothstep(0.15, 0.7, textureLod(uTrees, vec2(at_.x, float(uZ) + 0.5) / N_, 0.0).r));
  /* a cell that lies in a wall speaks for the face of the wall: it steps out first */
  { vec3 u = in3(p, h0); float e = 1.0 / N_; float x0 = textureLod(uMatter, u - vec3(e, 0, 0), 0.0).a, x1 = textureLod(uMatter, u + vec3(e, 0, 0), 0.0).a, z0 = textureLod(uMatter, u - vec3(0, 0, e), 0.0).a, z1 = textureLod(uMatter, u + vec3(0, 0, e), 0.0).a, me = textureLod(uMatter, u, 0.0).a;
    if (me > 0.62) { vec2 d = vec2(x0 * x0 - x1 * x1, z0 * z0 - z1 * z1); float l = length(d); if (l > 0.05) p.xz += d / l * CELL_ * 1.3; else p.y += 1.2; } }
  vec4 R = vec4(0.0), G = vec4(0.0), B = vec4(0.0);
  for (int i = 0; i < ${dirs}; i++) {
    float y = 1.0 - (float(i) + 0.5) * 2.0 / ${dirs}.0, a = float(i) * 2.39996323 + uTurn, r = sqrt(1.0 - y * y); vec3 d = vec3(cos(a) * r, y, sin(a) * r), L = vec3(0.0); float T = 1.0, t = 0.4 * CELL_, ds = 0.85 * CELL_;
    for (int k = 0; k < 15; k++) {
      vec3 q = p + d * (t + ds * 0.5); vec2 uv = q.xz / (N_ * CELL_); float h = q.y - textureLod(uLand, uv, 0.0).a;
      if (away(q, h)) break; if (h < 0.0) { L += T * textureLod(uFloor, uv, 0.0).rgb; T = 0.0; break; }
      vec4 s = textureLod(uSource, in3(q, h), 0.0); float o = 1.0 - exp(-s.a * ds); L += T * o * s.rgb;
      /* a wall or a roof sends the sun back from the side the sun falls on and from no other: what the light of the place just before it is, the face is lit by */
      if (s.a > 0.5 && o > 0.04) { vec3 b_ = q - d * (0.5 * ds + 0.6 * CELL_); float hb = max(b_.y - textureLod(uLand, b_.xz / (N_ * CELL_), 0.0).a, 0.1), lit = textureLod(uReach, in3(b_, hb), 0.0).r; if (lit > 0.01) { vec3 c_ = textureLod(uMatter, in3(q, h), 0.0).rgb; L += T * o * smoothstep(0.5, 1.2, s.a) * c_ * c_ * uSunE * lit * 0.3183 * (0.22 + 0.78 * max(dot(-d, uSun), 0.0)); } } T *= 1.0 - o; if (T < 0.015) break; t += ds; ds *= 1.2;
    }
    if (T > 0.01) L += T * (d.y > -0.02 ? textureLod(uSky, vec3(d.x, max(d.y, 0.02), d.z), 5.0).rgb * vec3(0.94, 1.0, 1.04) * sky_ : uFloorOpen);
    R += L.r * vec4(1.0, d); G += L.g * vec4(1.0, d); B += L.b * vec4(1.0, d);
  }
  outR = R / ${dirs}.0; outG = G / ${dirs}.0; outB = B / ${dirs}.0;
}`;

  /* where a kind of tree has its leaves: how much of them in eight rings out and twelve floors up, from its own model */
  SK.leafProfile = (t) => {
    const l = t.levels[t.levels.length - 1], v = new Int16Array(l.vertices.slice().buffer), ix = new Uint32Array(l.indices.slice().buffer), seen = new Uint8Array(v.length / 14), out = new Float32Array(96); let all = 0;
    for (let i = l.woodTris * 3; i < ix.length; i++) { const k = ix[i]; if (seen[k]) continue; seen[k] = 1; const x = v[k * 14] * t.scale, y = v[k * 14 + 1] * t.scale, z = v[k * 14 + 2] * t.scale; const r = Math.min(7, Math.floor((Math.hypot(x, z) / t.radius) * 8)), h = Math.max(0, Math.min(11, Math.floor((y / t.height) * 12))); out[h * 8 + r]++; all++; }
    /* leaf over ground, five layers of it under a full crown and less under a thin one; from that, leaf in every cubic metre */
    const much = /^(snag|leaner|windfall)/.test(t.name) ? 0.15 : /^(birch|pine|pole|mast)/.test(t.name) ? 2.2 : /^(spruce)/.test(t.name) ? 4.4 : t.height < 6 ? 2.2 : 3.7, leaf = much * Math.PI * (t.radius * 0.8) ** 2;
    for (let h = 0; h < 12; h++) for (let r = 0; r < 8; r++) { const space = Math.PI * ((r + 1) ** 2 - r ** 2) * (t.radius / 8) ** 2 * (t.height / 12); out[h * 8 + r] = all ? (out[h * 8 + r] / all) * leaf / space : 0; }
    return out;
  };

  SK.createWorldLight = (gl) => {
    let world = null, casts = 0; const nets = [], walls = [], floors = []; const P = {}, prog = (n, fs) => P[n] || (P[n] = new SK.Program(gl, VS, fs, 'world-' + n)); let vao = null;
    const volume = (internal, type, w, h, d, data, linear) => SK.glx.texture(gl, { target: gl.TEXTURE_3D, internal, format: gl.RGBA, type, width: w, height: h, depth: d, data, filter: linear === false ? gl.NEAREST : gl.LINEAR });
    const on = (u, target, tex) => { gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(target, tex); };
    let keep = null;
    return {
      get texture() { return world; }, get at() { const n = nets[0]; return n ? [n.corner[0], n.corner[1], 1 / n.size, world ? 1 : 0] : [0, 0, 1, 0]; }, get mid() { const n = nets[1]; return n ? [n.corner[0], n.corner[1], 1 / n.size, 1] : [1e9, 1e9, 1, 0]; }, get wide() { const n = nets[2]; return n ? [n.corner[0], n.corner[1], 1 / n.size, 1] : [1e9, 1e9, 1, 0]; }, get ready() { return nets.length > 0; }, ms: 0, near: [0, 0, 1, 0], get casts() { return casts; },
      /* for the net about the eye: the colour of the ground, and how much wall there is */
      groundAt(x, z) { for (let q = 1; q < floors.length; q++) { const f = floors[q], i = Math.floor((x - f.x0) / f.CELL), j = Math.floor((z - f.z0) / f.CELL); if (i >= 0 && j >= 0 && i < N && j < N) { const k = (j * N + i) * 4; return [f.g[k], f.g[k + 1], f.g[k + 2]]; } } return [0.08, 0.09, 0.04]; },
      wallAt(x, z, h) { for (const w of walls) { const i = Math.floor((x - w.x0) / w.CELL), j = Math.floor((z - w.z0) / w.CELL); if (i < 0 || j < 0 || i >= N || j >= N) continue; const k = Math.floor(w.layer(h)); return k < H ? w.b_[(j * H + k) * N + i] / 255 : 0; } return 0; },
      /* what stands where: once. roofs(viewProj) draws all that is built, seen from above */
      build(ctx, roofs) { for (const CELL of CELLS) this.net(ctx, roofs, CELL); },
      net(ctx, roofs, CELL) {
        const L = ctx.layout, G = ctx.land, c = L.centre, SIZE = N * CELL, corner = [c.x - SIZE / 2, c.z - SIZE / 2], x0 = corner[0], z0 = corner[1], M = new Float32Array(N * H * N * 4), ground = new Float32Array(N * N * 4), hs = new Float32Array(N * N), woods = new Uint8Array(N * N), layer = (h) => Math.pow(Math.max(0, Math.min(1, h / TOP)), 1 / POW) * H;
        let base = 1e9; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const h = G.height(x0 + (i + 0.5) * CELL, z0 + (j + 0.5) * CELL); hs[j * N + i] = h; base = Math.min(base, h); }
        for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
          const x = x0 + (i + 0.5) * CELL, z = z0 + (j + 0.5) * CELL, f = G.forest(x, z).k, w = G.roadDist(x, z), way = 1 - SK.smooth(-0.4, 0.8, w.d - w.width / 2), fi = G.fieldAt(x, z), corn = fi ? fi.k || 0 : 0, yard = G.yardAt(x, z), wet = G.riverDist(x, z), water = wet.d < wet.half ? 1 : 0;
          woods[j * N + i] = 255 * Math.max(0, Math.min(1, f)); let col = [0.060, 0.092, 0.030]; const mix = (b, k) => { col = col.map((v, n) => v + (b[n] - v) * k); }; mix([0.135, 0.098, 0.048], SK.smooth(0.2, 0.6, f)); mix([0.20, 0.155, 0.070], corn * 0.8); mix([0.125, 0.10, 0.072], Math.max(way, yard * 0.8)); mix([0.02, 0.025, 0.018], water);
          ground.set([col[0], col[1], col[2], hs[j * N + i] - base], (j * N + i) * 4);
        }
        /* leaves */
        const tint = (n) => (/^(spruce|pine|juniper)/.test(n) ? [0.080, 0.112, 0.050] : /^birch/.test(n) ? [0.140, 0.205, 0.066] : [0.122, 0.188, 0.056]), T = SK.trees.lib.trees, true_ = SK.LIGHT.values[SK.LIGHT.names.indexOf('crownNet')] > 0.5, kinds = T.map((t) => ({ t, b: true_ && t.brick, p: t.profile, R: t.radius, H: t.height, c: tint(t.name) }));
        for (const t of SK.trees.list) {
          const K = kinds[t.v], R = K.R * t.s, Ht = K.H * t.s; if (!K.p || t.x < x0 - R || t.z < z0 - R || t.x > x0 + SIZE + R || t.z > z0 + SIZE + R) continue;
          const small = Math.min(1, (R / CELL) ** 2 * 1.4), i0 = Math.max(0, Math.floor((t.x - R - x0) / CELL)), i1 = Math.min(N - 1, Math.floor((t.x + R - x0) / CELL)), j0 = Math.max(0, Math.floor((t.z - R - z0) / CELL)), j1 = Math.min(N - 1, Math.floor((t.z + R - z0) / CELL));
          for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
            const d = Math.hypot(x0 + (i + 0.5) * CELL - t.x, z0 + (j + 0.5) * CELL - t.z) / R; if (d > 1.05 && i0 !== i1) continue; const ring = Math.min(6.999, d * 8 - 0.5), r0 = Math.max(0, Math.floor(ring)), rk = Math.max(0, ring - r0), off = t.y - hs[j * N + i];
            for (let k = Math.max(0, Math.floor(layer(off))); k < H; k++) { const u = (Math.pow((k + 0.5) / H, POW) * TOP - off) / Ht * 12 - 0.5; if (u > 12) break; const u0 = Math.max(0, Math.min(11, Math.floor(u))), u1 = Math.min(11, u0 + 1), uk = Math.max(0, Math.min(1, u - u0)), at = (h) => K.p[h * 8 + r0] * (1 - rk) + K.p[h * 8 + Math.min(7, r0 + 1)] * rk; const ly = (u + 0.5) / 12 * K.H, cy_ = Math.cos(t.yaw), sy_ = Math.sin(t.yaw), dx_ = (x0 + (i + 0.5) * CELL - t.x) / t.s, dz_ = (z0 + (j + 0.5) * CELL - t.z) / t.s, o_ = CELL * 0.25 / t.s, one = (a, b) => { const x = dx_ + a * o_, z = dz_ + b * o_; return SK.crownBricks.leafAt(K.t, cy_ * x - sy_ * z, ly, sy_ * x + cy_ * z); }; const s = (K.b && i0 !== i1 ? (one(-1, -1) + one(1, -1) + one(-1, 1) + one(1, 1)) / 4 : at(u0) * (1 - uk) + at(u1) * uk) * 0.5 * 0.66 / t.s * small; if (s <= 0.002) continue;
              const q = ((j * H + k) * N + i) * 4; for (let n = 0; n < 3; n++) M[q + n] += K.c[n] * s; M[q + 3] += s; }
          }
        }
        /* houses, walls, the castle: their tops as seen from above, solid down to the ground within the walls and only a roof over the eaves */
        const F = 1152, fine = SIZE / F, tops = roofs ? roofs(x0, z0, SIZE, F) : null, under = tops ? roofs(x0, z0, SIZE, F, true) : null, crag = SK.LAYOUT.crag;      /* from below too: a gate's arch or a walk on posts has air under it, and that air is lit */
        if (tops) { const hard = new Float32Array(N * H * N); let seen = 0;
          for (let j = 0; j < F; j++) for (let i = 0; i < F; i++) { const y = tops[j * F + i], a = Math.floor(i * N / F), b = Math.floor(j * N / F), g = hs[b * N + a]; if (!(y - g > 1.3) || y - g > 60) continue; const x = x0 + (i + 0.5) * fine, z = z0 + (j + 0.5) * fine; let d = 9; for (const p of G.plotsNear(x, z)) d = Math.min(d, SK.plotDistance(p, x, z).d); seen++;
            const lo = under[j * F + i], gap = lo > -900 && lo - g > 1.6 && Math.hypot(x - crag.x, z - crag.z) < 46 ? layer(lo - g) : 0, from = Math.max(gap, d > 0.25 && d < 2.2 ? Math.max(0, layer(y - g - 0.6)) : 0), to = Math.min(H, layer(y - g)); for (let k = Math.floor(from); k < to; k++) hard[(b * H + k) * N + a] += Math.min(k + 1, to) - Math.max(k, from); }
          const per = (N / F) ** 2; for (let k = 0; k < hard.length; k++) if (hard[k]) { const s = hard[k] * per * 1.9, q = k * 4; M[q] += 0.17 * s; M[q + 1] += 0.14 * s; M[q + 2] += 0.105 * s; M[q + 3] += s; } this.built = seen; const b_ = new Uint8Array(hard.length); for (let k = 0; k < hard.length; k++) b_[k] = 255 * Math.min(1, hard[k] * per * 1.9 / 2.5); walls.push({ x0, z0, CELL, SIZE, b_, layer }); }
        const out = new Uint8Array(M.length); for (let q = 0; q < M.length; q += 4) { const s = M[q + 3]; if (s <= 0) continue; for (let n = 0; n < 3; n++) out[q + n] = 255 * Math.sqrt(Math.min(1, M[q + n] / s)); out[q + 3] = Math.max(1, 255 * Math.sqrt(Math.min(1, s / SOLID))); }
        gl.activeTexture(gl.TEXTURE15); const matter = volume(gl.RGBA8, gl.UNSIGNED_BYTE, N, H, N, out); gl.bindTexture(gl.TEXTURE_3D, null);
        const land = SK.glx.texture(gl, { internal: gl.RGBA16F, format: gl.RGBA, type: gl.FLOAT, width: N, height: N, data: ground }); floors.push({ x0, z0, CELL, g: ground }); gl.bindTexture(gl.TEXTURE_2D, null); const trees = SK.glx.texture(gl, { internal: gl.R8, format: gl.RED, type: gl.UNSIGNED_BYTE, width: N, height: N, data: woods, filter: gl.LINEAR }); gl.bindTexture(gl.TEXTURE_2D, null); nets.push({ base, corner, size: SIZE, cell: CELL, matter, land, trees });
      },
      /* light it, for an hour of the day */
      cast(s, cube, skyK) { if (!nets.length) return; casts++; this.near = [0, 0, 1, 0]; const t0 = performance.now(), w = this.casting(s, cube, skyK, false); while (!w.next().done); this.ms = Math.round(performance.now() - t0); },
      /* The same for a sun that moves. What lies in the cells already holds all the turns light has taken between things: so one turn more, from there, is enough, and it is done a few layers with every picture, into a volume apart, and put in its
         place net by net. many: layers at once */
      *casting(s, cube, skyK, apart, many) {
        if (!nets.length) return; many = many || 1e9; let now = null; const sunE = s.sunColor.map((v) => v * 2.2), set = () => { vao = vao || gl.createVertexArray(); gl.bindVertexArray(vao); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.disable(gl.SCISSOR_TEST); gl.depthMask(false); gl.colorMask(true, true, true, true); };
        set(); gl.activeTexture(gl.TEXTURE15); if (!world) world = volume(gl.RGBA16F, gl.HALF_FLOAT, N, TALL, N * 2, null);
        if (!keep) { keep = { reach: SK.glx.texture(gl, { target: gl.TEXTURE_3D, internal: gl.R8, format: gl.RED, type: gl.UNSIGNED_BYTE, width: N, height: H, depth: N, filter: gl.LINEAR }), source: volume(gl.RGBA16F, gl.HALF_FLOAT, N, H, N, null) }; gl.bindTexture(gl.TEXTURE_3D, null); keep.floor = SK.glx.texture(gl, { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, width: N, height: N }); gl.bindTexture(gl.TEXTURE_2D, null); keep.fbo = gl.createFramebuffer(); }
        if (!keep.out) { keep.out = volume(gl.RGBA16F, gl.HALF_FLOAT, N, H, N * 3, null); gl.bindTexture(gl.TEXTURE_3D, null); } const { reach, source, floor, fbo } = keep;
        const use = (n, fs) => { const p = prog(n, fs).use().set('uMatter', 8).set('uLand', 9).set('uSun', s.sunDir).set('uSunE', sunE).set('CELL_', now.cell).set('uRow', now.row); on(8, gl.TEXTURE_3D, now.matter); on(9, gl.TEXTURE_2D, now.land); return p; };
        const to = (i, tex, z) => gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, tex, 0, z), off = () => { gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); for (let i = 0; i < 3; i++) gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, null, 0, 0); for (let u = 8; u < 15; u++) { on(u, gl.TEXTURE_3D, null); on(u, gl.TEXTURE_2D, null); } on(12, gl.TEXTURE_CUBE_MAP, null); };
        const leave = () => { off(); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindVertexArray(null); gl.depthMask(true); };
        /* ready() sets a program up whole, so that the picture may come between */
        function* slices(ready, put, three, row) { let p = ready(); const begin = () => { gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, row, N, H); gl.drawBuffers(three ? [gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1, gl.COLOR_ATTACHMENT2] : [gl.COLOR_ATTACHMENT0]); }; begin(); const M = three ? many : many * 6; for (let z = 0; z < N; z++) { put(z); p.set('uZ', z); gl.drawArrays(gl.TRIANGLES, 0, 3); if (z % 16 === 15) gl.flush(); if (z % M === M - 1) { leave(); yield; set(); p = ready(); begin(); } } off(); }
        const open = [0.060, 0.088, 0.032].map((a, i) => a * (sunE[i] * s.sunDir[1] * 0.318 + skyK * 0.45 * (s.lit ? s.lit[i] : 1)));
        for (let q = 0; q < nets.length; q++) { now = nets[q]; now.row = q * H;
          yield* slices(() => { const p = use('sun', FS_SUN).set('uPoolMap', 13).set('uWoods', 12).set('uTrees', 14).set('uFrom', [now.corner[0], now.base, now.corner[1]]); on(14, gl.TEXTURE_2D, now.trees); on(13, gl.TEXTURE_2D, SK.pools.texture(gl)); on(12, gl.TEXTURE_2D, SK.pools.woods(gl)); return p; }, (z) => to(0, reach, z), false, 0);
          for (const [n, dirs] of apart ? [[3, 72]] : [[0, 24], [1, 24], [2, 24], [3, 72]]) {
            yield* slices(() => { const p = use('source', FS_SOURCE).set('uReach', 10).set('uSoFar', 11).set('uMore', n); on(10, gl.TEXTURE_3D, reach); on(11, gl.TEXTURE_3D, n ? world : null); return p; }, (z) => to(0, source, z), false, 0);
            { use('ground', FS_GROUND).set('uReach', 10).set('uSoFar', 11).set('uMore', n); on(10, gl.TEXTURE_3D, reach); on(11, gl.TEXTURE_3D, n ? world : null); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.drawBuffers([gl.COLOR_ATTACHMENT0]); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, floor, 0); gl.viewport(0, 0, N, N); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0); off(); }
            yield* slices(() => { const p = use('gather' + dirs, FS_GATHER(dirs)).set('uRow', 0).set('uSource', 10).set('uFloor', 11).set('uSky', 12).set('uSkyK', skyK).set('uFloorOpen', open).set('uReach', 13).set('uTrees', 14).set('uDark', SK.DARK || s.dark || [0.5, 0.85]).set('uTurn', n * 1.7); on(13, gl.TEXTURE_3D, reach); on(14, gl.TEXTURE_2D, now.trees); on(10, gl.TEXTURE_3D, source); on(11, gl.TEXTURE_2D, floor); on(12, gl.TEXTURE_CUBE_MAP, typeof cube === 'function' ? cube() : cube); return p; }, (z) => { for (let i = 0; i < 3; i++) to(i, keep.out, z + i * N); }, true, 0); off(); SK.packSheets(gl, keep.out, world, N, H, N, now.row); if (!apart) set();
          }
          if (apart) { leave(); yield 'net'; set(); }
        }
        leave(); if (!SK.daylight) { for (const t of [reach, source, floor, keep.out]) gl.deleteTexture(t); gl.deleteFramebuffer(fbo); keep = null; }
      },
    };
  };
})();
