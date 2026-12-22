/* The light of the whole valley, worked out once: the land is cut into cells two metres wide and
   two and a half high, every crown and roof is written into them, and light is swept down through
   them from nine directions of the sky (how much of the sky a place sees) and from the sun (the
   woods' own shade past the reach of the sun's maps). */
(() => {
  'use strict';
  const SK = window.SK;
  const G = SK.gpu;
  const CELL = 2, RISE = 2.5, LEVELS = 16;

  SK.createWorldPart = (engine) => {
    const device = G.device;
    const blankGround = G.texture({ width: 1, height: 1, format: 'r32float' });
    const blankVol = G.texture({ width: 1, height: 1, depth: 1, dimension: '3d' });
    G.upload(blankVol, new Uint8Array([255, 255, 0, 255]), 1, 1);

    let nx = 0, nz = 0, x0 = 0, z0 = 0, sigma = null, sky = null, far = null, out = null, built = false, sunDone = null, job = null;

    /* one sweep of the light from direction d (d.y > 0): what comes through to each cell */
    const sweep = (d, T, from = LEVELS - 1, to = 0) => {
      const L = RISE / d[1], ox = d[0] * L / CELL, oz = d[2] * L / CELL, layer = nx * nz;
      const sx = Math.floor(ox), sz = Math.floor(oz), fx = ox - sx, fz = oz - sz;
      const w00 = (1 - fx) * (1 - fz), w10 = fx * (1 - fz), w01 = (1 - fx) * fz, w11 = fx * fz;
      for (let k = from; k >= to; k--) {
        const at = k * layer, up = (k + 1) * layer, top = k === LEVELS - 1;
        for (let j = 0; j < nz; j++) {
          const j0 = Math.min(nz - 1, Math.max(0, j + sz)), j1 = Math.min(nz - 1, Math.max(0, j + sz + 1));
          for (let i = 0; i < nx; i++) {
            const c = at + j * nx + i, s = sigma[c];
            let above = 1;
            if (!top) {
              const i0 = i + sx < 0 ? 0 : i + sx >= nx ? nx - 1 : i + sx, i1 = i0 + 1 >= nx ? i0 : i0 + 1;
              above = T[up + j0 * nx + i0] * w00 + T[up + j0 * nx + i1] * w10 + T[up + j1 * nx + i0] * w01 + T[up + j1 * nx + i1] * w11;
            }
            T[c] = s > 0 ? above * Math.exp(-s * L) : above;
          }
        }
      }
    };

    const send = (tex) => {
      G.queue.writeTexture({ texture: tex }, out, { bytesPerRow: nx * 4, rowsPerImage: nz }, [nx, nz, LEVELS]);
    };

    const world = {
      ground: blankGround, volume: blankVol,
      frame(set) {
        set('vol', x0, z0, CELL, RISE);
        set('volSize', nx || 1, nz || 1, LEVELS, built ? 1 : 0);
      },
      /* the land's own heights, for the materials and the sky's volume */
      setGround(H, N, step, gx0, gz0) {
        const tex = G.texture({ width: N, height: N, format: 'r32float', label: 'ground heights' });
        G.upload(tex, H, N, N, 0, 0, 4);
        this.ground = tex;
        this.map = { H, N, step, x0: gx0, z0: gz0 };
        if (engine.setHeightMap) engine.setHeightMap(tex, gx0, gz0, step, N);
      },
      height(x, z) {
        const m = this.map; if (!m) return 0;
        const i = Math.max(0, Math.min(m.N - 1, Math.round((x - m.x0) / m.step))), j = Math.max(0, Math.min(m.N - 1, Math.round((z - m.z0) / m.step)));
        return m.H[j * m.N + i];
      },

      async build(ctx) {
        const m = this.map; if (!m) return;
        const side = m.N * m.step;
        x0 = m.x0 - m.step / 2; z0 = m.z0 - m.step / 2;
        nx = nz = Math.round(side / CELL);
        const layer = nx * nz;
        sigma = new Float32Array(layer * LEVELS);
        const base = new Float32Array(layer);
        for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) base[j * nx + i] = this.height(x0 + (i + 0.5) * CELL, z0 + (j + 0.5) * CELL);
        /* crowns */
        const trees = (SK.trees && SK.trees.list) || [], lib = (SK.trees && SK.trees.lib && SK.trees.lib.trees) || [];
        for (const t of trees) {
          const v = lib[t.v]; if (!v) continue;
          const name = v.name || '', s = t.s || 1, H = (v.height || 10) * s, R = (v.radius || 3) * s * (t.g || 1);
          if (/snag|dead/.test(name)) continue;
          const bush = /bush|shrub|hazel/.test(name) || H < 3.5;
          const needles = /spruce|fir|pine/.test(name + (v.species || ''));
          const thick = needles ? 0.42 : bush ? 0.45 : 0.3;
          const cy = t.y + H * (bush ? 0.5 : needles ? 0.55 : 0.66), ry = H * (bush ? 0.5 : needles ? 0.45 : 0.34);
          const i0 = Math.max(0, Math.floor((t.x - R - x0) / CELL)), i1 = Math.min(nx - 1, Math.floor((t.x + R - x0) / CELL));
          const j0 = Math.max(0, Math.floor((t.z - R - z0) / CELL)), j1 = Math.min(nz - 1, Math.floor((t.z + R - z0) / CELL));
          for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
            const dx = (x0 + (i + 0.5) * CELL - t.x) / R, dz = (z0 + (j + 0.5) * CELL - t.z) / R, h2 = dx * dx + dz * dz;
            if (h2 > 1) continue;
            const g = base[j * nx + i];
            for (let k = Math.max(0, Math.floor((cy - ry - g) / RISE)); k <= Math.min(LEVELS - 1, Math.floor((cy + ry - g) / RISE)); k++) {
              const dy = (g + (k + 0.5) * RISE - cy) / ry, q = h2 + dy * dy;
              if (q < 1.25) sigma[k * layer + j * nx + i] += thick * (1.25 - q) * 0.9;
            }
          }
        }
        /* roofs, seen from above */
        try {
          const F = 1024, H = await engine.roofs(x0, z0, side, F);
          for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
            const a = Math.min(F - 1, Math.floor((i + 0.5) / nx * F)), b = Math.min(F - 1, Math.floor((j + 0.5) / nz * F));
            const top = H[b * F + a], rise = top - base[j * nx + i];
            if (top > -900 && rise > 1.8 && rise < LEVELS * RISE) sigma[Math.floor(rise / RISE) * layer + j * nx + i] += 1.6;
          }
        } catch (e) { console.warn('roofs: ' + e); }
        for (let c = 0; c < sigma.length; c++) if (sigma[c] > 2) sigma[c] = 2;
        /* the sky: straight up and eight ways at half a right angle */
        sky = new Float32Array(sigma.length);
        const T = new Float32Array(sigma.length);
        const dirs = [[[0, 1, 0], 0.2]];
        for (let a = 0; a < 8; a++) { const q = a * Math.PI / 4 + 0.2; dirs.push([[Math.cos(q) * 0.66, 0.75, Math.sin(q) * 0.66], 0.1]); }
        for (const [d, w] of dirs) {
          sweep(d, T);
          for (let c = 0; c < sky.length; c++) sky[c] += T[c] * w;
          await new Promise((r) => setTimeout(r, 0));
        }
        far = new Float32Array(sigma.length);
        out = new Uint8Array(sigma.length * 4);
        for (let c = 0; c < sigma.length; c++) {
          out[c * 4] = Math.round(Math.min(1, sky[c]) * 255); out[c * 4 + 1] = 255; out[c * 4 + 2] = Math.round(Math.min(1, sigma[c]) * 255); out[c * 4 + 3] = 255;
        }
        this.volume = G.texture({ width: nx, height: nz, depth: LEVELS, dimension: '3d', format: 'rgba8unorm', label: 'sky volume' });
        send(this.volume);
        built = true;
      },

      /* the sun moves: the woods' shade is swept again, a few layers a picture */
      *casting(dir) {
        const d = [dir[0], Math.max(dir[1], 0.12), dir[2]];
        const l = Math.hypot(d[0], d[1], d[2]); d[0] /= l; d[1] /= l; d[2] /= l;
        for (let k = LEVELS - 1; k >= 0; k -= 2) { sweep(d, far, k, Math.max(0, k - 1)); yield; }
        for (let c = 0; c < far.length; c++) out[c * 4 + 1] = Math.round(far[c] * 255);
        send(this.volume);
      },
      update(dir, all) {
        if (!built) return;
        if (!job && (!sunDone || Math.hypot(dir[0] - sunDone[0], dir[1] - sunDone[1], dir[2] - sunDone[2]) > 0.04)) { sunDone = dir.slice(); job = this.casting(sunDone); }
        if (!job) return;
        if (all) { while (!job.next().done); job = null; }
        else if (job.next().done) job = null;
      },
    };
    return world;
  };
})();
