/* The renderer. Each picture:
     crowds are chosen (compute)  ->  the sun's four maps, each as often as it needs
     ->  depth of everything that is cut out of a card  ->  what every point is (G-buffer)
     ->  corners (ambient occlusion)  ->  the air (froxels)  ->  light, once for every point seen
     ->  water, smoke, flames  ->  the pictures of past frames gathered in (TAA)  ->  lens and film.
   Depth is reversed (1 at the eye, 0 at the sky), so far things keep their precision. */
(() => {
  'use strict';
  const SK = window.SK;
  const G = SK.gpu, W = G.wgsl;
  const CASCADES = 4, SHADOW = 2048;

  /* ---------- arithmetic ---------- */
  const m4 = () => new Float32Array(16);
  const mul = (o, a, b) => { for (let c = 0; c < 4; c++) { const b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3]; o[c * 4] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3; o[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3; o[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3; o[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3; } return o; };
  const reversed = (o, fy, aspect, near) => { o.fill(0); o[0] = fy / aspect; o[5] = fy; o[11] = -1; o[14] = near; return o; };
  const ortho = (o, l, r, b, t, n, f) => { o.fill(0); o[0] = 2 / (r - l); o[5] = 2 / (t - b); o[10] = -1 / (f - n); o[12] = -(r + l) / (r - l); o[13] = -(t + b) / (t - b); o[14] = -n / (f - n); o[15] = 1; return o; };
  /* the planes that bound a view: each [a,b,c,d] with a x + b y + c z + d >= 0 inside */
  const planesOf = (m, reverse, out) => {
    const row = (i) => [m[i], m[4 + i], m[8 + i], m[12 + i]];
    const x = row(0), y = row(1), z = row(2), w = row(3), P = out || [];
    const list = [[0, 1], [0, -1], [1, 1], [1, -1]];
    list.forEach(([a, s], k) => { const r = a ? y : x; P[k] = [w[0] + s * r[0], w[1] + s * r[1], w[2] + s * r[2], w[3] + s * r[3]]; });
    P[4] = reverse ? [w[0] - z[0], w[1] - z[1], w[2] - z[2], w[3] - z[3]] : [z[0], z[1], z[2], z[3]];
    P[5] = reverse ? [0, 0, 0, 1] : [w[0] - z[0], w[1] - z[1], w[2] - z[2], w[3] - z[3]];
    for (const p of P) { const l = Math.hypot(p[0], p[1], p[2]) || 1; p[0] /= l; p[1] /= l; p[2] /= l; p[3] /= l; }
    return P;
  };
  const sphereIn = (P, x, y, z, r) => { for (let i = 0; i < 6; i++) { const p = P[i]; if (p[0] * x + p[1] * y + p[2] * z + p[3] < -r) return false; } return true; };
  const boxIn = (P, lo, hi) => { for (let i = 0; i < 6; i++) { const p = P[i]; if (p[0] * (p[0] >= 0 ? hi[0] : lo[0]) + p[1] * (p[1] >= 0 ? hi[1] : lo[1]) + p[2] * (p[2] >= 0 ? hi[2] : lo[2]) + p[3] < 0) return false; } return true; };
  const boxDistance = (p, lo, hi) => Math.hypot(Math.max(lo[0] - p[0], 0, p[0] - hi[0]), Math.max(lo[1] - p[1], 0, p[1] - hi[1]), Math.max(lo[2] - p[2], 0, p[2] - hi[2]));
  G.math = { mul, reversed, ortho, planesOf, sphereIn, boxIn, boxDistance };

  /* ---------- geometry ---------- */
  /* Vertex, 32 bytes: position f32x3 | normal snorm8x4 | uv f32x2 | color unorm8x4 | params unorm8x4 */
  const VERTEX = [{ arrayStride: 32, attributes: [
    { shaderLocation: 0, offset: 0, format: 'float32x3' }, { shaderLocation: 1, offset: 12, format: 'snorm8x4' }, { shaderLocation: 2, offset: 16, format: 'float32x2' },
    { shaderLocation: 3, offset: 24, format: 'unorm8x4' }, { shaderLocation: 4, offset: 28, format: 'unorm8x4' }] }];
  G.VERTEX = VERTEX;
  const CHUNK = 28;      /* metres: big still meshes are cut into squares so what is out of sight is not drawn */

  /* sorts a mesh's triangles into squares of ground, and within each the solid ones before the cut-out ones */
  const prepare = (data, chunked) => {
    const bytes = data.vertices instanceof ArrayBuffer ? new Uint8Array(data.vertices) : new Uint8Array(data.vertices.buffer, data.vertices.byteOffset, data.vertices.byteLength);
    const count = data.count || data.indices.length, I = data.indices;
    const f = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength >> 2);
    const tris = count / 3, big = chunked && tris > 6000 && data.bounds && Math.max(data.bounds.max[0] - data.bounds.min[0], data.bounds.max[2] - data.bounds.min[2]) > CHUNK * 1.5;
    const cells = new Map();
    for (let i = 0; i < count; i += 3) {
      const a = I[i], cut = bytes[a * 32 + 30] & 1;
      let key = 0;
      if (big) key = Math.floor((f[a * 8] + f[I[i + 1] * 8] + f[I[i + 2] * 8]) / 3 / CHUNK) * 65536 + Math.floor((f[a * 8 + 2] + f[I[i + 1] * 8 + 2] + f[I[i + 2] * 8 + 2]) / 3 / CHUNK);
      let c = cells.get(key);
      if (!c) cells.set(key, (c = [[], []]));
      c[cut].push(a, I[i + 1], I[i + 2]);
    }
    const out = new Uint32Array(count), parts = [];
    let at = 0;
    for (const c of cells.values()) {
      const part = { solidFrom: at, solid: c[0].length, cutFrom: at + c[0].length, cut: c[1].length, lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] };
      for (const list of c) for (const v of list) { out[at++] = v; for (let a = 0; a < 3; a++) { const p = f[v * 8 + a]; if (p < part.lo[a]) part.lo[a] = p; if (p > part.hi[a]) part.hi[a] = p; } }
      parts.push(part);
    }
    return { bytes, indices: out, parts, count, bounds: data.bounds || (parts.length ? { min: parts[0].lo, max: parts[0].hi } : { min: [0, 0, 0], max: [0, 0, 0] }) };
  };

  const transformBox = (lo, hi, m) => {
    const min = [m[12], m[13], m[14]], max = [m[12], m[13], m[14]];
    for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) { const a = m[c * 4 + r] * lo[c], b = m[c * 4 + r] * hi[c]; min[r] += Math.min(a, b); max[r] += Math.max(a, b); }
    return { min, max };
  };

  SK.createRenderer = async (canvas) => {
    const device = await G.init(canvas);
    SK.buildMaterialShaders();

    /* ---------- the frame's facts ---------- */
    const frameData = new Float32Array(G.FRAME_FLOATS), AT = G.FRAME_AT;
    const frameBuf = G.uniform(G.FRAME_FLOATS * 4, 'frame');
    const cascadeBufs = Array.from({ length: CASCADES }, (_, i) => G.uniform(G.FRAME_FLOATS * 4, 'frame-sun-' + i));
    const noise = G.texture({ width: 256, height: 256, label: 'dice' });
    {
      const d = new Uint8Array(256 * 256 * 4);
      let s = 0x9e3779b9;
      const rnd = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s & 255; };
      for (let i = 0; i < 256 * 256; i++) { d[i * 4] = rnd(); d[i * 4 + 1] = rnd(); d[i * 4 + 2] = rnd(); d[i * 4 + 3] = rnd(); }
      G.upload(noise, d, 256, 256);
    }
    const VFC = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT | GPUShaderStage.COMPUTE;
    const frameLayout = G.layout([
      { binding: 0, visibility: VFC, buffer: { type: 'uniform' } },
      { binding: 1, visibility: VFC, sampler: { type: 'filtering' } },
      { binding: 2, visibility: VFC, sampler: { type: 'filtering' } },
      { binding: 3, visibility: VFC, sampler: { type: 'non-filtering' } },
      { binding: 4, visibility: VFC, texture: {} },
    ], 'frame');
    const frameGroup = (buf) => device.createBindGroup({ layout: frameLayout, entries: [
      { binding: 0, resource: { buffer: buf } }, { binding: 1, resource: G.sampler.repeat }, { binding: 2, resource: G.sampler.clampAniso },
      { binding: 3, resource: G.sampler.nearest }, { binding: 4, resource: noise.createView() }] });
    const mainGroup = frameGroup(frameBuf), sunGroups = cascadeBufs.map(frameGroup);

    /* ---------- the material and the things that wear it ---------- */
    const FS = GPUShaderStage.FRAGMENT, VS = GPUShaderStage.VERTEX;
    const materialLayout = G.layout([
      { binding: 0, visibility: FS, texture: { viewDimension: '2d-array' } },
      { binding: 1, visibility: FS, texture: { viewDimension: '2d-array' } },
      { binding: 2, visibility: FS, texture: { viewDimension: '2d-array' } },
      { binding: 3, visibility: FS, texture: { viewDimension: '2d-array' } },
      { binding: 4, visibility: FS, buffer: { type: 'uniform' } },
      { binding: 5, visibility: FS, texture: {} },
      { binding: 6, visibility: FS, buffer: { type: 'uniform' } },
    ], 'material');
    const objectLayout = G.layout([
      { binding: 0, visibility: VS, buffer: { type: 'uniform', hasDynamicOffset: true } },
      { binding: 1, visibility: VS, buffer: { type: 'read-only-storage' } },
      { binding: 2, visibility: VS, buffer: { type: 'read-only-storage' } },
    ], 'object');

    const HEAD = W.GROUP0 + W.MATH + W.NOISE + W.WIND + W.GBUFFER;
    const stdModule = G.module(HEAD + W.STD_VERTEX + W.STD_FRAGMENT.replace('fn groundAt', 'fn groundAt'), 'standard');
    const cutModule = G.module(HEAD + W.STD_VERTEX + W.STD_CUT, 'standard-cut');
    const stdLayout = G.pipelineLayout([frameLayout, materialLayout, objectLayout]);
    const GTARGETS = [{ format: 'rgba8unorm-srgb' }, { format: 'rgb10a2unorm' }, { format: 'rgba8unorm' }, { format: 'rg16float' }];
    G.GTARGETS = GTARGETS;
    const depthState = (compare, write) => ({ format: 'depth32float', depthWriteEnabled: write, depthCompare: compare });
    const SUN_DEPTH = { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less', depthBias: 2, depthBiasSlopeScale: 2.5 };
    G.depthState = depthState; G.SUN_DEPTH = SUN_DEPTH;
    G.PASS = {
      sun: G.passInfo('shadow', [], SUN_DEPTH), prepass: G.passInfo('depth', [], depthState('greater', true)), surfaces: G.passInfo('gbuffer', GTARGETS, depthState('greater', true)),
      through: G.passInfo('transparent', [{ format: 'rgba16float' }], depthState('greater', false)), roofs: G.passInfo('roofs', [], depthState('less', true)),
    };
    const std = {};
    for (const [side, cull] of [['two', 'none'], ['one', 'back']]) {
      std['solid-' + side] = G.render({ label: 'std solid ' + side, layout: stdLayout, vertex: { module: stdModule, entryPoint: 'vs', buffers: VERTEX }, fragment: { module: stdModule, entryPoint: 'fs', targets: GTARGETS }, primitive: { cullMode: cull }, depthStencil: depthState('greater', true) });
      std['cutg-' + side] = G.render({ label: 'std cut ' + side, layout: stdLayout, vertex: { module: stdModule, entryPoint: 'vs', buffers: VERTEX }, fragment: { module: stdModule, entryPoint: 'fs', targets: GTARGETS }, primitive: { cullMode: cull }, depthStencil: depthState('equal', false) });
      std['pre-' + side] = G.render({ label: 'std prepass ' + side, layout: stdLayout, vertex: { module: cutModule, entryPoint: 'vs', buffers: VERTEX }, fragment: { module: cutModule, entryPoint: 'fs', targets: [] }, primitive: { cullMode: cull }, depthStencil: depthState('greater', true) });
    }
    /* a copy giving way to another level of detail: the two take complementary points of the picture */
    const fadeSource = W.STD_FRAGMENT.replace('@fragment fn fs(v: VOut, @builtin(front_facing) front: bool) -> GOut {', `@fragment fn fs(v: VOut, @builtin(front_facing) front: bool) -> GOut {
  let cutA = textureSample(tFoliage, sRepeat, v.uv, v.what.x).a;
  let dice = fract(52.9829189 * fract(dot(v.p.xy + vec2f((F.jitter.z % 64.0) * 5.588), vec2f(0.06711056, 0.00583715))));
  if ((v.share >= 0.0 && v.share < 0.999 && dice >= v.share) || (v.share < 0.0 && dice < 1.0 + v.share)) { discard; }
  if ((v.what.y & 1u) != 0u && cutA < 0.5) { discard; }`);
    const fadeModule = G.module(HEAD + W.STD_VERTEX + fadeSource, 'standard-fade');
    std.fade = G.render({ label: 'std fade', layout: stdLayout, vertex: { module: fadeModule, entryPoint: 'vs', buffers: VERTEX }, fragment: { module: fadeModule, entryPoint: 'fs', targets: GTARGETS }, primitive: { cullMode: 'none' }, depthStencil: depthState('greater', true) });
    std.sun = G.render({ label: 'std sun', layout: stdLayout, vertex: { module: cutModule, entryPoint: 'vs', buffers: VERTEX }, primitive: { cullMode: 'none' }, depthStencil: SUN_DEPTH });
    std.sunCut = G.render({ label: 'std sun cut', layout: stdLayout, vertex: { module: cutModule, entryPoint: 'vs', buffers: VERTEX }, fragment: { module: cutModule, entryPoint: 'fs', targets: [] }, primitive: { cullMode: 'none' }, depthStencil: SUN_DEPTH });

    /* ---------- the store of choosing: which instances a view draws ---------- */
    const VIS = 1 << 19;
    const visData = new Uint32Array(VIS), visBuf = G.buffer(VIS * 4, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST, 'visible');
    let visAt = 1;
    let objCap = 1024, objData = new Float32Array(objCap * 64), objBuf = null;
    const objects = [], customs = [];
    /* This chip removes hidden surfaces by itself as long as everything is solid; a leaf cut out of its card stops that. So the solid things go first and the leaves after them */
    const CUT = /^(trees|plants|fern|beech|tufts|litter|yardlife)/, rank = (c) => (c.late ? 2 : CUT.test(c.name || '') ? 1 : 0), order = (a, b) => rank(a) - rank(b);
    const makeObjBuffer = () => { objBuf = G.buffer(objCap * 256, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, 'objects'); for (const o of objects) o.group = null; };
    makeObjBuffer();
    const objectGroup = (instances) => device.createBindGroup({ layout: objectLayout, entries: [
      { binding: 0, resource: { buffer: objBuf, size: 96 } }, { binding: 1, resource: { buffer: instances } }, { binding: 2, resource: { buffer: visBuf } }] });
    const identityInstance = (() => { const d = new Float32Array(20); d[0] = d[5] = d[10] = d[15] = 1; d[16] = d[17] = d[18] = d[19] = 1; return G.storage(d, 'identity'); })();

    const meshes = new Map();
    const upload = (geo, chunked) => {
      if (geo.gpu) return geo.gpu;
      const data = geo.build ? geo.build() : geo;
      if (data.gpu) return (geo.gpu = data.gpu);
      const p = prepare(data, chunked);
      const mesh = { vbo: G.vertex(p.bytes), ibo: G.index(p.indices), parts: p.parts, count: p.count, bounds: p.bounds, data };
      data.gpu = geo.gpu = mesh;
      return mesh;
    };

    let material = null;
    const identity = SK.m4.create();

    /* ---------- the targets ---------- */
    let T = null, size = [1, 1];
    const RT = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC;
    const resize = (w, h) => {
      if (T && T.w === w && T.h === h) return;
      if (T) for (const k of Object.keys(T)) if (T[k] && T[k].destroy) T[k].destroy();
      size = [w, h];
      const t = (format, usage, label, ww = w, hh = h) => G.texture({ width: ww, height: hh, format, usage, label });
      T = {
        w, h,
        depth: t('depth32float', RT, 'depth'),
        gA: t('rgba8unorm-srgb', RT, 'albedo'), gB: t('rgb10a2unorm', RT, 'normal'), gC: t('rgba8unorm', RT, 'rough'), gV: t('rg16float', RT, 'velocity'),
        hdr: t('rgba16float', RT | GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_SRC, 'light'),
        behind: t('rgba16float', GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST, 'behind'),
      };
      if (engine.parts) for (const p of engine.parts) if (p.resize) p.resize(T);
    };

    /* ---------- the sun's maps ---------- */
    const sunMap = G.texture({ width: SHADOW, height: SHADOW, layers: CASCADES, format: 'depth32float', usage: RT, label: 'sun maps' });
    const sunViews = Array.from({ length: CASCADES }, (_, i) => sunMap.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1 }));
    const FAR = [13, 40, 125, 430], EVERY = [1, 2, 8, 32], MARGIN = [1.04, 1.08, 1.16, 1.3];
    const cascades = Array.from({ length: CASCADES }, () => ({ vp: m4(), planes: [], centre: [1e9, 0, 0], radius: 0, dir: [0, 1, 0], due: true, fresh: false }));

    const cascadeMatrix = (i, f) => {
      const c = cascades[i], near = i ? FAR[i - 1] * 0.82 : 0.1, far = FAR[i];
      const tanY = 1 / f.proj[5], tanX = 1 / f.proj[0], k2 = tanX * tanX + tanY * tanY;
      const z = Math.min(far, (near + far) * 0.5 * (1 + k2));
      const radius = Math.sqrt((far - z) * (far - z) + far * far * k2);
      const v = f.view, dir = [-v[2], -v[6], -v[10]];
      const centre = [f.camPos[0] + dir[0] * z, f.camPos[1] + dir[1] * z, f.camPos[2] + dir[2] * z];
      return { centre, radius };
    };
    const lightView = m4();
    const fitCascade = (i, f, sun) => {
      const c = cascades[i], want = cascadeMatrix(i, f);
      const r = Math.ceil(want.radius * MARGIN[i] * 2) / 2;
      const up = Math.abs(sun[1]) > 0.97 ? [0, 0, -1] : [0, 1, 0];
      lightView.set(SK.m4.lookAt(SK.m4.create(), sun, [0, 0, 0], up));
      const p = SK.m4.transformPoint(lightView, want.centre), texel = 2 * r / SHADOW;
      p[0] = Math.floor(p[0] / texel) * texel; p[1] = Math.floor(p[1] / texel) * texel;
      const reach = i < 2 ? 260 : 620;      /* how far toward the sun things still throw into this map */
      const o = ortho(m4(), p[0] - r, p[0] + r, p[1] - r, p[1] + r, -p[2] - reach, -p[2] + r + 60);
      mul(c.vp, o, lightView);
      c.centre = want.centre; c.radius = r; c.dir = sun.slice(); c.texel = texel;
      planesOf(c.vp, false, c.planes);
      c.fresh = true;
    };
    let tick = 0;
    const planSun = (f, sun) => {
      for (let i = 0; i < CASCADES; i++) {
        const c = cascades[i];
        const want = cascadeMatrix(i, f);
        const slid = Math.hypot(want.centre[0] - c.centre[0], want.centre[1] - c.centre[1], want.centre[2] - c.centre[2]);
        const turned = Math.hypot(sun[0] - c.dir[0], sun[1] - c.dir[1], sun[2] - c.dir[2]);
        const every = (SK.PERF && SK.PERF.every) || EVERY;
        c.due = !c.fresh || f.cut || tick % every[i] === (i % every[i]) || slid + want.radius > c.radius * 1.0 || turned > 0.02;
        if (c.due) fitCascade(i, f, sun);
      }
    };

    /* ---------- lamps and fires ---------- */
    const MAX_LIGHTS = 48;
    const lightData = new Float32Array(MAX_LIGHTS * 8), lightBuf = G.buffer(MAX_LIGHTS * 32, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST, 'lamps');
    const points = [];
    let lightCount = 0;
    const lighting = {
      points,
      point(pos, color, radius, intensity, flicker = 0, o = {}) { const l = Object.assign({ p: pos.slice(), c: color.slice(), r: radius, i: intensity, f: flicker, own: Math.abs(Math.sin(pos[0] * 12.9 + pos[2] * 4.1)) }, o); points.push(l); return l; },
      touch() {},
      selectPoints(eye, time) {
        const rooms = (SK.indoor && SK.indoor.rooms) || [];
        const near = [];
        for (const l of points) {
          const d = Math.hypot(l.p[0] - eye[0], l.p[1] - eye[1], l.p[2] - eye[2]);
          if (d > 60 || (l.dusk >= 0 && SK.candles && SK.candles(l.dusk) < 0.02)) continue;
          near.push([d, l]);
        }
        near.sort((a, b) => a[0] - b[0]);
        lightCount = Math.min(MAX_LIGHTS, near.length);
        for (let n = 0; n < lightCount; n++) {
          const l = near[n][1], t = time + l.own * 7, lit = l.dusk >= 0 && SK.candles ? SK.candles(l.dusk) : 1;
          const fl = lit + lit * l.f * ((SK.noise2(t * 2.1, 3, 5) - 0.5) * 0.7 + (SK.noise2(t * 8.5, 7, 5) - 0.5) * 0.45), k = l.i * fl;
          if (l.home) { if (l.candle) l.home.flickC = fl; else l.home.flick = fl; }
          lightData.set([l.p[0], l.p[1], l.p[2], l.r, l.c[0] * k, l.c[1] * k, l.c[2] * k, l.room && !rooms.includes(l.room) ? 0.25 : 1], n * 8);
        }
        if (lightCount) G.write(lightBuf, lightData, 0, 0, lightCount * 8);
      },
      /* the map of what closes off the sky (25-forest): the scene's shaders read it for moss and needle floor */
      setOcclusion(data, side) { occ = G.wrapTexture(G.texture({ width: side, height: side, format: 'rgba32float', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST, label: 'canopy' })); G.upload(occ.tex, data, side, side, 0, 0, 16); },
      rooms() {},
      /* a program that draws leaves into the sun's maps is told where the pools are (07-glsl, sk_gapAt) */
      gaps(program, sun) {
        const gl = engine.gl, on = !!(occ && SK.pools && sun && sun[1] > 0);
        if (on) {
          gl.activeTexture(gl.TEXTURE0 + 24); gl.bindTexture(gl.TEXTURE_2D, SK.pools.texture(gl)); program.set('uGapPool', 24);
          gl.activeTexture(gl.TEXTURE0 + 25); gl.bindTexture(gl.TEXTURE_2D, SK.pools.woods(gl)); program.set('uGapWoods', 25);
          program.tex('uGapOcc', occ);
        }
        program.set('uGapSun', on ? [sun[0], sun[1], sun[2]] : [0, 0, 0]);
      },
    };

    /* ---------- what the scene's own programs are told of the frame ---------- */
    let occ = null, noOcc = null;
    const facts = { eye: [0, 0, 0], time: 0, wind: [0, 0, 0], sun: [0, 1, 0] };
    const bindFrame = (p) => {
      if (!noOcc) noOcc = G.tex({ width: 1, height: 1, data: new Uint8Array(4) });
      p.set('uViewProj', jitterVP); p.set('uCleanViewProj', cleanVP); p.set('uPrevViewProj', prevVP);
      p.set('uCamPos', facts.eye); p.set('uTime', facts.time); p.set('uWind', facts.wind); p.set('uSunDir', facts.sun); p.set('uOccOn', occ ? 1 : 0);
      p.tex('uOccTex', occ || noOcc);
      return p;
    };

    /* ---------- a view's list of draws ---------- */
    const listStd = (planes, cam, view) => {
      const out = [];
      for (const o of objects) {
        if (!o.visible || (view === 'sun' && !o.castShadow)) continue;
        if (o.maxDistance && o.dist > o.maxDistance) continue;
        if (!boxIn(planes, o.bounds.min, o.bounds.max)) continue;
        const useLow = o.low && o.dist > o.lodDistance;
        const mesh = useLow ? o.low : o.mesh;
        if (o.instanced) {
          const first = visAt, S = o.spheres, P = planes, far = o.maxDistance ? o.maxDistance : 0;
          let n = 0;
          for (let i = 0; i < o.instanceCount; i++) {
            const x = S[i * 4], y = S[i * 4 + 1], z = S[i * 4 + 2], r = S[i * 4 + 3];
            if (r <= 0) continue;
            if (far && Math.hypot(x - cam[0], z - cam[2]) - r > far) continue;
            if (!sphereIn(P, x, y, z, r)) continue;
            if (visAt >= VIS) break;
            visData[visAt++] = i; n++;
          }
          if (n) out.push({ o, mesh, part: null, first, n });
        } else {
          for (const part of mesh.parts) {
            const still = o.model === identity;
            if (still && mesh.parts.length > 1 && !boxIn(planes, part.lo, part.hi)) continue;
            out.push({ o, mesh, part, first: 0, n: 1 });
          }
        }
      }
      return out;
    };

    /* kind: 'solid' | 'cut' | 'all'; pipe(o) gives the pipeline */
    const drawList = (pass, list, which, pipe) => {
      let lastPipe = null, lastGroup = null, lastMesh = null, calls = 0, tris = 0;
      for (const d of list) {
        const ranges = d.part ? [d.part] : d.mesh.parts;
        for (const part of ranges) {
          const from = which === 'cut' ? part.cutFrom : part.solidFrom;
          const count = which === 'cut' ? part.cut : which === 'solid' ? part.solid : part.solid + part.cut;
          if (!count) continue;
          const p = pipe(d.o).p;
          if (p !== lastPipe) { pass.setPipeline(p); lastPipe = p; }
          if (d.o.group !== lastGroup) { pass.setBindGroup(2, d.o.group, [d.o.slot * 256]); lastGroup = d.o.group; }
          if (d.mesh !== lastMesh) { pass.setVertexBuffer(0, d.mesh.vbo); pass.setIndexBuffer(d.mesh.ibo, 'uint32'); lastMesh = d.mesh; }
          pass.drawIndexed(count, d.n, from, 0, d.first);
          calls++; tris += count / 3 * d.n;
        }
      }
      return [calls, tris];
    };

    const stats = { drawCalls: 0, triangles: 0, shadowCalls: 0, shadowTriangles: 0, objects: 0 };
    const prevVP = m4(), cleanVP = m4(), jitterVP = m4(), proj = m4(), jproj = m4(), inv = m4();
    let hadPrev = false, lastTime = 0, lastEye = null, lastDir = null;
    const timer = G.timer();

    const engine = {
      gpu: G, device, stats, timer, objects, customs, lighting, parts: [],
      frameLayout, frameGroup: mainGroup, materialLayout, objectLayout, stdLayout,
      sunMap, noise, lightBuf, frameBuf,
      get size() { return size; }, get targets() { return T; }, get samples() { return 1; },
      plates() {},
      get lightCount() { return lightCount; },
      resize, upload, bindFrame,
      prof: {
        can: timer.can,
        get on() { return timer.on; },
        set(v) { timer.set(v); },
        table() { const q = timer.table(); return { pictures: q.frames, ms: q.ms, sum: q.ms.whole }; },
        clear() { timer.clear(); }, left: () => 0, poll() {}, mark() {},
      },

      setTextures(t) {
        const C = G.GL, as = (tex) => gl.adopt(tex, C.TEXTURE_2D_ARRAY);
        this.textures = { albedo: as(t.albedo), surface: as(t.surface), foliage: as(t.foliage), reed: as(t.reed), size: t.size };
        const matInfo = new Float32Array(256);
        SK.MATERIALS.forEach((m, i) => matInfo.set([1 / m.size, m.rough, m.normal, m.metal || 0], i * 4));
        const info = G.filled(matInfo, GPUBufferUsage.UNIFORM, 'matInfo');
        const mapAt = G.uniform(16, 'mapAt');
        this.mapAt = mapAt;
        const flat = G.texture({ width: 1, height: 1, format: 'r32float', label: 'no height' });
        const bind = (height) => { engine.material = material = device.createBindGroup({ layout: materialLayout, entries: [
          { binding: 0, resource: t.albedo.createView() }, { binding: 1, resource: t.surface.createView() }, { binding: 2, resource: t.foliage.createView() },
          { binding: 3, resource: t.reed.createView({ dimension: '2d-array' }) }, { binding: 4, resource: { buffer: info } }, { binding: 5, resource: height.createView() }, { binding: 6, resource: { buffer: mapAt } }] }); };
        bind(flat);
        this.setHeightMap = (tex, x0, z0, cell, cells) => { G.write(mapAt, new Float32Array([x0, z0, 1 / cell, cells])); bind(tex); };
      },

      add(geo, opts) {
        const o = opts || {};
        const mesh = upload(geo, !o.instances && !o.model);
        const low = o.lod ? upload(o.lod.geo, false) : null;
        const obj = {
          name: o.name || '', mesh, low, geo: mesh, lodDistance: o.lod ? o.lod.distance : 0, model: o.model || identity,
          castShadow: o.castShadow === undefined ? true : o.castShadow, maxDistance: o.maxDistance || 0,
          windAmp: o.windAmp === undefined ? 0.06 : o.windAmp, tint: o.tint || [1, 1, 1, 1], twoSided: o.twoSided !== false,
          visible: true, instanced: !!o.instances, instanceData: o.instances || null, instanceCount: o.instances ? o.instances.length / 20 : 1,
          bounds: null, spheres: null, group: null, slot: objects.length, dist: 0,
        };
        const b = mesh.bounds;
        if (o.instances) {
          obj.instances = G.buffer(o.instances.byteLength, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST, obj.name);
          G.write(obj.instances, o.instances);
          obj.refresh = () => {
            const d = obj.instanceData, n = obj.instanceCount, S = obj.spheres || (obj.spheres = new Float32Array(n * 4));      /* setInstances sees that there is room */
            const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
            for (let i = 0; i < n; i++) {
              const m = d.subarray(i * 20, i * 20 + 16), box = transformBox(b.min, b.max, m);
              const cx = (box.min[0] + box.max[0]) / 2, cy = (box.min[1] + box.max[1]) / 2, cz = (box.min[2] + box.max[2]) / 2;
              const r = Math.hypot(box.max[0] - cx, box.max[1] - cy, box.max[2] - cz);
              const gone = Math.abs(m[0]) + Math.abs(m[5]) + Math.abs(m[10]) < 1e-6;
              S.set([cx, cy, cz, gone ? 0 : r + 0.2], i * 4);
              if (!gone) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], box.min[a]); hi[a] = Math.max(hi[a], box.max[a]); }
            }
            obj.bounds = { min: lo, max: hi };
          };
          obj.refresh();
          obj.write = () => { G.write(obj.instances, obj.instanceData); obj.refresh(); };
        } else {
          obj.instances = identityInstance;
          obj.bounds = o.model ? transformBox(b.min, b.max, o.model) : b;
        }
        if (objects.length >= objCap) { objCap *= 2; objData = new Float32Array(objCap * 64); makeObjBuffer(); }
        objects.push(obj);
        return obj;
      },

      /* new copies for a thing that sorts its own: 20 numbers each, the first n of data */
      setInstances(obj, data, n) {
        obj.instanceCount = n;
        if (!n) return;
        const bytes = n * 80;
        if (obj.instances.size < bytes) { obj.instances.destroy(); obj.instances = G.buffer(Math.ceil(bytes * 1.5 / 16) * 16, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST, obj.name); obj.group = null; }
        if (!obj.instanceData || obj.instanceData.length < n * 20) obj.instanceData = new Float32Array(Math.ceil(n * 1.5) * 20);
        obj.instanceData.set(data.subarray(0, n * 20));
        if (!obj.spheres || obj.spheres.length < n * 4) obj.spheres = new Float32Array(Math.ceil(n * 1.5) * 4);
        G.write(obj.instances, obj.instanceData, 0, 0, n * 20);
        obj.refresh();
      },
      /* a thing with its own shader: { name, layer: 'opaque' | 'transparent', castShadow, draw(frame), drawShadow(frame, lightViewProj, cascade), prepare(frame, viewProj, planes) } */
      addCustom(c) {
        const k = Object.assign({ layer: 'opaque', visible: true }, c);
        const guard = (what, info, fn) => (...a) => {
          if (k.failed) return;
          try { if (info) gl.begin(a[0], info); fn(...a); } catch (err) { k.failed = true; k.visible = false; G.errors.push(`${k.name || 'custom'} (${what}): ${err.message}`); console.error(`"${k.name}" failed while drawing`, err); }
          if (info) gl.end();
        };
        if (!c.draw && !c.drawShadow && !c.steps) { customs.push(k); customs.sort(order); return k; }      /* one that draws on WebGPU itself */
        const own = { draw: c.draw, steps: c.steps, prepare: c.prepare, drawShadow: c.drawShadow, before: c.before };
        const all = own.steps ? (frame) => { const g = own.steps.call(k, frame); while (!g.next().done); } : own.draw ? (frame) => own.draw.call(k, frame) : null;
        k.prepare = own.prepare || own.before ? guard('prepare', null, (view) => { if (own.prepare) own.prepare.call(k, view.frame, view.viewProj, view.planes); if (own.before) own.before.call(k, view.frame); }) : null;
        k.depth = k.gbuffer = k.transparent = k.shadow = k.roofs = null;
        if (all && k.layer === 'transparent') k.transparent = guard('see-through', G.PASS.through, (pass, view) => all(view.frame));
        else if (all) k.gbuffer = guard('surfaces', G.PASS.surfaces, (pass, view) => all(view.frame));
        if (own.drawShadow) {
          k.shadow = guard('shade', G.PASS.sun, (pass, i, view) => own.drawShadow.call(k, view.frame, cascades[i].vp, i));
          if (k.name === 'models') k.roofs = guard('roofs', G.PASS.roofs, (pass, planes, group, vp, look) => own.drawShadow.call(k, look, vp, look.below ? 2 : 3));
        }
        customs.push(k);
        customs.sort(order);
        return k;
      },
      /* a module may hang work of its own before each picture here (the scanned clumps sort their lists so) */
      steps() {},
      again() {},
      early() {},
      finish() {}, settle() {},
      async drained() { await device.queue.onSubmittedWorkDone(); },

      /* the tops of all that is built, as heights over a square of land: drawn from above, read back once */
      async roofs(x0, z0, side, F, below) {
        const top = 220, low = -60;
        const view = SK.m4.lookAt(SK.m4.create(), [x0 + side / 2, below ? low : top, z0 + side / 2], [x0 + side / 2, below ? top : low, z0 + side / 2], [0, 0, -1]);
        const vp = mul(m4(), ortho(m4(), -side / 2, side / 2, -side / 2, side / 2, 1, top - low), view);
        const data = frameData.slice(); data.set(vp, AT.viewProj);
        const buf = G.uniform(data.byteLength); G.write(buf, data);
        const group = frameGroup(buf);
        const depth = G.texture({ width: F, height: F, format: 'depth32float', usage: RT | GPUTextureUsage.COPY_SRC });
        const planes = planesOf(vp, false, []);
        visAt = 1; visData[0] = 0;
        const cam = [x0 + side / 2, 60, z0 + side / 2];
        for (const o of objects) o.dist = 0;
        const list = listStd(planes, cam, 'sun');
        this.writeObjects();
        G.write(visBuf, visData, 0, 0, visAt);
        const enc = device.createCommandEncoder();
        const pass = enc.beginRenderPass({ colorAttachments: [], depthStencilAttachment: { view: depth.createView(), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' } });
        pass.setBindGroup(0, group); pass.setBindGroup(1, material);
        drawList(pass, list, 'all', () => std.sun);
        const look = { camPos: cam, time: 0, wind: [0, 0, 0], tick: 0, cut: true, roofs: true, below: !!below, viewProj: vp, planes, proj: vp, lod: null, sky: null };
        for (const c of customs) if (c.visible && c.roofs) c.roofs(pass, planes, group, vp, look);
        pass.end();
        G.flush();
        const row = Math.ceil(F * 4 / 256) * 256, out = G.buffer(row * F, GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ);
        enc.copyTextureToBuffer({ texture: depth }, { buffer: out, bytesPerRow: row }, [F, F]);
        device.queue.submit([enc.finish()]);
        await out.mapAsync(GPUMapMode.READ);
        const raw = new Float32Array(out.getMappedRange()), stride = row / 4, h = new Float32Array(F * F);
        for (let j = 0; j < F; j++) for (let i = 0; i < F; i++) {
          const z = raw[j * stride + (below ? F - 1 - i : i)];
          h[j * F + i] = z >= 0.99999 ? -999 : below ? low + 1 + z * (top - low - 1) : top - 1 - z * (top - low - 1);
        }
        out.destroy(); depth.destroy(); buf.destroy();
        return h;
      },

      writeObjects() {
        for (const o of objects) {
          const at = o.slot * 64;
          objData.set(o.model, at); objData.set(o.tint, at + 16); objData[at + 20] = o.windAmp;
          if (!o.group) o.group = objectGroup(o.instances);
        }
        if (objects.length) G.write(objBuf, objData, 0, 0, objects.length * 64);
      },

      /* one whole picture */
      render(f) {
        if (!T || !material) return;
        tick++; engine.frameNo++;
        const s = f.sky, eye = f.camPos;
        /* the camera: reversed depth without a far end, shaken by a part of a point each picture */
        const fy = f.proj[5], aspect = f.proj[5] / f.proj[0], near = 0.08;
        reversed(proj, fy, aspect, near);
        mul(cleanVP, proj, f.view);
        const halton = (i, b) => { let ff = 1, v = 0; while (i > 0) { ff /= b; v += ff * (i % b); i = Math.floor(i / b); } return v; };
        const step = SK.STILL ? 1 : (tick % 16) + 1;
        const jx = SK.STILL ? 0 : halton(step, 2) - 0.5, jy = SK.STILL ? 0 : halton(step, 3) - 0.5;
        jproj.set(proj); jproj[8] -= 2 * jx / size[0]; jproj[9] -= 2 * jy / size[1];
        mul(jitterVP, jproj, f.view);
        SK.m4.invert(inv, jitterVP);
        const dir = [-f.view[2], -f.view[6], -f.view[10]];
        const cut = f.snapExposure || !lastEye || Math.hypot(eye[0] - lastEye[0], eye[1] - lastEye[1], eye[2] - lastEye[2]) > 2.5 || (lastDir && dir[0] * lastDir[0] + dir[1] * lastDir[1] + dir[2] * lastDir[2] < 0.55);
        f.cut = cut;
        const eyeWas = cut || !lastEye ? eye : lastEye;
        lastEye = eye.slice(); lastDir = dir;
        if (!hadPrev || cut) prevVP.set(cleanVP);

        SK.sunY = s.sunUp === undefined ? s.sunDir[1] : s.sunUp;
        facts.eye = eye; facts.time = f.time; facts.wind = f.wind; facts.sun = s.sunDir;
        lighting.selectPoints(eye, f.time);
        const sun = s.sunDir;
        const set = (n, ...v) => frameData.set(v, AT[n]);
        frameData.set(jitterVP, AT.viewProj); frameData.set(cleanVP, AT.cleanViewProj); frameData.set(prevVP, AT.prevViewProj);
        frameData.set(inv, AT.invViewProj); frameData.set(f.view, AT.view); frameData.set(jproj, AT.proj);
        set('camPos', eye[0], eye[1], eye[2], f.time);
        set('camPrev', eyeWas[0], eyeWas[1], eyeWas[2], cut ? f.time : lastTime);
        set('camDir', dir[0], dir[1], dir[2], near);
        set('sunDir', sun[0], sun[1], sun[2], s.wet || 0);
        set('sunColor', s.sunColor[0] * 2.2, s.sunColor[1] * 2.2, s.sunColor[2] * 2.2, f.exposure);
        set('wind', f.wind[0] * (1 + (s.rain || 0)), f.wind[1] * (1 + (s.rain || 0)), f.wind[2], s.rain || 0);
        set('res', size[0], size[1], 1 / size[0], 1 / size[1]);
        set('jitter', jx, jy, tick % 4096, 1 / fy);
        const gb = s.ground.map((v, i) => v * s.sunColor[i] * Math.max(0.25, sun[1]) * 0.55);
        set('ground', gb[0], gb[1], gb[2], s.haze);
        /* haze: what the air takes of every colour alike, per metre (a clear summer day lets the eye go forty kilometres, a hazy morning ten) */
        const dry = 1 - (SK.indoor ? SK.indoor.k : 0);
        set('fog', (1.2e-5 + Math.pow(s.haze, 1.5) * 2.2e-5) * SK.LOOK.haze, f.mistBase, f.mist * SK.LOOK.mist * dry, SK.LOOK.air * (0.95 - 0.07 * Math.min(s.haze, 3)));
        set('fogColor', s.fogTint[0], s.fogTint[1], s.fogTint[2], f.beams || 0);
        set('mood', SK.indoor ? SK.indoor.k : 0, s.stars || 0, s.dusk || 0, s.gold || 0);
        set('lights', lightCount, SK.flag && !SK.on('clouds') ? 0 : s.shade || 0, f.time * 14 / 3600 + 0.35, f.time * 8 / 3600 + 0.2);
        engine.world.update(sun, false);
        engine.world.frame(set);

        planSun(f, sun);
        for (let i = 0; i < CASCADES; i++) frameData.set(cascades[i].vp, AT.cascade + i * 16);
        set('splits', FAR[0], FAR[1], FAR[2], FAR[3]);
        set('texel', cascades[0].texel, cascades[1].texel, cascades[2].texel, cascades[3].texel);
        G.write(frameBuf, frameData);
        for (let i = 0; i < CASCADES; i++) if (cascades[i].due) { const d = frameData.slice(); d.set(cascades[i].vp, AT.viewProj); G.write(cascadeBufs[i], d); }

        /* who is drawn, for each view */
        visAt = 1; visData[0] = 0;
        for (const o of objects) o.dist = boxDistance(eye, o.bounds.min, o.bounds.max);
        const planes = planesOf(cleanVP, true, []);
        const eyeList = listStd(planes, eye, 'eye');
        eyeList.sort((a, b) => a.o.dist - b.o.dist);
        const sunLists = cascades.map((c, i) => (c.due ? listStd(c.planes, eye, 'sun').filter((d) => !(i > 1 && d.o.castShadow === 'near')) : null));
        /* what the scene's drawing is told: viewProj is the one it draws with (shaken), planes bound what the eye sees */
        const frame = Object.assign(f, { aa: 'temporal', viewProj: jitterVP, planes, tick, lod: f.proj, wooded: 0, woodish: 0, swing: false, forceShadows: false, roofs: false });
        const view = { planes, eye, frame, fy, cut, tick, proj: jproj, viewProj: jitterVP, cascades };
        G.inFrame = true;
        this.steps(frame);
        for (const c of customs) if (c.visible && c.prepare) c.prepare(view);
        this.writeObjects();
        G.write(visBuf, visData, 0, 0, visAt);
        for (const p of this.parts) if (p.prepare) p.prepare(view);

        gl.flush();
        timer.begin();
        G.newFrame();
        const enc = device.createCommandEncoder();
        {
          const pass = enc.beginComputePass({ ...timer.at('choose') });
          for (const p of this.parts) if (p.compute) p.compute(pass, view);
          for (const c of customs) if (c.visible && c.compute) c.compute(pass, view);
          pass.end();
        }
        stats.drawCalls = stats.triangles = stats.shadowCalls = stats.shadowTriangles = 0;
        for (let i = 0; i < CASCADES; i++) {
          if (!cascades[i].due) continue;
          const pass = enc.beginRenderPass({ colorAttachments: [], depthStencilAttachment: { view: sunViews[i], depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' }, ...timer.at('sun' + i) });
          pass.setBindGroup(0, sunGroups[i]); pass.setBindGroup(1, material);
          const a = drawList(pass, sunLists[i], 'solid', () => std.sun), b = drawList(pass, sunLists[i], 'cut', () => std.sunCut);
          stats.shadowCalls += a[0] + b[0]; stats.shadowTriangles += a[1] + b[1];
          for (const c of customs) if (c.visible && c.castShadow && c.shadow) c.shadow(pass, i, view);
          pass.end();
        }
        const depthView = T.depth.createView();
        {
          const pass = enc.beginRenderPass({ colorAttachments: [], depthStencilAttachment: { view: depthView, depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' }, ...timer.at('prepass') });
          pass.setBindGroup(0, mainGroup); pass.setBindGroup(1, material);
          drawList(pass, eyeList, 'cut', (o) => std[o.twoSided ? 'pre-two' : 'pre-one']);
          for (const c of customs) if (c.visible && c.depth) c.depth(pass, view);
          pass.end();
        }
        {
          const att = (tex) => ({ view: tex.createView(), loadOp: 'clear', clearValue: [0, 0, 0, 0], storeOp: 'store' });
          const pass = enc.beginRenderPass({ colorAttachments: [att(T.gA), att(T.gB), att(T.gC), att(T.gV)], depthStencilAttachment: { view: depthView, depthLoadOp: 'load', depthStoreOp: 'store' }, ...timer.at('surfaces') });
          pass.setBindGroup(0, mainGroup); pass.setBindGroup(1, material);
          const a = drawList(pass, eyeList, 'cut', (o) => std[o.twoSided ? 'cutg-two' : 'cutg-one']);
          const b = drawList(pass, eyeList, 'solid', (o) => std[o.twoSided ? 'solid-two' : 'solid-one']);
          stats.drawCalls += a[0] + b[0]; stats.triangles += a[1] + b[1];
          for (const c of customs) if (c.visible && c.gbuffer) c.gbuffer(pass, view);
          pass.end();
        }
        for (const p of this.parts) if (p.encode) p.encode(enc, view, T);
        const canvasView = G.context.getCurrentTexture().createView();
        this.present(enc, view, canvasView);
        const after = timer.end(enc);
        G.flush();
        gl.flush();
        device.queue.submit([enc.finish()]);
        gl.sent(); G.inFrame = false;
        if (after) after();
        prevVP.set(cleanVP); hadPrev = true; lastTime = f.time;
        stats.objects = objects.length;
      },
      present() {},
    };
    /* copies a module chooses itself, picture by picture (28-models): 20 numbers each, appended to a
       buffer that starts over with each picture. put() gives the group to bind and where they start */
    engine.instances = (label) => {
      const uni = G.uniform(256, label + ' object');
      { const d = new Float32Array(24); d[0] = d[5] = d[10] = d[15] = 1; d[16] = d[17] = d[18] = d[19] = 1; G.write(uni, d); }
      let cap = 0, buf = null, group = null, at = 0, frame = -1;
      const make = (n) => {
        cap = Math.max(1 << 14, n);
        buf = G.buffer(cap * 80, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST, label);
        const id = new Uint32Array(cap); for (let i = 0; i < cap; i++) id[i] = i;
        group = device.createBindGroup({ layout: objectLayout, entries: [{ binding: 0, resource: { buffer: uni, size: 96 } }, { binding: 1, resource: { buffer: buf } }, { binding: 2, resource: { buffer: G.storage(id, label + ' order') } }] });
      };
      return {
        put(data, n) {
          if (frame !== engine.frameNo) { frame = engine.frameNo; at = 0; }
          if (at + n > cap) { make((at + n) * 2); }
          const first = at; at += n;
          G.write(buf, data, first * 80, 0, n * 20);
          return { group, first };
        },
      };
    };
    engine.frameNo = 0;
    /* what was written about one point of the last picture: for looking into faults */
    engine.probe = async (x, y) => {
      const read = async (tex, bytes) => { const b = device.createBuffer({ size: 256, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), e = device.createCommandEncoder(); e.copyTextureToBuffer({ texture: tex, origin: [x, y, 0] }, { buffer: b, bytesPerRow: 256 }, [1, 1]); device.queue.submit([e.finish()]); await b.mapAsync(GPUMapMode.READ); const out = new Uint8Array(b.getMappedRange()).slice(0, bytes); b.destroy(); return out; };
      const a = await read(T.gA, 4), bb = new Uint32Array((await read(T.gB, 4)).buffer)[0], c = await read(T.gC, 4);
      const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
      const half = (h) => { const e = (h >> 10) & 31, m = h & 1023; return (h & 32768 ? -1 : 1) * (e === 0 ? m * 2 ** -24 : (1 + m / 1024) * 2 ** (e - 15)); };
      const hdr = Array.from(new Uint16Array((await read(T.hdr, 8)).buffer).slice(0, 3), (h) => +half(h).toFixed(4));
      return { hdr, albedo: [lin(a[0]), lin(a[1]), lin(a[2])].map((v) => +v.toFixed(4)), ao: a[3] / 255, oct: [(bb & 1023) / 1023, ((bb >> 10) & 1023) / 1023], thin: ((bb >> 20) & 1023) / 1023, kind: bb >>> 30, rough: c[0] / 255, metal: c[1] / 255, sun: c[2] / 255, sky: c[3] / 255 };
    };

    engine.visible = { data: visData, buffer: visBuf, take(n) { const at = visAt; visAt += n; return at; } };
    engine.cascades = cascades;
    engine.std = std;
    engine.sunGroups = sunGroups;
    /* ---------- the parts of the picture that follow the surfaces ---------- */
    engine.sky = SK.createSkyPart(engine);
    engine.world = SK.createWorldPart(engine);
    engine.nooks = { async build() {}, cast() {}, *casting() {} };
    const light = SK.createLightPart(engine), post = SK.createPostPart(engine);
    const seeThrough = {
      encode(enc, view, tg) {
        const list = customs.filter((c) => c.visible && c.transparent);
        if (!list.length) return;
        /* what lies behind, for water to look into */
        enc.copyTextureToTexture({ texture: tg.hdr }, { texture: tg.behind }, [tg.w, tg.h]);
        const pass = enc.beginRenderPass({ colorAttachments: [{ view: tg.hdr.createView(), loadOp: 'load', storeOp: 'store' }], depthStencilAttachment: { view: tg.depth.createView(), depthReadOnly: true }, ...timer.at('see-through') });
        pass.setBindGroup(0, mainGroup);
        for (const c of list) c.transparent(pass, view);
        pass.end();
      },
    };
    engine.parts = [engine.sky, light, seeThrough, post];
    engine.light = light; engine.post = post;
    engine.present = (enc, view, canvasView) => post.present(enc, canvasView);
    const gl = (engine.gl = G.makeGL(engine));
    G.engine = engine;
    return engine;
  };
})();
