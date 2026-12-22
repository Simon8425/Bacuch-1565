/* The photographed grounds, rocks and barks (assets/scans.bin, from tools/scans.py): two stacks of
   pictures. SK.scans.A: colour, height; SK.scans.B: slope x, slope y, roughness, how open.
   In a shader ${SK.GLSL_SCANS} gives S_<name> (which picture) and Z_<name> (metres across). */
(() => {
  'use strict';
  const SK = window.SK;
  /* two photographs a scan: the colour, and five grey pictures one above another (slope x, slope y, roughness, height, how open). A = colour and height, B = the rest */
  const JOIN = `
@group(0) @binding(0) var tC: texture_2d<f32>;
@group(0) @binding(1) var tS: texture_2d<f32>;
struct O { @location(0) a: vec4f, @location(1) b: vec4f }
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { let q = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return vec4f(q * 2.0 - 1.0, 0.0, 1.0); }
@fragment fn fs(@builtin(position) at: vec4f) -> O {
  let p = vec2i(at.xy); let n = i32(textureDimensions(tC).x);
  var g: array<f32, 5>;
  for (var i = 0; i < 5; i++) { g[i] = textureLoad(tS, vec2i(p.x, p.y + i * n), 0).r; }
  let c = textureLoad(tC, p, 0).rgb;
  let lin = select(pow((c + 0.055) / 1.055, vec3f(2.4)), c / 12.92, c <= vec3f(0.04045));
  return O(vec4f(lin, g[3]), vec4f(g[0], g[1], g[2], g[4]));
}`;
  const load = async (file, painted = []) => {
    const G = SK.gpu;
    const res = await fetch(file); if (!res.ok) throw new Error(`${file} is missing`);
    const buf = await res.arrayBuffer(), len = new DataView(buf).getUint32(0, true), meta = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, len))), N = meta.side, n = meta.scans.length, all = n + painted.length, base = 4 + len;
    const open = (r) => createImageBitmap(new Blob([new Uint8Array(buf, base + r[0], r[1])], { type: 'image/webp' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const mips = Math.log2(N) + 1;
    const make = (format) => G.texture({ width: N, height: N, layers: all, format, mips, render: true, label: file });
    const A = make('rgba8unorm-srgb'), B = make('rgba8unorm');
    const module = G.module(JOIN, 'scans-join');
    const pipe = G.device.createRenderPipeline({ layout: 'auto', vertex: { module, entryPoint: 'vs' }, fragment: { module, entryPoint: 'fs', targets: [{ format: 'rgba8unorm-srgb' }, { format: 'rgba8unorm' }] } });
    const pictures = meta.scans.map((s) => Promise.all([open(s.c), open(s.s)]));
    for (let i = 0; i < n; i++) {
      const [c, sm] = await pictures[i];
      const T = [c, sm].map((m) => { const t = G.texture({ width: m.width, height: m.height, format: 'rgba8unorm', render: true }); G.picture(t, m); m.close(); return t; });
      const enc = G.device.createCommandEncoder();
      const layer = (tex) => ({ view: tex.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1, baseMipLevel: 0, mipLevelCount: 1 }), loadOp: 'clear', storeOp: 'store' });
      const pass = enc.beginRenderPass({ colorAttachments: [layer(A), layer(B)] });
      pass.setPipeline(pipe); pass.setBindGroup(0, G.device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: T[0].createView() }, { binding: 1, resource: T[1].createView() }] }));
      pass.draw(3); pass.end(); G.queue.submit([enc.finish()]);
      T.forEach((t) => t.destroy());
    }
    painted.forEach((q, i) => { const two = q.paint(N); [A, B].forEach((t, k) => G.upload(t, two[k], N, N, n + i)); meta.scans.push({ name: q.name, size: q.size }); });
    G.generateMips(A); G.generateMips(B);
    const at = {}; meta.scans.forEach((s, i) => { at[s.name] = { layer: i, size: s.size }; });
    const keen = SK.sown && SK.sown('sharp') ? 16 : 10, wrap = (t) => G.wrapTexture(t, { array: true, wrap: 'repeat', aniso: keen });
    const a = wrap(A), b = wrap(B);
    /* by unit, as the scene's shaders expect them (08-gl) */
    const bind = (u1, u2) => { const gl = G.engine.gl; [[u1, A], [u2, B]].forEach(([u, t]) => { gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(gl.TEXTURE_2D_ARRAY, gl.adopt(t, gl.TEXTURE_2D_ARRAY, { aniso: keen })); }); };
    return { A: a, B: b, at, names: meta.scans, bind };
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
  SK.loadScans = async () => {
    SK.scans = await load('assets/scans.bin');
    /* the floor of the woods, at full size, in two stacks of its own: its numbers start at a hundred */
    SK.floorScans = await load('assets/floor.bin', [{ name: 'sward', size: 6, paint: sward }]);
    /* the scanned stones' own pictures: one to a stone, laid on by its own uv (tools/rocks/photopack.py) */
    SK.stoneScans = await load('assets/stones.bin');
    const say = (list, from) => list.map((s, i) => `const float S_${s.name} = ${i + from}.0, Z_${s.name} = ${s.size.toFixed(2)};`).join('\n');
    SK.GLSL_SCANS = say(SK.scans.names, 0) + '\n' + say(SK.floorScans.names, 100);
  };
})();
