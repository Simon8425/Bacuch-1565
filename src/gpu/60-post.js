/* After the light: the pictures of past frames are gathered into this one (temporal anti-aliasing),
   a soft glow is taken from the brightest places, and the camera: exposure, white, film curve,
   a little edge back, grain. */
(() => {
  'use strict';
  const SK = window.SK;
  const G = SK.gpu, W = G.wgsl;

  const TAA = W.GROUP0 + W.MATH + W.UNPROJECT + `
@group(1) @binding(0) var tNow: texture_2d<f32>;
@group(1) @binding(1) var tPast: texture_2d<f32>;
@group(1) @binding(2) var tVel: texture_2d<f32>;
@group(1) @binding(3) var tDepth: texture_depth_2d;
@group(1) @binding(4) var tB: texture_2d<f32>;
@group(1) @binding(5) var outT: texture_storage_2d<rgba16float, write>;
fn squeeze(c: vec3f) -> vec3f { return c / (1.0 + luma(c)); }
fn open_(c: vec3f) -> vec3f { return c / max(1.0 - luma(c), 1e-3); }
fn toY(c: vec3f) -> vec3f { return vec3f(dot(c, vec3f(0.25, 0.5, 0.25)), dot(c, vec3f(0.5, 0.0, -0.5)), dot(c, vec3f(-0.25, 0.5, -0.25))); }
fn toC(c: vec3f) -> vec3f { return vec3f(c.x + c.y - c.z, c.x + c.z, c.x - c.y - c.z); }
/* the past, read sharply (Catmull-Rom in five takes) */
fn past(uv: vec2f) -> vec3f {
  let size = F.res.xy; let at = uv * size - 0.5; let base = floor(at); let f = at - base;
  let w0 = f * (-0.5 + f * (1.0 - 0.5 * f)); let w1 = 1.0 + f * f * (-2.5 + 1.5 * f); let w2 = f * (0.5 + f * (2.0 - 1.5 * f)); let w3 = f * f * (-0.5 + 0.5 * f);
  let w12 = w1 + w2; let t0 = (base - 0.5) / size; let t12 = (base + 0.5 + w2 / w12) / size; let t3 = (base + 2.5) / size;
  var c = textureSampleLevel(tPast, sClamp, vec2f(t12.x, t0.y), 0.0).rgb * (w12.x * w0.y)
        + textureSampleLevel(tPast, sClamp, vec2f(t0.x, t12.y), 0.0).rgb * (w0.x * w12.y)
        + textureSampleLevel(tPast, sClamp, vec2f(t12.x, t12.y), 0.0).rgb * (w12.x * w12.y)
        + textureSampleLevel(tPast, sClamp, vec2f(t3.x, t12.y), 0.0).rgb * (w3.x * w12.y)
        + textureSampleLevel(tPast, sClamp, vec2f(t12.x, t3.y), 0.0).rgb * (w12.x * w3.y);
  let total = w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y;
  return max(c / total, vec3f(0.0));
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let p = vec2i(id.xy); let size = vec2i(F.res.xy);
  if (p.x >= size.x || p.y >= size.y) { return; }
  let uv = (vec2f(p) + 0.5) * F.res.zw;
  var mean = vec3f(0.0); var sq = vec3f(0.0); var now = vec3f(0.0); var near = 0.0; var at = p;
  var lo = vec3f(1e9); var hi = vec3f(-1e9);
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
    let q = clamp(p + vec2i(i, j), vec2i(0), size - 1);
    let c = toY(squeeze(textureLoad(tNow, q, 0).rgb));
    if (i == 0 && j == 0) { now = c; }
    mean += c; sq += c * c; lo = min(lo, c); hi = max(hi, c);
    let d = textureLoad(tDepth, q, 0); if (d > near) { near = d; at = q; }
  } }
  mean /= 9.0; let dev = sqrt(max(sq / 9.0 - mean * mean, vec3f(0.0)));
  var vel = textureLoad(tVel, at, 0).xy;
  if (near <= 0.0) {      /* the sky turns with the head */
    let h = F.prevViewProj * vec4f(rayAt(uv), 0.0);
    let was = vec2f(h.x / h.w * 0.5 + 0.5, 0.5 - h.y / h.w * 0.5);
    let now_ = F.cleanViewProj * vec4f(rayAt(uv), 0.0);
    vel = vec2f(now_.x / now_.w * 0.5 + 0.5, 0.5 - now_.y / now_.w * 0.5) - was;
  }
  let was = uv - vel;
  var result = now;
  if (was.x > 0.0 && was.y > 0.0 && was.x < 1.0 && was.y < 1.0 && F.camPrev.w != F.camPos.w) {
    var old = toY(squeeze(past(was)));
    /* the past must agree with what its neighbours say now */
    let kind = i32(textureLoad(tB, p, 0).w * 3.0 + 0.5);
    let wide = select(1.15, 1.45, kind == 1 || kind == 2);      /* leaves and blades flicker by nature */
    let bmin = max(mean - dev * wide, lo); let bmax = min(mean + dev * wide, hi);
    let mid = 0.5 * (bmin + bmax); let half = 0.5 * (bmax - bmin) + 1e-5;
    let off = old - mid; let k = max(abs(off.x / half.x), max(abs(off.y / half.y), abs(off.z / half.z)));
    if (k > 1.0) { old = mid + off / k; }
    let speed = length(vel * F.res.xy);
    var blend = mix(0.07, 0.2, sat(speed / 18.0));
    blend = max(blend, sat((k - 1.0) * 0.04));
    result = mix(old, now, blend);
  }
  textureStore(outT, p, vec4f(max(open_(toC(result)), vec3f(0.0)), 1.0));
}`;

  const QUAD = `
struct V { @builtin(position) p: vec4f, @location(0) uv: vec2f }
@vertex fn vs(@builtin(vertex_index) i: u32) -> V { let q = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return V(vec4f(q * 2.0 - 1.0, 0.0, 1.0), vec2f(q.x, 1.0 - q.y)); }
`;
  const DOWN = QUAD + `
@group(0) @binding(0) var t: texture_2d<f32>;
@group(0) @binding(1) var s: sampler;
override first: f32 = 0.0;
fn take(uv: vec2f) -> vec3f { var c = textureSample(t, s, uv).rgb; if (first > 0.5) { c = min(c, vec3f(32.0)); } return c; }
fn karis(c: vec3f) -> f32 { return 1.0 / (1.0 + dot(c, vec3f(0.2126, 0.7152, 0.0722)) * 0.25); }
@fragment fn fs(v: V) -> @location(0) vec4f {
  let d = 1.0 / vec2f(textureDimensions(t));
  let a = take(v.uv + d * vec2f(-2.0, -2.0)); let b = take(v.uv + d * vec2f(0.0, -2.0)); let c = take(v.uv + d * vec2f(2.0, -2.0));
  let e = take(v.uv + d * vec2f(-2.0, 0.0)); let f = take(v.uv); let g = take(v.uv + d * vec2f(2.0, 0.0));
  let h = take(v.uv + d * vec2f(-2.0, 2.0)); let i = take(v.uv + d * vec2f(0.0, 2.0)); let j = take(v.uv + d * vec2f(2.0, 2.0));
  let k = take(v.uv + d * vec2f(-1.0, -1.0)); let l = take(v.uv + d * vec2f(1.0, -1.0)); let m = take(v.uv + d * vec2f(-1.0, 1.0)); let n = take(v.uv + d * vec2f(1.0, 1.0));
  var o = (k + l + m + n) * 0.125 + (a + c + h + j) * 0.03125 + (b + e + g + i) * 0.0625 + f * 0.125;
  if (first > 0.5) { o *= karis(o); }
  return vec4f(o, 1.0);
}`;
  const UP = QUAD + `
@group(0) @binding(0) var t: texture_2d<f32>;
@group(0) @binding(1) var s: sampler;
@fragment fn fs(v: V) -> @location(0) vec4f {
  let d = 1.0 / vec2f(textureDimensions(t));
  var c = textureSample(t, s, v.uv).rgb * 4.0;
  c += (textureSample(t, s, v.uv + vec2f(d.x, 0.0)).rgb + textureSample(t, s, v.uv - vec2f(d.x, 0.0)).rgb + textureSample(t, s, v.uv + vec2f(0.0, d.y)).rgb + textureSample(t, s, v.uv - vec2f(0.0, d.y)).rgb) * 2.0;
  c += textureSample(t, s, v.uv + d).rgb + textureSample(t, s, v.uv - d).rgb + textureSample(t, s, v.uv + vec2f(d.x, -d.y)).rgb + textureSample(t, s, v.uv + vec2f(-d.x, d.y)).rgb;
  return vec4f(c / 16.0, 0.55);
}`;

  /* ---------- the eye's own opening ----------
     The picture is weighed at some four thousand points (the middle counts more), and the camera opens or closes a
     little toward an even key, slowly, as an eye does. Never much: a wood stays darker than a meadow. */
  const METER = W.GROUP0 + W.MATH + `
override KEY: f32 = -2.0;
@group(1) @binding(0) var t: texture_2d<f32>;
@group(1) @binding(1) var<storage, read_write> eye: array<f32, 4>;    /* the factor, the mean of the logarithms, -, - */
@compute @workgroup_size(1) fn main() {
  let size = vec2f(textureDimensions(t));
  var sum = 0.0; var weight = 0.0;
  for (var j = 0; j < 48; j++) { for (var i = 0; i < 80; i++) {
    let uv = (vec2f(f32(i), f32(j)) + 0.5) / vec2f(80.0, 48.0);
    let l = luma(textureLoad(t, vec2i(uv * size), 0).rgb);
    let q = uv - vec2f(0.5, 0.55);
    let w = 1.0 - 0.75 * sat(dot(q, q) * 3.0);
    sum += log2(clamp(l, 0.002, 24.0)) * w; weight += w;
  } }
  let mean = sum / weight;
  let cut = F.camPrev.w == F.camPos.w;
  let want = clamp(exp2((KEY - mean) * 0.42), 0.62, mix(1.45, 1.05, F.mood.y));      /* by night the eye does not make day of it */
  let dt = clamp(F.camPos.w - F.camPrev.w, 0.0, 0.1);
  eye[1] = mean;
  eye[0] = select(mix(eye[0], want, 1.0 - exp(-dt * 1.4)), want, cut || eye[0] <= 0.0);
}`;

  /* ---------- the camera ---------- */
  const FILM = QUAD + W.MATH + `
@group(0) @binding(0) var t: texture_2d<f32>;
@group(0) @binding(1) var tBloom: texture_2d<f32>;
@group(0) @binding(2) var s: sampler;
struct U { a: vec4f, b: vec4f, c: vec4f, d: vec4f }   /* exposure, bloom, sharpen, night | white, indoor | frame, gold, -, - | toe, contrast, colour, - */
@group(0) @binding(3) var<uniform> u: U;
@group(0) @binding(4) var<storage, read> eye: array<f32, 4>;
/* The film curve of a camera (Uchimura's): a true toe, so what the sun does not reach goes properly dark, a straight
   middle, and a long soft shoulder. Each colour goes through it by itself, which keeps a blue sky blue */
fn curve(x: vec3f, toe: f32, a: f32) -> vec3f {
  let P = 1.0; let m = 0.20; let l = 0.34;
  let l0 = (P - m) * l / a; let S0 = m + l0; let S1 = m + a * l0; let C2 = a * P / (P - S1);
  let w0 = vec3f(1.0) - smoothstep(vec3f(0.0), vec3f(m), x);
  let w2 = step(vec3f(S0), x);
  let T = m * pow(max(x, vec3f(0.0)) / m, vec3f(toe));
  let S = vec3f(P) - (P - S1) * exp(-C2 / P * (x - vec3f(S0)));
  let L = vec3f(m) + a * (x - vec3f(m));
  return T * w0 + L * (vec3f(1.0) - w0 - w2) + S * w2;
}
fn camera(c: vec3f, look: vec4f) -> vec3f {
  let y = dot(c, vec3f(0.2126, 0.7152, 0.0722));
  return curve(max(vec3f(y) + (c - vec3f(y)) * look.z, vec3f(0.0)), look.x, look.y);
}
fn srgb(c: vec3f) -> vec3f { return select(1.055 * pow(c, vec3f(1.0 / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308)); }
@fragment fn fs(v: V) -> @location(0) vec4f {
  let size = vec2f(textureDimensions(t));
  let p = vec2i(v.uv * size);
  let mid = textureLoad(t, p, 0).rgb;
  let n = textureLoad(t, p + vec2i(0, -1), 0).rgb; let so = textureLoad(t, p + vec2i(0, 1), 0).rgb;
  let w = textureLoad(t, p + vec2i(-1, 0), 0).rgb; let e = textureLoad(t, p + vec2i(1, 0), 0).rgb;
  /* contrast-adaptive sharpening: more where the neighbourhood is calm */
  let lmin = min(luma(mid), min(min(luma(n), luma(so)), min(luma(w), luma(e))));
  let lmax = max(luma(mid), max(max(luma(n), luma(so)), max(luma(w), luma(e))));
  let amt = sqrt(sat(min(lmin, 2.0 - lmax) / max(lmax, 1e-4))) * u.a.z;
  var c = max((mid - (n + so + w + e) * 0.25 * amt) / (1.0 - amt), vec3f(0.0));
  let bloom = textureSampleLevel(tBloom, s, v.uv, 0.0).rgb;
  c = mix(c, bloom, u.a.y);
  c *= u.a.x * u.b.rgb * eye[0];
  /* by night the eye sees little colour */
  c = mix(c, vec3f(luma(c)) * vec3f(0.82, 0.93, 1.16), u.a.w * 0.45);
  var o = camera(c, u.d);
  let q = v.uv - 0.5; o *= 1.0 - dot(q, q) * 0.16;
  var out = srgb(sat3(o));
  let g = fract(52.9829189 * fract(dot(vec2f(p) + u.c.x * 5.588238, vec2f(0.06711056, 0.00583715))));
  out += (g - 0.5) / 255.0;
  return vec4f(out, 1.0);
}`;

  SK.createPostPart = (engine) => {
    const device = G.device;
    const CS = GPUShaderStage.COMPUTE;
    const tex = (binding, sampleType = 'float') => ({ binding, visibility: CS, texture: { sampleType } });
    const taaLayout = G.layout([tex(0), tex(1), tex(2), tex(3, 'depth'), tex(4), { binding: 5, visibility: CS, storageTexture: { format: 'rgba16float', access: 'write-only' } }]);
    const taaPipe = G.compute({ label: 'taa', layout: G.pipelineLayout([engine.frameLayout, taaLayout]), compute: { module: G.module(TAA, 'taa'), entryPoint: 'main' } });
    const down = G.module(DOWN, 'bloom down'), up = G.module(UP, 'bloom up'), film = G.module(FILM, 'film');
    const quad = (label, module, format, blend, constants) => G.render({ label, layout: 'auto', vertex: { module, entryPoint: 'vs' }, fragment: { module, entryPoint: 'fs', targets: [{ format, blend }], constants } });
    const downFirst = quad('bloom first', down, 'rgba16float', undefined, { first: 1 });
    const downPipe = quad('bloom down', down, 'rgba16float');
    const upPipe = quad('bloom up', up, 'rgba16float', { color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'zero', dstFactor: 'one' } });
    const filmPipe = quad('film', film, G.format);
    const meterLayout = G.layout([tex(0), { binding: 1, visibility: CS, buffer: { type: 'storage' } }]);
    const meterPipe = G.compute({ label: 'meter', layout: G.pipelineLayout([engine.frameLayout, meterLayout]), compute: { module: G.module(METER, 'meter'), entryPoint: 'main', constants: { KEY: SK.LOOK.key } } });
    const eyeBuf = G.buffer(16, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC, 'eye');
    engine.eyeBuf = eyeBuf;
    const uData = new Float32Array(16), uBuf = G.uniform(64, 'film');
    let hist = null, bloomTex = null, LEVELS = 6, groups = null, which = 0;

    const part = {
      name: 'post',
      resize(T) {
        if (hist) { hist[0].destroy(); hist[1].destroy(); bloomTex.destroy(); }
        const mk = () => G.texture({ width: T.w, height: T.h, format: 'rgba16float', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_SRC, label: 'history' });
        hist = [mk(), mk()];
        LEVELS = Math.min(6, G.mipCount(T.w >> 1, T.h >> 1));
        bloomTex = G.texture({ width: Math.max(1, T.w >> 1), height: Math.max(1, T.h >> 1), format: 'rgba16float', mips: LEVELS, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT, label: 'bloom' });
        groups = null;
      },
      build(T) {
        const taa = [0, 1].map((i) => device.createBindGroup({ layout: taaLayout, entries: [
          { binding: 0, resource: T.hdr.createView() }, { binding: 1, resource: hist[1 - i].createView() }, { binding: 2, resource: T.gV.createView() },
          { binding: 3, resource: T.depth.createView() }, { binding: 4, resource: T.gB.createView() }, { binding: 5, resource: hist[i].createView() }] }));
        const level = (l) => bloomTex.createView({ baseMipLevel: l, mipLevelCount: 1 });
        const pair = (pipe, view) => G.group(pipe, 0, [view, G.sampler.clamp]);
        const first = [0, 1].map((i) => pair(downFirst, hist[i].createView()));
        const downs = [], ups = [];
        for (let l = 1; l < LEVELS; l++) downs.push(pair(downPipe, level(l - 1)));
        for (let l = LEVELS - 2; l >= 0; l--) ups.push(pair(upPipe, level(l + 1)));
        const films = [0, 1].map((i) => G.group(filmPipe, 0, [hist[i].createView(), bloomTex.createView({ baseMipLevel: 0, mipLevelCount: 1 }), G.sampler.clamp, { buffer: uBuf }, { buffer: eyeBuf }]));
        const meters = [0, 1].map((i) => device.createBindGroup({ layout: meterLayout, entries: [{ binding: 0, resource: hist[i].createView() }, { binding: 1, resource: { buffer: eyeBuf } }] }));
        groups = { meters, taa, first, downs, ups, films, levels: Array.from({ length: LEVELS }, (_, l) => level(l)) };
      },
      encode(enc, view, T) {
        if (!groups) this.build(T);
        which ^= 1;
        const f = view.frame, s = f.sky;
        const K = SK.LOOK;
        /* the hours' own openings were set for another camera: the wide ones are drawn in */
        const open = f.exposure > 0.9 ? 0.9 + (f.exposure - 0.9) * 0.6 : f.exposure;
        uData.set([open * K.exposure * (1 + K.night * (s.stars || 0) * (1 - (SK.indoor ? SK.indoor.k : 0))), f.bloom * 0.45, 0.16, s.stars || 0], 0);
        uData.set([K.toe, K.contrast, K.colour, 0], 12);
        const white = s.white || [1, 1, 1];
        uData.set([white[0], white[1], white[2], SK.indoor ? SK.indoor.k : 0], 4);
        uData.set([view.tick % 64, s.gold || 0, 0, 0], 8);
        G.write(uBuf, uData);
        const c = enc.beginComputePass({ ...engine.timer.at('taa') });
        c.setPipeline(taaPipe.p); c.setBindGroup(0, engine.frameGroup); c.setBindGroup(1, groups.taa[which]);
        c.dispatchWorkgroups(Math.ceil(T.w / 8), Math.ceil(T.h / 8));
        c.setPipeline(meterPipe.p); c.setBindGroup(0, engine.frameGroup); c.setBindGroup(1, groups.meters[which]); c.dispatchWorkgroups(1); c.end();
        const draw = (viewOut, pipe, group, load) => { const p = enc.beginRenderPass({ colorAttachments: [{ view: viewOut, loadOp: load ? 'load' : 'clear', storeOp: 'store' }] }); p.setPipeline(pipe.p); p.setBindGroup(0, group); p.draw(3); p.end(); };
        draw(groups.levels[0], downFirst, groups.first[which]);
        for (let l = 1; l < LEVELS; l++) draw(groups.levels[l], downPipe, groups.downs[l - 1]);
        for (let l = LEVELS - 2, i = 0; l >= 0; l--, i++) draw(groups.levels[l], upPipe, groups.ups[i], true);
      },
      present(enc, canvasView) {
        const p = enc.beginRenderPass({ colorAttachments: [{ view: canvasView, loadOp: 'clear', storeOp: 'store' }], ...engine.timer.at('film') });
        p.setPipeline(filmPipe.p); p.setBindGroup(0, groups.films[which]); p.draw(3); p.end();
      },
      get picture() { return hist ? hist[which] : null; },
    };
    return part;
  };
})();
