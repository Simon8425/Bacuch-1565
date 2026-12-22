/* Nooks: how much of the sky a place between the houses really sees.
   The light of the valley (06b) knows cells a step and a half wide: a wood, a house, a street. Eaves a forearm deep, a
   doorway, the gap behind a shed are smaller than that and stayed as bright as the open yard. So the village gets a
   second, finer look, once, when it is built: every roof and wall is drawn from above and from below (a roof has an
   underside, and light comes in beneath it), and from each cell of forty centimetres the eye goes out in fifty-six
   directions as far as five steps. What is kept is how much sky there is and on which side (two bands), so a wall under
   the thatch is dark at the top and lighter towards its foot, whatever the hour.
   Then, for the hour (cast): out of the same cells the eye goes out once more, over the whole ball, and adds up the light that comes back from what it meets: the yard where the sun lies on it, the shaded ground, the walls
   across the way. So an open shed is light at its mouth, where it sees the sky and the sunny yard, and goes dark evenly towards its back and up under the thatch, as any shed does. Nothing is multiplied with it
   that knows the same roof a second time */
(() => {
  'use strict';
  const SK = window.SK;
  const CELL = 0.4, LAYERS = 14, TOP = 9, POW = 1.5, REACH = 16, ROWS = LAYERS * 2;      /* the sky in the lower rows of one volume, what is thrown back in the upper */

  SK.GLSL_NOOK = `
uniform highp sampler3D uNook; uniform vec4 uNookAt; uniform float uNookOn, uNookRef;      /* its corner (x, z), 1 / how wide, 1 / how deep */
/* what share of the sky that an open face would see is left to one that stands here, turned to n */
float sk_nook(vec3 P, vec3 n){ ${SK.PERF && SK.PERF.flatNook ? 'return 0.7;' : ''}
  if (uNookOn < 0.5) return 1.0; vec3 q = P + n * (0.24 + 0.34 * max(n.y, 0.0)); vec2 u = (q.xz - uNookAt.xy) * uNookAt.zw; float e = min(min(u.x, 1.0 - u.x), min(u.y, 1.0 - u.y)); if (e <= 0.0) return 1.0;
  float h = q.y - sk_occ(q.xz).a; if (h > ${TOP}.0) return 1.0;
  float v = pow(clamp(h / ${TOP}.0, 0.0, 1.0), ${(1 / POW).toFixed(5)}) * ${(LAYERS - 1)}.0 + 0.5;
  vec4 c = textureLod(uNook, vec3(u.x, v / ${ROWS}.0, u.y), 0.0);
  /* behind the face of a wall lies its hollow core, and some of that dark comes through: where it does, what counts is the air a step before the wall */
  if (c.a < 0.3) { vec2 w = (q.xz + n.xz * 0.46 - uNookAt.xy) * uNookAt.zw; vec4 c2 = textureLod(uNook, vec3(w.x, v / ${ROWS}.0, w.y), 0.0); if (c2.a > c.a) c = mix(c, c2, smoothstep(0.3, 0.14, c.a)); }
  vec3 side = c.rgb * 2.0 - 1.0; side = (side * 0.5); float all = c.a * 0.5;
  /* the ground and the walls about give back a little of what they get */
  float back = 0.02 + 0.10 * c.a, open = 0.5 + 0.5 * n.y; float k = clamp((max(all + dot(side, n), 0.0) + back) / (open + 0.12), 0.0, 1.0); k *= mix(sqrt(k), 1.0, k);
  /* the castle stands open on its hill: no wall of it is ever shut off from the sky */ k = max(k, 0.5 * (1.0 - smoothstep(38.0, 46.0, distance(P.xz, vec2(${SK.LAYOUT.crag.x.toFixed(1)}, ${SK.LAYOUT.crag.z.toFixed(1)})))));      /* what is hidden from the sky is mostly hidden from the sunny yard as well */
  return mix(1.0, k, smoothstep(0.0, 0.02, e) * (1.0 - smoothstep(${TOP - 2}.0, ${TOP}.0, h)));
}
/* all the light but the sun's own that falls on a face turned to n, over pi. a: how far it is known here; sky_: the share of the sky that is seen */
vec4 sk_yardLight(vec3 P, vec3 Ng, vec3 n, out float sky_){ ${SK.PERF && SK.PERF.flatNook ? 'sky_ = 0.7; return vec4(0.0);' : ''}
  sky_ = 1.0; if (uNookOn < 0.5) return vec4(0.0); vec3 q = P + Ng * 0.44; vec2 u = (q.xz - uNookAt.xy) * uNookAt.zw; float e = min(min(u.x, 1.0 - u.x), min(u.y, 1.0 - u.y)); if (e <= 0.0) return vec4(0.0);
  float h = q.y - sk_occ(q.xz).a, k = smoothstep(0.0, 0.02, e) * (1.0 - smoothstep(${TOP - 2}.0, ${TOP}.0, h)); if (k <= 0.0) return vec4(0.0);
  float v = pow(clamp(h / ${TOP}.0, 0.0, 1.0), ${(1 / POW).toFixed(5)}) * ${(LAYERS - 1)}.0 + 0.5;
  vec4 c = textureLod(uNook, vec3(u.x, v / ${ROWS}.0, u.y), 0.0), b = textureLod(uNook, vec3(u.x, (v + ${LAYERS}.0) / ${ROWS}.0, u.y), 0.0);
  sky_ = clamp((c.a * 0.5 + dot(c.rgb - 0.5, n) + 0.01) / (0.5 + 0.5 * n.y + 0.02), 0.0, 1.0);
  sky_ = max(sky_, 0.5 * (1.0 - smoothstep(38.0, 46.0, distance(P.xz, vec2(${SK.LAYOUT.crag.x.toFixed(1)}, ${SK.LAYOUT.crag.z.toFixed(1)})))));
  vec3 E = textureLod(uIrradiance, n, 0.0).rgb * vec3(0.94, 1.0, 1.04) * uSkyK * (0.5 + 0.5 * smoothstep(-0.9, 0.5, n.y)) * sky_ * sk_dark(0.0);
  E = mix(vec3(dot(E, vec3(0.2126, 0.7152, 0.0722))) * vec3(1.06, 0.995, 0.88), E, K_yardBlue * smoothstep(0.10, 0.75, sky_));      /* between houses the sky is half the light and the other half has been on thatch, earth and timber */
  float a = b.a * b.a * uNookRef; E += max(a + 2.0 * a * dot(b.rgb * 2.0 - 1.0, n), 0.12 * a) * mix(vec3(1.0), uSunColor / max(dot(uSunColor, vec3(0.2126, 0.7152, 0.0722)), 1e-5), 0.9) * vec3(1.05, 0.985, 0.85) * K_yardBack; return vec4(E, k);
}`;

  const VS = `void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
  const FS = `
uniform highp sampler2D uTops; uniform highp sampler2D uNear, uLand; uniform int uZ; uniform vec4 uBox; uniform vec2 uCells;
out vec4 outColor;
/* r: the highest of what stands there, g: its underside */
vec2 built(vec2 xz){ return texelFetch(uTops, clamp(ivec2((xz - uBox.xy) / uBox.zw * vec2(textureSize(uTops, 0))), ivec2(0), textureSize(uTops, 0) - 1), 0).rg; }
bool solid(vec3 p){ vec2 b = built(p.xz); return p.y < b.x && p.y > b.y - 0.02; }
void main(){
  vec2 uv = vec2(gl_FragCoord.x, float(uZ) + 0.5) / uCells; vec3 p; p.xz = uBox.xy + uv * uBox.zw;
  outColor = vec4(0.5, 1.0, 0.5, 1.0); if (textureLod(uNear, uv, 0.0).r < 0.01) return;
  float land = textureLod(uLand, uv, 0.0).r; p.y = land + pow((gl_FragCoord.y - 0.5) / ${(LAYERS - 1)}.0, ${POW}) * ${TOP}.0 + 0.04;
  /* a cell that lies in a wall speaks for the free air beside it, and rather for the side that has a roof over it: or the day behind a board would soak into the shed. A crack between two floorboards within the house is no shed: the air must go on for half a step */
  if (solid(p)) { bool out_ = false; vec3 p0_ = p; int at_ = 99; for (int r = 1; r <= 13 && r < at_ + 2; r++) for (int i = 0; i < 8; i++) { float a = float(i) * 0.7853982; vec3 q = p0_ + vec3(cos(a), 0.0, sin(a)) * 0.24 * float(r); if (!solid(q)) { vec3 on_ = vec3(cos(a), 0.0, sin(a)) * 0.24; bool under_ = built(q.xz).x > q.y && !solid(q + on_) && !solid(q + on_ * 2.0) && !solid(q + on_ * 4.0); if (!out_ && !solid(q + on_) && !solid(q + on_ * 2.0)) { p = q; out_ = true; at_ = r; } if (under_) { p = q; at_ = -9; break; } } } if (!out_) { vec2 b = built(p.xz); if (b.x - p.y < 0.7) p.y = b.x + 0.06; else { outColor = vec4(0.5, 0.5, 0.5, 0.0); return; } } }
  float sum = 0.0; vec3 way = vec3(0.0);
  for (int j = 0; j < 4; j++) { float s = (float(j) + 0.5) / 4.0, c = sqrt(1.0 - s * s);
    for (int i = 0; i < 14; i++) { float a = (float(i) + 0.5 * float(j & 1)) * 0.4487990; vec3 d = vec3(cos(a) * c, s, sin(a) * c); float free_ = 1.0;
      float t = 0.10, from_ = p.y; for (int k = 0; k < 16; k++) { vec3 q = p + d * t; if (t * c > ${REACH.toFixed(1)} || q.y > land + 16.0) break; /* a roof is thin: what counts is whether the way since the last look went through it */ vec2 b = built(q.xz); if (q.y > b.y - 0.02 && from_ < b.x) { free_ = smoothstep(${(REACH * 0.8).toFixed(2)}, ${REACH.toFixed(2)}, t); break; } from_ = q.y; t += 0.13 + t * 0.30; }
      sum += free_; way += d * free_; } }
  /* over the whole ball: half of it is ground. open: 0.5 and (0, 0.25, 0), which is doubled for the light on a face */
  sum /= 56.0; way /= 56.0; outColor = vec4(clamp(way * 2.0 * 0.5 * 1.0 + 0.5, 0.0, 1.0), sum);
}`;

  /* the ground as the hour finds it: r how much of the sun lies on it past roofs and walls, g how much sky */
  const FS_YARD = `
uniform highp sampler2D uTops, uNear, uLand; uniform vec4 uBox; uniform vec2 uCells; uniform vec3 uSun;
out vec4 outColor;
vec2 built(vec2 xz){ return texelFetch(uTops, clamp(ivec2((xz - uBox.xy) / uBox.zw * vec2(textureSize(uTops, 0))), ivec2(0), textureSize(uTops, 0) - 1), 0).rg; }
float way(vec3 p, vec3 d, float far_){ float t = 0.12, from_ = p.y; for (int k = 0; k < 40; k++) { vec3 q = p + d * t; if (t > far_) break; vec2 b = built(q.xz); if (max(q.y, from_) > b.y - 0.02 && min(q.y, from_) < b.x) return 0.0; from_ = q.y; t += 0.16 + t * 0.10; } return 1.0; }
void main(){
  vec2 uv = gl_FragCoord.xy / vec2(1024.0); outColor = vec4(1.0); if (textureLod(uNear, uv, 0.0).r < 0.01) return; vec3 p; p.xz = uBox.xy + uv * uBox.zw; p.y = textureLod(uLand, uv, 0.0).r + 0.10;
  float sky = 0.0; for (int j = 0; j < 3; j++) { float s = sqrt((float(j) + 0.5) / 3.0), c = sqrt(1.0 - s * s); for (int i = 0; i < 10; i++) { float a = (float(i) + 0.5 * float(j & 1)) * 0.6283185; sky += way(p, vec3(cos(a) * c, s, sin(a) * c), 18.0); } }      /* laid out by the cosine: every look counts alike */
  outColor = vec4(way(p, uSun, 34.0), sky / 30.0, 0.0, 1.0);
}`;
  /* the light thrown back to each cell, from all sides: mean and direction */
  const FS_BACK = `
uniform highp sampler2D uTops, uNear, uLand, uYard; uniform highp samplerCube uSky; uniform int uZ; uniform vec4 uBox; uniform vec2 uCells; uniform vec3 uSun; uniform float uSunL, uSkyK, uRef;
out vec4 outColor;
vec2 built(vec2 xz){ return texelFetch(uTops, clamp(ivec2((xz - uBox.xy) / uBox.zw * vec2(textureSize(uTops, 0))), ivec2(0), textureSize(uTops, 0) - 1), 0).rg; }
bool solid(vec3 p){ vec2 b = built(p.xz); return p.y < b.x && p.y > b.y - 0.02; }
void main(){
  vec2 uv = vec2(gl_FragCoord.x, float(uZ) + 0.5) / uCells; vec3 p; p.xz = uBox.xy + uv * uBox.zw; float row = gl_FragCoord.y - ${LAYERS}.0;
  float up_ = dot(textureLod(uSky, vec3(0.0, 1.0, 0.0), 6.0).rgb, vec3(0.2126, 0.7152, 0.0722)) * uSkyK, full_ = uSunL * max(uSun.y, 0.0);
  float land = textureLod(uLand, uv, 0.0).r; p.y = land + pow((row - 0.5) / ${(LAYERS - 1)}.0, ${POW}) * ${TOP}.0 + 0.04;
  if (textureLod(uNear, uv, 0.0).r < 0.01) { float a_ = 0.5 * 0.17 * (full_ + up_); outColor = vec4(0.5, 0.25, 0.5, sqrt(clamp(a_ / uRef, 0.0, 1.0))); return; }
  if (solid(p)) { bool out_ = false; vec3 p0_ = p; int at_ = 99; for (int r = 1; r <= 13 && r < at_ + 2; r++) for (int i = 0; i < 8; i++) { float a = float(i) * 0.7853982; vec3 q = p0_ + vec3(cos(a), 0.0, sin(a)) * 0.24 * float(r); if (!solid(q)) { vec3 on_ = vec3(cos(a), 0.0, sin(a)) * 0.24; bool under_ = built(q.xz).x > q.y && !solid(q + on_) && !solid(q + on_ * 2.0) && !solid(q + on_ * 4.0); if (!out_ && !solid(q + on_) && !solid(q + on_ * 2.0)) { p = q; out_ = true; at_ = r; } if (under_) { p = q; at_ = -9; break; } } } if (!out_) { vec2 b = built(p.xz); if (b.x - p.y < 0.7) p.y = b.x + 0.06; else { outColor = vec4(0.5, 0.5, 0.5, 0.0); return; } } }
  float sum = 0.0; vec3 to_ = vec3(0.0);
  for (int i = 0; i < 72; i++) {
    float y = 1.0 - (float(i) + 0.5) / 36.0, a = float(i) * 2.39996323, c = sqrt(1.0 - y * y); vec3 d = vec3(cos(a) * c, y, sin(a) * c); float t = 0.10, L = 0.0, from_ = p.y; vec3 was_ = p;
    for (int k = 0; k < 17; k++) { vec3 q = p + d * t; if (t * c > 18.0 || q.y > land + 16.0) break; vec2 u_ = (q.xz - uBox.xy) / uBox.zw; float g_ = textureLod(uLand, u_, 0.0).r;
      if (q.y < g_) { vec2 m = textureLod(uYard, (mix(was_, q, clamp((was_.y - g_) / max(was_.y - q.y, 1e-3), 0.0, 1.0)).xz - uBox.xy) / uBox.zw, 0.0).rg; L = 0.17 * (m.r * full_ + m.g * up_); break; }
      vec2 b = built(q.xz); if (q.y > b.y - 0.02 && from_ < b.x) { vec2 m = textureLod(uYard, (was_.xz - uBox.xy) / uBox.zw, 0.0).rg;      /* a wall or the underside of a roof: lit as what stands just before it is */
        bool below_ = d.y > 0.2 && from_ < b.y; vec2 h_ = normalize(d.xz + 1e-4); L = below_ ? 0.11 * 0.17 * (m.r * full_ + m.g * up_) : 0.13 * (m.r * uSunL * max(dot(-h_, uSun.xz), 0.0) + (0.55 * m.g + 0.05) * up_ + 0.5 * 0.17 * (m.r * full_ + m.g * up_)); break; }
      from_ = q.y; was_ = q; t += 0.12 + t * 0.27; }
    sum += L; to_ += d * L; }
  sum /= 72.0; to_ /= 72.0; outColor = vec4(clamp(to_ / max(sum, 1e-6) * 0.5 + 0.5, 0.0, 1.0), sqrt(clamp(sum / uRef, 0.0, 1.0)));
}`;

  SK.createNooks = (gl) => {
    let tex = null, box = [0, 0, 1, 1], kept = null, ref = 1, P2 = null, PG = null;
    return {
      get ready() { return !!tex; }, get box() { return box; }, get texture() { return tex; }, ms: 0,
      bind(p) { gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_3D, tex); p.set('uNook', 4).set('uNookOn', tex && !SK.noNooks ? 1 : 0).set('uNookRef', ref).set('uNookAt', [box[0], box[1], 1 / box[2], 1 / box[3]]); },
      unbind() { gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_3D, null); },
      /* roofs(x, z, size, F, below): heights of all that is built over a square of land */
      build(roofs, height, list) {
        const t0 = performance.now(); /* the village and the castle over it; a hut or a bridge far out in the fields would only stretch the cells */
        const big = list.filter((t) => t.r > 3.4); if (big.length < 4) return; const span = (a) => { const v = big.map((t) => t.c[a]).sort((p, q) => p - q), k = Math.floor(v.length * 0.02); return [v[k] - 12, v[v.length - 1 - k] + 12]; }; let [x0, x1] = span(0), [z0, z1] = span(2);
        const size = Math.min(400, Math.max(x1 - x0, z1 - z0)), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2; x0 = cx - size / 2; z0 = cz - size / 2;
        const F = 2048, W = Math.ceil(size / CELL), D = W; box = [x0, z0, size, size]; const hi = roofs(x0, z0, size, F, false), lo = roofs(x0, z0, size, F, true), both = new Float32Array(F * F * 2), S = 96, near = new Uint8Array(S * S);
        for (let i = 0; i < F * F; i++) { both[i * 2] = hi[i]; both[i * 2 + 1] = lo[i] < -900 ? 1e4 : lo[i]; }
        for (let j = 0; j < F; j += 4) for (let i = 0; i < F; i += 4) if (hi[j * F + i] > -900) { const a = Math.floor(i * S / F), b = Math.floor(j * S / F); for (let q = -2; q <= 2; q++) for (let p = -2; p <= 2; p++) { const u = a + p, v = b + q; if (u >= 0 && v >= 0 && u < S && v < S) near[v * S + u] = 255; } }
        const G = 512, land = new Float32Array(G * G); for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) land[j * G + i] = height(x0 + (i + 0.5) / G * size, z0 + (j + 0.5) / G * size);
        gl.activeTexture(gl.TEXTURE15); const T = (o) => SK.glx.texture(gl, o), done = () => gl.bindTexture(gl.TEXTURE_2D, null);
        const tops = T({ internal: gl.RG32F, format: gl.RG, type: gl.FLOAT, width: F, height: F, data: both, filter: gl.NEAREST }), n_ = T({ internal: gl.R8, format: gl.RED, type: gl.UNSIGNED_BYTE, width: S, height: S, data: near }), l_ = T({ internal: gl.R32F, format: gl.RED, type: gl.FLOAT, width: G, height: G, data: land, filter: gl.NEAREST }); done();
        tex = T({ target: gl.TEXTURE_3D, internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE, width: W, height: ROWS, depth: D }); gl.bindTexture(gl.TEXTURE_3D, null);
        const p = new SK.Program(gl, VS, FS, 'nooks'), fbo = gl.createFramebuffer(), vao = gl.createVertexArray(); gl.bindVertexArray(vao); p.use(); const on = (u, t) => { gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(gl.TEXTURE_2D, t); }; on(8, tops); on(9, n_); on(10, l_); p.set('uTops', 8).set('uNear', 9).set('uLand', 10).set('uBox', box).set('uCells', [W, D]);
        gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.disable(gl.SCISSOR_TEST); gl.colorMask(true, true, true, true); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, W, LAYERS); gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
        for (let z = 0; z < D; z++) { gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, tex, 0, z); p.set('uZ', z); gl.drawArrays(gl.TRIANGLES, 0, 3); if (z % 12 === 11) gl.flush(); }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fbo); gl.bindVertexArray(null); gl.deleteVertexArray(vao); for (const u of [8, 9, 10]) on(u, null); kept = { tops, n_, l_, W, D }; this.ms = Math.round(performance.now() - t0); this.size = [W, LAYERS, D];
      },
      /* what the hour throws back: once for every hour */
      cast(s, cube, skyK) { if (!kept) return; const t0 = performance.now(), w = this.casting(s, cube, skyK); while (!w.next().done); this.castMs = Math.round(performance.now() - t0); },
      /* for a sun that moves: many layers with every picture, straight into their place; one step of the sun is so small that nobody sees the seam */
      *casting(s, cube, skyK, many) {
        if (!kept) return; const { tops, n_, l_, W, D } = kept, lum = (c) => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722, G = 1024, sunL = lum(s.sunColor) * 0.3183, ref_ = 0.24 * (sunL * Math.max(0.25, s.sunDir[1]) + 0.5 * skyK * 0.3 * (s.lit ? lum(s.lit) : 1)), on = (u, t, g) => { gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(g || gl.TEXTURE_2D, t); }; if (!many) ref = ref_;
        gl.activeTexture(gl.TEXTURE15); const yard = SK.glx.texture(gl, { internal: gl.RG8, format: gl.RG, type: gl.UNSIGNED_BYTE, width: G, height: G, filter: gl.LINEAR }); gl.bindTexture(gl.TEXTURE_2D, null);
        PG = PG || new SK.Program(gl, VS, FS_YARD, 'nooks-yard'); P2 = P2 || new SK.Program(gl, VS, FS_BACK, 'nooks-back'); const fbo = gl.createFramebuffer(), vao = gl.createVertexArray();
        const begin = () => { gl.bindVertexArray(vao); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.disable(gl.SCISSOR_TEST); gl.depthMask(false); gl.colorMask(true, true, true, true); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.drawBuffers([gl.COLOR_ATTACHMENT0]); on(8, tops); on(9, n_); on(10, l_); }, set = (p) => p.use().set('uTops', 8).set('uNear', 9).set('uLand', 10).set('uBox', box).set('uCells', [W, D]).set('uSun', s.sunDir);
        const leave = () => { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindVertexArray(null); for (const u of [8, 9, 10, 11]) on(u, null); on(12, null, gl.TEXTURE_CUBE_MAP); gl.depthMask(true); };
        begin(); set(PG); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, yard, 0); gl.viewport(0, 0, G, G); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0);
        /* the numbers are kept beside one that says how bright the hour is: it goes over together with them */
        const was = ref, back = () => { on(11, yard); on(12, typeof cube === 'function' ? cube() : cube, gl.TEXTURE_CUBE_MAP); set(P2).set('uYard', 11).set('uSky', 12).set('uSunL', sunL).set('uSkyK', skyK * (SK.DARK || s.dark || [0.5, 0.85])[0]).set('uRef', ref_); gl.viewport(0, LAYERS, W, LAYERS); }; back();
        for (let z = 0; z < D; z++) { gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, tex, 0, z); P2.set('uZ', z); gl.drawArrays(gl.TRIANGLES, 0, 3); if (z % 12 === 11) gl.flush(); if (many && z % many === many - 1) { leave(); ref = was * Math.pow(ref_ / was, (z + 1) / D); yield; begin(); back(); } }
        leave(); ref = ref_; gl.deleteFramebuffer(fbo); gl.deleteVertexArray(vao); gl.deleteTexture(yard);
      },
    };
  };
})();
