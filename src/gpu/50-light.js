/* Light. Corners first (ambient occlusion at half size), then the air (mist and shafts in a coarse
   lattice before the eye), then once for every point of the screen: the sun through its maps, the
   sky by how much of it a place sees, lamps and fires, and the air between. */
(() => {
  'use strict';
  const SK = window.SK;
  const G = SK.gpu, W = G.wgsl;
  const FOG = [160, 90, 64], FOG_FAR = 320;

  /* ---------- corners ---------- */
  const AO = W.GROUP0 + W.MATH + W.UNPROJECT + `
@group(1) @binding(0) var tDepth: texture_depth_2d;
@group(1) @binding(1) var tB: texture_2d<f32>;
@group(1) @binding(2) var outAO: texture_storage_2d<rg32float, write>;
fn viewPos(p: vec2i) -> vec3f {
  let d = textureLoad(tDepth, p, 0);
  let uv = (vec2f(p) + 0.5) * F.res.zw;
  let z = F.camDir.w / max(d, 1e-7);
  let ndc = vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
  return vec3f((ndc.x + F.proj[2].x) / F.proj[0].x * z, (ndc.y + F.proj[2].y) / F.proj[1].y * z, -z);
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let p = vec2i(id.xy) * 2 + vec2i(i32(F.jitter.z) & 1, (i32(F.jitter.z) >> 1) & 1);
  let size = vec2i(F.res.xy);
  let q = min(p, size - 1);
  let d = textureLoad(tDepth, q, 0);
  if (d <= 0.0) { textureStore(outAO, vec2i(id.xy), vec4f(1.0, 1e6, 0.0, 0.0)); return; }
  let P = viewPos(q);
  let nw = octDecode(textureLoad(tB, q, 0).xy);
  let N = normalize((F.view * vec4f(nw, 0.0)).xyz);
  let dist = -P.z;
  let radius = 0.9;
  let pixels = min(radius * F.proj[1].y * F.res.y * 0.5 / dist, 160.0);
  if (pixels < 2.0) { textureStore(outAO, vec2i(id.xy), vec4f(1.0, dist, 0.0, 0.0)); return; }
  let turn = ign(vec2f(id.xy), F.jitter.z) * TAU;
  var occ = 0.0;
  let n = 10;
  for (var i = 0; i < n; i++) {
    let k = (f32(i) + 0.5) / f32(n);
    let a = f32(i) * 2.39996323 + turn;
    let o = vec2i(vec2f(cos(a), sin(a)) * pixels * k * k + vec2f(cos(a), sin(a)) * 1.5);
    let s = clamp(q + o, vec2i(0), size - 1);
    let v = viewPos(s) - P;
    let l = length(v);
    let cosine = dot(N, v) / (l + 1e-4);
    occ += max(cosine - 0.12, 0.0) * sat(1.0 - l * l / (radius * radius * 2.5));
  }
  let ao = sat(1.0 - occ / f32(n) * 2.6);
  textureStore(outAO, vec2i(id.xy), vec4f(ao, dist, 0.0, 0.0));
}`;

  /* ---------- where the sun gets to ---------- */
  W.SHADOW = `
fn sunVisible(P: vec3f, N: vec3f, spin: f32, taps: i32) -> f32 {
  var layer = -1; var uv = vec2f(0.0); var z = 0.0;
  for (var i = 0; i < 4; i++) {
    let q = F.cascade[i] * vec4f(P + N * F.texel[i] * 1.8 + F.sunDir.xyz * F.texel[i] * 0.6, 1.0);
    let edge = 0.985 - spin * 0.06;
    if (abs(q.x) < edge && abs(q.y) < edge && q.z < 1.0 && q.z > 0.0) { layer = i; uv = vec2f(q.x * 0.5 + 0.5, 0.5 - q.y * 0.5); z = q.z; break; }
  }
  if (layer < 0) { return 1.0; }
  let texel = 1.0 / ${2048}.0;
  /* the sun has a width: shade is soft in the measure of metres, not of map points */
  let soft = max(1.2, 0.035 / F.texel[layer]) * texel;
  let bias = 0.00012;
  var sum = 0.0;
  for (var k = 0; k < taps; k++) {
    let r = sqrt((f32(k) + 0.5) / f32(taps)); let a = f32(k) * 2.39996323 + spin * TAU;
    sum += textureSampleCompareLevel(tSun, sCompare, uv + vec2f(cos(a), sin(a)) * r * soft, layer, z - bias);
  }
  return sum / f32(taps);
}`;

  /* the sky-light volume (70-world) */
  W.VOLUME = `
fn skyVolume(P: vec3f) -> vec4f {
  if (F.volSize.w < 0.5) { return vec4f(1.0, 1.0, 0.0, 0.0); }
  let xz = (P.xz - F.vol.xy) / (F.volSize.xy * F.vol.z);
  if (xz.x <= 0.0 || xz.y <= 0.0 || xz.x >= 1.0 || xz.y >= 1.0) { return vec4f(1.0, 1.0, 0.0, 0.0); }
  let huv = xz * (F.volSize.xy - 1.0) / F.volSize.xy + 0.5 / F.volSize.xy;
  let g = textureSampleLevel(tGround, sClamp, huv, 0.0).r;
  let up = (P.y - g) / (F.volSize.z * F.vol.w);
  if (up >= 1.0) { return vec4f(1.0, 1.0, 0.0, 0.0); }
  return textureSampleLevel(tVol, sClamp, vec3f(xz.x, xz.y, max(up, 0.0) + 0.5 / F.volSize.z), 0.0);
}`;

  /* ---------- the air before the eye ---------- */
  const FOGBIND = `
@group(1) @binding(0) var tSun: texture_depth_2d_array;
@group(1) @binding(1) var sCompare: sampler_comparison;
@group(1) @binding(2) var tVol: texture_3d<f32>;
@group(1) @binding(3) var tGround: texture_2d<f32>;
@group(1) @binding(4) var<storage, read> sh: array<vec4f, 9>;
`;
  /* The mist of a valley morning: a bank that lies in the low ground with a torn top, and thin wisps that creep over
     the grass. It drifts with the wind. Beyond the lattice (FOG_FAR) its mean is summed along the ray (farMist). */
  const FOG_INJECT = W.GROUP0 + W.MATH + W.NOISE + W.UNPROJECT + FOGBIND + W.SH_EVAL + W.SHADOW + W.VOLUME + `
@group(2) @binding(0) var outScatter: texture_storage_3d<rgba16float, write>;
@group(2) @binding(1) var tPast: texture_3d<f32>;
fn mistAt(P: vec3f) -> f32 {
  if (F.fog.z <= 0.0) { return 0.0; }
  var floor_ = F.fog.y - 2.5;
  if (F.volSize.w > 0.5) {
    let xz = (P.xz - F.vol.xy) / (F.volSize.xy * F.vol.z);
    if (xz.x > 0.0 && xz.y > 0.0 && xz.x < 1.0 && xz.y < 1.0) { floor_ = textureSampleLevel(tGround, sClamp, xz * (F.volSize.xy - 1.0) / F.volSize.xy + 0.5 / F.volSize.xy, 0.0).r; }
  }
  let drift = vec3f(F.wind.x, 0.0, F.wind.y) * F.camPos.w * 0.7;
  let n = vn3((P - drift) * vec3f(0.032, 0.10, 0.032)) * 0.62 + vn3((P - drift * 1.6) * vec3f(0.12, 0.24, 0.12)) * 0.38;
  let top = F.fog.y + 6.0;
  let bank = smoothstep3(top + 4.0, top - 6.0, P.y + (n - 0.5) * 11.0) * smoothstep3(0.30, 0.68, n);
  let wisp = exp(-max(P.y - floor_, 0.0) * 0.55) * smoothstep3(0.50, 0.76, n);
  let about = 0.15 + 0.85 * smoothstep3(10.0, 70.0, distance(P.xz, F.camPos.xz));
  return F.fog.z * (bank * 1.5 + wisp * 1.3) * about;
}
@compute @workgroup_size(8, 8, 1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let jit = ign(vec2f(id.xy) + f32(id.z) * 7.0, F.jitter.z);
  let jit2 = ign(vec2f(id.yx) * 1.7 + f32(id.z) * 3.0, F.jitter.z + 11.0);
  let uv = (vec2f(id.xy) + vec2f(jit2, fract(jit2 * 7.31))) / vec2f(${FOG[0]}.0, ${FOG[1]}.0);
  let t = (f32(id.z) + jit) / ${FOG[2]}.0;
  let dist = t * t * ${FOG_FAR}.0;
  let ray = rayAt(uv);
  let P = F.camPos.xyz + ray * dist;
  let vol = skyVolume(P);
  var sigma = mistAt(P);
  /* under crowns the air holds pollen and damp: the shafts of sun show there */
  let wooded = sat(vol.b * 2.0 + (1.0 - vol.r) * 0.6);
  sigma += wooded * 0.0035 * F.fogColor.w * 0.07;
  var sun = 0.0;
  if (dist < 140.0) { sun = sunVisible(P, vec3f(0.0, 1.0, 0.0), jit, 1); } else { sun = vol.g; }
  let mu = dot(ray, F.sunDir.xyz);
  let g = 0.68;      /* damp air throws light on forward: shafts show toward the sun, and hardly at all across it */
  let phase = (1.0 - g * g) / (4.0 * PI * pow(1.0 + g * g - 2.0 * g * mu, 1.5));
  let ambient = skyIrradiance(vec3f(0.0, 1.0, 0.0)) * (0.06 + 0.94 * vol.r * vol.r);
  /* drops throw the light many times over, so a bank of mist is pale from every side, not only against the sun */
  let light = F.sunColor.rgb * (phase + 0.022) * sun * 0.8 + ambient * F.fogColor.rgb * 0.75;
  var now = vec4f(light * sigma, sigma);
  /* the lattice is coarse and each point of it asks once: the answers of the pictures before are carried along */
  if (F.camPrev.w != F.camPos.w) {
    let at = (vec2f(id.xy) + 0.5) / vec2f(${FOG[0]}.0, ${FOG[1]}.0);
    let tc = (f32(id.z) + 0.5) / ${FOG[2]}.0;
    let C = F.camPos.xyz + rayAt(at) * (tc * tc * ${FOG_FAR}.0);
    let h = F.prevViewProj * vec4f(C, 1.0);
    if (h.w > 0.0) {
      let was = vec3f(h.x / h.w * 0.5 + 0.5, 0.5 - h.y / h.w * 0.5, sqrt(distance(C, F.camPrev.xyz) / ${FOG_FAR}.0));
      if (all(was > vec3f(0.0)) && all(was < vec3f(1.0))) { now = mix(now, textureSampleLevel(tPast, sClamp, was, 0.0), 0.9); }
    }
  }
  textureStore(outScatter, id, now);
}`;

  /* the colour of the sky low over every bearing: what the air before far things is coloured by */
  const RING = W.GROUP0 + W.MATH + W.NOISE + W.SKY + `
@group(2) @binding(0) var<storage, read_write> ring: array<vec4f, 32>;
@compute @workgroup_size(32) fn main(@builtin(global_invocation_id) id: vec3u) {
  let az = (f32(id.x) + 0.5) / 32.0 * TAU - PI;
  var sum = vec3f(0.0);
  for (var j = 0; j < 3; j++) { for (var i = -2; i <= 2; i++) {
    let a = az + f32(i) * 0.11; let el = 0.04 + f32(j) * 0.07;
    sum += min(skySeen(normalize(vec3f(cos(a) * cos(el), sin(el), sin(a) * cos(el)))), vec3f(3.0));
  } }
  ring[id.x] = vec4f(sum / 15.0, 1.0);
}`;

  const FOG_INTEGRATE = `
@group(0) @binding(0) var tScatter: texture_3d<f32>;
@group(0) @binding(1) var outSum: texture_storage_3d<rgba16float, write>;
@compute @workgroup_size(8, 8, 1) fn main(@builtin(global_invocation_id) id: vec3u) {
  var sum = vec3f(0.0); var through = 1.0; var before = 0.0;
  for (var z = 0; z < ${FOG[2]}; z++) {
    let c = textureLoad(tScatter, vec3i(vec2i(id.xy), z), 0);
    let t = f32(z + 1) / ${FOG[2]}.0; let dist = t * t * ${FOG_FAR}.0; let ds = dist - before; before = dist;
    let sigma = max(c.a, 1e-6); let step = exp(-sigma * ds);
    sum += through * (c.rgb / sigma) * (1.0 - step);
    through *= step;
    textureStore(outSum, vec3i(vec2i(id.xy), z), vec4f(sum, through));
  }
}`;

  /* ---------- the light on every point ---------- */
  const LIGHT = W.GROUP0 + W.MATH + W.NOISE + W.BRDF + W.UNPROJECT + W.SKY.replace(/@group\(1\)/g, '@group(2)') + `
@group(1) @binding(0) var tA: texture_2d<f32>;
@group(1) @binding(1) var tB: texture_2d<f32>;
@group(1) @binding(2) var tC: texture_2d<f32>;
@group(1) @binding(3) var tDepth: texture_depth_2d;
@group(1) @binding(4) var tAO: texture_2d<f32>;
@group(1) @binding(5) var tSun: texture_depth_2d_array;
@group(1) @binding(6) var sCompare: sampler_comparison;
@group(1) @binding(7) var<storage, read> sh: array<vec4f, 9>;
@group(1) @binding(8) var tVol: texture_3d<f32>;
@group(1) @binding(9) var tGround: texture_2d<f32>;
@group(1) @binding(10) var tFog: texture_3d<f32>;
struct Lamp { p: vec4f, c: vec4f }
@group(1) @binding(11) var<storage, read> lamps: array<Lamp>;
@group(1) @binding(12) var<storage, read> ring: array<vec4f, 32>;
@group(3) @binding(0) var outHDR: texture_storage_2d<rgba16float, write>;
` + W.SH_EVAL + W.SHADOW + W.VOLUME + `
fn horizonAt(d: vec3f) -> vec3f {
  let u = (atan2(d.z, d.x) + PI) / TAU * 32.0 - 0.5; let i = i32(floor(u));
  return mix(ring[(i + 32) % 32].rgb, ring[(i + 33) % 32].rgb, u - floor(u));
}
/* The clear air between: what it takes from the light of a far thing and what it adds of its own, by the laws of
   the real air. Molecules take and give blue first (Rayleigh), so far ridges turn blue and then pale; haze takes all
   colours alike, lies low, and glows toward the sun. */
fn aerial(color: vec3f, dist: f32, V: vec3f) -> vec3f {
  let H = 700.0;
  let k = dist * V.y / H;
  var fac = 1.0; if (abs(k) > 1e-3) { fac = (1.0 - exp(-k)) / k; }
  let low = exp(-max(F.camPos.y - F.fog.y, 0.0) / H);
  let tauM = F.fog.x * low * fac * dist;
  let tauR = vec3f(5.8e-6, 13.5e-6, 33.1e-6) * 2.2 * dist;
  let tau = tauR + vec3f(tauM);
  /* the near air: the damp of a valley between wooded hills, which takes the edge off everything a few tens of metres
     away. It grows fastest at first and is nearly all there by some hundreds of metres; past that the clear air's own
     laws carry on. Under crowns it is dim, as the light in it is. */
  let near = F.fog.w * (1.0 - F.mood.x) * 0.30 * (1.0 - exp(-max(dist - 60.0, 0.0) / 320.0)) * low;
  let total = tau + vec3f(near);
  let T = exp(-total);
  let mu = dot(V, F.sunDir.xyz);
  let g = 0.72; let phase = (1.0 - g * g) / (4.0 * PI * pow(1.0 + g * g - 2.0 * g * mu, 1.5));
  let sky = horizonAt(V);
  /* the blue part of the air's own light is deeper than the pale rim of the sky it stands before */
  var pale = mix(vec3f(luma(sky)), sky, 0.62) * vec3f(0.92, 1.0, 1.12) + F.sunColor.rgb * phase * 0.010;
  pale = min(pale, vec3f(1.1));
  pale *= mix(0.22, 1.0, smoothstep3(0.12, 0.80, skyVolume(F.camPos.xyz + V * min(dist * 0.6, 110.0)).r));
  let A = (sky * vec3f(0.78, 0.92, 1.12) * tauR + (mix(vec3f(luma(sky)), sky, 0.7) + F.sunColor.rgb * phase * 0.035) * tauM + pale * near) / max(total, vec3f(1e-9));
  return color * T + A * (1.0 - T);
}
/* the valley mist past the lattice: how much of the ray lies under the mist's top */
fn farMist(color: vec3f, dist: f32, V: vec3f) -> vec3f {
  if (F.fog.z <= 0.0 || dist <= ${FOG_FAR}.0) { return color; }
  let top = F.fog.y + 4.0;
  var len = 0.0;
  if (abs(V.y) < 1e-4) { if (F.camPos.y < top) { len = dist - ${FOG_FAR}.0; } }
  else {
    let t = (top - F.camPos.y) / V.y;
    if (V.y > 0.0) { len = max(min(t, dist) - ${FOG_FAR}.0, 0.0); } else { len = max(dist - max(t, ${FOG_FAR}.0), 0.0); }
  }
  let through = exp(-F.fog.z * 0.45 * len);
  let mu = dot(V, F.sunDir.xyz);
  let g = 0.68; let phase = (1.0 - g * g) / (4.0 * PI * pow(1.0 + g * g - 2.0 * g * mu, 1.5));
  let pale = skyIrradiance(vec3f(0.0, 1.0, 0.0)) * F.fogColor.rgb * 0.75 + F.sunColor.rgb * (phase + 0.022) * 0.6;
  return color * through + pale * (1.0 - through);
}
fn aoAt(p: vec2i, dist: f32) -> f32 {
  let h = vec2i(textureDimensions(tAO));
  let q = clamp((p - 1) / 2, vec2i(0), h - 2);
  var sum = 0.0; var w = 0.0;
  for (var j = 0; j < 2; j++) { for (var i = 0; i < 2; i++) {
    let s = textureLoad(tAO, q + vec2i(i, j), 0);
    let k = exp(-abs(s.g - dist) / (0.03 * dist + 0.05)) + 1e-4;
    sum += s.r * k; w += k;
  } }
  return sum / w;
}
/* a short walk toward the sun across the picture itself: the fine shade of blades, stalks and stones */
fn contact(P: vec3f, dist: f32, spin: f32) -> f32 {
  let reach = min(0.05 + dist * 0.012, 0.6);
  for (var i = 0; i < 8; i++) {
    let t = (f32(i) + spin) / 8.0 * reach + 0.01;
    let Q = P + F.sunDir.xyz * t;
    let c = F.viewProj * vec4f(Q, 1.0);
    if (c.w <= 0.0) { break; }
    let uv = vec2f(c.x / c.w * 0.5 + 0.5, 0.5 - c.y / c.w * 0.5);
    if (uv.x <= 0.0 || uv.y <= 0.0 || uv.x >= 1.0 || uv.y >= 1.0) { break; }
    let d = textureLoad(tDepth, vec2i(uv * F.res.xy), 0);
    if (d <= 0.0) { continue; }
    let gap = c.w - viewDistance(d);
    if (gap > 0.004 + dist * 0.0006 && gap < 0.03 + dist * 0.004) { return sat(f32(i) / 8.0 * 0.5); }
  }
  return 1.0;
}
fn skyMirror(R: vec3f, rough: f32) -> vec3f {
  let soft = skyIrradiance(R);
  if (rough > 0.45) { return soft; }
  return mix(skyLight(normalize(vec3f(R.x, max(R.y, 0.02), R.z))), soft, sat(rough / 0.45));
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let p = vec2i(id.xy);
  if (p.x >= i32(F.res.x) || p.y >= i32(F.res.y)) { return; }
  let uv = (vec2f(p) + 0.5) * F.res.zw;
  let depth = textureLoad(tDepth, p, 0);
  let V0 = rayAt(uv);
  var color = vec3f(0.0);
  var dist = 1e5;
  if (depth <= 0.0) {
    color = skySeen(V0);
  } else {
    let P = worldAt(uv, depth);
    dist = distance(P, F.camPos.xyz);
    let a = textureLoad(tA, p, 0); let b = textureLoad(tB, p, 0); let c = textureLoad(tC, p, 0);
    var albedo = a.rgb; var ao = a.a;
    let N = octDecode(b.xy); let thin = b.z; let kind = i32(b.w * 3.0 + 0.5);
    let rough = max(c.x, 0.045); let metal = c.y; let own = c.z; let open = c.w;
    /* summer grass is a calmer, cooler green than its paint: less straw and lime in it */
    if (kind == 2) { albedo = mix(vec3f(luma(albedo)), albedo, 0.96) * vec3f(0.94, 0.98, 1.05); }
    let V = -V0; let L = F.sunDir.xyz;
    let spin = ign(vec2f(p), F.jitter.z);
    let NoLraw = dot(N, L); let NoL = sat(NoLraw); let NoV = max(dot(N, V), 1e-3);
    let vol = skyVolume(P);
    /* ---- the sun ---- */
    var shade = 1.0;
    let through = thin > 0.0;
    if (NoLraw > -0.05 || through) {
      var off = N; if (kind != 0) { off = L; }
      shade = sunVisible(P, off, spin, 9);
    } else { shade = 0.0; }
    /* past the maps, the woods' own shade is known from the volume */
    let farK = smoothstep3(F.splits.w * 0.6, F.splits.w * 0.85, dist);
    shade = mix(shade, vol.g, farK);
    if (shade > 0.01 && dist < 45.0 && kind != 3) { shade *= contact(P, dist, spin); }
    if (F.lights.y > 0.0) {      /* the shadows of clouds drifting over */
      let q = (P.xz + L.xz / max(L.y, 0.2) * (600.0 - P.y)) / 900.0 + F.lights.zw * 0.05;
      var cl = smoothstep3(0.52, 0.72, fbm2(q * 7.0));
      /* about the walker in a wood a cloud is a thin one, so the spots of sun stay; from afar it lies on the crowns in full. And a summer cloud dims, it does not put out */
      cl *= 1.0 - 0.85 * sat((1.0 - vol.r) * 2.5) * (1.0 - smoothstep3(70.0, 190.0, dist));
      shade *= 1.0 - F.lights.y * 0.62 * cl;
    }
    let sunE = F.sunColor.rgb * shade * own;
    let f0 = mix(vec3f(0.04), albedo, metal);
    let diffuse = albedo * (1.0 - metal);
    let H = normalize(L + V); let NoH = sat(dot(N, H)); let VoH = sat(dot(V, H));
    var lit = vec3f(0.0);
    let ra = rough * rough;
    if (kind == 1 || kind == 2) {
      /* a leaf or blade: light wraps round it, and much of it comes through, yellow-green */
      let wrap = sat((NoLraw + 0.25) / 1.25);
      lit = diffuse / PI * sunE * wrap * (1.0 - thin * 0.25);
      let toward = pow(sat(dot(V, -L)), 5.0);
      let behind = sat(-NoLraw * 0.75 + 0.35) + toward * 1.0;
      let tint = diffuse * vec3f(1.28, 1.45, 0.66);
      lit += tint / PI * sunE * behind * thin * 0.9;
      /* the shine of the wax on a leaf: kept low, for at a glancing angle it ran past white and whole crowns looked frosted */
      lit += min(F_schlick(VoH, vec3f(0.025)) * D_ggx(NoH, max(ra, 0.3)) * V_smith(NoV, NoL, max(ra, 0.3)), vec3f(0.045)) * sunE * NoL;
    } else {
      let spec = D_ggx(NoH, ra) * V_smith(NoV, NoL, ra) * F_schlick(VoH, f0);
      lit = (diffuse / PI + spec * mix(1.0, 0.12, smoothstep3(0.55, 0.92, rough) * (1.0 - metal))) * sunE * NoL;
      if (through) { lit += diffuse / PI * sunE * sat(-NoLraw * 0.6 + 0.2) * thin * 0.6; }
    }
    /* ---- the sky and what the land throws back ---- */
    let screenAO = aoAt(p, viewDistance(depth));
    let skyK = vol.r * open;
    /* leaves and blades are thin and hang apart: the corners seen on the screen between them are not corners */
    let occl = min(ao, 1.0) * select(screenAO, mix(1.0, screenAO, 0.4), kind == 1 || kind == 2);
    var irr = skyIrradiance(N);
    if (thin > 0.0) { irr = mix(irr, (irr + skyIrradiance(-N)) * 0.6, thin * 0.6); }
    var amb = diffuse * irr * skyK * occl;
    /* under a crown the little light there is has passed through leaves or come off the floor */
    let hidden = 1.0 - vol.r;
    amb += diffuse * F.sunColor.rgb * vec3f(0.0075, 0.0092, 0.0042) * (hidden * 0.9 + (1.0 - open) * 0.4) * occl * (0.6 + 0.4 * N.y);
    let R = reflect(-V, N);
    let horizon = sat(1.0 + dot(R, N));
    amb += skyMirror(R, rough) * envBRDF(f0, rough, NoV) * skyK * occl * horizon * select(1.0, 0.35, kind == 1 || kind == 2);
    color = lit + amb;
    /* ---- lamps and fires ---- */
    let lampCount = i32(F.lights.x);
    for (var i = 0; i < lampCount; i++) {
      let lp = lamps[i].p; let lc = lamps[i].c;
      let to = lp.xyz - P; let d2 = dot(to, to); if (d2 > lp.w * lp.w) { continue; }
      let d = sqrt(d2); let l = to / max(d, 1e-4);
      let fall = pow2(sat(1.0 - pow2(d2 / (lp.w * lp.w)))) / (d2 + 0.35);
      var nl = sat(dot(N, l)); if (through) { nl = sat(abs(dot(N, l)) * 0.8 + 0.2); }
      let h = normalize(l + V);
      let spec = D_ggx(sat(dot(N, h)), ra) * V_smith(NoV, max(nl, 1e-3), ra) * F_schlick(sat(dot(V, h)), f0);
      color += (diffuse / PI + spec) * lc.rgb * lc.w * fall * nl * occl;
    }
    if (kind == 3) { color = albedo * 6.0; }
  }
  /* ---- the air between ---- */
  let t = sqrt(sat(dist / ${FOG_FAR}.0));
  let air = textureSampleLevel(tFog, sClamp, vec3f(uv, t - 0.5 / ${FOG[2]}.0), 0.0);
  if (depth > 0.0) {
    color = farMist(aerial(color, dist, V0), dist, V0);
    color = color * air.a + air.rgb;
  } else if (V0.y < 0.45) {
    /* the sky is behind the mist too, less and less the higher one looks, with no edge anywhere */
    let through = farMist(color, 2500.0, V0) * air.a + air.rgb;
    color = mix(color, through, smoothstep3(0.45, 0.0, V0.y));
  }
  textureStore(outHDR, p, vec4f(max(color, vec3f(0.0)), 1.0));
}`;

  SK.createLightPart = (engine) => {
    const device = G.device;
    const CS = GPUShaderStage.COMPUTE;
    const tex = (binding, sampleType = 'float', viewDimension = '2d') => ({ binding, visibility: CS, texture: { sampleType, viewDimension } });
    const ro = (binding) => ({ binding, visibility: CS, buffer: { type: 'read-only-storage' } });
    const cmp = device.createSampler({ compare: 'less', magFilter: 'linear', minFilter: 'linear' });
    const aoLayout = G.layout([tex(0, 'depth'), tex(1), { binding: 2, visibility: CS, storageTexture: { format: 'rg32float', access: 'write-only' } }]);
    const fogLayout = G.layout([tex(0, 'depth', '2d-array'), { binding: 1, visibility: CS, sampler: { type: 'comparison' } }, tex(2, 'float', '3d'), tex(3), ro(4)]);
    const ringLayout = G.layout([{ binding: 0, visibility: CS, buffer: { type: 'storage' } }]);
    const fogOut = G.layout([{ binding: 0, visibility: CS, storageTexture: { format: 'rgba16float', access: 'write-only', viewDimension: '3d' } }, tex(1, 'float', '3d')]);
    const sumLayout = G.layout([tex(0, 'float', '3d'), { binding: 1, visibility: CS, storageTexture: { format: 'rgba16float', access: 'write-only', viewDimension: '3d' } }]);
    const lightLayout = G.layout([tex(0), tex(1), tex(2), tex(3, 'depth'), tex(4, 'unfilterable-float'), tex(5, 'depth', '2d-array'), { binding: 6, visibility: CS, sampler: { type: 'comparison' } },
      ro(7), tex(8, 'float', '3d'), tex(9), tex(10, 'float', '3d'), ro(11), ro(12)]);
    const outLayout = G.layout([{ binding: 0, visibility: CS, storageTexture: { format: 'rgba16float', access: 'write-only' } }]);
    const mk = (label, code, layouts) => G.compute({ label, layout: G.pipelineLayout(layouts), compute: { module: G.module(code, label), entryPoint: 'main' } });
    const aoPipe = mk('corners', AO, [engine.frameLayout, aoLayout]);
    const injectPipe = mk('air', FOG_INJECT, [engine.frameLayout, fogLayout, fogOut]);
    const sumPipe = mk('air sum', FOG_INTEGRATE, [sumLayout]);
    const ringPipe = mk('horizon', RING, [engine.frameLayout, engine.sky.layout, ringLayout]);
    const ringBuf = G.buffer(32 * 16, GPUBufferUsage.STORAGE, 'horizon');
    const ringGroup = device.createBindGroup({ layout: ringLayout, entries: [{ binding: 0, resource: { buffer: ringBuf } }] });
    const lightPipe = mk('light', LIGHT, [engine.frameLayout, lightLayout, engine.sky.layout, outLayout]);

    const t3 = (label) => G.texture({ width: FOG[0], height: FOG[1], depth: FOG[2], dimension: '3d', format: 'rgba16float', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING, label });
    const scatter = [t3('air'), t3('air b')], sum = t3('air sum');
    engine.air = { sum, far: FOG_FAR, deep: FOG[2] };
    const sumGroups = [0, 1].map((i) => device.createBindGroup({ layout: sumLayout, entries: [{ binding: 0, resource: scatter[i].createView() }, { binding: 1, resource: sum.createView() }] }));
    const fogOutGroups = [0, 1].map((i) => device.createBindGroup({ layout: fogOut, entries: [{ binding: 0, resource: scatter[i].createView() }, { binding: 1, resource: scatter[1 - i].createView() }] }));
    let turn = 0;
    let aoTex = null, aoGroup = null, fogGroup = null, lightGroup = null, outGroup = null, worldKey = null;

    const part = {
      name: 'light',
      resize(T) {
        if (aoTex) aoTex.destroy();
        aoTex = G.texture({ width: (T.w + 1) >> 1, height: (T.h + 1) >> 1, format: 'rg32float', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING, label: 'corners' });
        aoGroup = null; lightGroup = null;
      },
      encode(enc, view, T) {
        const w = engine.world;
        if (worldKey !== w.volume) { worldKey = w.volume; fogGroup = null; lightGroup = null; }
        if (!aoGroup) aoGroup = device.createBindGroup({ layout: aoLayout, entries: [{ binding: 0, resource: T.depth.createView() }, { binding: 1, resource: T.gB.createView() }, { binding: 2, resource: aoTex.createView() }] });
        if (!fogGroup) fogGroup = device.createBindGroup({ layout: fogLayout, entries: [{ binding: 0, resource: engine.sunMap.createView({ dimension: '2d-array' }) }, { binding: 1, resource: cmp }, { binding: 2, resource: w.volume.createView() }, { binding: 3, resource: w.ground.createView() }, { binding: 4, resource: { buffer: engine.sky.buf } }] });
        if (!lightGroup) {
          lightGroup = device.createBindGroup({ layout: lightLayout, entries: [
            { binding: 0, resource: T.gA.createView() }, { binding: 1, resource: T.gB.createView() }, { binding: 2, resource: T.gC.createView() }, { binding: 3, resource: T.depth.createView() },
            { binding: 4, resource: aoTex.createView() }, { binding: 5, resource: engine.sunMap.createView({ dimension: '2d-array' }) }, { binding: 6, resource: cmp },
            { binding: 7, resource: { buffer: engine.sky.buf } }, { binding: 8, resource: w.volume.createView() }, { binding: 9, resource: w.ground.createView() },
            { binding: 10, resource: sum.createView() }, { binding: 11, resource: { buffer: engine.lightBuf } }, { binding: 12, resource: { buffer: ringBuf } }] });
          outGroup = device.createBindGroup({ layout: outLayout, entries: [{ binding: 0, resource: T.hdr.createView() }] });
        }
        const pass = enc.beginComputePass({ ...engine.timer.at('light') });
        pass.setBindGroup(0, engine.frameGroup);
        pass.setPipeline(aoPipe.p); pass.setBindGroup(1, aoGroup); pass.dispatchWorkgroups(Math.ceil(aoTex.width / 8), Math.ceil(aoTex.height / 8));
        turn ^= 1;
        pass.setPipeline(ringPipe.p); pass.setBindGroup(1, engine.sky.group); pass.setBindGroup(2, ringGroup); pass.dispatchWorkgroups(1);
        pass.setPipeline(injectPipe.p); pass.setBindGroup(1, fogGroup); pass.setBindGroup(2, fogOutGroups[turn]); pass.dispatchWorkgroups(FOG[0] / 8, Math.ceil(FOG[1] / 8), FOG[2]);
        pass.setPipeline(sumPipe.p); pass.setBindGroup(0, sumGroups[turn]); pass.dispatchWorkgroups(FOG[0] / 8, Math.ceil(FOG[1] / 8));
        pass.setBindGroup(0, engine.frameGroup);
        pass.setPipeline(lightPipe.p); pass.setBindGroup(1, lightGroup); pass.setBindGroup(2, engine.sky.group); pass.setBindGroup(3, outGroup);
        pass.dispatchWorkgroups(Math.ceil(T.w / 8), Math.ceil(T.h / 8));
        pass.end();
      },
      fog: sum,
    };
    return part;
  };
})();
