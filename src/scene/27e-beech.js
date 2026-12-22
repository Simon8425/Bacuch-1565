/* The undergrowth of the woods: young beeches from knee-high seedlings to fifteen-metre poles, scanned leaf by leaf (assets/beech.bin,
   tools/beech/pack.py). They stand in drifts under the old trees, thick in one place and gone in the next, and never on the ways.
   Three levels each: as scanned, the maker's lighter one, and one with fewer and larger leaves; two neighbours share the pixels
   between them, as everywhere here. They write down what they are on the plates; the light is worked out with everything else's. */
(() => {
  'use strict';
  const SK = window.SK, CELL = 4, TAU = Math.PI * 2, STRIDE = 8;
  const VS = (G, cast) => `
layout(location = 0) in vec4 aP; layout(location = 1) in vec4 aN; layout(location = 2) in vec2 aU;      /* place and open sky | normal and leaf | place in the picture */
layout(location = 5) in vec4 iA; layout(location = 6) in vec4 iB;      /* foot and turn | size, rank, tone, share */
uniform mat4 uViewProj; uniform vec3 uCamPos; uniform float uTime; uniform vec3 uWind; uniform vec2 uSize;      /* metres to a whole number; the plant's height */
${cast ? '' : SK.GLSL_MOVED_VS + '\nuniform vec3 uSunDir; out float vShade; out vec4 vBody;      /* how much sun the crown lets through to here; the round of the crown, and 1 on a tall one */'}
#define G_BASE
${G.GLSL}
vec2 sk_share(float w){ return w >= 0.0 ? vec2(0.0, w >= 0.999 ? 2.0 : w) : vec2(1.0 + w, 2.0); }
out vec3 vPos; out vec3 vN; out vec2 vUv; out float vAo; flat out float vLeaf; flat out vec3 vOwn; flat out vec2 vFade; out float vHigh;
vec3 sway(vec3 p, float t, float leaf){ float h = clamp(p.y / max(uSize.y * iB.x, 0.1), 0.0, 1.0), g = g_gust(iA.xz, t), r = iB.y * 40.0; vec2 d = normalize(uWind.xy + 1e-4);
  float a = (g * 0.05 + 0.014 * (0.5 + g) * sin(t * (1.1 + iB.y) + r)) * h * h * min(p.y, 5.0) * uWind.z; p.xz += d * a; if (leaf > 0.5) { float q = dot(p, vec3(7.1, 5.3, 6.7)) + r; p += vec3(sin(t * 2.4 + q), sin(t * 2.9 + q * 1.3) * 0.8, sin(t * 2.1 + q * 1.7)) * 0.006 * (0.3 + g) * uWind.z; } return p; }
void main(){
  float s = iB.x, c = cos(iA.w), n = sin(iA.w), leaf = step(0.5, aN.w); vec3 q = aP.xyz * uSize.x * s; if (leaf < 0.5 && uSize.y > 5.0) { float a_ = atan(q.z, q.x); q.xz *= 1.0 + exp(-max(q.y, 0.0) / 0.22) * 0.9 * (0.8 + 0.45 * sin(a_ * 3.0 + iB.y * 40.0) + 0.2 * sin(a_ * 5.0)); } vec3 p = vec3(q.x * c - q.z * n, q.y, q.x * n + q.z * c), N = vec3(aN.x * c - aN.z * n, aN.y, aN.x * n + aN.z * c);
  vec3 P = iA.xyz + sway(p, uTime, leaf); vPos = P; vN = N; vUv = aU; vLeaf = leaf; vOwn = vec3(iB.y, iB.z, s); vFade = sk_share(iB.w); vHigh = p.y;
  vAo = aP.w * mix(0.62, 1.0, smoothstep(0.0, 1.1, p.y));
${cast ? '' : `  /* The shade of a crown on itself, as on every other tree (25b): how much of it the sun has crossed on its way here, through the round of the tree and through its clumps.
     Without it the tall ones stood there bright and flat from rim to heart, beside neighbours that had a light side and a dark one */
  float H_ = uSize.y * iB.x, tall_ = smoothstep(1.0, 2.6, H_); vShade = 1.0; vBody = vec4(0.0, 1.0, 0.0, 0.0);
  if (leaf > 0.5 && tall_ > 0.0) {
    vec3 r_ = vec3(0.25, 0.38, 0.25) * H_, o_ = (p - vec3(0.0, 0.64 * H_, 0.0)) / r_, d_ = uSunDir / r_; float A_ = dot(d_, d_), B_ = dot(o_, d_), q_ = max(B_ * B_ - A_ * (dot(o_, o_) - 1.0), 0.0), way_ = max((sqrt(q_) - B_) / A_, 0.0) / (0.5 * H_);
    vec3 k_ = p * (17.0 / H_) + iB.y * 6.28; float clump_ = sin(k_.x + 1.3 * sin(k_.y * 0.9)) * sin(k_.z + 1.1 * sin(k_.x * 0.8)) * 0.5 + 0.5 * sin(k_.y * 1.7 + k_.x * 0.6);
    vShade = mix(1.0, clamp(exp(-1.5 * way_) * mix(1.0, 0.78 + 0.38 * clump_, 0.35 + 0.65 * smoothstep(0.1, 0.5, way_)) * 1.12, 0.20, 1.0), tall_);
    vAo *= mix(1.0, mix(1.0, 0.45, smoothstep(0.95, 0.25, length(o_))) * (0.90 + 0.14 * clump_), tall_); vBody = vec4(normalize(o_ + vec3(0.0, 0.2, 0.0)), tall_);
  }`}
  ${cast ? '' : 'sk_moved(P, iA.xyz + sway(p, uTime - uStep, leaf));'}
  gl_Position = uViewProj * vec4(P, 1.0);
}`;
  const CUT = `uniform mediump sampler2DArray uBeech; uniform float uCut[8];
float lod_(vec2 uv){ vec2 q = uv * 2048.0; return max(0.0, 0.5 * log2(max(dot(dFdx(q), dFdx(q)), dot(dFdy(q), dFdy(q))))); }
bool gone(vec2 uv, float lod, float bias){ float l = clamp(lod + bias, 0.0, 6.9); int i = int(l); return texture(uBeech, vec3(uv, 0.0), bias).a * mix(uCut[i], uCut[i + 1], fract(l)) < 0.45; }`;
  const FS = `
${SK.GLSL_DESK}
${SK.GLSL_FRAME}
in vec3 vMoved;
${SK.GLSL_PLATES_LIVE}
${CUT}
in vec3 vPos; in vec3 vN; in vec2 vUv; in float vAo; flat in float vLeaf; flat in vec3 vOwn; flat in vec2 vFade; in float vHigh, vShade; in vec4 vBody; uniform float uTaps;
${SK.GLSL_SHARE}
${SK.GLSL_SKIN}
#define bn bs_n
void main(){
  if (sk_notMine(vFade)) discard; float lod = lod_(vUv); vec3 V = normalize(uCamPos - vPos), N = normalize(vN), dp1 = dFdx(vPos), dp2 = dFdy(vPos); vec2 du1 = dFdx(vUv), du2 = dFdy(vUv);
  SKSurface s; s.P = vPos; s.metal = 0.0; s.Ng = vec3(0.0, 1.0, 0.0);
  if (vLeaf > 0.5) {
    if (gone(vUv, lod, -0.9)) discard; vec4 t = texture(uBeech, vec3(vUv, 0.0), -0.9), m = texture(uBeech, vec3(vUv, 1.0), -0.6); vec3 c = t.rgb * t.rgb; { vec3 w_ = vec3(0.3, 0.6, 0.1); vec4 q_ = textureLod(uBeech, vec3(vUv, 0.0), lod + 3.6); vec3 b_ = q_.rgb; float r_ = clamp(dot(c, w_) / max(dot(b_ * b_, w_), 1e-3), 0.4, 2.2); c *= pow(min(r_, mix(1.0, 2.2, smoothstep(0.86, 1.0, q_.a))), 1.5 * (1.0 - smoothstep(1.0, 3.5, lod))); }      /* at the rim the softened picture runs out into nothing, and every leaf got a bright line round it: there the ribs may only darken */      /* the ribs stand out pale and the skin between them is dark: photographed in soft light they had all but gone */
    /* which way the picture lies on the leaf */
    vec3 p2 = cross(dp2, N), p1 = cross(N, dp1), T = p2 * du1.x + p1 * du2.x, B = p2 * du1.y + p1 * du2.y; float k = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-12)); vec2 n_ = (m.rg * 2.0 - 1.0) * mix(3.4, 0.6, smoothstep(0.5, 3.5, lod));
    vec3 F = normalize(cross(dp1, dp2)); bool under = F.y < 0.0 != (dot(F, V) < 0.0); { vec3 own_ = F.y < 0.0 ? -F : F;      /* a thin leaf takes the light on whichever side it falls: taken by the side that faced down, whole sprays were black */ N = normalize(mix(N, own_, 0.72 * (1.0 - smoothstep(9.0, 30.0, distance(uCamPos, vPos))))); }      /* near by every leaf leans its own way and takes its own light: with the round of the whole spray for a slope a thicket was one flat green */ N = normalize(T * k * n_.x + B * k * n_.y + N);
    /* a leaf is no disc of card: it is cupped, high along its rib and falling to its rim, and no two hang alike. How far the rim is, the softened picture tells; its slope bends the light over the skin */
    { float near_ = 1.0 - smoothstep(2.5, 4.5, lod); if (near_ > 0.0) { float l_ = clamp(5.2 - 0.2 * lod, lod + 2.0, 7.0), e_ = exp2(l_) / 2048.0 * 0.6; vec2 d_ = vec2(textureLod(uBeech, vec3(vUv + vec2(e_, 0.0), 0.0), l_).a - textureLod(uBeech, vec3(vUv - vec2(e_, 0.0), 0.0), l_).a, textureLod(uBeech, vec3(vUv + vec2(0.0, e_), 0.0), l_).a - textureLod(uBeech, vec3(vUv - vec2(0.0, e_), 0.0), l_).a);
      float bow_ = mix(-1.5, 2.6, fract(sin(dot(floor(vUv * 11.0), vec2(12.99, 78.23)) + vOwn.x * 37.0) * 437.5)); N = normalize(N - (T * d_.x + B * d_.y) * k * bow_ * near_); } }
    c *= mix(0.62, 1.0, smoothstep(0.5, 0.97, t.a));      /* the picture runs out paler at the rim: every leaf had a bright line round it */
    float g = dot(c, vec3(0.3, 0.6, 0.1)), green = smoothstep(1.02, 1.12, c.g / max(c.r, 1e-4)), own = fract(vOwn.x * 7.31 + floor(vUv.x * 9.0) * 0.37 + floor(vUv.y * 7.0) * 0.61);
    /* a beech leaf in June: 62 parts red, 30 blue to 100 green; the twig keeps its brown */
    vec3 h = mix(vec3(0.70, 1.0, 0.36), vec3(0.82, 1.0, 0.31), vOwn.y * 0.5 + own * 0.5); c = mix(c * 0.8, g * h / dot(h, vec3(0.3, 0.6, 0.1)) * mix(0.70, 1.26, own), green); if (under) c = mix(c, vec3(dot(c, vec3(0.3, 0.6, 0.1))) * vec3(0.90, 1.06, 0.52), 0.35) * 1.12;
    c *= mix(0.72, 1.0, smoothstep(7.0, 26.0, distance(uCamPos, vPos)) * 0.6);      /* so light that the film ran out: in the sun every leaf before the eyes was the same flat lime, ribs and lean gone */
    /* from some steps off a tall one belongs to the same wood as all the rest: its muted green, and the round of its crown instead of the slope of single leaves,
       which left whole sprays black beside others in full light */
    float off_ = vBody.w * smoothstep(9.0, 38.0, distance(uCamPos, vPos)) * 0.6; { vec3 w_ = vec3(0.0385, 0.0500, 0.0262) * pow(clamp(dot(c, vec3(0.3, 0.6, 0.1)) / 0.07, 0.5, 1.6), 0.7) * 1.15; c = mix(c, w_, 0.78 * off_ * green); } N = normalize(mix(N, normalize(vBody.xyz), 0.62 * off_));
    s.albedo = c; s.thin = mix(0.0, mix(0.55, 0.30, off_), green); s.rough = under ? 0.88 : 0.72; s.ao = clamp(vAo * vAo * 1.12, mix(0.20, 0.16, off_), 1.0);      /* leaf over leaf: the heart of a spray is dark, near by and fifty steps off */ s.N = normalize(N + vec3(0.0, 0.06, 0.0)); sk_plateLive(s, vShade, 11, uTaps > 5.0, vMoved);
  } else {
    vec3 c = texture(uBeech, vec3(vUv, 2.0), -0.6).rgb; c *= c; if (dot(N, V) < 0.0) N = -N; float low = 1.0 - smoothstep(0.05, 0.9 + 0.8 * vOwn.x, vHigh); float g = dot(c, vec3(0.3, 0.6, 0.1));
    /* the skin of an old beech: pale crusts, dark runs where water comes down, a green breath on the side turned from the sun, dark wet foot */
    float high_ = 0.0, px_ = length(fwidth(vPos)); vec4 own_ = fract(vOwn.x * vec4(17.31, 43.17, 91.73, 7.7)); c *= K_barkSun;
    if (K_barkDrawn > 0.0) { c = mix(c, bs_skin(c, vPos, vPos.xy * 0.7 + vPos.zy * vec2(0.7, 0.4), N, vHigh, px_, own_, high_), K_barkDrawn); float wild_ = bn(vPos * 2.7) * 0.6 + bn(vPos * 9.0) * 0.4; c *= mix(vec3(1.0), vec3(0.74, 0.86, 0.48), 0.55 * smoothstep(0.46, 0.60, wild_ * 0.9 - N.z * 0.10) * (1.0 - smoothstep(1.0, 4.5, vHigh)));
      c = mix(c, dot(c, vec3(0.3, 0.6, 0.1)) * vec3(1.10, 1.0, 0.70), K_barkTone); c *= mix(vec3(1.0), mix(0.74, 1.24, own_.x) * mix(vec3(1.05, 1.0, 0.92), vec3(0.95, 1.0, 1.05), own_.y), K_barkOwn);
      c *= mix(vec3(1.0), vec3(0.50, 0.50, 0.46), K_barkWet * smoothstep(1.0, 0.12, vHigh / (0.25 + 1.1 * wild_))); N = normalize(mix(N, bs_bump(N, dp1, dp2, high_), 1.0 - smoothstep(0.02, 0.04, px_))); }
    else if (vOwn.z * 1.0 > 0.0) { float a1 = bn(vPos * vec3(2.3, 0.9, 2.3) + vOwn.x * 31.0), a2 = bn(vPos * vec3(7.0, 3.1, 7.0) + 5.0), run = bn(vPos * vec3(6.5, 0.35, 6.5) + 9.0), crust = smoothstep(0.60, 0.72, a1 * 0.55 + a2 * 0.45 + (bn(vPos * 38.0) - 0.5) * 0.25);
      c *= (0.62 + 0.62 * a1) * (1.0 - 0.42 * smoothstep(0.56, 0.80, run)); c = mix(c, vec3(0.155, 0.160, 0.140), crust * 0.45); float px = length(fwidth(vPos)), a3 = bn(vPos * vec3(23.0, 13.0, 23.0) + 17.0), soft_ = 1.0 - smoothstep(0.02, 0.07, px);
      /* the green breath comes in torn patches with bare skin between them, dark threads run down where rain goes, short dark lips where the skin has split: laid over it whole the green made a painted pole of every slim stem */
      c = mix(c, c * vec3(0.82, 0.92, 0.62), 0.55 * smoothstep(0.50, 0.66, a1 * 0.40 + a2 * 0.35 + mix(0.5, a3, soft_) * 0.25 + 0.16 * max(dot(N, vec3(-0.35, 0.0, -0.94)), 0.0)) * (1.0 - smoothstep(1.5, 5.0, vHigh)));
      c *= 1.0 - 0.30 * smoothstep(0.50, 0.36, a1 * 0.35 + a2 * 0.40 + mix(0.5, a3, soft_) * 0.25);
      { float thread_ = bn(vPos * vec3(17.0, 0.6, 17.0) + 57.0) * 0.6 + bn(vPos * vec3(37.0, 1.8, 37.0) + 5.0) * 0.4, lips_ = bn(vPos * vec3(12.0, 80.0, 12.0) + 83.0) * 0.7 + a3 * 0.3; c *= (1.0 - 0.45 * smoothstep(0.48, 0.66, thread_) * soft_) * (1.0 - 0.5 * smoothstep(0.64, 0.75, lips_) * (1.0 - smoothstep(0.004, 0.011, px))); }
      c.g = min(c.g, c.r * 0.97); c.b = min(c.b, c.r * 0.86); c *= mix(0.55, 1.0, smoothstep(0.0, 0.7, vHigh + 0.3 * (a1 - 0.5))); }
    s.albedo = c; s.thin = 0.0; s.rough = 0.86; s.ao = clamp(vAo * mix(0.62, 1.0, smoothstep(0.0, 0.35, vHigh)), 0.07, 1.0); s.N = N; sk_plateLive(s, 1.0, 12, uTaps > 5.0, vMoved);
  }
}`;
  const FS_CAST = `${CUT}
in vec2 vUv; in vec3 vPos; in float vHigh; flat in float vLeaf;
${SK.GLSL_GAPS}
void main(){ if (vLeaf > 0.5 && (gone(vUv, lod_(vUv), -0.5) || vHigh > 1.8 && sk_gapAt(vPos))) discard; }`;
  SK.module({
    name: 'beech', label: 'the undergrowth', order: 47,
    async build(ctx) {
      const { gl, engine } = ctx, G = SK.GROUND, land = SK.land; if (!G || !G.ready) return;
      const res = await fetch('assets/beech.bin'); if (!res.ok) { console.warn('assets/beech.bin is missing'); return; }
      const buf = await res.arrayBuffer(), len = new DataView(buf).getUint32(0, true), meta = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, len))), base = 4 + len, cut = new Float32Array(meta.cut);
      const open = (r) => createImageBitmap(new Blob([new Uint8Array(buf, base + r[0], r[1])], { type: 'image/webp' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }), K = gl.TEXTURE_2D_ARRAY, pics = await Promise.all(['leaf', 'leafn', 'bark'].map((n) => open(meta.pictures[n])));
      /* the skin of these beeches for every smooth stem in the woods */
      if (SK.scans && SK.scans.at.bark_skin) { const [a, b] = await Promise.all(['skinA', 'skinB'].map((n) => open(meta.pictures[n]))), l = SK.scans.at.bark_skin.layer; gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.activeTexture(gl.TEXTURE15);
        for (const [t, p] of [[SK.scans.A, a], [SK.scans.B, b]]) { gl.bindTexture(K, t); gl.texSubImage3D(K, 0, 0, 0, l, 1024, 1024, 1, gl.RGBA, gl.UNSIGNED_BYTE, p); gl.generateMipmap(K); p.close(); } }
      const tex = gl.createTexture(); gl.activeTexture(gl.TEXTURE15); gl.bindTexture(K, tex); gl.texStorage3D(K, 12, gl.RGBA8, 2048, 2048, 3); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); pics.forEach((p, i) => { gl.texSubImage3D(K, 0, 0, 0, i, 2048, 2048, 1, gl.RGBA, gl.UNSIGNED_BYTE, p); p.close(); }); gl.generateMipmap(K);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT]]) gl.texParameteri(K, k, v); const ext = gl.getExtension('EXT_texture_filter_anisotropic'); if (ext) gl.texParameterf(K, ext.TEXTURE_MAX_ANISOTROPY_EXT, 8); gl.bindTexture(K, null);
      const plants = meta.plants.map((m) => ({ m, big: m.height > 5, levels: m.levels.map((l) => {
        const vao = gl.createVertexArray(), inst = gl.createBuffer(); gl.bindVertexArray(vao); const vb = SK.glx.buffer(gl, new Uint8Array(buf, base + l.v[0], l.v[1]));
        const shape = () => { gl.bindBuffer(gl.ARRAY_BUFFER, vb); for (const [a, n, t, norm, o] of [[0, 4, gl.SHORT, true, 0], [1, 4, gl.BYTE, true, 8], [2, 2, gl.HALF_FLOAT, false, 12]]) { gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, n, t, norm, 16, o); } }, many = (b) => { gl.bindBuffer(gl.ARRAY_BUFFER, b); for (let i = 0; i < 2; i++) { gl.enableVertexAttribArray(5 + i); gl.vertexAttribPointer(5 + i, 4, gl.FLOAT, false, 32, i * 16); gl.vertexAttribDivisor(5 + i, 1); } };
        shape(); const ib = SK.glx.buffer(gl, new Uint32Array(buf.slice(base + l.i[0], base + l.i[0] + l.i[1])), gl.STATIC_DRAW, gl.ELEMENT_ARRAY_BUFFER); many(inst); gl.bindVertexArray(null);
        /* the same plants as the sun sees them: its own list, not the eye's, which leaves out all that is behind one's back */
        const sunVao = gl.createVertexArray(), sunInst = gl.createBuffer(); gl.bindVertexArray(sunVao); shape(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); many(sunInst); gl.bindVertexArray(null);
        return { vao, inst, count: l.n, n: 0, data: new Float32Array(STRIDE * 16), sun: { vao: sunVao, inst: sunInst, count: l.n, n: 0, data: new Float32Array(STRIDE * 16) } }; }) })), at = (n) => plants.findIndex((p) => p.m.name === n);
      const OLD = ['old32', 'old33', 'old32', 'old33'].map(at), TREES = ['tree8', 'tree9', 'tree8', 'tree15'].map(at), SAPS = ['sap3', 'sap2', 'sap2b', 'sap1', 'sap1', 'seed1'].map(at), SEEDS = ['seed1', 'seed0', 'seed0'].map(at);
      /* ---- where they stand ---- */
      const trunks = new Set(); for (const t of SK.trees.list) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) trunks.add((Math.floor(t.x / 0.6 + i) + 8192) * 16384 + Math.floor(t.z / 0.6 + j) + 8192);
      const near_ = (x, z, r) => { for (const t of SK.trees.list) if (Math.abs(t.x - x) < r && Math.abs(t.z - z) < r && SK.trees.lib.trees[t.v].height * t.s > 6) return true; return false; };
      /* the big stones keep their faces clear, as in 27-plants */
      const bare_ = (SK.ROCKS ? SK.ROCKS.list : []).filter((t) => !t.loose && t.ball > 0.66 && t.ball < 3.5), stonesIn = (ci, cj) => { const x = (ci + 0.5) * CELL, z = (cj + 0.5) * CELL; return bare_.filter((t) => Math.abs(t.x - x) < 7 && Math.abs(t.z - z) < 7); };
      const cells = new Map(), s = {}, lay = (ci, cj) => {
        const out = [], stones = stonesIn(ci, cj), stony = (x, z) => stones.some((t) => Math.hypot(t.x - x, t.z - z) < t.s * 0.75 + 1.5), rng = SK.rng((Math.imul(ci + 4096, 73856093) ^ Math.imul(cj + 4096, 19349663) ^ 424243) >>> 0), n = 4, pace = CELL / n;
        for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) {
          const x = ci * CELL + (a + rng() * 1.3 - 0.15) * pace, z = cj * CELL + (b + rng() * 1.3 - 0.15) * pace, u = rng(), which = rng(), size = rng(), yaw = rng() * TAU, rank = rng(), tone = rng(); if (Math.abs(x) > 600 || Math.abs(z) > 600) continue; const f = land.forest(x, z); if (f.k < 0.25 || trunks.has((Math.floor(x / 0.6) + 8192) * 16384 + Math.floor(z / 0.6) + 8192)) continue;
          G.sample(x, z, s); if (s.edge < 0.55 || s.soil > 0.5 || s.worn > 0.4 || s.water < 0.3 || s.rocky > 0.6) continue;
          const wide = SK.noise2(x / 14 + 61, z / 14, 907), mid = SK.noise2(x / 5 + 5, z / 5, 909), drift = SK.smooth(0.44, 0.60, wide * 0.62 + mid * 0.38), kind = f.kind === 'spruce' ? 0.35 : f.kind === 'pine' ? 0.4 : f.kind === 'birch' ? 0.6 : 1, fringe = 1 - SK.smooth(0.55, 0.9, f.k);
          const old = f.k > 0.5 && s.edge > 1.2 && u < 0.011 * kind && !near_(x, z, 2.6); if (old) { out.push(x, G.height(x, z) - 0.12, z, yaw, 0.66 + 0.24 * size, rank, tone, OLD[Math.floor(which * OLD.length)]); continue; }
          const tree = 0.014 * kind * (0.5 + drift), life = SK.lifeAt ? SK.lifeAt(x, z) : 1, sap = tree + kind * (0.02 + 0.27 * drift + 0.06 * fringe) * (0.16 + 0.84 * life), seed = sap + kind * (0.06 + 0.24 * SK.smooth(0.3, 0.55, mid)) * (0.12 + 0.88 * life); if (u >= seed || (u < tree && s.edge < 1.4)) continue;
          if (u >= tree && stony(x, z)) continue; const L = u < tree ? TREES : u < sap ? SAPS : SEEDS; out.push(x, G.height(x, z) - 0.03, z, yaw, (u < tree ? 0.8 + 0.45 * size : 0.72 + 0.62 * size), rank, tone, L[Math.min(L.length - 1, Math.floor(which * L.length))]);
        }
        const all = new Float32Array(out); all.old = false; for (let q = 7; q < out.length; q += STRIDE) if (out[q] < 3) all.old = true; return all;
      };
      const push = (l, d, q, share) => { if ((l.n + 1) * STRIDE > l.data.length) { const b = new Float32Array(l.data.length * 2); b.set(l.data); l.data = b; } const o = l.n++ * STRIDE; for (let i = 0; i < 7; i++) l.data[o + i] = d[q + i]; l.data[o + 7] = share; };
      const FAR = 92, RING = 126; let last = null;
      /* The sun's list: every plant within the reach of this map, whatever the eye looks at, each at the level the eye would give it from where it stands.
         It was the eye's list, and a pole behind one's back cast its shade only while one looked its way: in one map it stood, in the next it was gone */
      const sunKeys = ['', '', ''];
      const six = SK.m4.sixPlanes(), sunSix = SK.m4.sixPlanes();
      const gatherSun = (frame, vp, index) => {
        const cam = frame.camPos, key = [vp[12], vp[13], vp[14]].map((v) => v.toFixed(3)).join() + Math.round(cam[0] / 0.5) + ',' + Math.round(cam[2] / 0.5); if (key === sunKeys[index]) return; sunKeys[index] = key;
        const planes = SK.m4.frustum(vp, sunSix), R = Math.ceil(RING / CELL), ci = Math.floor(cam[0] / CELL), cj = Math.floor(cam[2] / CELL); for (const p of plants) for (const l of p.levels) l.sun.n = 0;
        for (let j = cj - R; j <= cj + R; j++) for (let i = ci - R; i <= ci + R; i++) {
          const x = i * CELL, z = j * CELL, flat = Math.hypot(Math.max(x - cam[0], 0, cam[0] - x - CELL), Math.max(z - cam[2], 0, cam[2] - z - CELL)); if (flat > RING || Math.abs(x) > 600 || Math.abs(z) > 600) continue; const k = (i + 512) * 1024 + j + 512; let c = cells.get(k); if (!c) cells.set(k, (c = lay(i, j))); if (!c.length) continue;
          const y = c[1]; if (!SK.m4.visibleBox(planes, x - 4, y - 3, z - 4, x + CELL + 4, y + (c.old ? 46 : 18), z + CELL + 4)) continue;
          for (let q = 0; q < c.length; q += STRIDE) { const p = plants[c[q + 7]], d = Math.hypot(c[q] - cam[0], c[q + 1] + (p.big ? 3 : 0.6) - cam[1], c[q + 2] - cam[2]), rk = c[q + 5], old = p.m.height > 20, end = (old ? FAR * 1.35 : p.big ? FAR : p.m.height > 1.3 ? 74 : 40) * (0.72 + 0.28 * rk); if (d >= end) continue;
            const e0 = (old ? 24 : p.big ? 24 : p.m.height > 1.3 ? 14 : 6) * (0.9 + 0.2 * rk), e1 = (old ? 66 : p.big ? 54 : p.m.height > 1.3 ? 36 : 18) * (0.9 + 0.2 * rk), L = p.levels, lv = Math.max(index > 1 ? 1 : 0, d < e0 ? 0 : d < e1 ? 1 : 2);
            push(L[lv].sun, c, q, 1); }
        }
        for (const p of plants) for (const l of p.levels) if (l.sun.n) { gl.bindBuffer(gl.ARRAY_BUFFER, l.sun.inst); gl.bufferData(gl.ARRAY_BUFFER, l.sun.data.subarray(0, l.sun.n * STRIDE), gl.DYNAMIC_DRAW); }
      };
      const gather = (frame) => {
        const cam = frame.camPos, planes = SK.m4.frustum(frame.viewProj, six), R = Math.ceil(RING / CELL), ci = Math.floor(cam[0] / CELL), cj = Math.floor(cam[2] / CELL); for (const p of plants) for (const l of p.levels) l.n = 0;
        for (let j = cj - R; j <= cj + R; j++) for (let i = ci - R; i <= ci + R; i++) {
          const x = i * CELL, z = j * CELL, flat = Math.hypot(Math.max(x - cam[0], 0, cam[0] - x - CELL), Math.max(z - cam[2], 0, cam[2] - z - CELL)); if (flat > RING || Math.abs(x) > 600 || Math.abs(z) > 600) continue; const key = (i + 512) * 1024 + j + 512; let c = cells.get(key); if (!c) cells.set(key, (c = lay(i, j))); if (!c.length) continue;
          const y = c[1], pad = (c.old ? 12 : 4) + flat * 0.04; if (flat > 14 && !(flat < 44 && c.old) && !SK.m4.visibleBox(planes, x - pad, y - 3, z - pad, x + CELL + pad, y + (c.old ? 46 : 18), z + CELL + pad)) continue;
          for (let q = 0; q < c.length; q += STRIDE) { const p = plants[c[q + 7]], d = Math.hypot(c[q] - cam[0], c[q + 1] + (p.big ? 3 : 0.6) - cam[1], c[q + 2] - cam[2]), r = c[q + 5], old = p.m.height > 20, end = (old ? FAR * 1.35 : p.big ? FAR : p.m.height > 1.3 ? 74 : 40) * (0.72 + 0.28 * r); if (d >= end) continue;
            const ease = 1 - SK.smooth(end * 0.86, end, d), e0 = (old ? 24 : p.big ? 24 : p.m.height > 1.3 ? 14 : 6) * (0.9 + 0.2 * r), e1 = (old ? 66 : p.big ? 54 : p.m.height > 1.3 ? 36 : 18) * (0.9 + 0.2 * r), f0 = SK.smooth(e0 * 0.93, e0 * 1.07, d), f1 = SK.smooth(e1 * 0.92, e1 * 1.08, d), L = p.levels;
            if (f0 < 0.98) push(L[0], c, q, f0 > 0.02 ? 1 - f0 : 1); if (f0 > 0.02 && f1 < 0.98) push(L[1], c, q, f0 < 0.98 ? -f0 : f1 > 0.02 ? 1 - f1 : 1); if (f1 > 0.02) push(L[2], c, q, f1 < 0.98 ? -f1 : ease > 0.98 ? 1 : ease); }
        }
        for (const p of plants) for (const l of p.levels) if (l.n) { gl.bindBuffer(gl.ARRAY_BUFFER, l.inst); gl.bufferData(gl.ARRAY_BUFFER, l.data.subarray(0, l.n * STRIDE), gl.DYNAMIC_DRAW); }
      };
      const program = new SK.Program(gl, VS(G, false), FS, 'beech'), cast = new SK.Program(gl, VS(G, true), FS_CAST, 'beech-shadow'), bind = (p) => { gl.activeTexture(gl.TEXTURE15); gl.bindTexture(K, tex); p.set('uBeech', 15).set('uCut', cut); }, free = () => { gl.activeTexture(gl.TEXTURE15); gl.bindTexture(K, null); };
      const each = (p, levels, clock, sun) => { for (const k of plants) { let set = false; for (const i of levels) { const l = sun ? k.levels[i].sun : k.levels[i]; if (!l.n) continue; if (!set) { p.set('uSize', [k.m.size * 32767 / 32000, k.m.height]); set = true; } if (clock) p.set('uTaps', i > 1 ? 1 : 6); gl.bindVertexArray(l.vao); gl.drawElementsInstanced(gl.TRIANGLES, l.count, gl.UNSIGNED_INT, 0, l.n); if (clock) { engine.stats.drawCalls++; engine.stats.triangles += l.count / 3 * l.n; } } } gl.bindVertexArray(null); };
      SK.BEECH = { plants };
      engine.addCustom({
        name: 'beech', plates: true, castShadow: true, sways: true,
        draw(frame) {
          const cam = frame.camPos, vp = frame.viewProj, now = [cam[0], cam[1], cam[2], vp[3], vp[7], vp[11]]; if (!last || Math.hypot(now[0] - last[0], now[1] - last[1], now[2] - last[2]) > 0.3 || Math.hypot(now[3] - last[3], now[4] - last[4], now[5] - last[5]) > 0.025) { gather(frame); last = now; }
          if (!plants.some((p) => p.levels.some((l) => l.n))) return; program.use(); engine.bindFrame(program); G.bind(gl, program, true); bind(program); gl.disable(gl.CULL_FACE); each(program, [0, 1, 2], true); free(); G.unbind(gl);
        },
        drawShadow(frame, vp, index) { if (index > 2) return; cast.use(); engine.bindFrame(cast); G.bind(gl, cast, true); cast.set('uViewProj', vp); bind(cast); engine.lighting.gaps(cast, frame.sky.sunDir); gl.disable(gl.CULL_FACE); gatherSun(frame, vp, index); each(cast, [0, 1, 2], false, true); free(); G.unbind(gl); },
      });
      const mine = engine.customs.pop(); engine.customs.splice(1, 0, mine);
    },
  });
})();
