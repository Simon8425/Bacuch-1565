/* The photographed grounds, rocks and barks (assets/scans.bin, from tools/scans.py): two stacks of
   pictures. SK.scans.A: colour, height; SK.scans.B: slope x, slope y, roughness, how open.
   In a shader ${SK.GLSL_SCANS} gives S_<name> (which picture) and Z_<name> (metres across). */
(() => {
  'use strict';
  const SK = window.SK;
  const JOIN = `
precision highp float; uniform sampler2D uC, uS; uniform float uWhich; out vec4 o;
void main(){ ivec2 p = ivec2(gl_FragCoord.xy); int n = textureSize(uC, 0).x; vec4 g; for (int i = 0; i < 5; i++) { float v = texelFetch(uS, ivec2(p.x, p.y + i * n), 0).r; if (i < 3) g[i] = v; else if (i == 3 && uWhich < 0.5) g.a = v; else if (i == 4 && uWhich > 0.5) g.a = v; }
  if (uWhich > 0.5) { o = g; return; } vec3 c = texelFetch(uC, p, 0).rgb; o = vec4(mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)), g.a); }`;
  const load = async (gl, file, painted = []) => {
    const res = await fetch(file); if (!res.ok) throw new Error(`${file} is missing`);
    const buf = await res.arrayBuffer(), len = new DataView(buf).getUint32(0, true), meta = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, len))), N = meta.side, n = meta.scans.length, all = n + painted.length, base = 4 + len;
    const open = (r) => createImageBitmap(new Blob([new Uint8Array(buf, base + r[0], r[1])], { type: 'image/webp' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const aniso = SK.sown && SK.sown('sharp') ? 16 : 10, stackA = SK.pack.stack(gl, { size: N, layers: all, srgb: true, aniso }), stackB = SK.pack.stack(gl, { size: N, layers: all, aniso }), A = stackA.tex, B = stackB.tex;      /* packed, a layer at a time (01b) */
    const p = new SK.Program(gl, SK.GLSL_FULLSCREEN_VS, JOIN, 'scans-join'), vao = gl.createVertexArray(), T = [0, 1].map(() => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST); return t; });
    const pictures = meta.scans.map((s) => Promise.all([open(s.c), open(s.s)]));
    for (let i = 0; i < n; i++) {
      const pair = await pictures[i]; gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      for (const k of [0, 1]) { gl.activeTexture(gl.TEXTURE0 + k); gl.bindTexture(gl.TEXTURE_2D, T[k]); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, pair[k]); pair[k].close(); }
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
      [stackA, stackB].forEach((s, w) => s.draw(i, () => { gl.bindVertexArray(vao); p.use().set('uC', 0).set('uS', 1).set('uWhich', w); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, T[0]); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, T[1]); gl.drawArrays(gl.TRIANGLES, 0, 3); }));
    }
    gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, null); for (const k of [0, 1]) { gl.activeTexture(gl.TEXTURE0 + k); gl.bindTexture(gl.TEXTURE_2D, null); gl.deleteTexture(T[k]); }
    painted.forEach((q, i) => { const two = q.paint(N); [stackA, stackB].forEach((s, k) => s.put(n + i, two[k])); meta.scans.push({ name: q.name, size: q.size }); });
    stackA.finish(); stackB.finish(); gl.enable(gl.DEPTH_TEST);
    const at = {}; meta.scans.forEach((s, i) => { at[s.name] = { layer: i, size: s.size }; });
    return { A, B, at, names: meta.scans, relay(layer, pair) { [stackA, stackB].forEach((s, k) => { s.put(layer, pair[k]); s.finish(); }); }, bind(unitA, unitB) { gl.activeTexture(gl.TEXTURE0 + unitA); gl.bindTexture(gl.TEXTURE_2D_ARRAY, A); gl.activeTexture(gl.TEXTURE0 + unitB); gl.bindTexture(gl.TEXTURE_2D_ARRAY, B); } };
  };
  /* Six metres of meadow seen from straight above, tuft by tuft and blade by blade, for the grass far off (20-terrain.js, "the standing sward").
     First picture: how high it stands at each point (alpha). Second: the dice of the tuft, dead straw or living leaf, how far up its blade, how deep among the others */
  const sward = (N) => {
    const r = SK.rng(4711), Z = 6, px = N / Z, H = new Float32Array(N * N), A = new Uint8Array(N * N * 4), B = new Uint8Array(N * N * 4), q = N - 1;
    for (let i = 0; i < N * N; i++) { B[i * 4] = 128; B[i * 4 + 1] = 120; }
    const M = Math, blade = (x0, z0, wx, wz, high, reach, bend, wide, dice, straw, top) => {
      const steps = M.max(3, M.ceil(reach * 0.85));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps, c = M.cos(bend * t), d = M.sin(bend * t), u = t * (0.35 + 0.65 * t) * reach, x = x0 + (wx * c - wz * d) * u, z = z0 + (wx * d + wz * c) * u, y = high * (t < top ? M.sin(t / top * 1.5708) : 1 - 0.9 * M.pow((t - top) / (1 - top), 1.6) * (1 - top)), w = wide * (1 - t * t * t) + 0.5, ww = w * w, tip = t * 255, i0 = M.floor(x - w), i1 = x + w, k1 = z + w;
        for (let k = M.floor(z - w); k <= k1; k++) for (let i = i0; i <= i1; i++) {
          const ex = i + 0.5 - x, ez = k + 0.5 - z, e = ex * ex + ez * ez; if (e > ww) continue; const o = (k & q) * N + (i & q), h = y * (1 - 0.05 * e / ww); if (h <= H[o]) continue;
          H[o] = h; const p = o * 4; B[p] = dice; B[p + 1] = straw; B[p + 2] = tip;
        }
      }
    };
    /* the undergrowth: short blades, clover and straw lying anyhow, so no bare floor is seen between the tufts */
    for (let b = 0; b < 26000; b++) { const a = r() * 6.2832; blade(r() * N, r() * N, M.cos(a), M.sin(a), 0.10 + 0.22 * r() * r(), (0.03 + 0.08 * r()) * px, (r() - 0.5) * 1.6, (0.0030 + 0.0030 * r()) * px, M.floor(r() * 256), r() < 0.34 ? 190 + r() * 65 : r() * 70, 0.6 + 0.3 * r()); }
    const cells = 27; for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) {
      const cx = (i + 0.5 + (r() - 0.5) * 1.3) / cells * N, cz = (j + 0.5 + (r() - 0.5) * 1.3) / cells * N, tall = 0.36 + 0.64 * M.pow(r(), 1.1), dice = M.floor(r() * 256), dead = r() < 0.17 ? 0.8 : 0.12 + 0.22 * r(), foot = (0.035 + 0.085 * r()) * px, main = r() * 6.2832, one = 0.3 + 0.9 * r(), n = 34 + M.floor(r() * 30);
      for (let b = 0; b < n; b++) {
        const out = M.sqrt(r()), a0 = r() * 6.2832, a = a0 + (r() - 0.5) * 2.4; let wx = M.cos(a) + M.cos(main) * one, wz = M.sin(a) + M.sin(main) * one; const l = M.hypot(wx, wz) || 1; wx /= l; wz /= l;
        blade(cx + M.cos(a0) * out * foot, cz + M.sin(a0) * out * foot, wx, wz, tall * (0.5 + 0.5 * r()) * (1 - 0.25 * out), (0.03 + 0.20 * r() * (0.35 + 0.75 * out)) * px, (r() - 0.5) * 1.5, (0.0030 + 0.0030 * r()) * px, M.max(0, M.min(255, dice + (r() - 0.5) * 60)), r() < dead ? 200 + r() * 55 : r() * 60, 0.6 + 0.34 * r());
      }
    }
    /* how deep a point lies below what stands around it: two runs of a running mean */
    const R = Math.round(0.07 * px), mean = new Float32Array(N * N), one = new Float32Array(N * N), w = 1 / (2 * R + 1);
    for (let j = 0; j < N; j++) { let m = 0; for (let i = -R; i <= R; i++) m += H[j * N + (i & q)]; for (let i = 0; i < N; i++) { one[j * N + i] = m * w; m += H[j * N + ((i + R + 1) & q)] - H[j * N + ((i - R) & q)]; } }
    for (let i = 0; i < N; i++) { let m = 0; for (let j = -R; j <= R; j++) m += one[(j & q) * N + i]; for (let j = 0; j < N; j++) { mean[j * N + i] = m * w; m += one[((j + R + 1) & q) * N + i] - one[((j - R) & q) * N + i]; } }
    for (let i = 0; i < N * N; i++) { A[i * 4 + 3] = Math.min(255, H[i] * 255); B[i * 4 + 3] = Math.max(0, Math.min(255, 255 * (0.62 + (H[i] - mean[i]) * 1.5))); }
    return [A, B];
  };
  /* black-brown woodland earth on whatever it has been splashed against: its lumps from the photograph, never its colour (that was of red loam, and on a sunlit trunk it stood pink). Seen from the side the
     steep face looks to, else it ran down it in long smears */
  const MOULD = `
vec3 sk_mould(highp sampler2DArray t, vec3 P, vec3 n, vec3 a, vec3 b){
  vec3 w = abs(n); vec2 q, x, y; if (w.y > 0.55) { q = P.xz; x = a.xz; y = b.xz; } else if (w.x > w.z) { q = P.zy; x = a.zy; y = b.zy; } else { q = P.xy; x = a.xy; y = b.xy; }
  const vec3 l = vec3(0.3, 0.6, 0.1); float m = max(dot(textureLod(t, vec3(q / Z_humus, S_humus), 9.0).rgb, l), 0.004), v = dot(textureGrad(t, vec3(q / Z_humus, S_humus), x / Z_humus, y / Z_humus).rgb, l);
  return vec3(0.070, 0.053, 0.036) * clamp(pow(v / m, 0.9), 0.35, 2.0);
}`;
  SK.loadScans = async (gl) => {
    SK.scans = await load(gl, 'assets/scans.bin');
    /* the floor of the woods, at full size, in two stacks of its own: its numbers start at a hundred */
    SK.floorScans = await load(gl, 'assets/floor.bin', [{ name: 'sward', size: 6, paint: sward }]);
    /* the scanned stones' own pictures: one to a stone, laid on by its own uv (tools/rocks/photopack.py) */
    SK.stoneScans = await load(gl, 'assets/stones.bin');
    const say = (list, from) => list.map((s, i) => `const float S_${s.name} = ${i + from}.0, Z_${s.name} = ${s.size.toFixed(2)};`).join('\n');
    SK.GLSL_SCANS = say(SK.scans.names, 0) + '\n' + say(SK.floorScans.names, 100) + MOULD;
  };
})();
