/* The WebGL2 calls the scene modules make, carried out on WebGPU. Only what they use is here.
   Two ways of drawing:
     into the picture: the engine hands over the pass it has open (begin/end) and the draws go into it;
     into a texture of the module's own (bindFramebuffer): passes are opened here, on an encoder of
     their own, which is sent before the picture's. Such drawing keeps GL's rows and depth.
   A buffer written again after it has been drawn from, before the picture is sent, is renamed (as
   GL drivers do), so every draw sees the numbers it was given. */
(() => {
  'use strict';
  const SK = window.SK;
  const G = SK.gpu;

  const C = {
    POINTS: 0, LINES: 1, TRIANGLES: 4, TRIANGLE_STRIP: 5, ZERO: 0, ONE: 1, NONE: 0,
    ARRAY_BUFFER: 0x8892, ELEMENT_ARRAY_BUFFER: 0x8893, PIXEL_PACK_BUFFER: 0x88EB, PIXEL_UNPACK_BUFFER: 0x88EC, UNIFORM_BUFFER: 0x8A11,
    STATIC_DRAW: 0x88E4, DYNAMIC_DRAW: 0x88E8, STREAM_DRAW: 0x88E0, STREAM_READ: 0x88E1,
    BYTE: 0x1400, UNSIGNED_BYTE: 0x1401, SHORT: 0x1402, UNSIGNED_SHORT: 0x1403, INT: 0x1404, UNSIGNED_INT: 0x1405, FLOAT: 0x1406, HALF_FLOAT: 0x140B, UNSIGNED_INT_2_10_10_10_REV: 0x8368,
    TEXTURE_2D: 0x0DE1, TEXTURE_3D: 0x806F, TEXTURE_2D_ARRAY: 0x8C1A, TEXTURE_CUBE_MAP: 0x8513, TEXTURE0: 0x84C0,
    TEXTURE_MAG_FILTER: 0x2800, TEXTURE_MIN_FILTER: 0x2801, TEXTURE_WRAP_S: 0x2802, TEXTURE_WRAP_T: 0x2803, TEXTURE_WRAP_R: 0x8072, TEXTURE_MAX_LEVEL: 0x813D, TEXTURE_BASE_LEVEL: 0x813C, TEXTURE_COMPARE_MODE: 0x884C, TEXTURE_COMPARE_FUNC: 0x884D, COMPARE_REF_TO_TEXTURE: 0x884E,
    NEAREST: 0x2600, LINEAR: 0x2601, NEAREST_MIPMAP_NEAREST: 0x2700, LINEAR_MIPMAP_NEAREST: 0x2701, NEAREST_MIPMAP_LINEAR: 0x2702, LINEAR_MIPMAP_LINEAR: 0x2703,
    REPEAT: 0x2901, CLAMP_TO_EDGE: 0x812F, MIRRORED_REPEAT: 0x8370,
    RED: 0x1903, RGB: 0x1907, RGBA: 0x1908, RG: 0x8227, RED_INTEGER: 0x8D94, RG_INTEGER: 0x8228, RGBA_INTEGER: 0x8D99,
    R8: 0x8229, RG8: 0x822B, RGBA8: 0x8058, SRGB8_ALPHA8: 0x8C43, R16F: 0x822D, RG16F: 0x822F, RGBA16F: 0x881A, R32F: 0x822E, RG32F: 0x8230, RGBA32F: 0x8814, R16UI: 0x8234, R32UI: 0x8236, RG16UI: 0x823A, RGBA8UI: 0x8D7C, RGBA16UI: 0x8D76, RGBA32UI: 0x8D70, RGB10_A2: 0x8059, R11F_G11F_B10F: 0x8C3A,
    DEPTH_COMPONENT16: 0x81A5, DEPTH_COMPONENT24: 0x81A6, DEPTH_COMPONENT32F: 0x8CAC,
    FRAMEBUFFER: 0x8D40, READ_FRAMEBUFFER: 0x8CA8, DRAW_FRAMEBUFFER: 0x8CA9, RENDERBUFFER: 0x8D41, COLOR_ATTACHMENT0: 0x8CE0, COLOR_ATTACHMENT1: 0x8CE1, COLOR_ATTACHMENT2: 0x8CE2, COLOR_ATTACHMENT3: 0x8CE3, DEPTH_ATTACHMENT: 0x8D00, FRAMEBUFFER_COMPLETE: 0x8CD5, FRAMEBUFFER_BINDING: 0x8CA6,
    COLOR_BUFFER_BIT: 0x4000, DEPTH_BUFFER_BIT: 0x100, STENCIL_BUFFER_BIT: 0x400, COLOR: 0x1800, DEPTH: 0x1801,
    CULL_FACE: 0x0B44, DEPTH_TEST: 0x0B71, BLEND: 0x0BE2, SCISSOR_TEST: 0x0C11, RASTERIZER_DISCARD: 0x8C89, SAMPLE_ALPHA_TO_COVERAGE: 0x809E, POLYGON_OFFSET_FILL: 0x8037,
    FRONT: 0x0404, BACK: 0x0405, CW: 0x0900, CCW: 0x0901,
    NEVER: 0x200, LESS: 0x201, EQUAL: 0x202, LEQUAL: 0x203, GREATER: 0x204, NOTEQUAL: 0x205, GEQUAL: 0x206, ALWAYS: 0x207,
    SRC_COLOR: 0x300, ONE_MINUS_SRC_COLOR: 0x301, SRC_ALPHA: 0x302, ONE_MINUS_SRC_ALPHA: 0x303, DST_ALPHA: 0x304, ONE_MINUS_DST_ALPHA: 0x305, DST_COLOR: 0x306, ONE_MINUS_DST_COLOR: 0x307,
    FUNC_ADD: 0x8006, MIN: 0x8007, MAX: 0x8008, FUNC_SUBTRACT: 0x800A, FUNC_REVERSE_SUBTRACT: 0x800B,
    UNPACK_ALIGNMENT: 0x0CF5, UNPACK_ROW_LENGTH: 0x0CF2, UNPACK_SKIP_ROWS: 0x0CF3, UNPACK_SKIP_PIXELS: 0x0CF4, UNPACK_IMAGE_HEIGHT: 0x806E, UNPACK_SKIP_IMAGES: 0x806D, UNPACK_FLIP_Y_WEBGL: 0x9240, UNPACK_PREMULTIPLY_ALPHA_WEBGL: 0x9241,
    MAX_TEXTURE_SIZE: 0x0D33, SYNC_GPU_COMMANDS_COMPLETE: 0x9117, TIMEOUT_EXPIRED: 0x911B, ALREADY_SIGNALED: 0x911A, CONDITION_SATISFIED: 0x911C,
  };
  for (let i = 1; i < 32; i++) C['TEXTURE' + i] = C.TEXTURE0 + i;

  const FORMAT = {
    [C.RGBA8]: 'rgba8unorm', [C.RGBA]: 'rgba8unorm', [C.SRGB8_ALPHA8]: 'rgba8unorm-srgb', [C.R8]: 'r8unorm', [C.RG8]: 'rg8unorm', [C.R16F]: 'r16float', [C.RG16F]: 'rg16float', [C.RGBA16F]: 'rgba16float',
    [C.R32F]: 'r32float', [C.RG32F]: 'rg32float', [C.RGBA32F]: 'rgba32float', [C.R16UI]: 'r16uint', [C.R32UI]: 'r32uint', [C.RG16UI]: 'rg16uint', [C.RGBA8UI]: 'rgba8uint', [C.RGBA16UI]: 'rgba16uint', [C.RGBA32UI]: 'rgba32uint',
    [C.RGB10_A2]: 'rgb10a2unorm', [C.R11F_G11F_B10F]: 'rg11b10ufloat', [C.DEPTH_COMPONENT16]: 'depth16unorm', [C.DEPTH_COMPONENT24]: 'depth24plus', [C.DEPTH_COMPONENT32F]: 'depth32float',
  };
  const BPP = { r8unorm: 1, rg8unorm: 2, rgba8unorm: 4, 'rgba8unorm-srgb': 4, r16float: 2, rg16float: 4, rgba16float: 8, r32float: 4, rg32float: 8, rgba32float: 16, r16uint: 2, r32uint: 4, rg16uint: 4, rgba8uint: 4, rgba16uint: 8, rgba32uint: 16, rgb10a2unorm: 4, rg11b10ufloat: 4 };
  const isDepth = (f) => f.startsWith('depth');
  const isUint = (f) => f.endsWith('uint');
  const COMPARE = { [C.NEVER]: 'never', [C.LESS]: 'less', [C.EQUAL]: 'equal', [C.LEQUAL]: 'less-equal', [C.GREATER]: 'greater', [C.NOTEQUAL]: 'not-equal', [C.GEQUAL]: 'greater-equal', [C.ALWAYS]: 'always' };
  const FACTOR = { [C.ZERO]: 'zero', [C.ONE]: 'one', [C.SRC_COLOR]: 'src', [C.ONE_MINUS_SRC_COLOR]: 'one-minus-src', [C.SRC_ALPHA]: 'src-alpha', [C.ONE_MINUS_SRC_ALPHA]: 'one-minus-src-alpha', [C.DST_ALPHA]: 'dst-alpha', [C.ONE_MINUS_DST_ALPHA]: 'one-minus-dst-alpha', [C.DST_COLOR]: 'dst', [C.ONE_MINUS_DST_COLOR]: 'one-minus-dst' };
  const EQUATION = { [C.FUNC_ADD]: 'add', [C.MIN]: 'min', [C.MAX]: 'max', [C.FUNC_SUBTRACT]: 'subtract', [C.FUNC_REVERSE_SUBTRACT]: 'reverse-subtract' };
  const DIM_TARGET = { '2d': C.TEXTURE_2D, '2d-array': C.TEXTURE_2D_ARRAY, '3d': C.TEXTURE_3D, cube: C.TEXTURE_CUBE_MAP };

  const halfs = (f32) => {
    const out = new Uint16Array(f32.length), v = new Float32Array(1), u = new Uint32Array(v.buffer);
    for (let i = 0; i < f32.length; i++) {
      v[0] = f32[i];
      const x = u[0], s = (x >>> 16) & 0x8000, e = (x >>> 23) & 0xff, m = x & 0x7fffff;
      out[i] = e < 103 ? s : e < 113 ? s | (((m | 0x800000) >> (126 - e)) + 1 >> 1) : e > 142 ? s | 0x7c00 : s | ((e - 112) << 10) | ((m + 0x1000) >> 13);
    }
    return out;
  };

  G.GL = C;
  G.makeGL = (engine) => {
    const device = G.device, queue = device.queue;
    let serial = 1;
    let epoch = 1;          /* what has been drawn from since the last sending */

    /* ---------- the state GL keeps ---------- */
    const units = Array.from({ length: 32 }, () => ({}));
    const defaultVao = () => ({ attribs: [], element: null });
    const st = {
      unit: 0, array: null, pack: null, vao: null, program: null, fbo: null, rbo: null,
      cull: true, cullFace: C.BACK, depthTest: true, depthFunc: C.LESS, depthMask: true, blend: false, mask: 15,
      blendSrc: C.ONE, blendDst: C.ZERO, blendSrcA: C.ONE, blendDstA: C.ZERO, blendEq: C.FUNC_ADD,
      viewport: null, scissor: null, scissorOn: false, clearColor: [0, 0, 0, 0], clearDepth: 1, flipUnpack: false, premultiply: false,
      pass: null, info: null,
    };
    let noVao = defaultVao();
    st.vao = noVao;

    /* ---------- the encoder for drawing into textures ---------- */
    let enc = null, open = null, openFor = null;
    const pending = new Map();      /* framebuffer -> what is to be cleared when its next pass opens */
    const encoder = () => enc || (enc = device.createCommandEncoder({ label: 'textures' }));
    const endPass = () => { if (open) { open.end(); open = null; openFor = null; } };
    const send = () => {
      for (const f of [...pending.keys()]) passFor(f);
      endPass();
      if (!enc) return;
      G.flush();
      queue.submit([enc.finish()]);
      enc = null;
      if (!G.inFrame) epoch++;
    };

    /* ---------- buffers ---------- */
    const align4 = (n) => (n + 3) & ~3;
    const bufferUsage = GPUBufferUsage.VERTEX | GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC;
    const fresh = (b, size) => {
      if (b.gpu) (b.pool || (b.pool = [])).push({ gpu: b.gpu, used: b.used });
      let got = null;
      if (b.pool) { const i = b.pool.findIndex((q) => q.used < epoch && q.gpu.size >= size); if (i >= 0) got = b.pool.splice(i, 1)[0].gpu; }
      b.gpu = got || device.createBuffer({ size, usage: bufferUsage });
      b.used = 0;
    };
    const bytesOf = (data, from, length) => {
      if (data instanceof ArrayBuffer) return new Uint8Array(data, from || 0, length || undefined);
      const bpe = data.BYTES_PER_ELEMENT || 1;
      return new Uint8Array(data.buffer, data.byteOffset + (from || 0) * bpe, length ? length * bpe : data.byteLength - (from || 0) * bpe);
    };
    const writeAll = (gpu, bytes) => {
      const whole = bytes.byteLength & ~3;
      if (whole) queue.writeBuffer(gpu, 0, bytes.buffer, bytes.byteOffset, whole);
      if (bytes.byteLength > whole) { const tail = new Uint8Array(4); tail.set(bytes.subarray(whole)); queue.writeBuffer(gpu, whole, tail); }
    };
    const boundBuffer = (target) => (target === C.ELEMENT_ARRAY_BUFFER ? st.vao.element : target === C.PIXEL_PACK_BUFFER ? st.pack : st.array);

    /* ---------- textures ---------- */
    const newTexture = () => ({ id: serial++, gpu: null, target: 0, format: '', w: 0, h: 0, layers: 1, levels: 1, mips: false, min: C.NEAREST_MIPMAP_LINEAR, mag: C.LINEAR, ws: C.REPEAT, wt: C.REPEAT, wr: C.REPEAT, aniso: 1, compare: false, maxLevel: 1000, wrapped: null });
    const samplers = new Map();
    const mode = (w) => (w === C.REPEAT ? 'repeat' : w === C.MIRRORED_REPEAT ? 'mirror-repeat' : 'clamp-to-edge');
    const samplerOf = (t) => {
      const mipped = t.mips && t.min !== C.LINEAR && t.min !== C.NEAREST;
      const min = t.min === C.NEAREST || t.min === C.NEAREST_MIPMAP_NEAREST || t.min === C.NEAREST_MIPMAP_LINEAR ? 'nearest' : 'linear';
      const mag = t.mag === C.NEAREST ? 'nearest' : 'linear';
      const mip = mipped && (t.min === C.LINEAR_MIPMAP_LINEAR || t.min === C.NEAREST_MIPMAP_LINEAR) ? 'linear' : 'nearest';
      const top = mipped ? Math.min(32, t.maxLevel) : 0;
      const aniso = min === 'linear' && mag === 'linear' && mip === 'linear' ? Math.max(1, t.aniso | 0) : 1;
      const key = `${mode(t.ws)}|${mode(t.wt)}|${mode(t.wr)}|${min}|${mag}|${mip}|${top}|${aniso}`;
      let s = samplers.get(key);
      if (!s) samplers.set(key, (s = device.createSampler({ addressModeU: mode(t.ws), addressModeV: mode(t.wt), addressModeW: mode(t.wr), minFilter: min, magFilter: mag, mipmapFilter: mip, lodMaxClamp: top, maxAnisotropy: aniso })));
      return s;
    };
    const wrapped = (t) => {
      if (!t.wrapped) {
        const dimension = t.target === C.TEXTURE_2D_ARRAY ? '2d-array' : t.target === C.TEXTURE_3D ? '3d' : t.target === C.TEXTURE_CUBE_MAP ? 'cube' : '2d';
        t.wrapped = G.wrapTexture(t.gpu, { dimension, sampler: samplerOf(t) });
      }
      return t.wrapped;
    };
    const fullLevels = (w, h) => Math.floor(Math.log2(Math.max(w, h))) + 1;
    const alloc = (t, format, w, h, layers, levels) => {
      if (t.gpu && t.format === format && t.w === w && t.h === h && t.layers === layers && t.levels === levels) return;
      send();
      if (t.gpu && !t.borrowed) t.gpu.destroy();
      let usage = GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC;
      if (t.target !== C.TEXTURE_3D) usage |= GPUTextureUsage.RENDER_ATTACHMENT;
      t.gpu = device.createTexture({ size: [w, h, layers], format, mipLevelCount: levels, dimension: t.target === C.TEXTURE_3D ? '3d' : '2d', usage });
      t.format = format; t.w = w; t.h = h; t.layers = layers; t.levels = levels; t.borrowed = false; t.wrapped = null;
    };
    const texels = (t, format, type, data, offset) => {
      let d = data;
      if (offset) d = data.subarray(offset);
      if (type === C.FLOAT && (t.format === 'rgba16float' || t.format === 'rg16float' || t.format === 'r16float')) d = halfs(d);
      if (format === C.RGB) { const n = d.length / 3, out = new d.constructor(n * 4), one = d instanceof Uint8Array ? 255 : 1; for (let i = 0; i < n; i++) { out[i * 4] = d[i * 3]; out[i * 4 + 1] = d[i * 3 + 1]; out[i * 4 + 2] = d[i * 3 + 2]; out[i * 4 + 3] = one; } d = out; }
      return d;
    };
    const writeTexels = (t, level, x, y, z, w, h, d, data) => {
      send();
      if (level > 0) { t.mips = true; t.wrapped = null; }
      const bpp = BPP[t.format];
      queue.writeTexture({ texture: t.gpu, mipLevel: level, origin: [x, y, z] }, data.buffer, { offset: data.byteOffset, bytesPerRow: w * bpp, rowsPerImage: h }, [w, h, d]);
    };
    const writePicture = (t, level, x, y, layer, source) => {
      send();
      if (level > 0) { t.mips = true; t.wrapped = null; }
      queue.copyExternalImageToTexture({ source, flipY: st.flipUnpack }, { texture: t.gpu, mipLevel: level, origin: [x, y, layer], premultipliedAlpha: st.premultiply }, [source.width, source.height]);
    };
    const bound = (target) => units[st.unit][target >= 0x8515 && target <= 0x851A ? C.TEXTURE_CUBE_MAP : target];

    /* a texture made elsewhere (the painted materials, the scans) as a GL one */
    const adopted = new WeakMap();
    const adopt = (tex, target, o = {}) => {
      let t = adopted.get(tex);
      if (!t) {
        t = newTexture();
        Object.assign(t, { gpu: tex, borrowed: true, target, format: tex.format, w: tex.width, h: tex.height, layers: tex.depthOrArrayLayers, levels: tex.mipLevelCount, mips: tex.mipLevelCount > 1, min: C.LINEAR_MIPMAP_LINEAR, aniso: 8 }, o);
        adopted.set(tex, t);
      }
      return t;
    };

    /* what stands in where nothing fitting is bound */
    const dummies = new Map();
    const dummy = (dim, sampleType) => {
      const key = dim + sampleType;
      let d = dummies.get(key);
      if (!d) {
        const format = sampleType === 'uint' ? 'rgba32uint' : sampleType === 'depth' ? 'depth32float' : 'rgba8unorm';
        const tex = device.createTexture({ size: [1, 1, dim === 'cube' ? 6 : 1], format, dimension: dim === '3d' ? '3d' : '2d', usage: GPUTextureUsage.TEXTURE_BINDING | (dim === '3d' ? 0 : GPUTextureUsage.RENDER_ATTACHMENT) });
        dummies.set(key, (d = G.wrapTexture(tex, { dimension: dim, filter: sampleType === 'float' ? 'linear' : 'nearest' })));
      }
      return d;
    };

    /* ---------- framebuffers ---------- */
    const viewOf = (a) => {
      const t = a.tex;
      return t.gpu.createView({ dimension: '2d', baseMipLevel: a.level, mipLevelCount: 1, baseArrayLayer: a.layer, arrayLayerCount: 1 });
    };
    const infos = new Map();
    const passFor = (f) => {
      const clear = pending.get(f);
      if (open && openFor === f && !clear) return open;
      endPass();
      pending.delete(f);
      const colors = [], targets = [];
      const list = f.draws;
      let size = null;
      for (let i = 0; i < list.length; i++) {
        const a = list[i] === C.NONE ? null : f.color[list[i] - C.COLOR_ATTACHMENT0];
        if (!a) { colors.push(null); targets.push(null); continue; }
        const value = clear && clear.colors[i];
        colors.push({ view: viewOf(a), loadOp: value ? 'clear' : 'load', clearValue: value || [0, 0, 0, 0], storeOp: 'store' });
        targets.push({ format: a.tex.format });
        size = [Math.max(1, a.tex.w >> a.level), Math.max(1, a.tex.h >> a.level)];
      }
      let depth;
      if (f.depth) {
        depth = { view: viewOf(f.depth), depthLoadOp: clear && clear.depth !== null ? 'clear' : 'load', depthClearValue: clear && clear.depth !== null ? clear.depth : 1, depthStoreOp: 'store' };
        if (!size) size = [f.depth.tex.w, f.depth.tex.h];
      }
      open = encoder().beginRenderPass({ colorAttachments: colors, depthStencilAttachment: depth });
      openFor = f;
      const key = targets.map((t) => (t ? t.format : '-')).join(',') + '/' + (f.depth ? f.depth.tex.format : '');
      let info = infos.get(key);
      if (!info) infos.set(key, (info = G.passInfo('texture', targets, f.depth ? { format: f.depth.tex.format, depthWriteEnabled: true, depthCompare: 'less' } : undefined)));
      open.info = info;
      open.size = size || [1, 1];
      return open;
    };
    const clearLater = (f) => { let c = pending.get(f); if (!c) pending.set(f, (c = { colors: {}, depth: null })); return c; };
    const attach = (f, attachment, a) => { if (openFor === f) endPass(); if (attachment === C.DEPTH_ATTACHMENT) f.depth = a; else f.color[attachment - C.COLOR_ATTACHMENT0] = a; };

    /* ---------- vertices ---------- */
    const formatOf = (a) => {
      const n = a.size, two = n <= 2 ? 'x2' : 'x4', k = n === 1 ? '' : two, norm = a.normalized;
      switch (a.type) {
        case C.FLOAT: return n === 1 ? 'float32' : 'float32x' + n;
        case C.HALF_FLOAT: return n === 1 ? 'float16' : 'float16' + two;
        case C.BYTE: return (norm ? 'snorm8' : 'sint8') + k;
        case C.UNSIGNED_BYTE: return (norm ? 'unorm8' : 'uint8') + k;
        case C.SHORT: return (norm ? 'snorm16' : 'sint16') + k;
        case C.UNSIGNED_SHORT: return (norm ? 'unorm16' : 'uint16') + k;
        case C.INT: return n === 1 ? 'sint32' : 'sint32x' + n;
        case C.UNSIGNED_INT: return n === 1 ? 'uint32' : 'uint32x' + n;
        case C.UNSIGNED_INT_2_10_10_10_REV: return 'unorm10-10-10-2';
        default: throw new Error('gl: vertex type ' + a.type);
      }
    };
    /* a whole number not to be scaled, but taken by the shader as a float */
    const wholeAsFloat = (a) => (!a.integer && !a.normalized && a.type !== C.FLOAT && a.type !== C.HALF_FLOAT && a.type !== C.UNSIGNED_INT_2_10_10_10_REV ? (a.type === C.BYTE || a.type === C.SHORT || a.type === C.INT ? 'i' : 'u') : null);
    let ones = null;
    const layouts = new Map();
    const vertices = (program) => {
      const attribs = st.vao.attribs;
      let ints = null;
      for (let i = 0; i < attribs.length; i++) { const a = attribs[i], w = a && a.on && wholeAsFloat(a); if (w) (ints || (ints = {}))[i] = w; }
      const variant = program.variant(!!st.fbo, ints);
      const groups = [];
      let key = '';
      for (const want of variant.wgsl.attributes) {
        const a = attribs[want.location];
        if (!a || !a.on || !a.buffer || !a.buffer.gpu) {
          if (!ones) { ones = device.createBuffer({ size: 16, usage: bufferUsage }); queue.writeBuffer(ones, 0, new Float32Array([0, 0, 0, 1])); }
          const whole = /^[iu]|^[iu]vec/.test(want.type);
          groups.push({ buffer: ones, offset: 0, stride: 0, step: 'vertex', attributes: [[want.location, whole ? 'uint32x4' : 'float32x4', 0]] });
          continue;
        }
        const base = Math.floor(a.offset / a.stride) * a.stride, step = a.divisor ? 'instance' : 'vertex';
        let g = groups.find((q) => q.owner === a.buffer && q.stride === a.stride && q.step === step && q.offset === base);
        if (!g) groups.push((g = { owner: a.buffer, buffer: a.buffer.gpu, offset: base, stride: a.stride, step, attributes: [] }));
        g.attributes.push([want.location, formatOf(a), a.offset - base]);
        a.buffer.used = epoch;
      }
      for (const g of groups) { key += `|${g.stride},${g.step}`; for (const t of g.attributes) key += `,${t[0]}:${t[1]}@${t[2]}`; }
      let layout = layouts.get(key);
      if (!layout) layouts.set(key, (layout = groups.map((g) => ({ stride: g.stride, step: g.step, attributes: g.attributes }))));
      return { variant, layout, buffers: groups };
    };

    /* ---------- drawing ---------- */
    const blends = new Map();
    const blendState = () => {
      if (!st.blend) return null;
      const key = `${st.blendSrc},${st.blendDst},${st.blendSrcA},${st.blendDstA},${st.blendEq}`;
      let b = blends.get(key);
      if (!b) {
        const op = EQUATION[st.blendEq], plain = op === 'min' || op === 'max';
        const side = (s, d) => ({ srcFactor: plain ? 'one' : FACTOR[s], dstFactor: plain ? 'one' : FACTOR[d], operation: op });
        blends.set(key, (b = { color: side(st.blendSrc, st.blendDst), alpha: side(st.blendSrcA, st.blendDstA) }));
      }
      return b;
    };
    const draw = (mode, count, first, instances, index, indexOffset) => {
      const program = st.program;
      if (!program || !count || !instances) return;
      const into = st.fbo;
      if (!into && !st.pass) return;
      if (into && G.ringUsed() > 8 << 20) { send(); G.newFrame(); }
      const { variant, layout, buffers } = vertices(program);
      const pass = into ? passFor(into) : st.pass;
      const info = into ? pass.info : st.info;
      for (const t of variant.wgsl.textures) {
        let w = program.fixed.get(t.name);
        if (!w) {
          const unit = program.units.get(t.name) || 0;
          const tx = units[unit][DIM_TARGET[t.dim]];
          let fits = !!(tx && tx.gpu);
          if (fits) fits = t.sampleType === 'uint' ? isUint(tx.format) : t.sampleType === 'depth' ? isDepth(tx.format) : !isUint(tx.format) && !isDepth(tx.format);
          if (fits && into) fits = !(into.depth && into.depth.tex === tx) && !into.draws.some((d) => d !== C.NONE && into.color[d - C.COLOR_ATTACHMENT0] && into.color[d - C.COLOR_ATTACHMENT0].tex === tx);
          w = fits ? wrapped(tx) : dummy(t.dim, t.sampleType);
        }
        variant.tex(t.name, w);
      }
      if (into) {
        const [W, H] = pass.size, v = st.viewport || [0, 0, W, H];
        const x = Math.max(0, v[0]), y = Math.max(0, v[1]);
        pass.setViewport(x, y, Math.max(0, Math.min(W - x, v[2])), Math.max(0, Math.min(H - y, v[3])), 0, 1);
        if (st.scissorOn && st.scissor) { const [a, b, c, d] = st.scissor, sx = Math.max(0, Math.min(W, a)), sy = Math.max(0, Math.min(H, b)); pass.setScissorRect(sx, sy, Math.max(0, Math.min(W - sx, c)), Math.max(0, Math.min(H - sy, d))); } else pass.setScissorRect(0, 0, W, H);
      }
      const d = {
        info, layout, buffers, count, first, instances,
        cull: st.cull ? (st.cullFace === C.FRONT ? 'front' : 'back') : 'none',
        topology: mode === C.TRIANGLE_STRIP ? 'triangle-strip' : mode === C.POINTS ? 'point-list' : mode === C.LINES ? 'line-list' : 'triangle-list',
        writeMask: st.mask === 15 ? undefined : st.mask,
        blend: blendState(),
      };
      if (info.depth) {
        if (into) { d.depthCompare = st.depthTest ? COMPARE[st.depthFunc] : 'always'; d.depthWrite = st.depthTest && st.depthMask; }
        else {
          /* the picture's depth is reversed: whatever a module asks of nearer-or-farther, the pass's own rule answers */
          if (!st.depthTest) { d.depthCompare = 'always'; d.depthWrite = false; }
          else { if (st.depthFunc === C.EQUAL) d.depthCompare = 'equal'; if (!st.depthMask || info.kind === 'transparent') d.depthWrite = false; }
        }
      }
      if (index) {
        d.index = index.gpu; d.indexFormat = st.indexType === C.UNSIGNED_SHORT ? 'uint16' : 'uint32'; d.indexOffset = indexOffset; d.first = 0;
        if (d.topology === 'triangle-strip') d.strip = d.indexFormat;
        index.used = epoch;
      }
      variant.draw(pass, d);
      if (engine) { engine.stats.drawCalls++; engine.stats.triangles += (mode === C.TRIANGLE_STRIP ? count - 2 : count / 3) * instances; }
    };

    /* ---------- the GL face of it ---------- */
    const gl = Object.assign(Object.create(C), {
      canvas: G.canvas,
      isContextLost: () => G.lost === true,
      getExtension: (n) => (n === 'EXT_texture_filter_anisotropic' ? { TEXTURE_MAX_ANISOTROPY_EXT: 0x84FE, MAX_TEXTURE_MAX_ANISOTROPY_EXT: 0x84FF } : null),
      getParameter: (n) => (n === C.MAX_TEXTURE_SIZE ? device.limits.maxTextureDimension2D : n === C.FRAMEBUFFER_BINDING ? st.fbo : n === 0x84FF ? 16 : 0),
      getError: () => 0,
      flush: () => send(), finish: () => send(),

      createBuffer: () => ({ id: serial++, gpu: null, size: 0, shadow: null, used: 0, pool: null }),
      deleteBuffer(b) { if (b && b.gpu) { send(); b.gpu.destroy(); if (b.pool) for (const q of b.pool) q.gpu.destroy(); b.gpu = null; b.pool = null; } },
      bindBuffer(target, b) { if (target === C.ELEMENT_ARRAY_BUFFER) st.vao.element = b; else if (target === C.PIXEL_PACK_BUFFER) st.pack = b; else st.array = b; },
      bufferData(target, data, usage, from, length) {
        const b = boundBuffer(target);
        const bytes = typeof data === 'number' ? null : bytesOf(data, from, length);
        const n = bytes ? bytes.byteLength : data, size = Math.max(16, align4(n));
        if (!b.gpu || b.gpu.size < size || b.used >= epoch) fresh(b, size);
        b.size = n;
        if (usage !== undefined && usage !== C.STATIC_DRAW) { if (!b.shadow || b.shadow.byteLength < size) b.shadow = new Uint8Array(size); if (bytes) b.shadow.set(bytes); } else b.shadow = null;
        if (bytes) writeAll(b.gpu, bytes);
      },
      bufferSubData(target, offset, data, from, length) {
        const b = boundBuffer(target), bytes = bytesOf(data, from, length);
        if (!bytes.byteLength) return;
        if (!b.shadow && (offset % 4 || bytes.byteLength % 4)) throw new Error('gl: a still buffer can only be written in whole words');
        if (b.shadow) {
          b.shadow.set(bytes, offset);
          if (b.used >= epoch) { fresh(b, b.gpu.size); queue.writeBuffer(b.gpu, 0, b.shadow.buffer, 0, b.gpu.size > b.shadow.byteLength ? b.shadow.byteLength : b.gpu.size); return; }
          const a = offset & ~3, z = align4(offset + bytes.byteLength);
          queue.writeBuffer(b.gpu, a, b.shadow.buffer, a, z - a);
        } else queue.writeBuffer(b.gpu, offset, bytes.buffer, bytes.byteOffset, bytes.byteLength);
      },

      createVertexArray: () => defaultVao(),
      deleteVertexArray() {},
      bindVertexArray(v) { st.vao = v || noVao; },
      enableVertexAttribArray(i) { const v = st.vao; (v.attribs[i] || (v.attribs[i] = { divisor: 0 })).on = true; },
      disableVertexAttribArray(i) { if (st.vao.attribs[i]) st.vao.attribs[i].on = false; },
      vertexAttribPointer(i, size, type, normalized, stride, offset) {
        const v = st.vao, a = v.attribs[i] || (v.attribs[i] = { divisor: 0 });
        const each = type === C.FLOAT || type === C.INT || type === C.UNSIGNED_INT ? 4 : type === C.SHORT || type === C.UNSIGNED_SHORT || type === C.HALF_FLOAT ? 2 : 1;
        Object.assign(a, { buffer: st.array, size, type, normalized, integer: false, stride: stride || size * each, offset });
      },
      vertexAttribIPointer(i, size, type, stride, offset) { this.vertexAttribPointer(i, size, type, false, stride, offset); st.vao.attribs[i].integer = true; },
      vertexAttribDivisor(i, d) { const v = st.vao; (v.attribs[i] || (v.attribs[i] = { divisor: 0 })).divisor = d; },

      createTexture: () => newTexture(),
      deleteTexture(t) { if (t && t.gpu && !t.borrowed) { send(); t.gpu.destroy(); t.gpu = null; } },
      activeTexture(u) { st.unit = u - C.TEXTURE0; },
      bindTexture(target, t) { units[st.unit][target] = t; if (t && !t.target) t.target = target; },
      pixelStorei(n, v) { if (n === C.UNPACK_FLIP_Y_WEBGL) st.flipUnpack = !!v; else if (n === C.UNPACK_PREMULTIPLY_ALPHA_WEBGL) st.premultiply = !!v; },
      texParameteri(target, n, v) {
        const t = bound(target);
        if (n === C.TEXTURE_MIN_FILTER) t.min = v; else if (n === C.TEXTURE_MAG_FILTER) t.mag = v; else if (n === C.TEXTURE_WRAP_S) t.ws = v; else if (n === C.TEXTURE_WRAP_T) t.wt = v; else if (n === C.TEXTURE_WRAP_R) t.wr = v; else if (n === C.TEXTURE_MAX_LEVEL) t.maxLevel = v; else if (n === C.TEXTURE_COMPARE_MODE) t.compare = v === C.COMPARE_REF_TO_TEXTURE; else if (n === 0x84FE) t.aniso = v;
        t.wrapped = null;
      },
      texParameterf(target, n, v) { this.texParameteri(target, n, v); },
      texStorage2D(target, levels, internal, w, h) { const t = bound(target); alloc(t, FORMAT[internal], w, h, target === C.TEXTURE_CUBE_MAP ? 6 : 1, levels); t.mips = levels > 1; },
      texStorage3D(target, levels, internal, w, h, d) { const t = bound(target); alloc(t, FORMAT[internal], w, h, d, levels); t.mips = levels > 1; },
      texImage2D(target, level, internal, a, b, c, d, e, f, g) {
        const t = bound(target);
        if (typeof c !== 'number' || d === undefined) {      /* (…, format, type, picture) */
          const source = c;
          if (level === 0) alloc(t, FORMAT[internal], source.width, source.height, 1, fullLevels(source.width, source.height));
          writePicture(t, level, 0, 0, 0, source);
          return;
        }
        const w = a, h = b, format = d, type = e, data = f;
        if (level === 0) alloc(t, FORMAT[internal], w, h, 1, isDepth(FORMAT[internal]) ? 1 : fullLevels(w, h));
        if (data) writeTexels(t, level, 0, 0, 0, w, h, 1, texels(t, format, type, data, g));
      },
      texImage3D(target, level, internal, w, h, d, border, format, type, data, offset) {
        const t = bound(target);
        if (level === 0) alloc(t, FORMAT[internal], w, h, d, target === C.TEXTURE_3D ? 1 : fullLevels(w, h));
        if (data) writeTexels(t, level, 0, 0, 0, w, h, d, texels(t, format, type, data, offset));
      },
      texSubImage2D(target, level, x, y, a, b, c, d, e) {
        const t = bound(target);
        if (typeof c !== 'number') { writePicture(t, level, x, y, 0, c); return; }
        writeTexels(t, level, x, y, 0, a, b, 1, texels(t, c, d, e, 0));
      },
      texSubImage3D(target, level, x, y, z, w, h, d, format, type, data, offset) {
        const t = bound(target);
        if (data === undefined) { writePicture(t, level, x, y, z, format); return; }
        if (typeof data === 'object' && data.width !== undefined && !ArrayBuffer.isView(data)) { writePicture(t, level, x, y, z, data); return; }
        writeTexels(t, level, x, y, z, w, h, d, texels(t, format, type, data, offset));
      },
      generateMipmap(target) {
        const t = bound(target);
        if (!t.gpu || t.levels < 2) return;
        send();
        if (target !== C.TEXTURE_3D && !t.borrowed) G.generateMips(t.gpu);
        t.mips = true; t.wrapped = null;
      },

      createFramebuffer: () => ({ id: serial++, color: [], depth: null, draws: [C.COLOR_ATTACHMENT0] }),
      deleteFramebuffer(f) { if (f) { if (openFor === f) endPass(); pending.delete(f); } },
      bindFramebuffer(target, f) {
        if (target === C.READ_FRAMEBUFFER) return;
        if (st.fbo !== f) { if (st.fbo && pending.has(st.fbo)) passFor(st.fbo); endPass(); st.viewport = null; }
        st.fbo = f;
      },
      checkFramebufferStatus: () => C.FRAMEBUFFER_COMPLETE,
      framebufferTexture2D(target, attachment, textarget, tex, level) { attach(st.fbo, attachment, tex ? { tex, level: level || 0, layer: textarget >= 0x8515 ? textarget - 0x8515 : 0 } : null); },
      framebufferTextureLayer(target, attachment, tex, level, layer) { attach(st.fbo, attachment, tex ? { tex, level: level || 0, layer } : null); },
      createRenderbuffer: () => ({ id: serial++, gpu: null, format: '', w: 0, h: 0 }),
      deleteRenderbuffer(r) { if (r && r.gpu) { send(); r.gpu.destroy(); r.gpu = null; } },
      bindRenderbuffer(target, r) { st.rbo = r; },
      renderbufferStorage(target, internal, w, h) { const r = st.rbo; r.format = FORMAT[internal]; r.w = w; r.h = h; if (r.gpu) r.gpu.destroy(); r.gpu = device.createTexture({ size: [w, h], format: r.format, usage: GPUTextureUsage.RENDER_ATTACHMENT }); },
      framebufferRenderbuffer(target, attachment, rtarget, r) { attach(st.fbo, attachment, r ? { tex: r, level: 0, layer: 0 } : null); },
      drawBuffers(list) { if (st.fbo) { if (openFor === st.fbo) endPass(); st.fbo.draws = list.slice(); } },
      readBuffer() {}, invalidateFramebuffer() {},

      enable(c) { if (c === C.CULL_FACE) st.cull = true; else if (c === C.DEPTH_TEST) st.depthTest = true; else if (c === C.BLEND) st.blend = true; else if (c === C.SCISSOR_TEST) st.scissorOn = true; },
      disable(c) { if (c === C.CULL_FACE) st.cull = false; else if (c === C.DEPTH_TEST) st.depthTest = false; else if (c === C.BLEND) st.blend = false; else if (c === C.SCISSOR_TEST) st.scissorOn = false; },
      cullFace(f) { st.cullFace = f; },
      frontFace() {},
      depthFunc(f) { st.depthFunc = f; },
      depthMask(m) { st.depthMask = !!m; },
      colorMask(r, g, b, a) { st.mask = (r ? 1 : 0) | (g ? 2 : 0) | (b ? 4 : 0) | (a ? 8 : 0); },
      blendFunc(s, d) { st.blendSrc = st.blendSrcA = s; st.blendDst = st.blendDstA = d; },
      blendFuncSeparate(s, d, sa, da) { st.blendSrc = s; st.blendDst = d; st.blendSrcA = sa; st.blendDstA = da; },
      blendEquation(e) { st.blendEq = e; },
      polygonOffset() {},
      viewport(x, y, w, h) { st.viewport = [x, y, w, h]; },
      scissor(x, y, w, h) { st.scissor = [x, y, w, h]; },
      clearColor(r, g, b, a) { st.clearColor = [r, g, b, a]; },
      clearDepth(v) { st.clearDepth = v; },
      clear(mask) {
        const f = st.fbo;
        if (!f) return;
        if (openFor === f) endPass();
        const c = clearLater(f);
        if (mask & C.COLOR_BUFFER_BIT) f.draws.forEach((d, i) => { c.colors[i] = st.clearColor.slice(); });
        if (mask & C.DEPTH_BUFFER_BIT) c.depth = st.clearDepth;
      },
      clearBufferfv(buffer, i, v) { const f = st.fbo; if (!f) return; if (openFor === f) endPass(); const c = clearLater(f); if (buffer === C.COLOR) c.colors[i] = [v[0], v[1], v[2], v[3]]; else c.depth = v[0]; },

      useProgram(p) { st.program = p; },
      drawArrays(mode, first, count) { draw(mode, count, first, 1, null, 0); },
      drawArraysInstanced(mode, first, count, instances) { draw(mode, count, first, instances, null, 0); },
      drawElements(mode, count, type, offset) { st.indexType = type; draw(mode, count, 0, 1, st.vao.element, offset); },
      drawElementsInstanced(mode, count, type, offset, instances) { st.indexType = type; draw(mode, count, 0, instances, st.vao.element, offset); },

      /* ---------- for the engine ---------- */
      adopt,
      /* the pass the picture's draws go into from here on; the state is what the modules expect to find */
      begin(pass, info) {
        st.pass = pass; st.info = info; st.fbo = null; st.program = null; st.vao = noVao; noVao.attribs.length = 0;
        st.cull = true; st.cullFace = C.BACK; st.depthTest = true; st.depthFunc = C.LESS; st.depthMask = true; st.blend = false; st.mask = 15; st.scissorOn = false; st.viewport = null;
        if (info.kind === 'transparent') { st.blend = true; st.blendSrc = st.blendSrcA = C.ONE; st.blendDst = st.blendDstA = C.ONE_MINUS_SRC_ALPHA; st.blendEq = C.FUNC_ADD; st.depthMask = false; st.cull = false; }
      },
      end() { st.pass = null; st.info = null; st.fbo = null; },
      sent() { epoch++; },
      /* reads a rectangle of a module's own texture back; it comes when the card is through */
      /* blocks painted into an rgba32uint sheet go, block for point, into a compressed picture; all on the card */
      copyBlocks(from, side, to, level, layer) {
        send();
        const n = side / 4, row = Math.ceil((n * 16) / 256) * 256;
        const stage = device.createBuffer({ size: row * n, usage: GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST });
        const e = device.createCommandEncoder();
        e.copyTextureToBuffer({ texture: from.gpu }, { buffer: stage, bytesPerRow: row }, [n, n]);
        e.copyBufferToTexture({ buffer: stage, bytesPerRow: row, rowsPerImage: n }, { texture: to.gpu, mipLevel: level, origin: [0, 0, layer] }, [side, side, 1]);
        queue.submit([e.finish()]); stage.destroy();
      },
      async readTexture(t, level, layer, x, y, w, h) {
        send();
        const bpp = BPP[t.format], row = Math.ceil(w * bpp / 256) * 256;
        const out = device.createBuffer({ size: row * h, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
        const e = device.createCommandEncoder();
        e.copyTextureToBuffer({ texture: t.gpu, mipLevel: level, origin: [x, y, layer] }, { buffer: out, bytesPerRow: row }, [w, h]);
        queue.submit([e.finish()]);
        await out.mapAsync(GPUMapMode.READ);
        const raw = new Uint8Array(out.getMappedRange()), tight = new Uint8Array(w * h * bpp);
        for (let j = 0; j < h; j++) tight.set(raw.subarray(j * row, j * row + w * bpp), j * w * bpp);
        out.destroy();
        return tight.buffer;
      },
    });
    return gl;
  };

  /* a program as the modules know it: set by name, textures by unit. Compiled once for the picture,
     and once more if it also draws into a module's own texture (rows and depth then as in GL) */
  SK.Program = class {
    constructor(gl, vs, fs, name) {
      this.gl = gl; this.vs = vs; this.fs = fs; this.name = name || 'program';
      this.units = new Map(); this.values = new Map(); this.fixed = new Map(); this.variants = new Map();
      const base = this.variant(false, null);
      this.samplers = new Set(base.wgsl.textures.map((t) => t.name));
      this.base = base;
    }
    variant(flip, ints) {
      const key = (flip ? 'F' : 'M') + (ints ? JSON.stringify(ints) : '');
      let p = this.variants.get(key);
      if (!p) {
        p = G.program(this.name, SK.GLSL_HEAD + this.vs, SK.GLSL_HEAD + this.fs, { flipY: flip, glDepth: flip, intAttribs: ints });
        for (const [n, v] of this.values) p.set(n, v);
        this.variants.set(key, p);
      }
      return p;
    }
    finish() {}
    use() { this.gl.useProgram(this); return this; }
    has(n) { return this.base.has(n); }
    set(n, v) {
      if (this.samplers.has(n)) { this.units.set(n, typeof v === 'number' ? v : v[0]); return this; }
      if (!this.base.has(n)) return this;
      const kept = typeof v === 'number' || typeof v === 'boolean' ? v : v.slice ? v.slice() : Array.from(v);
      this.values.set(n, kept);
      for (const p of this.variants.values()) p.set(n, kept);
      return this;
    }
    /* a texture given straight, not through a unit */
    tex(n, t) { this.fixed.set(n, t); return this; }
    static async settle() { return []; }
    static expect() {}
    static async recall() { return 0; }
    static remember() { return {}; }
    static async warmed() { return {}; }
  };

  SK.glx = {
    buffer(gl, data, usage, target) {
      const b = gl.createBuffer(), t = target || gl.ARRAY_BUFFER;
      gl.bindBuffer(t, b);
      gl.bufferData(t, data, usage || gl.STATIC_DRAW);
      return b;
    },
    /* opts: target, internal, format, type, width, height, depth, data, filter, wrap, mips, compare */
    texture(gl, o) {
      const target = o.target || gl.TEXTURE_2D, tex = gl.createTexture();
      gl.bindTexture(target, tex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      const internal = o.internal || gl.RGBA8, format = o.format || gl.RGBA, type = o.type || gl.UNSIGNED_BYTE;
      if (target === gl.TEXTURE_3D || target === gl.TEXTURE_2D_ARRAY) gl.texImage3D(target, 0, internal, o.width, o.height, o.depth, 0, format, type, o.data || null);
      else if (o.source) gl.texImage2D(target, 0, internal, format, type, o.source);
      else gl.texImage2D(target, 0, internal, o.width, o.height, 0, format, type, o.data || null);
      const filter = o.filter || gl.LINEAR, wrap = o.wrap || gl.CLAMP_TO_EDGE;
      if (o.mips) gl.generateMipmap(target);
      gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, o.mips ? (filter === gl.NEAREST ? gl.NEAREST_MIPMAP_LINEAR : gl.LINEAR_MIPMAP_LINEAR) : filter);
      gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, filter);
      gl.texParameteri(target, gl.TEXTURE_WRAP_S, wrap);
      gl.texParameteri(target, gl.TEXTURE_WRAP_T, wrap);
      if (target === gl.TEXTURE_3D) gl.texParameteri(target, gl.TEXTURE_WRAP_R, wrap);
      if (o.compare) gl.texParameteri(target, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
      return tex;
    },
    framebuffer(gl, setup) {
      const f = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      setup(f);
      return f;
    },
  };
})();
