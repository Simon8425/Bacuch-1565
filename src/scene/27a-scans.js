/* Scanned plants (CC0), from the asset pack: SK.PLANTS = { name: [geo, ...] }, each geo with
   its real height and a light version (geo.lod). They make the sward real close by: grass
   clumps through the meadow among the blades, short turf along the verges, ferns in the
   shade, nettles in rank corners, weeds and flowers where the ground maps call for them.
   Without the pack this module does nothing. Bushes belong to the trees' module.

   Each chosen variant is two renderer objects (near and light), lit exactly like everything
   else with the pack's own leaf photographs; their instance lists are rewritten as the
   camera moves. */
(() => {
  'use strict';
  const SK = window.SK;
  const CELL = 4, TAU = Math.PI * 2;

  /* pick: which clumps of the pack serve the role; size: [target height range] metres;
     lod: full detail within this; reach: drawn to this; density: clumps per square metre
     where wanted most; thin: share still drawn far off */
  const ROLES = [
    { role: 'meadow', from: { grass_medium_02: ['a', 'b', 'c', 'd', 'e'], grass_medium_01: ['tall_a', 'tall_b', 'tall_c', 'mid_a', 'large_a', 'large_b'] }, size: [0.1, 0.24], lod: 4.5, reach: 17, density: 3.0, thin: 0.28, wind: 0.035, tint: [0.7, 0.8, 0.74] },
    { role: 'turf', from: { grass_medium_01: ['tiny_a', 'tiny_c', 'small_b'], grass_bermuda_01: ['medium_a', 'medium_c', 'medium_f', 'seedling_a', 'seedling_d', 'small_e'] }, size: [0.05, 0.13], lod: 3.5, reach: 12, density: 9, thin: 0.5, wind: 0.04, tint: [0.72, 0.8, 0.74] },
    { role: 'sorrel', from: { shrub_sorrel_01: ['b', 'c', 'd', 'f'] }, size: [0.05, 0.12], lod: 5, reach: 20, density: 14, thin: 0.5, wind: 0.02, tint: [0.66, 0.68, 0.6] },
    { role: 'nettle', from: { nettle_plant: ['tall_a', 'tall_b', 'medium_a'] }, size: [0.34, 0.74], lod: 8, reach: 60, density: 2.4, thin: 0.8, wind: 0.05, tint: [0.8, 0.88, 0.76] },
    { role: 'shrub', from: { shrub_01: ['a1', 'a2', 'a3'], shrub_04: ['shrub_04'] }, size: [0.26, 0.62], lod: 9, reach: 60, density: 0, thin: 0.8, wind: 0.03, tint: [0.72, 0.74, 0.66] },      /* none: at a few steps they were black lumps, real bushes stand there now */
    { role: 'dandelion', from: { dandelion_01: ['a', 'b', 'c'] }, size: [0.09, 0.19], lod: 7, reach: 30, density: 1.6, thin: 0.7, wind: 0.025, tint: [0.72, 0.74, 0.66] },
    { role: 'celandine', from: { celandine_01: ['a', 'c', 'd'] }, size: [0.11, 0.25], lod: 6, reach: 36, density: 5, thin: 0.6, wind: 0.035, tint: [0.7, 0.72, 0.64] },
    { role: 'weed', from: { weed_plant_02: ['a', 'b', 'c'] }, size: [0.05, 0.11], lod: 5, reach: 24, density: 4.0, thin: 0.7, wind: 0.015, tint: [0.6, 0.62, 0.55] },
  ];

  /* on a laptop and a phone the full clump is for what lies at one's feet, and fewer, each a little broader, stand farther off: in a smaller picture their blades were finer than a point and glittered */
  if (SK.PROFILE.far < 1) for (const r of ROLES) { r.lod *= SK.PROFILE.far; r.reach *= Math.sqrt(SK.PROFILE.far); r.thin *= Math.sqrt(SK.PROFILE.veg); }

  /* how much a role is wanted at a spot, 0..1. n: patchy noise 0..1 */
  let w2 = 0, W = null;      /* how the greater patches lie, eight paces across */
  const WANT = {
    meadow: (s, e, n, w) => (w > 0.35 ? (e > 0.05 && e < 2.2 && s.worn < 0.5 ? 0.5 * SK.smooth(0.5, 0.64, n) : 0.45 * W.grass * SK.smooth(0.42, 0.62, n)) : e > 0.16 && s.density > 0.35 && s.water > 0.12 ? (0.34 + 0.66 * SK.smooth(0.12, 0.66, s.tall)) * (0.5 + 0.75 * SK.smooth(0.2, 0.72, n)) * (1 - 0.55 * SK.smooth(0.4, 0.9, s.litter)) : 0),
    turf: (s, e, n) => (e > -0.07 && s.density > 0.2 && s.worn < 0.42 && s.water > 0.06 ? (e < 0.7 || s.tall < 0.34 ? 0.95 : 0.55 + 0.3 * n) * (1 - 0.6 * s.litter) : 0),
    sorrel: (s, e, n, w) => (w > 0.2 ? (e > 0.1 && s.worn < 0.4 && s.water > 0.05 ? (0.02 + 0.5 * W.herb + 0.35 * W.grass + (e < 1.5 ? 0.4 : 0)) * SK.smooth(0.36, 0.56, n * 0.45 + (1 - w2) * 0.55) : 0) : e > 0.05 && s.density > 0.3 && s.worn < 0.4 && s.water > 0.05 && n > 0.56 ? 0.9 : 0),
    shrub: () => 0,
    nettle: (s, e, n, w) => (w > 0.15 ? (e > 0.6 && s.worn < 0.3 && s.water > 0.15 ? 0.9 * Math.max(W.wet * (W.herb + W.fern) * 0.8, SK.smooth(0.45, 0.2, w) * 0.6) * SK.smooth(0.5, 0.66, (1 - w2) * 0.6 + n * 0.4) + (s.water < 2.2 ? 0.3 * SK.smooth(0.5, 0.64, n) : 0) : 0) : e > 0.55 && s.tall > 0.72 && s.water > 0.2 && s.rim > 0.5 && n > 0.62 ? 1 : 0),
    dandelion: (s, e, n) => (e > 0.0 && s.density > 0.4 && s.worn < 0.35 && (s.tall < 0.36 || e < 0.55) && n > 0.5 ? 0.8 : 0),
    celandine: (s, e, n, w) => (w > 0.2 ? (e > 0.3 && s.worn < 0.4 && s.water > 0.1 && n > 0.3 ? (0.5 * W.herb * W.wet + 0.22 * W.grass) * SK.smooth(0.42, 0.62, (1 - w2) * 0.6 + n * 0.4) : 0) : e > 0.35 && s.density > 0.45 && ((s.flower > 0.2 && s.species === 3) || (s.water > 0.15 && s.water < 1.2 && n > 0.55) || (s.litter > 0.4 && n > 0.66)) ? 0.85 : 0),
    weed: (s, e, n, w) => (w > 0.2 ? (e > -0.05 && s.worn < 0.5 && n > 0.52 ? (e < 1.5 ? 0.5 : 0.06 + 0.3 * W.grass) : 0) : e > 0.12 && s.density > 0.25 && (e < 0.5 || n > 0.7) && s.water > 0.05 ? 0.75 : 0),
  };

  SK.module({
    name: 'scans', label: 'scanned plants', order: 28,
    build({ gl, engine }) {
      const pack = window.SK.PLANTS;
      if (!pack || !Object.keys(pack).length) return;
      const G = SK.GROUND;
      if (!G || !G.ready) return;
      const identity = new Float32Array(20);
      identity.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, -500, 0, 1, 1, 1, 1, 1]);
      const roles = [];
      for (const rule of ROLES) {
        const kinds = [];
        for (const [name, wanted] of Object.entries(rule.from)) {
          const list = pack[name] || [];
          for (const w of wanted) {
            const geo = list.find((g) => g.name === w || g.name.endsWith('_' + w) || g.name.endsWith(w));
            if (!geo || !geo.count) continue;
            const levels = [geo, geo.lod || geo].map((g, i) => {
              const obj = engine.add(g, { name: 'scan-' + name + '-' + w + (i ? '-far' : ''), instances: identity.slice(), castShadow: i ? false : 'near', windAmp: rule.wind });
              obj.visible = false;
              return { obj, data: new Float32Array(20 * 64), n: 0, tris: g.count / 3 };
            });
            kinds.push({ levels, high: Math.max(0.02, geo.height || geo.bounds.max[1]) });
          }
        }
        if (kinds.length) roles.push({ rule, kinds });
      }
      if (!roles.length) return;

      /* ---- layout, cell by cell; each entry: place x y z, rank, tone, then the turned and
         sized axes (3 x 3), made once so each frame only scales them ---- */
      const cells = new Map();
      const M = SK.m4.create();
      const STRIDE = 14;
      const layCell = (ci, cj) => {
        const out = new Map();
        const s = {};
        roles.forEach((role, ri) => {
          const rule = role.rule;
          const rng = SK.rng((Math.imul(ci + 4096, 73856093) ^ Math.imul(cj + 4096, 19349663) ^ Math.imul(ri + 1, 83492791)) >>> 0);
          const n = Math.max(1, Math.round(CELL * Math.sqrt(rule.density))), pace = CELL / n;
          for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) {
            const x = ci * CELL + (a + rng() * 1.7 - 0.35) * pace, z = cj * CELL + (b + rng() * 1.7 - 0.35) * pace;
            const u = rng(), size = rng(), yaw = rng() * TAU, rank = rng(), tone = rng(), pick = rng();
            if (Math.abs(x) > 600 || Math.abs(z) > 600) continue;
            G.sample(x, z, s);
            if (s.rim < 0.07 || s.soil > 0.4) continue;
            const patch = SK.noise2(x / 1.6 + ri * 13.1, z / 1.6 - ri * 7.7, 101);
            const f_ = SK.land.forest(x, z), wood = f_.k; W = wood > 0.15 ? SK.woodPlace(x, z, f_, s.water) : null; w2 = SK.noise2(x / 6.5 + ri * 5.3, z / 6.5, 107); if (u >= WANT[rule.role](s, s.edge, patch, wood) * (W ? 0.08 + 0.92 * W.life : 1)) continue;
            /* the same clump gathers in patches, so neighbours are alike but never in rows */
            const k = role.kinds[Math.min(role.kinds.length - 1, Math.floor(((SK.noise2(x / 1.2, z / 1.2, 103) * 1.7 - 0.35 + pick * 0.55) % 1 + 1) % 1 * role.kinds.length))];
            let list = out.get(k);
            if (!list) out.set(k, (list = { role, k, v: [] }));
            const want = rule.size[0] + (rule.size[1] - rule.size[0]) * (rule.role === 'meadow' ? SK.clamp(s.tall * 0.8 + size * 0.5 - 0.2, 0, 1) : size);
            /* a scan blown up too far turns its blades into reeds */
            const most = rule.role === 'meadow' ? 2.1 : rule.role === 'nettle' ? 4.2 : rule.role === 'fern' ? 3.4 : 2.6;
            SK.m4.compose(M, [x, G.height(x, z) - 0.014, z], [(rng() - 0.5) * 0.22, yaw, 0], SK.clamp(want / k.high, rule.role === 'weed' || rule.role === 'sorrel' ? 0.3 : 0.75, most));
            list.v.push(x, G.height(x, z) - 0.014, z, rank, tone, M[0], M[1], M[2], M[4], M[5], M[6], M[8], M[9], M[10]);
          }
        });
        return [...out.values()].map((e) => ({ role: e.role, k: e.k, data: new Float32Array(e.v) }));
      };

      const FAR = Math.max(...roles.map((r) => r.rule.reach));
      const last = { pos: [1e9, 0, 0], dir: [0, 0, 0] };
      let drawn = 0; const six = SK.m4.sixPlanes();
      const gather = (frame) => {
        const cam = frame.camPos, planes = SK.m4.frustum(frame.viewProj, six);
        for (const r of roles) for (const k of r.kinds) for (const l of k.levels) l.n = 0;
        const lo = Math.floor(-600 / CELL), hi = Math.ceil(600 / CELL);
        const ci = Math.floor(cam[0] / CELL), cj = Math.floor(cam[2] / CELL), RR = Math.ceil(FAR / CELL);
        for (let j = Math.max(lo, cj - RR); j <= Math.min(hi - 1, cj + RR); j++) for (let i = Math.max(lo, ci - RR); i <= Math.min(hi - 1, ci + RR); i++) {
          const x = i * CELL, z = j * CELL;
          const flat = Math.hypot(Math.max(x - cam[0], 0, cam[0] - x - CELL), Math.max(z - cam[2], 0, cam[2] - z - CELL));
          if (flat > FAR) continue; { const m_ = 1.6 + flat * 0.045, y = G.height(x + 2, z + 2); if (!SK.m4.visibleBox(planes, x - m_, y - 4, z - m_, x + CELL + m_, y + 5, z + CELL + m_)) continue; }
          const key = (i + 512) * 1024 + (j + 512);
          let c = cells.get(key);
          if (!c) cells.set(key, (c = layCell(i, j)));
          for (const part of c) {
            const rule = part.role.rule, d = part.data;
            if (flat > rule.reach) continue;
            for (let q = 0; q < d.length; q += STRIDE) {
              const dx = d[q] - cam[0], dy = d[q + 1] - cam[1], dz = d[q + 2] - cam[2], dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
              const rank = d[q + 3];
              /* each goes at its own distance, shrinking as it does; far off only some stay,
                 each a little bigger */
              const keep = dist < rule.lod * 1.6 ? 1 : Math.max(rule.thin, (rule.lod * 1.6) / dist);
              const end = rule.reach * (0.7 + 0.3 * ((rank * 7.31) % 1));
              if (rank > keep * 1.12 || dist >= end) continue;
              const fade = (1 - SK.smooth(end * 0.9, end, dist)) * (1 - SK.smooth(keep * 0.92, keep * 1.12, rank) * (keep < 1 ? 1 : 0));
              if (fade < 0.02) continue;
              const widen = 1 + (1 - keep) * 0.35;
              const scale = 1, edge = rule.lod * 1.5 * (0.9 + 0.3 * ((rank * 3.17) % 1)), f = 1 - SK.smooth(edge * 0.94, edge * 1.06, dist);      /* it dissolves, it does not shrink */
              for (let li = 0; li < 2; li++) { const share = li ? (f > 0 ? f - 1 : fade) : Math.min(f, fade); if (Math.abs(share) < 0.02) continue;
              const level = part.k.levels[li];
              if ((level.n + 1) * 20 > level.data.length) { const bigger = new Float32Array(level.data.length * 2); bigger.set(level.data); level.data = bigger; }
              const o = level.n * 20, t = d[q + 4], tint = rule.tint, out = level.data, wide = scale * widen;
              out[o] = d[q + 5] * wide; out[o + 1] = d[q + 6] * wide; out[o + 2] = d[q + 7] * wide; out[o + 3] = 0;
              out[o + 4] = d[q + 8] * scale; out[o + 5] = d[q + 9] * scale; out[o + 6] = d[q + 10] * scale; out[o + 7] = 0;
              out[o + 8] = d[q + 11] * wide; out[o + 9] = d[q + 12] * wide; out[o + 10] = d[q + 13] * wide; out[o + 11] = 0;
              out[o + 12] = d[q]; out[o + 13] = d[q + 1]; out[o + 14] = d[q + 2]; out[o + 15] = 1;
              level.data[o + 16] = tint[0] * (0.84 + t * 0.34); level.data[o + 17] = tint[1] * (0.9 + t * 0.18); level.data[o + 18] = tint[2] * (0.96 - t * 0.16); level.data[o + 19] = share;
              level.n++; }
            }
          }
        }
        const bounds = { min: [cam[0] - 1, cam[1] - 1, cam[2] - 1], max: [cam[0] + 1, cam[1] + 1, cam[2] + 1] };
        drawn = 0;
        for (const r of roles) for (const k of r.kinds) for (const l of k.levels) {
          const o = l.obj;
          o.visible = l.n > 0;
          drawn += l.n * l.tris;
          engine.setInstances(o, l.data, l.n);
          /* the list is already culled: a box about the eye keeps the renderer drawing it */
          o.bounds = bounds;
        }
      };

      /* rewrite the lists just before a frame is drawn, when the view has moved enough */
      const draw = engine.steps.bind(engine);
      engine.steps = (frame) => {
        const cam = frame.camPos, vp = frame.viewProj, dir = [vp[3], vp[7], vp[11]];
        if (frame.forceShadows || Math.hypot(cam[0] - last.pos[0], cam[1] - last.pos[1], cam[2] - last.pos[2]) > 0.3 || Math.hypot(dir[0] - last.dir[0], dir[1] - last.dir[1], dir[2] - last.dir[2]) > 0.025) {
          gather(frame);
          last.pos = cam.slice(); last.dir = dir;
        }
        return draw(frame);
      };
      SK.SCANS = { roles: roles.map((r) => [r.rule.role, r.kinds.length]), tally: () => Math.round(drawn) };
    },
  });
})();
