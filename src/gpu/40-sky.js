/* The sky: a photograph of a real one (Poly Haven, CC0), turned and bent so that its sun stands where
   ours does, and graded as the hour asks; stars and a moon by night. The same function gives the
   picture behind the hills and, gathered into nine numbers, the light the sky lays on everything. */
(() => {
  'use strict';
  const SK = window.SK;
  const G = SK.gpu, W = G.wgsl;

  W.SKY = `
struct SkyFacts {
  at: vec4f, bt: vec4f, gain: vec4f, gainB: vec4f, show: vec4f, showB: vec4f,
  sun: vec4f, went: vec4f, moon: vec4f, mood: vec4f, sunColor: vec4f, ground: vec4f, look: vec4f,
}
@group(1) @binding(0) var<uniform> S: SkyFacts;
@group(1) @binding(1) var tPhoto: texture_2d<f32>;
@group(1) @binding(2) var tPhotoB: texture_2d<f32>;
@group(1) @binding(3) var sPhoto: sampler;

fn photoAt(t: texture_2d<f32>, at: vec4f, d: vec3f) -> vec3f {
  let el = pow(asin(clamp(d.y, 0.0, 1.0)) / 1.5707963, at.w); let az = (atan2(d.z, d.x) - at.z) / TAU + at.y;
  let e = min(textureSampleLevel(t, sPhoto, vec2f(az, pow(el, 0.625)), 0.0).rgb, vec3f(0.975));
  return min(e * 0.6 / (1.004 - e), vec3f(40.0));
}
/* more clouds on a summer's day: whole clouds of the same photograph, each set once more into the empty blue */
fn photoOf(t: texture_2d<f32>, at: vec4f, d: vec3f) -> vec3f {
  var c = photoAt(t, at, d);
  if (at.x > 1.5) {
    var to_ = array<vec4f, 5>(vec4f(0.08250, 0.26231, 1.3, -1.0), vec4f(0.45250, 0.42327, 1.7, 1.0), vec4f(0.82, 0.2325, 1.15, -1.0), vec4f(0.9675, 0.32192, 1.25, -1.0), vec4f(0.505, 0.22654, 0.75, -1.0));
    var of_ = array<vec4f, 5>(vec4f(0.224, 0.17646, 0.061, 0.08585), vec4f(0.401, 0.16096, 0.052, 0.09062), vec4f(0.83, 0.09777, 0.073, 0.06677), vec4f(0.401, 0.16096, 0.052, 0.09062), vec4f(0.224, 0.17646, 0.061, 0.08585));
    let az = (atan2(d.z, d.x) - at.z) / TAU + at.y; let up = asin(clamp(d.y, 0.0, 1.0)) / 1.5707963; var free = smoothstep3(0.06, 0.24, (c.b - c.r) / max(c.b, 1e-3));
    for (var i = 0; i < 5; i++) {
      let o = vec2f(fract(az - to_[i].x + 0.5) - 0.5, up - to_[i].y) / to_[i].z; var n = abs(o) / of_[i].zw; if (max(n.x, n.y) > 1.0) { continue; }
      n *= n; let inside = 1.0 - smoothstep3(0.72, 1.0, sqrt(sqrt(dot(n * n, vec2f(1.0))))); let p = vec2f(of_[i].x + to_[i].w * o.x, pow(pow(clamp(of_[i].y + o.y, 0.0, 1.0), at.w), 0.625));
      var q = textureSampleLevel(t, sPhoto, p, 0.0).rgb; q = q * 0.6 / (1.004 - q);
      let k = (1.0 - smoothstep3(0.14, 0.50, (q.b - q.r) / max(q.b, 1e-3))) * inside * free; c = mix(c, q, k); free *= 1.0 - k;
    }
  }
  return c;
}
/* the light the sky gives: the photograph as it was, and under the horizon the land's own glow */
fn skyLight(d: vec3f) -> vec3f {
  let up = vec3f(d.x, max(d.y, 0.0), d.z);
  var c = photoOf(tPhoto, S.at, up) * S.gain.rgb;
  if (S.sun.w > 0.0) { c = mix(c, photoOf(tPhotoB, S.bt, up) * S.gainB.rgb, S.sun.w); }
  if (S.went.w > 0.0) { c = mix(c, vec3f(luma(c)) * vec3f(1.0, 1.02, 1.08), S.went.w * 0.85); }
  c = min(c, vec3f(12.0));      /* the sun itself is the direct light, not the sky's */
  if (d.y < 0.0) { c = mix(c, S.ground.rgb, smoothstep3(0.0, 0.18, -d.y)); }
  return c * S.sunColor.w;
}
fn stars(dir: vec3f) -> f32 {
  let c = cos(S.mood.w * 0.001); let s = sin(S.mood.w * 0.001); let k = vec3f(0.0, 0.753, -0.658); let d = dir * c + cross(k, dir) * s + k * dot(k, dir) * (1.0 - c);
  var sum = 0.0;
  for (var l = 0; l < 2; l++) {
    let n = select(96.0, 42.0, l == 0); let q = d * n; let i = floor(q);
    if (hash31(i + f32(l) * 17.0) > select(0.955, 0.93, l == 0)) {
      let o = vec3f(hash31(i + 3.1), hash31(i + 7.7), hash31(i + 11.3)) * 0.7 + 0.15; let r = length(q - i - o);
      sum += smoothstep3(0.16, 0.02, r) * (0.25 + 2.0 * pow(hash31(i + 19.0), 6.0));
    }
  }
  return sum;
}
/* the sky as the eye sees it */
fn skySeen(d: vec3f) -> vec3f {
  let up = vec3f(d.x, max(d.y, 0.0), d.z);
  var raw = photoOf(tPhoto, S.at, up); var show = S.show.rgb;
  if (S.sun.w > 0.0) { raw = mix(raw, photoOf(tPhotoB, S.bt, up), S.sun.w); show = mix(show, S.showB.rgb, S.sun.w); }
  let white = 1.0 - smoothstep3(0.20, 0.50, (raw.b - raw.r) / max(raw.b, 1e-3));
  var col = raw * mix(show, dot(show, vec3f(0.25, 0.6, 0.15)) * vec3f(1.08, 1.03, 0.93), white * 0.85);
  let low = 1.0 - smoothstep3(0.05, 0.75, d.y);
  let blue = smoothstep3(0.0, 0.55, (col.b - col.r) / max(col.b, 1e-3)) * (1.0 - white);
  col *= 1.55 - 0.45 * low;
  var lum = dot(col, vec3f(0.25, 0.6, 0.15));
  col = mix(col, lum * vec3f(0.78, 1.02, 1.32), blue * (0.45 + 0.2 * low));
  lum = dot(col, vec3f(0.25, 0.6, 0.15));
  col = mix(col, max(lum * 1.2, 0.30) * vec3f(0.87, 1.0, 1.16), blue * (0.40 * exp(-max(d.y, 0.0) * 8.0) + 0.06));
  /* a cloud in the sun is the brightest thing in the sky */
  let s = sat((log2(max(dot(raw, vec3f(0.25, 0.6, 0.15)), 1e-3)) + 0.25) / 2.25);
  let cl = max(dot(col, vec3f(0.25, 0.6, 0.15)) * 0.96, 1.25 * mix(0.24, 0.66, s * (0.55 + 0.45 * s)));
  col = mix(col, cl * mix(vec3f(0.90, 0.985, 1.10), vec3f(1.035, 1.0, 0.955), smoothstep3(0.15, 0.85, s)), white * 0.7);
  var cloud = white;
  let mu = max(dot(d, S.sun.xyz), 0.0);
  if (S.went.w > 0.0) {
    let u = d.xz / (max(d.y, 0.0) + 0.16) * 0.85 + S.mood.w * vec2f(0.006, 0.0035);
    let a = fbm2(u * 1.1 * 3.0); let b = fbm2(u * 2.7 * 3.0 + a * 1.6);
    let thick = smoothstep3(0.30, 0.72, a * 0.62 + b * 0.38); let lum2 = dot(S.show.rgb, vec3f(0.2126, 0.7152, 0.0722)) * 1.25;
    let o = lum2 * mix(vec3f(1.02, 1.04, 1.06) * 1.18, vec3f(0.60, 0.65, 0.72), thick) * (1.0 + 0.35 * pow(mu, 6.0));
    let k = smoothstep3(0.0, 1.0, sat(S.went.w * 1.7 - (1.0 - thick) * 0.7)); col = mix(col, o, k); cloud = mix(cloud, 1.0, k);
  }
  let toward = sat(0.5 + 0.5 * dot(normalize(d.xz + 1e-5), normalize(S.went.xz + 1e-5)));
  if (S.mood.x > 0.0) {      /* golden hour */
    let l = dot(col, vec3f(0.2126, 0.7152, 0.0722)); let lowk = exp(-max(d.y, 0.0) * 4.2);
    let w = sat(lowk * (0.30 + 0.70 * toward * toward) + 0.40 * pow(toward, 5.0) * exp(-max(d.y, 0.0) * 2.6));
    let clear = mix(vec3f(0.76, 0.98, 1.30), mix(vec3f(1.30, 0.98, 0.70), vec3f(1.50, 0.97, 0.26), toward * toward), w);
    col = mix(col, l * mix(clear, mix(vec3f(1.18, 0.95, 0.90), vec3f(1.40, 0.99, 0.44), toward * toward), 0.75 * cloud), 0.88 * S.mood.x);
    col += S.mood.x * S.sunColor.rgb * (0.012 * pow(mu, 7.0) + 0.050 * pow(mu, 48.0) + 0.25 * pow(mu, 700.0)) * (1.0 - 0.5 * cloud);
  }
  if (S.mood.y > 0.0) {      /* dusk */
    let up_ = max(d.y, 0.0); let l = dot(col, vec3f(0.2126, 0.7152, 0.0722)); col = mix(col, l * vec3f(0.90, 0.98, 1.16), 0.55 * S.mood.y);
    let band = exp(-up_ * 9.0) * pow(toward, 3.0); let over = exp(-up_ * 3.2) * pow(toward, 1.5);
    col += S.mood.y * S.mood.z * (band * vec3f(1.0, 0.44, 0.16) * 1.15 + over * vec3f(0.62, 0.50, 0.42) * 0.42);
  }
  col += S.sunColor.rgb * pow(mu, 1400.0) * 0.9 * (1.0 - cloud);
  if (S.moon.w > 0.0) {      /* night */
    let l = dot(col, vec3f(0.2126, 0.7152, 0.0722)); let up_ = max(d.y, 0.0); let m = dot(d, S.moon.xyz); let far = acos(clamp(m, -1.0, 1.0)); let moonUp = step(0.0, S.moon.y);
    let base = mix(vec3f(0.0060, 0.0072, 0.0094), vec3f(0.0026, 0.0036, 0.0058), smoothstep3(0.0, 0.7, up_)) * vec3f(1.5, 1.8, 2.4);      /* a moonlit sky is deep blue, not black */
    let heap = vec3f(0.0080, 0.0089, 0.0104) * (0.35 + 0.65 * smoothstep3(0.0, 0.012, l)) * (1.0 + 2.6 * exp(-far * 4.0) * moonUp);
    var n = mix(base, heap, smoothstep3(0.15, 0.9, cloud) * 0.75) + moonUp * vec3f(0.0105, 0.0112, 0.0122) * exp(-far * 5.5);
    n += vec3f(stars(d) * 0.24 * (1.0 - smoothstep3(0.25, 0.7, cloud)) * smoothstep3(0.02, 0.28, up_));
    let disc = 1.0 - smoothstep3(0.0078, 0.0086, far);
    if (disc > 0.0 && moonUp > 0.0) { let spots = 0.8 + 0.2 * vn3(d * 900.0) + 0.1 * vn3(d * 2100.0); n = mix(n, vec3f(0.55, 0.56, 0.54) * spots, disc); }
    col = mix(col, n, S.moon.w);
  }
  if (d.y < 0.0) { col = mix(col, S.ground.rgb * 1.3, smoothstep3(0.0, 0.25, -d.y)); }
  /* as a camera set for the land takes it: the blue deeper overhead, clouds still white */
  let y = dot(col, vec3f(0.2126, 0.7152, 0.0722));
  return max(mix(vec3f(y), col, mix(1.0, S.look.y, 1.0 - cloud)) * S.look.x * mix(1.0, 1.55, cloud * smoothstep3(0.2, 0.7, y)), vec3f(0.0));
}
`;

  /* nine numbers of the light all round (spherical harmonics), gathered by the card itself */
  const SH = W.GROUP0 + W.MATH + W.NOISE + W.SKY + `
@group(2) @binding(0) var<storage, read_write> sh: array<vec4f, 9>;
var<workgroup> part: array<array<vec4f, 9>, 64>;
@compute @workgroup_size(64) fn main(@builtin(local_invocation_index) li: u32) {
  var sum: array<vec4f, 9>;
  for (var k = 0u; k < 9u; k++) { sum[k] = vec4f(0.0); }
  let N = 64u * 48u;
  for (var i = 0u; i < 48u; i++) {
    let n = f32(li + i * 64u) + 0.5; let y = 1.0 - 2.0 * n / f32(N); let r = sqrt(1.0 - y * y); let phi = n * 2.39996323;
    let d = vec3f(cos(phi) * r, y, sin(phi) * r);
    let L = skyLight(d);
    let b = array<f32, 9>(1.0, d.y, d.z, d.x, d.x * d.y, d.y * d.z, 3.0 * d.z * d.z - 1.0, d.x * d.z, d.x * d.x - d.y * d.y);
    for (var k = 0u; k < 9u; k++) { sum[k] += vec4f(L * b[k], 0.0); }
  }
  part[li] = sum;
  workgroupBarrier();
  if (li == 0u) {
    let a = array<f32, 9>(1.0, 0.6666667, 0.6666667, 0.6666667, 0.25, 0.25, 0.25, 0.25, 0.25);
    let K = array<f32, 9>(0.282095, 0.488603, 0.488603, 0.488603, 1.092548, 1.092548, 0.315392, 1.092548, 0.546274);
    for (var k = 0u; k < 9u; k++) {
      var t = vec3f(0.0);
      for (var j = 0u; j < 64u; j++) { t += part[j][k].rgb; }
      sh[k] = vec4f(t * (4.0 * PI / f32(N)) * K[k] * K[k] * a[k], 0.0);
    }
  }
}`;

  W.SH_EVAL = `
fn skyIrradiance(n: vec3f) -> vec3f {
  return max(sh[0].rgb + sh[1].rgb * n.y + sh[2].rgb * n.z + sh[3].rgb * n.x + sh[4].rgb * n.x * n.y + sh[5].rgb * n.y * n.z
    + sh[6].rgb * (3.0 * n.z * n.z - 1.0) + sh[7].rgb * n.x * n.z + sh[8].rgb * (n.x * n.x - n.y * n.y), vec3f(0.0));
}`;

  SK.createSkyPart = (engine) => {
    const device = G.device;
    const data = new Float32Array(52), buf = G.uniform(208, 'sky facts');
    const shBuf = G.buffer(144, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC, 'sky light');
    const VF = GPUShaderStage.FRAGMENT | GPUShaderStage.COMPUTE | GPUShaderStage.VERTEX;
    const layout = G.layout([
      { binding: 0, visibility: VF, buffer: { type: 'uniform' } },
      { binding: 1, visibility: VF, texture: {} },
      { binding: 2, visibility: VF, texture: {} },
      { binding: 3, visibility: VF, sampler: {} },
    ], 'sky');
    const shLayout = G.layout([{ binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } }]);
    const pipe = G.compute({ label: 'sky light', layout: G.pipelineLayout([engine.frameLayout, layout, shLayout]), compute: { module: G.module(SH, 'sky light'), entryPoint: 'main' } });
    const shGroup = device.createBindGroup({ layout: shLayout, entries: [{ binding: 0, resource: { buffer: shBuf } }] });
    const black = G.texture({ width: 1, height: 1 });
    /* The photographs are packed very small, their colour most of all, and near white the decoding stretches every step:
       bright clouds came apart into squares. Once, on arrival, each is cleaned: its light smoothed where it is flat,
       its colour carried over from where the light is alike. */
    const CLEAN = `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var dst: texture_storage_2d<rgba8unorm, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = vec2i(textureDimensions(src)); let p = vec2i(id.xy);
  if (p.x >= size.x || p.y >= size.y) { return; }
  let weigh = vec3f(0.299, 0.587, 0.114);
  let y = dot(textureLoad(src, p, 0).rgb, weigh);
  let reach = 0.010 + 0.040 * smoothstep(0.62, 0.95, y);      /* the brighter, the further the decoding stretches */
  var lightSum = 0.0; var lightW = 0.0;
  for (var j = -3; j <= 3; j++) { for (var i = -3; i <= 3; i++) {
    let s = dot(textureLoad(src, vec2i((p.x + i + size.x) % size.x, clamp(p.y + j, 0, size.y - 1)), 0).rgb, weigh);
    let d = (s - y) / reach; let w = exp(-f32(i * i + j * j) / 8.0 - d * d);
    lightSum += s * w; lightW += w;
  } }
  var hue = vec3f(0.0); var hueW = 0.0;
  for (var j = -4; j <= 4; j++) { for (var i = -4; i <= 4; i++) {
    let s = textureLoad(src, vec2i((p.x + i * 3 + size.x) % size.x, clamp(p.y + j * 3, 0, size.y - 1)), 0).rgb;
    let sy = dot(s, weigh); let d = (sy - y) / 0.09; let w = exp(-f32(i * i + j * j) / 12.0 - d * d) + 1e-5;
    hue += (s - vec3f(sy)) * w; hueW += w;
  } }
  textureStore(dst, p, vec4f(clamp(vec3f(lightSum / lightW) + hue / hueW, vec3f(0.0), vec3f(1.0)), 1.0));
}`;
    const cleanPipe = G.cs(CLEAN, 'sky clean');
    const pictures = new Map(), coming = new Map();
    let group = null, key = '', dirty = true, current = null;
    const listOf = (s) => s.photos || (s.photo ? [{ name: s.name, sun: s.photo.sun, gain: s.photo.gain, show: s.photo.show }] : []);
    const placed = (q, s) => { const d = s.towards || s.sunDir; return [q.name === 'day' ? 2 : 1, q.sun[0], Math.atan2(d[2], d[0]), Math.max(0.42, Math.min(1.5, Math.log(q.sun[1] / 90) / Math.log(Math.min(0.97, Math.asin(Math.max(0.03, d[1])) / 1.5707963))))]; };
    const rebind = (s) => {
      const L = listOf(s), a = L[0] && pictures.get(L[0].name), b = L[1] && pictures.get(L[1].name);
      group = device.createBindGroup({ layout, entries: [{ binding: 0, resource: { buffer: buf } }, { binding: 1, resource: (a || b || black).createView() }, { binding: 2, resource: (b || a || black).createView() }, { binding: 3, resource: G.sampler.mirrorU }] });
    };
    const fetchPhoto = async (name) => {
      const r = await fetch('assets/sky_' + name + '.webp');
      if (!r.ok) throw new Error('sky ' + name + ' ' + r.status);
      const map = await createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
      const t = G.texture({ width: map.width, height: map.height, render: true });
      G.picture(t, map); map.close();
      await G.ready();
      const clean = G.texture({ width: t.width, height: t.height, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING, label: 'sky ' + name });
      const enc = device.createCommandEncoder(), pass = enc.beginComputePass();
      pass.setPipeline(cleanPipe.p); pass.setBindGroup(0, G.group(cleanPipe, 0, [t.createView(), clean.createView()]));
      pass.dispatchWorkgroups(Math.ceil(t.width / 8), Math.ceil(t.height / 8)); pass.end();
      device.queue.submit([enc.finish()]); t.destroy();
      pictures.set(name, clean);
    };
    const sky = {
      layout, buf: shBuf, get group() { return group; },
      async load(s) {
        for (const q of listOf(s)) {
          if (pictures.has(q.name)) continue;
          if (!coming.has(q.name)) coming.set(q.name, fetchPhoto(q.name).catch((e) => console.warn(String(e))).finally(() => coming.delete(q.name)));
          await coming.get(q.name);
        }
        dirty = true;
      },
      paint(s) { current = s; dirty = true; },
      /* the facts of this picture's sky */
      prepare(view) {
        const s = view.frame.sky; current = s;
        const L = listOf(s), a = L[0], b = L[1] && pictures.get(L[1].name) ? L[1] : null, one = [1, 1, 1];
        const keep = (s.keep || 1);
        data.set(a ? placed(a, s) : [0, 0, 0, 1], 0); data.set(b ? placed(b, s) : [0, 0, 0, 1], 4);
        data.set([...(a ? a.gain : one), 0], 8); data.set([...(b ? b.gain : a ? a.gain : one), 0], 12);
        data.set([...(a ? a.show : one).map((v) => v * keep), 0], 16); data.set([...(b ? b.show : a ? a.show : one).map((v) => v * keep), 0], 20);
        data.set([...s.sunDir, b ? s.photoMix || 0 : 0], 24);
        data.set([...(s.towards || s.sunDir), s.over || 0], 28);
        data.set([...(s.moonDir || [0, -1, 0]), s.stars || 0], 32);
        data.set([s.gold || 0, (s.dusk || 0) * (1 - 0.8 * (s.over || 0)), a ? 0.95 * a.show[1] : 0, (view.frame.time || 0)], 36);
        data.set([...s.sunColor, (s.skyK || 1) * (s.fill || 1) * SK.LOOK.fill], 40);
        const dawn = s.hours ? s.hours.morning || 0 : s.name === 'morning' ? 1 : 0;
        data.set([SK.LOOK.sky * (1 + 0.75 * dawn), SK.LOOK.skyColour, 0, 0], 48);
        const g = s.ground.map((v, i) => v * s.sunColor[i] * Math.max(0.2, s.sunDir[1]) * 0.22);
        data.set([...g, s.haze || 0], 44);
        G.write(buf, data);
        const k = [L.map((q) => q.name + (pictures.has(q.name) ? 1 : 0)).join(), s.sunDir.map((v) => v.toFixed(3)).join(), (s.sunColor[0]).toFixed(2), (s.over || 0).toFixed(2), (s.photoMix || 0).toFixed(2), data[43].toFixed(3)].join('|');
        if (k !== key) { key = k; dirty = true; rebind(s); }
        if (!group) rebind(s);
      },
      compute(pass, view) {
        if (!dirty) return;
        dirty = false;
        pass.setPipeline(pipe.p); pass.setBindGroup(0, engine.frameGroup); pass.setBindGroup(1, group); pass.setBindGroup(2, shGroup);
        pass.dispatchWorkgroups(1);
      },
    };
    return sky;
  };
})();
