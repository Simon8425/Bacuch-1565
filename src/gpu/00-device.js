/* WebGPU: the device, and the few helpers the whole engine stands on. */
(() => {
  'use strict';
  const SK = window.SK;
  /* How the camera sees: set against photographs of the valley (Bacuch and the log villages of the next one).
     exposure: on top of the hour's own; toe: how deep the shadows go (1 = straight); contrast: of the middle tones;
     colour: saturation before the curve; sky, skyColour: the sky as seen; fill: the sky's light on things; fog, far: the air */
  SK.LOOK = { exposure: 1.12, toe: 1.45, contrast: 1.12, colour: 1.0, sky: 0.46, skyColour: 1.25, fill: 1.0, haze: 1.0, mist: 0.7, night: 1.7, key: -2.4, air: 1.0 };
  const G = (SK.gpu = {});

  G.init = async (canvas) => {
    if (!navigator.gpu) throw new Error('This scene needs WebGPU: Chrome, Edge or Brave 121+, or Safari 26+.');
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (!adapter) throw new Error('No WebGPU adapter was found on this computer.');
    const want = ['texture-compression-bc', 'timestamp-query', 'indirect-first-instance', 'rg11b10ufloat-renderable', 'float32-filterable'];
    const features = want.filter((f) => adapter.features.has(f));
    if (!features.includes('indirect-first-instance')) throw new Error('This graphics adapter lacks indirect-first-instance.');
    const L = adapter.limits, least = (k, v) => Math.min(v, L[k]);
    const device = await adapter.requestDevice({
      requiredFeatures: features,
      requiredLimits: {
        maxBufferSize: L.maxBufferSize, maxInterStageShaderVariables: least('maxInterStageShaderVariables', 28), maxTextureDimension2D: L.maxTextureDimension2D, maxStorageBufferBindingSize: L.maxStorageBufferBindingSize,
        maxSampledTexturesPerShaderStage: least('maxSampledTexturesPerShaderStage', 40),
        maxStorageBuffersPerShaderStage: least('maxStorageBuffersPerShaderStage', 10),
        maxStorageTexturesPerShaderStage: least('maxStorageTexturesPerShaderStage', 8),
        maxColorAttachmentBytesPerSample: least('maxColorAttachmentBytesPerSample', 64),
        maxComputeInvocationsPerWorkgroup: least('maxComputeInvocationsPerWorkgroup', 256),
        maxTextureArrayLayers: least('maxTextureArrayLayers', 512),
      },
    });
    const context = canvas.getContext('webgpu');
    if (!context) throw new Error('The canvas would not give a WebGPU context.');
    const format = navigator.gpu.getPreferredCanvasFormat();
    context.configure({ device, format, alphaMode: 'opaque' });
    Object.assign(G, { adapter, device, context, format, canvas, queue: device.queue, features: new Set(features), errors: [] });
    device.lost.then((info) => { G.lost = true; console.error('WebGPU device lost: ' + info.reason + ' ' + info.message); if (G.onLost) G.onLost(info); });
    device.addEventListener('uncapturederror', (e) => { const m = e.error.message; if (G.errors.length < 40) { G.errors.push(m); console.error('WebGPU: ' + m); } });
    G.samplers();
    return device;
  };

  /* ---------- buffers ---------- */
  const U = () => GPUBufferUsage;
  G.buffer = (size, usage, label) => G.device.createBuffer({ size: Math.max(16, Math.ceil(size / 4) * 4), usage, label });
  /* a buffer filled at its birth: data is any typed array or ArrayBuffer */
  G.filled = (data, usage, label) => {
    const bytes = data.byteLength, b = G.device.createBuffer({ size: Math.max(16, Math.ceil(bytes / 4) * 4), usage: usage | U().COPY_DST, mappedAtCreation: true, label });
    const src = ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : new Uint8Array(data);
    new Uint8Array(b.getMappedRange()).set(src); b.unmap(); return b;
  };
  G.vertex = (data, label) => G.filled(data, U().VERTEX, label);
  G.index = (data, label) => G.filled(data, U().INDEX, label);
  G.storage = (data, label) => G.filled(data, U().STORAGE, label);
  G.uniform = (size, label) => G.buffer(size, U().UNIFORM | U().COPY_DST, label);
  G.write = (buffer, data, offset = 0, from = 0, count) => {
    if (ArrayBuffer.isView(data)) G.queue.writeBuffer(buffer, offset, data.buffer, data.byteOffset + from * data.BYTES_PER_ELEMENT, (count === undefined ? data.length - from : count) * data.BYTES_PER_ELEMENT);
    else G.queue.writeBuffer(buffer, offset, data);
  };

  /* ---------- textures ---------- */
  const mipCount = (w, h) => Math.floor(Math.log2(Math.max(w, h))) + 1;
  G.mipCount = mipCount;
  G.texture = (o) => G.device.createTexture({
    size: [o.width, o.height, o.layers || o.depth || 1], format: o.format || 'rgba8unorm', dimension: o.dimension || '2d',
    mipLevelCount: o.mips ? (o.mips === true ? mipCount(o.width, o.height) : o.mips) : 1,
    usage: o.usage || (GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | (o.render || o.mips ? GPUTextureUsage.RENDER_ATTACHMENT : 0) | (o.storage ? GPUTextureUsage.STORAGE_BINDING : 0)),
    sampleCount: o.samples || 1, viewFormats: o.viewFormats || [], label: o.label,
  });
  G.upload = (tex, data, w, h, layer = 0, level = 0, bpp = 4) => G.queue.writeTexture({ texture: tex, mipLevel: level, origin: [0, 0, layer] }, data, { bytesPerRow: w * bpp, rowsPerImage: h }, [w, h, 1]);
  G.picture = (tex, bitmap, layer = 0, level = 0, flip = false, premultiply = false) => G.queue.copyExternalImageToTexture({ source: bitmap, flipY: flip }, { texture: tex, mipLevel: level, origin: [0, 0, layer], premultipliedAlpha: premultiply }, [bitmap.width, bitmap.height]);

  /* ---------- samplers ---------- */
  G.samplers = () => {
    const d = G.device, s = (o) => d.createSampler(o);
    const lin = { magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' };
    G.sampler = {
      repeat: s({ ...lin, addressModeU: 'repeat', addressModeV: 'repeat', addressModeW: 'repeat', maxAnisotropy: 8 }),
      repeatSoft: s({ ...lin, addressModeU: 'repeat', addressModeV: 'repeat', addressModeW: 'repeat' }),
      clamp: s({ ...lin }),
      clampAniso: s({ ...lin, maxAnisotropy: 8 }),
      nearest: s({ magFilter: 'nearest', minFilter: 'nearest' }),
      compare: s({ compare: 'less', magFilter: 'linear', minFilter: 'linear' }),
      mirrorU: s({ ...lin, addressModeU: 'repeat', addressModeV: 'clamp-to-edge' }),
    };
  };

  /* ---------- shaders and pipelines ---------- */
  const modules = new Map();
  G.module = (code, label) => {
    let m = modules.get(code);
    if (m) return m;
    m = G.device.createShaderModule({ code, label });
    modules.set(code, m);
    m.getCompilationInfo().then((info) => {
      const bad = info.messages.filter((x) => x.type === 'error');
      if (!bad.length) return;
      const lines = code.split('\n');
      for (const x of bad) {
        const from = Math.max(0, x.lineNum - 4), around = lines.slice(from, x.lineNum + 2).map((l, i) => `${from + i + 1}: ${l}`).join('\n');
        const text = `WGSL ${label}:${x.lineNum}:${x.linePos} ${x.message}\n${around}`;
        G.errors.push(text); console.error(text);
      }
    });
    return m;
  };
  /* pipelines are all made at once and awaited together: the driver compiles them side by side */
  const pending = [];
  const later = (p, label) => {
    const holder = { p: null };
    pending.push(p.then((q) => { holder.p = q; }, (e) => { const t = `pipeline ${label}: ${e.message}`; G.errors.push(t); console.error(t); }));
    return holder;
  };
  G.render = (desc) => later(G.device.createRenderPipelineAsync(desc), desc.label);
  G.compute = (desc) => later(G.device.createComputePipelineAsync(desc), desc.label);
  /* a compute pipeline from a text, the usual case */
  G.cs = (code, label, constants) => G.compute({ label, layout: 'auto', compute: { module: G.module(code, label), entryPoint: 'main', constants } });
  G.ready = async () => { while (pending.length) await Promise.all(pending.splice(0)); };

  G.group = (pipeline, index, entries, label) => G.device.createBindGroup({
    layout: (pipeline.p || pipeline).getBindGroupLayout(index),
    entries: entries.map((e, i) => (e && e.binding !== undefined ? e : { binding: i, resource: e })).filter((e) => e.resource),
    label,
  });
  G.layout = (entries, label) => G.device.createBindGroupLayout({ entries, label });
  G.pipelineLayout = (layouts) => G.device.createPipelineLayout({ bindGroupLayouts: layouts });

  /* ---------- mipmaps ---------- */
  const mipPipes = new Map();
  const MIP = `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var smp: sampler;
struct V { @builtin(position) p: vec4f, @location(0) uv: vec2f }
@vertex fn vs(@builtin(vertex_index) i: u32) -> V { let q = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return V(vec4f(q * 2.0 - 1.0, 0.0, 1.0), vec2f(q.x, 1.0 - q.y)); }
@fragment fn fs(v: V) -> @location(0) vec4f { return textureSample(src, smp, v.uv); }
`;
  const mipPipe = (format) => {
    let p = mipPipes.get(format);
    if (!p) {
      const module = G.module(MIP, 'mips');
      p = G.device.createRenderPipeline({ layout: 'auto', vertex: { module, entryPoint: 'vs' }, fragment: { module, entryPoint: 'fs', targets: [{ format }] } });
      mipPipes.set(format, p);
    }
    return p;
  };
  G.generateMips = (tex) => {
    const p = mipPipe(tex.format), enc = G.device.createCommandEncoder();
    for (let layer = 0; layer < tex.depthOrArrayLayers; layer++) {
      for (let level = 1; level < tex.mipLevelCount; level++) {
        const bg = G.device.createBindGroup({ layout: p.getBindGroupLayout(0), entries: [
          { binding: 0, resource: tex.createView({ dimension: '2d', baseMipLevel: level - 1, mipLevelCount: 1, baseArrayLayer: layer, arrayLayerCount: 1 }) },
          { binding: 1, resource: G.sampler.clamp }] });
        const pass = enc.beginRenderPass({ colorAttachments: [{ view: tex.createView({ dimension: '2d', baseMipLevel: level, mipLevelCount: 1, baseArrayLayer: layer, arrayLayerCount: 1 }), loadOp: 'clear', storeOp: 'store' }] });
        pass.setPipeline(p); pass.setBindGroup(0, bg); pass.draw(3); pass.end();
      }
    }
    G.queue.submit([enc.finish()]);
  };

  /* ---------- reading back (for building the world once) ---------- */
  G.read = async (buffer, bytes = buffer.size, offset = 0) => {
    const stage = G.buffer(bytes, GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST), enc = G.device.createCommandEncoder();
    enc.copyBufferToBuffer(buffer, offset, stage, 0, bytes); G.queue.submit([enc.finish()]);
    await stage.mapAsync(GPUMapMode.READ); const out = stage.getMappedRange().slice(0); stage.destroy(); return out;
  };

  /* ---------- what each pass costs ---------- */
  G.timer = () => {
    const can = G.features.has('timestamp-query'), MAX = 64;
    let set = null, resolve = null, read = [], names = [], n = 0, on = false;
    const sums = new Map(); let frames = 0, busy = 0;
    if (can) { set = G.device.createQuerySet({ type: 'timestamp', count: MAX * 2 }); resolve = G.buffer(MAX * 16, GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC); }
    return {
      can, get on() { return on; }, set(v) { on = v && can; },
      begin() { n = 0; names.length = 0; },
      /* put into a pass descriptor: { ..., ...timer.at('name') } */
      at(name) { if (!on || n >= MAX) return {}; names[n] = name; const i = n++; return { timestampWrites: { querySet: set, beginningOfPassWriteIndex: i * 2, endOfPassWriteIndex: i * 2 + 1 } }; },
      end(enc) {
        if (!on || !n || busy > 3) return;
        enc.resolveQuerySet(set, 0, n * 2, resolve, 0);
        const stage = read.pop() || G.buffer(MAX * 16, GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST);
        enc.copyBufferToBuffer(resolve, 0, stage, 0, n * 16);
        const list = names.slice(0, n), count = n;
        return () => { busy++; stage.mapAsync(GPUMapMode.READ, 0, count * 16).then(() => {
          const t = new BigInt64Array(stage.getMappedRange(0, count * 16));
          let lo = null, hi = null;
          for (let i = 0; i < count; i++) { const a = t[i * 2], b = t[i * 2 + 1], ms = Number(b - a) / 1e6; if (ms >= 0 && ms < 2000) sums.set(list[i], (sums.get(list[i]) || 0) + ms); if (lo === null || a < lo) lo = a; if (hi === null || b > hi) hi = b; }
          sums.set('whole', (sums.get('whole') || 0) + Number(hi - lo) / 1e6); frames++;
          stage.unmap(); read.push(stage); busy--;
        }, () => { busy--; }); };
      },
      table() { const o = {}; for (const [k, v] of sums) o[k] = +(v / Math.max(1, frames)).toFixed(2); return { frames, ms: o }; },
      clear() { sums.clear(); frames = 0; },
    };
  };
})();
