/* Builds the texture arrays in a few workers: two arrays of materials (colour; surface =
   normal.xy, roughness, height) and the foliage array with coverage-preserving mips.
   Photographs come from assets/pack.js (CC0, see tools/pack-assets.py) and are matched to
   the table in 03-materials.js here; whatever has no photograph is painted by the Rust
   kernel. Also unpacks the plant scans into SK.PLANTS:
     SK.PLANTS[name] = [geo, ...], one per clump, near version; geo.lod is the light one.
     geo: { name, vertices (32-byte format), indices, count, vertexCount, triangles,
            bounds, height, radius, layer }   base at y = 0, metres */
(() => {
  'use strict';
  const SK = window.SK;

  function worker() {
    let x = null;
    const pools = new Map();
    const grab = (ptr, len) => new Uint8Array(x.memory.buffer, ptr, len).slice();
    /* two scratch buffers per size, made once */
    const pool = (n) => {
      let p = pools.get(n);
      if (!p) pools.set(n, (p = { a: x.alloc(n * n * 4), b: x.alloc(n * n * 4) }));
      return p;
    };

    /* ---------- photographs ---------- */
    const canvases = new Map();
    const pixels = async (blob, n) => {
      const bmp = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
      let c = canvases.get(n);
      if (!c) { c = new OffscreenCanvas(n, n).getContext('2d', { willReadFrequently: true }); canvases.set(n, c); }
      c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
      c.globalCompositeOperation = 'copy';
      c.drawImage(bmp, 0, 0, n, n);
      bmp.close();
      return c.getImageData(0, 0, n, n).data;
    };
    const S2L = new Float32Array(256), L2S = new Uint8Array(4097);
    for (let i = 0; i < 256; i++) { const v = i / 255; S2L[i] = v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
    for (let i = 0; i <= 4096; i++) { const v = i / 4096; L2S[i] = Math.min(255, Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055))); }
    const enc = (v) => { if (v > 0.7) v = 0.7 + (v - 0.7) / (1 + (v - 0.7) * 3); return L2S[v >= 1 ? 4096 : v <= 0 ? 0 : (v * 4096) | 0]; };

    /* saturation and contrast, then the average (in linear light) brought to the tone */
    const recolour = (d, tone, sat, con) => {
      const mean = (s, cx) => {
        let r = 0, g = 0, b = 0, k = 0;
        for (let i = 0; i < d.length; i += 52) {
          let R = S2L[d[i]], G = S2L[d[i + 1]], B = S2L[d[i + 2]];
          const l = 0.2126 * R + 0.7152 * G + 0.0722 * B;
          R = l + (R - l) * s; G = l + (G - l) * s; B = l + (B - l) * s;
          if (cx) { R = Math.max(0, cx[0] + (R - cx[0]) * con); G = Math.max(0, cx[1] + (G - cx[1]) * con); B = Math.max(0, cx[2] + (B - cx[2]) * con); }
          r += R; g += G; b += B; k++;
        }
        return [r / k, g / k, b / k];
      };
      const m0 = mean(sat, null), m1 = mean(sat, m0);
      const want = [S2L[(tone >> 16) & 255], S2L[(tone >> 8) & 255], S2L[tone & 255]];
      const gr = want[0] / Math.max(m1[0], 1e-4), gg = want[1] / Math.max(m1[1], 1e-4), gb = want[2] / Math.max(m1[2], 1e-4);
      const c0 = m0[0], c1 = m0[1], c2 = m0[2];
      for (let i = 0; i < d.length; i += 4) {
        let R = S2L[d[i]], G = S2L[d[i + 1]], B = S2L[d[i + 2]];
        const l = 0.2126 * R + 0.7152 * G + 0.0722 * B;
        R = c0 + (l + (R - l) * sat - c0) * con; G = c1 + (l + (G - l) * sat - c1) * con; B = c2 + (l + (B - l) * sat - c2) * con;
        d[i] = enc(R * gr); d[i + 1] = enc(G * gg); d[i + 2] = enc(B * gb); d[i + 3] = 255;
      }
    };

    const photoMaterial = async (m) => {
      const n = m.size;
      const albedo = await pixels(m.blobs.d, n);
      recolour(albedo, m.tone, m.sat, m.contrast);
      const albedoOut = new Uint8Array(albedo.buffer);
      /* surface: normal.xy from the GL normal map, roughness re-centred on the table, height */
      const normal = (await pixels(m.blobs.n, n)).slice();
      const rh = await pixels(m.blobs.rh, n);
      let sum = 0, k = 0;
      for (let i = 0; i < rh.length; i += 52) { sum += rh[i]; k++; }
      const mean = sum / k / 255, base = m.rough / 1000;
      const lut = new Uint8Array(256);
      for (let v = 0; v < 256; v++) {
        const r = Math.min(1, Math.max(0.05, base + (v / 255 - mean) * 0.8));
        const stored = m.ground ? r : Math.min(1, Math.max(0, 0.9 + (r - base) / 0.8));
        lut[v] = Math.round(stored * 255);
      }
      for (let i = 0; i < normal.length; i += 4) { normal[i + 2] = lut[rh[i]]; normal[i + 3] = rh[i + 1]; }
      return { albedo: albedoOut, surface: new Uint8Array(normal.buffer) };
    };

    /* a cut-out layer from a colour picture and an alpha picture, with flower heads
       painted over it by the kernel where asked */
    const photoCard = async (m, p) => {
      const n = m.size, bytes = n * n * 4;
      const colour = (await pixels(m.blobs.c, n)).slice();
      const alpha = await pixels(m.blobs.a, n);
      for (let i = 0; i < bytes; i += 4) colour[i + 3] = alpha[i];
      if (m.over >= 0) {
        x.paint_foliage(m.over + 100, n, p.a);
        const heads = new Uint8Array(x.memory.buffer, p.a, bytes);
        for (let i = 0; i < bytes; i += 4) {
          const a = heads[i + 3] / 255;
          if (a <= 0) continue;
          const b = colour[i + 3] / 255, out = a + b * (1 - a);
          for (let c = 0; c < 3; c++) colour[i + c] = Math.round((heads[i + c] * a + colour[i + c] * b * (1 - a)) / out);
          colour[i + 3] = Math.round(out * 255);
        }
      }
      new Uint8Array(x.memory.buffer, p.a, bytes).set(new Uint8Array(colour.buffer));
    };

    /* The smaller pictures of a surface. Slopes that cancel out when they are averaged are not gone: what was rough to the hand is now too small to see and must come back as a duller shine, or a board
       far off glitters like glass where it is merely full of cracks. How much shorter the mean of the normals has become tells how far they were spread (Toksvig); relief: how strongly the shader tilts them */
    const surfaceMips = (top, n, relief, ground, base) => {
      const levels = [top]; let s = n, X = new Float32Array(n * n), Y = new Float32Array(n * n), Z = new Float32Array(n * n), R = new Float32Array(n * n), H = new Float32Array(n * n);
      for (let i = 0, o = 0; i < n * n; i++, o += 4) { const x = (top[o] / 127.5 - 1) * relief, y = (top[o + 1] / 127.5 - 1) * relief, q = 1 / Math.sqrt(x * x + y * y + Math.max(1 - x * x - y * y, 0.1)); X[i] = x * q; Y[i] = y * q; Z[i] = Math.sqrt(Math.max(1 - x * x - y * y, 0.1)) * q; R[i] = top[o + 2]; H[i] = top[o + 3]; }
      while (s > 1) {
        const h = s >> 1, half = [X, Y, Z, R, H].map((A) => { const B = new Float32Array(h * h); for (let j = 0; j < h; j++) for (let i = 0; i < h; i++) { const a = (j * 2) * s + i * 2; B[j * h + i] = (A[a] + A[a + 1] + A[a + s] + A[a + s + 1]) / 4; } return B; });
        [X, Y, Z, R, H] = half; s = h; const out = new Uint8Array(s * s * 4);
        for (let i = 0, o = 0; i < s * s; i++, o += 4) {
          const len = Math.min(1, Math.hypot(X[i], Y[i], Z[i])), spread = Math.min(0.35, (1 - len) / Math.max(len, 0.05)), stored = R[i] / 255, rough = ground ? stored : Math.min(1, Math.max(0.05, base + (stored - 0.9) * 0.8)), a = rough * rough, dull = Math.pow(Math.min(1, a * a + 2 * spread), 0.25);
          out[o] = Math.round((X[i] / relief + 1) * 127.5); out[o + 1] = Math.round((Y[i] / relief + 1) * 127.5); out[o + 2] = Math.round(Math.min(1, ground ? dull : 0.9 + (dull - base) / 0.8) * 255); out[o + 3] = Math.round(H[i]);
        }
        levels.push(out);
      }
      return levels;
    };

    self.onmessage = async (e) => {
      const m = e.data;
      try {
        if (m.module) { x = (await WebAssembly.instantiate(m.module, {})).exports; self.postMessage({ ready: true }); return; }
        const t0 = performance.now();
        const n = m.size, bytes = n * n * 4;
        if (m.job === 'material') {
          let out;
          if (m.blobs) out = await photoMaterial(m);
          else {
            const p = pool(n);
            x.paint_material(m.id, n, m.tone, p.a, p.b, m.rough);
            out = { albedo: grab(p.a, bytes), surface: grab(p.b, bytes) };
          }
          const mips = surfaceMips(out.surface, n, m.relief || 1, m.ground, m.rough / 1000); self.postMessage({ job: m.job, id: m.id, albedo: out.albedo, mips, ms: performance.now() - t0 }, [out.albedo.buffer, ...mips.map((l) => l.buffer)]);
        } else {
          const p = pool(n);
          if (m.blobs) await photoCard(m, p); else x.paint_foliage(m.id, n, p.a);
          const levels = [grab(p.a, bytes)];
          x.foliage_mips(p.a, n, p.b);
          let off = 0;
          for (let s = n >> 1; s >= 1; s >>= 1) {
            levels.push(grab(p.b + off, s * s * 4));
            off += s * s * 4;
          }
          self.postMessage({ job: m.job, id: m.id, levels, ms: performance.now() - t0 }, levels.map((l) => l.buffer));
        }
      } catch (err) { self.postMessage({ error: String(err && err.stack || err), job: m.job, id: m.id }); }
    };
  }

  /* ---------- the plant scans ---------- */
  const bytesOf = (text) => {
    const s = atob(text), out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  };
  const plantGeo = (part, layer) => {
    const raw = bytesOf(part.v), view = new DataView(raw.buffer);
    const idx16 = new Uint16Array(bytesOf(part.i).buffer);
    const n = part.n, buf = new ArrayBuffer(n * 32), f32 = new Float32Array(buf), i8 = new Int8Array(buf), u8 = new Uint8Array(buf);
    const min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9];
    const flags = SK.F.ATLAS | SK.F.TRANSLUCENT | SK.F.UPLIGHT;
    for (let k = 0; k < n; k++) {
      const o = k * 16, f = k * 8, b = k * 32;
      for (let a = 0; a < 3; a++) {
        const v = view.getInt16(o + a * 2, true) / 10000;
        f32[f + a] = v;
        if (v < min[a]) min[a] = v;
        if (v > max[a]) max[a] = v;
        i8[b + 12 + a] = view.getInt8(o + 6 + a);
      }
      f32[f + 4] = view.getUint16(o + 10, true) / 65535;
      f32[f + 5] = view.getUint16(o + 12, true) / 65535;
      u8[b + 24] = 128; u8[b + 25] = 128; u8[b + 26] = 128; u8[b + 27] = raw[o + 9];
      u8[b + 28] = layer; u8[b + 29] = raw[o + 14]; u8[b + 30] = flags; u8[b + 31] = 128;
    }
    const indices = Uint32Array.from(idx16);
    return { vertices: u8, indices, count: indices.length, vertexCount: n, triangles: indices.length / 3, bounds: { min, max }, layer };
  };
  const unpackPlants = () => {
    SK.PLANTS = {};
    const plants = SK.assets && SK.assets.plants;
    if (!plants) return;
    for (const [name, plant] of Object.entries(plants)) {
      const layer = SK.LEAF['plant_' + name];
      if (layer === undefined) continue;
      SK.PLANTS[name] = plant.meshes.map((mesh) => {
        const geo = Object.assign(plantGeo(mesh.near, layer), { name: mesh.name, height: mesh.h, radius: mesh.r });
        geo.lod = Object.assign(plantGeo(mesh.far, layer), { name: mesh.name, height: mesh.h, radius: mesh.r });
        return geo;
      });
    }
  };

  SK.createTextures = async (gl, size, progress) => {
    const bytes = Uint8Array.from(atob(SK.wasmBase64), (c) => c.charCodeAt(0));
    const module = await WebAssembly.compile(bytes);
    const url = URL.createObjectURL(new Blob([`(${worker.toString()})()`], { type: 'text/javascript' }));
    const count = Math.max(2, Math.min(6, (navigator.hardwareConcurrency || 6) - 2));
    const FOL = 512, layers = SK.MATERIALS.length, cells = SK.FOLIAGE.length;
    const levels = Math.log2(size) + 1;

    const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    /* packed as they come out of the workers (01b): plain, these three took a gigabyte */
    const albedoS = SK.pack.stack(gl, { size, layers, srgb: true, aniso: 16 });
    const surfaceS = SK.pack.stack(gl, { size, layers, aniso: 16 });
    const foliageS = SK.pack.stack(gl, { size: FOL, layers: cells, srgb: true, wrap: gl.CLAMP_TO_EDGE, aniso: 16 });

    /* the skin of the straw roofs (tools/slama.py): colour and height, then slope, gaps and roughness */
    const reedJob = Promise.all(['a', 'b'].map((n) => fetch(`assets/slama_${n}.webp`).then((r) => { if (!r.ok) throw new Error('assets/slama_' + n + '.webp is missing'); return r.blob(); }).then((b) => createImageBitmap(b, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })))).then((pics) => {
      const t = gl.createTexture(), K = gl.TEXTURE_2D_ARRAY, W = pics[0].width, H = pics[0].height; gl.activeTexture(gl.TEXTURE15); gl.bindTexture(K, t); gl.texStorage3D(K, 12, gl.RGBA8, W, H, 2); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      pics.forEach((p, i) => { gl.texSubImage3D(K, 0, 0, 0, i, W, H, 1, gl.RGBA, gl.UNSIGNED_BYTE, p); p.close(); }); gl.generateMipmap(K); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT]]) gl.texParameteri(K, k, v); if (aniso) gl.texParameterf(K, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 16); gl.bindTexture(K, null); return t; });

    /* the pictures of the pack, as blobs the workers can decode */
    const assets = SK.assets || {};
    const blob = (text, type) => fetch(`data:${type};base64,${text}`).then((r) => r.blob());
    const materialJobs = SK.MATERIALS.filter((m) => !m.pic).map(async (m) => {
      const job = { job: 'material', id: m.layer, name: m.name, size, tone: parseInt(m.tone.slice(1), 16), rough: Math.round(m.rough * 1000), sat: m.sat, contrast: m.contrast, relief: m.normal, ground: SK.GROUND_MATERIALS.includes(m.name) };
      const key = assets.materials && assets.materials[m.name];
      const photo = key && assets.photos[key];
      if (photo) {
        const [d, n, rh] = await Promise.all([blob(photo.d, 'image/jpeg'), blob(photo.n, 'image/jpeg'), blob(photo.rh, 'image/jpeg')]);
        job.blobs = { d, n, rh };
      }
      return job;
    });
    const foliageJobs = SK.FOLIAGE.map(async (name, id) => {
      const job = { job: 'foliage', id, name, size: FOL, over: -1 };
      const card = name.startsWith('plant_') ? assets.plants && assets.plants[name.slice(6)] : assets.cards && assets.cards[name];
      if (card) {
        const [c, a] = await Promise.all([blob(card.c, 'image/jpeg'), blob(card.a, 'image/png')]);
        job.blobs = { c, a };
        if (card.over) job.over = id;
      }
      return job;
    });
    const jobs = await Promise.all(materialJobs.concat(foliageJobs));
    /* painted materials are the slow ones: they go out first, so the workers finish together */
    jobs.sort((a, b) => (a.blobs ? 1 : 0) - (b.blobs ? 1 : 0));
    const total = jobs.length;
    let done = 0;
    SK.textureTimes = {};
    await new Promise((resolve, reject) => {
      const workers = [];
      const feed = (w) => { const j = jobs.shift(); if (j) w.postMessage(j); };
      for (let i = 0; i < count; i++) {
        const w = new Worker(url);
        workers.push(w);
        w.onerror = (e) => reject(new Error('texture worker: ' + e.message));
        w.onmessage = (e) => {
          const m = e.data;
          if (m.error) { reject(new Error(`texture ${m.job} ${m.id}: ${m.error}`)); return; }
          if (!m.ready) {
            gl.activeTexture(gl.TEXTURE15);
            if (m.job === 'material') {
              albedoS.put(m.id, m.albedo); surfaceS.put(m.id, m.mips);
              SK.textureTimes[SK.MATERIALS[m.id].name] = Math.round(m.ms);
            } else {
              foliageS.put(m.id, m.levels);
              SK.textureTimes['card ' + SK.FOLIAGE[m.id]] = Math.round(m.ms);
            }
            done++;
            if (progress) progress(done / total);
            if (done === total) { workers.forEach((q) => q.terminate()); resolve(); return; }
          }
          feed(w);
        };
        w.postMessage({ module });
      }
    });
    URL.revokeObjectURL(url);
    await Promise.all(SK.MATERIALS.filter((m) => m.pic).map(async (m) => {
      const r = await fetch(m.pic); if (!r.ok) throw new Error(m.pic + ' is missing'); const p = await createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none', resizeWidth: size, resizeHeight: size }), flat = new Uint8Array(size * size * 4); for (let i = 0; i < flat.length; i += 4) { flat[i] = flat[i + 1] = 128; flat[i + 2] = 230; flat[i + 3] = 170; }
      albedoS.put(m.layer, p); p.close(); surfaceS.put(m.layer, Array.from({ length: levels }, (_, lv) => flat.subarray(0, (size >> lv) * (size >> lv) * 4)));
    }));
    const albedo = albedoS.finish(), surface = surfaceS.finish(), foliage = foliageS.finish();      /* the surfaces brought their smaller pictures along */
    unpackPlants();
    /* the pictures are on the graphics chip now: let the pack's text go */
    if (SK.assets) SK.assets = { materials: SK.assets.materials, unpacked: true };
    return { albedo, surface, foliage, reed: await reedJob, size };
  };
})();
