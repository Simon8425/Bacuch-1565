/* Made things: houses, fences, carts, pots. A model is built once, in two to four levels of detail,
   and stands in the world as many times as it is put there.
     SK.models.define(name, (b, q) => ..., { reach: [near, mid], levels: [3, 2, 1], shadow, gone })
       builds one level into the mesh builder b at detail q (3 = in the hand, 0 = on the horizon)
     SK.models.put(name, { x, y, z, yaw, pitch, roll, scale, sx, sz, tint, gone })
   Levels follow the distance and the zoom; every frame the copies of each level go out in one
   draw. Nothing vanishes before it is smaller than a couple of pixels. */
(() => {
  'use strict';
  const SK = window.SK;
  const kinds = [], by = {}; let STALL = null;      /* how much sky each corner of the stalls sees, worked out beforehand (tools/bake/stanky.mjs) */
  const stall = (async () => { try { const [j, b] = await Promise.all([fetch('bake/stanky.json'), fetch('bake/stanky.bin')]); if (j.ok && b.ok) STALL = { index: await j.json(), data: new Uint8Array(await b.arrayBuffer()) }; } catch (e) { console.warn('stall shade: ' + e.message); } })();
  const M = (SK.models = {
    kinds, by, list: [], calls: 0, tris: 0,
    define(name, make, o) { const q = Object.assign({ reach: [24, 80], levels: [3, 2, 1], shadow: true, gone: 0 }, o || {}); q.reach = q.reach.map((v, i) => v * 1.7 * SK.PROFILE.far * (i ? 1 : SK.PROFILE.far));      /* each level stays until its loss is smaller than a pixel or two */
      const k = { name, make, o: q, n: kinds.length, level: [] }; kinds.push(k); by[name] = k; return k; },
    put(name, t) {
      const k = by[name]; if (!k) throw new Error('no model ' + name);
      const s = t.scale || 1, m = SK.m4.compose(SK.m4.create(), [t.x, t.y, t.z], [t.pitch || 0, t.yaw || 0, t.roll || 0], 1), sx = s * (t.sx || 1), sy = s * (t.sy || 1), sz = s * (t.sz || 1);
      for (let i = 0; i < 3; i++) { m[i] *= sx; m[4 + i] *= sy; m[8 + i] *= sz; }
      const g = typeof t.tint === 'number' ? [t.tint, t.tint, t.tint] : t.tint || [1, 1, 1], d = new Float32Array(20); d.set(m); d.set([g[0], g[1], g[2], 1], 16);
      const it = { k, d, m, big: Math.max(sx, sy, sz), gone: t.gone || 0 }; M.list.push(it); return it;
    },
    ground: (x, z) => SK.land.height(x, z),
  });

  /* where a thing touches the ground, as the ground sees it: the small squares its lowest hand falls into, each with how high it stands over that square (21a draws their shade) */
  const footOf = (g) => {
    const f = new Float32Array(g.vertices.buffer, g.vertices.byteOffset, g.vertices.byteLength >> 2), I = g.indices, b = g.bounds, wide = Math.max(b.max[0] - b.min[0], b.max[2] - b.min[2]); if (!(wide < 11)) return null; const C = Math.max(0.22, wide / 14), low = b.min[1] + 0.3, cells = new Map();
    for (let i = 0; i < I.length; i += 3) { const p = [0, 1, 2].map((k) => { const o = I[i + k] * 8; return [f[o], f[o + 1], f[o + 2]]; }); if (Math.min(p[0][1], p[1][1], p[2][1]) > low) continue;
      const n = Math.min(40, 1 + Math.ceil(Math.max(...[0, 1, 2].map((k) => Math.hypot(p[k][0] - p[(k + 1) % 3][0], p[k][1] - p[(k + 1) % 3][1], p[k][2] - p[(k + 1) % 3][2]))) / (C * 0.6)));
      for (let u = 0; u <= n; u++) for (let v = 0; v <= n - u; v++) { const s = u / n, t = v / n, q = [0, 1, 2].map((a) => p[0][a] + (p[1][a] - p[0][a]) * s + (p[2][a] - p[0][a]) * t), key = Math.floor(q[0] / C) * 8192 + Math.floor(q[2] / C); let c = cells.get(key); if (!c) cells.set(key, (c = [0, 0, 0, 0, -1e9])); if (q[1] <= low) { c[0] += q[0]; c[1] += q[2]; c[2]++; } c[4] = Math.max(c[4], q[1]); } }
    const out = []; for (const c of cells.values()) if (c[2]) out.push([c[0] / c[2], b.min[1], c[1] / c[2], C * 0.5, Math.max(0.12, Math.min(c[4] - b.min[1] + 0.2, b.max[1] - b.min[1]))]); return out.length > 160 ? null : out;
  };

  /* the meshes of one kind. The houses, which take longest, are raised while the workers shape the land (21-ground) */
  const raise = M.raise = (k, engine) => {
        if (k.level.length) return;
        k.level = (k.o.cast ? [...k.o.levels, 0] : k.o.levels).map((q_, i_) => { const b = SK.mesh(), q = q_ || 2; b.cast = i_ >= k.o.levels.length; SK.kit.seed(1000 + (k.o.airy ? [...k.name].reduce((a, c) => a * 31 + c.charCodeAt(0) & 4095, 7) : k.n) * 17); SK.kit.setDetail(q >= 3 ? 1 : q === 2 ? 0.45 : 0.25); k.make(b, q); const g = b.build(); if (k.o.airy && STALL) { const e = STALL.index[k.name + '_' + i_], u8 = new Uint8Array(g.vertices.buffer, g.vertices.byteOffset, g.vertices.byteLength); if (e && e.n === u8.length / 32) for (let v = 0; v < e.n; v++) u8[v * 32 + 27] = u8[v * 32 + 27] * STALL.data[e.at + v] / 255; else if (q >= 2) console.warn('stall shade out of date: ' + k.name + ' (node tools/bake/stanky.mjs)'); } SK.kit.setDetail(1); if (i_ === k.o.levels.length - 1) k.low = footOf(g);
          /* every face is wound the way its own normals look. The shader (08) turns the light round on a face seen from behind: one wound the other way was lit from its back, and stood black in the sun */
          if (!SK.NOWIND) { const I = g.indices, f = new Float32Array(g.vertices.buffer), n8 = new Int8Array(g.vertices.buffer); let turned = 0; for (let i = 0; i < I.length; i += 3) { const p = I[i] * 8, r = I[i + 1] * 8, t = I[i + 2] * 8, ux = f[r] - f[p], uy = f[r + 1] - f[p + 1], uz = f[r + 2] - f[p + 2], vx = f[t] - f[p], vy = f[t + 1] - f[p + 1], vz = f[t + 2] - f[p + 2], N = (k) => n8[I[i] * 32 + k] + n8[I[i + 1] * 32 + k] + n8[I[i + 2] * 32 + k]; if ((uy * vz - uz * vy) * N(12) + (uz * vx - ux * vz) * N(13) + (ux * vy - uy * vx) * N(14) < 0) { const c = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = c; turned++; } } if (i_ === 0 && turned) (SK.TURNED = SK.TURNED || {})[k.name] = [turned, I.length / 3]; }
          /* solid faces first, cut-out leaves last: the two are drawn by different programs */
          const I = g.indices, fl = g.vertices, J = new Uint32Array(I.length); let a = 0, z = I.length; for (let i = 0; i < I.length; i += 3) { if (fl[I[i] * 32 + 30] & 1) { z -= 3; J[z] = I[i]; J[z + 1] = I[i + 1]; J[z + 2] = I[i + 2]; } else { J[a++] = I[i]; J[a++] = I[i + 1]; J[a++] = I[i + 2]; } } g.indices = J; g.solid = a; if (i_ === k.o.levels.length - 1) k.last = { vertices: g.vertices, indices: J, solid: a, bounds: g.bounds }; return { b: g.bounds, geo: engine.upload(g), count: g.count, solid: g.solid }; });
        /* Houses for the distance: a smithy was a hundred and fourteen thousand triangles on four thousand points of a phone's picture. Two coarser ones are made of the last level, a corner keeping the look of the way it faced */
        if (SK.PROFILE.far < 1) { const g = k.last, r = Math.hypot(...g.bounds.max.map((v, i) => v - g.bounds.min[i])) / 2, n = g.vertices.length / 32, f = new Float32Array(g.vertices.buffer, g.vertices.byteOffset, n * 8), n8 = new Int8Array(g.vertices.buffer, g.vertices.byteOffset, n * 32), u8 = g.vertices, I = g.indices;
          if (I.length / 3 > 60) { const P = new Float32Array(n * 3); for (let i = 0; i < n; i++) { P[i * 3] = f[i * 8]; P[i * 3 + 1] = f[i * 8 + 1]; P[i * 3 + 2] = f[i * 8 + 2]; } const tag = (i) => { const o = i * 32, x = n8[o + 12], y = n8[o + 13], z = n8[o + 14], a = Math.abs(x), b = Math.abs(y), c = Math.abs(z), way = b > a * 0.8 && b > c * 0.8 ? (y > 0 ? 0 : 1) : a > c ? (x > 0 ? 2 : 3) : z > 0 ? 4 : 5; return way + 8 * (u8[o + 28] & 63) + 512 * (u8[o + 30] & 7); };
            k.coarse = []; let had = I.length / 3; for (const part of [64, 26]) { const solid = SK.coarse(P, I.subarray(0, g.solid), r / part, tag), cut = g.solid < I.length ? SK.coarse(P, I.subarray(g.solid), r / part * 0.5, tag) : null, all = (solid.idx.length + (cut ? cut.idx.length : 0)) / 3; if (all > had * 0.75 || all < 4) continue; had = all;
              const m = solid.who.length, v8 = new Uint8Array((m + (cut ? cut.who.length : 0)) * 32), vf = new Float32Array(v8.buffer); [solid, cut].forEach((q, h) => { if (q) q.who.forEach((i, v) => { const o = (v + (h ? m : 0)); v8.set(u8.subarray(i * 32, i * 32 + 32), o * 32); vf[o * 8] = q.places[v * 3]; vf[o * 8 + 1] = q.places[v * 3 + 1]; vf[o * 8 + 2] = q.places[v * 3 + 2]; }); });
              const idx = new Uint32Array(all * 3); idx.set(solid.idx); if (cut) idx.set(cut.idx.map((v) => v + m), solid.idx.length); k.coarse.push(k.level.length, r / part); k.level.push({ b: g.bounds, geo: engine.upload({ vertices: v8, indices: idx, count: idx.length, bounds: g.bounds }), count: idx.length, solid: solid.idx.length }); } } k.last = null; }
        const B = k.level[0].b; k.foot = k.low; k.low = null; k.c = B.min.map((v, i) => (v + B.max[i]) / 2); k.r = Math.hypot(...B.max.map((v, i) => v - B.min[i])) / 2; if (k.r > 3) k.o.reach[1] *= SK.PROFILE.key === 'ultra' ? 4 : 1.5;      /* a roof is its shingles and its straw: from the castle the whole village stood under brown boards (17 December); 4 ms */
  };

  SK.module({
    name: 'models', label: 'the houses', order: 36,
    async build({ gl, engine }) {
      const used = new Set(M.list.map((t) => t.k)); let n = 0; await stall;
      for (const k of used) {
        raise(k, engine);
        if (++n % 6 === 0) await new Promise((r) => setTimeout(r, 0));
      }
      const groups = [...used], buffer = gl.createBuffer();
      for (const k of groups) { k.out = k.level.map(() => []); for (const l of k.level) { gl.bindBuffer(gl.ARRAY_BUFFER, buffer); l.vao = engine.makeVao(l.geo, buffer); l.geo.vertices = l.geo.indices = null; } }
      for (const t of M.list) { t.c = SK.m4.transformPoint(t.m, t.k.c); t.r = t.k.r * t.big; }
      /* squares of ground, so that what is behind one's back is passed over in one step */
      const SQ = 48, squares = new Map(); for (const t of M.list) { const key = Math.floor(t.c[0] / SQ) * 4096 + Math.floor(t.c[2] / SQ); let s = squares.get(key); if (!s) squares.set(key, (s = { list: [], lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] })); s.list.push(t); for (let a = 0; a < 3; a++) { s.lo[a] = Math.min(s.lo[a], t.c[a] - t.r); s.hi[a] = Math.max(s.hi[a], t.c[a] + t.r); } }
      const boxes = [...squares.values()]; let data = new Float32Array(20 * 2048);
      const six = SK.m4.sixPlanes(), planesOf = (m) => SK.m4.planes(m, six);
      const inside = (pl, t) => { const c = t.c; for (let i = 0; i < pl.length; i++) { const p = pl[i]; if (p[0] * c[0] + p[1] * c[1] + p[2] * c[2] + p[3] < -t.r) return false; } return true; };
      const flush = (p, S) => {
        let total = 0; for (const k of groups) for (const a of k.out) total += a.length >> 1; if (!total) return [0, 0]; if (total * 20 > data.length) data = new Float32Array(total * 26);
        let o = 0; const runs = []; for (const k of groups) k.out.forEach((a, l) => { if (!a.length) return; const from = o; for (let i = 0; i < a.length; i += 2) if (a[i + 1] > 0.998) { data.set(a[i].d, o * 20); data[o++ * 20 + 19] = 1; } const whole = o - from; for (let i = 0; i < a.length; i += 2) if (a[i + 1] <= 0.998) { data.set(a[i].d, o * 20); data[o++ * 20 + 19] = a[i + 1]; } runs.push([k.level[l], from, whole, o - from]); });
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, o * 20), gl.STREAM_DRAW); let tris = 0;
        const one = SK.m4.create(), go = (P, l, from, m, i0, n) => { if (m < 1 || n < 1) return; gl.bindVertexArray(l.vao); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); for (let c = 0; c < 5; c++) gl.vertexAttribPointer(5 + c, 4, gl.FLOAT, false, 80, from * 80 + c * 16); gl.drawElementsInstanced(gl.TRIANGLES, n, l.geo.type, i0 * l.geo.wide, m); tris += (n / 3) * m; };
        for (const P of [S, p]) { P.use(); P.set('uModel', one).set('uTint', [1, 1, 1, 1]).set('uWindAmp', 0); for (const [l, from, whole, all] of runs) { if (P === S) go(P, l, from, whole, 0, l.solid); else { go(P, l, from, whole, l.solid, l.count - l.solid); go(P, l, from + whole, all - whole, 0, l.count); } } }
        gl.bindVertexArray(null); return [runs.length, tris];
      };
      const clear = () => { for (const k of groups) for (const a of k.out) a.length = 0; };
      let zoom = 1;
      engine.addCustom({
        name: 'models', castShadow: true, plates: true,
        draw(frame) {
          const cam = frame.camPos, pl = planesOf(frame.viewProj); zoom = SK.clamp(((frame.lod || frame.proj)[5] || 1.73) / 1.73, 0.7, 4); const points = (frame.lod || frame.proj)[5] * engine.size[1] * 0.5; clear();
          for (const s of boxes) {
            if (!SK.m4.visible(frame.planes, s.lo, s.hi)) continue;
            for (const t of s.list) { if (t.cell && !t.on) continue;
              const D = Math.hypot(t.c[0] - cam[0], t.c[1] - cam[1], t.c[2] - cam[2]) / zoom; const size_ = t.r / D; if (size_ < 0.001 || (t.k.o.gone && D > t.k.o.gone * 1.1) || !inside(pl, t)) continue;
              const d = Math.max(0, D - t.k.r * 0.5), R = t.k.o.reach; const n = t.k.o.levels.length - 1, k_ = t.k.coarse, wide = SK.clamp(t.big, 0.8, 1.6);
              /* the last level gives way to nothing when a thing is two or three pixels tall */
              const keep = t.hl === undefined ? 0 : t.hl; let l = 0; while (l < n && d > R[l] * 0.78 * wide * (l < keep ? 0.92 : 1.06)) l++;
              if (k_ && l === n) { const point = Math.max(0.1, D * zoom - t.r * 0.6) / points / t.big; for (let i = 0; i < k_.length; i += 2) if (point > k_[i + 1] * 1.1 * (keep >= k_[i] ? 0.94 : 1.06)) l = k_[i]; }      /* where a cell of its net is smaller than a point of the picture that is drawn */
              if (size_ < (keep < 0 ? 0.0017 : 0.0014) || (t.k.o.gone && D > t.k.o.gone * (keep < 0 ? 0.9 : 1))) l = -1;
              SK.handOver(t, l, frame, (at, share) => t.k.out[at].push(t, share));
            }
          }
          const p = engine.programs.litInst, S = engine.programs.litSolid; for (const P of [p, S]) { P.use(); engine.bindFrame(P); P.set('uAlbedo', 8).set('uSurface', 9).set('uMatInfo', engine.matInfo).set('uReed', 13).set('uGN', 12); } gl.activeTexture(gl.TEXTURE12); gl.bindTexture(gl.TEXTURE_2D, (SK.GROUND && SK.GROUND.chance) || null); gl.activeTexture(gl.TEXTURE13); gl.bindTexture(gl.TEXTURE_2D_ARRAY, engine.textures.reed); p.use().set('uFoliage', 10);
          gl.disable(gl.CULL_FACE); const o = flush(p, S); M.calls = o[0]; M.tris = o[1]; gl.activeTexture(gl.TEXTURE13); gl.bindTexture(gl.TEXTURE_2D_ARRAY, null); engine.stats.drawCalls += o[0]; engine.stats.triangles += o[1];
        },
        drawShadow(frame, vp, index) {
          const pl = planesOf(vp), cam = frame.camPos; clear();
          for (const s of boxes) { if (!SK.m4.visible(pl, s.lo, s.hi)) continue; for (const t of s.list) { if (t.cell && (index > 0 || !t.near)) continue; if (!t.k.o.shadow || (frame.roofs && t.k.o.airy) /* a sheet on four poles is open on every side: it throws a shadow but makes no dark room */ || (frame.roofs && t.r < 1.3) /* a bench or a barrel under the eaves: between it and the roof there is air, and the map of heights, which knows one top and one underside, would make a pillar of it */ || t.r < [0.05, 0.12, 0.35, 1.2][index] || !inside(pl, t)) continue; const n = t.k.o.levels.length; /* near by a thing throws the shadow of the very mesh one sees: a coarser one stands a finger's breadth before the stones and darkens them in blocks */
              let seen = n - 1; if (index < 2) { const d = Math.max(0, Math.hypot(t.c[0] - cam[0], t.c[1] - cam[1], t.c[2] - cam[2]) / zoom - t.k.r * 0.5), R = t.k.o.reach, wide = SK.clamp(t.big, 0.8, 1.6); seen = 0; while (seen < n - 1 && d > R[seen] * 0.78 * wide * 1.06 + 1.5) seen++; }      /* by its distance: this map is painted before the picture has chosen */
              t.k.out[index < 2 && seen && t.k.o.cast ? n : seen].push(t, 1); } }
          const p = engine.programs.depthInst, S = engine.programs.depthSolid; p.use().set('uViewProj', vp).set('uTime', frame.time).set('uWind', frame.wind).set('uFoliage', 10); S.use().set('uViewProj', vp);
          /* both programs write depth alone: colour buffers off for them, or Direct3D refuses the draw ("active draw buffers with missing fragment shader outputs", known issue 11) */
          gl.drawBuffers([gl.NONE]);      /* every caller binds a depth-only framebuffer of its own (the sun's sheets, the lamps', the roofs'), so this is never the screen; no asking the driver what is bound, which waits for it */
          const o = flush(p, S); engine.stats.shadowCalls += o[0]; engine.stats.shadowTriangles += o[1];
        },
      });
    },
  });
})();
