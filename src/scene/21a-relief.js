/* The fine relief of the ground, as on the island: wheel ruts with their pushed-up lips,
   boot and hoof prints, clods, crumbs, the hummocks of old tussocks. Too fine for the whole
   valley, so it lives in a window of 64 m at 6 cm that follows the eye, drawn by the graphics
   chip when the eye has moved on. Grass, ground and feet all stand on it. */
(() => {
  'use strict';
  const SK = window.SK;
  const SIZE = 1536, SPAN = 64, SNAP = 4;
  SK.reliefWindow = (gl, G) => {
    const program = new SK.Program(gl, SK.GLSL_FULLSCREEN_VS, `
#define G_BASE
uniform vec3 uWind;
${G.GLSL}
uniform vec2 uCorner;
out vec4 o;
float prints(vec2 p, float cell, uint seed, float amount){
  vec2 b = floor(p / cell); float d = 0.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 c = b + vec2(float(i), float(j)); vec4 h = g_hash4(uvec2(ivec2(c) + 16384), seed);
    if (h.x > amount) continue;
    vec2 q = p - (c + 0.2 + 0.6 * h.yz) * cell; float a = h.w * 6.283;
    vec2 u = vec2(q.x * cos(a) + q.y * sin(a), q.y * cos(a) - q.x * sin(a));
    float r = length(u / vec2(0.095, 0.062));
    if (r < 1.6) d += -smoothstep(1.08, 0.42, r) + 0.4 * exp(-(r - 1.14) * (r - 1.14) / 0.06) * (0.4 + 0.6 * g_noise(p * 31.0));
  }
  return d;
}
void main(){
  vec2 xz = uCorner + gl_FragCoord.xy * ${(SPAN / SIZE).toFixed(6)};
  vec4 A = g_A(xz), B = g_B(xz), S = g_stand(xz);
  float d = A.r * 6.0, hw = max(A.g * 4.0, 0.2), town = g_town(xz), water = A.a * 4.0 - 1.0;
  float wob = g_noise(xz * 1.3 + 51.0) - 0.5, wob3 = g_noise(xz * 4.1 + 59.0) - 0.5;
  float edge = d - hw + wob * 0.34 + wob3 * 0.12;
  float cart = smoothstep(0.56, 0.72, hw);
  float onPath = 1.0 - smoothstep(-0.15, 0.3, edge);
  float trodden = max(onPath, smoothstep(0.3, 0.7, A.b)) * (1.0 - smoothstep(0.3, 0.7, B.a));
  float h = 0.0, groove = 0.0, printed = 0.0;
  /* A way that was never built, only used: two broad shallow lines where the wheels run, a low back between them, and for the rest earth trodden even by feet and
     hooves, waving a little. Nothing here is steeper than a hand can feel; no pits, no steps, no carved channels: those only ever looked like holes in a model */
  if (trodden > 0.0) {
    float cartway = smoothstep(0.90, 1.08, hw); vec4 tr_ = g_tracks(xz, d, hw), W_ = g_W(xz);
    { float wooded = smoothstep(0.1, 0.3, max(B.g, max(g_B(xz + vec2(1.9, 0.0)).g, g_B(xz - vec2(1.9, 0.0)).g))); cart *= 1.0 - wooded; }
    float k = onPath * cart * mix(0.35, 1.0, cartway) * mix(1.0, 0.9, g_core(xz)), isle_ = smoothstep(0.30, 0.70, W_.x + (g_noise(xz * 1.5 + 3.7) - 0.5) * 0.3);
    h += (tr_.y * 0.008 - tr_.x * (0.014 + 0.012 * g_noise(xz * 0.55 + 17.0))) * k * (1.0 - W_.z) + isle_ * 0.020 * onPath;
    /* the form of it, what the eye reads from twenty steps off: either wheel has pressed down a trough an arm wide, between them the back stands a hand high, and at the sides,
       where no wheel goes, the earth they pushed out has built up into a soft shoulder the turf has grown over. All of it wide and round, so nothing ever looks dug */
    h += g_form(xz, d, hw, k, cart * cartway);
    h += ((g_noise(xz * 0.31 + 151.0) - 0.5) * 0.11 + (g_noise(xz * 1.05 + 97.0) - 0.5) * 0.030 + (g_noise(xz * 3.1 + 73.0) - 0.5) * 0.016 + (g_noise(xz * 8.6 + 65.0) - 0.5) * 0.009) * trodden;
    /* the last carts, narrow lines a finger deep with a crumbling rim; hooves between them; clods and crumbs, more where it was wet */
    { vec2 sc_ = g_scores(xz, tr_.w, hw) * smoothstep(0.7, 1.0, hw) * onPath * cart * (1.0 - isle_); h += sc_.y * 0.007 - sc_.x * 0.017;
      float clods = smoothstep(0.42, 0.70, g_noise(xz * 0.7 + 331.0)); h += (smoothstep(0.56, 0.80, g_noise(xz * 11.0 + 67.0)) * 0.013 + smoothstep(0.58, 0.80, g_noise(xz * 19.0 + 69.0)) * 0.008) * max(clods * 0.5, 0.55 * W_.z) * onPath; h += W_.w * onPath * ((g_noise(xz * 5.3 + 81.0) - 0.5) * 0.016 + (g_noise(xz * 2.1 + 83.0) - 0.5) * 0.026); }
    groove = tr_.x * k * mix(0.25, 0.8, cartway);
    float foot_ = onPath * (1.0 - smoothstep(0.75, 1.0, hw)), pr = prints(xz, 0.26, 71u, max(max(mix(0.16, 0.4, foot_), 0.6 * W_.z), 0.62 * cart * exp(-d * d / 0.16))) * trodden * max(max(0.5 + 0.5 * foot_, 1.1 * W_.z), 1.1 * cart * exp(-d * d / 0.16)) * (1.0 - 0.6 * isle_);
    h += pr * 0.0105; printed = clamp(-pr * 0.6, 0.0, 1.0);
    /* water stands only in a wheel line, only on the level, a step or two long */
    vec2 g_; g_height(xz, g_); float m = g_puddle(xz, tr_, hw) * onPath * cart * (1.0 - smoothstep(0.035, 0.085, length(g_)));
    /* water is not a shape of its own: the wheels have pressed a hollow, and what lies below one level is under water. So the clods and the hoof prints draw the shore.
       The second number tells how deep: two at the water line, one more for every five centimetres down */
    if (m > 0.0) { const float LEVEL = -0.082; h -= smoothstep(0.0, 0.85, m) * 0.052; float deep = LEVEL - h - 0.06 * (1.0 - smoothstep(0.02, 0.22, m)); groove = max(min(groove, 1.0), 2.0 + deep * 20.0); h = max(h, mix(-9.0, LEVEL, step(0.02, m))); }
  }
  float k2 = (1.0 - trodden) * smoothstep(0.1, 0.7, water);
  h += ((g_noise(xz * 2.5 + 75.0) - 0.5) * 0.06 + (g_noise(xz * 6.4 + 77.0) - 0.5) * 0.026) * k2;
  /* the floor of a wood: old root plates have gone to low humps with a hollow beside each, wash and mice have done the rest, and moss stands on it in round cushions a hand high */
  { float wood_ = smoothstep(0.08, 0.35, B.g) * k2 * smoothstep(0.25, 1.1, edge); if (wood_ > 0.0) {
      vec2 q = xz + (vec2(g_noise(xz * 0.5 + 601.0), g_noise(xz * 0.5 + 603.0)) - 0.5) * 1.6; float hump = g_noise(q * 0.43 + 605.0), pit = g_noise((q + vec2(0.9, 0.5)) * 0.43 + 605.0);
      h += wood_ * (smoothstep(0.52, 0.86, hump) * 0.23 - smoothstep(0.55, 0.85, pit) * (1.0 - smoothstep(0.5, 0.8, hump)) * 0.13 + (g_noise(xz * 1.2 + 607.0) - 0.5) * 0.10);
      float m = g_mossy(xz, B.b) * wood_; if (m > 0.0) { float c1 = g_noise(xz * 3.1 + 611.0), c2 = g_noise(xz * 7.9 + 613.0); h += m * (0.030 + 0.075 * sqrt(clamp(c1 * 1.5 - 0.35, 0.0, 1.0)) + 0.022 * c2); } } }
  /* a bare bank: rain has cut runnels down its face, between them it stands in ribs and small ledges */
  { vec2 s1, s2, s3, s4; g_height(xz + vec2(1.2, 0.0), s1); g_height(xz - vec2(1.2, 0.0), s2); g_height(xz + vec2(0.0, 1.2), s3); g_height(xz - vec2(0.0, 1.2), s4); vec2 g_ = (s1 + s2 + s3 + s4) * 0.25; float st_ = length(g_), bk = smoothstep(0.34, 0.6, st_) * smoothstep(0.1, 0.7, water) * (1.0 - onPath) * (1.0 - smoothstep(0.35, 0.7, B.a));
    if (bk > 0.01) { vec2 dn = g_ / st_, al = vec2(-dn.y, dn.x); float s = dot(xz, al) + (g_noise(xz * 1.3 + 501.0) - 0.5) * 0.5, t = dot(xz, dn);
      float r1 = 1.0 - abs(g_noise(vec2(s * 1.5, t * 0.35) + 503.0) * 2.0 - 1.0), r2 = 1.0 - abs(g_noise(vec2(s * 4.3, t * 0.9) + 507.0) * 2.0 - 1.0), ledge = g_noise(vec2(s * 0.8, t * 5.0) + 509.0);
      h += (-smoothstep(0.62, 0.98, r1) * 0.02 - smoothstep(0.7, 0.98, r2) * 0.008 + (ledge - 0.5) * 0.025 + (g_noise(xz * 3.7 + 511.0) - 0.5) * 0.035) * bk; } }
  /* ploughland: the share has laid slice on slice, each leaning on the last; clods have broken off them and rolled into the furrow */
  { float ac, tl = g_tilled(xz, ac); if (tl > 0.01) {
      /* towards the edge of the land the share was let out of the ground: the furrows run shallow there and lose themselves in crumbs and grass */
      float q_; vec2 e_ = vec2(0.85, 0.35); float in_ = min(min(min(g_tilled(xz + e_, q_), g_tilled(xz - e_, q_)), min(g_tilled(xz + vec2(-e_.y, e_.x), q_), g_tilled(xz + vec2(e_.y, -e_.x), q_))), 1.0); e_ *= 1.9; in_ = (in_ * 1.4 + min(min(g_tilled(xz + e_, q_), g_tilled(xz - e_, q_)), min(g_tilled(xz + vec2(-e_.y, e_.x), q_), g_tilled(xz + vec2(e_.y, -e_.x), q_)))) / 2.4; in_ = mix(0.12, 1.0, in_);
      float p = g_slice(ac), n_ = g_noise(xz * 1.4 + 321.0), cl1 = g_noise(xz * 6.3 + 323.0), cl2 = g_noise(xz * 11.5 + 327.0);
      float clod = smoothstep(0.5, 0.78, cl1) * 0.036 + smoothstep(0.48, 0.66, cl2) * 0.040 + smoothstep(0.45, 0.6, g_noise(xz * 18.0 + 331.0)) * 0.018;
      h = mix(h, (p - 0.5) * 0.07 * mix(0.45, 1.25, smoothstep(0.2, 0.8, n_ * 0.6 + g_noise(xz * 0.9 + 335.0) * 0.4)) * in_ + clod * 1.35 * (0.5 + 0.9 * n_) * mix(0.6, 1.0, in_), tl); groove = max(groove * (1.0 - tl), (1.0 - p) * tl * in_); printed *= 1.0 - tl; } }
  o = vec4(h, groove, printed, 1.0);
}`, 'relief-window');
    /* THE BANKS. Rain, wind and feet heap earth and leaves against whatever lies on the ground: about the foot of a stem and along its roots the floor rises by up to a hand's breadth, uneven, and runs
       out over an arm's length. The lines are those of the roots one sees (25c-feet, t.roots). There were ridges here before, five to nine to a tree, thrown by dice and painted with bark: a second set
       of roots that no tree owned, lying across the true ones and striped wherever their flanks were steep. The first number is the height; the third goes below nought with how near the wood is */
    const banks = new SK.Program(gl, `
layout(location = 0) in vec4 aA;      /* from (x, z) to (x, z) */
layout(location = 1) in vec4 aB;      /* the root's radius at either end, how much is heaped there */
uniform vec2 uCorner; flat out vec4 vA, vB; out vec2 vAt;
void main(){
  float R = max(aB.x, aB.y), reach = R * 2.3 + 0.22; vec2 l = aA.zw - aA.xy; float n = length(l); l = n > 1e-3 ? l / n : vec2(1.0, 0.0);
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0; vAt = (aA.xy + aA.zw) * 0.5 + l * q.x * (n * 0.5 + reach) + vec2(-l.y, l.x) * q.y * reach; vA = aA; vB = aB;
  gl_Position = vec4(((vAt - uCorner) / ${SPAN.toFixed(1)}) * 2.0 - 1.0, 0.0, 1.0);
}`, `
#define G_BASE
uniform vec3 uWind;      /* the ground's own functions name it */
${G.GLSL}
flat in vec4 vA, vB; in vec2 vAt; out vec4 o;
void main(){
  vec2 l = vA.zw - vA.xy; float t = clamp(dot(vAt - vA.xy, l) / max(dot(l, l), 1e-6), 0.0, 1.0), R = mix(vB.x, vB.y, t), d = distance(vAt, vA.xy + l * t) - R;
  float n1 = g_noise(vAt * 2.1 + 201.0), n2 = g_noise(vAt * 7.3 + 205.0), n3 = g_noise(vAt * 19.0 + 209.0), out_ = (0.05 + 1.1 * R) * (0.55 + 0.9 * n1) + 0.03;
  float k = 1.0 - smoothstep(-0.25 * R - 0.01, out_, d + (n2 - 0.5) * 0.09 + (n3 - 0.5) * 0.035); k *= mix(vB.z, vB.w, t) * mix(1.0, 0.70 + 0.6 * n2, smoothstep(-0.02, 0.05, d)); k = clamp(k, 0.0, 1.0);
  /* nothing is heaped where feet and wheels go, nor in the stream, nor in the yards */
  { vec4 A = g_A(vAt); k *= smoothstep(-0.05, 0.45, A.r * 6.0 - max(A.g * 4.0, 0.2) + (n2 - 0.5) * 0.3) * smoothstep(0.05, 0.40, A.a * 4.0 - 1.0) * (1.0 - smoothstep(0.35, 0.70, g_B(vAt).a)); }
  o = vec4(k * ${SK.BANK.toFixed(4)}, 0.0, -k, 0.0);
}`, 'relief-banks');
    /* What stands on the ground hides a part of the sky from the ground about it, and that shade goes with the thing whether the eye sees it or not. The picture alone could not give it: where a
       log lay half behind ferns, or the wood was dim already, nothing at all was darker at its foot, and it looked pasted in. So every stem, log, stump, stone, post and cart is drawn here from
       above, with the true share of the sky it takes (the sky weighted by how steep it falls). A round log of radius R whose middle hangs c over the ground takes, at a distance d, half the difference of
       the cosines of the two angles between which it is seen; an upright one the angle it fills. The fourth number keeps how much sky is left; where two meet, the darker holds */
    const feet = new SK.Program(gl, `
layout(location = 0) in vec4 aA;      /* from (x, z) to (x, z) */
layout(location = 1) in vec4 aB;      /* radius, then: lying, its middle over the ground at either end; standing, how high, and -1 */
uniform vec2 uCorner; flat out vec4 vA, vB; out vec2 vAt;
void main(){
  float reach = aB.z < -1.5 ? aB.x : aB.x * 3.2 + (aB.z < -0.5 ? 0.3 + min(aB.y, 1.5) * 0.5 : 0.25 + 1.2 * max(aB.y, aB.z)); vec2 l = aA.zw - aA.xy; float n = length(l); l = n > 1e-3 ? l / n : vec2(1.0, 0.0);
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0; vAt = (aA.xy + aA.zw) * 0.5 + l * q.x * (n * 0.5 + reach) + vec2(-l.y, l.x) * q.y * reach; vA = aA; vB = aB;
  gl_Position = vec4(((vAt - uCorner) / ${SPAN.toFixed(1)}) * 2.0 - 1.0, 0.0, 1.0);
}`, `
flat in vec4 vA, vB; in vec2 vAt; out vec4 o;
void main(){
  vec2 l = vA.zw - vA.xy; float t = clamp(dot(vAt - vA.xy, l) / max(dot(l, l), 1e-6), 0.0, 1.0), d = max(distance(vAt, vA.xy + l * t), 1e-3), R = vB.x, hid;
  if (vB.z < -1.5) { o = vec4(0.0, 0.0, 0.0, 1.0 - vB.y * (1.0 - smoothstep(0.30, 1.0, d / R))); return; }      /* under a bush: a soft dusk, deepest at its stems */
  if (vB.z < -0.5) { float out_ = max(d - R, 0.0); hid = asin(min(R / d, 1.0)) / 3.14159265 * 1.25 * vB.y / sqrt(vB.y * vB.y + out_ * out_) + 0.16 * exp(-out_ / 0.07); hid = min(hid, 0.64); }
  else { float c = max(mix(vB.y, vB.z, t), -0.2), D = sqrt(d * d + c * c), mid_ = atan(c, d), half_ = asin(min(R / D, 1.0)); hid = D < R ? 0.82 : 0.5 * (cos(max(mid_ - half_, 0.0)) - cos(min(mid_ + half_, 3.14159265))) * 1.15; }
  float reach = R * 3.2 + (vB.z < -0.5 ? 0.3 + min(vB.y, 1.5) * 0.5 : 0.25 + 1.2 * max(vB.y, vB.z)); hid *= 1.0 - smoothstep(0.55, 1.0, d / reach);
  o = vec4(0.0, 0.0, 0.0, clamp(1.0 - hid, 0.18, 1.0));
}`, 'relief-feet');
    const footVao = gl.createVertexArray(), footBuffer = gl.createBuffer(); gl.bindVertexArray(footVao); gl.bindBuffer(gl.ARRAY_BUFFER, footBuffer); for (let a = 0; a < 2; a++) { gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 4, gl.FLOAT, false, 32, a * 16); gl.vertexAttribDivisor(a, 1); } gl.bindVertexArray(null);
    let footed = null;
    /* all of them once, in squares of sixteen metres */
    /* and what earth heaps against: every stone and log that lies on the ground by itself, in the same squares */
    let heaps = null; const gather = () => {
      if (!SK.trees || !SK.DEADWOOD || !SK.ROCKS || !SK.ROCKS.feet || !SK.models.list.length || !SK.models.list[0].c) return null; heaps = new Map(); const heap = (x0, z0, x1, z1, R, a, b) => { const k = Math.floor((x0 + x1) / 32) * 4096 + Math.floor((z0 + z1) / 32); let v = heaps.get(k); if (!v) heaps.set(k, (v = [])); v.push(x0, z0, x1, z1, R, R, a, b); }; const all = new Map(), H = SK.land.height, T = SK.trees.lib.trees;
      const put = (x0, z0, x1, z1, R, a, b) => { const k = Math.floor((x0 + x1) / 32) * 4096 + Math.floor((z0 + z1) / 32); let v = all.get(k); if (!v) all.set(k, (v = [])); v.push(x0, z0, x1, z1, R, a, b, 0); };
      const stand = (x, z, R, h) => put(x, z, x, z, R, h, -1);
      for (const t of SK.trees.list) { const K = T[t.v], R = K.trunk * t.s * (t.g || 1); if (R > 0.035 && !/^(windfall|leaner)/.test(K.name)) stand(t.x, t.z, R * 1.15, K.height * t.s); if (/^(hazel|thorn|windfall|spruce_c|rowan|apple)/.test(K.name)) put(t.x, t.z, t.x, t.z, K.radius * t.s * 0.95, /^(rowan|apple|spruce)/.test(K.name) ? 0.24 : 0.42, -2); }
      for (const t of SK.DEADWOOD.list) { if (!t.L) { stand(t.x, t.z, t.R * 1.35, (t.mid[1] - t.y) * 2); heap(t.x, t.z, t.x, t.z, t.R * 1.15, 0.8, 0.8); continue; }
        const n = Math.max(1, Math.round(t.L / 1.6)), at = (i) => { const s = t.L * i / n, x = t.x + t.way[0] * s, z = t.z + t.way[2] * s; return [x, z, t.y + t.way[1] * s - H(x, z)]; };
        for (let i = 0, a = at(0); i < n; i++) { const b = at(i + 1); { const R = t.R * (1 - 0.3 * (i + 0.5) / n), on = (c) => SK.clamp(R / 0.16, 0.2, 0.9) * SK.clamp((R * 1.25 + 0.04 - c) / (R * 0.5 + 0.02), 0, 1), p = on(a[2]), q = on(b[2]); if (p + q > 0.05) heap(a[0], a[1], b[0], b[1], R * 0.75, p, q); } if (a[2] < 2.5 || b[2] < 2.5) put(a[0], a[1], b[0], b[1], t.R * (1 - 0.3 * (i + 0.5) / n), a[2], b[2]); a = b; } }
      for (const t of SK.ROCKS.feet()) { if (t.R > 0.04 && t.R < 6) put(t.x0, t.z0, t.x1, t.z1, t.R, t.h, -1); if (t.R > 0.10 && t.R < 3) { const m = SK.clamp(t.R / 0.4, 0.25, 0.9) * SK.clamp(t.h / 0.12, 0.2, 1); heap(t.x0, t.z0, t.x1, t.z1, t.R * 0.9, m, m); } }
      /* things made by hand: wherever they come down to a hand over the ground, a small upright piece */
      for (const t of SK.models.list) { const F = t.k.foot; if (!F || t.r > 5.5) continue; for (const f of F) { const p = SK.m4.transformPoint(t.m, [f[0], f[1], f[2]]), up = p[1] - H(p[0], p[2]); if (up > 0.22 || up < -0.6) continue;
        /* Of a stone trodden into the way only its crown looks out, and the way itself (the relief above) has risen over many: what lies under the earth takes no light from it. Counted whole, a handful
           of buried grit laid a black stain on the road with nothing in sight to throw it */
        let R = f[3] * t.big, h = f[4] * t.big; if (h < 0.4) { const out = up + h - 0.06; if (out < 0.02) continue; R *= Math.sqrt(Math.min(1, out / h)); h = out; } stand(p[0], p[2], R, h); } }
      return all;
    };
    const trees = gl.createVertexArray(), treeBuffer = gl.createBuffer(); gl.bindVertexArray(trees); gl.bindBuffer(gl.ARRAY_BUFFER, treeBuffer); for (let a = 0; a < 2; a++) { gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 4, gl.FLOAT, false, 32, a * 16); gl.vertexAttribDivisor(a, 1); } gl.bindVertexArray(null);
    let rooted = null;
    const tex = SK.glx.texture(gl, { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, width: SIZE, height: SIZE, filter: gl.LINEAR });
    gl.bindTexture(gl.TEXTURE_2D, null);
    const fbo = gl.createFramebuffer(), vao = gl.createVertexArray();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const at = [1e9, 1e9, 1e9, 1e9];
    return {
      tex, at,
      follow(cam) {
        const cx = Math.round(cam[0] / SNAP) * SNAP, cz = Math.round(cam[2] / SNAP) * SNAP;
        if (!footed && SK.trees) footed = gather(); else if (at[2] === cx && at[3] === cz) return;      /* the things are all there only when everything is built */
        if (at[2] === cx && at[3] === cz && !footed) return;
        at[0] = cx - SPAN / 2; at[1] = cz - SPAN / 2; at[2] = cx; at[3] = cz;
        gl.activeTexture(gl.TEXTURE14); gl.bindTexture(gl.TEXTURE_2D, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, SIZE, SIZE);
        gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
        gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
        if (!rooted && SK.trees) { const T = SK.trees.lib.trees; rooted = SK.trees.list.filter((t) => T[t.v].roots); }
        if (rooted) {
          const q = []; for (const t of rooted) {
            if (t.gone || Math.abs(t.x - cx) > SPAN / 2 + 5 || Math.abs(t.z - cz) > SPAN / 2 + 5) continue; const K = SK.trees.lib.trees[t.v].roots, k = t.s * (t.g || 1), c = Math.cos(t.yaw) * k, s = Math.sin(t.yaw) * k, X = (p) => t.x + c * p[0] + s * p[2], Z = (p) => t.z - s * p[0] + c * p[2], much = (r) => SK.clamp(r / 0.15, 0.22, 1);
            { const f = [K.foot[0], 0, K.foot[1]], r = K.foot[2] * k; q.push(X(f), Z(f), X(f), Z(f), r, r, much(r * 0.5), much(r * 0.5)); }
            /* where a root has gone under, nothing is heaped any more */
            for (const line of K.lines) for (let i = 0; i + 1 < line.length; i++) { const a = line[i], b = line[i + 1], on = (p) => much(p[3] * k) * SK.clamp((p[1] + p[3]) / (p[3] * 0.8 + 0.01), 0, 1); if (on(a) + on(b) > 0.05) q.push(X(a), Z(a), X(b), Z(b), a[3] * k, b[3] * k, on(a), on(b)); }
          }
          if (heaps) for (let j = Math.floor((at[1] - 4) / 16); j <= (at[1] + SPAN + 4) / 16; j++) for (let i = Math.floor((at[0] - 4) / 16); i <= (at[0] + SPAN + 4) / 16; i++) { const v = heaps.get(i * 4096 + j); if (v) for (let k = 0; k < v.length; k++) q.push(v[k]); }
          /* where two of them meet the higher heap holds, in both numbers: one is greater there, the other less */
          gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.bindVertexArray(trees); gl.bindBuffer(gl.ARRAY_BUFFER, treeBuffer); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(q), gl.DYNAMIC_DRAW); banks.use(); G.bind(gl, banks, true); banks.set('uCorner', [at[0], at[1]]);
          if (q.length) for (const [eq, r, b] of [[gl.MAX, true, false], [gl.MIN, false, true]]) { gl.blendEquation(eq); gl.colorMask(r, false, b, false); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, q.length / 8); }
          gl.colorMask(true, true, true, true); gl.blendEquation(gl.FUNC_ADD);
        }
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); program.use(); G.bind(gl, program, true); program.set('uCorner', [at[0], at[1]]);
        gl.bindVertexArray(vao); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disable(gl.BLEND);
        if (footed) {
          const near = []; for (let j = Math.floor((at[1] - 8) / 16); j <= (at[1] + SPAN + 8) / 16; j++) for (let i = Math.floor((at[0] - 8) / 16); i <= (at[0] + SPAN + 8) / 16; i++) { const v = footed.get(i * 4096 + j); if (v) near.push(v); }
          const q = new Float32Array(near.reduce((a, v) => a + v.length, 0)); let n = 0; for (const v of near) { q.set(v, n); n += v.length; }
          gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.blendEquation(gl.MIN); gl.colorMask(false, false, false, true);
          gl.bindVertexArray(footVao); gl.bindBuffer(gl.ARRAY_BUFFER, footBuffer); gl.bufferData(gl.ARRAY_BUFFER, q, gl.DYNAMIC_DRAW);
          feet.use().set('uCorner', [at[0], at[1]]); if (n) gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n / 8); gl.colorMask(true, true, true, true); gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.BLEND);
        }
        gl.bindVertexArray(null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.enable(gl.DEPTH_TEST);
      },
    };
  };
})();
