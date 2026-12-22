/* THE MOUNTAINS. Everything beyond three kilometres that can be seen from the valley, as it stands there in truth: Kráľova hoľa in the east, Fabova hoľa and the Vepor hills in the south, the ridge of the
   Low Tatras close by in the north. One mesh from heights measured from space (tools/land/hory.py, assets/hory2.bin), woods and meadows where they lie, and the shade one mountain throws on the next worked out
   beforehand for each hour of the day.
   It is drawn after the sky and before the water, onto whatever of the sky is left: all of it at one and the same depth, that of a thing 3400 metres off, the nearest first and nothing laid over what is there (the file holds them the other way round: painted so, every ridge was worked out that the next one hid), so it needs no finer measure of depth than the rest of the world has.
   A frame pays for it only where a mountain is really seen. */
(() => {
  'use strict';
  const SK = window.SK;
  const VS = `
layout(location = 0) in vec3 aPos;     /* x and z in two metres, y in eighths of one */
layout(location = 1) in vec2 aLean;
layout(location = 2) in vec4 aLies;    /* wood, plough, bare rock, how much sky */
layout(location = 3) in vec4 aSun;     /* sun by day, in the evening, in the morning; height in a strip of tree tops, 0 on the ground itself */
uniform mat4 uViewProj; uniform vec3 uHour;
out vec3 vPos; out vec2 vLean; out vec4 vLies; out float vSun, vTop;
void main(){ vPos = aPos * vec3(2.0, 0.125, 2.0); vLean = aLean; vLies = aLies; vSun = dot(aSun.xyz, uHour); vTop = aSun.w; gl_Position = uViewProj * vec4(vPos, 1.0); }`;
  const FS = `
${SK.GLSL_FRAME}
${SK.GLSL_LIGHTING}
in vec3 vPos; in vec2 vLean; in vec4 vLies; in float vSun, vTop;
float h2(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
/* A wooded slope across a valley: row over row of tree tops, each before the foot of the next. Laid out by the direction from the village and by height, so it stands still when one walks. x: how light, y: which tree */
/* much: how many of the places for a tree have one (1 in the wood, few on a meadow); w of the answer: whether there is a tree here at all */
vec4 rows(float turn, float y, float wide, float pointed, float much){
  /* every tree stands where it stands, higher or lower on the slope than its neighbour: in even rows, however bent, the far woods showed the lines of a thumb */
  vec2 g = vec2(turn / wide, y / (wide * 0.62)); float r0 = floor(g.y); vec4 c = vec4(0.30, 0.5, 0.0, 0.0);
  for (int k = -1; k < 4; k++) { float row = r0 - float(k), x0 = floor(g.x + h2(vec2(row, 7.0)) * 17.0), fx = g.x + h2(vec2(row, 7.0)) * 17.0 - x0;
    for (int e = -1; e < 2; e++) { float i = x0 + float(e); vec2 q = vec2(i, row); float one = h2(q), foot = (h2(q + 57.0) - 0.5) * 1.6, tall = 1.1 + 1.7 * one * one, up = (g.y - row - foot) / tall, half_ = 0.40 + 0.36 * h2(q + 13.0), s = (fx - float(e) - h2(q + 31.0)) / half_, w = mix(sqrt(max(1.0 - pow(abs(up * 2.0 - 0.9) * 0.9, 2.0), 0.0)), (1.0 - up) * 1.10, pointed);
      if (up > 0.0 && up < 1.0 && abs(s) < w && h2(q + 91.0) < much) c = vec4(mix(0.42, 1.0, smoothstep(0.0, 0.80, up)) * (1.0 - 0.22 * s * s), one, s / max(w, 0.2), 1.0); } }      /* the lowest stands nearest: it comes last and has its way */
  return c;
}
void main(){
  vec3 d = vPos - uCamPos; float dist = length(d); vec3 V = d / dist, N = normalize(vec3(vLean.x, sqrt(max(1.0 - dot(vLean, vLean), 0.05)), vLean.y));
  float px = dist * length(vec2(dFdx(V.x) + dFdx(V.z), dFdy(V.y))) * 0.7 + 1e-3, sea = vPos.y + 580.0 + dot(vPos.xz, vPos.xz) * 6.8e-8; sea = 600.0 + (sea - 600.0) / (1.0 + 0.12 * smoothstep(3000.0, 5200.0, length(vPos.xz)));      /* metres to a pixel; height over the sea */
  /* gullies and spurs finer than the mesh */
  vec2 g = vec2(0.0); float cut = 0.0, w = 1.0, f = 0.0042; for (int i = 0; i < 5; i++) { float seen_ = 1.0 - smoothstep(0.18, 0.5, px * f); if (seen_ <= 0.0) break; vec2 q = vPos.xz * f; q += n2(q * 0.7 + 3.0) * 1.3; float c = abs(n2(q) * 2.0 - 1.0), cx = abs(n2(q + vec2(0.12, 0.0)) * 2.0 - 1.0), cz = abs(n2(q + vec2(0.0, 0.12)) * 2.0 - 1.0); g += vec2(cx - c, cz - c) * w * seen_; cut += (1.0 - c) * w * 0.33 * seen_; w *= 0.70; f *= 2.1; }
  float big = n2(vPos.xz * 0.0021 + 4.0), mid = n2(vPos.xz * 0.011 + 9.0), fine = n2(vPos.xz * 0.045 + 2.0);
  float wood = smoothstep(0.44, 0.56, vLies.x + ((mid - 0.5) * 0.5 + (fine - 0.5) * 0.34) * smoothstep(0.03, 0.3, vLies.x) * (1.0 - smoothstep(0.80, 0.98, vLies.x)));
  wood *= 1.0 - smoothstep(1500.0, 1610.0, sea + (mid - 0.5) * 120.0 + (cut - 0.5) * 60.0);      /* the treeline of the Low Tatras */
  N = normalize(N - vec3(g.x, 0.0, g.y) * mix(0.85, 0.40, wood));
  /* what grows where: spruce high up and in the cold folds, beech and maple on the lower, sunnier ribs */
  float spruce = smoothstep(0.36, 0.60, big * 0.5 + mid * 0.28 + smoothstep(700.0, 1150.0, sea) * 0.55 - 0.18 * N.z + cut * 0.06);
  vec3 tree = mix(vec3(0.050, 0.062, 0.0225), vec3(0.0270, 0.0385, 0.0195), spruce) * (0.82 + 0.36 * mid);
  { float st_ = n2(vPos.xz * 0.0075 + 3.0) * 0.6 + n2(vPos.xz * 0.021 + 8.0) * 0.4; tree *= mix(0.66, 1.38, smoothstep(0.30, 0.70, st_)); }      /* stands, as on the near slopes (25-forest) */
  float glade_ = n2(vPos.xz * vec2(0.0062, 0.0090) + 11.0) * 0.6 + mid * 0.28 + fine * 0.12, deepIn_ = smoothstep(0.5, 0.9, vLies.x); wood *= 1.0 - smoothstep(0.645, 0.675, glade_) * deepIn_;      /* and their fellings and glades */
  /* THE MEADOWS. They lay there as pale blots with an edge cut by a knife (owner, 17 December). Land here is in strips, let down the slope from father to sons, with balks between them where hazel and wild cherry grow; some are mown, some
     ripe, some grazed. A wood ends tree by tree, and its shade lies on the grass before it; here and there one old tree stands alone */
  vec2 part_ = vec2(vPos.x * 0.8 + vPos.z * 0.6, vPos.z * 0.8 - vPos.x * 0.6) / vec2(64.0, 190.0) + (big - 0.5) * 2.2, m_ = floor(part_), in2_ = part_ - m_, off_ = min(in2_, 1.0 - in2_) * vec2(64.0, 190.0); float strip = h2(m_), under_ = h2(m_ + 17.0);
  float balk = max(smoothstep(6.0, 2.0, off_.x) * step(0.45, h2(vec2(m_.x + step(0.5, in2_.x), m_.y) + 41.0)), smoothstep(6.0, 2.0, off_.y) * step(0.35, h2(vec2(m_.x, m_.y + step(0.5, in2_.y)) + 73.0))) * smoothstep(0.35, 0.6, fine * 0.6 + h2(m_ + 5.0) * 0.4);
  float alone = 0.012 + 0.07 * smoothstep(0.6, 0.85, mid) + 0.45 * balk, full_ = wood, near_ = mix(smoothstep(0.26, 0.46, vLies.x + (mid - 0.5) * 0.5 + (fine - 0.5) * 0.34), smoothstep(0.700, 0.672, glade_), deepIn_) * (1.0 - wood);
  float turn = atan(vPos.z, vPos.x), ring = exp2(floor(log2(length(vPos.xz) / 2800.0)) ) * 2800.0 * 1.4, wide = mix(9.5, 6.5, spruce), far_ = smoothstep(0.30, 0.85, px / 7.5);      /* single trees are told apart down to two points' width: cut off sooner, the ridge at the head of the valley was a smear */
  vec4 top = far_ < 1.0 ? rows(turn * ring, vPos.y + 3.0 * mid, 7.5, spruce, mix(alone * (1.0 - smoothstep(1330.0, 1480.0, sea)), 1.0, full_)) : vec4(0.6, 0.5, 0.0, 0.0);
  wood = mix(max(top.w, smoothstep(0.55, 0.85, full_)), full_, far_); float lit_ = mix(top.x, 0.62, far_) * mix(0.75 + 0.5 * top.y, 1.0, far_);
  { vec3 side = normalize(vec3(-vPos.z, 0.0, vPos.x)); N = normalize(N + side * top.z * 0.55 * wood * (1.0 - far_)); }
  if (vTop > 0.0) {      /* the tops along a crest: pointed or round, none as tall as its neighbour */
    float q = turn * ring / mix(9.5, 6.5, spruce), best = 0.0; q += (n2(vec2(q * 0.21, 3.0)) - 0.5) * 5.0 + (n2(vec2(q * 0.63, 9.0)) - 0.5) * 1.3; for (int k = 0; k < 2; k++) { float x = q * (k == 0 ? 1.0 : 1.37) + float(k) * 0.5, one = h2(vec2(floor(x), 3.0 + float(k))), tall = mix(0.30, 1.0, one * one * one) * mix(0.75, 1.0, n2(vec2(q * 0.09, 1.0))), up = vTop / tall, s = abs(fract(x) - 0.5) * 2.0; if (up < 1.0 && s < mix(sqrt(max(1.0 - up * up, 0.0)), (1.0 - up) * 1.1, spruce)) best = max(best, 0.55 + 0.45 * up); }
    if (best <= 0.0) discard; wood = 1.0; lit_ = best;
  }
  /* a wood has its grain at any distance: where single trees are finer than a pixel, stands and gaps between them are not */
  { float s0 = exp2(floor(log2(px * 3.0))), t_ = smoothstep(0.0, 1.0, log2(px * 3.0 / s0)); vec2 q = vec2(turn * ring, vPos.y * 1.6); float a_ = n2(q / s0) * 0.6 + n2(q / s0 * 0.43 + 5.0) * 0.4, b_ = n2(q / (2.0 * s0)) * 0.6 + n2(q / (2.0 * s0) * 0.43 + 5.0) * 0.4; lit_ *= mix(1.0, 0.55 + 0.9 * mix(a_, b_, t_), far_ * 0.85); }
  /* meadows in stripes and patches, mown, ripe and grazed; on the bald tops a short brown grass with dwarf pine creeping up the hollows */
  float hole = smoothstep(1330.0, 1500.0, sea + (mid - 0.5) * 100.0);
  vec3 grass = mix(vec3(0.050, 0.074, 0.0245), vec3(0.078, 0.088, 0.034), smoothstep(0.25, 0.8, mid * 0.6 + fine * 0.4)); grass = mix(grass, strip > 0.86 ? vec3(0.112, 0.098, 0.047) : strip > 0.4 ? vec3(0.068, 0.084, 0.031) : vec3(0.052, 0.075, 0.0245), 0.75 * max(smoothstep(0.15, 0.6, vLies.y), 0.62 * smoothstep(0.35, 0.5, h2(floor(m_ * 0.25) + 3.0))));
  { float lane_ = floor(in2_.x * (3.0 + floor(under_ * 4.0))), tone_ = h2(m_ * 7.0 + lane_); grass *= mix(1.0, 0.80 + 0.40 * tone_, smoothstep(0.3, 0.5, under_) * (1.0 - smoothstep(4.0, 12.0, px))); grass = mix(grass, vec3(0.036, 0.050, 0.019), 0.65 * balk); grass *= 1.12 * (1.0 - 0.45 * near_); }
  vec3 alp = mix(vec3(0.058, 0.070, 0.029), vec3(0.080, 0.078, 0.038), smoothstep(0.3, 0.7, fine * 0.5 + mid * 0.5)); alp = mix(alp, vec3(0.026, 0.037, 0.0185), 0.85 * smoothstep(0.52, 0.66, cut * 0.75 + mid * 0.45) * (1.0 - smoothstep(1650.0, 1850.0, sea))); alp = mix(alp, vec3(0.12, 0.118, 0.108), clamp(vLies.z * 1.6 + 0.5 * smoothstep(0.62, 0.40, N.y), 0.0, 0.85));
  /* a sward is never one flat paint: tussocks, paths of cattle, single bushes in it, each as fine as the eye can still hold it */
  { float s0 = exp2(floor(log2(max(px, 0.4) * 2.5))), t_ = clamp(log2(max(px, 0.4) * 2.5 / s0), 0.0, 1.0); vec2 q = vPos.xz; float a_ = n2(q / s0) * 0.55 + n2(q / s0 * 0.41 + 5.0) * 0.45, b_ = n2(q / (2.0 * s0)) * 0.55 + n2(q / (2.0 * s0) * 0.41 + 5.0) * 0.45, n_ = mix(a_, b_, t_); grass *= 0.62 + 0.76 * n_; alp *= 0.66 + 0.68 * n_; grass = mix(grass, vec3(0.024, 0.036, 0.015), 0.8 * smoothstep(0.72, 0.80, n2(q / 13.0 + 31.0) * 0.6 + n2(q / 47.0 + 3.0) * 0.4)); }
  vec3 a = mix(mix(grass, alp, hole), tree * 1.25, wood);
  float hollow = 1.0 - 0.18 * smoothstep(0.45, 0.9, cut);
  /* what the mountain is: the engine lights it and lays the air before it. lit_ is how light each crown stands over the dark between them */
  sk_write(a * mix(1.0, 0.45 + 0.85 * lit_, wood), 1.0, N, 0.0, 0, 0.97, 0.0, vSun, vLies.w * hollow * mix(1.0, 0.45 + 0.55 * lit_, wood), vPos);
}`;
  SK.module({
    name: 'mountains', label: 'the mountains', order: 11,
    async build({ gl, engine }) {
      const res = await fetch('assets/hory2.bin'); if (!res.ok) { console.warn('assets/hory2.bin is missing: no mountains'); return; }
      const buf = await res.arrayBuffer(), n = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), at = 4 + n, points = new Uint8Array(buf, at, head.points * 16), idx = new Uint32Array(buf, at + head.points * 16, head.indices).slice();
      for (let k = 0; k < 40; k++) for (let a = head.cuts[k], b = head.cuts[k + 1] - 3; a < b; a += 3, b -= 3) for (let e = 0; e < 3; e++) { const t = idx[a + e]; idx[a + e] = idx[b + e]; idx[b + e] = t; }
      const program = new SK.Program(gl, VS, FS, 'mountains'), vao = gl.createVertexArray(); gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
      for (const [l, c, type, norm, o] of [[0, 3, gl.SHORT, false, 0], [1, 2, gl.BYTE, true, 6], [2, 4, gl.UNSIGNED_BYTE, true, 8], [3, 4, gl.UNSIGNED_BYTE, true, 12]]) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, c, type, norm, 16, o); }
      gl.bindVertexArray(null);
      /* forty sectors, each with the box it fills: what the camera does not face is not drawn */
      const s16 = new Int16Array(points.buffer, at, head.points * 8), box = [];
      for (let k = 0; k < 40; k++) { const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (let i = head.cuts[k]; i < head.cuts[k + 1]; i++) { const p = idx[i] * 8; for (let e = 0; e < 3; e++) { const v = s16[p + e] * (e === 1 ? 0.125 : 2); if (v < b[e]) b[e] = v; if (v > b[e + 3]) b[e + 3] = v; } } box.push(b); }
      const inSight = (m, b) => { for (const [r, s] of [[0, 1], [0, -1], [1, 1], [1, -1]]) { let d = m[15] + s * m[12 + r]; for (let e = 0; e < 3; e++) { const c = m[e * 4 + 3] + s * m[e * 4 + r]; d += c * (c > 0 ? b[e + 3] : b[e]); } if (d < 0) return false; } return true; };
      const hour = (name) => head.hours.map((h) => (h === name ? 1 : 0));
      SK.MOUNTAINS = {
        draw(frame) {
          if (SK.NOHILLS) return; let on = false;
          for (let k = 0; k < 40; k++) {
            const from = head.cuts[k], much = head.cuts[k + 1] - from; if (!much || !inSight(frame.viewProj, box[k])) continue;
            if (!on) { on = true; program.use(); engine.bindFrame(program); const h = frame.sky.hours ? head.hours.map((n) => frame.sky.hours[n] || 0) : hour(frame.sky.name); program.set('uHour', h.some((v) => v) ? h : [1, 0, 0]); gl.bindVertexArray(vao); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.depthFunc(gl.LESS); }
            gl.drawElements(gl.TRIANGLES, much, gl.UNSIGNED_INT, from * 4); engine.stats.drawCalls++; engine.stats.triangles += much / 3;
          }
          if (on) { gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE); gl.bindVertexArray(null); }
        },
      };
      engine.addCustom({ name: 'mountains', late: true, draw: (frame) => SK.MOUNTAINS.draw(frame) });
    },
  });
})();
