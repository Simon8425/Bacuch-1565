/* What the scene modules draw with: textures that carry their own sampler, and programs made from
   the scene's GLSL (05-glsl). A program's numbers live in an ordinary array; every draw copies them
   into a ring of uniform memory, so that each draw sees the numbers it was given. */
(() => {
  'use strict';
  const SK = window.SK;
  const G = SK.gpu;

  /* ---------- textures ---------- */
  const BYTES = { r8unorm: 1, rg8unorm: 2, rgba8unorm: 4, 'rgba8unorm-srgb': 4, r16float: 2, rg16float: 4, rgba16float: 8, r32float: 4, rg32float: 8, rgba32float: 16, r32uint: 4, rgba32uint: 16, rg16uint: 4, rgba8uint: 4 };
  const samplerCache = new Map();
  const samplerFor = (wrap, filter, mips, aniso) => {
    const key = `${wrap}|${filter}|${mips}|${aniso}`;
    let s = samplerCache.get(key);
    if (!s) {
      const mode = wrap === 'repeat' ? 'repeat' : wrap === 'mirror' ? 'mirror-repeat' : 'clamp-to-edge', f = filter === 'nearest' ? 'nearest' : 'linear';
      s = G.device.createSampler({ addressModeU: mode, addressModeV: mode, addressModeW: mode, magFilter: f, minFilter: f, mipmapFilter: mips && f === 'linear' ? 'linear' : 'nearest', lodMaxClamp: mips ? 32 : 0.001, maxAnisotropy: f === 'linear' && mips ? aniso || 1 : 1 });
      samplerCache.set(key, s);
    }
    return s;
  };
  let nextId = 1;
  /* wraps a GPUTexture: { tex, view, sampler, id } */
  const wrapTexture = (tex, o = {}) => {
    const dimension = o.dimension || (tex.dimension === '3d' ? '3d' : o.array || tex.depthOrArrayLayers > 1 ? '2d-array' : '2d');
    return { tex, view: tex.createView({ dimension }), sampler: o.sampler || samplerFor(o.wrap || 'clamp', o.filter || 'linear', tex.mipLevelCount > 1, o.aniso), id: nextId++, width: tex.width, height: tex.height, layers: tex.depthOrArrayLayers, dimension };
  };
  G.wrapTexture = wrapTexture;
  /* o: width, height, depth (3-D) or layers (array), format, data (all layers, one after another), mips, wrap, filter, aniso, render, storage */
  G.tex = (o) => {
    const format = o.format || 'rgba8unorm', layers = o.depth || o.layers || 1;
    const tex = G.texture({ width: o.width, height: o.height, layers, dimension: o.depth ? '3d' : '2d', format, mips: o.mips, render: o.render, storage: o.storage, usage: o.usage, label: o.label });
    if (o.data) {
      const bpp = BYTES[format];
      G.queue.writeTexture({ texture: tex }, o.data, { bytesPerRow: o.width * bpp, rowsPerImage: o.height }, [o.width, o.height, layers]);
      if (o.mips && !o.depth) G.generateMips(tex);
    }
    return wrapTexture(tex, { array: !!o.layers, wrap: o.wrap, filter: o.filter, aniso: o.aniso });
  };

  /* ---------- the ring of uniform numbers ---------- */
  const RING = 16 << 20;
  let ringBuf = null, ringData = null, ringAt = 0, ringFrom = 0;
  const ring = () => {
    if (ringBuf) return;
    ringBuf = G.buffer(RING, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, 'ring');
    ringData = new Uint8Array(RING);
  };
  /* everything written since the last flush goes to the card; call before submitting */
  G.flush = () => {
    if (!ringBuf || ringAt === ringFrom) return;
    G.queue.writeBuffer(ringBuf, ringFrom, ringData, ringFrom, ringAt - ringFrom);
    ringFrom = ringAt;
  };
  G.submit = (enc) => { G.flush(); G.queue.submit([enc.finish()]); };

  /* ---------- what a kind of pass wants of a pipeline ---------- */
  let passes = 1;
  G.passInfo = (kind, targets, depth) => ({ id: passes++, kind, targets, depth });

  /* ---------- programs ---------- */
  const layouts = new Map(), groupLayouts = new Map(), pipeLayouts = new Map();
  let layoutId = 1;
  const idOf = (o) => { let i = layouts.get(o); if (!i) { i = layoutId++; layouts.set(o, i); } return i; };

  G.program = (name, vs, fs, opts = {}) => {
    let w;
    try { w = SK.glsl.translate(vs, fs, opts); } catch (e) { throw new Error(`${name}: ${e.message}`); }
    ring();
    const device = G.device;
    const vsModule = G.module(w.vs, name + ' (vertex)'), fsModule = w.fs ? G.module(w.fs, name + ' (fragment)') : null;
    const VF = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
    const entries = [{ binding: 0, visibility: VF, buffer: { type: 'uniform', hasDynamicOffset: true } }];
    const usedBy = (code, t) => !!code && new RegExp(`\\b${t}\\b`).test(code.slice(code.indexOf('fn ')));
    for (const t of w.textures) {
      const code = SK.glsl.safeName ? SK.glsl.safeName(t.name) : t.name;
      let vis = (usedBy(w.vs, code) ? GPUShaderStage.VERTEX : 0) | (usedBy(w.fs, code) ? GPUShaderStage.FRAGMENT : 0);
      if (!vis) vis = GPUShaderStage.FRAGMENT;
      entries.push({ binding: t.binding, visibility: vis, texture: { viewDimension: t.dim, sampleType: t.sampleType } });
      if (t.samplerBinding !== null) entries.push({ binding: t.samplerBinding, visibility: vis, sampler: { type: t.comparison ? 'comparison' : 'filtering' } });
    }
    const groupLayout = device.createBindGroupLayout({ entries, label: name });
    const pipelineLayout = device.createPipelineLayout({ bindGroupLayouts: [groupLayout] });

    const size = Math.max(16, w.size), numbers = new ArrayBuffer(size), f32 = new Float32Array(numbers), i32 = new Int32Array(numbers), u32 = new Uint32Array(numbers), bytes = new Uint8Array(numbers);
    const fields = new Map(w.uniforms.map((u) => [u.name, u]));
    const attributes = new Map(w.attributes.map((a) => [a.name, a.location]));
    const textures = new Map(), pipelines = new Map(), groups = new Map();
    let key = '';

    const COMPONENTS = { float: 1, int: 1, uint: 1, bool: 1, vec2: 2, ivec2: 2, uvec2: 2, vec3: 3, ivec3: 3, uvec3: 3, vec4: 4, ivec4: 4, uvec4: 4, mat2: 4, mat3: 9, mat4: 16 };
    const set = (n, v) => {
      const u = fields.get(n);
      if (!u) return P;
      const view = u.type[0] === 'i' || u.type === 'bool' ? i32 : u.type[0] === 'u' ? u32 : f32;
      let at = u.offset >> 2;
      if (typeof v === 'number' || typeof v === 'boolean') { view[at] = v; return P; }
      const k = COMPONENTS[u.type];
      if (u.type === 'mat3') { for (let e = 0, o = 0; e * 9 < v.length && e < (u.n || 1); e++, o += 12) for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) view[at + o + c * 4 + r] = v[e * 9 + c * 3 + r]; return P; }
      if (u.type === 'mat2') { view[at] = v[0]; view[at + 1] = v[1]; view[at + 2] = v[2]; view[at + 3] = v[3]; return P; }
      if (!u.n) { for (let i = 0; i < k; i++) view[at + i] = v[i]; return P; }
      const step = u.stride >> 2;
      for (let e = 0; e < u.n && e * k < v.length; e++) for (let i = 0; i < k; i++) view[at + e * step + i] = v[e * k + i];
      return P;
    };

    const vertexState = (layout) => layout.map((b) => ({ arrayStride: b.stride, stepMode: b.step || 'vertex', attributes: b.attributes.map(([n, format, offset]) => ({ shaderLocation: typeof n === 'number' ? n : attributes.get(n), format, offset })).filter((a) => a.shaderLocation !== undefined) }));

    const pipeline = (info, layout, s) => {
      const k = `${info.id}|${layout ? idOf(layout) : 0}|${s.cull || ''}|${s.blend ? idOf(s.blend) : 0}|${s.depthWrite === undefined ? '' : s.depthWrite}|${s.depthCompare || ''}|${s.topology || ''}|${s.depthBias === undefined ? '' : s.depthBias}|${s.writeMask === undefined ? '' : s.writeMask}|${s.strip || ''}|${s.front || ''}`;
      let p = pipelines.get(k);
      if (p) return p;
      let depth;
      if (info.depth) {
        depth = { ...info.depth };
        if (s.depthWrite !== undefined) depth.depthWriteEnabled = s.depthWrite;
        if (s.depthCompare) depth.depthCompare = s.depthCompare;
        if (s.depthBias !== undefined) { depth.depthBias = s.depthBias; depth.depthBiasSlopeScale = s.depthSlope || 0; }
      }
      /* a target the shader does not write is left alone */
      const written = new Set(w.outputs.map((o) => o.location));
      const targets = info.targets.map((t, i) => (t ? { ...t, ...(s.blend ? { blend: s.blend } : {}), ...(!written.has(i) ? { writeMask: 0 } : s.writeMask !== undefined ? { writeMask: s.writeMask } : {}) } : null));
      const topology = s.topology || 'triangle-list';
      p = device.createRenderPipeline({
        label: name, layout: pipelineLayout,
        vertex: { module: vsModule, entryPoint: 'vs', buffers: layout ? vertexState(layout) : [] },
        fragment: fsModule ? { module: fsModule, entryPoint: 'fs', targets } : undefined,
        primitive: { topology, cullMode: s.cull || 'none', frontFace: s.front || (opts.flipY ? 'cw' : 'ccw'), ...(topology === 'triangle-strip' ? { stripIndexFormat: s.strip || 'uint32' } : {}) },
        depthStencil: depth,
      });
      pipelines.set(k, p);
      return p;
    };

    const group = () => {
      let g = groups.get(key);
      if (g) return g;
      const list = [{ binding: 0, resource: { buffer: ringBuf, size } }];
      for (const t of w.textures) {
        const tx = textures.get(t.name);
        if (!tx) throw new Error(`${name}: nothing bound to ${t.name}`);
        list.push({ binding: t.binding, resource: tx.view });
        if (t.samplerBinding !== null) list.push({ binding: t.samplerBinding, resource: t.comparison ? G.sampler.compare : tx.sampler });
      }
      g = device.createBindGroup({ layout: groupLayout, entries: list, label: name });
      groups.set(key, g);
      return g;
    };

    const P = {
      name, wgsl: w, set, has: (n) => fields.has(n) || textures.has(n),
      sets(o) { for (const n in o) set(n, o[n]); return P; },
      tex(n, t) { if (textures.get(n) !== t) { textures.set(n, t); key = w.textures.map((x) => (textures.get(x.name) || { id: 0 }).id).join(','); } return P; },
      texs(o) { for (const n in o) P.tex(n, o[n]); return P; },
      forget() { groups.clear(); },
      /* d: { info?, layout, buffers, index, indexFormat, indexOffset, count, first, base, instances, firstInstance, cull, blend, depthWrite, depthCompare, topology } */
      draw(pass, d) {
        const info = d.info || pass.info;
        pass.setPipeline(pipeline(info, d.layout || opts.layout, d));
        const at = Math.ceil(ringAt / 256) * 256;
        if (at + size > RING) { G.flush(); ringAt = ringFrom = 0; return P.draw(pass, d); }
        ringData.set(bytes, at); ringAt = at + size;
        if (ringAt % 4) ringAt += 4 - (ringAt % 4);
        pass.setBindGroup(0, group(), [at]);
        if (d.buffers) d.buffers.forEach((b, i) => { if (b.buffer) pass.setVertexBuffer(i, b.buffer, b.offset || 0); else pass.setVertexBuffer(i, b); });
        if (d.index) {
          pass.setIndexBuffer(d.index, d.indexFormat || 'uint32', d.indexOffset || 0);
          pass.drawIndexed(d.count, d.instances === undefined ? 1 : d.instances, d.first || 0, d.base || 0, d.firstInstance || 0);
        } else pass.draw(d.count, d.instances === undefined ? 1 : d.instances, d.first || 0, d.firstInstance || 0);
        return P;
      },
    };
    return P;
  };

  /* the ring starts over with each picture: what the last one wrote has been sent */
  G.newFrame = () => { ringAt = ringFrom = 0; };
  G.ringUsed = () => ringAt;

  /* one triangle over the whole target */
  SK.GLSL_FULLSCREEN_VS = `
out vec2 vUv;
void main(){
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;
})();
