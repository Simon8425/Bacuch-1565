/* Shade as far as the eye can see. The shadow maps follow the walker and end two hundred
   metres out; past that every hill and every single tree throws its shadow here, over four
   kilometres of land at a metre a texel. The map holds one number a place: how high the shade
   stands there. A point lower than that is in shadow, whatever it belongs to.
   It is worked out once for an hour of the day: heights are drawn from above, then carried
   down the sun by 1, 2, 4 ... metres, each step keeping the higher of the two. */
(() => {
  'use strict';
  const SK = window.SK;
  const SIZE = 4096, TILE = 1024, LEAF = 1280, HALF = SIZE / 2, STEP = 16, ROW = SIZE / STEP + 1;

  const FS_LAND = `
uniform highp sampler2D uLand; uniform highp sampler2DArray uOcc;
out vec4 outColor;
void main(){
  vec2 xz = gl_FragCoord.xy - ${HALF}.0, u = xz / ${STEP}.0 + ${(ROW - 1) / 2}.0; ivec2 i = ivec2(floor(u)); vec2 f = fract(u);
  float y = mix(mix(texelFetch(uLand, i, 0).r, texelFetch(uLand, i + ivec2(1, 0), 0).r, f.x), mix(texelFetch(uLand, i + ivec2(0, 1), 0).r, texelFetch(uLand, i + ivec2(1, 1), 0).r, f.x), f.y) - 2.5;
  if (max(abs(xz.x), abs(xz.y)) < 637.0) y = textureLod(uOcc, vec3(xz / 1280.0 + 0.5, 0.0), 0.0).a - 0.4;
  outColor = vec4(y, 0.0, 0.0, 1.0);
}`;
  const VS_CROWN = `
layout(location = 0) in vec4 aTree;      /* x, z, how wide, its foot */
layout(location = 1) in vec2 aTop;       /* how tall, 1: pointed */
flat out vec3 vTree;
void main(){ vTree = vec3(aTree.w, aTop); gl_PointSize = max(2.0, aTree.z * 2.0); gl_Position = vec4(aTree.xy / ${HALF}.0, 0.0, 1.0); }`;
  const FS_CROWN = `
flat in vec3 vTree; out vec4 outColor;
void main(){ float d = length(gl_PointCoord * 2.0 - 1.0); if (d > 1.0) discard;
  outColor = vec4(vTree.x + vTree.y * (vTree.z > 0.5 ? 1.0 - d * 0.85 : 0.42 + 0.56 * sqrt(1.0 - d * d)), 0.0, 0.0, 1.0); }`;
  /* How much leaf the sun has to get through to a spot on the ground: every crown is a cloud drawn out along the sun, and
     where crowns lie one behind the other they add up. r: all of it, g: what of it is needles */
  const VS_SHADE = `
layout(location = 0) in vec4 aTree; layout(location = 1) in vec2 aTop; uniform vec2 uWay; uniform float uFall;
flat out vec4 vTree; flat out vec2 vTop; out vec2 vXZ;
void main(){ vec2 c = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)); float far_ = min((aTop.x + 12.0) / uFall, 170.0) + aTree.z;
  vec2 xz = aTree.xy - uWay * mix(-aTree.z - 12.0 / max(uFall, 0.3), far_, c.x) + vec2(-uWay.y, uWay.x) * (c.y * 2.0 - 1.0) * (aTree.z + 1.3);
  vTree = aTree; vTop = aTop; vXZ = xz; gl_Position = vec4(xz / 640.0, 0.0, 1.0); }`;
  const FS_SHADE = `
uniform highp sampler2DArray uOcc; uniform vec3 uSun; flat in vec4 vTree; flat in vec2 vTop; in vec2 vXZ; out vec4 outColor;
void main(){
  float g = textureLod(uOcc, vec3(vXZ / 1280.0 + 0.5, 0.0), 0.0).a, needle = step(0.5, vTop.y), ry = vTop.x * mix(0.37, 0.44, needle);
  vec3 r = vec3(vTree.z * mix(0.95, 0.72, needle), ry, vTree.z * mix(0.95, 0.72, needle)), o = (vec3(vXZ.x, g, vXZ.y) - vec3(vTree.x, vTree.w + vTop.x * mix(0.62, 0.55, needle), vTree.y)) / r, d = uSun / r;
  float A = dot(d, d), B = dot(o, d), q = B * B - A * (dot(o, o) - 1.0); if (q <= 0.0) discard; q = sqrt(q);
  float way = max((q - B) / A, 0.0) - max((-q - B) / A, 0.0), much = way * mix(2.5, 3.3, needle) / (2.0 * ry) * smoothstep(0.8, 3.0, vTop.x); if (way <= 0.0) discard;
  outColor = vec4(much, much * needle, 0.0, 0.0); }`;
  /* The shadows the clouds throw: heaps with ragged rims and gaps between them, 1800 metres of them, which join on to themselves at
     the edges. They lie in the third number of the leaves' sheet, so every surface and all the air read the same ones (sk_cloud) */
  const FS_CLOUDS = `
in vec2 vUv; out vec4 outColor; uniform highp sampler2DArray uOcc;
float h(vec2 p, float n){ p = mod(p, n); vec3 q = fract(vec3(p.xyx) * 0.1031 + n * 0.013); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float n(vec2 p, float k){ p *= k; vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); return mix(mix(h(i, k), h(i + vec2(1, 0), k), f.x), mix(h(i + vec2(0, 1), k), h(i + vec2(1, 1), k), f.x), f.y); }
void main(){
  vec2 u = vUv, w = vec2(n(u + 0.37, 9.0), n(u + 0.71, 9.0)) - 0.5; u += w * 0.045;
  float big = n(u, 5.0) * 0.62 + n(u + 0.23, 10.0) * 0.38, puff = 1.0 - abs(2.0 * n(u + 0.11, 21.0) - 1.0), fine = n(u, 43.0) * 0.6 + n(u, 89.0) * 0.4;
  float c = big + (puff - 0.5) * 0.13 + (fine - 0.5) * 0.11;
  /* and in the fourth number: is this a wood? The first map says what hangs right over a spot, and between two crowns that is nothing. Every rule for the light of a wood asked it, and so held in one place in full,
     in the next by a quarter, in a clearing not at all. Here the crowns are counted over fourteen steps round about: in a wood one, in the fields nought, at its edge between */
  float round_ = 0.0, many_ = 0.0; for (int i = 0; i < 40; i++) { float a = float(i) * 2.3999632, r = 14.0 * sqrt((float(i) + 0.5) / 40.0), k = 1.0 - 0.6 * r / 14.0; round_ += k * textureLod(uOcc, vec3(vUv + vec2(cos(a), sin(a)) * r / 1280.0, 0.0), 0.0).r; many_ += k; }
  outColor = vec4(0.0, 0.0, smoothstep(0.57, 0.645, c), smoothstep(0.13, 0.34, round_ / many_));
}`;
  /* How much of the sky the hills leave a place: twelve ways round, each out to a kilometre and a half with longer and longer
     steps, for the highest the land rises there. Once, for the whole four kilometres (see sk_valley) */
  const FS_OPEN = `
uniform highp sampler2D uLand, uPoolMap, uWoods; in vec2 vUv; out vec4 outColor;
float at(vec2 xz){ vec2 u = clamp(xz / ${STEP}.0 + ${(ROW - 1) / 2}.0, vec2(0.0), vec2(${ROW - 1.01})); ivec2 i = ivec2(floor(u)); vec2 f = fract(u); return mix(mix(texelFetch(uLand, i, 0).r, texelFetch(uLand, i + ivec2(1, 0), 0).r, f.x), mix(texelFetch(uLand, i + ivec2(0, 1), 0).r, texelFetch(uLand, i + ivec2(1, 1), 0).r, f.x), f.y); }
void main(){
  vec2 xz = (vUv - 0.5) * ${SIZE}.0; float y = at(xz) + 3.0, sum = 0.0;
  for (int i = 0; i < 12; i++) { float a = float(i) * 0.5235988 + 0.2, r = 26.0, up = 0.0; vec2 d = vec2(cos(a), sin(a)); for (int k = 0; k < 9; k++) { up = max(up, (at(xz + d * r) - y) / r); r *= 1.62; } sum += up * inversesqrt(1.0 + up * up); }
  /* third: is this a wood (the map of the land says so, SK.pools.woods)? A spruce in a yard and the lindens by the church are trees, not a roof with holes in it: a hole cut through them by the map of pools
     laid half the spruce in full sun with a sharp rim, as if a piece of it had been torn out */
  outColor = vec4(1.0 - sum / 12.0, textureLod(uPoolMap, vUv, 0.0).r, textureLod(uWoods, vUv, 0.0).r, 1.0);
}`;
  const FS_CARRY = `
uniform highp sampler2D uFrom; uniform vec2 uWay; uniform float uDrop, uFirst;
in vec2 vUv; out vec4 outColor;
void main(){
  vec2 q = vUv + uWay / ${SIZE}.0; float there = all(greaterThan(q, vec2(0.0))) && all(lessThan(q, vec2(1.0))) ? textureLod(uFrom, q, 0.0).r - uDrop : -500.0;
  outColor = vec4(uFirst > 0.5 ? there : max(textureLod(uFrom, vUv, 0.0).r, there), 0.0, 0.0, 1.0);
}`;
  const FS_STORE = `
uniform highp sampler2D uFrom; uniform int uRow;
out vec4 outColor;
void main(){ ivec2 p = ivec2(gl_FragCoord.xy) + ivec2(0, uRow * ${TILE}); outColor = vec4(texelFetch(uFrom, p, 0).r, texelFetch(uFrom, p + ivec2(${TILE}, 0), 0).r, texelFetch(uFrom, p + ivec2(${TILE * 2}, 0), 0).r, texelFetch(uFrom, p + ivec2(${TILE * 3}, 0), 0).r); }`;

  /* read in any shader that has uOcc. 1: sun, 0: shade */
  /* where a crown lets the sun down. A wood is never one roof: between the boughs stand gaps, and the sun comes through
     each as one shaft, through every crown on its way. So a leaf is left out of the sun's map not by its tree but by
     the spot on the ground its ray goes to: whole patches of floor lie in full sun beside full shade. Only in a wood;
     a lone tree throws the shade it has */
  SK.GLSL_GAPFN = SK.GLSL_DESK + `
float gp_h(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float gp_n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(gp_h(i), gp_h(i + vec2(1, 0)), f.x), mix(gp_h(i + vec2(0, 1)), gp_h(i + vec2(1, 1)), f.x), f.y); }
/* where on the map of pools (05f) this point lies, seen down the sun: the same sum as SK.pools.spot */
vec2 sk_poolSpot(vec3 P, vec3 sun){ float s = max(sun.y, 0.16); vec2 q = P.xz - sun.xz / s * P.y, w = normalize(sun.xz + 1e-4); return fract((q - w * dot(q, w) * (1.0 - mix(0.45, 1.0, s)) + vec2(${SK.pools.shift.map((v) => v.toFixed(2)).join(', ')})) / ${SK.pools.N}.0 + 0.5); }
/* rank: what the map says there. Single boughs and sprays tear the rim: a hand's breadth inside the pool some leaves still hang, as far outside some are missing */
bool sk_poolOpen(float rank, vec3 P, float wood){ return wood > 0.12 && rank + (gp_n(P.xz * 0.9 + P.y * 0.7) - 0.5) * 0.10 + (gp_h(floor(P.xz * 3.1 + P.y * 2.3)) - 0.5) * 0.05 < K_sunPools * smoothstep(0.12, 0.5, wood); }`;
  SK.GLSL_GAPS = `
${SK.GLSL_GAPFN}
uniform mediump sampler2DArray uGapWood; uniform vec3 uGapSun;
bool sk_gapAt(vec3 P){ if (uGapSun.y <= 0.0) return false; vec4 o = texture(uGapWood, vec3(P.xz / 1280.0 + 0.5, 0.0)); return P.y - o.a > 2.6 && sk_poolOpen(texture(uGapWood, vec3(sk_poolSpot(P, uGapSun), 6.0)).g, P, min(o.r, texture(uGapWood, vec3(P.xz / 1280.0 + 0.5, 6.0)).b));      /* the roof has holes; what grows under it throws the shade it has, so the wood darkens downward and inward */ }`;

  SK.GLSL_CREST = SK.GLSL_GAPFN + `
/* how open the roof is on the way from here to the sun: below K_sunPools the sun comes down whole */
vec2 sk_trueAt = vec2(1e9); float sk_trueWas = 0.0;      /* asked a dozen times for one and the same point, and the map has a number every eight metres only: a step aside the answer is the same */
float sk_trueWood(vec2 xz){ vec2 d_ = xz - sk_trueAt; if (dot(d_, d_) < 1.0) return sk_trueWas; sk_trueAt = xz; return sk_trueWas = uOccOn < 0.5 ? 0.0 : textureLod(uOcc, vec3(xz / 1280.0 + 0.5, 6.0), 0.0).b; }
float sk_poolRank(vec3 P, vec3 sun){ return uOccOn < 0.5 ? 1.0 : mix(0.0, textureLod(uOcc, vec3(sk_poolSpot(P, sun), 6.0), 0.0).g, sk_trueWood(P.xz)); }
/* does this bough, this stem stand in one of those shafts? 1 whole, 0 not. The trees twenty steps off and more ask this, so what stands lit behind the dark stems is lit by the same hole as the floor under it */
float sk_poolLit(vec3 P, vec3 sun){ return 1.0 - smoothstep(K_sunPools - 0.05, K_sunPools + 0.09, sk_poolRank(P, sun) + (gp_n(P.xz * 0.9 + P.y * 0.7) - 0.5) * 0.12); }
/* The same question for leaves and boughs. A shaft of sun has straight sides; laid on the crowns as it is, its rim ran across them as one slanting line, as if drawn with a ruler. A crown is made of boughs two to five metres
   long, and each of them hangs a little farther into the light or out of it: so the map is asked aside of the spot, bough by bough, and the change from shade to sun takes its time */
vec3 sk_boughAt = vec3(1e9); vec2 sk_boughWas = vec2(0.0);      /* asked twice for every leaf, a hand aside the second time: the boughs are metres long, the answer is the same */
vec2 sk_bough(vec3 P){ vec3 o_ = P - sk_boughAt; if (dot(o_, o_) < 0.16) return sk_boughWas; sk_boughAt = P; vec2 a = vec2(P.x + 0.62 * P.y, P.z - 0.71 * P.y), b = vec2(P.z + 0.83 * P.y, P.x - 0.54 * P.y) + 37.0; return sk_boughWas = (vec2(gp_n(a * 0.34), gp_n(b * 0.34)) - 0.5) * 1.3 + (vec2(gp_n(a * 0.95 + 11.0), gp_n(b * 0.95 + 5.0)) - 0.5) * 0.6; }
float sk_poolBough(vec3 P, vec3 sun){ if (K_poolTear <= 0.0) return sk_poolLit(P, sun); vec2 o = sk_bough(P); float wide = 0.12 * K_poolTear; return 1.0 - smoothstep(K_sunPools - 0.05 - wide, K_sunPools + 0.09 + wide, sk_poolRank(P, sun) + (o.x + o.y) * 0.22 * K_poolTear); }
/* flecks come through where the roof is thin: thick about the rims of pools, a few lost ones in the deep shade */
float sk_fleckHere(float rank){ return mix(K_fleckDeep, 1.0, smoothstep(K_sunPools + 0.22, K_sunPools + 0.03, rank)); }
float sk_crest(vec2 xz){
  vec2 u = (xz + ${HALF}.0) / ${TILE}.0, t = floor(u); if (t.x < 0.0 || t.y < 0.0 || t.x > 3.0 || t.y > 3.0) return -500.0;
  return textureLod(uOcc, vec3(clamp(u - t, 0.5 / ${TILE}.0, 1.0 - 0.5 / ${TILE}.0) * ${TILE / LEAF}, 1.0 + t.y), 0.0)[int(t.x)];
}
/* leaves between this spot and the sun (x all, y needles), 0 outside the woods and beside walls */
vec2 sk_leaves(vec3 P, vec3 sun){ ${SK.PERF && SK.PERF.flatCloud ? 'return vec2(0.0);' : ''}
  if (uOccOn < 0.5) return vec2(0.0); vec4 oc = sk_occ(P.xz); vec2 q = P.xz - sun.xz / max(sun.y, 0.1) * clamp(P.y - oc.a, 0.0, 20.0), u = q / 1280.0 + 0.5; if (min(min(u.x, u.y), min(1.0 - u.x, 1.0 - u.y)) < 0.01) return vec2(0.0);
  /* only where trees stand about: in the shade of a barn the tree behind it has no say */
  return (1.0 - uLeafOff) * max(texture(uOcc, vec3(u, 5.0)).rg, 0.0) * (1.0 - smoothstep(0.2, 0.7, oc.g)) * smoothstep(0.12, 0.45, max(oc.r, sk_occ(P.xz + normalize(sun.xz + 1e-4) * 4.0).r));
}
/* the sun that comes through the crowns instead of between them: a leaf lets a fifth of it by, yellow green, two let by
   next to nothing. So under thin crowns the shade is a soft green light and under thick ones it is deep, never flat */
vec3 sk_canopy(vec2 much){
  float k = much.r; if (k < 0.15) return vec3(0.0);
  return mix(vec3(0.66, 1.0, 0.30), vec3(0.58, 0.92, 0.44), clamp(much.g / k, 0.0, 1.0)) * max(0.21 * exp(-0.42 * k), 0.014) * smoothstep(0.15, 0.9, k);
}
/* The holes between the leaves are finer than any map of shadows. Each throws a round picture of the sun on the ground, a
   hand to two hands wide, many under a thin crown, few under a thick one, in swarms; and they tremble when the leaves do.
   q: the spot seen from the sun, in metres */
float sk_pinholes(vec2 q, float k, float time, float fine){
  if (k < 0.15) return 0.0; float swarm = 0.5 + 0.5 * sin(q.x * 1.13 + 1.7 * sin(q.y * 0.83)) * sin(q.y * 1.27 + 1.3 * sin(q.x * 0.71)), many = mix(0.62, 0.15, smoothstep(0.4, 6.0, k)) * smoothstep(0.42, 0.86, swarm) * 1.0, sum = 0.0;
  q += 0.055 * vec2(sin(q.y * 9.0 + 2.0 * sin(q.x * 5.0)), sin(q.x * 8.0 + 2.0 * sin(q.y * 6.0)));      /* no hole is round, though what falls through it nearly is */
  for (int i = 0; i < 3; i++) { float cell = i == 0 ? 0.56 : i == 1 ? 0.33 : 0.20; if (cell < fine) break; vec2 g = q / cell + float(i) * 17.31, c = floor(g); vec4 h = fract(sin(vec4(dot(c, vec2(127.1, 311.7)), dot(c, vec2(269.5, 183.3)), dot(c, vec2(419.2, 371.9)), dot(c, vec2(83.7, 211.1)))) * 43758.5453);
    if (h.x > many) continue; float r = mix(0.20, 0.40, h.y); vec2 at = r + (1.0 - 2.0 * r) * h.zw + 0.035 * sin(time * vec2(1.3, 1.7) + h.xy * 40.0), d = g - c - at; sum += (1.0 - smoothstep(0.0, 1.0, length(d * vec2(1.0, 0.7 + 0.6 * h.z)) * (1.0 + 0.20 * sin(atan(d.y, d.x) * 3.0 + h.w * 20.0)) / r)) * mix(0.25, 1.15, h.w * h.w); }
  return min(sum * 1.45, 1.0);      /* the heart of a fleck is the whole sun: six to eleven times the shade beside it on the two good woods, three on ours */
}
/* a hill's shade ends softly the farther off the hill: four looks round about instead of one hard edge */
uniform vec2 uWall;
float sk_farSun(vec3 P){ if (uWall.x > 0.0 && fract((uShadowView[0] * vec4(P, 1.0)).x / uWall.x * 0.5 + uWall.y) >= 0.5) return 0.0; if (uOccOn < 0.5) return 1.0; vec4 c = P.y - vec4(sk_crest(P.xz + vec2(1.9, 0.7)), sk_crest(P.xz + vec2(-0.7, 1.9)), sk_crest(P.xz + vec2(-1.9, -0.7)), sk_crest(P.xz + vec2(0.7, -1.9))); return dot(smoothstep(vec4(-2.2), vec4(1.0), c), vec4(0.25)); }
/* how much sky the hills leave a far-off place: a valley floor is darker than a ridge. Near by the nets of light know better */
float sk_valley(vec3 P){ float far_ = smoothstep(220.0, 480.0, distance(P, uCamPos)); if (far_ <= 0.0 || uOccOn < 0.5) return 1.0; float o = textureLod(uOcc, vec3(clamp(P.xz / ${SIZE}.0 + 0.5, 0.001, 0.999), 6.0), 0.0).r; return mix(1.0, clamp(o * o * o, 0.2, 1.0) * 1.12, far_ * (1.0 - uValleyOff)); }`;

  SK.createCrest = (gl) => {
    const land = new SK.Program(gl, SK.GLSL_FULLSCREEN_VS, FS_LAND, 'crest land'), crown = new SK.Program(gl, VS_CROWN, FS_CROWN, 'crest crowns');
    const carry = new SK.Program(gl, SK.GLSL_FULLSCREEN_VS, FS_CARRY, 'crest carry'), store = new SK.Program(gl, SK.GLSL_FULLSCREEN_VS, FS_STORE, 'crest store'), shade = new SK.Program(gl, VS_SHADE, FS_SHADE, 'crest canopy'), open = new SK.Program(gl, SK.GLSL_FULLSCREEN_VS, FS_OPEN, 'valley sky'), clouds = new SK.Program(gl, SK.GLSL_FULLSCREEN_VS, FS_CLOUDS, 'cloud shadows');
    const empty = gl.createVertexArray(), vao = gl.createVertexArray(), each = gl.createVertexArray();
    let heights = null, count = 0, treesB = null; const from = (n) => { gl.bindBuffer(gl.ARRAY_BUFFER, treesB); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 24, n * 24); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 24, n * 24 + 16); gl.bindBuffer(gl.ARRAY_BUFFER, null); };
    return {
      /* where the land and the trees stand: once */
      gather() {
        const data = new Float32Array(ROW * ROW), L = SK.land;
        for (let j = 0; j < ROW; j++) for (let i = 0; i < ROW; i++) data[j * ROW + i] = L.exact(i * STEP - HALF, j * STEP - HALF);
        gl.activeTexture(gl.TEXTURE15); heights = SK.glx.texture(gl, { internal: gl.R32F, format: gl.RED, type: gl.FLOAT, width: ROW, height: ROW, data, filter: gl.NEAREST }); gl.bindTexture(gl.TEXTURE_2D, null);
        const all = SK.trees.list.concat(SK.trees.beyond).filter((t) => Math.abs(t.x) < HALF && Math.abs(t.z) < HALF), out = new Float32Array(all.length * 6);
        all.forEach((t, n) => { const v = SK.trees.lib.trees[t.v], bare = /^(snag|leaner|windfall)/.test(v.name); out.set([t.x, t.z, bare ? 0.6 : v.radius * t.s * 0.94, t.y, v.height * t.s, /^(spruce|fir)/.test(v.name) ? 1 : 0], n * 6); });
        count = all.length;
        for (const a of [vao, each]) { gl.bindVertexArray(a); treesB = SK.glx.buffer(gl, out);
        gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 24, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 24, 16);
        if (a === each) { gl.vertexAttribDivisor(0, 1); gl.vertexAttribDivisor(1, 1); } }
        gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null);
      },
      /* into layers 1..4 of the map of the land (see uOcc) */
      cast(sun, occ) { const w = this.steps(sun, occ, false); while (!w.next().done); },
      /* in pieces, for a sun that moves: a quarter of one sheet with every picture */
      *steps(sun, occ, apart) {
        if (!heights) this.gather();
        const flat = Math.hypot(sun[0], sun[2]) || 1e-3, way = [sun[0] / flat, sun[2] / flat], fall = sun[1] / flat, put = (unit, target, tex) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(target, tex); };
        const set = () => { gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST); gl.colorMask(true, true, true, true); gl.bindVertexArray(empty); }, leave = () => { for (const u of [12, 13, 15]) put(u, gl.TEXTURE_2D, null); put(14, gl.TEXTURE_2D_ARRAY, null); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.BLEND); gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, null); };
        set(); gl.activeTexture(gl.TEXTURE15);
        const maps = [0, 1].map(() => { const tex = SK.glx.texture(gl, { internal: gl.R16F, format: gl.RED, type: gl.HALF_FLOAT, width: SIZE, height: SIZE }); gl.bindTexture(gl.TEXTURE_2D, null); return { tex, fbo: SK.glx.framebuffer(gl, () => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0)) }; });
        gl.bindFramebuffer(gl.FRAMEBUFFER, maps[0].fbo); gl.viewport(0, 0, SIZE, SIZE); put(15, gl.TEXTURE_2D, heights); put(14, gl.TEXTURE_2D_ARRAY, occ);
        land.use().set('uLand', 15).set('uOcc', 14); gl.drawArrays(gl.TRIANGLES, 0, 3); put(14, gl.TEXTURE_2D_ARRAY, null);
        if (apart) { leave(); yield; set(); gl.bindFramebuffer(gl.FRAMEBUFFER, maps[0].fbo); gl.viewport(0, 0, SIZE, SIZE); }
        gl.enable(gl.BLEND); gl.blendEquation(gl.MAX); gl.blendFunc(gl.ONE, gl.ONE); crown.use(); gl.bindVertexArray(vao); gl.drawArrays(gl.POINTS, 0, count); gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.BLEND); gl.bindVertexArray(empty);
        let at = 0; if (apart) { leave(); yield; }
        for (let k = -1; k < 12; k++) { const d = k < 0 ? 1.5 : 2 ** k;
          for (let q = 0; q < (apart ? 4 : 1); q++) { set(); gl.bindFramebuffer(gl.FRAMEBUFFER, maps[1 - at].fbo); gl.viewport(0, 0, SIZE, SIZE); if (apart) { gl.enable(gl.SCISSOR_TEST); gl.scissor(0, q * SIZE / 4, SIZE, SIZE / 4); } put(15, gl.TEXTURE_2D, maps[at].tex); carry.use().set('uFrom', 15).set('uWay', [way[0] * d, way[1] * d]).set('uDrop', fall * d).set('uFirst', k < 0 ? 1 : 0); gl.drawArrays(gl.TRIANGLES, 0, 3); if (apart) { leave(); yield; } } at = 1 - at; }
        set(); const fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, TILE, TILE); put(15, gl.TEXTURE_2D, maps[at].tex); store.use().set('uFrom', 15);
        for (let r = 0; r < 4; r++) { gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, occ, 0, 1 + r); store.set('uRow', r); gl.drawArrays(gl.TRIANGLES, 0, 3); }
        if (!apart) { gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, occ, 0, 6); gl.viewport(0, 0, LEAF, LEAF); put(15, gl.TEXTURE_2D, heights); put(13, gl.TEXTURE_2D, SK.pools.texture(gl)); put(12, gl.TEXTURE_2D, SK.pools.woods(gl)); open.use().set('uLand', 15).set('uPoolMap', 13).set('uWoods', 12); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.viewport(0, 0, TILE, TILE); put(13, gl.TEXTURE_2D, null); put(12, gl.TEXTURE_2D, null); }
        if (apart) { leave(); yield; set(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); }
        /* the leaves on the way to the sun go by way of a sheet of their own: one cannot read and write the same map */
        put(15, gl.TEXTURE_2D, null); const leaf = SK.glx.texture(gl, { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, width: LEAF, height: LEAF }); gl.viewport(0, 0, LEAF, LEAF); gl.bindTexture(gl.TEXTURE_2D, null);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, leaf, 0); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); put(14, gl.TEXTURE_2D_ARRAY, occ); clouds.use().set('uOcc', 14); gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3);
        const many = apart ? 12 : 1, per = Math.ceil(count / many); for (let q = 0; q < many; q++) { if (q) { leave(); yield; set(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, LEAF, LEAF); put(14, gl.TEXTURE_2D_ARRAY, occ); } gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); shade.use().set('uOcc', 14).set('uSun', sun).set('uWay', way).set('uFall', Math.max(fall, 0.06)); gl.bindVertexArray(each); from(q * per); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, Math.min(per, count - q * per)); from(0); gl.disable(gl.BLEND); }
        put(14, gl.TEXTURE_2D_ARRAY, occ); gl.copyTexSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, 5, 0, 0, LEAF, LEAF); leave(); gl.deleteTexture(leaf); gl.deleteFramebuffer(fbo); for (const m of maps) { gl.deleteFramebuffer(m.fbo); gl.deleteTexture(m.tex); }
      },
    };
  };
})();
