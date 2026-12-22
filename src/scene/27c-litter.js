/* What lies on a wood's floor, leaf by leaf: last year's beech, oak and hornbeam leaves, curled
   and cupped as they dried, some standing on their rims, and under spruce the brown needles in
   loose sheaves. Every one is a small bent sheet of its own, so it shades its neighbour and is
   sharp at the nose. They are dealt out by the same dice every time from a grid that walks
   with the eye; nothing is stored. Past some twelve metres the ground's own drawn leaves
   (leafLayer in 20-terrain) take over. */
(() => {
  'use strict';
  const SK = window.SK;
  const ROWS = [[-1.36, -1, -0.55, 0, 0.5, 1], [-1.36, -0.9, -0.1, 1]];      /* those about one's feet bend finely, the thinner deal beyond in three steps */

  const VS = (G) => `
layout(location = 0) in vec2 aSheet;       /* along -1.36 (stalk) .. 1 (tip), across -1..1 */
uniform mat4 uViewProj; uniform vec3 uCamPos; uniform vec3 uWind; uniform float uTime;
uniform float uCell, uFar; uniform int uSide; uniform ivec2 uFrom; uniform uint uSalt;
${G.GLSL}
out vec3 vPos; out vec3 vNormal; out vec2 vLeaf; out float vAo; flat out vec4 vDice; flat out int vKind; flat out vec3 vUp; flat out vec2 vShare;
void drop(){ vShare = vec2(0.0); gl_Position = vec4(0.0, 0.0, 2.0, 1.0); vPos = vec3(0.0); vNormal = vec3(0.0, 1.0, 0.0); vLeaf = vec2(0.0); vAo = 0.0; vDice = vec4(0.0); vKind = 0; vUp = vec3(0.0, 1.0, 0.0); }
void main(){
  ivec2 ij = ivec2(gl_InstanceID % uSide, gl_InstanceID / uSide) + uFrom;
  vec2 cell = floor(uCamPos.xz / uCell) + vec2(ij);
  uvec2 at = uvec2(ivec2(cell) + 65536);
  vec4 h = g_hash4(at, uSalt), k = g_hash4(at, uSalt + 4u), q = g_hash4(at, uSalt + 8u);
  vec2 xz = (cell + h.xy) * uCell;
  float d = distance(uCamPos.xz, xz);
  if (d > uFar || g_inMap(xz) < 0.5) { drop(); return; }
  vec4 B = g_B(xz);
  if (B.g < 0.06) { drop(); return; }
  vec4 A = g_A(xz); float edge = A.r * 6.0 - A.g * 4.0, water = A.a * 4.0 - 1.0;
  int wood = int(g_Cn(xz).a * 7.97);              /* 7 spruce, 3 mixed, else broadleaved */
  /* the wind heaps them: thick drifts, thin places, and few where feet go */
  float heap = g_noise(xz * 0.9 + 43.0) * 0.6 + g_noise(xz * 2.7 + 9.0) * 0.4;
  float much = smoothstep(0.06, 0.6, B.g) * (0.3 + 0.8 * smoothstep(0.32, 0.62, heap)) * mix(0.3, 1.0, smoothstep(-0.75, 0.2, edge)) * smoothstep(0.1, 0.5, water) * (1.0 - smoothstep(0.35, 0.7, B.a));
  /* the floor itself carries most of its leaves in its picture (tools/ground); here are the ones on top, those that curl up and throw a shade. Under spruce they are strays, on moss few */
  much *= (wood == 7 ? 0.16 : wood == 3 ? 0.45 : 0.75) * (1.0 - 0.55 * g_mossy(xz, B.b));
  much *= 1.0 + 0.9 * smoothstep(0.10, 0.50, -g_fine(xz).b);      /* the wind leaves them against stems and roots */
  float thin_ = much * (1.0 - smoothstep(uFar * 0.5, uFar, d)), stay = clamp((thin_ - h.z) / 0.16, 0.0, 1.0) * (1.0 - smoothstep(uFar * 0.82, uFar, d));      /* each one dissolves in its turn */
  if (stay <= 0.0) { drop(); return; }
  vShare = vec2(0.0, 2.0);
  vec2 gs; float y = g_height(xz, gs);
  vec4 c = uViewProj * vec4(xz.x, y, xz.y, 1.0);
  if (c.w < -0.1 || abs(c.x) > c.w + 0.25 || abs(c.y) > c.w + 0.3) { drop(); return; }
  float ask = k.w; bool needles = false, stick = q.x > 0.955;
  int kind = stick ? 5 : needles ? 4 : q.x < 0.58 ? 0 : q.x < 0.66 ? 1 : q.x < 0.90 ? 2 : 3;       /* beech, oak, hornbeam, poplar */
  float L = (kind == 0 ? 0.033 : kind == 1 ? 0.05 : kind == 2 ? 0.034 : kind == 3 ? 0.028 : 0.055) * (0.50 + 0.78 * q.y), W = L * (kind == 0 ? 0.62 : kind == 1 ? 0.6 : kind == 2 ? 0.54 : kind == 3 ? 0.92 : 0.8);
  if (stick) { L = 0.05 + 0.15 * q.y * q.y; W = 0.0022 + 0.0042 * q.y; }
  L *= sqrt(stay); W *= sqrt(stay);      /* it goes by shrinking away, never full of holes */
  vec3 up = normalize(vec3(-gs.x, 1.0, -gs.y));
  /* how it came to lie: most nearly flat, a few on edge */
  float yaw = h.w * 6.28319, lean = (k.x * k.x * 0.75 + step(0.93, k.x) * 0.65) * (needles ? 0.25 : 1.0), side = k.y * 6.28319;
  up = normalize(up + vec3(cos(side), 0.0, sin(side)) * lean);
  vec3 al = normalize(cross(vec3(sin(yaw), 0.0, cos(yaw)), up)), ac = cross(up, al);
  float u = aSheet.x, v = aSheet.y;
  float curl = (q.z - 0.28) * 0.85, cup = (q.w - 0.35) * 1.1, twist = (k.z - 0.5) * 0.7;
  if (needles) { curl = 0.1; cup = 0.1; twist = 0.15; }
  if (stick) { curl = (q.z - 0.5) * 0.35; cup = -1.5; twist = 0.0; lean *= 0.15; }
  float z = (curl * u * u + twist * u * v) * L + (cup * v * v) * W;
  float rise = 0.003 + 0.02 * k.y * k.y + max(0.0, -curl) * L + max(0.0, -cup) * W + lean * L * 0.6;
  vPos = vec3(xz.x, y, xz.y) + al * u * L + ac * (v * W + (stick ? sin(u * 2.6 + q.z * 6.0) * L * 0.07 : 0.0)) + up * z + vec3(0.0, rise, 0.0);
  vNormal = normalize(up - al * (2.0 * curl * u + twist * v) - ac * (2.0 * cup * v + twist * u * L / W));
  vLeaf = aSheet; vDice = vec4(q.y, k.zw, h.z); vKind = kind; vUp = normalize(vec3(-gs.x, 1.0, -gs.y));
  vAo = 0.5 + 0.5 * smoothstep(0.004, 0.03, vPos.y - y);
  gl_Position = uViewProj * vec4(vPos, 1.0);
}`;

  const FS = (G) => `
${SK.GLSL_FRAME}
${SK.GLSL_LIGHTING}
${G.GLSL}
in vec3 vPos; in vec3 vNormal; in vec2 vLeaf; in float vAo; flat in vec4 vDice; flat in int vKind; flat in vec3 vUp; flat in vec2 vShare;
${SK.GLSL_SHARE}
out vec4 outColor;
void main(){
  if (sk_notMine(vShare)) discard;
  float u = vLeaf.x, v = vLeaf.y, a = abs(v), px = max(length(dFdx(vLeaf)), length(dFdy(vLeaf)));
  vec3 tone; float ribs = 0.0, half_;
  if (vKind == 4) {
    /* a pinch of needles, each a straight brown line */
    float on = 0.0; vec2 p = vec2((u + 0.18) / 1.18, v); tone = vec3(0.0);
    for (int i = 0; i < 9; i++) {
      vec4 r = fract(sin(vec4(1.0, 2.0, 3.0, 4.0) * (vDice.x * 91.7 + float(i) * 17.31)) * 43758.5453);
      float t = r.x * 3.14159; vec2 dir = vec2(cos(t), sin(t)), o = p - (r.yz - 0.5) * 1.1;
      float l = abs(dot(o, dir)), w = abs(dot(o, vec2(-dir.y, dir.x)));
      if (l < 0.3 + 0.16 * r.w && w < max(0.019, px * 0.55)) { on = 1.0; tone = mix(vec3(0.115, 0.066, 0.034), vec3(0.2, 0.135, 0.075), r.w); }
    }
    if (on < 0.5) discard;
  } else if (vKind == 5) {
    /* a twig: grey bark, darker in its cracks */
    tone = mix(vec3(0.040, 0.030, 0.022), vec3(0.120, 0.092, 0.066), g_noise(vec2(u * 23.0, v * 1.7) + vDice.xy * 50.0)) * (0.7 + 0.6 * vDice.y); half_ = 1.0;
  } else {
    float s = clamp(u, -1.0, 1.0);
    if (vKind == 1) half_ = (0.36 + 0.64 * smoothstep(-1.0, 0.35, s)) * pow(1.0 - pow(abs(s), 3.0), 0.5) * (0.76 + 0.24 * cos(s * 15.0 + vDice.x * 2.0));
    else if (vKind == 3) half_ = sqrt(max(1.0 - s * s, 0.0)) * (1.0 - 0.2 * s) * (0.95 + 0.05 * cos(s * 40.0));
    else half_ = pow(max(1.0 - s * s, 0.0), 0.72) * (1.0 - 0.26 * s) * (1.0 + (vKind == 2 ? 0.07 : 0.03) * sin(s * 44.0));
    if (u < -0.985) half_ = 0.055;
    if (a > half_ + px * 0.2) discard;
    float eaten = g_noise(vLeaf * 2.6 + vDice.xy * 70.0);
    if (eaten > 0.83 && vDice.z > 0.5) discard;
    /* copper when fresh, tan when dry, grey after a winter, nearly black where they rot */
    float age = vDice.y;
    tone = age < 0.26 ? vec3(0.125, 0.080, 0.045) : age < 0.48 ? vec3(0.205, 0.148, 0.088) : age < 0.60 ? vec3(0.165, 0.108, 0.058) : age < 0.82 ? vec3(0.088, 0.058, 0.035) : vec3(0.050, 0.031, 0.019);
    tone *= 0.72 + 0.5 * vDice.x; tone *= vec3(0.76, 0.66, 0.51);
    /* one in seven fell this summer: still orange or ochre among the copper */
    if (vDice.w > 0.86) tone = mix(vec3(0.150, 0.074, 0.030), vec3(0.165, 0.115, 0.045), fract(vDice.w * 37.0)) * (0.75 + 0.5 * vDice.x);
    float rib = 1.0 - smoothstep(0.02, 0.07 + px, a), veins = 1.0 - smoothstep(0.06, 0.2 + px * 4.0, abs(fract((u - a * 0.62) * (vKind == 1 ? 3.2 : 4.6)) - 0.5));
    ribs = (veins * 0.55 + rib) * (1.0 - smoothstep(0.1, 0.4, px));
    float blot = g_noise(vLeaf * 3.1 + vDice.yz * 50.0), spot = g_noise(vLeaf * 11.0 + vDice.xz * 31.0);
    tone *= (0.74 + 0.5 * blot) * (0.88 + 0.24 * spot);
    tone = mix(tone, vec3(0.045, 0.03, 0.02), smoothstep(0.62, 0.8, blot * 0.7 + spot * 0.3) * 0.55);
    tone *= 1.0 - 0.28 * smoothstep(0.7, 1.0, a / max(half_, 0.05));
    if (!gl_FrontFacing) tone = mix(tone, vec3(dot(tone, vec3(0.3, 0.6, 0.1))) * vec3(1.12, 1.0, 0.84), 0.45) * 1.12;
  }
  { float l_ = dot(tone, vec3(0.3, 0.6, 0.1)); tone = mix(tone, l_ * vec3(1.20, 0.98, 0.50), K_litterTone * 0.8) * K_litterLight; }
  vec3 N = normalize(vNormal), V = normalize(uCamPos - vPos);
  N = normalize(N + vec3(0.0, 0.0, 1e-4)); if (dot(N, V) < 0.0) N = -N;
  N = normalize(N + vec3(v, 0.0, u) * ribs * 0.1);
  SKSurface s_;
  s_.P = vPos; s_.N = N; s_.Ng = vUp; s_.albedo = tone * (1.0 + 0.22 * ribs);
  s_.ao = vAo; s_.rough = mix(0.62, 0.9, vDice.y); s_.metal = 0.0; s_.thin = vKind == 4 ? 0.0 : 0.14;
  sk_sideFill = 0.2;
  outColor = vec4(evaluateLighting(s_), 1.0);
}`;

  SK.module({
    name: 'litter', label: 'the fallen leaves', order: 96,
    build(ctx) {
      const { gl, engine } = ctx, G = SK.GROUND, program = new SK.Program(gl, VS(G), FS(G), 'litter');
      const sheets = ROWS.map((rows) => {
        const v = [], idx = []; for (const u of rows) v.push(u, -1, u, 0, u, 1);
        for (let r = 0; r + 1 < rows.length; r++) for (let c = 0; c < 2; c++) { const a = r * 3 + c; idx.push(a, a + 1, a + 3, a + 3, a + 1, a + 4); }
        const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
        SK.glx.buffer(gl, new Float32Array(v)); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
        SK.glx.buffer(gl, new Uint16Array(idx), gl.STATIC_DRAW, gl.ELEMENT_ARRAY_BUFFER); gl.bindVertexArray(null); return { vao, n: idx.length };
      });
      /* cell in metres, how far it reaches: thick about the feet, thinner beyond */
      const DEALS = [[0.052, 4.6, 211], [0.098, 11, 223]];
      const tests = (SK.LITTER = { loose: 0 });      /* for the tests: 1 sends the whole ring and every leaf with all its rows, as it was before */
      let key = '', near = false; const six = SK.m4.sixPlanes();
      engine.addCustom({
        name: 'litter',
        draw(frame) {
          const cam = frame.camPos, at = Math.round(cam[0] / 2) + ',' + Math.round(cam[2] / 2);
          if (at !== key) { key = at; near = false; for (let j = -2; j <= 2 && !near; j++) for (let i = -2; i <= 2; i++) if (SK.land.forest(cam[0] + i * 6, cam[2] + j * 6).k > 0.08) { near = true; break; } }
          if (!near || cam[1] - SK.land.height(cam[0], cam[2]) > 12) return;
          program.use(); engine.bindFrame(program); G.bind(gl, program); gl.disable(gl.CULL_FACE);
          /* The whole ring of leaves round the walker went to the card at every picture, a million and a half triangles, and two thirds of them lay behind his back or out of reach. The ring is dealt out in squares, and
             only those that stand in the view are asked for. Which leaf lies where is told by its place alone, so nothing moves */
          const planes = SK.m4.frustum(frame.viewProj, six);
          DEALS.forEach(([cell, far, salt], i) => {
            const half = Math.ceil(far / cell) + 1, T = Math.ceil(half * 2 / 10), cx = Math.floor(cam[0] / cell), cz = Math.floor(cam[2] / cell), S = sheets[tests.loose ? 0 : i], w = T * cell; gl.bindVertexArray(S.vao); program.set('uCell', cell).set('uFar', far).set('uSalt', salt);
            /* neighbours in a row that are both in view go to the card as one: the same leaves, a quarter of the errands */
            for (let b = -half; b < half; b += T) {
              let from = 0, n = 0; const z = (cz + b) * cell, send = () => { if (!n) return; program.set('uFrom', [from, b]).set('uSide', n * T); gl.drawElementsInstanced(gl.TRIANGLES, S.n, gl.UNSIGNED_SHORT, 0, n * T * T); engine.stats.drawCalls++; engine.stats.triangles += (S.n / 3) * n * T * T; n = 0; };
              for (let a = -half; a < half; a += T) {
                const x = (cx + a) * cell, dx = Math.max(x - cam[0], 0, cam[0] - x - w), dz = Math.max(z - cam[2], 0, cam[2] - z - w); let on = dx * dx + dz * dz <= far * far;
                if (on && !tests.loose) { const y = SK.land.height(x + w / 2, z + w / 2); on = SK.m4.visibleBox(planes, x - 0.2, y - 1.2, z - 0.2, x + w + 0.2, y + 1.2, z + w + 0.2); }
                if (!on) send(); else if (!n++) from = a;
              }
              send();
            }
          });
          gl.bindVertexArray(null);
        },
      });
      engine.customs.splice(1, 0, engine.customs.pop());
    },
  });
})();
