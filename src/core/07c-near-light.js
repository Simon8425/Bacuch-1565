/* The light round about the one who walks. The nets of 06b lie still over the valley, and where the woods are their
   meshes are as wide as a cart: a stem beside a sunny spot was lit like a stem in a thicket, and all shade was one grey.
   So a fine net goes along with the eye: forty-five metres across, its meshes a forearm wide. In it stand the stems
   themselves, the crowns and the walls; the sun in it is the sun of the shadow maps, hole for hole; the ground in it has
   the colour it has. From every mesh the eye goes out in all directions, meets the lit floor, the dark side of a trunk,
   a glowing bough, and past the rim asks the wide nets. What it finds is added to the same volume the wide nets are in,
   so everything that is lit by them is lit by this. It is worked out anew only when one has walked some steps, a few
   sheets of it with every picture. */
(() => {
  'use strict';
  const SK = window.SK, { N, H, M: NN, MH, MC, MY, LAYERS } = SK.NEAR_NET, SIZE = NN * MC, TOP = MH * MY, THICK = 8, NETS = LAYERS - 0;
  const VS = `void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
  const HEAD = () => `
${SK.GLSL_FRAME}
${SK.GLSL_LIGHTING}
uniform highp sampler3D uMatter; uniform highp sampler2D uLand; uniform int uZ; uniform vec2 uCorner; uniform float uBase;
const float S_ = ${SIZE.toFixed(4)}, T_ = ${TOP.toFixed(4)}, C_ = ${MC.toFixed(4)}, Y_ = ${MY.toFixed(4)};
float land_(vec2 u){ return textureLod(uLand, u, 0.0).a + uBase; }
vec3 cell(out float g){ vec2 u = vec2(gl_FragCoord.x, float(uZ) + 0.5) / ${NN}.0; g = land_(u); return vec3(uCorner.x + u.x * S_, g + gl_FragCoord.y * Y_, uCorner.y + u.y * S_); }
vec3 in_(vec3 p, float h){ return vec3((p.x - uCorner.x) / S_, clamp(h / T_, 0.5 / ${MH}.0, 1.0 - 0.5 / ${MH}.0), (p.z - uCorner.y) / S_); }
float thick(float a){ return a * a * ${THICK}.0; }`;
  /* the sun itself, as the shadow maps have it: four looks in every mesh */
  const FS_REACH = () => `${HEAD()}
out vec4 outColor;
void main(){ float g, s = 0.0; vec3 p = cell(g); for (int i = 0; i < 4; i++) s += sk_shadowFast(p + (vec3(i & 1, float(i) / 3.0, (i >> 1) & 1) - 0.5) * 0.55 * vec3(C_, Y_, C_)); outColor = vec4(0.25 * s); }`;
  /* the ground: its own colour, the sun on it, and what else falls there */
  const FS_FLOOR = () => `${HEAD()}
out vec4 outColor;
void main(){
  vec2 u = gl_FragCoord.xy / ${NN}.0; vec4 l = textureLod(uLand, u, 0.0); vec3 p = vec3(uCorner.x + u.x * S_, l.a + uBase + 0.12, uCorner.y + u.y * S_); float s = 0.0;
  for (int i = 0; i < 9; i++) s += sk_shadowFast(p + vec3(i % 3 - 1, 0.0, i / 3 - 1) * 0.33 * C_) / 9.0;
  outColor = vec4(l.rgb * (uSunColor * s * uSunDir.y * 0.3183 + sk_ambient(sk_world(p + vec3(0.0, 0.5, 0.0)), p, vec3(0.0, 1.0, 0.0))), 1.0);
}`;
  const FS_SOURCE = () => `${HEAD()}
uniform highp sampler3D uReach; out vec4 outColor;
void main(){
  ivec3 c = ivec3(ivec2(gl_FragCoord.xy), uZ); vec4 m = texelFetch(uMatter, c, 0); float dense = thick(m.a), wall = smoothstep(1.6, 3.2, dense); if (m.a <= 0.0) { outColor = vec4(0.0); return; }
  float g, s = texelFetch(uReach, c, 0).r; vec3 p = cell(g); SKWorld w = sk_world(p); outColor = vec4(m.rgb * m.rgb * (uSunColor * s * 0.0796 * mix(1.6, 0.0, wall) + max(vec3(w.r.x, w.g.x, w.b.x), 0.0)), dense);      /* a leaf sends on as much through itself as off itself */
}`;
  const DIRS = 40;
  const FS_GATHER = () => `${HEAD()}
uniform highp sampler3D uReach, uSource; uniform highp sampler2D uFloor; uniform float uTurn;
layout(location = 0) out vec4 outR; layout(location = 1) out vec4 outG; layout(location = 2) out vec4 outB;
void main(){
  float g0; vec3 p = cell(g0); vec4 R = vec4(0.0), G = R, B = R;
  /* a mesh inside a stem speaks for the air before it: it steps out to where there is least */
  { vec3 u = in_(p, p.y - g0); float e = 1.0 / ${NN}.0, me = textureLod(uMatter, u, 0.0).a; if (thick(me) > 1.6) { vec2 d = vec2(textureLod(uMatter, u - vec3(e, 0, 0), 0.0).a - textureLod(uMatter, u + vec3(e, 0, 0), 0.0).a, textureLod(uMatter, u - vec3(0, 0, e), 0.0).a - textureLod(uMatter, u + vec3(0, 0, e), 0.0).a); if (dot(d, d) > 0.01) p.xz += normalize(d) * C_ * 1.2; } }
  for (int i = 0; i < ${DIRS}; i++) {
    float y = 1.0 - (float(i) + 0.5) * 2.0 / ${DIRS}.0, a = float(i) * 2.39996323 + uTurn, r = sqrt(1.0 - y * y), T = 1.0, t = 0.45 * C_, ds = 0.9 * C_; vec3 d = vec3(cos(a) * r, y, sin(a) * r), L = vec3(0.0), q = p;
    for (int k = 0; k < 18; k++) {
      q = p + d * (t + ds * 0.5); vec2 uv = (q.xz - uCorner) / S_; if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) break; float h = q.y - land_(uv); if (h > T_) break;
      if (h < 0.0) { L += T * textureLod(uFloor, uv, 0.0).rgb; T = 0.0; break; }
      vec4 s = textureLod(uSource, in_(q, h), 0.0); float o = 1.0 - exp(-s.a * ds); L += T * o * s.rgb;
      if (s.a > 1.2 && o > 0.04) { vec3 b = q - d * (0.5 * ds + 0.5 * C_); float lit = textureLod(uReach, in_(b, max(b.y - land_((b.xz - uCorner) / S_), 0.1)), 0.0).r; vec3 c = textureLod(uMatter, in_(q, h), 0.0).rgb; L += T * o * smoothstep(1.2, 3.0, s.a) * c * c * uSunColor * lit * 0.3183 * (0.12 + 0.88 * max(dot(-d, uSunDir), 0.0)) * 0.8; }
      T *= 1.0 - o; if (T < 0.02) break; t += ds; ds *= 1.16;
    }
    if (T > 0.02) { SKWorld w = sk_wideWorld(q); vec4 e = vec4(1.0, 3.0 * d); vec3 far_ = max(vec3(dot(w.r, e), dot(w.g, e), dot(w.b, e)), 0.25 * vec3(w.r.x, w.g.x, w.b.x)); L += T * mix(d.y > 0.0 ? textureLod(uSkyCube, vec3(d.x, max(d.y, 0.02), d.z), 5.0).rgb * vec3(0.94, 1.0, 1.04) * uSkyK * sk_dark(0.0) : vec3(uGroundBounce * 0.3), far_, w.k); }
    R += L.r * vec4(1.0, d); G += L.g * vec4(1.0, d); B += L.b * vec4(1.0, d);
  }
  outR = R / ${DIRS}.0; outG = G / ${DIRS}.0; outB = B / ${DIRS}.0;
}`;

  SK.createNearLight = (gl, world) => {
    let spare = null, live = null, P = null, vao = null, fbo = null, read = null, T = null, job = null, at = null, again = 0, quick = 0, sunKey = '', sunWas = null, ground = null; const on = (u, target, tex) => { gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(target, tex); };
    const volume = (internal, type, d, linear) => SK.glx.texture(gl, { target: gl.TEXTURE_3D, internal, format: internal === gl.R8 ? gl.RED : gl.RGBA, type, width: NN, height: MH, depth: d, data: null, filter: linear === false ? gl.NEAREST : gl.LINEAR });
    const make = () => {
      const set = () => { gl.activeTexture(gl.TEXTURE15); const S = { source: volume(gl.RGBA16F, gl.HALF_FLOAT, NN)}; gl.bindTexture(gl.TEXTURE_3D, null);
      S.floor = SK.glx.texture(gl, { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, width: NN, height: NN, filter: gl.LINEAR }); S.land = SK.glx.texture(gl, { internal: gl.RGBA16F, format: gl.RGBA, type: gl.FLOAT, width: NN, height: NN, data: new Float32Array(NN * NN * 4), filter: gl.LINEAR }); gl.bindTexture(gl.TEXTURE_2D, null); return S; };
      spare = set(); live = set(); gl.activeTexture(gl.TEXTURE15); T = { matter: volume(gl.RGBA8, gl.UNSIGNED_BYTE, NN), reach: volume(gl.R8, gl.UNSIGNED_BYTE, NN), out: volume(gl.RGBA16F, gl.HALF_FLOAT, NN * 3) }; gl.bindTexture(gl.TEXTURE_3D, null);
      vao = gl.createVertexArray(); fbo = gl.createFramebuffer(); read = gl.createFramebuffer(); P = {}; for (const [n, f] of [['reach', FS_REACH], ['floor', FS_FLOOR], ['source', FS_SOURCE], ['gather', FS_GATHER]]) P[n] = new SK.Program(gl, VS, f(), 'near-' + n);
    };
    /* what stands there: ground, stems, boughs, walls. A little with every picture */
    function* stand(corner) {
      const G = SK.land, [x0, z0] = corner, land = new Float32Array(NN * NN * 4), hs = new Float32Array(NN * NN); let base = 1e9, t0 = performance.now(); const late = () => performance.now() - t0 > 3.5;
      for (let j = 0; j < NN; j++) { for (let i = 0; i < NN; i++) { const h = G.height(x0 + (i + 0.5) * MC, z0 + (j + 0.5) * MC), q = j * NN + i; hs[q] = h; if (h < base) base = h; const c = world.groundAt(x0 + (i + 0.5) * MC, z0 + (j + 0.5) * MC); land[q * 4] = c[0]; land[q * 4 + 1] = c[1]; land[q * 4 + 2] = c[2]; } if (late()) { yield; t0 = performance.now(); } }
      for (let q = 0; q < hs.length; q++) land[q * 4 + 3] = hs[q] - base;
      const M = new Float32Array(NN * MH * NN * 4), lib = SK.trees.lib.trees, add = (i, k, j, c, s) => { const q = ((j * MH + k) * NN + i) * 4; M[q] += c[0] * s; M[q + 1] += c[1] * s; M[q + 2] += c[2] * s; M[q + 3] += s; };
      for (const t of SK.trees.list) {
        const K = lib[t.v], R = K.radius * t.s, Ht = K.height * t.s; if (t.x < x0 - R || t.z < z0 - R || t.x > x0 + SIZE + R || t.z > z0 + SIZE + R) continue;
        const pale = K.kind_ === 'smooth' || /^birch/.test(K.name), bark = pale ? [0.21, 0.195, 0.155] : [0.105, 0.085, 0.062], leaf = /^(spruce|pine|juniper|fir|mast)/.test(K.name) ? [0.066, 0.096, 0.040] : /^birch/.test(K.name) ? [0.125, 0.185, 0.058] : [0.108, 0.172, 0.046], r0 = K.trunk * t.s, hard = Math.min(Ht * 0.8, TOP);
        /* the stem: how much of each mesh it fills */
        for (let k = 0; k < MH; k++) { const y = (k + 0.5) * MY, up = y - (t.y - hs[Math.max(0, Math.min(NN - 1, Math.floor((t.z - z0) / MC))) * NN + Math.max(0, Math.min(NN - 1, Math.floor((t.x - x0) / MC)))]); if (up > hard) break; const r = r0 * Math.max(0.12, 1 - 0.85 * up / Ht) * (up < 0.7 ? 1.35 : 1), n = Math.ceil((r + MC) / MC), ci = Math.floor((t.x - x0) / MC), cj = Math.floor((t.z - z0) / MC); if (r < 0.04) break;
          for (let j = Math.max(0, cj - n); j <= Math.min(NN - 1, cj + n); j++) for (let i = Math.max(0, ci - n); i <= Math.min(NN - 1, ci + n); i++) { const d = Math.hypot(x0 + (i + 0.5) * MC - t.x, z0 + (j + 0.5) * MC - t.z), f = Math.max(0, Math.min(1, (r - d) / MC + 0.5)) * Math.min(1, 2 * r / MC); if (f > 0.02) add(i, k, j, bark, f * THICK); } }
        if (K.profile) { const small = 1, i0 = Math.max(0, Math.floor((t.x - R - x0) / MC)), i1 = Math.min(NN - 1, Math.floor((t.x + R - x0) / MC)), j0 = Math.max(0, Math.floor((t.z - R - z0) / MC)), j1 = Math.min(NN - 1, Math.floor((t.z + R - z0) / MC)), p = K.profile, true_ = K.brick && SK.LIGHT.values[SK.LIGHT.names.indexOf('crownNet')] > 0.5;
          for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const x = x0 + (i + 0.5) * MC, z = z0 + (j + 0.5) * MC, d = Math.hypot(x - t.x, z - t.z) / R; if (d > 1) continue; const ring = Math.min(6.999, Math.max(0, d * 8 - 0.5)), a = Math.floor(ring), b = ring - a, off = t.y - hs[j * NN + i];
            for (let k = 0; k < MH; k++) { const u = ((k + 0.5) * MY - off) / Ht * 12 - 0.5; if (u > 11.5) break; if (u < -0.5) continue; if (true_) { const x_ = (x - t.x) / t.s, z_ = (z - t.z) / t.s, c_ = Math.cos(t.yaw), s_ = Math.sin(t.yaw), l_ = SK.crownBricks.leafAt(K, c_ * x_ - s_ * z_, (u + 0.5) / 12 * K.height, s_ * x_ + c_ * z_) * 0.33 / t.s; if (l_ >= 0.004) add(i, k, j, leaf, l_); continue; } const u0 = Math.max(0, Math.min(11, Math.floor(u))), u1 = Math.min(11, u0 + 1), uk = Math.max(0, Math.min(1, u - u0)), s = ((p[u0 * 8 + a] * (1 - b) + p[u0 * 8 + a + 1] * b) * (1 - uk) + (p[u1 * 8 + a] * (1 - b) + p[u1 * 8 + a + 1] * b) * uk) * 0.33 / t.s * small; if (s < 0.004) continue;
              /* a crown hangs in boughs with air between them */
              const c = 0.5 + 0.5 * Math.sin(x * 2.1 + t.x + 1.3 * Math.sin(z * 1.7)) * Math.sin(z * 2.3 + (k * MY) * 1.9 + 1.1 * Math.sin(x * 1.3)); add(i, k, j, leaf, s * (0.25 + 1.5 * c)); } } }
        if (late()) { yield; t0 = performance.now(); }
      }
      for (let j = 0; j < NN; j++) { for (let i = 0; i < NN; i++) for (let k = 0; k < MH; k++) { const f = world.wallAt(x0 + (i + 0.5) * MC, z0 + (j + 0.5) * MC, (k + 0.5) * MY); if (f > 0.03) add(i, k, j, [0.17, 0.14, 0.105], f * THICK); } if (late()) { yield; t0 = performance.now(); } }
      const out = new Uint8Array(M.length); for (let q = 0; q < M.length; q += 4) { const s = M[q + 3]; if (s <= 0) continue; for (let n = 0; n < 3; n++) out[q + n] = 255 * Math.sqrt(Math.min(1, M[q + n] / s)); out[q + 3] = Math.max(1, 255 * Math.sqrt(Math.min(1, s / THICK))); }
      yield; return { land, base, out };
    }
    /* one whole turn of the work */
    function* turn(frame, engine, corner, whole) {
      const w = yield* stand(corner); gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_3D, T.matter); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texSubImage3D(gl.TEXTURE_3D, 0, 0, 0, 0, NN, MH, NN, gl.RGBA, gl.UNSIGNED_BYTE, w.out); gl.bindTexture(gl.TEXTURE_3D, null); gl.bindTexture(gl.TEXTURE_2D, spare.land); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, NN, NN, gl.RGBA, gl.FLOAT, w.land); gl.bindTexture(gl.TEXTURE_2D, null); yield;
      const use = (n) => { const p = P[n].use(); engine.bindFrame(p); p.set('uMatter', 8).set('uLand', 9).set('uReach', 10).set('uSource', 11).set('uFloor', 12).set('uCorner', corner).set('uBase', w.base); on(8, gl.TEXTURE_3D, T.matter); on(9, gl.TEXTURE_2D, spare.land); return p; };
      const sheet = (tex, z, i) => gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + (i || 0), tex, 0, z), begin = (h, n) => { gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, NN, h); gl.drawBuffers(Array.from({ length: n || 1 }, (_, i) => gl.COLOR_ATTACHMENT0 + i)); gl.bindVertexArray(vao); }, end = () => { for (let i = 0; i < 3; i++) gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, null, 0, 0); for (let u = 8; u < 13; u++) { on(u, gl.TEXTURE_3D, null); on(u, gl.TEXTURE_2D, null); } };
      const A = whole ? 1 : 2, B = whole ? 1 : 12;
      for (let s = 0; s < A; s++) { const p = use('reach'); begin(MH); for (let z = s; z < NN; z += A) { sheet(T.reach, z); p.set('uZ', z); gl.drawArrays(gl.TRIANGLES, 0, 3); } end(); yield; }
      { const p = use('floor'); begin(NN); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, spare.floor, 0); p.set('uZ', 0); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0); end(); }
      { const p = use('source'); on(10, gl.TEXTURE_3D, T.reach); begin(MH); for (let z = 0; z < NN; z++) { sheet(spare.source, z); p.set('uZ', z); gl.drawArrays(gl.TRIANGLES, 0, 3); } end(); } yield;
      for (let s = 0; s < B; s++) { const p = use('gather').set('uTurn', 0.7); on(10, gl.TEXTURE_3D, T.reach); on(11, gl.TEXTURE_3D, spare.source); on(12, gl.TEXTURE_2D, spare.floor); begin(MH, 3); for (let z = s; z < NN; z += B) { for (let i = 0; i < 3; i++) sheet(T.out, z + i * NN, i); p.set('uZ', z); gl.drawArrays(gl.TRIANGLES, 0, 3); } end(); yield; }
      /* into the volume all the rest is in */
      SK.packSheets(gl, T.out, world.texture, NN, MH, NN, H * LAYERS);      /* drawn: 336 calls of copyTexSubImage3D here held the card twelve seconds under Direct3D (06b) */
      world.near = [corner[0], corner[1], 1 / SIZE, 1]; spare.at = [corner[0], corner[1], w.base, 1]; const was = live; live = spare; spare = was; world.seen = live; world.nearLevel = world.nearNext;
    }
    /* the sun on a stem is not in the cells' own glow (it has a side): for single rays it is laid in, broadly */
    return {
      ms: 0,
      step(frame, engine) {
        if (!world.ready || !world.texture || !SK.trees || !SK.trees.list || !SK.on('bounce')) return; if (!T) make();
        const c = frame.camPos, key = SK.daylight ? '' + world.casts : frame.sky.sunDir.join() + world.casts, moved = SK.daylight && sunWas && Math.hypot(...frame.sky.sunDir.map((v, i) => v - sunWas[i])) > 0.012 || SK.daylight && frame.sky.gainNear && Math.abs(Math.log(frame.sky.gainNear)) > 0.10, want = [Math.round((c[0] - SIZE / 2) / MC) * MC, Math.round((c[2] - SIZE / 2) / MC) * MC], off = at ? Math.hypot(want[0] - at[0], want[1] - at[1]) : 1e9, jump = !at || key !== sunKey || off > SIZE * 0.35;
        if (jump) { job = null; world.near = [0, 0, 1, 0]; world.seen = null; }
        if (!job && (jump || off > 3 || again > 0 || moved)) { sunWas = frame.sky.sunDir.slice(); const level = frame.sky.level; world.nearNext = level; if (moved && !again) again = 1; if (jump) again = 2; else if (off > 3) again = 0; else again--; at = off > 3 || jump ? want : at; sunKey = key; if (jump) quick = 3; const all = jump || quick > 0; if (quick) quick--; job = turn(frame, engine, at, all || frame.cut); job.whole = all; }      /* Arrived somewhere new, the first turn knows only the wide nets, and everything that stands was lit twice too strongly until two more turns had run, a second later. Those two come at once now, each in one picture */
        if (!job) return; const t0 = performance.now(); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.disable(gl.SCISSOR_TEST); gl.depthMask(false); gl.colorMask(true, true, true, true);
        if (job.whole) { while (!job.next().done); job = null; } else if (SK.STEPLOG) { engine.finish(); const q_ = performance.now(), e_ = job.next(); engine.finish(); (SK.STEPLOG.near = SK.STEPLOG.near || []).push(performance.now() - q_); job.n_ = (job.n_ || 0) + 1; (SK.STEPLOG['near' + job.n_] = SK.STEPLOG['near' + job.n_] || []).push(performance.now() - q_); if (e_.done) job = null; } else if (job.next().done) job = null;
        gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.depthMask(true); this.ms = performance.now() - t0;
      },
    };
  };
})();
