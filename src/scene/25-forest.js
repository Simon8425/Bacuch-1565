/* Where the trees stand: woods by kind with a rank edge of hazel, hedgerows between the
   fields, willows and alders along the water, orchards, fruit trees behind the farms, the
   linden on the green, and lone oaks in the commons. */
(() => {
  'use strict';
  const SK = window.SK;
  SK.module({
    name: 'trees', label: 'the woods', order: 24,
    async build(ctx) {
      const { layout: L } = ctx, now = ctx.land, land = Object.create(now, { height: { value: now.heightBefore || now.height, writable: true } }), lib = await SK.loadTrees(), G = SK.GROUND, n2 = SK.noise2;
      /* every tree is drawn from one long row of dice, so a new path in the village would have set the whole forest anew: while they are laid out the small paths are not there, and after it whatever stands on one is taken away */
      ctx.layout.hush = true;
      const list = [], r = SK.rng(77), taken = new Map(), prints = [];
      const key = (x, z) => Math.floor(x / 4) * 4096 + Math.floor(z / 4);
      const room = (x, z, d) => { const R = Math.ceil(d / 4); for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const c = taken.get(key(x + i * 4, z + j * 4)); if (c) for (const t of c) if (Math.hypot(t[0] - x, t[1] - z) < Math.min(d, Math.max(d * 0.5, t[2]))) return false; } return true; };
      const slopeAt = (x, z) => { const h = land.height; return Math.hypot(h(x + 1, z) - h(x - 1, z), h(x, z + 1) - h(x, z - 1)) / 2; };
      const tintOf = (name) => { const a = 0.93 + r() * 0.14, w = (r() - 0.5) * 0.07, g = /^(spruce|fir|mast|juniper)/.test(name) ? 1.08 : 1; return [a * (1 + w) * g * (g > 1 ? 0.9 : 1), a * g, a * (1 - w * 0.8) * (g > 1 ? 1.22 : 1)]; };
      /* the castle keeps its field of view: whatever would stand between the tower and the village
         was felled long ago, so the tower can be steered by from every lane */
      const keep = [L.crag.x - 12.5, land.height(L.crag.x - 12.5, L.crag.z - 3.5) + 7, L.crag.z - 3.5];
      const eyes = [[-118, -268], [-122, -283], [-133, -228], [-139, -190], [-138, -120], [-98, -279], [-60, -274], [-30, -269], [10, -264], [-200, -222], [-280, -237], [-141, -365], [-60, -420]].map(([x, z]) => [x, land.height(x, z) + 1.7, z]);
      const hides = (x, z, top) => eyes.some((e) => { const dx = keep[0] - e[0], dz = keep[2] - e[2], l = Math.hypot(dx, dz), t = ((x - e[0]) * dx + (z - e[2]) * dz) / (l * l); if (t * l < 16 || t > 1.02) return false; return Math.abs((x - e[0]) * dz - (z - e[2]) * dx) / l < Math.min(10, 3 + t * l * 0.16) && top > SK.mix(e[1], keep[1], t) - 1; });
      const YOUNG = { oak_c: 'oak_y', oak_d: 'oak_y', beech_c: 'beech_y', maple_b: 'maple_y', ash_b: 'maple_y', birch_c: 'birch_y', birch_d: 'birch_y', alder_b: 'horn_y', oak_a: 'oak_y', oak_b: 'oak_y', beech_a: 'beech_y', beech_b: 'beech_y', beech_x: 'beech_y', hornbeam: 'horn_y', horn_w: 'horn_y', maple: 'maple_y', ash: 'maple_y', linden_b: 'horn_y', birch_a: 'birch_y', birch_b: 'birch_y', alder: 'horn_y' };
      /* leaf by leaf they differ in colour too: blackthorn dull and dark, sallow silver, hazel yellow green, elder deep, rose
         warm, juniper blue. The light on leaves draws all kinds close together in hue, so here they start well apart.
         For each: red and blue of the leaf against its green as they shall be seen, and how light it is */
      const HUE = {}; for (const [n, v, b, l] of [['thorn_a', 0.68, 0.46, 0.58], ['thorn_b', 0.71, 0.42, 0.68], ['rose', 0.80, 0.37, 1.05], ['sallow', 0.74, 0.47, 1.02], ['willow', 0.73, 0.46, 1.04], ['hazel_a', 0.72, 0.28, 0.96], ['hazel_b', 0.76, 0.27, 1.08], ['hazel_c', 0.68, 0.30, 0.88], ['elder', 0.62, 0.36, 0.70], ['brake_a', 0.74, 0.34, 0.66], ['brake_b', 0.82, 0.40, 0.80], ['juniper', 0.66, 0.54, 0.84], ['spruce_s', 0.61, 0.46, 0.84]]) {
        const R = Math.max(0.2, 1 + (v - 0.745) / 0.62 / 0.625), B_ = Math.max(0.2, 1 + (b - 0.42) / 0.62 / 0.325), k = l / (0.22 * R + 0.73 + 0.05 * B_); HUE[n] = [R * k, k, B_ * k];
      }
      for (const [n, like] of [['hazel_d', 'hazel_b'], ['hazel_e', 'hazel_b'], ['thorn_c', 'thorn_a'], ['thorn_d', 'thorn_b'], ['rose_b', 'rose'], ['rose_c', 'rose'], ['elder_b', 'elder'], ['sallow_b', 'sallow'], ['sallow_c', 'sallow'], ['brake_c', 'brake_b']]) HUE[n] = HUE[like];
      /* a low bush is no high one made small, its leaves would shrink with it: each kind has a few of every height */
      const SIZES = [['hazel_a', 'hazel_b', 'hazel_c', 'hazel_d', 'hazel_e'], ['thorn_a', 'thorn_b', 'thorn_c', 'thorn_d'], ['rose', 'rose_b', 'rose_c'], ['elder', 'elder_b'], ['sallow', 'sallow_b', 'sallow_c'], ['brake_b', 'brake_c'], ['apple_a', 'apple_b']], KINDRED = {}; for (const f of SIZES) for (const n of f) KINDRED[n] = f;
      /* no two neighbours from one mould: every kind has brothers of another build */
      const KIN = { oak_a: ['oak_c', 'oak_b', 'oak_d'], oak_b: ['oak_c', 'oak_d', 'oak_a'], oak_w: ['oak_d'], linden: ['linden_c'], linden_b: ['linden_c', 'linden'], beech_a: ['beech_c', 'beech_b'], beech_b: ['beech_c', 'beech_a'], maple: ['maple_b'], ash: ['ash_b'], birch_a: ['birch_c', 'birch_d', 'birch_b'], birch_b: ['birch_c', 'birch_a', 'aspen'], birch_w: ['birch_d', 'aspen'], alder: ['alder_b'], hazel_a: ['hazel_c', 'elder', 'sallow', 'hazel_b'], hazel_b: ['hazel_c', 'elder', 'rose'], thorn_a: ['rose', 'thorn_b', 'elder'], thorn_b: ['rose'], spruce_o: ['spruce_t', 'spruce_w', 'fir_b', 'spruce_n'], spruce_t: ['spruce_n', 'fir_b', 'spruce_t'], willow: ['willow', 'willow', 'sallow'], rowan: ['cherry', 'rowan'], apple_a: ['cherry', 'apple_b'],  pine_a: ['pine_c', 'pine_b'], pine_b: ['pine_c'], spruce_a: ['spruce_e', 'spruce_b', 'fir_a'], spruce_b: ['spruce_e', 'spruce_a'], spruce_d: ['spruce_e', 'fir_a', 'spruce_a'] };
      const place = (name, x, z, s, o) => {
        /* the dice fall before anything is decided: one tree left out, or grown to another height, and the rest of the country stays as it was */
        const dice = [r(), r(), r()], hue = tintOf(name);
        /* in a wood nothing grows round: rowan and field maple stretch for the light there and are lost among birch and beech */
        if (/^(rowan|maple|hornbeam)$/.test(name) && land.forest(x, z).k > 0.12) { const u = Math.abs(Math.sin(x * 31.7 + z * 12.3) * 9173.1) % 1; name = u < 0.45 ? 'birch_b' : u < 0.8 ? 'pole_b' : 'hazel_a'; }
        if (!(o && o.own)) { const k = KIN[name], u = Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1; if (k && u < 0.62) { const m = k[Math.floor(u / 0.62 * k.length)], a = lib.trees[lib.byName[name]], b = lib.trees[lib.byName[m]]; s *= 0.5 + 0.5 * Math.min(1.3, a.height / b.height); name = m; } }
        { const f = KINDRED[name]; if (f) { const want = lib.trees[lib.byName[name]].height * s, off = (n) => Math.abs(Math.log(lib.trees[lib.byName[n]].height / want)), near = f.filter((n) => off(n) < 0.36); name = near.length ? near[Math.floor(dice[2] * 0.999 * near.length)] : f.reduce((a, b) => (off(b) < off(a) ? b : a)); s = SK.clamp(want / lib.trees[lib.byName[name]].height, 0.72, 1.3); } }
        if (hides(x, z, land.height(x, z) + lib.trees[lib.byName[name]].height * s)) return;
        /* a young tree is no old one made small: it has its own growth and leaves of full size */
        { const y = YOUNG[name], h = lib.trees[lib.byName[name]].height * s; if (y && h < 8.5) { name = y; s = h / lib.trees[lib.byName[y]].height; } }
        const q = o || {}, v = lib.byName[name], t = lib.trees[v], scale = s * (0.86 + dice[0] * 0.3);
        /* people and carts keep a way open: no bush reaches out over the trodden part of it */
        if (t.height <= 9 && Math.abs(x) < 640 && Math.abs(z) < 640) { const w = land.roadDist(x, z); if (w.width > 1.5 && w.d < w.width / 2 + 0.35 + t.radius * scale * 0.85) return; }
        list.push({ v, x, y: land.height(x, z) - 0.06 - slopeAt(x, z) * t.trunk * scale * 0.8, z, s: scale, yaw: dice[1] * 6.283, phase: dice[2], tint: q.tint || (HUE[name] ? HUE[name].map((c, i) => c * (0.84 + dice[0] * 0.32) * [0.82, 0.76, 0.92][i]) : hue) });
        const k = key(x, z); if (!taken.has(k)) taken.set(k, []); taken.get(k).push([x, z, q.gap || 2.5]);
        /* the print in the turf and the hard stem come at the very end: till then a tree may have to make room */
      };
      const pick = (o) => { let u = r() * o.reduce((a, b) => a + b[1], 0); for (const [n, w] of o) if ((u -= w) < 0) return n; return o[0][0]; };
      /* spruces keep together: whole companies of them stand dark among the beeches */
      const company = (f, x, z) => f.kind !== 'spruce' && n2(x / 34 + 13, z / 34, 877) > 0.62 ? 'spruce' : f.kind;
      const KINDS = {
        pine: [['pine_a', 7], ['pine_b', 4], ['birch_w', 1.2], ['birch_a', 1], ['spruce_a', 0.8], ['oak_w', 0.7], ['beech_x', 0.5], ['rowan', 0.5]],
        spruce: [['spruce_a', 2], ['spruce_d', 5], ['mast', 3], ['fir_a', 1], ['pine_a', 1.4], ['beech_w', 4], ['beech_x', 2], ['oak_w', 1.6], ['birch_w', 0.6], ['rowan', 0.2]],
        mixed: [['beech_w', 9], ['beech_x', 5], ['oak_w', 6], ['oak_a', 2.4], ['horn_w', 2], ['birch_w', 1.2], ['pine_a', 1.4], ['spruce_a', 1], ['spruce_d', 2.6], ['mast', 1], ['fir_a', 0.6], ['aspen', 0.5], ['maple', 0.5]],
        birch: [['birch_w', 6], ['birch_a', 2.6], ['birch_b', 2], ['oak_w', 1.2], ['horn_w', 1.6], ['rowan', 0.8], ['pine_a', 1.4], ['spruce_c', 0.6]],
      };
      const bad = (x, z, m) => land.toftAt(x, z) || Math.hypot(x - L.bridge.x, z - L.bridge.z) < 13 || L.inGlade(x, z) || SK.rockTop(x, z, true) > land.height(x, z) + 0.15 || (Math.abs(x) < 640 && Math.abs(z) < 640 ? land.blocked(x, z, m) : land.riverDist(x, z).d < 9) || (land.roadDist(x, z).d < land.roadDist(x, z).width / 2 + m);
      /* the linden, and the great trees one steers by */
      place('linden', L.linden.x, L.linden.z, 1.02, { gap: 12, tint: [1, 1, 1] });
      for (const t of L.trees) place(t.kind, t.x, t.z, t.s, { gap: t.gap || 3.4 });
      for (const [n, x, z, s] of [['oak_a', -232, -352, 1.1], ['oak_b', -158, -150, 1.1], ['linden', L.cross.x - 3, L.cross.z + 1, 0.8], ['pine_b', -232, -383, 0.7], ['oak_a', -60, -212, 1.0], ['ash', -8, -262, 0.9], ['maple', -147, -262.5, 0.9], ['ash', 14, -281, 1.0], ['linden_b', -146, -298.5, 0.9]]) if (!bad(x, z, 0.6)) place(n, x, z, s, { gap: 7 });
      /* the old ones about the brook crossing, with room between them */
      if (L.glade) for (const [n, dx, dz, s] of [['beech_a', 7.6, -8.4, 1.15], ['mast', -6.8, -9.6, 1.25], ['spruce_d', -10.4, -6.0, 0.95], ['oak_w', 8.8, 6.6, 1.05], ['beech_w', -9.4, 11.5, 1.05], ['mast', 5.2, 11.6, 1.2], ['spruce_a', 13.6, -2.0, 0.9], ['beech_x', -3.4, -17.5, 1.1]]) place(n, L.glade.x + dx, L.glade.z + dz, s, { gap: 5, own: true });
      /* on the castle rocks: hazel, rowan-like scrub and a crooked birch where a ledge holds earth */
      { let n = 0; const held = []; for (const p of SK.LEDGES) { if (p.up < 0.84 || p.open < 0.55 || r() > 0.2 || Math.hypot((p.x - L.crag.x) / 21, (p.z - L.crag.z) / 11) < 1 || held.some((q) => Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) < 3.2)) continue; held.push(p); const name = r() < 0.8 ? (r() < 0.5 ? 'hazel_a' : 'hazel_b') : 'birch_b', v = lib.byName[name], s = name[0] === 'h' ? 0.28 + r() * 0.4 : 0.22 + r() * 0.16; list.push({ v, x: p.x, y: p.y - 0.12, z: p.z, s, yaw: r() * 6.283, phase: r(), tint: tintOf(name) }); if (++n > 70) break; } }
      /* thickets on the shelves of the castle hill, clear of the walls and of the way up: blackthorn, hazel, a small crooked tree now and then */
      { const C = L.crag; for (let k = 0; k < 2600; k++) { const a = r() * 6.283, d = Math.sqrt(r()) * 62, x = C.x + Math.cos(a) * d * 1.1, z = C.z + Math.sin(a) * d, q = land.cragShape(x, z), w = land.roadDist(x, z); if (!q || q.d < 6.5 || q.k < 0.05 || w.d < w.width / 2 + 2.2 || SK.noise2(x / 9, z / 9, 683) < 0.56 || SK.rockTop(x, z, true) > land.height(x, z) + 0.1 || !room(x, z, 2.3)) continue; const n = r() < 0.07 && q.d > 14 ? (r() < 0.5 ? 'birch_b' : 'pine_b') : pick([['thorn_a', 2], ['thorn_b', 2], ['hazel_a', 1], ['hazel_b', 1]]); place(n, x, z, /b$/.test(n) && n[0] !== 't' && n[0] !== 'h' ? 0.36 + r() * 0.2 : 0.34 + r() * 0.42, { gap: 1.9, own: true }); } }
      /* water's edge */
      for (const { pts: line, n: brook } of L.waterLines) for (let i = 1; i < line.length; i++) for (const side of [-1, 1]) {
        const [x0, z0] = line[i - 1], [x1, z1] = line[i], l = Math.hypot(x1 - x0, z1 - z0) || 1; if (Math.abs(x1) > 500 || Math.abs(z1) > 500) continue;
        if (r() < (brook ? 0.26 : 0.4)) { const w = land.riverDist(x1, z1).half + (brook ? 0.9 : 1.5) + r() * 2.4, x = x1 - (z1 - z0) / l * side * w, z = z1 + (x1 - x0) / l * side * w; if (!bad(x, z, 1.2) && room(x, z, 5)) place(pick([['willow', 2], ['alder', 3], ['ash', 0.7], ['hazel_a', 1.4], ['hazel_b', 1], ['thorn_a', 0.6]]), x, z, 0.9, { gap: 4.5 }); }
      }
      /* orchards in their crooked rows, and a few fruit trees behind every farm */
      for (const o of L.orchards) for (let u = -o.w / 2 + 2; u < o.w / 2; u += 6) for (let v = -o.d / 2 + 2; v < o.d / 2; v += 5.6) { const c = Math.cos(o.yaw), s = Math.sin(o.yaw), a = u + (r() - 0.5) * 1.4, b = v + (r() - 0.5) * 1.4, x = o.x + a * c + b * s, z = o.z - a * s + b * c; if (r() < 0.9 && !bad(x, z, 1)) place(r() < 0.5 ? 'apple_a' : 'apple_b', x, z, 1.05, { gap: 4.5 }); }
      /* bushes that came up by themselves where no scythe reaches: along fences and old walls */
      for (const w of L.walls) { if (w.bare) continue; const l = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]); for (let t = 1; t < l; t += 2.4) { if (r() > 0.13) continue; const sd = r() < 0.5 ? -1 : 1, k = 0.9 + r() * 0.5, x = w.a[0] + (w.b[0] - w.a[0]) * t / l - (w.b[1] - w.a[1]) / l * sd * k, z = w.a[1] + (w.b[1] - w.a[1]) * t / l + (w.b[0] - w.a[0]) / l * sd * k; if (!bad(x, z, 0.9) && land.yardAt(x, z) < 0.3 && room(x, z, 2)) place(pick([['hazel_a', 1], ['hazel_b', 1], ['thorn_a', 1], ['thorn_b', 1.6]]), x, z, 0.5 + r() * 0.35, { gap: 1.8 }); } }
      /* trees set along the ways for shade and fruit, here in a row, there alone */
      for (const w of L.roads) { if (w.quiet) continue; if (w.width < 1.6 || w.cart) continue; for (let a = 6; a < w.len[w.len.length - 1]; a += 9 + r() * 5) for (const sd of [-1, 1]) { const q = SK.lineAt(w, a), k = w.width / 2 + 1.9 + r() * 1.6, x = q.x - q.tz * sd * k, z = q.z + q.tx * sd * k; if (Math.abs(x) > 500 || Math.abs(z) > 500 || n2(a / 46 + sd * 9, w.width * 7, 347) < 0.5) continue; if (!bad(x, z, 1.3) && !(land.fieldAt(x, z) || 0).k && land.forest(x, z).k < 0.2 && room(x, z, 6)) place(pick(n2(a / 120, w.width * 3, 349) < 0.5 ? [['apple_a', 3], ['apple_b', 3], ['hazel_b', 1]] : [['linden_b', 2], ['maple', 1.4], ['ash', 0.9], ['oak_b', 0.6], ['rowan', 1.4], ['birch_a', 1], ['hazel_a', 1]]), x, z, 0.9, { gap: 5 }); } }
      /* Beside an open way, a few steps back, bushes stand in knots where carts do not reach and no scythe goes: rose and blackthorn, a hazel, young birch. Dice of its own */
      { const R = SK.rng(70911), near = [['rose', 4], ['thorn_b', 3], ['thorn_a', 1.6], ['hazel_c', 1.4], ['hazel_b', 1], ['brake_b', 2], ['sallow', 0.8], ['birch_b', 0.5]].filter(([n]) => lib.byName[n] !== undefined), sum = near.reduce((m, e) => m + e[1], 0), one = () => { let u = R() * sum; for (const [n, k] of near) if ((u -= k) < 0) return n; return near[0][0]; };
        for (const w of L.roads) { if (w.quiet) continue; if (w.width < 1.3 || w.cart) continue; for (let a = 5; a < w.len[w.len.length - 1] - 4; a += 9 + R() * 15) for (const sd of [-1, 1]) { if (n2(a / 24 + sd * 13, w.width * 11, 917) < 0.47) continue; const q = SK.lineAt(w, a), n = 1 + Math.floor(R() * 4), lead = one(), back = w.width / 2 + 2.6 + R() * 3.2; for (let i = 0; i < n; i++) { const u = (R() - 0.5) * 3.4, o = back + (R() - 0.3) * 1.8, x = q.x - q.tz * sd * o + q.tx * u, z = q.z + q.tx * sd * o + q.tz * u; if (Math.max(Math.abs(x), Math.abs(z)) > 500 || bad(x, z, 0.9) || land.forest(x, z).k > 0.3 || (land.fieldAt(x, z) || { k: 0 }).k > 0.2 || land.yardAt(x, z) > 0.2 || L.inGlade(x, z) || !room(x, z, 0.8)) continue; const name = R() < 0.65 ? lead : one(), h = lib.trees[lib.byName[name]].height, want = (i ? 0.7 : 1.15) * (0.75 + R() * 0.8); place(name, x, z, Math.min(1.1, want / h), { gap: 0.9, own: true }); } } } }
      /* hedgerows round the fields, ragged and gappy */
      for (const f of L.fields) { if (f.kind === 'cabbage') continue; for (let e = 0; e < 4; e++) { if (f.strip && !(f.hedge >> e & 1)) continue; const along = e % 2 ? f.d : f.w, off = (e % 2 ? f.w : f.d) / 2 + 2.6, sg = e < 2 ? -1 : 1; for (let t = -along / 2; t < along / 2; t += 1.7) { if (n2(t / 11, e * 9 + f.x, 331) < 0.36) continue; const o = off + (r() - 0.5) * 1.3, a = e % 2 ? sg * o : t, b = e % 2 ? t : sg * o, c = Math.cos(f.yaw), s = Math.sin(f.yaw), x = f.x + a * c + b * s, z = f.z - a * s + b * c; if (!bad(x, z, 1.1) && room(x, z, 1.6)) place(pick([['hazel_a', 2], ['hazel_b', 2], ['thorn_a', 2.4], ['thorn_b', 1.6], ['brake_a', 2.6], ['brake_b', 2], ['rose', 1.6], ['elder', 1.4], ['sallow', 0.6], ['maple', 0.25], ['oak_b', 0.2], ['rowan', 0.6], ['apple_b', 0.4], ['spruce_c', 0.8], ['spruce_s', 0.9], ['aspen', 0.25]]), x, z, 0.5 + 0.62 * n2(t / 7, e * 3 + f.z, 333), { gap: 2.5 }); } } }
      /* the balks across the meadows: thick here, two bushes and a gap there, now and then a tree */
      L.balks.forEach((B, n) => { const full = 0.5 + r() * 0.4, tree = pick([['birch_a', 2], ['oak_b', 1.4], ['apple_b', 1.6], ['maple', 1.2], ['ash', 1], ['rowan', 1.4], ['oak_a', 0.6], ['linden_b', 0.8], ['spruce_t', 3.4], ['spruce_o', 1.2]]); for (let i = 1; i < B.length; i++) for (let k = 0; k < 2; k++) { const u = k / 2, o = (r() - 0.5) * 2.6, dx = B[i][0] - B[i - 1][0], dz = B[i][1] - B[i - 1][1], x = B[i - 1][0] + dx * u - dz / 3 * o, z = B[i - 1][1] + dz * u + dx / 3 * o; if (n2(i / 4.5, n * 5.3, 353) > full || r() < 0.14) continue; if (!bad(x, z, 1.1) && room(x, z, 2.1)) { const high = r() < 0.12 && room(x, z, 6); place(high ? (r() < 0.6 ? tree : 'oak_b') : pick([['hazel_a', 2], ['hazel_b', 2], ['thorn_a', 2.4], ['thorn_b', 1.6], ['brake_a', 2.6], ['brake_b', 2], ['rose', 1.6], ['elder', 1.4], ['sallow', 0.6], ['spruce_s', 1.3], ['spruce_c', 1], ['rowan', 0.5]]), x, z, high ? 0.9 : 0.42 + 0.66 * n2(i / 3.1, n * 2.7, 355), { gap: high ? 5 : 2.4 }); } } });
      /* how many metres each spot lies inside a wood (or, less than nothing, out in the open).
         A tree that grew up with light on one side keeps its boughs down to the ground there: what
         stands within a tree's length of the meadow is another tree than what stands in the dark */
      const QS = 3, QN = 416, QX = -624, deepIn = new Float32Array(QN * QN), outBy = new Float32Array(QN * QN);
      for (let j = 0; j < QN; j++) for (let i = 0; i < QN; i++) { const in_ = land.forest(QX + i * QS, QX + j * QS).k > 0.3; deepIn[j * QN + i] = in_ ? 99 : 0; outBy[j * QN + i] = in_ ? 0 : 99; }
      for (const D of [deepIn, outBy]) { const relax = (i, j, a, b) => { const x = i + a, z = j + b; if (x < 0 || z < 0 || x >= QN || z >= QN) return; const v = D[z * QN + x] + QS * Math.hypot(a, b); if (v < D[j * QN + i]) D[j * QN + i] = v; }; for (let j = 0; j < QN; j++) for (let i = 0; i < QN; i++) { relax(i, j, -1, 0); relax(i, j, 0, -1); relax(i, j, -1, -1); relax(i, j, 1, -1); } for (let j = QN; j--;) for (let i = QN; i--;) { relax(i, j, 1, 0); relax(i, j, 0, 1); relax(i, j, 1, 1); relax(i, j, -1, 1); } }
      const quad = (D, x, z) => { const u = SK.clamp((x - QX) / QS, 0, QN - 1.001), v = SK.clamp((z - QX) / QS, 0, QN - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * QN + i; return (D[k] * (1 - a) + D[k + 1] * a) * (1 - b) + (D[k + QN] * (1 - a) + D[k + QN + 1] * a) * b; };
      const inside = (x, z) => quad(deepIn, x, z), beside = (x, z) => quad(outBy, x, z);
      const EDGE = { spruce: [['spruce_o', 4], ['spruce_b', 1.4], ['oak_b', 2], ['maple', 1.6], ['birch_a', 1.2], ['beech_b', 2.4]], pine: [['oak_b', 2], ['pine_b', 1.4], ['birch_a', 2], ['spruce_o', 1.6], ['maple', 1.4], ['beech_b', 1]], mixed: [['oak_a', 2], ['oak_b', 3], ['beech_b', 3], ['hornbeam', 4], ['maple', 3], ['linden_b', 1.6], ['ash', 1.2], ['birch_a', 0.8], ['spruce_o', 1.6], ['spruce_c', 0.8]], birch: [['birch_a', 4], ['birch_b', 2], ['oak_b', 2], ['hornbeam', 2], ['maple', 1], ['rowan', 1.4], ['spruce_o', 0.6]] };
      /* the woods; beyond the map they go on as far as single trees can be told apart */
      const reach = 640, step = 4.2;
      for (let z = -reach; z < reach; z += step) for (let x0 = -reach; x0 < reach; x0 += step) {
        const x = x0 + (r() - 0.5) * step * 1.5, zz = z + (r() - 0.5) * step * 1.5, out = Math.max(Math.abs(x), Math.abs(zz)), roll = r();
        const f = land.forest(x, zz);
        if (f.k < 0.04) {
          if (out < 600 && roll < 0.0045 && n2(x / 70, zz / 70, 337) > 0.42 && !bad(x, zz, 2) && !(land.fieldAt(x, zz) || 0).k && Math.hypot(x - L.crag.x, zz - L.crag.z) > 62 && room(x, zz, 13)) place(pick([['oak_a', 4], ['oak_b', 2], ['linden_b', 1.4], ['spruce_o', 4], ['spruce_t', 4.5], ['pine_b', 1.6], ['maple', 1.2], ['birch_a', 1]]), x, zz, 0.98, { gap: 9 });      /* the few that stand alone stand alone for a reason: old, broad, left for shade */
          continue;
        }
        const far = SK.smooth(540, 640, out), dense = (f.kind === 'spruce' ? 0.72 : f.kind === 'birch' ? 0.5 : 0.46) * (1 - far * 0.45);
        if (f.k > 0.55 ? roll < dense * SK.smooth(0.27, 0.40, n2(x / 15, zz / 15, 341)) : roll < f.k * 0.5) {
          const edge = f.k < 0.5;
          if (edge && far > 0.2) continue;
          const name = edge && r() < 0.66 ? pick(f.kind === 'spruce' ? [['spruce_o', 4], ['spruce_c', 4], ['hazel_b', 1], ['birch_b', 1], ['rowan', 1.4], ['thorn_a', 1]] : [['hazel_a', 3], ['hazel_b', 2], ['thorn_a', 2], ['thorn_b', 1.6], ['birch_b', 1.2], ['rowan', 1], ['spruce_c', 2]]) : out < 600 && inside(x, zz) < 5 + n2(x / 9, zz / 9, 343) * 5 ? pick(EDGE[company(f, x, zz)] || EDGE.mixed) : pick(KINDS[company(f, x, zz)] || KINDS.mixed);
          const gap = /^(hazel|thorn)/.test(name) ? 1.6 : /^(spruce|snag)/.test(name) ? 2.7 : 3.3, wide = out < 600 && inside(x, zz) > 7 ? (/^(hazel|thorn|rowan)/.test(name) ? 2.2 : /^(beech|oak)/.test(name) ? 5.8 : 4.7) : gap;      /* old trees stand well apart: between them one sees a hundred steps, and the sun gets down */
          if (!bad(x, zz, gap * 0.45 + 0.3) && slopeAt(x, zz) < 1.1 && room(x, zz, wide)) place(name, x, zz, 0.95, { gap: wide });
        } else if (out < 600 && roll > 0.987 && f.kind !== 'spruce' && !bad(x, zz, 1.2) && room(x, zz, 2)) place(r() < 0.5 ? 'hazel_a' : 'hazel_b', x, zz, 0.55, { gap: 1.6 });
      }
      /* the wood's own hem. Where light comes in from the side everything keeps its branches down to
         the ground: young oak, hornbeam and maple shoulder to shoulder, hazel under them, blackthorn
         creeping out into the grass. From the meadow one sees a wall of leaves, not trunks; here and
         there it stands open, where deer and cattle go in and out */
      for (let z = -600; z < 600; z += 1.7) for (let x0 = -600; x0 < 600; x0 += 1.7) {
        const x = x0 + (r() - 0.5) * 1.6, zz = z + (r() - 0.5) * 1.6, roll = r(), out = beside(x, zz), in_ = inside(x, zz); if (out > 6 || in_ > 11) continue;
        const f = land.forest(x, zz); if ((land.fieldAt(x, zz) || 0).k > 0) continue;
        const gate = n2(x / 15 + 3, zz / 15, 371), open = gate < 0.2 && out < 1; if (open) continue;
        /* thickest just inside, thinning out into the hay */
        const thick = out > 0.5 ? 0.42 * SK.smooth(6, 1, out + (n2(x / 5, zz / 5, 373) - 0.5) * 6) : 0.85 * SK.smooth(12, 5, in_);
        if (roll > thick || bad(x, zz, 1.1) || slopeAt(x, zz) > 1.1) continue;
        const inner = out > 0.5 ? 0 : SK.smooth(0, 5, in_), tall = r() < 0.06 + inner * 0.34;
        if (tall ? !room(x, zz, 2.2) : !room(x, zz, 1.15)) continue;
        const name = tall ? pick(f.kind === 'spruce' ? [['spruce_o', 4], ['spruce_c', 3], ['rowan', 2], ['birch_b', 1.4], ['oak_b', 0.5], ['maple', 0.6]] : [['oak_b', 1.6], ['maple', 1.8], ['hornbeam', 2], ['rowan', 1.6], ['birch_b', 1.4], ['beech_b', 1.2], ['spruce_t', 5], ['spruce_c', 2.4]]) : pick(inner > 0.5 ? [['hazel_a', 4], ['hazel_b', 4], ['thorn_a', 1], ['rowan', 0.6]] : [['thorn_a', 2], ['thorn_b', 2.6], ['hazel_b', 1.6], ['hazel_a', 1], ['rose', 2.4], ['juniper', 1.4], ['spruce_s', 2.6], ['elder', 1.2], ['rowan', 0.5]]);
        place(name, x, zz, tall ? (lib.trees[lib.byName[name]].height > 13 ? 0.28 : 0.46) + r() * 0.3 + inner * 0.1 : 0.5 + inner * 0.5 + r() * 0.42 - Math.min(0.2, out * 0.05), { gap: tall ? 1.9 : 1.1 });
      }
      /* between the trunks the next wood is already coming up: thickets of young spruce, rowan and
         hazel where some light gets down, bare floor where it does not */
      for (let z = -600; z < 600; z += 3.1) for (let x0 = -600; x0 < 600; x0 += 3.1) {
        const x = x0 + (r() - 0.5) * 3, zz = z + (r() - 0.5) * 3, roll = r(); if (roll > 0.42) continue; const f = land.forest(x, zz); if (f.k < 0.3) continue;
        if (roll > 0.012 + 0.11 * SK.smooth(0.48, 0.66, n2(x / 12 + 7, zz / 12, 357) * 0.75 + n2(x / 4, zz / 4, 359) * 0.25) || bad(x, zz, 1.3) || slopeAt(x, zz) > 1 || !room(x, zz, 2)) continue;
        place(pick(f.kind === 'spruce' ? [['spruce_c', 8], ['rowan', 1.2], ['hazel_b', 0.8], ['birch_b', 0.3]] : [['hazel_a', 2], ['hazel_b', 3], ['spruce_c', 2], ['rowan', 2], ['birch_b', 0.6]]), x, zz, 0.22 + Math.pow(r(), 1.6) * 0.6, { gap: 1.5 });
      }
      /* and where one looks into the wood from the open land or down from the castle, the floor is never bare: hazel, young spruce and
         beech to the knee or the breast, closest in the gaps where a great tree is missing */
      for (let z = -600; z < 600; z += 2.6) for (let x0 = -600; x0 < 600; x0 += 2.6) {
        const x = x0 + (r() - 0.5) * 2.5, zz = z + (r() - 0.5) * 2.5, roll = r(); if (roll > 0.36) continue; const near_ = Math.hypot(x - L.crag.x, zz - L.crag.z) < 130, in_ = inside(x, zz); if (in_ < 4 || in_ > (near_ ? 80 : 34)) continue; const f = land.forest(x, zz); if (f.k < 0.4) continue;
        const gap_ = 1 - SK.smooth(0.3, 0.44, n2(x / 15, zz / 15, 341)), clump = SK.smooth(0.38, 0.6, n2(x / 7 + 19, zz / 7, 361));
        if (roll > (0.05 + 0.2 * clump + 0.16 * gap_) * (near_ ? 1.15 : 0.7) || bad(x, zz, 1.3) || slopeAt(x, zz) > 1 || !room(x, zz, 1.5)) continue;
        place(pick(f.kind === 'spruce' ? [['spruce_c', 6], ['spruce_s', 2], ['hazel_b', 3], ['hazel_a', 2], ['rowan', 1]] : [['hazel_a', 4], ['hazel_b', 4], ['spruce_c', 1.4], ['rowan', 1], ['thorn_a', 0.8]]), x, zz, 0.2 + Math.pow(r(), 1.4) * 0.42, { gap: 1.2 });
      }
      /* the glades and far meadows inside the map: knots of blackthorn, hazel and juniper, never an empty lawn */
      for (let z = -600; z < 600; z += 4.4) for (let x0 = -600; x0 < 600; x0 += 4.4) {
        const x = x0 + (r() - 0.5) * 4.2, zz = z + (r() - 0.5) * 4.2, roll = r(); if (roll > 0.3 || Math.hypot(x + 110, zz + 270) < 130 || Math.hypot(x - L.crag.x, zz - L.crag.z) < 66 || land.forest(x, zz).k > 0.1) continue;
        const clump = SK.smooth(0.6, 0.76, n2(x / 24 + 41, zz / 24, 891) * 0.65 + n2(x / 7, zz / 7, 893) * 0.35); if (roll > 0.005 + 0.42 * clump || (land.fieldAt(x, zz) || 0).k > 0 || SK.inRect(L.pasture, x, zz, 2) || bad(x, zz, 1.6) || slopeAt(x, zz) > 1 || !room(x, zz, 1.6)) continue;
        place(pick([['thorn_a', 3], ['thorn_b', 3], ['hazel_a', 2], ['hazel_b', 2], ['juniper', 2], ['rose', 2], ['spruce_s', 1], ['birch_b', 0.4]]), x, zz, 0.28 + Math.pow(r(), 1.5) * 0.5, { gap: 1.3 });
      }
      /* the poles: what stands between the great trees. They come in companies, a dozen here within
         a few steps of each other and none over there; some died standing, one leans, one is down */
      const POLES = { spruce: [['mast', 5], ['mast_b', 6], ['snag', 0.8], ['leaner', 0.3], ['pole_b', 0.6]], mixed: [['pole_a', 5], ['pole_b', 6], ['mast', 1], ['snag', 0.3], ['leaner', 0.2]], birch: [['birch_b', 3], ['pole_b', 4], ['mast_b', 1.5], ['leaner', 0.3], ['windfall', 0]] };
      for (let z = -600; z < 600; z += 2.7) for (let x0 = -600; x0 < 600; x0 += 2.7) {
        const x = x0 + (r() - 0.5) * 2.6, zz = z + (r() - 0.5) * 2.6, roll = r(), f = land.forest(x, zz); if (f.k < 0.5) continue;
        const crowd = SK.smooth(0.4, 0.68, n2(x / 17 + 31, zz / 17, 367) * 0.7 + n2(x / 5, zz / 5, 369) * 0.3);
        if (roll > 0.012 + 0.13 * crowd || bad(x, zz, 0.9) || slopeAt(x, zz) > 1.1) continue;
        let name = pick(POLES[f.kind] || POLES.mixed); if (/^(leaner|windfall)$/.test(name) && (land.roadDist(x, zz).d < 9 || land.yardAt(x, zz) > 0.05)) name = 'pole_b';      /* what leans or lies never bars a way */
        const down = name === 'windfall'; if (!room(x, zz, down ? 2.6 : 1.5) || (down && slopeAt(x, zz) > 0.3)) continue;
        place(name, x, zz, 0.7 + r() * 0.42, { gap: 1.5 });
      }
      /* the open land is never bare between its trees. First the thickets nobody grubbed out: a knot
         of blackthorn and hazel, often with a young tree coming up through the middle */
      const open_ = (x, z, m) => !bad(x, z, m) && !(land.fieldAt(x, z) || 0).k && land.yardAt(x, z) < 0.15 && land.forest(x, z).k < 0.2 && Math.hypot(x - L.crag.x, z - L.crag.z) > 50 && slopeAt(x, z) < 1;
      /* scrub keeps to the skirts of wood and grove; the open meadow gets a family of bushes here
         and there and is otherwise left open */
      const skirt = (x, z) => { let k = 0; for (const [a, b, w] of [[9, 0, 1], [-9, 0, 1], [0, 9, 1], [0, -9, 1], [13, 13, 0.6], [-13, 13, 0.6], [13, -13, 0.6], [-13, -13, 0.6]]) k = Math.max(k, land.forest(x + a, z + b).k * w); return SK.smooth(0.2, 0.6, k); };
      /* What grows where is not a lottery. A family of bushes is one kind, with a stranger or two at its rim: sallow and
         elder where the ground is wet, hazel and elder in the lee of a wood, blackthorn and dog rose on the sunny balks and
         slopes, juniper and bitten spruce on the poor dry pasture. Which of them holds a stretch changes every sixty paces */
      const SITES = {
        wet: [['sallow', [['willow', 1], ['elder', 2], ['hazel_b', 1]]], ['elder', [['sallow', 3], ['hazel_a', 1]]]],
        lee: [['hazel_a', [['hazel_c', 3], ['elder', 1], ['rowan', 1]]], ['hazel_c', [['hazel_b', 3], ['rose', 1]]], ['elder', [['hazel_b', 2], ['brake_b', 1]]], ['brake_a', [['thorn_a', 2], ['rose', 1]]]],
        sun: [['thorn_a', [['thorn_b', 4], ['rose', 1]]], ['rose', [['brake_b', 2], ['thorn_b', 1]]], ['brake_b', [['rose', 3], ['thorn_a', 1]]], ['thorn_b', [['thorn_a', 2], ['juniper', 1]]]],
        dry: [['juniper', [['juniper', 4], ['spruce_s', 1]]], ['spruce_s', [['spruce_c', 2], ['juniper', 2]]], ['rose', [['juniper', 2], ['thorn_b', 1]]]],
      };
      const siteAt = (x, z) => {
        const wet = land.riverDist(x, z).d < 15 || land.pondShore(x, z) < 11, lee = skirt(x, z) > 0.3, dry = n2(x / 85 + 13, z / 85, 887) + SK.clamp((land.height(x, z) - 30) / 160, -0.1, 0.2) > 0.56;
        const S = SITES[wet ? 'wet' : lee ? 'lee' : dry ? 'dry' : 'sun'], u = SK.clamp((n2(x / 58 + 31, z / 58, 889) - 0.26) / 0.48, 0, 0.999); return S[Math.floor(u * S.length)];
      };
      const bush = (name, x, z, s, gap) => { const q = 0.84 + r() * 0.32, h = HUE[name] || [1, 1, 1]; place(name, x, z, s, { gap, own: true, tint: h.map((v, i) => v * q * [0.82, 0.76, 0.92][i]) }); };
      /* a family: the old ones in the middle, as high as they get, then their shoots, lower and lower to the grass, along
         one line as roots run; never a ring and never a ball */
      const family = (x, z, n, long, size, test) => {
        const S = siteAt(x, z), a0 = r() * 6.283, c = Math.cos(a0), s = Math.sin(a0), R_ = lib.trees[lib.byName[S[0]]].radius, sp = (0.5 + n * 0.17) * Math.min(2.4, R_ * 0.62);
        for (let i = 0; i < n; i++) {
          const k = n > 1 ? i / (n - 1) : 0, a = r() * 6.283, d = Math.pow(k, 0.75) * sp, u = Math.cos(a) * d * long + (r() - 0.5), v = Math.sin(a) * d * 0.7 + (r() - 0.5) * 0.7, px = x + u * c - v * s, pz = z + u * s + v * c;
          if (!test(px, pz) || !room(px, pz, 0.8 + (1 - k) * 0.9)) continue;
          bush(k > 0.35 && r() < 0.24 ? pick(S[1]) : S[0], px, pz, size * (1.12 - 0.78 * Math.pow(k, 0.8)) * (0.78 + r() * 0.44), 0.8 + (1 - k) * 0.7);
        }
      };
      const free_ = (x, z) => open_(x, z, 1.1);
      /* the mantle of a wood goes down in steps: the tall ones, their young leafed to the ground, scrub, hay. It stands in
         bays and points, forty paces thick growth and then a gap where one looks in under the trees */
      for (let cz = -594; cz < 600; cz += 12) for (let cx = -594; cx < 600; cx += 12) {
        const x = cx + (r() - 0.5) * 11, z = cz + (r() - 0.5) * 11, edge_ = skirt(x, z), bay = SK.smooth(0.42, 0.6, n2(x / 33 + 7, z / 33, 361)); if (edge_ < 0.25 || r() > 0.9 * edge_ * bay || !open_(x, z, 1.5) || (L.linden && Math.hypot(x - L.linden.x, z - L.linden.z) < 14)) continue;
        for (let i = 0, m = Math.floor(r() * 2.6 * edge_); i < m; i++) { const a = r() * 6.283, d = 1.5 + r() * 5, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d; if (open_(px, pz, 1.6) && room(px, pz, 2.4)) place(pick([['hornbeam', 3], ['maple', 2.4], ['beech_b', 1.6], ['oak_b', 1.6], ['birch_b', 1.6], ['ash', 1.2], ['alder', 1], ['rowan', 1.4], ['spruce_c', 1]]), px, pz, 0.26 + r() * r() * 0.4, { gap: 1.8 }); }
        family(x, z, 3 + Math.floor(r() * 6), 1.5 + r(), 0.62 + r() * 0.5, free_);
      }
      /* out in the open whole stretches are bare hay, and then in a hollow or on a heap of field stones a family stands,
         big and old, now and then with a birch or a wild cherry grown up through it */
      for (let cz = -580; cz < 590; cz += 29) for (let cx = -580; cx < 590; cx += 29) {
        const x = cx + (r() - 0.5) * 27, z = cz + (r() - 0.5) * 27, patch = SK.smooth(0.5, 0.66, n2(x / 74 + 3, z / 74, 365)); if (r() > 0.07 + 0.72 * patch || skirt(x, z) > 0.3 || !open_(x, z, 2.4) || Math.hypot(x - L.linden.x, z - L.linden.z) < 20 || Math.hypot(x - L.green.x, z - L.green.z) < 24) continue;
        const big = r(), n = big < 0.35 ? 1 + Math.floor(r() * 2) : 3 + Math.floor(big * big * 8), silver = siteAt(x, z)[0] === 'sallow';
        if (big > 0.62 && room(x, z, 4)) place(pick(silver ? [['willow', 4], ['alder', 2]] : [['birch_b', 2], ['rowan', 1.4], ['maple', 1.2], ['cherry', 2], ['hornbeam', 1], ['aspen', 1.2], ['oak_b', 1.2], ['spruce_o', 2]]), x, z, 0.36 + r() * 0.4, { gap: 1.2 });
        family(x, z, n, 1.2 + r() * 1.5, 0.7 + r() * 0.62, free_);
      }
      /* spruce seeds itself wherever nobody mows: families of five or a dozen about an old one, the young
         in a skirt round it, dark and pointed against the pale hay. They give this country its face */
      for (let cz = -585; cz < 590; cz += 26) for (let cx = -585; cx < 590; cx += 26) {
        const x = cx + (r() - 0.5) * 25, z = cz + (r() - 0.5) * 25, want = 0.1 + 0.75 * SK.smooth(0.48, 0.68, n2(x / 90 + 11, z / 90, 883)); if (r() > want || !open_(x, z, 2.2) || Math.hypot(x - L.linden.x, z - L.linden.z) < 24 || Math.hypot(x - L.green.x, z - L.green.z) < 34) continue;
        const n = 2 + Math.floor(r() * r() * 11), a0 = r() * 6.283; if (room(x, z, 4.5)) place(pick([['spruce_o', 4], ['spruce_t', 2], ['spruce_w', 2.4], ['fir_b', 1], ['spruce_n', 1]]), x, z, 0.74 + r() * 0.4, { gap: 3.2 });
        for (let i = 0; i < n; i++) { const a = r() * 6.283, d = 2.6 + Math.sqrt(r()) * (3 + n * 0.75), u = Math.cos(a) * d * 1.8, v = Math.sin(a) * d, px = x + u * Math.cos(a0) - v * Math.sin(a0), pz = z + u * Math.sin(a0) + v * Math.cos(a0), k = r(); if (open_(px, pz, 1.3) && room(px, pz, 2.1)) place(pick(k < 0.4 ? [['spruce_t', 3], ['spruce_n', 2], ['spruce_o', 2], ['fir_b', 1]] : [['spruce_c', 4], ['spruce_s', 3], ['spruce_t', 1]]), px, pz, 0.45 + r() * 0.6, { gap: 1.7 }); }
      }
      /* and on the poor pasture low bushes the cattle keep bitten down, knee to breast high: many on one slope, none on the next */
      for (let cz = -599; cz < 600; cz += 9) for (let cx = -599; cx < 600; cx += 9) {
        const x = cx + (r() - 0.5) * 9, z = cz + (r() - 0.5) * 9; if (r() > 0.5 * SK.smooth(0.63, 0.76, n2(x / 41 + 4, z / 41, 363)) || skirt(x, z) > 0.4 || !open_(x, z, 1.2) || Math.hypot(x - L.linden.x, z - L.linden.z) < 14) continue;
        const k = siteAt(x, z), low = /^(juniper|spruce_s|rose|thorn)/.test(k[0]) ? k[0] : 'thorn_b';
        for (let i = 0, n = 1 + Math.floor(r() * r() * 3); i < n; i++) { const px = x + (r() - 0.5) * 2.6 * i, pz = z + (r() - 0.5) * 2.6 * i; if (open_(px, pz, 0.9) && room(px, pz, 0.9)) bush(low, px, pz, (/^(juniper|spruce)/.test(low) ? 0.26 : 0.16) + r() * r() * 0.34, 0.9); }
      }
      /* then every tree that stands by itself: no scythe gets in between the roots, so shrubs, its
         own young and a seeded spruce crowd one side of the trunk */
      const rank = [];
      for (const t of list.slice()) {
        const T_ = lib.trees[t.v], h = T_.height * t.s; if (Math.max(Math.abs(t.x), Math.abs(t.z)) > 600 || land.forest(t.x, t.z).k > 0.3) continue;
        rank.push({ x: t.x, z: t.z, r: h > 5 ? 1.5 + h * 0.13 : 0.5 + T_.radius * t.s * 1.05 });
        if (h < 5 || /^spruce/.test(T_.name)) continue; const fruit = /^apple/.test(T_.name); if (r() > (fruit ? 0.3 : 0.42)) continue;
        const a0 = r() * 6.283, n = fruit ? 1 + Math.floor(r() * 2) : 2 + Math.floor(r() * 4), own_ = siteAt(t.x, t.z), base = T_.trunk * t.s, all_ = !fruit && r() < 0.5 ? 6.283 : 3.4;
        for (let i = 0; i < n; i++) { const a = a0 + (r() - 0.5) * all_, d = base + 0.7 + r() * (0.9 + h * 0.12), x = t.x + Math.cos(a) * d, z = t.z + Math.sin(a) * d; if (!open_(x, z, 0.9) || !room(x, z, 0.9)) continue; const young = r() < 0.24; place(young ? pick([[T_.name, 3], ['spruce_c', 0.6], ['rowan', 1.4], ['hornbeam', 1]]) : r() < 0.8 ? own_[0] : pick(own_[1]), x, z, young ? 0.14 + r() * 0.2 : 0.3 + r() * 0.66, { gap: 0.85, own: !young }); const b = list[list.length - 1]; rank.push({ x, z, r: 0.6 + lib.trees[b.v].radius * b.s }); }
      }
      /* a way through a wood is walled with slim stems: light from the side brings up beech, hornbeam
         and birch no thicker than an arm, a step apart, leafed down to the hazel at their feet, and
         now and then an old spruce whose boughs hang over the ruts */
      { const r_ = SK.rng(4711);
        for (const w of L.roads) { if (w.quiet) continue; if (w.width < 1.3 || w.cart) continue; const len = w.len[w.len.length - 1];
          for (let a = 4; a < len; a += 1.25) for (const sd of [-1, 1]) for (let row = 0; row < 4; row++) {
            const roll = r_(), dice = r_(), o = w.width / 2 + 2.1 + row * 1.7 + r_() * 1.5, q = SK.lineAt(w, a + r_() * 1.2), x = q.x - q.tz * sd * o, z = q.z + q.tx * sd * o; if (Math.abs(x) > 600 || Math.abs(z) > 600) continue;
            const f = land.forest(x, z); if (f.k < 0.14 || roll > 0.17 * SK.smooth(0.3, 0.46, n2(a / 14 + sd * 5, o / 9 + w.width, 419)) || bad(x, z, 0.8) || slopeAt(x, z) > 1.1) continue;
            const low = row === 0 && dice < 0.22, name = low ? (dice < 0.08 ? 'hazel_a' : dice < 0.16 ? 'hazel_b' : 'rowan') : f.kind === 'spruce' ? (dice < 0.16 ? 'spruce_o' : dice < 0.45 ? 'mast_b' : dice < 0.6 ? 'spruce_c' : dice < 0.82 ? 'pole_b' : 'birch_b') : dice < 0.07 ? 'spruce_o' : dice < 0.5 ? 'pole_b' : dice < 0.72 ? 'pole_a' : 'birch_b';
            const gap = name === 'spruce_o' ? 3.4 : low ? 1.3 : 1.05; if (!room(x, z, gap)) continue;
            place(name, x, z, name === 'spruce_o' ? 0.7 + r_() * 0.3 : low ? 0.4 + r_() * 0.35 : 0.62 + r_() * 0.42, { gap: gap * 0.9 });
          } } }
      /* and the great old ones, right beside the ruts, one every dozen steps, now on this side, now on that: a way goes
         round a big tree, it does not push it over. What stood in their place makes room */
      { const r_ = SK.rng(815), OLD = { spruce: [['spruce_d', 5], ['spruce_a', 3], ['mast', 2], ['beech_w', 1.6], ['pine_a', 1]], pine: [['pine_a', 5], ['oak_a', 2], ['spruce_a', 1], ['beech_x', 1]], mixed: [['beech_w', 4], ['beech_x', 2], ['oak_a', 4], ['oak_w', 2], ['horn_w', 0.8], ['spruce_d', 3], ['spruce_a', 1.6], ['pine_a', 1.6]], birch: [['birch_w', 3], ['oak_a', 3], ['beech_x', 2], ['pine_a', 1.6]] }, chosen = [];
        for (const w of L.roads) { if (w.quiet) continue; if (w.width < 1.2 || w.cart) continue; let side = 1; for (let a = 6 + r_() * 6; a < w.len[w.len.length - 1]; a += 6 + r_() * 6) {
          side = r_() < 0.7 ? -side : side; const q = SK.lineAt(w, a), o = w.width / 2 + 1.7 + r_() * r_() * 4.2, x = q.x - q.tz * side * o, z = q.z + q.tx * side * o, f = land.forest(x, z), roll = r_(), size = 0.86 + r_() * 0.26; if (Math.abs(x) > 600 || Math.abs(z) > 600 || f.k < 0.55 || inside(x, z) < 9 || bad(x, z, 1.2) || slopeAt(x, z) > 0.9) continue;
          if (chosen.some((c) => Math.hypot(c[0] - x, c[1] - z) < 6.5) || list.some((t) => Math.hypot(t.x - x, t.z - z) < 3.4 && lib.trees[t.v].trunk * t.s > 0.24)) continue;
          const O = OLD[company(f, x, z)] || OLD.mixed; let u = roll * O.reduce((m, b) => m + b[1], 0), name = O[0][0]; for (const [n, k] of O) if ((u -= k) < 0) { name = n; break; }
          for (let i = list.length; i--;) { const t = list[i], T_ = lib.trees[t.v], d = Math.hypot(t.x - x, t.z - z); if (d < (T_.height * t.s > 5 ? 2.9 : 1.5) + T_.trunk * t.s) list.splice(i, 1); }
          place(name, x, z, size, { gap: 4, own: true }); chosen.push([x, z]);
        } } }
      /* Thickets. No one mows behind a house or under a fence: there elder and hazel lean on the thatch, blackthorn and
         rose sprawl through the rails, and nettles, bramble and rank grass close every gap between them down to the ground.
         Each is three to nine metres long, one kind leading, high in the middle and falling away to its ends. Dice of its own */
      { const R = SK.rng(90211), THICK = (SK.THICKETS = []), FAM = [['elder', ['hazel_b', 'rose', 'brake_b']], ['hazel_a', ['hazel_b', 'rose', 'elder_b']], ['thorn_a', ['rose', 'brake_a', 'thorn_b']], ['sallow', ['elder', 'hazel_c', 'brake_b']], ['rose', ['thorn_b', 'brake_b', 'hazel_c']]];
        const inHouse = (x, z, m) => L.plots.some((p) => { const c = Math.cos(p.front), s = Math.sin(p.front), dx = x - p.x, dz = z - p.z; return Math.abs(dx * c - dz * s) < p.w / 2 + m && Math.abs(dx * s + dz * c) < p.d / 2 + m; });
        /* before a door and its yard everything stays clear */
        const atDoor = (x, z) => L.plots.some((p) => { const c = Math.cos(p.front), s = Math.sin(p.front), dx = x - p.x, dz = z - p.z, u = dx * c - dz * s, v = dx * s + dz * c; return Math.abs(u) < p.w / 2 + 0.6 && v > p.d / 2 - 0.4 && v < p.d / 2 + 4.5; });
        const free = (x, z) => { const w = land.roadDist(x, z); if (w.d < w.width / 2 + 1.1 || L.inGlade(x, z) || land.riverDist(x, z).d < land.riverDist(x, z).half + 0.8) return false; const f = land.fieldAt(x, z); if (f && f.k > 0.3) return false; return land.yardAt(x, z) < 0.5 && !atDoor(x, z) && !inHouse(x, z, 0.35); };
        const grow = (ax, az, ux, uz, nx, nz, len, off, house) => {      /* from a along u, out along n */
          let u = 0.4 + R() * 2; while (u < len - 0.8) {
            const n_ = Math.min(len - u, 3 + R() * 6), gap = 2.5 + R() * 7, F = FAM[(R() * FAM.length) | 0], top = 0.65 + R() * 0.55; if (R() < 0.3) { u += n_ + gap; continue; }
            let held = 0; for (let t = 0.3; t < n_; t += 0.75 + R() * 0.8) {
              const k = Math.pow(Math.max(0, Math.sin(Math.PI * Math.min(1, (t + 0.4) / (n_ + 0.6)))), 0.6), row = R() < 0.35 ? 1 : 0, o = off + 0.55 + row * (0.9 + R() * 0.5) + R() * 0.35, x = ax + ux * (u + t) + nx * o, z = az + uz * (u + t) + nz * o;
              if (!free(x, z) || list.some((q) => Math.hypot(q.x - x, q.z - z) < 0.55)) continue; const name = R() < 0.6 ? F[0] : F[1][(R() * F[1].length) | 0], want = (row ? 0.9 : 2.5) * top * (0.45 + 0.6 * k) * (0.8 + R() * 0.4), h = lib.trees[lib.byName[name]].height, hue = HUE[name] || [1, 1, 1], q_ = 0.88 + R() * 0.28;
              /* a bush leans on a wall, it does not grow through it: a wide one stands farther out, and where there is no room it stays smaller */
              let size = Math.max(0.3, want / h), px = x, pz = z; if (house) { const wide = lib.trees[lib.byName[name]].radius * 0.85, out = Math.min(1.8, Math.max(0, wide * size - 0.35 - o)); if (out > 0.05 && free(x + nx * out, z + nz * out)) { px += nx * out; pz += nz * out; size = Math.min(size, (o + out + 0.35) / wide); } else size = Math.min(size, (o + 0.35) / wide); if (size < 0.16) continue; }
              if (L.churchyard && Math.abs(px - L.churchyard.x) < L.churchyard.rx + 2 && Math.abs(pz - L.churchyard.z) < L.churchyard.rz + 2.5) continue;      /* the churchyard wall is kept clear: a thicket hid the church */
              place(name, px, pz, size, { gap: 0.8, own: true, tint: hue.map((v, i) => v * q_ * [0.66, 0.6, 0.84][i]) }); held++;
            }
            if (held) for (let t = 0; t <= n_; t += 0.8) { const x = ax + ux * (u + t) + nx * (off + 0.8), z = az + uz * (u + t) + nz * (off + 0.8); if (free(x, z)) THICK.push([x, z, 1.5 + R() * 0.6]); }
            u += n_ + gap;
          } };
        for (const p of L.plots) { if (/chapel|church|castle/.test(p.type)) continue; const c = Math.cos(p.front), s = Math.sin(p.front), P = (u, v) => [p.x + u * c + v * s, p.z - u * s + v * c], W = p.w / 2, D = p.d / 2;
          { const a = P(-W, -D); grow(a[0], a[1], c, -s, -s, -c, p.w, 0.35, true); } { const a = P(W, D - 0.8); grow(a[0], a[1], -s, -c, c, -s, p.d - 0.8, 0.3, true); } { const a = P(-W, D - 0.8); grow(a[0], a[1], -s, -c, -c, s, p.d - 0.8, 0.3, true); } }
        for (const w of L.walls) { if (w.bare) continue; const l = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]); if (l < 2.5) continue; const ux = (w.b[0] - w.a[0]) / l, uz = (w.b[1] - w.a[1]) / l, sd = R() < 0.5 ? 1 : -1; grow(w.a[0], w.a[1], ux, uz, -uz * sd, ux * sd, l, 0.1); }
        for (const t of THICK) rank.push({ x: t[0], z: t[1], r: t[2] });
        const C = new Map(), K = (x, z) => Math.floor(x / 4) * 8192 + Math.floor(z / 4); for (const t of THICK) for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const k = K(t[0] + a * 4, t[1] + b * 4); if (!C.has(k)) C.set(k, []); C.get(k).push(t); }
        SK.thicketAt = (x, z) => { const c = C.get(K(x, z)); if (!c) return 0; let d = 9; for (const t of c) d = Math.min(d, Math.hypot(t[0] - x, t[1] - z) / t[2]); return 1 - SK.smooth(0.5, 1.05, d); }; }
      /* laid out on the land as it was; now they come to stand on the one that feet have shaped */
      for (const t of list) t.y += now.height(t.x, t.z) - land.height(t.x, t.z); land.height = now.height;
      ctx.layout.hush = false; for (let i = list.length; i--;) { const t = list[i], q = land.roadDist(t.x, t.z); if (q.line && q.line.quiet && q.d < q.width / 2 + Math.min(1.6, 0.3 + lib.trees[t.v].trunk * t.s + (lib.trees[t.v].height * t.s < 4 ? lib.trees[t.v].radius * t.s * 0.7 : 0))) list.splice(i, 1); }
      /* No two trees of a wood are alike: old ones tower, others stayed behind in their shade; one leans to the light, one trunk is greyer, one crown lighter. Told by the place alone, so nothing else moves */
      { const h1 = (x, z, k) => { const v = Math.sin(x * 127.1 + z * 311.7 + k * 74.7) * 43758.5453; return v - Math.floor(v); };
        /* And of every age: stems of one thickness, all plumb, read as posts. A stand is about as old as its neighbours, with a stranger among them, so the ages come in companies: where the wood is old
           the trees are stout and broad (t.g, how much wider than its own kind, 25b), where it is young slim and narrow; some died standing. Dead wood was laid out round the stems as they stood before:
           it goes on asking for those (s0, v0, x0, z0), else every log in the valley would lie elsewhere. About the place the owner measures by the old ones stay as he knows them */
        /* round the places the game is judged from (tools/look/zlate.json) the near trees stay as they were planted: they are the frame of the picture */
        const KEEP = [[-74, -454, 19], [-159, -504, 12], [-130.5, -513.5, 12], [151, -115.5, 12], [-292.8, -169.8, 12]];
        const ages = SK.sown('treeAges'), pairs = SK.sown('treePairs'), known = (x, z) => KEEP.some((k) => Math.hypot(x - k[0], z - k[1]) < k[2]), grown = [], dry = { beech: lib.byName.snag_b, oak: lib.byName.snag_o, spruce: lib.byName.snag };
        for (const t of list) { t.s0 = t.s; t.v0 = t.v; t.x0 = t.x; t.z0 = t.z; t.g = 1; const T_ = lib.trees[t.v], h = T_.height * t.s, n = T_.name; if (h < 7 || land.forest(t.x, t.z).k < 0.35 || /^(leaner|windfall|linden$)/.test(n) || L.inGlade(t.x, t.z)) continue;
          const here = known(t.x, t.z), u = h1(t.x, t.z, 1), a = h1(t.x, t.z, 2) * 6.283, l = Math.pow(h1(t.x, t.z, 3), ages && !here ? 1.3 : 1.5) * (/^(pole|birch|horn|aspen)/.test(n) ? 0.084 : ages && !here ? 0.080 : 0.056), m = 0.86 + 0.28 * h1(t.x, t.z, 4), w = (h1(t.x, t.z, 5) - 0.5) * 0.12;
          const age = n2(t.x / 24 + 5, t.z / 24, 977) * 0.55 + h1(t.x, t.z, 6) * 0.45, v_ = h1(t.x, t.z, 7);
          if (!ages || here) { t.s *= u < 0.3 ? 0.76 + u * 0.6 : 0.94 + (u - 0.3) * 0.42; if (ages) t.g = 0.94 + 0.14 * v_; }
          else if (/^(pole|snag)/.test(n)) { t.s *= 0.78 + 0.44 * u; t.g = 0.74 + 0.62 * v_; }
          else if (age > 0.62) { t.s *= 1.0 + 0.18 * u; t.g = 1.16 + 0.26 * v_; }
          else if (age < 0.41) { t.s *= 0.72 + 0.18 * u; t.g = 0.64 + 0.24 * v_; }
          else { t.s *= 0.88 + 0.26 * u; t.g = 0.84 + 0.30 * v_; }
          /* a few died standing and were never felled: bare to the last twig, its bark going grey */
          if (ages && !here && age < 0.60 && h1(t.x, t.z, 8) < 0.032 && inside(t.x, t.z) > 9) { const d = /^(beech|horn|maple|ash)/.test(n) ? dry.beech : /^oak/.test(n) ? dry.oak : /^(spruce|fir|mast|pine)/.test(n) ? dry.spruce : undefined; if (d !== undefined) { t.s = Math.min(1.25, t.s * T_.height / lib.trees[d].height * 0.92); t.v = d; } }
          t.lean = [Math.cos(a) * l, Math.sin(a) * l]; t.tint = [t.tint[0] * m * (1 + w), t.tint[1] * m, t.tint[2] * m * (1 - w)]; if (!here) grown.push(t); }
        /* They do not stand spread out like an orchard either: here two or three came up from one spot and lean away from one another, and where the second would have stood there is a gap */
        if (pairs) { const sq = new Map(), key8 = (x, z) => Math.floor(x / 8) * 4096 + Math.floor(z / 8); for (const t of grown) { const k = key8(t.x, t.z); if (!sq.has(k)) sq.set(k, []); sq.get(k).push(t); }
          for (const t of grown) { if (t.pair || h1(t.x0, t.z0, 9) > pairs || Math.max(Math.abs(t.x), Math.abs(t.z)) > 600) continue; let o = null, best = 9; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) for (const q of sq.get(key8(t.x + i * 8, t.z + j * 8)) || []) { const d = Math.hypot(q.x - t.x, q.z - t.z); if (q !== t && !q.moved && d > 2.4 && d < best) { best = d; o = q; } } if (!o) continue;
            const a = Math.atan2(t.z - o.z, t.x - o.x) + (h1(t.x0, t.z0, 10) - 0.5) * 1.2, R_ = (q) => lib.trees[q.v].trunk * q.s * q.g, d = (R_(o) + R_(t)) * 1.25 + 0.22 + 1.1 * h1(t.x0, t.z0, 11) ** 2, x = o.x + Math.cos(a) * d, z = o.z + Math.sin(a) * d; if (d > best || bad(x, z, 1.1) || slopeAt(x, z) > 0.9) continue;
            t.x = x; t.z = z; t.y = land.height(x, z) - 0.06 - slopeAt(x, z) * lib.trees[t.v].trunk * t.s * 0.8; t.moved = true; o.pair = true; const l = 0.035 + 0.045 * h1(t.x0, t.z0, 12); t.lean = [Math.cos(a) * l, Math.sin(a) * l]; o.lean = [o.lean[0] * 0.5 - Math.cos(a) * l * 0.6, o.lean[1] * 0.5 - Math.sin(a) * l * 0.6];
            const k = key(x, z); if (!taken.has(k)) taken.set(k, []); taken.get(k).push([x, z, 1.2]); } } }
      /* The wood within. Young growth was sown only as far in as one sees from the meadow, thirty steps; behind that stood stems on bare leaves, a park, and one looked through it into the haze. Beech, hornbeam and hazel
         come up in knots wherever a crown is missing, spruce in the dark, a dead pole among them, and between the knots the floor stays open. Dice of its own; what is sown here keeps out of the way of all that lay here before (24) */
      { const R = SK.rng(51215), KNOT = { spruce: [['spruce_c', 6], ['spruce_s', 4], ['mast_b', 1.2], ['snag', 0.7], ['beech_y', 1.6], ['hazel_b', 0.8]], birch: [['birch_y', 3], ['hazel_a', 3], ['hazel_c', 2], ['beech_y', 2], ['spruce_c', 1.6], ['snag', 0.4]], mixed: [['beech_y', 5], ['horn_y', 3], ['hazel_a', 2.4], ['hazel_c', 2], ['hazel_b', 1.6], ['maple_y', 1], ['spruce_c', 2], ['spruce_s', 1], ['elder', 0.5], ['pole_b', 1], ['snag', 0.5]] }, N0 = list.length;
        const from = (o) => { let u = R() * o.reduce((a, b) => a + b[1], 0); for (const [n, w] of o) if ((u -= w) < 0) return n; return o[0][0]; };
        for (let z = -600; z < 600; z += 2.7) for (let x0 = -600; x0 < 600; x0 += 2.7) {
          const x = x0 + (R() - 0.5) * 2.6, zz = z + (R() - 0.5) * 2.6, roll = R(), size = R(), yaw = R() * 6.283, ph = R(), q = R(); const in_ = inside(x, zz); if (in_ < 14 || roll > 0.5) continue;
          const f = land.forest(x, zz); if (f.k < 0.45) continue; const knot = SK.smooth(0.52, 0.68, n2(x / 12 + 67, zz / 12, 373) * 0.72 + n2(x / 4.5, zz / 4.5, 375) * 0.28), deep = SK.smooth(14, 34, in_);
          if (roll > (0.010 + 0.38 * knot) * deep || bad(x, zz, 1.5) || slopeAt(x, zz) > 1 || !room(x, zz, 1.35)) continue;
          const name = from(KNOT[company(f, x, zz)] || KNOT.mixed), v = lib.byName[name]; if (v === undefined) continue; const T_ = lib.trees[v], tall = /^(pole|mast|snag)/.test(name), h = tall ? T_.height * (0.6 + 0.4 * size) : Math.min(T_.height * 1.1, /_y$/.test(name) ? 1.6 + size * size * 4.6 : 0.9 + size * 2.4), s = h / T_.height, hue = HUE[name] || (/^spruce/.test(name) ? [0.97, 1, 1.12] : [1, 1, 1]), k = 0.84 + q * 0.3;
          if (hides(x, zz, land.height(x, zz) + h)) continue;
          list.push({ v, x, y: land.height(x, zz) - 0.05 - slopeAt(x, zz) * T_.trunk * s * 0.8, z: zz, s, yaw, phase: ph, tint: hue.map((c, i) => c * k * (HUE[name] ? [0.82, 0.76, 0.92][i] : 1)), late: true });
          const c = key(x, zz); if (!taken.has(c)) taken.set(c, []); taken.get(c).push([x, zz, 1.2]);
        }
        SK.SOWN = list.length - N0; }
      /* nothing grows through a house (25a) */
      SK.CLEARED = SK.clearOfHouses(list, lib, (SK.BODIES = SK.bodies(L.plots, (x, z) => land.height(x, z), ctx.engine)), (x, z) => { const w = land.roadDist(x, z); return w.d > w.width / 2 + 0.5 && land.riverDist(x, z).d > land.riverDist(x, z).half + 0.4; });
      for (const t of list) { const T_ = lib.trees[t.v]; if (Math.abs(t.x) < 636 && Math.abs(t.z) < 636) { const g = t.g || 1; prints.push({ x: t.x, z: t.z, r: T_.trunk * t.s * g * 1.1 + 0.05 }); if (T_.height > 4.1) ctx.colliders.addCircle(t.x, t.z, T_.trunk * t.s * g * 0.9 + 0.04); } }
      G.letGrow(rank);
      G.keepOff(prints);
      /* on to the far ridges: every tree still its own, only standing wider and broader the
         further off it is, until a kilometre out the wood closes into one pelt */
      /* From across the valley a wood is a closed roof of round heads of every size, beech and oak and lime shoulder to shoulder; spruce and pine stand
         among them here and there, a little over the rest, and hold only the high ground and a few stands of their own */
      const ROOF = {
        mixed: [['beech_a', 6], ['beech_b', 5], ['oak_a', 4], ['oak_b', 3], ['linden', 2.4], ['linden_b', 2.4], ['hornbeam', 2], ['maple', 1.6], ['ash', 1.2], ['birch_a', 0.6], ['spruce_b', 1.4], ['spruce_o', 1], ['pine_a', 0.8]],
        spruce: [['spruce_b', 3.4], ['spruce_o', 2.6], ['spruce_a', 1.4], ['fir_a', 0.6], ['pine_a', 1], ['beech_a', 4], ['beech_b', 3], ['oak_b', 1.6], ['linden_b', 1]],
      }; ROOF.birch = ROOF.pine = ROOF.mixed;
      const stand = (f, x, z) => n2(x / 120 + 5, z / 120, 881) + 0.25 * n2(x / 34 + 13, z / 34, 877) > (f.kind === 'spruce' ? 0.62 : 0.80) ? 'spruce' : 'mixed';
      const beyond = [];
      for (let ring = 640; ring < 3300;) {
        const pace = ring < 1500 ? 4.2 + (ring - 520) * 0.0042 : 8.3 + (ring - 1500) * 0.0034, n = Math.round((ring * 8) / pace);
        for (let i = 0; i < n; i++) {
          const u = ((i + r()) / n) * 4, side = Math.floor(u), t = (u - side) * 2 - 1, q = ring + (r() - 0.5) * pace * 1.6;
          const x = side === 0 ? t * q : side === 1 ? q : side === 2 ? -t * q : -q, z = side === 0 ? -q : side === 1 ? t * q : side === 2 ? q : -t * q;
          let top = 0; const f = land.farWood(x, z), roll = r(); if (f.k > 0.5) { top = SK.smooth(760, 985, land.exact(x, z) + SK.noise2(x / 130, z / 130, 219) * 60); if (top > 0.92) f.k = 0; }
          if (f.k > 0.5 ? roll > 0.86 : roll > f.k * 0.6 + (top ? 0 : 0.008 + 0.16 * SK.smooth(0.56, 0.74, n2(x / 46 + 9, z / 46, 887) * 0.7 + n2(x / 13, z / 13, 889) * 0.3))) continue;      /* on the far meadows too there are groves, single oaks and bushes along the old balks */
          /* toward the treeline only spruce, and smaller the higher it stands */
          const name = top > 0.45 ? (r() < 0.45 ? 'spruce_b' : 'spruce_o') : pick(ROOF[stand(f, x, z)]), v = lib.byName[name], s = (1 - top * 0.22) * (0.86 + (Math.min(ring, 1500) - 520) * 0.00012 + Math.max(0, ring - 1500) * 0.00016) * (0.66 + r() * 0.56) * (f.k < 0.3 && !top ? 0.3 + r() * 0.6 : 1);
          beyond.push({ v, x, y: land.exact(x, z) - 0.3, z, s, yaw: r() * 6.283, phase: r(), tint: tintOf(name) }); if (f.k > 0.5) { const b = beyond[beyond.length - 1]; b.g = 0.82 + 0.40 * ((b.phase * 37.7) % 1);
            /* stands: old beech dark and full, young growth light, spruce nearly black between them. Every tree a little other than its neighbour and all stands alike, the whole slope was one green felt */
            const st_ = n2(x / 150 + 3, z / 110, 891) * 0.62 + n2(x / 52, z / 52 + 7, 893) * 0.38; b.g *= SK.mix(0.60, 1.40, SK.smooth(0.30, 0.70, st_)) * (/^(spruce|fir|pine)/.test(name) ? 0.80 : 1.06); }
        }
        ring += pace;
      }
      for (let i = list.length; i--;) { const t = list[i]; if (hides(t.x, t.z, t.y + lib.trees[t.v].height * t.s)) list.splice(i, 1); }
      { const runs = SK.ROCKS ? SK.ROCKS.list.filter((t) => t.late) : [], sq = new Map(); for (const t of runs) { const k = Math.floor(t.x / 8) * 4096 + Math.floor(t.z / 8); if (!sq.has(k)) sq.set(k, []); sq.get(k).push(t); } let n = 0; for (const t of list) { let on = false; for (let j = -1; j <= 1 && !on; j++) for (let i = -1; i <= 1 && !on; i++) for (const q of sq.get((Math.floor(t.x / 8) + i) * 4096 + Math.floor(t.z / 8) + j) || []) if (Math.hypot(q.x - t.x, q.z - t.z) < q.s * 0.8 + 0.15) { on = true; break; } if (!on) list[n++] = t; } list.length = n; }
      if (SK.treeFeetReady) await SK.treeFeetReady();      /* 25c-feet: shaped by workers while the wood was laid out */
      SK.trees = Object.assign(SK.treeRenderer(ctx, lib, list, beyond), { list, lib, beyond });
      /* How much lives on the floor of the wood is a matter of light, and the light of which crowns really stand over a spot: a thicket of noise knew nothing of them, and the floor was one green from the hem to the
         darkest beeches. Here the crowns are laid out once; where they close, last year's leaves lie and little else; under every hole in the roof, a little to the north of it, it is green. Nothing stands
         at the foot of a trunk, where the roots drink everything, nor on the narrow ways of deer and boar */
      { const S = 1280, roof = new Float32Array(S * S), foot = new Float32Array(S * S), sun = SK.skyState ? SK.skyState('day').sunDir : [0, 1, 0], l = Math.hypot(sun[0], sun[2]) || 1;
        const disc = (D, x, z, R, k) => { for (let j = Math.max(0, Math.floor(z + 640 - R)); j <= Math.min(S - 1, z + 640 + R); j++) for (let i = Math.max(0, Math.floor(x + 640 - R)); i <= Math.min(S - 1, x + 640 + R); i++) { const d = Math.hypot(i - 639.5 - x, j - 639.5 - z) / R; if (d < 1) { const q = j * S + i; D[q] += (1 - D[q]) * k * (1 - d * d * d); } } };
        for (const t of list) { const T_ = lib.trees[t.v], h = T_.height * t.s, R = T_.radius * t.s * (t.g || 1); if (h < 3) continue; const thin = /^(pole|mast)/.test(T_.name) ? 0.35 : /^(snag|leaner|windfall)/.test(T_.name) ? 0 : /^(birch|pine|aspen)/.test(T_.name) ? 0.45 : 0.72, off = Math.min(6, h * 0.22); if (thin) disc(roof, t.x - sun[0] / l * off, t.z - sun[2] / l * off, R + 0.6, thin); disc(foot, t.x, t.z, 0.9 + T_.trunk * t.s * (t.g || 1) * 2.4, 1); }
        const read = (D, x, z) => { const u = SK.clamp(x + 639.5, 0, S - 1.001), v = SK.clamp(z + 639.5, 0, S - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * S + i; return (D[k] * (1 - a) + D[k + 1] * a) * (1 - b) + (D[k + S] * (1 - a) + D[k + S + 1] * a) * b; };
        /* light comes slantwise through a wood: a hole of three steps between tall beeches is still their shade. So the roof round about counts as much as that overhead */
        const wide = new Float32Array(S * S), tmp = new Float32Array(S * S), W5 = 6; wide.set(roof); for (const [a, b, dx, dy] of [[wide, tmp, 1, S], [tmp, wide, S, 1], [wide, tmp, 1, S], [tmp, wide, S, 1]]) for (let j = 0; j < S; j++) { let sum = 0; const o = j * dy; for (let i = -W5; i < S; i++) { if (i + W5 < S) sum += a[o + (i + W5) * dx]; if (i - W5 - 1 >= 0) sum -= a[o + (i - W5 - 1) * dx]; if (i >= 0) b[o + i * dx] = sum / (2 * W5 + 1); } }
        SK.roofAt = (x, z) => read(roof, x, z); const pooled = SK.pools && SK.pools.spot ? SK.sown('poolLife') : 0;
        SK.lifeAt = (x, z, known) => {
          if (Math.abs(x) > 639 || Math.abs(z) > 639) return 1; const k = known === undefined ? land.forest(x, z).k : known; if (k < 0.12) return 1;
          /* its rim is torn, as growth is: a step of wandering, and small tongues */
          const X = x + (n2(x / 3.1, z / 3.1, 961) - 0.5) * 2.6, Z = z + (n2(x / 3.1 + 7, z / 3.1, 962) - 0.5) * 2.6, over = 0.50 * read(roof, X, Z) + 0.62 * read(wide, X, Z) + (n2(x / 1.3, z / 1.3, 963) - 0.5) * 0.16;
          let v = 1 - SK.smooth(0.44, 0.78, over);
          /* and the pools of sun, the same map the shadows and the air are made from (05f): there it is green, at their rims most of all, and what lies in the shade all day lives on half */
          if (pooled) { const p = SK.pools.spot(X, land.height(x, z), Z, sun), q = SK.pools.read(p[0], p[1]); SK.poolNow = q; v = SK.mix(v, Math.min(1, 0.50 * v + 0.70 * (1 - SK.smooth(0.16, 0.42, q))), pooled); }
          v *= 1 - 0.85 * SK.smooth(0.15, 0.6, read(foot, x, z));
          const path = Math.abs(n2(x / 19 + (n2(x / 6, z / 6, 964) - 0.5) * 0.35, z / 19, 965) - 0.5) / 0.5; v *= SK.smooth(0.012, 0.045, path);
          return SK.mix(1, v, SK.smooth(0.12, 0.4, k));
        };
      }
    },
  });

  /* what closes off the sky: crowns and walls, gathered in one map once everything stands.
     Anything may push { x, z, r, k } into SK.walls before this runs. Then the ground goes
     to the graphics card */
  SK.module({
    name: 'shade', label: 'the light under the trees', order: 90,
    build(ctx) {
      const S = 1280, data = new Float32Array(S * S * 4), land = SK.land;
      for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
        const x = i - 639.5, z = j - 639.5, k = (j * S + i) * 4;
        data[k + 3] = land.height(x, z);
        let wall = 0; for (const p of land.plotsNear(x, z)) wall = Math.max(wall, 1 - SK.smooth(-0.5, 2.6, SK.plotDistance(p, x, z).d));
        data[k + 1] = wall;
      }
      for (const t of SK.trees.list) {
        const v = SK.trees.lib.trees[t.v], R = v.radius * t.s * (t.g || 1) * 0.95, k0 = /^(pole|mast)/.test(v.name) ? 0.2 : /^(snag|leaner|windfall)/.test(v.name) ? 0.03 : v.height > 6 ? 0.52 : 0.4;
        for (let j = Math.max(0, Math.floor(t.z + 640 - R)); j <= Math.min(S - 1, t.z + 640 + R); j++) for (let i = Math.max(0, Math.floor(t.x + 640 - R)); i <= Math.min(S - 1, t.x + 640 + R); i++) {
          const d = Math.hypot(i - 639.5 - t.x, j - 639.5 - t.z) / R; if (d >= 1) continue;
          const k = (j * S + i) * 4; data[k] += (1 - data[k]) * k0 * (1 - d * d); data[k + 2] = Math.max(data[k + 2], t.h);
        }
      }
      /* light in a wood goes sideways too: where the crowns stand apart by a few steps the shade is still the wood's shade */
      { const W = 5, A = new Float32Array(S * S), B = new Float32Array(S * S); for (let k = 0; k < S * S; k++) A[k] = data[k * 4];
        for (const [from, to, dx, dy] of [[A, B, 1, S], [B, A, S, 1], [A, B, 1, S], [B, A, S, 1]]) for (let j = 0; j < S; j++) { let sum = 0; const o = j * dy; for (let i = -W; i < S; i++) { if (i + W < S) sum += from[o + (i + W) * dx]; if (i - W - 1 >= 0) sum -= from[o + (i - W - 1) * dx]; if (i >= 0) to[o + i * dx] = sum / (2 * W + 1); } }
        const high = new Float32Array(S * S); for (let k = 0; k < S * S; k++) high[k] = data[k * 4 + 2];
        for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const k = j * S + i, w = A[k]; if (w < 0.12) continue; const v = w * SK.smooth(0.18, 0.45, w) * 0.95; if (v > data[k * 4]) data[k * 4] = v; if (high[k] < 12) { let t = high[k]; for (const [a, b] of [[5, 0], [-5, 0], [0, 5], [0, -5]]) { const u = (j + b) * S + i + a; if (high[u] > t) t = high[u]; } data[k * 4 + 2] = t; } } }
      ctx.engine.lighting.setOcclusion(data, S);
      SK.GROUND.finish();
    },
  });
})();
