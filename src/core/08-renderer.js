/* The renderer. Each frame:
   shadow cascades -> lit opaque (MSAA, leaves cut out with alpha-to-coverage) -> sky behind
   -> copy for refraction -> transparent -> post (occlusion, sun shafts and mist, bloom,
   exposure, film grade). All lighting in linear HDR. */
(() => {
  'use strict';
  const SK = window.SK;
  const MAX_MATS = 64;

  /* A point of a model on the card: 24 bytes for the 32 it is built with, a quarter of all there is of houses and things. Places are whole numbers of one length for the whole mesh (a house of twelve metres: a third of a
     millimetre), counted from the mesh's own middle of coordinates, so whatever two pieces share stays shared; places in the picture have a size of their own in every point, 1/32767 of it fine */
  SK.packPoints = (bytes) => {
    const n = bytes.byteLength / 32 | 0, whole = bytes.byteOffset % 4 ? bytes.slice() : bytes, f = new Float32Array(whole.buffer, whole.byteOffset, n * 8), u = new Uint32Array(whole.buffer, whole.byteOffset, n * 8), out = new ArrayBuffer(n * 24), S = new Int16Array(out), B = new Int8Array(out), U = new Uint32Array(out); let most = 0;
    for (let i = 0; i < n * 8; i += 8) { const a = Math.abs(f[i]), b = Math.abs(f[i + 1]), c = Math.abs(f[i + 2]); if (a > most) most = a; if (b > most) most = b; if (c > most) most = c; }
    const unit = 2.384185791015625e-7, w = Math.max(1, Math.ceil(most / 32766 / unit)), k = 1 / (w * unit); if (!(w < 32767)) throw new Error('a model wider than ' + most + ' m does not fit into whole numbers');
    for (let i = 0; i < n; i++) {
      const o = i * 8, s = i * 12, x = f[o + 4], y = f[o + 5], big = Math.max(Math.abs(x), Math.abs(y)), e = big > 1e-9 ? Math.max(-20, Math.min(100, Math.ceil(Math.log2(big)))) : 0, q = 32767 / Math.pow(2, e);
      S[s] = Math.round(f[o] * k); S[s + 1] = Math.round(f[o + 1] * k); S[s + 2] = Math.round(f[o + 2] * k); S[s + 3] = w; U[i * 6 + 2] = u[o + 3]; B[i * 24 + 11] = e; S[s + 6] = Math.round(Math.min(1, Math.max(-1, x * q / 32767)) * 32767); S[s + 7] = Math.round(Math.min(1, Math.max(-1, y * q / 32767)) * 32767); U[i * 6 + 4] = u[o + 6]; U[i * 6 + 5] = u[o + 7];
    }
    return new Uint8Array(out);
  };

  const VS = `
layout(location = 0) in vec4 aPos;      /* whole numbers, and how long one of them is (SK.packPoints) */
layout(location = 1) in vec4 aNormal;      /* w: the size of the two numbers of the picture, as a power of two */
layout(location = 2) in vec2 aUv;
layout(location = 3) in vec4 aColor;
layout(location = 4) in vec4 aParams;
#ifdef INSTANCED
layout(location = 5) in vec4 aI0;
layout(location = 6) in vec4 aI1;
layout(location = 7) in vec4 aI2;
layout(location = 8) in vec4 aI3;
layout(location = 9) in vec4 aTint;
#endif
${SK.GLSL_FRAME}
uniform mat4 uModel;
uniform vec4 uTint;
uniform float uWindAmp;
out vec3 vPos;
out vec3 vNormal;
out vec2 vUv;
out vec3 vColor;
out float vAo;
out float vRough;
flat out int vLayer;
flat out int vFlags;
flat out float vMirror; flat out float vShare;
invariant gl_Position;
void main(){
#ifdef INSTANCED
  mat4 model = uModel * mat4(aI0, aI1, aI2, aI3);
  vec4 tint = aTint * uTint;
#else
  mat4 model = uModel;
  vec4 tint = uTint;
#endif
  vec4 world = model * vec4(aPos.xyz * (aPos.w * 2.384185791015625e-7), 1.0);
  int flags = int(aParams.z * 255.0 + 0.5);
  float w = aParams.y;
  if (w > 0.0 && uWindAmp > 0.0) {
    float phase = dot(world.xz, vec2(0.21, 0.17));
    float gust = 0.55 + 0.45 * sin(uTime * 0.55 + dot(world.xz, vec2(0.045, 0.031)));
    float bend = (sin(uTime * 1.6 + phase) * 0.45 + 0.75) * gust;
    world.xz += uWind.xy * bend * w * uWindAmp;
    if ((flags & 1) != 0) world.xyz += vec3(sin(uTime * 2.1 + world.z * 3.1), sin(uTime * 1.7 + world.x * 2.7), sin(uTime * 1.9 + world.y * 3.3)) * 0.0028 * w * uWindAmp * (0.4 + gust);
  }
  vec3 n = mat3(model) * aNormal.xyz;
  vNormal = normalize(n);
  vPos = world.xyz;
  vUv = aUv * exp2(floor(aNormal.w * 127.0 + 0.5));
  vColor = aColor.rgb * 2.0 * tint.rgb;
  vAo = aColor.a;
  vLayer = int(aParams.x * 255.0 + 0.5);
  vFlags = flags;
#ifdef INSTANCED
  vMirror = determinant(mat3(aI0.xyz, aI1.xyz, aI2.xyz));
#else
  vMirror = 1.0;
#endif
  vRough = aParams.w - 0.5; vShare = tint.a;
  gl_Position = uViewProj * world;
}`;

  const TONE = (name) => `vec3(${[1, 3, 5].map((i) => Math.pow(parseInt(SK.MAT[name].tone.slice(i, i + 2), 16) / 255, 2.2).toFixed(4)).join(', ')})`;
  const REED_TONE = (() => { const t = SK.MAT.thatch.tone; return [0.2771, 0.2083, 0.1189].map((m, i) => (Math.pow(parseInt(t.slice(1 + i * 2, 3 + i * 2), 16) / 255, 2.2) / m * 1.12).toFixed(4)).join(', '); })();
  const TONEG = (() => { const t = SK.MAT.thatch.tone, l = (i) => Math.pow(parseInt(t.slice(i, i + 2), 16) / 255, 2.2); return (l(3) / l(1)).toFixed(4); })();
  const FS = `
${SK.GLSL_FRAME}
${SK.GLSL_LIGHTING}
uniform sampler2DArray uAlbedo, uSurface, uFoliage;
uniform float uCardBias;
uniform vec4 uMatInfo[${MAX_MATS}];   /* 1/size, roughness, normal strength, metal */
in vec3 vPos;
in vec3 vNormal;
in vec2 vUv;
in vec3 vColor;
in float vAo;
in float vRough;
flat in int vLayer;
flat in int vFlags;
flat in float vMirror; flat in float vShare;
${SK.GLSL_SHARE}
${SK.GLSL_PLATES}
${SK.GLSL_LICHEN}
float h31(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
/* Soft chance. Eight throws of dice worked out at every asking, thirty askings for a point of plaster: that was the dearest thing in the village. The ground keeps a sheet of such throws ready (21-ground), and two looks at it say the same.
   Slopes taken from the difference of two askings a thumb apart (vnx) are worked out as before: the sheet is too coarse for that */
uniform sampler2D uGN;
float vn(vec3 p){ float j = floor(p.z), k = p.z - j; k = k * k * (3.0 - 2.0 * k); vec2 i = floor(p.xy), f = p.xy - i; f = (i + f * f * (3.0 - 2.0 * f) + 0.5 + j * vec2(37.0, 17.0)) / 256.0;
  return mix(textureLod(uGN, f, 0.0).r, textureLod(uGN, f + vec2(37.0, 17.0) / 256.0, 0.0).r, k); }
float vnx(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z); }
/* Straw and split wood are drawn stalk by stalk and fibre by fibre, where they lie, in metres: no photograph, so nothing ever comes twice on a roof.
   What is finer than a point of the picture gives way to its mean; tone has the mean 1. w: width across, height down; px: how much of it one point covers */
float h21(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vn2(vec2 p){ vec2 i = floor(p), f = p - i; return textureLod(uGN, (i + f * f * (3.0 - 2.0 * f) + 0.5) / 256.0, 0.0).g; }
/* The coat of a straw roof is one piece of stalks, two and a half metres wide, with its heights and slopes (tools/slama.py), and no repeat to be found: three pieces of it, each from a place of its own and
   every other one turned about, meet wherever one stands, and where they meet the stalk that lies higher covers the lower. Close by one looks between the stalks: the sheet has its real depth, a thumb's breadth.
   w: metres across and down; e: the way to the eye in those same metres, as it lies over one metre of depth */
uniform mediump sampler2DArray uReed;
const vec2 REED = vec2(1.0 / 2.4, 1.0 / 1.826);
/* The courses. Sheaves lie in rows half a metre apart, butts down, each row over the one below; v runs down the slope and is a whole number of rows (ROW_) at every edge (33-thatch). An edge is no line: every sheaf ends a
   hand higher or lower than its neighbour and every stalk by a finger's breadth, and for long stretches the straw has closed over it. x: the dark under the edge, y: how far the butts stand out over it, z: the sheaf's own tone */
const float ROW_ = 0.5;
vec3 strawRows(vec2 w, vec2 px){
  float e = floor(w.y / ROW_ + 0.5), was = h21(vec2(floor(w.x / 0.36 + 0.31 * (e - 1.0)), e + 16.0));      /* e: the nearest edge, and how long the sheaf is that ends there */
  float fine = 1.0 - smoothstep(0.004, 0.016, px.x), y = w.y + (was - 0.5) * 0.15 + (vn2(vec2(w.x * 13.0, e * 7.0)) - 0.5) * 0.13 + (vn2(vec2(w.x * 47.0, e * 5.0)) - 0.5) * 0.07 + (vn2(vec2(w.x * 170.0, e * 3.0)) - 0.5) * 0.11 * fine;
  float row = floor(y / ROW_), sheaf = w.x / 0.36 + 0.31 * row, i = floor(sheaf), f = sheaf - i, own = h21(vec2(i, row + 17.0)), part = min(f, 1.0 - f), below = y - row * ROW_, here = smoothstep(0.34, 0.74, vn2(vec2(w.x * 0.7 + 3.0, row * 1.7 + 9.0)) * 0.6 + vn2(vec2(w.x * 2.3 + 1.0, row * 3.1 + 5.0)) * 0.4), soft = max(px.y, 0.004), clear_ = 1.0 - smoothstep(0.05, 0.22, px.y);
  float dark = (1.0 - smoothstep(0.004, 0.11 + soft, below)) * smoothstep(0.0, soft * 1.2, below), lip = smoothstep(ROW_ - 0.10, ROW_ - 0.012, below);
  return vec3(dark * mix(0.10, 1.0, here), lip * mix(0.15, 1.0, here), ((own - 0.5) * 0.15 - 0.08 * (1.0 - smoothstep(0.0, 0.12, part)) * here) * (1.0 - smoothstep(0.02, 0.06, px.x))) * clear_;
}
void strawCoat(vec2 w, vec2 d1, vec2 d2, vec2 e, float near, out vec3 c, out vec4 sf){
  vec2 m = w; w.x += (vn2(m * vec2(0.9, 0.5)) - 0.5) * 0.16; vec2 q = mat2(1.0, 0.0, -0.57735, 1.1547) * w * 0.86, i = floor(q), f = q - i; float z = 1.0 - f.x - f.y; vec2 v1, v2, v3; vec3 k;
  if (z > 0.0) { k = vec3(z, f.y, f.x); v1 = i; v2 = i + vec2(0.0, 1.0); v3 = i + vec2(1.0, 0.0); } else { k = vec3(-z, 1.0 - f.y, 1.0 - f.x); v1 = i + 1.0; v2 = i + vec2(1.0, 0.0); v3 = i + vec2(0.0, 1.0); }
  vec2 o1 = vec2(h21(v1), h21(v1 + 31.0)), o2 = vec2(h21(v2), h21(v2 + 31.0)), o3 = vec2(h21(v3), h21(v3 + 31.0)); vec3 t = step(0.5, fract(vec3(o1.x, o2.x, o3.x) * 7.0)) * 2.0 - 1.0; vec2 g1 = d1 * 0.62, g2 = d2 * 0.62;
  #define REED_(o, t_, l) textureGrad(uReed, vec3(vec2(w.x * (t_), w.y) * REED + o, l), g1 * vec2(t_, 1.0) * REED, g2 * vec2(t_, 1.0) * REED)
  if (near > 0.0) {      /* walked into until the ray meets a stalk */
    bool a_ = k.x >= k.y && k.x >= k.z, b_ = !a_ && k.y >= k.z; vec2 o = a_ ? o1 : b_ ? o2 : o3; float s_ = a_ ? t.x : b_ ? t.y : t.z, deep = 0.017 * near, d_ = 0.0, h_ = 0.0, hp = 0.0; vec2 w0 = w;
    for (int n = 0; n < 7; n++) { w = w0 - e * deep * d_; h_ = 1.0 - REED_(o, s_, 0.0).a; if (h_ <= d_) break; hp = h_; d_ += 0.1429; }
    if (d_ > 0.0) { float over = d_ - h_, was = hp - (d_ - 0.1429); d_ -= 0.1429 * clamp(over / max(over + was, 1e-4), 0.0, 1.0); } w = w0 - e * deep * d_;
  }
  vec4 s1 = vec4(0.0), s2 = s1, s3 = s1; vec3 on = step(0.12, k); if (on.x > 0.0) s1 = REED_(o1, t.x, 0.0); if (on.y > 0.0) s2 = REED_(o2, t.y, 0.0); if (on.z > 0.0) s3 = REED_(o3, t.z, 0.0);
  vec3 h = k * 1.5 + 0.7 * vec3(s1.a, s2.a, s3.a) * on; float top = max(h.x, max(h.y, h.z)) - 0.10; h = max(h - top, 0.0) * on; h /= h.x + h.y + h.z;
  vec4 p = s1 * s1 * h.x + s2 * s2 * h.y + s3 * s3 * h.z; vec4 b = vec4(0.0); if (h.x > 0.0) { vec4 x = REED_(o1, t.x, 1.0); x.x = 0.5 + (x.x - 0.5) * t.x; b += x * h.x; } if (h.y > 0.0) { vec4 x = REED_(o2, t.y, 1.0); x.x = 0.5 + (x.x - 0.5) * t.y; b += x * h.y; } if (h.z > 0.0) { vec4 x = REED_(o3, t.z, 1.0); x.x = 0.5 + (x.x - 0.5) * t.z; b += x * h.z; }
  /* a photograph taken under a grey sky holds little of the dark between the stalks: the gaps are gone over once more */
  c = p.rgb * vec3(${REED_TONE}) * mix(0.50, 1.14, smoothstep(0.10, 0.72, b.z)); sf = vec4(b.xy, b.w, 0.22 + 0.5 * smoothstep(0.05, 0.6, b.z));
  /* what is broader than the sheet: the runs of the rain, places that lay wet, straw of other years */
  float run = vn2(vec2(m.x * 2.6, m.y * 0.34 + 5.0)) - 0.5, fine = vn2(vec2(m.x * 9.0, m.y * 0.9 + 53.0)) - 0.5, spot = vn2(m * vec2(0.9, 0.8) + 23.0) - 0.5, age = vn2(m * vec2(0.6, 0.7) + 71.0);
  c *= (1.0 + run * 0.42 + fine * 0.16 + spot * 0.34) * mix(vec3(0.97, 1.0, 1.06), vec3(1.04, 1.0, 0.91), age);
}
/* shingles that are only a surface: 1 a few side by side in one piece, 2 a whole slope, its courses a foot apart. Each keeps its own tone and its own piece of the grain */
void splitWood(vec2 w, vec2 px, float own, int laid, out vec2 id, out float tone, out float deep){
  float joint = 1.0, under = 1.0; id = vec2(floor(own), 7.0);
  if (laid == 2) { float wob = (vn2(w * vec2(0.9, 0.5)) - 0.5) * 0.2 + (vn2(w * vec2(5.5, 0.7)) - 0.5) * 0.09, y = w.y / 0.28 + wob, f = fract(y); id.y = floor(y); float s = 1.0 - smoothstep(0.1, 0.5, px.y / 0.28); under = mix(0.88, mix(1.0, 0.34, smoothstep(0.88 - px.y * 2.0, 0.97, f)) * mix(0.74, 1.0, smoothstep(0.0, 0.25, f)), s); }
  float x = w.x / 0.122 + h21(vec2(id.y, 3.0)) * 9.0, i = floor(x), f = x - i, at = 0.5 + (h21(vec2(i, id.y + 11.0)) - 0.5) * 0.74, i0 = i; if (f < at) i -= 1.0; id.x += i; float at1 = f < at ? at : 1.0 + 0.5 + (h21(vec2(i0 + 1.0, id.y + 11.0)) - 0.5) * 0.74, g = min(abs(f - at), abs(at1 - f)) * 0.122;
  joint = mix(0.94, mix(0.22, 1.0, smoothstep(0.0012, 0.005 + px.x * 0.7, g)), 1.0 - smoothstep(0.012, 0.05, px.x)); float r = h21(id + 5.0); tone = mix(1.0, (0.72 + 0.5 * r) * (r > 0.94 ? 1.3 : r < 0.07 ? 0.72 : 1.0), 1.0 - smoothstep(0.06, 0.16, px.x)) * under; deep = joint;
}
/* one side's grain of a rock: ax 0 looks along x, 1 down, 2 along z; bump: its slope, in the world */
void rockSide(int ax, vec3 d1, vec3 d2, mat2 turn_, float size, vec2 off, float lay, float bumpy, out vec3 c, out vec4 sf, out vec3 bump){
  vec2 a = ax == 1 ? vPos.xz : ax == 0 ? vPos.zy : vPos.xy, g1 = ax == 1 ? d1.xz : ax == 0 ? d1.zy : d1.xy, g2 = ax == 1 ? d2.xz : ax == 0 ? d2.zy : d2.xy;
  vec2 uv = turn_ * a / size + off, u1 = turn_ * g1 / size, u2 = turn_ * g2 / size; c = textureGrad(uAlbedo, vec3(uv, lay), u1 * 0.7, u2 * 0.7).rgb; sf = textureGrad(uSurface, vec3(uv, lay), u1 * 0.7, u2 * 0.7); vec2 nt = (sf.rg * 2.0 - 1.0) * bumpy;
  float texel = sqrt(max(dot(u1, u1), dot(u2, u2))) * float(textureSize(uAlbedo, 0).x), k = 1.0 - smoothstep(0.35, 1.3, texel);
  if (k > 0.0) { vec3 at5 = vec3(uv * 4.73 + 0.37, lay); vec3 c5 = textureGrad(uAlbedo, at5, u1 * 3.6, u2 * 3.6).rgb, m5 = textureLod(uAlbedo, vec3(0.5, 0.5, lay), 9.0).rgb; c *= mix(1.0, clamp((dot(c5, vec3(0.333)) + 0.01) / (dot(m5, vec3(0.333)) + 0.01), 0.5, 1.6), k * 0.75); nt += (textureGrad(uSurface, at5, u1 * 3.6, u2 * 3.6).rg * 2.0 - 1.0) * bumpy * 0.7 * k; }
  nt = nt * turn_; bump = ax == 1 ? vec3(nt.x, 0.0, nt.y) : ax == 0 ? vec3(0.0, nt.y, nt.x) : vec3(nt, 0.0);
}
${SK.GLSL_TIMBER}
void main(){
#ifndef SOLID
  if (vShare < 0.999 && sk_notMine(sk_share(vShare))) discard;
#endif
  vec3 Ng = normalize(vNormal);
  vec3 V = normalize(uCamPos - vPos);
  float alpha = 1.0;
  SKSurface s;
  s.P = vPos; s.metal = 0.0; s.thin = 0.0; s.ao = vAo; s.rough = 0.8;
#ifndef SOLID
  if ((vFlags & 1) != 0) {
    vec4 t = texture(uFoliage, vec3(vUv, float(vLayer)), uCardBias * 0.75);
    alpha = clamp((t.a - 0.5) / max(fwidth(t.a), 0.02) + 0.5, 0.0, 1.0);
    if (alpha < 0.5) discard;
    if (gl_FrontFacing == (vMirror < 0.0) && (vFlags & 4) == 0) Ng = -Ng;
    s.N = Ng; s.Ng = Ng;
    s.albedo = t.rgb * vColor;
    s.rough = 0.72;
    s.thin = (vFlags & 2) != 0 ? 0.75 : 0.0;
  } else
#endif
  if ((vFlags & 16) != 0) {
    if (gl_FrontFacing == (vMirror < 0.0)) Ng = -Ng;
    s.N = Ng; s.Ng = Ng;
    s.albedo = pow(max(vColor, 0.0), vec3(2.2));
    s.rough = clamp(0.75 + vRough, 0.1, 1.0);
    s.thin = (vFlags & 2) != 0 ? 0.7 : 0.0;
  } else {
    if (gl_FrontFacing == (vMirror < 0.0)) Ng = -Ng;
    vec4 info = uMatInfo[vLayer];
    vec2 uv = vUv * info.x; int laid = (vFlags >> 6) & 3; bool stone = vLayer == ${SK.MAT.rock.layer}, worked = vLayer >= ${SK.MAT.log.layer} && vLayer <= ${SK.MAT.endgrain.layer}, strawy = vLayer == ${SK.MAT.thatch.layer}, split_ = vLayer == ${SK.MAT.shingle.layer}, drawn = strawy, dry_ = laid == 1 && (worked || vLayer >= ${SK.MAT.daub_white.layer} && vLayer <= ${SK.MAT.plaster_ochre.layer});
#ifndef NO_ROOMS
    if (!dry_ && worked && uRoomN > 0) { int r_; dry_ = sk_inRoom(vPos + Ng * 0.12, r_) > 0.5; }      /* a window's frame and a door's leaf: grey to the yard, brown to the room */
#endif
    /* each stone takes its grain from the side it shows, at a stone's own size and from a place of its own: nothing is ever stretched over an edge */
    vec3 dp1 = dFdx(vPos), dp2 = dFdy(vPos), side_ = Ng; vec2 du1 = dFdx(uv), du2 = dFdy(uv);
    if (stone) { vec3 m = abs(Ng); bool up_ = m.y > m.x && m.y > m.z, ew_ = !up_ && m.x > m.z; side_ = up_ ? vec3(0.0, 1.0, 0.0) : ew_ ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 0.0, 1.0); }
    /* a tangent frame from screen derivatives: no stored tangents needed */
    vec3 dp2p = cross(dp2, Ng), dp1p = cross(Ng, dp1);
    vec3 T = dp2p * du1.x + dp1p * du2.x;
    vec3 B = dp2p * du1.y + dp1p * du2.y;
    float invmax = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-12));
    T *= invmax; B *= invmax;
    /* a little depth in the relief close by */
    float near = 1.0 - smoothstep(9.0, 22.0, distance(vPos, uCamPos));
    if (near > 0.0 && !stone && !drawn) {
      float h = texture(uSurface, vec3(uv, float(vLayer))).a;
      vec3 vt = vec3(dot(V, T), dot(V, B), max(dot(V, Ng), 0.35));
      uv += vt.xy / vt.z * (h - 0.6) * 0.03 * info.z * near;
    }
    /* wood: the grain runs along u in logs and beams, along v in boards; round a knot it bends aside (03-materials) */
    vec2 grain_ = vLayer == ${SK.MAT.plank.layer} || vLayer == ${SK.MAT.plank_dark.layer} ? vUv.yx : vUv; float px_w = max(length(dp1), length(dp2)); vec3 knot_ = vec3(0.0);
    if (worked && vLayer < ${SK.MAT.endgrain.layer} && K_woodAge > 0.0 && px_w < 0.012) { knot_ = sk_knot(grain_, px_w) * K_woodAge; uv += (grain_ == vUv ? vec2(0.0, knot_.z) : vec2(knot_.z, 0.0)) * info.x; }
    vec4 col = vec4(1.0), surf = vec4(0.5, 0.5, 0.9, 0.5); vec3 rows_ = vec3(0.0);
    if (drawn) { vec3 t_; vec2 e_ = vec2(dot(V, T), dot(V, B)) / max(dot(V, Ng), 0.30); strawCoat(vUv, du1 / info.x, du2 / info.x, e_, 1.0 - smoothstep(5.0, 13.0, distance(vPos, uCamPos)), t_, surf); col.rgb = t_;
      if ((laid & 1) != 0 && K_strawRows > 0.0) { vec3 r_ = strawRows(vUv, vec2(length(vec2(du1.x, du2.x)), length(vec2(du1.y, du2.y))) / info.x) * K_strawRows; rows_ = r_; col.rgb *= (1.0 + r_.z) * (1.0 - 0.46 * r_.x) * (1.0 + 0.14 * r_.y); surf.a *= 1.0 - 0.55 * r_.x; surf.g = clamp(surf.g + 0.16 * r_.y - 0.10 * r_.x, 0.0, 1.0); }
    } else {
    float k_ = 1.0, joint_ = 1.0;
    if (split_ && laid > 0) { vec2 px_ = vec2(length(vec2(du1.x, du2.x)), length(vec2(du1.y, du2.y))) / info.x, id_; splitWood(vUv, px_, fract(dot(floor(vColor * 255.0 + 0.5), vec3(0.137, 0.371, 0.713))) * 91.0, laid, id_, k_, joint_); uv += vec2(h21(id_ + 2.3), h21(id_ + 4.9)) * 7.0; }
    col = textureGrad(uAlbedo, vec3(uv, float(vLayer)), du1 * 0.7, du2 * 0.7);
    surf = textureGrad(uSurface, vec3(uv, float(vLayer)), du1 * 0.7, du2 * 0.7); col.rgb *= k_ * mix(0.45, 1.0, joint_); surf.a *= mix(0.25, 1.0, joint_);
    }
    /* the same knot never comes twice in a wall: the photograph is laid in two places, and which of them one sees changes from step to step */
    if (worked && vLayer < ${SK.MAT.endgrain.layer}) { float pick = smoothstep(0.44, 0.56, vn(vPos * 1.15 + 17.0)); if (pick > 0.0) { vec3 at2 = vec3(uv * vec2(-1.0, 1.0) + vec2(0.43, 0.31), float(vLayer)); vec2 f1 = du1 * vec2(-0.7, 0.7), f2 = du2 * vec2(-0.7, 0.7); vec4 s2 = textureGrad(uSurface, at2, f1, f2); s2.r = 1.0 - s2.r; col = mix(col, textureGrad(uAlbedo, at2, f1, f2), pick); surf = mix(surf, s2, pick); } }
    /* far off the drawing of single checks and knots would come out as bricks: the timber keeps its own tone and its joints, the rest goes to the mean */
    if (worked || split_ && laid == 0) { float far_ = smoothstep(0.02, 0.06, max(length(dp1), length(dp2))); if (far_ > 0.0) col.rgb = mix(col.rgb, textureLod(uAlbedo, vec3(0.5, 0.5, float(vLayer)), 9.0).rgb, far_ * 0.7); }
    if (dry_ && worked) col.rgb = mix(textureLod(uAlbedo, vec3(0.5, 0.5, float(vLayer)), 9.0).rgb, col.rgb, 0.60);
    /* a wall of lime shows no tile: whatever is as broad as a hand's span or more in the photograph would come back every two steps */
    if (vLayer == ${SK.MAT.plaster_white.layer} || vLayer == ${SK.MAT.plaster_ochre.layer} || vLayer == ${SK.MAT.daub_white.layer}) {
      float lod_ = log2(float(textureSize(uAlbedo, 0).x)), ls_ = log2(float(textureSize(uSurface, 0).x)); vec3 wide_ = textureLod(uAlbedo, vec3(uv, float(vLayer)), lod_ - 3.6).rgb, mean_ = textureLod(uAlbedo, vec3(0.5, 0.5, float(vLayer)), lod_).rgb;
      col.rgb *= mix(vec3(1.0), clamp(mean_ / max(wide_, 0.01), 0.5, 2.2), 0.92); surf.a = clamp(surf.a + (textureLod(uSurface, vec3(0.5, 0.5, float(vLayer)), ls_).a - textureLod(uSurface, vec3(uv, float(vLayer)), ls_ - 3.6).a) * 0.92, 0.0, 1.0);
    }
    vec2 nt = (surf.rg * 2.0 - 1.0) * info.z * (dry_ && worked ? 0.62 : 1.0);      /* within doors timber is hewn smooth and rubbed: no weather has opened its grain */
    /* where the photograph runs out of pixels its own grain, five times finer, carries on:
       light and dark and slope only, so no colour shifts and no repeat shows */
    float texel = sqrt(max(dot(du1, du1), dot(du2, du2))) * float(textureSize(uAlbedo, 0).x), fineK = drawn ? 0.0 : 1.0 - smoothstep(0.35, 1.3, texel);
    if (fineK > 0.0) {
      vec3 at5 = vec3(uv * 4.73 + 0.37, float(vLayer)); vec3 c5 = textureGrad(uAlbedo, at5, du1 * 3.6, du2 * 3.6).rgb, mean5 = textureLod(uAlbedo, vec3(0.5, 0.5, float(vLayer)), 9.0).rgb;
      col.rgb *= mix(1.0, clamp((dot(c5, vec3(0.333)) + 0.01) / (dot(mean5, vec3(0.333)) + 0.01), 0.55, 1.5), fineK * 0.6);
      nt += (textureGrad(uSurface, at5, du1 * 3.6, du2 * 3.6).rg * 2.0 - 1.0) * info.z * 0.55 * fineK;
    }
    vec3 N = normalize(T * nt.x + B * nt.y + Ng * sqrt(max(1.0 - dot(nt, nt), 0.1)));
    if (stone) {
      /* a rock takes its grain from the two sides it shows most, and where one runs into the other they blend, the higher crumb first: no seam follows the edges of the mesh.
         A stone of a house wall changes its colour from rim to crown, so it cannot be told by its colour: it carries a number (1 to 3) that says which way round the rock lies and where */
      vec3 m = abs(Ng); int a1 = side_.y > 0.5 ? 1 : side_.x > 0.5 ? 0 : 2; vec3 rest = m * (1.0 - side_); int a2 = rest.y >= rest.x && rest.y >= rest.z ? 1 : rest.x >= rest.z ? 0 : 2; float lead = dot(m, side_) - max(rest.x, max(rest.y, rest.z));
      float own = dot(floor(vColor * 255.0 + 0.5), vec3(0.137, 0.371, 0.713)), size_ = laid > 0 ? 0.8 : 1.35; vec2 off = laid > 0 ? float(laid) * vec2(0.37, 0.61) : fract(vec2(own, own * 1.71)) * 3.0;
      mat2 turn_ = laid == 1 ? mat2(0.96, 0.28, -0.28, 0.96) : laid == 2 ? mat2(-0.34, 0.94, -0.94, -0.34) : laid == 3 ? mat2(-0.77, -0.64, 0.64, -0.77) : mat2(1.0);
      vec3 c1, b1; vec4 s1; rockSide(a1, dp1, dp2, turn_, size_, off, float(vLayer), info.z, c1, s1, b1);
      if (lead < 0.4) { vec3 c2, b2; vec4 s2; rockSide(a2, dp1, dp2, turn_, size_, off, float(vLayer), info.z, c2, s2, b2); float k = 0.5 * (1.0 - smoothstep(0.0, 0.4, lead)); k = clamp(k + (s2.a - s1.a) * 1.6 * k * (1.0 - k) * 2.0, 0.0, 1.0); c1 = mix(c1, c2, k); s1 = mix(s1, s2, k); b1 = mix(b1, b2, k); }
      col.rgb = c1; surf = s1; b1 -= Ng * dot(b1, Ng); N = normalize(Ng + b1);
    }
    s.N = N; s.Ng = Ng;
    /* broad drifts of lighter, darker and warmer break the repeat of any texture */
    float broad = vn(vPos * 0.37) * 0.6 + vn(vPos * 0.093) * 0.4;
    vec3 drift = mix(vec3(0.94, 1.0, 1.04), vec3(1.07, 1.0, 0.9), vn(vPos * 0.19 + 7.0));
    s.albedo = col.rgb * vColor * (0.8 + 0.4 * broad) * mix(vec3(1.0), drift, 0.7);
    s.rough = clamp(info.y + (surf.b - 0.9) * 0.8 + vRough, 0.08, 1.0);
    float light_ = dot(s.albedo, vec3(0.3, 0.6, 0.1));
    if (vLayer == ${SK.MAT.daub_white.layer}) s.albedo = mix(s.albedo, light_ * (dry_ ? vec3(1.135, 0.968, 0.845) : vec3(1.075, 1.0, 0.865)), 0.75);      /* lime and sand, not ochre; within doors, by the light of small windows, the same lime would look green */
    if (vLayer == ${SK.MAT.plaster_white.layer}) s.albedo = mix(s.albedo, light_ * (dry_ ? vec3(1.115, 0.972, 0.865) : vec3(1.06, 1.0, 0.885)), 0.6);
    if (strawy) {
      /* where the tint runs to green, moss: cushions that swallow the straw between them, never a green wash */
      float g_ = vColor.g * ${TONEG} / max(vColor.r, 1e-3), moss_ = smoothstep(0.885, 1.02, g_); s.albedo = mix(s.albedo, light_ * vec3(1.20, 1.0, 0.70), moss_ * 0.9);
      if (moss_ > 0.01) { float n_ = vn(vPos * 7.0) * 0.45 + vn(vPos * 23.0) * 0.35 + vn(vPos * 71.0) * 0.2, on_ = smoothstep(0.0, 0.09, n_ - 0.72 + 0.42 * moss_); s.albedo = mix(s.albedo, mix(vec3(0.030, 0.034, 0.012), vec3(0.088, 0.094, 0.034), n_ * n_ * 1.6), on_ * 0.88); }
    }
    if (split_) s.albedo = mix(s.albedo, light_ * mix(vec3(1.28, 1.0, 0.66), vec3(1.17, 1.0, 0.76), smoothstep(0.35, 0.65, vn(vPos * 0.9 + 3.0))), 0.8); else if (worked && dry_) sk_dryWood(s.albedo, s.rough, vPos, grain_, vColor, surf.a, knot_, px_w, smoothstep(-0.10, -0.22, vRough)); else if (worked) sk_timber(s.albedo, s.rough, vPos, grain_, Ng, vColor, surf.a, vAo, knot_, px_w, vLayer - ${SK.MAT.log.layer});      /* old timber is grey and brown, never wine red; but the grey of it was all that was left: 106 : 100 : 86 of paint gave a wall with no colour at all in the shade */
    /* the side that never sees the sun is not bleached: it stays brown, and under a blue sky it would otherwise look like slate */
    if (strawy) sk_strawAge(s.albedo, vPos, Ng);
    /* a stalk is a smooth rod: it throws the sun back in a fan about itself, so a whole slope brightens softly where that fan meets the eye, and stays dull elsewhere. Only where there is no hollow */
    if (strawy && K_strawSheen > 0.0) { float along_ = dot(normalize(B), normalize(uSunDir + V)), fan_ = sqrt(max(1.0 - along_ * along_, 0.0)); s.albedo *= 1.0 + K_strawSheen * (pow(fan_, 14.0) - 0.35) * smoothstep(0.35, 0.75, surf.a) * smoothstep(-0.1, 0.4, dot(Ng, uSunDir)); }
    if (strawy || split_) s.albedo *= strawy ? vec3(1.08, 1.0, 0.86) : mix(vec3(1.13, 1.0, 0.78), vec3(1.0), smoothstep(-0.25, 0.12, dot(Ng, uSunDir)));
    if (stone) {
      /* grey field stone, a little warm; dark in its pits and along the cracks; crusts of lichen where the weather gets at it */
      float a_ = vn(vPos * 3.1 + 5.0), g_ = vn(vPos * 46.0), r_ = 1.0 - abs(vn(vPos * vec3(4.3, 11.0, 4.3) + a_ * 2.2) * 2.0 - 1.0), far_ = 1.0 - smoothstep(10.0, 24.0, distance(vPos, uCamPos));
      s.albedo = mix(s.albedo, light_ * mix(laid > 0 ? vec3(1.1, 1.0, 0.83) : vec3(1.05, 1.0, 0.91), vec3(1.40, 0.95, 0.60), smoothstep(1.4, 1.6, vColor.r / max(vColor.b, 1e-3))), laid > 0 ? 0.75 : 0.6) * mix(0.6, 1.08, smoothstep(0.2, 0.8, surf.a)) * (1.0 - 0.55 * smoothstep(0.955, 0.99, r_) * far_);
      if (far_ > 0.01) { vec4 li = sk_lichen(vPos, side_, g_ * 0.6 + a_ * 0.4, 0.16 + 0.3 * smoothstep(0.4, 0.7, vn(vPos * 0.8 + 3.0))); float k = li.w * far_ * smoothstep(0.35, 0.8, vAo) * (0.55 + 0.45 * clamp(Ng.y, 0.0, 1.0)) * (laid > 0 ? 0.42 * smoothstep(0.25, 0.7, g_ * 0.5 + vn(vPos * 17.0) * 0.5) : 1.0); s.albedo = mix(s.albedo, li.rgb * (0.75 + 0.5 * g_), k); s.rough = mix(s.rough, 0.97, k); }
      float mo_ = smoothstep(0.52, 0.72, vn(vPos * 1.7 + 41.0) * 0.34 + vn(vPos * 9.0) * 0.26 + vn(vPos * 23.0) * 0.2 + g_ * 0.2 + (0.5 - surf.a) * 0.4) * smoothstep(0.15, 0.7, Ng.y); s.albedo = mix(s.albedo, mix(vec3(0.03, 0.035, 0.015), vec3(0.058, 0.062, 0.028), g_ * g_), mo_ * 0.7);
    }
    if (laid == 1 && (vLayer == ${SK.MAT.cloth.layer} || vLayer == ${SK.MAT.clay.layer} || vLayer == ${SK.MAT.wicker.layer} || vLayer == ${SK.MAT.hay.layer})) s.albedo = mix(s.albedo, dot(s.albedo, vec3(0.3, 0.6, 0.1)) * vec3(1.42, 0.87, 0.50), 0.60);      /* linen nobody bleached, brown wool, fired clay: all of them yellowed by smoke */
    if (dry_ && !worked) { s.albedo *= 0.80; sk_dryClay(s.albedo, s.rough, vPos, Ng, smoothstep(1.12, 1.55, vColor.r / max(vColor.b, 1e-3)), px_w); } else if (abs(Ng.y) < 0.6 && (vLayer == ${SK.MAT.plaster_white.layer} || vLayer == ${SK.MAT.plaster_ochre.layer} || vLayer == ${SK.MAT.daub_white.layer})) {
      /* lime wash that has stood through winters: grey runs where the rain comes down, blotches
         of older coats, and here and there the coat has come off and shows the rubble */
      float along = abs(Ng.x) > abs(Ng.z) ? vPos.z : vPos.x;
      /* what is finer than a point of the picture gives way to its mean: no shimmer far off, and the wall keeps its tone */
      float px_ = max(length(dp1), length(dp2)), run = mix(vn(vec3(along * 5.5, vPos.y * 0.42, 3.0)), 0.5, smoothstep(0.05, 0.13, px_)) * 0.6 + mix(vn(vec3(along * 15.0, vPos.y * 0.9, 9.0)), 0.5, smoothstep(0.018, 0.05, px_)) * 0.4;
      float damp = vn(vec3(along * 0.5, vPos.y * 0.7, 21.0)), old = smoothstep(0.42, 0.7, vn(vPos * 0.62 + 31.0) * 0.72 + vn(vPos * 2.6 + 5.0) * 0.28);
      vec3 grime = mix(vec3(0.62, 0.6, 0.53), vec3(0.75, 0.73, 0.68), vn(vPos * 1.3));
      s.albedo *= mix(vec3(1.0), grime, smoothstep(0.46, 0.78, run) * (0.25 + 0.75 * smoothstep(0.3, 0.75, damp)) * 0.9);
      s.albedo *= mix(vec3(1.0), vec3(0.86, 0.84, 0.8), old) * vec3(0.80, 0.79, 0.77);      /* old lime is no fresh paint: in full sun it must not burn out */
      /* close by one sees the hand: strokes of the lime brush, crossing from field to field, and hair cracks where the coat dried too fast */
      float hand_ = 1.0 - smoothstep(0.0035, 0.011, px_);
      if (hand_ > 0.0) {
        float tilt_ = vn(vPos * 1.15 + 3.0); vec2 q_ = tilt_ > 0.5 ? vec2(along, vPos.y) : vec2(along * 0.82 + vPos.y * 0.57, vPos.y * 0.82 - along * 0.57); float press_ = smoothstep(0.25, 0.7, vn(vPos * 2.3 + 11.0)) * smoothstep(0.0, 0.06, abs(tilt_ - 0.5));
        float s0_ = vnx(vec3(q_.x * 3.6, q_.y * 85.0, 2.0)) + 0.5 * vnx(vec3(q_.x * 7.0, q_.y * 210.0, 4.0)), s1_ = vnx(vec3(q_.x * 3.6, (q_.y + 0.005) * 85.0, 2.0)) + 0.5 * vnx(vec3(q_.x * 7.0, (q_.y + 0.005) * 210.0, 4.0));
        s.N = normalize(s.N + vec3(0.0, s0_ - s1_, 0.0) * 0.26 * press_ * hand_); s.albedo *= mix(1.0, 0.95 + 0.07 * s0_, press_ * hand_);
        float jag_ = vn(vPos * 5.0) * 0.16 + vn(vPos * 17.0) * 0.05, line_ = abs(fract((along * 0.92 + (vPos.y * 0.22 + vn(vec3(along * 0.3, vPos.y * 0.7, 5.0)) * 0.9 + jag_)) * 0.42) - 0.5) / 0.42, hair_ = (1.0 - smoothstep(0.0008, 0.0035, line_)) * smoothstep(0.52, 0.6, vn(vec3(along * 0.4, vPos.y * 1.1, 60.0))); s.albedo *= 1.0 - 0.5 * hair_ * hand_;
      }
      /* a wall of field stones under two coats, hurt by its years (35zc): first the last washes flake, then the smooth coat is off and the brown sandy one shows, then a blunt edge a finger thick and the stones in their mortar. All of it is worked out here at
         the size of a point of the picture, so the edge stays an edge when one stands before it */
      if (vLayer == ${SK.MAT.daub_white.layer} && laid == 2) {
        s.rough = 0.95; float D_ = clamp((vRough + 0.46) / 0.92, 0.0, 1.0), n_ = (vn(vPos * 4.3 + 3.0) - 0.5) * 0.30 + (vn(vPos * 12.0 + 9.0) - 0.5) * 0.17 + (vn(vPos * 37.0) - 0.5) * 0.08, d_ = D_ + n_, w_ = max(0.010, fwidth(d_) * 0.8);
        float wash_ = smoothstep(0.36 - w_, 0.36 + w_, d_ + (vn(vPos * 70.0) - 0.5) * 0.05), off_ = smoothstep(0.50 - w_, 0.50 + w_, d_), bare_ = smoothstep(0.72 - w_, 0.72 + w_, d_);
        vec2 at_ = vec2(along, vPos.y); float grain2_ = vn(vPos * 150.0), peb_ = vn(vPos * 62.0 + 5.0);
        /* an older wash under the last one: yellower, duller, rubbed */
        s.albedo *= mix(vec3(1.0), vec3(0.86, 0.815, 0.735) * (0.94 + 0.12 * peb_), wash_);
        vec3 sand_ = mix(vec3(0.100, 0.077, 0.053), vec3(0.168, 0.134, 0.095), vn(vPos * 2.1 + 7.0) * 0.6 + grain2_ * 0.4) * (0.86 + 0.28 * peb_); sand_ = mix(sand_, vec3(0.23, 0.20, 0.155), smoothstep(0.74, 0.82, vn(vPos * 88.0 + 2.0)) * 0.6);
        float H_ = -0.0035 * wash_ - 0.011 * off_ - 0.020 * bare_ + 0.0022 * off_ * (peb_ + grain2_ * 0.6); vec3 under2_ = sand_;
        if (bare_ > 0.0) { /* stones as they were picked: rows that are no rows, big beside small */
          vec2 g_ = at_ / vec2(0.33, 0.205); g_.y += 0.30 * sin(g_.x * 0.9 + 1.0) * 0.5; g_.x += 0.5 * mod(floor(g_.y), 2.0); vec2 c0_ = floor(g_), id_ = c0_; float f1_ = 9.0, f2_ = 9.0;
          for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 c_ = c0_ + vec2(i, j), o_ = vec2(h21(c_ + 3.7), h21(c_ + 11.3)) * 0.62 + 0.19, e_ = (c_ + o_ - g_) * vec2(1.0, 0.86); e_ = abs(e_); float l_ = pow(pow(e_.x, 2.6) + pow(e_.y, 2.6), 1.0 / 2.6) * (0.86 + 0.28 * h21(c_ + 5.1)); if (l_ < f1_) { f2_ = f1_; f1_ = l_; id_ = c_; } else f2_ = min(f2_, l_); }
          float gap_ = f2_ - f1_ + (vn(vPos * 33.0) - 0.5) * 0.10, face_ = smoothstep(0.05, 0.17, gap_), who_ = h21(id_ + 7.7), hue_ = h21(id_ + 1.9); vec3 rk_ = texture(uAlbedo, vec3(at_ * 1.15 + vec2(who_, hue_) * 3.0, ${SK.MAT.rock.layer}.0)).rgb; float rl_ = dot(rk_, vec3(0.3, 0.6, 0.1)), rs_ = texture(uSurface, vec3(at_ * 1.15 + vec2(who_, hue_) * 3.0, ${SK.MAT.rock.layer}.0)).a;
          vec3 st_ = rl_ * mix(vec3(1.08, 1.0, 0.88), vec3(1.26, 0.98, 0.70), hue_ * hue_) * mix(0.95, 1.65, who_) * mix(0.7, 1.05, rs_); under2_ = mix(sand_ * 0.92, st_, face_); H_ += bare_ * (face_ * (0.013 + 0.008 * smoothstep(0.15, 0.6, gap_)) + (rs_ - 0.5) * 0.007 * face_); s.ao = 1.0; surf.a = mix(surf.a, mix(0.22, 0.75, face_), bare_); }
        s.albedo = mix(s.albedo, mix(sand_, under2_, bare_), off_);
        /* a crack runs from where the coat has let go into the sound wall */
        { vec3 cp_ = vPos * 1.15 + vec3(vn(vPos * 3.0), vn(vPos * 3.0 + 4.0), vn(vPos * 3.0 + 8.0)) * 0.55; float r_ = abs(vn(cp_ + 20.0) - 0.5), wd_ = 0.0020 + px_ * 0.9, cr_ = (1.0 - smoothstep(wd_ * 0.5, wd_ * 1.6, r_)) * smoothstep(0.20, 0.36, D_ + (vn(vPos * 0.8 + 2.0) - 0.5) * 0.3) * (1.0 - off_) * min(1.0, 0.0030 / wd_); s.albedo *= 1.0 - 0.62 * cr_; H_ -= 0.004 * cr_; }
        /* the thickness of it all, as slope; under the upper edge the coat throws a thin shade */
        float nearK_ = 1.0 - smoothstep(0.010, 0.035, px_); if (nearK_ > 0.0) { float hx_ = dFdx(H_), hy_ = dFdy(H_), det_ = dot(dp1, cross(dp2, Ng)); vec3 gr_ = sign(det_) * (hx_ * cross(dp2, Ng) + hy_ * cross(Ng, dp1)); vec3 n3_ = normalize(abs(det_) * Ng - clamp(gr_, -2.0 * abs(det_), 2.0 * abs(det_)) * nearK_); s.N = normalize(s.N + (n3_ - Ng) * 0.9); }
        s.albedo *= 1.0 - 0.34 * off_ * (1.0 - smoothstep(0.50, 0.56, d_)) * (1.0 - bare_) - 0.42 * bare_ * (1.0 - smoothstep(0.72, 0.79, d_));
      }
      if (vLayer == ${SK.MAT.plaster_white.layer}) {
        float m_ = vn(vPos * 0.55 + 71.0) * 0.6 + vn(vPos * 1.9 + 13.0) * 0.27 + vn(vPos * 7.0) * 0.1 + vn(vPos * 31.0) * 0.03, off = smoothstep(0.684, 0.706, m_), thin_ = smoothstep(0.60, 0.69, m_);
        if (thin_ > 0.0) {
          /* first the last coats wear thin, then the clay and straw behind them look out; the broken edge has a finger's thickness, seen as slope, not as a line */
          vec3 clay_ = mix(vec3(0.115, 0.088, 0.060), vec3(0.185, 0.150, 0.108), vn(vPos * 5.0)) * (0.75 + 0.5 * vn(vec3(vPos.x * 60.0, vPos.y * 22.0, vPos.z * 60.0))) * (0.6 + 0.8 * dot(col.rgb, vec3(0.333)) / 0.4);
          s.albedo = mix(s.albedo * mix(vec3(1.0), vec3(0.82, 0.78, 0.7), thin_ * 0.7), clay_, off);
          vec3 e = vec3(0.03, 0.0, 0.0), r = vPos; float up_ = (vnx((r + e.yxy) * 1.9 + 13.0) - vnx((r - e.yxy) * 1.9 + 13.0)) * 0.27 + (vnx((r + e.yxy) * 7.0) - vnx((r - e.yxy) * 7.0)) * 0.1, rt_ = abs(Ng.x) > abs(Ng.z) ? (vnx((r + e.yyx) * 1.9 + 13.0) - vnx((r - e.yyx) * 1.9 + 13.0)) * 0.27 + (vnx((r + e.yyx) * 7.0) - vnx((r - e.yyx) * 7.0)) * 0.1 : (vnx((r + e.xyy) * 1.9 + 13.0) - vnx((r - e.xyy) * 1.9 + 13.0)) * 0.27 + (vnx((r + e.xyy) * 7.0) - vnx((r - e.xyy) * 7.0)) * 0.1;
          float rim = off * (1.0 - off) * 4.0; s.N = normalize(s.N + (vec3(0.0, up_, 0.0) + (abs(Ng.x) > abs(Ng.z) ? vec3(0.0, 0.0, rt_) : vec3(rt_, 0.0, 0.0))) * rim * 7.0); surf.a = mix(surf.a, 0.42, rim * 0.6);
        }
      }
    }
    if (vLayer == ${SK.MAT.stone_rubble.layer} && Ng.y > 0.1) {
      /* moss and yellow lichen on the weather side of old stones, thickest in the joints */
      float m_ = vn(vPos * 2.6) * 0.5 + vn(vPos * 9.0 + 4.0) * 0.3 + vn(vPos * 27.0) * 0.2 + (0.5 - surf.a) * 0.22;
      float k_ = smoothstep(0.46, 0.62, m_) * smoothstep(0.1, 0.65, Ng.y);
      s.albedo = mix(s.albedo, mix(vec3(0.05, 0.062, 0.018), vec3(0.1, 0.105, 0.036), vn(vPos * 40.0)), k_ * 0.82); s.rough = mix(s.rough, 0.97, k_);
    }
    s.metal = info.w; if (laid == 1 && vLayer == ${SK.MAT.iron.layer}) { dry_ = true; /* and the rule for the yard below, that no paint is blacker than charcoal, is not for it: it made black iron in a room fourteen times lighter, white as paper */ float k_ = max(smoothstep(0.07, 0.12, vRough), smoothstep(0.98, 1.15, dot(vColor, vec3(0.3, 0.6, 0.1)))); /* scoured steel says so, hinges and bands are black */ s.metal = 0.0; s.albedo = mix(vec3(0.052, 0.041, 0.031), vec3(0.088, 0.080, 0.070), k_) * (0.85 + 0.22 * vn(vPos * 70.0) + 0.12 * vn(vPos * 13.0)); s.rough = mix(0.66, 0.34, k_); }      /* black iron from the forge, under its skin of scale and grease: it shines a little and is no mirror */
    s.thin = (vFlags & 2) != 0 ? 0.6 : 0.0;
    s.ao = vAo * mix(dry_ ? 0.72 : 0.30, 1.0, smoothstep(0.04, 0.58, surf.a));      /* joints, cracks and the gaps between planks are dark */
    /* but that dark was worked into the things once for all, the same in sun and in shade, and the picture finds every corner for itself besides (09). Taken twice it lay between logs, boards and stones as soot. Indoors it was put away on 15 December, here on the 16th */
    if (!dry_ && s.thin < 0.02 && uSwap != 40) { float land_ = sk_openLand(vPos.xz); s.ao = mix(1.0, s.ao, mix(1.0, K_bakedShade, land_));
      /* and no paint is blacker than charcoal. The inside of sheds, joists and boards behind boards were tinted down till they threw back 2 parts of a thousand; old smoked wood gives 40 to 60. No light could have shown them.
         The whole piece is brought up by its own colour, so the drawing in it stays as it was; only the blackest cracks get a little besides */
      float body_ = dot(textureLod(uAlbedo, vec3(0.5, 0.5, float(vLayer)), 9.0).rgb * vColor, vec3(0.2126, 0.7152, 0.0722)); s.albedo = s.albedo * mix(1.0, clamp(pow(K_leastPaint / max(body_, 1e-4), 0.85), 1.0, 14.0), land_) + vec3(0.0072, 0.0060, 0.0048) * land_; }
  }
  /* cut-out leaves lie many deep, and each takes the light-footed shadow read: the full
     soft-edge search costs several times as much and cannot be told apart on them */
  /* straw on a roof is no herb: it lies on its slope and takes the light from there, and old straw is grey */
  if ((vFlags & 3) == 1 && (vFlags & 128) == 0) { s.albedo = mix(s.albedo, dot(s.albedo, vec3(0.3, 0.6, 0.1)) * vec3(1.10, 1.0, 0.80), 0.82); s.thin = 0.0; s.rough = 0.97; s.Ng = normalize(mix(s.Ng, vec3(0.0, 1.0, 0.0), 0.12)); s.N = normalize(mix(s.N, vec3(0.0, 1.0, 0.0), 0.08)); }
  /* looked at aslant, towards the sun, a coat of straw shows the shaded side of every stalk: it never gleams like a wet road */
  if ((vFlags & 3) == 1 || ((vFlags & 1) == 0 && vLayer == ${SK.MAT.thatch.layer})) { vec3 V_ = normalize(uCamPos - vPos); s.N = normalize(s.N + V_ * 0.55 * smoothstep(0.5, 0.0, dot(s.Ng, V_)) * smoothstep(-0.35, 0.05, s.Ng.y)); s.rough = 1.0; }
  if ((vFlags & 1) == 0 && vLayer == ${SK.MAT.thatch.layer}) { float dn_ = smoothstep(0.35, -0.35, s.Ng.y); s.albedo = mix(s.albedo, dot(s.albedo, vec3(0.3, 0.6, 0.1)) * mix(vec3(1.30, 1.0, 0.60), vec3(0.98, 1.0, 0.72), smoothstep(-0.1, -0.7, s.Ng.y)) * 0.90, 0.82 * dn_); }      /* the underside of the eave: dull and dark, not lit orange by the yard below */      /* not under the eave: straw facing the ground stays in its shade */
  else if ((vFlags & 1) != 0) { s.albedo = mix(s.albedo, dot(s.albedo, vec3(0.3, 0.6, 0.1)) * vec3(1.15, 0.97, 0.5), 0.85 * smoothstep(1.2, 1.5, s.albedo.r / max(s.albedo.g, 1e-3))); s.Ng = vec3(0.0, 1.0, 0.0); s.N = normalize(mix(s.N, s.Ng, 0.6)); }      /* herbs take the light as the sward round them does */
  s.rough = sk_calm(s.N, s.rough);
  /* The butt of a shingle three fingers thick, from across the valley: far thinner than a point of the screen. Black, it came and went from picture to picture as dots crawling over the roof. So the thinner it gets
     against a point, the more it is simply the roof: the slope it lies on, and its colour */
  if (vLayer == ${SK.MAT.endgrain.layer} && s.Ng.y < -0.2 && s.Ng.y > -0.98) { float thin_ = smoothstep(0.015, 0.06, max(length(dFdx(vPos)), length(dFdy(vPos)))); vec2 h_ = normalize(s.Ng.xz); vec3 roof_ = vec3(h_ * -s.Ng.y, sqrt(max(1.0 - s.Ng.y * s.Ng.y, 0.0))).xzy; s.N = normalize(mix(s.N, roof_, thin_)); s.Ng = normalize(mix(s.Ng, roof_, thin_)); s.ao = mix(s.ao, 0.9, thin_); s.albedo *= mix(1.0, 1.55, thin_); }
  sk_plate(s, 1.0, (vFlags & 8) != 0 ? 6 : (vFlags & 3) == 1 ? 0 : (vFlags & 1) != 0 ? 8 : 0);      /* and it is a thick, dull, solid coat: no light comes through it as through leaves */
}`;

  const FS_DEPTH = `
uniform highp sampler2DArray uFoliage;
in vec2 vUv;
flat in int vLayer;
flat in int vFlags;
void main(){
  if ((vFlags & 1) != 0 && texture(uFoliage, vec3(vUv, float(vLayer))).a < 0.5) discard;
}`;

  /* The weave: light worked out at one point in four (07, THE LOOM) is carried to the other three. Each point asks the four nearest that were lit: of the same kind, as deep, turned alike, as open to the sky.
     Their light is taken with their colour divided out and given this point's own colour; a solid thing gets the sun by its own slope, so bark, stone and earth keep every furrow. At rest another point of the
     four is lit in each picture, and the pass that gathers pictures ends at the full truth. sameness before nearness: a leaf never takes the light of the sky or the ground behind it */
  const FS_WEAVE = () => SK.GLSL_FRAME + '\n' + SK.GLSL_LIGHTING + '\n' + SK.GLSL_SPOT + `
uniform mediump sampler2D uG0, uG1, uG2; uniform highp sampler2D uGZ, uThread; uniform mat4 uBack; uniform vec2 uDeep; uniform int uCrown;
out vec4 outColor;      /* (the few points with no neighbour like them were lit once more by themselves: a scattered tenth of the points cost as much as all of them, for a card works in squares; and the eye saw no difference) */
vec3 unfold(vec2 p){ p = p * 2.0 - 1.0; vec3 n = vec3(p, 1.0 - abs(p.x) - abs(p.y)); float t = max(-n.z, 0.0); n.x += n.x >= 0.0 ? -t : t; n.y += n.y >= 0.0 ? -t : t; return normalize(n); }
int sort_(ivec2 p, vec4 b){ return uCrown == 1 ? int(floor(floor(b.w * 255.0 + 0.5) / 64.0)) : int(texelFetch(uG2, p, 0).a * 255.0 + 0.5) & 15; }
float deep_(ivec2 p){ return uDeep.y / (texelFetch(uGZ, p, 0).r * 2.0 - 1.0 + uDeep.x); }
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy); vec4 a = texelFetch(uG0, p, 0); if (a.a <= 0.0) discard;
  vec4 b = texelFetch(uG1, p, 0), c = texelFetch(uG2, p, 0); ivec2 from = p - uLoom.zw, t0 = ivec2(floor(vec2(from) / vec2(uLoom.xy))), size = textureSize(uThread, 0); vec3 A = a.rgb * a.rgb, lit;
  float z = texelFetch(uGZ, p, 0).r, d = uDeep.y / (z * 2.0 - 1.0 + uDeep.x); const float E_ = 0.012;
  if (t0 * uLoom.xy == from && all(greaterThanEqual(t0, ivec2(0))) && all(lessThan(t0, size))) lit = texelFetch(uThread, t0, 0).rgb;
  else {
    int kind = sort_(p, b); vec3 N = unfold(b.xy); bool solid = uCrown == 1 ? kind == 0 : kind <= 3 || kind == 12 || kind == 13; float own = uCrown == 1 ? b.z : c.b, NoL = max(dot(N, uSunDir), 0.0), give = 0.010 + min(d * 0.0007, 0.05);
    vec3 sum = vec3(0.0), rest = vec3(0.0); float all_ = 0.0, left = 0.0;
    for (int i = 0; i < 4; i++) {
      ivec2 t = clamp(t0 + ivec2(i & 1, i >> 1), ivec2(0), size - 1), s = t * uLoom.xy + uLoom.zw; vec4 a_ = texelFetch(uG0, s, 0); if (a_.a <= 0.0) continue;
      vec4 b_ = texelFetch(uG1, s, 0), l = texelFetch(uThread, t, 0); vec3 N_ = unfold(b_.xy), B = a_.rgb * a_.rgb, g; bool same = sort_(s, b_) == kind; float d_ = deep_(s), off = abs(d_ - d) / d, own_ = uCrown == 1 ? b_.z : texelFetch(uG2, s, 0).b; vec2 q = vec2(s - p);
      /* what falls on it is parted in two: the sun, by the slope and the own shade of either point, and all the rest, by how open each lies and how far it looks up. So every crumb, furrow and blade keeps its own light and dark */
      if (same) {
        float hers = solid ? max(dot(N_, uSunDir), 0.0) : max(dot(N_, uSunDir), 0.0) * 0.6 + 0.2, mine = solid ? NoL : NoL * 0.6 + 0.2; vec3 S = uSunColor * l.a * 0.3183, sun_ = min(B * S * hers, l.rgb * (solid ? 0.92 : 0.65));
        float open_ = clamp((0.05 + a.a) / (0.05 + a_.a), 0.2, 4.0) * (0.6 + 0.4 * N.y) / (0.6 + 0.4 * N_.y); vec3 tint = (A + E_) / (B + E_);
        g = (l.rgb - sun_) * tint * (solid ? open_ : sqrt(open_)) + (solid && hers < 0.04 ? A * S * NoL : sun_ * tint * min(mine / max(hers, 0.04), 4.0)) * min((own + 0.03) / (own_ + 0.03), 4.0);
      }
      else g = l.rgb / (B + E_) * (A + E_);
      float w = exp(-dot(q, q) * 0.30); left += w * (same ? 1.0 : 0.04) / (0.02 + off); rest += g * w * (same ? 1.0 : 0.04) / (0.02 + off);
      if (!same) continue; float turn = max(dot(N, N_), 0.0); turn *= turn; w *= exp(-off / give) * ((solid ? turn * turn : turn) + 0.02) * exp(-abs(own_ - own) * (solid ? 1.2 : 3.0) - abs(a_.a - a.a) * (solid ? 0.7 : 1.4)); sum += g * w; all_ += w;
    }
    lit = all_ > 0.004 ? sum / all_ : left > 0.0 ? rest / left : A * 0.2;
  }
  vec4 w = uBack * vec4(((vec2(p) + 0.5) / vec2(textureSize(uGZ, 0))) * 2.0 - 1.0, z * 2.0 - 1.0, 1.0); vec2 q = floor((uCrown == 1 ? c.xy : b.zw) * 255.0 + 0.5);
  outColor = vec4(sk_fog(lit, w.xyz / w.w), uCrown == 1 || (int(c.a * 255.0 + 0.5) & 15) >= 10 ? 2.0 + q.x * 45.0 + q.y : 1.0);
}`;
  /* (the turn moves on by one every four pictures: the trembling of the picture runs in halves and quarters too, and in step with it the even rows always met a stem's edge on its left half and the odd on its right. Every stem had teeth like a comb) */
  const SPOTS = [[0, 0], [1, 1], [1, 0], [0, 1]];
  SK.createRenderer = (gl, canvas) => {
    const lighting = SK.createLighting(gl);
    const sky = SK.createSky(gl);
    const post = SK.createPost(gl), world = SK.createWorldLight(gl), nearLight = SK.createNearLight(gl, world), nooks = SK.createNooks(gl);
    const programs = {
      lit: new SK.Program(gl, VS, FS, 'standard'),
      litInst: new SK.Program(gl, '#define INSTANCED\n' + VS, FS, 'standard-instanced'),
      /* the same without a single `discard`: the chip then settles what hides what before it works out any light,
         and a wall behind a wall costs nothing */
      light: [0, 1].map((n) => new SK.Program(gl, SK.VS_FULL || `void main(){ vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0); gl_Position = vec4(p, 0.0, 1.0); }`, (SK.PERF && SK.PERF.noCrownsMain ? '#define NO_CROWNS\n' : '') + (n ? '#define SK_TOUCH\n' : '#define NO_ROOMS\n#define NO_LAMPS\n') + (SK.PARTSOFT ? '#define SOFT_HERE\n' : '') + SK.GLSL_PLATE_LIGHT(), 'plate-light')),
      /* the same by sorts (07, GLSL_PLATE_PART): [indoors or not][1 solid, 2 blades, 3 herbs, 4 the rest] */
      sort: new SK.Program(gl, `void main(){ vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0); gl_Position = vec4(p, 0.0, 1.0); }`, SK.GLSL_PLATE_SORT(), 'plate-sort'),
      parts: [0, 1].map((n) => [0, 1, 2, 3, 4].map((k) => k && new SK.Program(gl, `void main(){ vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0); gl_Position = vec4(p, 0.0, 1.0); }`, (n ? '#define SK_TOUCH\n' : '#define NO_ROOMS\n#define NO_LAMPS\n') + (SK.PARTSOFT && k === 1 ? '#define SOFT_HERE\n' : '') + SK.GLSL_PLATE_PART(k), 'plate-light-' + k))),
      soft: SK.PARTSOFT && new SK.Program(gl, `void main(){ vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0); gl_Position = vec4(p, 0.0, 1.0); }`, '#define NO_ROOMS\n#define NO_LAMPS\n#define SOFT_ONLY\n' + SK.GLSL_PLATE_LIGHT(), 'soft-light'),
      weave: new SK.Program(gl, SK.GLSL_FULLSCREEN_VS, FS_WEAVE(), 'weave'),
      litSolid: new SK.Program(gl, '#define INSTANCED\n' + VS, '#define SOLID\n' + FS, 'standard-solid'), depthSolid: new SK.Program(gl, '#define INSTANCED\n' + VS, 'void main(){}', 'depth-solid'),
      depth: new SK.Program(gl, VS, FS_DEPTH, 'depth'),
      depthInst: new SK.Program(gl, '#define INSTANCED\n' + VS, FS_DEPTH, 'depth-instanced'),
    };
    const matInfo = new Float32Array(MAX_MATS * 4);
    SK.MATERIALS.forEach((m, i) => matInfo.set([1 / m.size, m.rough, m.normal, m.metal || 0], i * 4));

    const objects = [], customs = [];
    const identity = SK.m4.create();
    let textures = null;

    /* ---------- geometry ---------- */
    const upload = (geo) => {
      if (geo.vbo) return geo;
      const vbo = gl.createBuffer(), ibo = gl.createBuffer();
      gl.bindVertexArray(null);
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, SK.packPoints(geo.vertices), gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
      /* Half the room where the corners can be told apart by two bytes. The last number, 65535, means "start anew" to the card and is never used */
      const few = geo.vertices.byteLength / SK.STRIDE <= 65535;
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, few ? Uint16Array.from(geo.indices) : geo.indices, gl.STATIC_DRAW);
      geo.vbo = vbo; geo.ibo = ibo; geo.type = few ? gl.UNSIGNED_SHORT : gl.UNSIGNED_INT; geo.wide = few ? 2 : 4;
      return geo;
    };
    const makeVao = (geo, instances) => {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, geo.vbo);
      const S = 24;
      const at = (loc, size, type, norm, off) => { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, type, norm, S, off); };
      at(0, 4, gl.SHORT, false, 0); at(1, 4, gl.BYTE, true, 8); at(2, 2, gl.SHORT, true, 12); at(3, 4, gl.UNSIGNED_BYTE, true, 16); at(4, 4, gl.UNSIGNED_BYTE, true, 20);
      if (instances) {
        gl.bindBuffer(gl.ARRAY_BUFFER, instances);
        for (let c = 0; c < 5; c++) { gl.enableVertexAttribArray(5 + c); gl.vertexAttribPointer(5 + c, 4, gl.FLOAT, false, 80, c * 16); gl.vertexAttribDivisor(5 + c, 1); }
      }
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, geo.ibo);
      gl.bindVertexArray(null);
      return vao;
    };
    const transformBounds = (b, m) => {
      const min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9];
      for (let c = 0; c < 8; c++) {
        const p = SK.m4.transformPoint(m, [c & 1 ? b.max[0] : b.min[0], c & 2 ? b.max[1] : b.min[1], c & 4 ? b.max[2] : b.min[2]]);
        for (let a = 0; a < 3; a++) { if (p[a] < min[a]) min[a] = p[a]; if (p[a] > max[a]) max[a] = p[a]; }
      }
      return { min, max };
    };

    /* ---------- targets ---------- */
    let full = null, targets = null, size = [1, 1], samples = 4, wentLast = false;
    /* One set of sheets, with every point of the screen, always: the owner will not have fewer, not even on the move */
    const resize = (w, h) => {
      samples = 1; if (targets) targets.drop(); size = [w, h];   /* edges are smoothed over time, never by drawing every leaf four times */
      targets = sheets(w, h); post.resize(w, h);
    };
    const sheets = (w, h) => {
      const pair = () => {
        gl.activeTexture(gl.TEXTURE15);
        const c = SK.glx.texture(gl, { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, width: w, height: h });
        const d = SK.glx.texture(gl, { internal: gl.DEPTH_COMPONENT24, format: gl.DEPTH_COMPONENT, type: gl.UNSIGNED_INT, width: w, height: h, filter: gl.NEAREST });
        gl.bindTexture(gl.TEXTURE_2D, null);
        const fbo = SK.glx.framebuffer(gl, () => { gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, c, 0); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, d, 0); });
        return { color: c, depth: d, fbo };
      };
      const resolve = pair(), copy = pair();
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      /* what a leaf is, not how it is lit: three small pictures that share the scene's depth. The
         light is worked out afterwards, once for every pixel, however many leaves lie behind it */
      gl.activeTexture(gl.TEXTURE15);
      const plates = [0, 1, 2].map(() => SK.glx.texture(gl, { width: w, height: h, filter: gl.NEAREST })); gl.bindTexture(gl.TEXTURE_2D, null);
      const plateFbo = SK.glx.framebuffer(gl, () => { plates.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0)); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, resolve.depth, 0); gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1, gl.COLOR_ATTACHMENT2]); });
      const flatFbo = SK.glx.framebuffer(gl, () => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, resolve.color, 0));
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      const tw = (w + 1) >> 1, th = (h + 1) >> 1; gl.activeTexture(gl.TEXTURE15); const thread = SK.glx.texture(gl, { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, width: tw, height: th, filter: gl.NEAREST }); gl.bindTexture(gl.TEXTURE_2D, null);
      const threadFbo = SK.glx.framebuffer(gl, () => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, thread, 0)); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      /* the soft light of solid things at half the size (07, THE SOFT LIGHT): three sheets */
      gl.activeTexture(gl.TEXTURE15); const soft = SK.glx.texture(gl, { target: gl.TEXTURE_2D_ARRAY, internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, width: tw, height: th, depth: 3, filter: gl.NEAREST }); gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
      const softFbo = SK.glx.framebuffer(gl, () => { for (let i = 0; i < 3; i++) gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, soft, 0, i); gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1, gl.COLOR_ATTACHMENT2]); }); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      /* the sun by itself (07, GLSL_SUN_OWN): what was known of it, and what is being asked */
      const suns = [0, 1].map(() => { gl.activeTexture(gl.TEXTURE15); const tex = SK.glx.texture(gl, { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, width: tw, height: th, filter: gl.NEAREST }); gl.bindTexture(gl.TEXTURE_2D, null); return { tex, fbo: SK.glx.framebuffer(gl, () => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0)) }; }); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return {
        kept_: [null, null], sorted(low) { const i = low ? 1 : 0; if (!this.kept_[i]) { const rb = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT32F, low ? tw : w, low ? th : h); gl.bindRenderbuffer(gl.RENDERBUFFER, null); this.kept_[i] = { rb, fbo: SK.glx.framebuffer(gl, () => { gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, low ? thread : resolve.color, 0); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb); }) }; } return this.kept_[i].fbo; },
        suns, sunReady: false, msaa: resolve.fbo, resolve, copy, plates, plateFbo, flatFbo, thread, threadFbo, tw, th, soft, softFbo,
        drop() { gl.deleteTexture(soft); gl.deleteFramebuffer(softFbo); for (const q of this.kept_) if (q) { gl.deleteRenderbuffer(q.rb); gl.deleteFramebuffer(q.fbo); } for (const q of suns) { gl.deleteTexture(q.tex); gl.deleteFramebuffer(q.fbo); } plates.forEach((t) => gl.deleteTexture(t)); gl.deleteTexture(thread); gl.deleteFramebuffer(threadFbo); gl.deleteFramebuffer(plateFbo); gl.deleteFramebuffer(flatFbo); for (const p of [resolve, copy]) { gl.deleteTexture(p.color); gl.deleteTexture(p.depth); gl.deleteFramebuffer(p.fbo); } },
      };
    };
    const PARTS = { things: 1.3, crowns: 8, light: 8.5, sky: 5.7, terrain: 5.5, plants: 6.5, fern: 5, grass: 4.2, rocks: 2.6, deadwood: 3.2, models: 0.5 };
    const blit = (from, to) => {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to);
      gl.blitFramebuffer(0, 0, size[0], size[1], 0, 0, size[0], size[1], gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.blitFramebuffer(0, 0, size[0], size[1], 0, 0, size[0], size[1], gl.DEPTH_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
    };

    const stats = { drawCalls: 0, triangles: 0, shadowCalls: 0, shadowTriangles: 0, objects: 0 };
    /* the sun by itself (07, GLSL_SUN_OWN): its three programs are made the first time they are wanted */
    let sunP_ = null; const sunPrograms = () => sunP_ || (sunP_ = { light: [0, 1].map((n) => new SK.Program(gl, `void main(){ vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0); gl_Position = vec4(p, 0.0, 1.0); }`, (n ? '#define SK_TOUCH\n' : '#define NO_ROOMS\n#define NO_LAMPS\n') + '#define SUN_OWN\n' + SK.GLSL_PLATE_LIGHT(), 'plate-light-own')), own: new SK.Program(gl, SK.GLSL_FULLSCREEN_VS, '#define NO_ROOMS\n#define NO_LAMPS\n' + SK.GLSL_SUN_OWN(), 'sun-own'), even: new SK.Program(gl, SK.GLSL_FULLSCREEN_VS, SK.GLSL_SUN_EVEN(), 'sun-even') });
    /* kept from picture to picture, so that painting one allocates no matrices and no planes: each is good until the next picture begins */
    const shiftedProj = new Float32Array(16), shiftedVP = SK.m4.create(), aheadProj = new Float32Array(16), aheadVP = SK.m4.create(), backVP = SK.m4.create(), backOwn = SK.m4.create(), eyePlanes = SK.m4.sixPlanes(), sunPlanes = SK.m4.sixPlanes(), aheadPlanes = SK.m4.sixPlanes(), inSight = [], nearer = (a, b) => a.dist - b.dist;
    const sunVP = SK.m4.create(); let frameNow = null, tick = 0, lastEye = null, lastAhead = null; let olderAhead = null;

    const engine = {
      prof: SK.createProfiler(gl), gl, lighting, sky, world, stats, programs, matInfo, upload, makeVao,
      get size() { return size; },
      get samples() { return samples; },
      objects, customs, eyeNow: () => post.eyeNow(), eyeSees: () => post.eyeSees(), nooks,
      resize,
      setTextures(t) { textures = t; },
      get textures() { return textures; },

      /* add(geometry or builder, opts): name, instances (Float32Array, 20 per instance:
         column-major mat4 + tint rgba), castShadow (true | 'near' | false), maxDistance,
         lod { geo, distance }, windAmp (metres the tips move, 0 = still), tint, model,
         twoSided (default: true for foliage-only meshes) */
      add(geo, opts) {
        const o = opts || {};
        const data = upload(geo.build ? geo.build() : geo);
        const low = o.lod ? upload(o.lod.geo.build ? o.lod.geo.build() : o.lod.geo) : null;
        const obj = {
          name: o.name || '', geo: data, low, lodDistance: o.lod ? o.lod.distance : 0, model: o.model || identity,
          castShadow: o.castShadow === undefined ? true : o.castShadow, maxDistance: o.maxDistance || 0,
          windAmp: o.windAmp === undefined ? 0.06 : o.windAmp, tint: o.tint || [1, 1, 1, 1], twoSided: o.twoSided !== false,
          visible: true, instances: null, instanceCount: 0, vao: null, lowVao: null, bounds: null, dist: 0,
        };
        if (o.instances) {
          obj.instances = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, obj.instances);
          gl.bufferData(gl.ARRAY_BUFFER, o.instances, gl.STATIC_DRAW);
          obj.instanceCount = o.instances.length / 20;
          obj.instanceData = o.instances;
          const min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9];
          for (let i = 0; i < obj.instanceCount; i++) {
            const b = transformBounds(data.bounds, o.instances.subarray(i * 20, i * 20 + 16));
            for (let a = 0; a < 3; a++) { min[a] = Math.min(min[a], b.min[a]); max[a] = Math.max(max[a], b.max[a]); }
          }
          obj.bounds = { min, max };
        } else obj.bounds = o.model ? transformBounds(data.bounds, o.model) : data.bounds;
        obj.vao = makeVao(data, obj.instances);
        if (low) obj.lowVao = makeVao(low, obj.instances);
        objects.push(obj);
        return obj;
      },
      /* a thing with its own shader: { name, layer: 'opaque' | 'transparent', bounds | null,
         castShadow, draw(frame), drawShadow(frame, lightViewProj, cascadeIndex) } */
      addCustom(c) { customs.push(Object.assign({ layer: 'opaque', visible: true }, c)); /* the ground goes last: what stands on it hides most of it, and it is the dearest to paint */ customs.sort((a, b) => (a.late ? 1 : 0) - (b.late ? 1 : 0)); return c; },
      /* set the camera and every lighting uniform on a custom program (call after use()) */
      bindFrame(p) {
        const f = frameNow;
        p.set('uViewProj', f.viewProj).set('uCamPos', f.camPos).set('uTime', f.time).set('uStep', f.aa !== 'temporal' || f.cut ? 0 : f.dt || 0).set('uScreen', size).set('uWind', f.wind).set('uCardBias', f.cardBias).set('uGrain', f.aa !== 'temporal' ? 0 : (f.tick % 32) * 5.588238);
        lighting.setUniforms(p, f);
      },
      /* draw what things are into the plates, then call light() to paint them into the scene */
      plates() { gl.bindFramebuffer(gl.FRAMEBUFFER, targets.plateFbo); if (SK.PERF && SK.PERF.overdraw) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); } else gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]); },
      /* The light is worked out at one point in four, a different one with each picture, and the other three are woven in from their neighbours until their own turn comes: four pictures make it whole.
         That holds while one stands. On the move the temporal pass keeps two pictures and no more (09, ON THE MOVE), so half the points of a blade of grass wore the light of the ground behind it: moving grass
         went dark and speckled (owner, 18 December). So wherever every point of the screen is drawn, every point works out its own light, always; measured on an RTX 5080 at Ultra, 7.7 ms a picture became 8.7.
         Not only on the move, as it was for an hour: the two ways do not look quite alike, and going from one to the other at every step taken and every step ended was a flicker of its own.
         Drawn with fewer points than the screen has (Medium, the phone) many pictures are gathered on the move as well, and the weaving stays */
      loom() { const whole = frameNow && !frameNow.few && SK.LOOMGO !== 1, low = !(SK.CHECK || SK.SHOW || SK.SWAP || SK.NOLOOM || whole), tick_ = frameNow.tick || 0, at = SPOTS[frameNow.aa === 'temporal' ? (tick_ + (tick_ >> 2)) & 3 : 0]; return low ? [2, 2, at[0], at[1]] : [1, 1, 0, 0]; },
      /* the sun by itself, for all that light() is about to light; false: every point must ask for itself */
      sunOwn(unit) {
        const loom = engine.loom(), on = loom[0] > 1 && SK.LIGHT.values[SK.LIGHT.names.indexOf('ownSun')] > 0.5; if (!on) { targets.sunReady = false; return false; }
        const [was, now] = targets.suns, put = (p) => { p.use(); engine.bindFrame(p); p.set('uG0', unit).set('uG1', unit + 1).set('uG2', unit + 2).set('uGZ', unit + 3).set('uSunWas', 9).set('uLoom', loom); return p; }, from = (t) => { gl.activeTexture(gl.TEXTURE9); gl.bindTexture(gl.TEXTURE_2D, t ? t.tex : null); };
        gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.disable(gl.CULL_FACE); if (!full) full = gl.createVertexArray(); gl.bindVertexArray(full); gl.viewport(0, 0, targets.tw, targets.th);
        targets.plates.forEach((t, i) => { gl.activeTexture(gl.TEXTURE0 + unit + i); gl.bindTexture(gl.TEXTURE_2D, t); }); gl.activeTexture(gl.TEXTURE0 + unit + 3); gl.bindTexture(gl.TEXTURE_2D, targets.resolve.depth);
        from(was); gl.bindFramebuffer(gl.FRAMEBUFFER, now.fbo); put(sunPrograms().own).set('uBack', SK.m4.invert(backOwn, frameNow.viewProj)).set('uWasVP', sunVP).set('uSunKept', targets.sunReady && !frameNow.cut && !frameNow.forceShadows ? 1 : 0).set('uSunLong', SK.LIGHT.values[SK.LIGHT.names.indexOf('sunLong')]).set('uTurn', frameNow.tick || 0); gl.drawArrays(gl.TRIANGLES, 0, 3);
        from(now); gl.bindFramebuffer(gl.FRAMEBUFFER, was.fbo); put(sunPrograms().even).set('uApart', [1, 2, 1, 4][(frameNow.tick || 0) & 3]); gl.drawArrays(gl.TRIANGLES, 0, 3); from(null); sunVP.set(frameNow.viewProj); targets.sunReady = true;
        for (let i = 0; i < 4; i++) { gl.activeTexture(gl.TEXTURE0 + unit + i); gl.bindTexture(gl.TEXTURE_2D, null); } gl.viewport(0, 0, size[0], size[1]); gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, targets.msaa); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); return true;
      },
      /* what falls on solid things from all round, at one point in four: before light(), which brings it up */
      softly(unit, dress) {
        const p = programs.soft; p.use(); engine.bindFrame(p); dress(p); gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND); if (!full) full = gl.createVertexArray(); gl.bindVertexArray(full);
        targets.plates.forEach((t, i) => { gl.activeTexture(gl.TEXTURE0 + unit + i); gl.bindTexture(gl.TEXTURE_2D, t); }); gl.activeTexture(gl.TEXTURE0 + unit + 3); gl.bindTexture(gl.TEXTURE_2D, targets.resolve.depth);
        nooks.bind(p); p.set('uG0', unit).set('uG1', unit + 1).set('uG2', unit + 2).set('uGZ', unit + 3).set('uLoom', [2, 2, 0, 0]); gl.bindFramebuffer(gl.FRAMEBUFFER, targets.softFbo); gl.viewport(0, 0, targets.tw, targets.th); gl.drawArrays(gl.TRIANGLES, 0, 3);
        nooks.unbind(); for (let i = 0; i < 4; i++) { gl.activeTexture(gl.TEXTURE0 + unit + i); gl.bindTexture(gl.TEXTURE_2D, null); } gl.viewport(0, 0, size[0], size[1]); gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, targets.msaa); gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
      },
      /* part: light only some of the points. First a program that sorts them ({ sorts: true }) gives each a depth of its own making, on a sheet kept for that; then one program for each sort is drawn at its depth
         ({ at }), and the card passes over every other point without running it. The scene's own depth is only read here, so it is never in the way */
      light(program, unit, skip, boxes, more, part) {
        const loom = engine.loom(), low = loom[0] > 1; frameNow.loom = loom;
        const strokes = (k) => { if (!boxes) { gl.drawArrays(gl.TRIANGLES, 0, 3); return; } gl.enable(gl.SCISSOR_TEST); for (const q of boxes) { const x = Math.floor(q[0] / k), y = Math.floor(q[1] / k); gl.scissor(x, y, Math.ceil(q[2] / k) - x, Math.ceil(q[3] / k) - y); gl.drawArrays(gl.TRIANGLES, 0, 3); } gl.disable(gl.SCISSOR_TEST); };
        const plates_ = (p) => p.set('uG0', unit).set('uG1', unit + 1).set('uG2', unit + 2).set('uGZ', unit + 3);
        gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.disable(gl.CULL_FACE); if (!full) full = gl.createVertexArray(); gl.bindVertexArray(full);
        targets.plates.forEach((t, i) => { gl.activeTexture(gl.TEXTURE0 + unit + i); gl.bindTexture(gl.TEXTURE_2D, t); }); gl.activeTexture(gl.TEXTURE0 + unit + 3); gl.bindTexture(gl.TEXTURE_2D, targets.resolve.depth);
        nooks.bind(program); plates_(program).set('uLoom', loom); gl.bindFramebuffer(gl.FRAMEBUFFER, part ? targets.sorted(low) : low ? targets.threadFbo : targets.flatFbo); if (low) gl.viewport(0, 0, targets.tw, targets.th);
        if (part) { gl.enable(gl.DEPTH_TEST); gl.depthFunc(part.sorts ? gl.ALWAYS : gl.EQUAL); gl.depthMask(!!part.sorts); if (!part.sorts) gl.depthRange(part.at, part.at); }
        if (!skip) strokes(low ? 2 : 1);
        if (part) { gl.depthRange(0, 1); gl.disable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.depthMask(false); }
        if (low) {
          if (!more) {
            if (SK.PROFWEAVE) engine.prof.mark('weave'); nooks.unbind(); const p = programs.weave; gl.bindFramebuffer(gl.FRAMEBUFFER, targets.flatFbo); gl.viewport(0, 0, size[0], size[1]); p.use(); engine.bindFrame(p); gl.activeTexture(gl.TEXTURE9); gl.bindTexture(gl.TEXTURE_2D, targets.thread);
            plates_(p).set('uThread', 9).set('uLoom', loom).set('uBack', SK.m4.invert(backOwn, frameNow.viewProj)).set('uDeep', [frameNow.proj[10], frameNow.proj[14]]).set('uCrown', boxes ? 0 : 1);
            if (!skip) gl.drawArrays(gl.TRIANGLES, 0, 3); gl.activeTexture(gl.TEXTURE9); gl.bindTexture(gl.TEXTURE_2D, null);
          }
        }
        nooks.unbind(); for (let i = 0; i < 4; i++) { gl.activeTexture(gl.TEXTURE0 + unit + i); gl.bindTexture(gl.TEXTURE_2D, null); }
        gl.viewport(0, 0, size[0], size[1]); gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, targets.msaa); gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
      },
      /* the light itself, before air, lens and film, at so many points: for measuring (tools/veg). what: 0 to 2 the plates, -1 the light */
      peek(what, w, h) {
        const fb = gl.createFramebuffer(), small = gl.createFramebuffer(), tex = gl.createTexture(), light = what < 0; gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, light ? gl.RGBA16F : gl.RGBA8, w, h);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, small); gl.framebufferTexture2D(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
        if (light) gl.bindFramebuffer(gl.READ_FRAMEBUFFER, targets.flatFbo); else { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, targets.plates[what], 0); }
        gl.blitFramebuffer(0, 0, size[0], size[1], 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, small);
        const out = light ? new Float32Array(w * h * 4) : new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, light ? gl.FLOAT : gl.UNSIGNED_BYTE, out); const bad = gl.getError();
        gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, null); gl.deleteFramebuffer(fb); gl.deleteFramebuffer(small); gl.deleteTexture(tex); return bad ? 'error ' + bad : out;
      },
      /* the opaque scene so far, for water */
      sceneTextures() { return targets ? targets.copy : null; },

      /* the whole picture at once */
      render(frame) { for (const _ of engine.steps(frame)); engine.show(frame.time); },
      show(time) { return engine.prof.around('show', () => post.show(time, canvas.width, canvas.height)); },
      /* after a pause, in which the screen was drawn to: back to the plates, or to the scene */
      early() { if (post.early) post.early(); },      /* what would otherwise be made at the first picture */
      again(plates) { if (SK.PERF && SK.PERF.overdraw) { gl.bindFramebuffer(gl.FRAMEBUFFER, targets.plateFbo); gl.viewport(0, 0, size[0], size[1]); gl.colorMask(true, true, true, true); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.disable(gl.CULL_FACE); return; } gl.bindFramebuffer(gl.FRAMEBUFFER, plates ? targets.plateFbo : targets.msaa); gl.viewport(0, 0, size[0], size[1]); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); },
      /* The picture in pieces. Each yield says how much of the work (of about a hundred parts) lies behind it: between two
         pieces the screen may be drawn to, so that it never has to wait for a whole picture */
      steps(frame) { const g = engine.paint(frame), P = engine.prof; if (!P.on) return g; return { next() { P.resume(); const r = g.next(); if (r.done) P.picture(); else P.pause(); return r; }, [Symbol.iterator]() { return this; } }; },
      *paint(frame) {
        const mark = (n) => engine.prof.mark(n); frameNow = frame; engine.prof.count = () => stats.triangles + stats.shadowTriangles; frame.world = world;
        /* shift the picture by a different part of a pixel each frame (a Halton sequence,
           which covers the pixel evenly); the temporal pass puts the pieces together */
        const halton = (i, b) => { let f = 1, v = 0; while (i > 0) { f /= b; v += f * (i % b); i = Math.floor(i / b); } return v; };
        if (SK.STILL) tick = SK.STILL;      /* for measuring: time stands, and so do the dice */
        frame.tick = tick; if (SK.AA) frame.aa = { cas: 'temporal', nic: 'temporal', tvar: 'tvar', fxaa: 'fxaa' }[SK.AA];
        const step_ = (tick++ % Math.ceil(16)) + 1, shake = frame.aa === 'temporal' ? 1 : 0;
        const side_ = tick & 1 ? 0.25 : -0.25, jx = wentLast ? side_ * shake : (halton(step_, 2) - 0.5) * shake, jy = wentLast ? -side_ * shake : (halton(step_, 3) - 0.5) * shake;      /* on the move two looks, a quarter pixel either way; at rest sixteen */
        const eyeNow = frame.camPos, ahead = [frame.viewProj[3], frame.viewProj[7], frame.viewProj[11]];
        frame.cut = frame.snapExposure || !lastEye || Math.hypot(eyeNow[0] - lastEye[0], eyeNow[1] - lastEye[1], eyeNow[2] - lastEye[2]) > 1.5 || Math.hypot(ahead[0] - lastAhead[0], ahead[1] - lastAhead[1], ahead[2] - lastAhead[2]) > 0.95;
        /* grass and herbs are picked out a picture or two ahead of time, for where one looked then. A head that has turned since sees land nobody picked: so pick again, now */
        { const l_ = Math.hypot(...ahead) || 1, off = (v) => !v || Math.acos(SK.clamp((ahead[0] * v[0] + ahead[1] * v[1] + ahead[2] * v[2]) / (l_ * (Math.hypot(...v) || 1)), -1, 1)) > 0.03; frame.swing = !frame.cut && (off(lastAhead) || off(olderAhead)); olderAhead = lastAhead; }
        frame.moves = frame.swing || (lastEye && Math.hypot(eyeNow[0] - lastEye[0], eyeNow[1] - lastEye[1], eyeNow[2] - lastEye[2]) > 0.02);
        frame.few = size[0] < gl.canvas.width * 0.99;      /* built up out of many small pictures: the trembling runs through all sixteen places, on the move too */
        wentLast = !SK.STILL && SK.AA !== 'nic' && !frame.few && !!(frame.moves || frame.turning > 0.02); if (!lastEye) lastEye = [0, 0, 0]; lastEye[0] = eyeNow[0]; lastEye[1] = eyeNow[1]; lastEye[2] = eyeNow[2]; lastAhead = ahead;
        frame.cleanViewProj = frame.viewProj;
        const shifted = shiftedProj; shifted.set(frame.proj);
        shifted[8] -= (2 * jx) / size[0]; shifted[9] -= (2 * jy) / size[1];
        frame.proj = shifted;
        frame.viewProj = SK.m4.multiply(shiftedVP, shifted, frame.view);
        frame.jitter = [jx / size[0], jy / size[1]];
        stats.drawCalls = stats.triangles = stats.shadowCalls = stats.shadowTriangles = 0;
        sky.ring(frame.sky);
        stats.objects = objects.length;
        gl.activeTexture(gl.TEXTURE8); gl.bindTexture(gl.TEXTURE_2D_ARRAY, textures.albedo);
        gl.activeTexture(gl.TEXTURE9); gl.bindTexture(gl.TEXTURE_2D_ARRAY, textures.surface);
        gl.activeTexture(gl.TEXTURE10); gl.bindTexture(gl.TEXTURE_2D_ARRAY, textures.foliage);

        const drawObject = (obj, program, useLow) => {
          const geo = useLow && obj.low ? obj.low : obj.geo;
          program.set('uModel', obj.model).set('uTint', obj.tint).set('uWindAmp', obj.windAmp);
          gl.bindVertexArray(useLow && obj.low ? obj.lowVao : obj.vao);
          if (obj.instances) gl.drawElementsInstanced(gl.TRIANGLES, geo.count, geo.type, 0, obj.instanceCount);
          else gl.drawElements(gl.TRIANGLES, geo.count, geo.type, 0);
          return (geo.count / 3) * (obj.instances ? obj.instanceCount : 1);
        };
        const nearTo = (p, b) => Math.hypot(Math.max(b.min[0] - p[0], 0, p[0] - b.max[0]), Math.max(b.min[1] - p[1], 0, p[1] - b.max[1]), Math.max(b.min[2] - p[2], 0, p[2] - b.max[2]));
        const cam = frame.camPos;
        for (const obj of objects) obj.dist = nearTo(cam, obj.bounds);

        /* 1: shadows. Index 0: the finest map, at the feet, to 3: the widest */
        mark('shadows'); lighting.selectPoints(cam, frame.time);
        lighting.unbindShadow();
        lighting.renderShadows(frame.sky.sunDir, frame.spots, (vp, index, slice, of) => {
          const planes = SK.m4.frustum(vp, sunPlanes);
          gl.disable(gl.CULL_FACE);
          let current = null;
          if (!slice || slice === -2) for (const obj of objects) {
            if (slice === -2 && obj.castShadow !== 'near') continue;
            if (!obj.castShadow || !obj.visible || (index > 1 && obj.castShadow === 'near') || (obj.maxDistance && (index > 1 ? obj.maxDistance < 130 : obj.dist > obj.maxDistance))) continue;
            if (!SK.m4.visible(planes, obj.bounds.min, obj.bounds.max)) continue;
            const p = obj.instances ? programs.depthInst : programs.depth;
            if (p !== current) { current = p; p.use().set('uViewProj', vp).set('uTime', frame.time).set('uWind', frame.wind).set('uFoliage', 10); }
            stats.shadowTriangles += drawObject(obj, p, obj.low && obj.dist > obj.lodDistance);      /* the level the eye sees, in every map: forcing the coarse one beyond the first made shadows jump where the maps meet */
            stats.shadowCalls++;
          }
          for (const c of customs) if (c.visible && c.castShadow && c.drawShadow && (c.name !== 'grass' || SK.on('grassShadow')) && (slice === -2 ? (c.sways && c.name !== 'beech') || c.name === 'rocks' || c.name === 'deadwood' : slice < 0 ? c.sways : index === 0 && c.sways ? false : !slice || c.sliced)) c.drawShadow(frame, vp, index, slice, of);
        }, frame.forceShadows, frame.tick);
        { const M_ = customs.find((c) => c.name === 'models'); if (M_) lighting.lampShadows((vp) => M_.drawShadow(frame, vp, 0), frame.forceShadows); }
        mark('trees'); frame.occlusion = SK.on('ao') ? post.occlusion() : { ready: false, viewProj: post.occlusion().viewProj };
        lighting.bindTextures(sky, frame.occlusion.ready ? frame.occlusion.tex : null, world);
        mark('near light'); if (!SK.NONEAR) nearLight.step(frame, engine); lighting.bindTextures(sky, frame.occlusion.ready ? frame.occlusion.tex : null, world); gl.activeTexture(gl.TEXTURE8); gl.bindTexture(gl.TEXTURE_2D_ARRAY, textures.albedo); gl.activeTexture(gl.TEXTURE9); gl.bindTexture(gl.TEXTURE_2D_ARRAY, textures.surface); gl.activeTexture(gl.TEXTURE10); gl.bindTexture(gl.TEXTURE_2D_ARRAY, textures.foliage); mark('trees');

        /* 2: lit opaque geometry, front to back */
        const planes = SK.m4.frustum(frame.viewProj, eyePlanes);
        frame.planes = planes;
        /* what is worked out a frame ahead (see below), done now only when the view has jumped */
        const ahead_ = () => { const p = aheadProj; p.set(frame.proj); p[0] *= 0.87; p[5] *= 0.87; const vp = SK.m4.multiply(aheadVP, p, frame.view), wide = SK.m4.frustum(vp, aheadPlanes); for (const c of customs) if (c.visible && c.prepare) c.prepare(frame, vp, wide); };
        const readyNow = frame.cut || frame.swing; if (readyNow) ahead_();
        const visible = inSight; visible.length = 0; for (const o of objects) if (o.visible && !(o.maxDistance && o.dist > o.maxDistance) && SK.m4.visible(planes, o.bounds.min, o.bounds.max)) visible.push(o); visible.sort(nearer);
        gl.bindFramebuffer(gl.FRAMEBUFFER, targets.msaa);
        gl.viewport(0, 0, size[0], size[1]);
        gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.depthMask(true); gl.disable(gl.BLEND);
        gl.clearColor(0, 0, 0, 1); gl.clearDepth(1);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        const OV_ = SK.PERF && SK.PERF.overdraw, noBlend = () => { if (!OV_) gl.disable(gl.BLEND); };
        if (OV_) { gl.bindFramebuffer(gl.FRAMEBUFFER, targets.plateFbo); gl.colorMask(true, true, true, true); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.bindFramebuffer(gl.FRAMEBUFFER, targets.msaa); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); }
        const who_ = (n) => { const W = SK.WHOS || (SK.WHOS = ['?']); let i = W.indexOf(n); if (i < 0) i = W.push(n) - 1; return i; }; SK.who = who_;
        const draw_ = (c) => { gl.enable(gl.DEPTH_TEST); gl.depthMask(true); noBlend(); SK.WHO = who_(c.name); c.draw(frame); SK.WHO = 0; }, solid = customs.filter((c) => c.visible && c.layer === 'opaque' && c.draw);
        /* the crowns first: what they hide is never painted */
        frame.oneSheet = false; for (const c of solid) if (c.name === 'trees') { gl.enable(gl.DEPTH_TEST); gl.depthMask(true); noBlend(); SK.WHO = who_(c.name); if (c.steps) yield* c.steps(frame); else c.draw(frame); SK.WHO = 0; }
        yield PARTS.crowns; engine.again(false);
        mark('models'); if (frame.oneSheet) engine.again(true); else engine.plates();      /* the crowns may lie in the same plates (25b, light) */
        const ready = new Set(); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.depthMask(true); noBlend();
        for (const obj of visible) {
          const p = obj.instances ? programs.litInst : programs.lit;
          p.use();
          if (!ready.has(p)) { ready.add(p); engine.bindFrame(p); p.set('uAlbedo', 8).set('uSurface', 9).set('uFoliage', 10).set('uReed', 13).set('uMatInfo', matInfo); gl.activeTexture(gl.TEXTURE12); gl.bindTexture(gl.TEXTURE_2D, (SK.GROUND && SK.GROUND.chance) || null); p.set('uGN', 12); gl.activeTexture(gl.TEXTURE13); gl.bindTexture(gl.TEXTURE_2D_ARRAY, textures.reed); }
          if (obj.twoSided) gl.disable(gl.CULL_FACE); else { gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); }
          stats.triangles += drawObject(obj, p, obj.low && obj.dist > obj.lodDistance);
          stats.drawCalls++;
        }
        gl.activeTexture(gl.TEXTURE13); gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
        yield PARTS.things; engine.again(true);
        /* the ground last of all: what grows on it hides most of it, and what is hidden is never painted */
        const lying = solid.filter((c) => c.plates); if (!(SK.OFF && SK.OFF.order)) { const late_ = (c) => (c.name === 'terrain' ? 3 : c.name === 'rocks' ? 2 : c.name === 'deadwood' ? 1 : 0); lying.sort((a, b) => late_(a) - late_(b)); }      /* stones and logs are dear to paint too, and grass and plants stand before them */
        for (const c of lying) { mark(c.name); draw_(c); engine.now = c.name; yield PARTS[c.name] || 0.6; engine.again(true); }
        if (SK.PERF && SK.PERF.overdraw) {
          const w = size[0], h = size[1], px = new Uint8Array(w * h * 4);
          gl.bindFramebuffer(gl.FRAMEBUFFER, targets.plateFbo); gl.readBuffer(gl.COLOR_ATTACHMENT0); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
          let sum = 0, cov = 0, mx = 0; const hist = new Uint32Array(16); for (let i = 0; i < px.length; i += 4) { const v = px[i]; if (v) { sum += v; cov++; if (v > mx) mx = v; hist[Math.min(15, v >> 4)]++; } }
          SK.OVERDRAW = { w, h, pixels: w * h, sum, covered: cov, avg: +(sum / (w * h)).toFixed(3), avgCovered: +(sum / Math.max(1, cov)).toFixed(3), coverPct: +(100 * cov / (w * h)).toFixed(1), max: mx, hist: Array.from(hist) }; return;
        }
        mark('sun'); if (!(SK.PERF && SK.PERF.noMainLight)) {
          const back = SK.m4.invert(backVP, frame.viewProj), [with_, plain] = lighting.about(frame.viewProj, size[0], size[1]);
          const own_ = engine.sunOwn(11); mark('light'); const L_ = own_ ? sunPrograms().light : programs.light;
          const feet_ = (p) => { const f = SK.GROUND && SK.GROUND.relief; gl.activeTexture(gl.TEXTURE8); gl.bindTexture(gl.TEXTURE_2D, f ? f.tex : null); p.set('uFeet', 8).set('uFeetAt', f && !SK.NOFEET ? f.at : [1e9, 1e9, 1e9, 1e9]); };
          const soft_ = SK.PARTSOFT && !own_ && !SK.NOSOFT && engine.loom()[0] === 1 && !(SK.CHECK || SK.SHOW || SK.SWAP); if (soft_) engine.softly(11, (p) => { p.set('uBack', back); feet_(p); });
          const lay_ = (p, boxes, more, part) => { if (!boxes.length) return; p.use(); engine.bindFrame(p); p.set('uBack', back); if (own_) { gl.activeTexture(gl.TEXTURE9); gl.bindTexture(gl.TEXTURE_2D, targets.suns[0].tex); p.set('uSunSeen', 9); } feet_(p); if (soft_) { p.set('uSoft', 10).set('uSoftOn', 1).set('uDeep', [frame.proj[10], frame.proj[14]]); gl.activeTexture(gl.TEXTURE10); gl.bindTexture(gl.TEXTURE_2D_ARRAY, targets.soft); } engine.light(p, 11, false, boxes, more, part); };
          if (!own_ && !SK.NOPARTS && engine.loom()[0] === 1 && !(SK.CHECK || SK.SHOW || SK.SWAP || SK.GREY)) {
            programs.sort.use(); gl.colorMask(false, false, false, false); engine.light(programs.sort, 11, false, with_.concat(plain), 1, { sorts: true }); gl.colorMask(true, true, true, true);
            for (let k = 1; k < 5; k++) [[1, with_], [0, plain]].forEach(([n, boxes]) => lay_(programs.parts[n][k], boxes, 1, { at: SK.PLATE_AT[k] }));
          } else [[L_[1], with_, plain.length], [L_[0], plain, 0]].forEach(([p, boxes, more]) => lay_(p, boxes, more));
          gl.activeTexture(gl.TEXTURE10); gl.bindTexture(gl.TEXTURE_2D_ARRAY, textures.foliage);
        }
        yield PARTS.light; engine.again(false);
        if (frame.oneSheet) { for (const c of solid) if (c.name === 'trees') c.light(frame); yield 6; engine.again(false); }
        for (const c of solid) if (!c.plates && c.name !== 'trees') { mark(c.name); draw_(c); engine.now = c.name; yield 0.1; engine.again(false); }      /* a piece each, so that whoever hands the picture over piece by piece (the first pictures, 99-main) never has many new shaders in one */

        mark('sky');      /* 3: the sky wherever nothing was drawn */
        const inverse = SK.m4.invert(backVP, frame.viewProj);
        gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(false); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
        if (!(SK.PERF && SK.PERF.noSky)) sky.draw(frame.sky, inverse, cam, frame.wooded);
        if (SK.MOUNTAINS && !(SK.PERF && SK.PERF.noMountains)) { gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); mark('mountains'); SK.MOUNTAINS.draw(frame); gl.depthMask(false); }      /* the real ones, laid on what is left of the sky (20b) */

        engine.now = 'sky'; yield 0.1;
        /* 4: water and other see-through things */
        mark('water, smoke'); const clear = customs.filter((c) => c.visible && c.layer === 'transparent' && c.draw);
        blit(targets.msaa, targets.copy.fbo); frame.before = targets.copy.color;
        /* what they work out on sheets of their own (the mirror of the water) comes first: to leave the picture once it is begun costs the card a trip to memory and back */
        for (const c of clear) if (c.before) { gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); c.before(frame); }
        if (clear.length) {
          gl.bindFramebuffer(gl.FRAMEBUFFER, targets.msaa);
          gl.viewport(0, 0, size[0], size[1]);
          /* the spare channel notes how much of each pixel is see-through, moving stuff
             (1 = none yet), so the temporal pass does not smear it across frames */
          gl.colorMask(false, false, false, true); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.colorMask(true, true, true, true);
          for (const c of clear) { gl.enable(gl.DEPTH_TEST); gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE_MINUS_SRC_ALPHA); gl.disable(gl.CULL_FACE); c.draw(frame); }
        }
        gl.bindVertexArray(null); yield PARTS.sky;

        /* 5: the picture (the occlusion pass writes what unit 2 was reading) */
        lighting.unbindShadow();
        yield* post.run(targets.resolve, frame, engine, canvas.width, canvas.height);
        /* for the next frame, a little wider than the view: so the card never has to wait
           for one kind of work before it can begin the other */
        if (engine.prof.on) mark('prep'); if (!readyNow) ahead_();      /* after a jump or a swing it was done at the start of this frame, for this very view: done twice, the grass and the plants were gathered and baked twice a frame while turning */
      },
      /* the tops of all that is built, as heights over a square of land: drawn from above, read back once */
      roofs(x0, z0, size_, F, below) {
        const M = SK.m4, top = 220, low = -60, vp = M.multiply(M.create(), M.ortho(M.create(), -size_ / 2, size_ / 2, -size_ / 2, size_ / 2, 1, top - low), M.lookAt(M.create(), [x0 + size_ / 2, below ? low : top, z0 + size_ / 2], [x0 + size_ / 2, below ? top : low, z0 + size_ / 2], [0, 0, -1]));
        gl.activeTexture(gl.TEXTURE15); const d = SK.glx.texture(gl, { internal: gl.DEPTH_COMPONENT24, format: gl.DEPTH_COMPONENT, type: gl.UNSIGNED_INT, width: F, height: F, filter: gl.NEAREST }), c = SK.glx.texture(gl, { internal: gl.R32F, format: gl.RED, type: gl.FLOAT, width: F, height: F, filter: gl.NEAREST }); gl.bindTexture(gl.TEXTURE_2D, null);
        const a = SK.glx.framebuffer(gl, () => { gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, d, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); });
        gl.viewport(0, 0, F, F); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.depthMask(true); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
        gl.activeTexture(gl.TEXTURE10); gl.bindTexture(gl.TEXTURE_2D_ARRAY, textures.foliage);
        const look = { camPos: [x0 + size_ / 2, 60, z0 + size_ / 2], time: 0, wind: [0, 0, 0], tick: 0, cut: true, roofs: true }; for (const q of customs) if (q.name === 'models') q.drawShadow(look, vp, below === undefined ? 3 : 2);
        const b = SK.glx.framebuffer(gl, () => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, c, 0)), p = new SK.Program(gl, SK.GLSL_FULLSCREEN_VS, `uniform highp sampler2D uD; out vec4 o; void main(){ o = vec4(texelFetch(uD, ivec2(gl_FragCoord.xy), 0).r); }`, 'roofs');
        gl.disable(gl.DEPTH_TEST); gl.activeTexture(gl.TEXTURE8); gl.bindTexture(gl.TEXTURE_2D, d); p.use().set('uD', 8); const v = gl.createVertexArray(); gl.bindVertexArray(v); gl.drawArrays(gl.TRIANGLES, 0, 3); const raw = new Float32Array(F * F * 4); gl.readPixels(0, 0, F, F, gl.RGBA, gl.FLOAT, raw);
        gl.bindVertexArray(null); gl.deleteVertexArray(v); gl.bindTexture(gl.TEXTURE_2D, null); gl.bindFramebuffer(gl.FRAMEBUFFER, null); for (const t of [d, c]) gl.deleteTexture(t); for (const f of [a, b]) gl.deleteFramebuffer(f);
        const out = new Float32Array(F * F); for (let j = 0; j < F; j++) for (let i = 0; i < F; i++) { const z = raw[((F - 1 - j) * F + (below ? F - 1 - i : i)) * 4]; out[j * F + i] = z >= 0.99999 ? -999 : below ? low + 1 + z * (top - low - 1) : top - 1 - z * (top - low - 1); } return out;
      },
      /* blocks until the GPU is done: for benchmarks only */
      settle() { const px = new Float32Array(4), b = new Uint8Array(4); gl.bindFramebuffer(gl.FRAMEBUFFER, targets.plateFbo); gl.readBuffer(gl.COLOR_ATTACHMENT0); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b); gl.bindFramebuffer(gl.FRAMEBUFFER, targets.msaa); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, px); },
      finish() { const px = new Uint8Array(4); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); },
    };
    return engine;
  };
})();
