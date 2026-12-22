/* The male fern of Central Europe's woods: a shuttlecock of arching fronds, each twice divided - some
   fifty leaflets on a scaly stalk, every leaflet again cut into a dozen pairs of small toothed lobes.
   Nothing is loaded: one frond is drawn at start by a shader, two metres of it in four thousand lines'
   worth of detail (colour and cover in one sheet, slope, hollow and thinness in another), and laid on a
   bent strip. A plant is nine to thirteen such strips; the place, size and age of each come from the same
   ground maps the other plants read. */
(() => {
  'use strict';
  const SK = window.SK, CELL = 4, TAU = Math.PI * 2, W = 1024, H = 2048, SHEETS = 2, STRIDE = 8;

  /* ---------- the frond, drawn once ---------- */
  const VS_DRAW = `out vec2 vAt; void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); vAt = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
  const FS_DRAW = `
in vec2 vAt; uniform float uSheet;
layout(location = 0) out vec4 c0; layout(location = 1) out vec4 c1;
const float HW = 0.19;      /* half the frond's breadth, its length being one */
float h1(float n){ return fract(sin(n * 91.345 + uSheet * 17.1) * 47453.5453); }
float n1(vec2 p){ vec2 i = floor(p), f = p - i; f = f * f * (3.0 - 2.0 * f); vec4 h = fract(sin(vec4(dot(i, vec2(127.1, 311.7)), dot(i + vec2(1, 0), vec2(127.1, 311.7)), dot(i + vec2(0, 1), vec2(127.1, 311.7)), dot(i + 1.0, vec2(127.1, 311.7)))) * 43758.5453); return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y); }
/* how far the leaflets reach at a height: short near the foot, longest two fifths up, a long fine tip */
float reach(float y){ float t = clamp((y - 0.13) / 0.87, 0.0, 1.0); return HW * 0.97 * pow(smoothstep(-0.22, 0.34, t), 0.8) * pow(1.0 - t, 0.72) * 1.28; }
const float N = 25.0;
float rank(float y){ float t = clamp((y - 0.125) / 0.875, 0.0, 1.0); return (1.0 - pow(1.0 - t, 1.0 / 1.32)) * N; }
float seat(float r){ return 0.125 + 0.875 * (1.0 - pow(1.0 - clamp(r / N, 0.0, 1.0), 1.32)); }
/* x: cover, y: height of the skin, z: tone from lobe to lobe, w: how much rib */
vec4 frond(vec2 p){
  vec4 best = vec4(0.0); float sd = p.x < 0.0 ? -1.0 : 1.0, x = abs(p.x), off = p.x < 0.0 ? 0.5 : 0.0;
  float stalk = mix(0.0062, 0.0012, smoothstep(0.0, 0.95, p.y)); if (x < stalk && p.y < 0.985) best = vec4(1.0, 1.0 + 0.5 * sqrt(1.0 - (x / stalk) * (x / stalk)), 0.5, 1.0);
  float slant = 0.27, r0 = rank(p.y - x * slant) - off;
  for (float k = -1.0; k <= 1.0; k += 1.0) {
    float i = floor(r0 + 0.5) + k; if (i < 0.0 || i > N - 1.0) continue;
    float y0 = seat(i + off), y1 = seat(i + off + 1.0), gap = y1 - y0, id = i * 2.0 + (sd > 0.0 ? 1.0 : 0.0), L = reach(y0) * (0.93 + 0.12 * h1(id));
    if (L < 0.004) continue;
    /* along the leaflet, which leans to the tip and bends a little more as it goes */
    float s = x / (L * 0.965), lean = slant * (0.85 + 0.3 * h1(id + 40.0)); float v = p.y - y0 - x * lean - 0.16 * x * x / L * 0.35;
    if (s > 1.02) continue;
    float w = min(gap * 0.40, L * 0.16) * pow(max(1.0 - pow(s, 1.7), 0.0), 0.60) * mix(0.82, 1.0, smoothstep(0.0, 0.12, s)); if (w < 0.0004 || abs(v) > w * 1.15) continue;
    /* its lobes */
    float M = floor(clamp(L / (gap * 0.40), 5.0, 15.0)), half_ = v > 0.0 ? 0.5 : 0.0, av = abs(v), u = s * M * mix(0.82, 1.0, s) - av / (L / M) * 0.36 + half_; float j = floor(u), f = fract(u) - 0.5;
    float own = h1(id * 31.0 + j * 2.0 + half_), q = av / (w * (0.92 + 0.14 * own)); 
    float body = 0.485 * pow(max(1.0 - pow(q, 3.4), 0.0), 0.5) * (1.0 + 0.09 * sin(q * 19.0 + own * 6.0)), join = smoothstep(0.34, 0.12, q) * 0.5;
    float d = (max(body, join) - abs(f)) * (L / M);      /* metres inside the edge */
    float rib = max(0.0012 * (1.0 - s) + 0.00035 - av, 0.0), cover = max(smoothstep(-0.00022, 0.00022, d), smoothstep(0.0, 0.0002, rib));
    if (q > 1.0 && rib <= 0.0) cover = 0.0;
    if (cover <= best.x * 0.98) continue;
    /* each lobe is a little cushion with a groove down its middle and veins running out of it */
    float round_ = sqrt(clamp(d / (0.5 * L / M), 0.0, 1.0)), groove = exp(-f * f * 190.0) * (1.0 - smoothstep(0.75, 1.0, q)), vein = 0.5 + 0.5 * cos((q * 7.0 - abs(f) * 5.0) * 6.28318);
    float hgt = round_ * 0.9 - groove * 0.38 - vein * 0.10 * round_ + (rib > 0.0 ? 0.35 : 0.0) + 0.15 * k * 0.0;
    best = vec4(cover, hgt, own, rib > 0.0 ? 0.85 : groove * 0.5);
  }
  return best;
}
void main(){
  vec2 px = vec2(2.0 * HW / ${W}.0, 1.0 / ${H}.0), p = vec2((vAt.x * 2.0 - 1.0) * HW, vAt.y); vec4 sum = vec4(0.0); float cov = 0.0;
  for (int j = 0; j < 3; j++) for (int i = 0; i < 3; i++) { vec4 f = frond(p + (vec2(float(i), float(j)) - 1.0) / 3.0 * px); sum += vec4(1.0, f.yzw) * f.x; cov += f.x; }
  cov /= 9.0; vec3 m = sum.yzw / max(sum.x, 1e-3); vec2 e = px * 1.4;
  vec4 a = frond(p + vec2(e.x, 0.0)), b = frond(p - vec2(e.x, 0.0)), c = frond(p + vec2(0.0, e.y)), d = frond(p - vec2(0.0, e.y));
  vec2 g = vec2((a.x > 0.5 ? a.y : m.x) - (b.x > 0.5 ? b.y : m.x), (c.x > 0.5 ? c.y : m.x) - (d.x > 0.5 ? d.y : m.x)); vec3 n = normalize(vec3(-g * 1.5, 1.0));
  /* colour: deep green, every lobe a shade of its own, pale ribs, the stalk brown and scaly at its foot; the
     second sheet is an older frond, yellowed at the rims and eaten here and there */
  float blot = n1(p * 42.0 + uSheet * 9.0), fine = n1(p * 900.0); vec3 col = mix(vec3(0.030, 0.062, 0.014), vec3(0.056, 0.096, 0.021), m.y * 0.65 + blot * 0.35) * (0.84 + 0.32 * fine);
  col = mix(col, vec3(0.105, 0.135, 0.044), m.z * 0.55); col *= 0.72 + 0.36 * clamp(m.x, 0.0, 1.0);
  float foot = 1.0 - smoothstep(0.03, 0.3, p.y); if (abs(p.x) < 0.007 && m.z > 0.95) col = mix(vec3(0.10, 0.115, 0.04), vec3(0.085, 0.048, 0.02) * (0.6 + 0.8 * fine), foot);
  if (uSheet > 0.5) { float ail = smoothstep(0.50, 0.78, blot * 0.7 + 0.35 * abs(p.x) / HW * n1(p * 15.0 + 3.0) + 0.12 * m.y); col = mix(col, mix(vec3(0.13, 0.115, 0.025), vec3(0.11, 0.055, 0.018), smoothstep(0.4, 0.9, ail)), ail * 0.8); if (n1(p * 60.0 + 21.0) > 0.86 && m.z < 0.6) cov *= 0.0; }
  c0 = vec4(sqrt(col), cov); c1 = vec4(n.xy * 0.5 + 0.5, clamp(m.x * 0.7 + 0.2, 0.0, 1.0), mix(0.95, 0.35, m.z));
  if (cov < 0.02) { c0.rgb = sqrt(vec3(0.044, 0.08, 0.018)); c1 = vec4(0.5, 0.5, 0.7, 0.9); }
}`;

  /* ---------- the plant ---------- */
  const VS = (G, cast) => `
layout(location = 0) in vec4 aAt;                       /* across -1..1, along 0..1, which frond, how many there are */
layout(location = 5) in vec4 iA; layout(location = 6) in vec4 iB;      /* foot and turn | length of a frond, rank, tone, share */
uniform mat4 uViewProj; uniform vec3 uCamPos; uniform float uTime; uniform vec3 uWind;
${cast ? '' : SK.GLSL_MOVED_VS}
#define G_BASE
${G.GLSL}
vec2 sk_share(float w){ return w >= 0.0 ? vec2(0.0, w >= 0.999 ? 2.0 : w) : vec2(1.0 + w, 2.0); }
out vec3 vPos; out vec3 vAlong; out vec3 vAcross; out vec3 vUp_; out vec2 vUv; out float vAo; flat out vec4 vOwn; flat out vec2 vFade;
float r1(float n){ return fract(sin(n * 78.233 + iB.y * 431.7) * 43758.5453); }
void main(){
  float id = aAt.z, many = aAt.w, s = aAt.y, a = r1(id), b = r1(id + 21.0), c = r1(id + 47.0), d = r1(id + 83.0);
  float stay = step(id, floor(many * (0.68 + 0.32 * fract(iB.y * 7.7))) - 0.5);      /* some plants have fewer */
  /* the young stand upright in the middle, the old lie out over the ground, the oldest are brown and flat */
  float age = fract(id * 0.381966 + iB.y * 3.1), gone_ = step(fract(iB.z * 17.3 + iB.y * 3.7), 0.08), dead = max(step(mix(0.93, 0.80, step(0.6, fract(iB.y * 9.1))), age) * step(0.35, fract(iB.y * 5.3)), gone_ * step(0.25, age)), yaw = iA.w + id * 2.39996 + (a - 0.5) * 0.5, L = iB.x * mix(1.04, 0.74, abs(age - 0.45) * 1.6) * (0.86 + 0.26 * b) * stay;
  float t0 = mix(0.10, 0.62, age) + (c - 0.5) * 0.16, t1 = mix(1.15, 1.95, age) + (d - 0.5) * 0.4; if (dead > 0.5) { t0 = 1.35; t1 = 1.72; }
  vec3 fwd = vec3(cos(yaw), 0.0, sin(yaw)), side = vec3(-fwd.z, 0.0, fwd.x), at = vec3(0.0), T = vec3(0.0, 1.0, 0.0); const int K = 5;
  /* step by step along the curve */
  for (int i = 0; i < K; i++) { float u = s * (float(i) + 0.5) / float(K), th = mix(t0, t1, pow(u, 1.25)); at += (fwd * sin(th) + vec3(0.0, cos(th), 0.0)) * (s / float(K)); }
  { float th = mix(t0, t1, pow(s, 1.25)); T = fwd * sin(th) + vec3(0.0, cos(th), 0.0); }
  float roll = (a - 0.5) * 0.7 * s + (d - 0.5) * 0.35; side = normalize(side * cos(roll) + cross(T, side) * sin(roll)); vec3 up = normalize(cross(side, T)); if (dead < 0.5 && up.y < 0.0 && s < 0.2) up = up;
  up = cross(T, side); if (dot(up, vec3(0.0, 1.0, 0.0) - fwd * 0.4) < 0.0) up = -up;
  /* leaflets rise from the stalk in a shallow trough and hang again at their tips */
  float x = aAt.x, w = 0.19 * L, dish = 0.30 * abs(x) - 0.52 * x * x + (dead > 0.5 ? 0.25 * sin(s * 19.0 + a * 9.0) * x : 0.07 * sin(s * 13.0 + a * 20.0 + x * 2.0) * abs(x)), dd = 0.30 * sign(x) - 1.04 * x;
  vec3 p = at * L + side * (x * w) + up * (dish * w);
  /* the wind: the whole frond nods, its end most */
  float gust = g_gust(iA.xz, uTime), k_ = s * s * L, sw = (gust * 0.10 + 0.022 * (0.5 + gust) * sin(uTime * (1.7 + a) + id * 2.0 + iB.y * 40.0)) * uWind.z * k_ * (1.0 - dead); vec2 wd = normalize(uWind.xy + 1e-4); p.xz += wd * sw; p.y -= abs(sw) * 0.35; 
  vec3 foot = iA.xyz; vec2 gs; float g = g_height(foot.xz + p.xz, gs); vec3 P = foot + p; P.y = max(P.y, g + 0.012 + 0.03 * a * s);      /* it lies on the ground, not in it */
  vPos = P; vAlong = T; vAcross = normalize(side + up * dd * 0.6); vUp_ = up; vUv = vec2(x * 0.5 + 0.5, s); vOwn = vec4(a, dead, iB.z, age);
  vAo = mix(0.16, 1.0, smoothstep(0.08, 0.85, s * 0.75 + 0.35 * clamp(p.y / max(iB.x, 0.1), 0.0, 1.0) - 0.22 * age)); vFade = sk_share(iB.w);
  ${cast ? '' : `{ float back = uTime - uStep, g2 = g_gust(iA.xz, back), s2 = (g2 * 0.10 + 0.022 * (0.5 + g2) * sin(back * (1.7 + a) + id * 2.0 + iB.y * 40.0)) * uWind.z * k_ * (1.0 - dead); vec3 was = P; was.xz += wd * (s2 - sw); sk_moved(P, was); }`}
  gl_Position = stay < 0.5 ? vec4(0.0, 0.0, 2.0, 1.0) : uViewProj * vec4(P, 1.0);
}`;
  const FS = (G) => `
${SK.GLSL_FRAME}
in vec3 vMoved;
${SK.GLSL_PLATES_LIVE}
uniform mediump sampler2DArray uFrondC, uFrondN; uniform float uTaps;
in vec3 vPos; in vec3 vAlong; in vec3 vAcross; in vec3 vUp_; in vec2 vUv; in float vAo; flat in vec4 vOwn; flat in vec2 vFade;
${SK.GLSL_SHARE}
void main(){
  if (sk_notMine(vFade)) discard;
  vec3 at = vec3(vUv, vOwn.w > 0.72 || vOwn.x > 0.86 ? 1.0 : 0.0); vec2 q = vUv * vec2(${W}.0, ${H}.0); float lod = max(0.0, 0.5 * log2(max(dot(dFdx(q), dFdx(q)), dot(dFdy(q), dFdy(q)))));
  vec4 t = texture(uFrondC, at, -1.15); if (t.a * (1.0 + 0.07 * lod) < mix(0.46, 0.56, smoothstep(1.0, 3.5, lod))) discard;      /* seen small its cover is averaged away: give it back */
  vec4 m = texture(uFrondN, at, -0.8); t.rgb *= mix(1.0, clamp(dot(t.rgb, vec3(0.33)) / max(dot(textureLod(uFrondC, at, lod + 3.0).rgb, vec3(0.33)), 1e-3), 0.6, 1.5), 0.6 * smoothstep(1.0, 3.0, lod)); vec3 V = normalize(uCamPos - vPos), B = normalize(vAcross), A = normalize(vAlong), U = normalize(cross(B, A)); if (dot(U, vUp_) < 0.0) U = -U;
  bool under = dot(U, V) < 0.0; vec2 n_ = (m.rg * 2.0 - 1.0) * mix(1.0, 0.45, smoothstep(0.5, 3.0, lod)); if (n_.x + n_.y < -1.98) n_ = vec2(0.0);
  vec3 N = normalize(B * n_.x * 1.1 + A * n_.y * 1.1 + U), Ng = U; if (under) { N = -N; Ng = -Ng; }
  vec3 c = t.rgb * t.rgb; float g = dot(c, vec3(0.3, 0.6, 0.1));
  c *= mix(vec3(0.84, 0.95, 1.0), vec3(1.22, 1.08, 0.80), vOwn.z) * (0.88 + 0.26 * vOwn.x);      /* from plant to plant, from frond to frond */
  c = mix(c, c * vec3(1.18, 1.12, 0.9), smoothstep(0.55, 1.0, vUv.y) * 0.6);                       /* the tips are the youngest */
  if (under) c = mix(c, vec3(g) * vec3(0.95, 1.12, 0.62), 0.35) * 1.18;                            /* paler, duller below */
  if (vOwn.y > 0.5) c = vec3(g * 2.0 + 0.02) * vec3(0.98, 0.60, 0.33) * (0.7 + 0.5 * vOwn.x);      /* last year's */
  /* a fern is a light yellow green, and every plant its own: one fresh, one going to bronze */
  if (vOwn.y < 0.5) { float l_ = dot(c, vec3(0.3, 0.6, 0.1)), o_ = fract(vOwn.x * 7.31 + floor(vOwn.w * 13.0) * 0.37); c = mix(c, l_ * (o_ < 0.3 ? vec3(0.70, 1.13, 0.34) : o_ < 0.62 ? vec3(0.76, 1.12, 0.30) : o_ < 0.93 ? vec3(0.82, 1.10, 0.28) : vec3(1.36, 0.94, 0.56)), 0.70) * 0.90; }
  SKSurface s; s.P = vPos; s.albedo = c; s.metal = 0.0; s.rough = vOwn.y > 0.5 ? 0.9 : under ? 0.92 : mix(0.66, 0.9, smoothstep(0.5, 3.0, lod)); s.thin = vOwn.y > 0.5 ? 0.12 : 0.24 * m.a; s.ao = clamp(vAo * mix(0.62, 1.05, m.b), 0.07, 1.0);
  if (s.thin > 0.0 && N.y < 0.0) N.y *= -0.4; s.N = normalize(mix(N, vec3(0.0, 1.0, 0.0), 0.28)); s.Ng = vec3(0.0, 1.0, 0.0);
  sk_plateLive(s, 1.0, uTaps > 2.0 ? 10 : 14, uTaps > 5.0, vMoved);
}`;
  const FS_CAST = `uniform mediump sampler2DArray uFrondC; in vec2 vUv; flat in vec4 vOwn; void main(){ if (texture(uFrondC, vec3(vUv, 0.0)).a < 0.42) discard; }`;

  SK.module({
    name: 'fern', label: 'the ferns', order: 47,
    build(ctx) {
      const { gl, engine } = ctx, G = SK.GROUND, land = SK.land; if (!G || !G.ready) return;
      /* ---- draw the sheets ---- */
      const make = () => SK.glx.texture(gl, { target: gl.TEXTURE_2D_ARRAY, internal: gl.RGBA8, width: W, height: H, depth: SHEETS, filter: gl.LINEAR }), C = make(), N = make();
      { const p = new SK.Program(gl, VS_DRAW, FS_DRAW, 'fern-sheet'), fb = gl.createFramebuffer(), vao = gl.createVertexArray(), was = gl.getParameter(gl.FRAMEBUFFER_BINDING); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.bindVertexArray(vao); p.use(); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.viewport(0, 0, W, H); gl.colorMask(true, true, true, true);
        for (let i = 0; i < SHEETS; i++) { gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, C, 0, i); gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, N, 0, i); gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]); p.set('uSheet', i); gl.drawArrays(gl.TRIANGLES, 0, 3); }
        gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, was); gl.deleteFramebuffer(fb); gl.enable(gl.DEPTH_TEST); const ext = gl.getExtension('EXT_texture_filter_anisotropic');
        for (const t of [C, N]) { gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); if (ext) gl.texParameterf(gl.TEXTURE_2D_ARRAY, ext.TEXTURE_MAX_ANISOTROPY_EXT, 8); } gl.bindTexture(gl.TEXTURE_2D_ARRAY, null); }

      /* ---- where they stand: drifts in the shade, single ones between, always the same ---- */
      const cells = new Map(), s = {};
      const lay = (ci, cj) => {
        const out = [], rng = SK.rng((Math.imul(ci + 4096, 73856093) ^ Math.imul(cj + 4096, 19349663) ^ 777767) >>> 0), n = 6, pace = CELL / n;
        for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) {
          const x = ci * CELL + (a + rng() * 1.5 - 0.25) * pace, z = cj * CELL + (b + rng() * 1.5 - 0.25) * pace, u = rng(), size = rng(), yaw = rng() * TAU, rank = rng(), tone = rng(); if (Math.abs(x) > 600 || Math.abs(z) > 600) continue;
          G.sample(x, z, s); if (s.rim < 0.07 || s.soil > 0.4 || s.worn > 0.4 || s.water < 0.1) continue; const wood = land.forest(x, z).k, wide = SK.noise2(x / 9 + 21, z / 9, 107), fine = SK.noise2(x / 2.2 + 5, z / 2.2, 109), drift = SK.smooth(0.40, 0.58, wide * 0.72 + fine * 0.28);
          /* in a wood they keep to their hollows (02c-woodplaces), thick in the middle, and only a straggler stands elsewhere */
          let want = 0, stray = false; if (wood > 0.2) { if (s.edge > 0.5) { const W = SK.woodPlace(x, z, land.forest(x, z), s.water); stray = W.fern < 0.35; want = (1.15 * W.fern * W.fern * SK.smooth(0.25, 0.75, drift) + (fine > 0.6 ? 0.035 * W.moss + 0.03 * W.herb : 0)) * (0.16 + 0.84 * W.life) * W.much; } } else if (s.edge > 0.6 && ((s.rim < 0.9 && fine > 0.62) || (s.water < 0.7 && fine > 0.66))) want = 0.35;
          if (u >= want) continue;
          const big = (0.52 + 0.62 * size * (0.45 + 0.55 * drift)) * (s.edge < 0.9 ? 0.75 : 1) * (stray ? 1.35 : wood > 0.2 ? 1.12 : 1); out.push(x, G.height(x, z) - 0.02, z, yaw, big, rank, tone, 0);
        }
        return new Float32Array(out);
      };
      /* ---- strips: near, middling, far ---- */
      const makeLevels = () => [[13, 12, 4], [11, 6, 2], [8, 3, 2]].map(([many, rows, cols]) => { const v = [], ix = []; for (let f = 0; f < many; f++) { const o = v.length / 4; for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) v.push(c / cols * 2 - 1, r / rows, f, many); for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const a = o + r * (cols + 1) + c, b = a + cols + 1; ix.push(a, a + 1, b, b, a + 1, b + 1); } }
        const vao = gl.createVertexArray(), buf = gl.createBuffer(); gl.bindVertexArray(vao); SK.glx.buffer(gl, new Float32Array(v)); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0); SK.glx.buffer(gl, new Uint16Array(ix), gl.STATIC_DRAW, gl.ELEMENT_ARRAY_BUFFER);
        gl.bindBuffer(gl.ARRAY_BUFFER, buf); for (let i = 0; i < 2; i++) { gl.enableVertexAttribArray(5 + i); gl.vertexAttribPointer(5 + i, 4, gl.FLOAT, false, 32, i * 16); gl.vertexAttribDivisor(5 + i, 1); } gl.bindVertexArray(null); return { vao, buf, count: ix.length, n: 0, data: new Float32Array(STRIDE * 256) }; });
      /* the eye's lists, and one set for each of the sun's maps and the sky's eye (slot 3): a fern just out of the picture still throws its shadow into it */
      const LEVELS = makeLevels(), SUN = [0, 1, 2, 3].map(() => ({ levels: makeLevels(), sun: [0, 0, 0], cam: [1e9, 0, 0] }));
      const push = (l, d, q, share) => { if ((l.n + 1) * STRIDE > l.data.length) { const b = new Float32Array(l.data.length * 2); b.set(l.data); l.data = b; } const o = l.n++ * STRIDE; for (let i = 0; i < 7; i++) l.data[o + i] = d[q + i]; l.data[o + 7] = share; };
      const FAR = 78, NEAR = 5.5, MID = 18, six = SK.m4.sixPlanes(); let last = null;
      /* levels: whose lists are filled; sunny: culled by a map's box alone, every cell (the eye's list lets the nearest cells through unasked) */
      const gather = (frame, vp = frame.viewProj, levels = LEVELS, sunny = false) => {
        const cam = frame.camPos, planes = SK.m4.frustum(vp, six), R = Math.ceil(FAR / CELL), ci = Math.floor(cam[0] / CELL), cj = Math.floor(cam[2] / CELL); for (const l of levels) l.n = 0;
        for (let j = cj - R; j <= cj + R; j++) for (let i = ci - R; i <= ci + R; i++) {
          const x = i * CELL, z = j * CELL, flat = Math.hypot(Math.max(x - cam[0], 0, cam[0] - x - CELL), Math.max(z - cam[2], 0, cam[2] - z - CELL)); if (flat > FAR || Math.abs(x) > 600 || Math.abs(z) > 600) continue; const y = G.height(x + 2, z + 2), pad = 1.8 + flat * 0.05;
          if ((sunny || flat > 9) && !SK.m4.visibleBox(planes, x - pad, y - 4, z - pad, x + CELL + pad, y + 5, z + CELL + pad)) continue; const key = (i + 512) * 1024 + j + 512; let c = cells.get(key); if (!c) cells.set(key, (c = lay(i, j)));
          for (let q = 0; q < c.length; q += STRIDE) { const d = Math.hypot(c[q] - cam[0], c[q + 1] - cam[1], c[q + 2] - cam[2]), end = FAR * (0.62 + 0.38 * c[q + 5]); if (d >= end) continue; const ease = 1 - SK.smooth(end * 0.9, end, d), e0 = NEAR * (0.9 + 0.2 * c[q + 5]), e1 = MID * (0.9 + 0.2 * c[q + 5]), f0 = SK.smooth(e0 * 0.94, e0 * 1.06, d), f1 = SK.smooth(e1 * 0.94, e1 * 1.06, d);
            if (f0 < 0.98) push(levels[0], c, q, f0 > 0.02 ? 1 - f0 : 1); if (f0 > 0.02 && f1 < 0.98) push(levels[1], c, q, f0 < 0.98 ? -f0 : f1 > 0.02 ? 1 - f1 : 1); if (f1 > 0.02) push(levels[2], c, q, f1 < 0.98 ? -f1 : ease > 0.98 ? 1 : ease); }
        }
        for (const l of levels) if (l.n) { gl.bindBuffer(gl.ARRAY_BUFFER, l.buf); gl.bufferData(gl.ARRAY_BUFFER, l.data.subarray(0, l.n * STRIDE), gl.DYNAMIC_DRAW); }
      };
      const program = new SK.Program(gl, VS(G, false), FS(G), 'fern'), cast = new SK.Program(gl, VS(G, true), FS_CAST, 'fern-shadow'), bind = (p) => { gl.activeTexture(gl.TEXTURE14); gl.bindTexture(gl.TEXTURE_2D_ARRAY, N); gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D_ARRAY, C); p.set('uFrondN', 14).set('uFrondC', 15); }, free = () => { for (const u of [14, 15]) { gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(gl.TEXTURE_2D_ARRAY, null); } };
      SK.FERNS = { levels: LEVELS };
      engine.addCustom({
        name: 'fern', plates: true, castShadow: true, sways: true,
        draw(frame) {
          const cam = frame.camPos, vp = frame.viewProj, at = [cam[0], cam[1], cam[2], vp[3], vp[7], vp[11]]; if (!last || Math.hypot(at[0] - last[0], at[1] - last[1], at[2] - last[2]) > 0.3 || Math.hypot(at[3] - last[3], at[4] - last[4], at[5] - last[5]) > 0.025) { gather(frame); last = at; }
          if (!LEVELS.some((l) => l.n)) return;
          program.use(); engine.bindFrame(program); G.bind(gl, program, true); bind(program); gl.disable(gl.CULL_FACE);
          LEVELS.forEach((l, i) => { if (!l.n) return; program.set('uTaps', i ? i === 1 ? 4 : 1 : 6); gl.bindVertexArray(l.vao); gl.drawElementsInstanced(gl.TRIANGLES, l.count, gl.UNSIGNED_SHORT, 0, l.n); engine.stats.drawCalls++; engine.stats.triangles += l.count / 3 * l.n; }); gl.bindVertexArray(null); free(); G.unbind(gl);
        },
        drawShadow(frame, vp, index, slice) { if (index > 2) return;
          /* the sun's own list for this map, made anew when the walker has gone 0.3 m (as the eye's) or the sun has turned. Not by the exact box: the maps follow
             the walker a texel at a time, and the sky's eye moved nearly every picture, so the list was made anew nearly every picture */
          const S = SUN[slice === -2 ? 3 : index], cam = frame.camPos, sd = frame.sky.sunDir; if (frame.cut || frame.forceShadows || Math.hypot(cam[0] - S.cam[0], cam[1] - S.cam[1], cam[2] - S.cam[2]) >= 0.3 || Math.hypot(sd[0] - S.sun[0], sd[1] - S.sun[1], sd[2] - S.sun[2]) >= 0.004) { S.cam[0] = cam[0]; S.cam[1] = cam[1]; S.cam[2] = cam[2]; S.sun[0] = sd[0]; S.sun[1] = sd[1]; S.sun[2] = sd[2]; gather(frame, vp, S.levels, true); }
          cast.use(); engine.bindFrame(cast); G.bind(gl, cast, true); cast.set('uViewProj', vp); bind(cast); gl.disable(gl.CULL_FACE);
          /* each fern in the shape the eye sees it in; the second map takes the far ones as well, or ferns 18 to 33 m off threw no shadow there */ for (const i of index ? [1, 2] : [0, 1]) { const l = S.levels[i]; if (!l.n) continue; gl.bindVertexArray(l.vao); gl.drawElementsInstanced(gl.TRIANGLES, l.count, gl.UNSIGNED_SHORT, 0, l.n); } gl.bindVertexArray(null); free(); },
      });
      const mine = engine.customs.pop(); engine.customs.splice(1, 0, mine);
    },
  });
})();
