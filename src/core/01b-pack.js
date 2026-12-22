/* Pictures packed by the card itself (BC7: four points by four in sixteen bytes, a quarter of what they take plain). The big stacks of pictures (materials, barks, leaves, slopes of the far trees)
   are drawn or decoded here as the valley loads, so nobody could pack them beforehand; a card with four gigabytes cannot hold them plain, and one that must fetch them over and over from the
   main memory crawls. The card reads packed pictures as fast as plain ones or faster, with the same filtering.
     SK.pack.can(gl)                     whether this card knows them (all desktop cards of the last fifteen years, Apple's chips too). ?plain=1 says no
     SK.pack.array(gl, o)                an empty stack: { size, layers, levels, srgb, wrap, aniso }. levels 0: all of them
     SK.pack.lay(gl, stack, layer, tex)  packs the plain picture tex (TEXTURE_2D, its smaller levels made) into one layer
     SK.pack.whole(gl, tex, o)           a whole plain stack (TEXTURE_2D_ARRAY) into a packed one; the plain one is let go
     SK.pack.stack(gl, o)                a stack that is packed where the card can and plain where it cannot: put(layer, picture, or a list with every smaller picture), draw(layer, f) with f painting it, finish(). With plain: true it is never packed
   Each block is tried two ways and the nearer is kept: one line through all four numbers with sixteen steps (mode 6), and one number on a line of its own beside the other three (mode 5, each of the four in turn):
   heights and holes kept in the fourth number seldom follow the colour. */
(() => {
  'use strict';
  const SK = window.SK;
  const FS = `
precision highp float; precision highp int; precision highp sampler2DArray;
uniform sampler2D uFlat; uniform sampler2DArray uStack; uniform int uLod, uLayer, uSrgb, uSide;
layout(location = 0) out highp uvec4 outB;
vec4 px[16];
const int W4[16] = int[16](0, 4, 9, 13, 17, 21, 26, 30, 34, 38, 43, 47, 51, 55, 60, 64);
const int W2[4] = int[4](0, 21, 43, 64);
uvec4 bits_;
/* n bits of v from place at on; a number may lie across two words */
void put(uint v, int at, int n){ int w = at >> 5, s = at & 31; bits_[w] |= v << uint(s); if (s + n > 32) bits_[w + 1] |= v >> uint(32 - s); }
/* the longest direction of a cloud of points, mask says which numbers count */
vec4 axis(vec4 mean, vec4 mask){
  vec4 a = vec4(0.0), b = vec4(0.0), c = vec4(0.0), d = vec4(0.0);
  for (int i = 0; i < 16; i++) { vec4 q = (px[i] - mean) * mask; a += q * q.x; b += q * q.y; c += q * q.z; d += q * q.w; }
  vec4 v = vec4(a.x, b.y, c.z, d.w); v = a.x >= b.y && a.x >= c.z && a.x >= d.w ? a : b.y >= c.z && b.y >= d.w ? b : c.z >= d.w ? c : d;
  for (int k = 0; k < 5; k++) { vec4 n = vec4(dot(a, v), dot(b, v), dot(c, v), dot(d, v)); float l = length(n); if (l > 1e-9) v = n / l; }
  float l = length(v); return l > 1e-9 ? v / l : vec4(0.0);
}
/* the two ends, seven bits and one shared low bit each */
void ends6(vec4 e, out ivec4 q, out int p){
  vec4 v = clamp(e, 0.0, 255.0); ivec4 q0 = clamp(ivec4(floor(v * 0.5 + 0.5)), 0, 127), q1 = clamp(ivec4(floor((v - 1.0) * 0.5 + 0.5)), 0, 127);
  vec4 d0 = vec4(q0 * 2) - v, d1 = vec4(q1 * 2 + 1) - v; if (dot(d0, d0) <= dot(d1, d1)) { q = q0; p = 0; } else { q = q1; p = 1; }
}
float idx6(ivec4 A, ivec4 B, out int ix[16]){
  vec4 a = vec4(A), d = vec4(B - A); float dd = max(dot(d, d), 1e-6), err = 0.0;
  for (int i = 0; i < 16; i++) {
    int g = int(clamp(dot(px[i] - a, d) / dd, 0.0, 1.0) * 15.0 + 0.5), best = g; float be = 1e20;
    for (int s = -1; s <= 1; s++) { int k = clamp(g + s, 0, 15), w = W4[k]; vec4 c = vec4((A * (64 - w) + B * w + 32) >> 6), e = c - px[i]; float f = dot(e, e); if (f < be) { be = f; best = k; } }
    ix[i] = best; err += be;
  }
  return err;
}
/* given which step each point took: the two ends that suit them best */
void fit6(int ix[16], inout vec4 a, inout vec4 b){
  float aa = 0.0, ab = 0.0, bb = 0.0; vec4 pa = vec4(0.0), pb = vec4(0.0);
  for (int i = 0; i < 16; i++) { float w = float(W4[ix[i]]) / 64.0, u = 1.0 - w; aa += u * u; ab += u * w; bb += w * w; pa += px[i] * u; pb += px[i] * w; }
  float det = aa * bb - ab * ab; if (abs(det) > 1e-4) { a = (pa * bb - pb * ab) / det; b = (pb * aa - pa * ab) / det; }
}
ivec4 turned(ivec4 v, int r){ return r == 1 ? v.agbr : r == 2 ? v.rabg : r == 3 ? v.rgab : v; }
vec4 turnedF(vec4 v, int r){ return r == 1 ? v.agbr : r == 2 ? v.rabg : r == 3 ? v.rgab : v; }
void main(){
  ivec2 at = ivec2(gl_FragCoord.xy) * 4; vec4 mean = vec4(0.0), lo = vec4(255.0), hi = vec4(0.0);
  for (int i = 0; i < 16; i++) {
    ivec2 p = min(at + ivec2(i & 3, i >> 2), ivec2(uSide - 1)); vec4 c = uLayer < 0 ? texelFetch(uFlat, p, uLod) : texelFetch(uStack, ivec3(p, uLayer), uLod);
    if (uSrgb == 1) c.rgb = mix(c.rgb * 12.92, 1.055 * pow(max(c.rgb, vec3(1e-6)), vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c.rgb));
    c = floor(clamp(c, 0.0, 1.0) * 255.0 + 0.5); px[i] = c; mean += c / 16.0; lo = min(lo, c); hi = max(hi, c);
  }
  /* ---- one line for all four ---- */
  vec4 ax = axis(mean, vec4(1.0)); float t0 = 1e9, t1 = -1e9; for (int i = 0; i < 16; i++) { float t = dot(px[i] - mean, ax); t0 = min(t0, t); t1 = max(t1, t); }
  vec4 a = mean + ax * t0, b = mean + ax * t1; ivec4 qa, qb, QA, QB; int pa, pb, PA, PB, ix[16], IX[16]; float e6 = 1e20;
  for (int turn = 0; turn < 3; turn++) {
    ends6(a, qa, pa); ends6(b, qb, pb); float e = idx6(qa * 2 + pa, qb * 2 + pb, ix);
    if (e < e6) { e6 = e; QA = qa; QB = qb; PA = pa; PB = pb; IX = ix; }
    fit6(ix, a, b);
  }
  /* ---- one of the four by itself ---- */
  float e5 = 1e20; int R5 = 0; ivec4 A5 = ivec4(0), B5 = ivec4(0); int C5[16], D5[16];
  if (e6 > 24.0) for (int r = 0; r < 4; r++) {
    vec4 one = r == 0 ? vec4(0, 0, 0, 1) : r == 1 ? vec4(1, 0, 0, 0) : r == 2 ? vec4(0, 1, 0, 0) : vec4(0, 0, 1, 0), rest = 1.0 - one;
    vec4 v = axis(mean, rest) * rest; float s0 = 1e9, s1 = -1e9; for (int i = 0; i < 16; i++) { float t = dot(px[i] - mean, v); s0 = min(s0, t); s1 = max(s1, t); }
    float in_ = (s1 - s0) / 32.0; vec4 x = turnedF((mean + v * (s0 + in_)) * rest + lo * one, r), y = turnedF((mean + v * (s1 - in_)) * rest + hi * one, r);
    ivec4 X, Y; ivec3 x7 = clamp(ivec3(floor(x.rgb * 127.0 / 255.0 + 0.5)), 0, 127), y7 = clamp(ivec3(floor(y.rgb * 127.0 / 255.0 + 0.5)), 0, 127);
    X = ivec4((x7 << 1) | (x7 >> 6), clamp(int(x.a + 0.5), 0, 255)); Y = ivec4((y7 << 1) | (y7 >> 6), clamp(int(y.a + 0.5), 0, 255));
    float e = 0.0; int ci[16], di[16]; vec3 dv = vec3(Y.rgb - X.rgb); float dd = max(dot(dv, dv), 1e-6);
    for (int i = 0; i < 16; i++) {
      vec4 q = turnedF(px[i], r); int k = int(clamp(dot(q.rgb - vec3(X.rgb), dv) / dd, 0.0, 1.0) * 3.0 + 0.5), m = Y.a == X.a ? 0 : int(clamp((q.a - float(X.a)) / float(Y.a - X.a), 0.0, 1.0) * 3.0 + 0.5);
      vec4 c = vec4(vec3((X.rgb * (64 - W2[k]) + Y.rgb * W2[k] + 32) >> 6), float((X.a * (64 - W2[m]) + Y.a * W2[m] + 32) >> 6)), d = c - q; e += dot(d, d); ci[i] = k; di[i] = m;
    }
    if (e < e5) { e5 = e; R5 = r; A5 = ivec4(x7, X.a); B5 = ivec4(y7, Y.a); C5 = ci; D5 = di; }
  }
  bits_ = uvec4(0u);
  if (e6 <= e5) {
    /* the first point's step is written with one bit less: it must lie in the lower half */
    bool flip = IX[0] > 7; if (flip) { ivec4 s = QA; QA = QB; QB = s; int p = PA; PA = PB; PB = p; }
    put(64u, 0, 7); for (int k = 0; k < 4; k++) { put(uint(QA[k]), 7 + k * 14, 7); put(uint(QB[k]), 14 + k * 14, 7); } put(uint(PA), 63, 1); put(uint(PB), 64, 1);
    for (int i = 0; i < 16; i++) { uint v = uint(flip ? 15 - IX[i] : IX[i]); if (i == 0) put(v, 65, 3); else put(v, 64 + i * 4, 4); }
  } else {
    bool fc = C5[0] > 1, fa = D5[0] > 1; if (fc) { ivec3 s = A5.rgb; A5.rgb = B5.rgb; B5.rgb = s; } if (fa) { int s = A5.a; A5.a = B5.a; B5.a = s; }
    put(32u, 0, 6); put(uint(R5), 6, 2); for (int k = 0; k < 3; k++) { put(uint(A5[k]), 8 + k * 14, 7); put(uint(B5[k]), 15 + k * 14, 7); } put(uint(A5.a), 50, 8); put(uint(B5.a), 58, 8);
    for (int i = 0; i < 16; i++) { uint c = uint(fc ? 3 - C5[i] : C5[i]), d = uint(fa ? 3 - D5[i] : D5[i]); if (i == 0) { put(c, 66, 1); put(d, 97, 1); } else { put(c, 65 + i * 2, 2); put(d, 96 + i * 2, 2); } }
  }
  outB = bits_;
}`;
  const kits = new WeakMap(), COLOUR = 0x8E8D, PLAIN = 0x8E8C;      /* COMPRESSED_SRGB_ALPHA_BPTC_UNORM, COMPRESSED_RGBA_BPTC_UNORM */
  const kitOf = (gl) => { let k = kits.get(gl); if (k) return k; k = { ext: /[?&]plain=1/.test(location.search) ? null : gl.getExtension('EXT_texture_compression_bptc'), ms: 0, layers: 0, bytes: null }; kits.set(gl, k); return k; };
  /* what is needed to pack pictures of one size; kept until SK.pack.done */
  const tools = (gl, size) => {
    const k = kitOf(gl); if (!k.p) { k.p = new SK.Program(gl, SK.GLSL_FULLSCREEN_VS, FS, 'pack'); k.vao = gl.createVertexArray(); k.fbo = gl.createFramebuffer(); k.none2 = null; }
    if (k.size !== size) {
      if (k.sheet) { gl.deleteTexture(k.sheet); gl.deleteBuffer(k.box); } k.size = size; k.sheet = gl.createTexture(); gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D, k.sheet); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32UI, size / 4, size / 4);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); gl.bindTexture(gl.TEXTURE_2D, null);
      k.box = gl.createBuffer(); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, k.box); gl.bufferData(gl.PIXEL_PACK_BUFFER, size * size * 4 / 3 + 256 | 0, gl.STREAM_READ); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); k.bytes = new Uint8Array(size * size * 4 / 3 + 256 | 0);
    }
    return k;
  };
  const pack = (gl, stack, layer, bind, srcLayer) => {
    const t0 = performance.now(), k = tools(gl, stack.size), size = stack.size, was = { f: gl.getParameter(gl.FRAMEBUFFER_BINDING), v: gl.getParameter(gl.VIEWPORT), p: gl.getParameter(gl.CURRENT_PROGRAM), a: gl.getParameter(gl.VERTEX_ARRAY_BINDING), depth: gl.isEnabled(gl.DEPTH_TEST), blend: gl.isEnabled(gl.BLEND), cull: gl.isEnabled(gl.CULL_FACE), cut: gl.isEnabled(gl.SCISSOR_TEST) };
    k.p.use().set('uFlat', 14).set('uStack', 13).set('uLayer', srcLayer).set('uSrgb', stack.srgb ? 1 : 0); bind();
    gl.bindFramebuffer(gl.FRAMEBUFFER, k.fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, k.sheet, 0); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.disable(gl.SCISSOR_TEST); gl.bindVertexArray(k.vao); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, k.box); gl.pixelStorei(gl.PACK_ALIGNMENT, 4);
    const parts = []; let at = 0;
    for (let l = 0; l < stack.levels; l++) { const q = Math.max(1, size >> l), n = Math.max(1, q >> 2); k.p.set('uLod', l).set('uSide', q); gl.viewport(0, 0, n, n); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.readPixels(0, 0, n, n, gl.RGBA_INTEGER, gl.UNSIGNED_INT, at); parts.push([l, q, at, n * n * 16]); at += n * n * 16; }
    gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, k.bytes, 0, at); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    for (const [u, t] of [[14, gl.TEXTURE_2D], [13, gl.TEXTURE_2D_ARRAY]]) { gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(t, null); }
    gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D_ARRAY, stack.tex); for (const [l, q, from, n] of parts) gl.compressedTexSubImage3D(gl.TEXTURE_2D_ARRAY, l, 0, 0, layer, q, q, 1, stack.format, k.bytes.subarray(from, from + n)); gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
    gl.bindVertexArray(was.a); gl.bindFramebuffer(gl.FRAMEBUFFER, was.f); gl.viewport(...was.v); gl.useProgram(was.p); if (was.depth) gl.enable(gl.DEPTH_TEST); if (was.blend) gl.enable(gl.BLEND); if (was.cull) gl.enable(gl.CULL_FACE); if (was.cut) gl.enable(gl.SCISSOR_TEST);
    k.layers++; k.ms += performance.now() - t0;
  };
  SK.pack = {
    can: (gl) => !!kitOf(gl).ext,
    /* beforehand: the packer is a long program and may be made while the pictures are fetched */
    ready(gl) { if (kitOf(gl).ext) { const k = kitOf(gl); if (!k.p) { k.p = new SK.Program(gl, SK.GLSL_FULLSCREEN_VS, FS, 'pack'); k.vao = gl.createVertexArray(); k.fbo = gl.createFramebuffer(); } } },
    array(gl, o) {
      const K = gl.TEXTURE_2D_ARRAY, levels = o.levels || Math.log2(o.size) + 1, tex = gl.createTexture(), format = o.srgb ? COLOUR : PLAIN; gl.activeTexture(gl.TEXTURE15); gl.bindTexture(K, tex); gl.texStorage3D(K, levels, format, o.size, o.size, o.layers);
      gl.texParameteri(K, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(K, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(K, gl.TEXTURE_WRAP_S, o.wrap || gl.REPEAT); gl.texParameteri(K, gl.TEXTURE_WRAP_T, o.wrap || gl.REPEAT);
      const a = gl.getExtension('EXT_texture_filter_anisotropic'); if (a && o.aniso) gl.texParameterf(K, a.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(o.aniso, gl.getParameter(a.MAX_TEXTURE_MAX_ANISOTROPY_EXT))); gl.bindTexture(K, null);
      return { tex, size: o.size, layers: o.layers, levels, srgb: !!o.srgb, format };
    },
    lay(gl, stack, layer, tex) { pack(gl, stack, layer, () => { gl.activeTexture(gl.TEXTURE14); gl.bindTexture(gl.TEXTURE_2D, tex); gl.activeTexture(gl.TEXTURE13); gl.bindTexture(gl.TEXTURE_2D_ARRAY, null); }, -1); },
    whole(gl, tex, o) { const s = SK.pack.array(gl, o); for (let i = 0; i < o.layers; i++) pack(gl, s, i, () => { gl.activeTexture(gl.TEXTURE14); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE13); gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex); }, i); gl.deleteTexture(tex); return s.tex; },
    stack(gl, o) {
      const K = gl.TEXTURE_2D_ARRAY, F = gl.TEXTURE_2D, format = o.srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, packed = !o.plain && SK.pack.can(gl), full = Math.log2(o.size) + 1, levels = o.levels || full; let S, fbo = null, plain = null, make = false;
      const straight = () => { gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.activeTexture(gl.TEXTURE15); };
      if (packed) S = SK.pack.array(gl, o);
      else {
        const tex = gl.createTexture(); gl.activeTexture(gl.TEXTURE15); gl.bindTexture(K, tex); gl.texStorage3D(K, levels, format, o.size, o.size, o.layers); const a = gl.getExtension('EXT_texture_filter_anisotropic');
        for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, o.wrap || gl.REPEAT], [gl.TEXTURE_WRAP_T, o.wrap || gl.REPEAT]]) gl.texParameteri(K, k, v); if (a && o.aniso) gl.texParameterf(K, a.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(o.aniso, gl.getParameter(a.MAX_TEXTURE_MAX_ANISOTROPY_EXT))); gl.bindTexture(K, null); S = { tex, levels };
      }
      /* one plain sheet, used again for every layer */
      const sheet = () => { gl.activeTexture(gl.TEXTURE15); if (plain) { gl.bindTexture(F, plain); return; } plain = gl.createTexture(); gl.bindTexture(F, plain); gl.texStorage2D(F, full, format, o.size, o.size); };
      const lay = (layer, own) => { gl.activeTexture(gl.TEXTURE15); gl.bindTexture(F, plain); if (!own) gl.generateMipmap(F); gl.bindTexture(F, null); SK.pack.lay(gl, S, layer, plain); };
      return {
        tex: S.tex, packed, levels,
        put(layer, what) {
          straight(); const own = Array.isArray(what), list = own ? what : [what];
          if (packed) { sheet(); list.forEach((p, l) => gl.texSubImage2D(F, l, 0, 0, o.size >> l, o.size >> l, gl.RGBA, gl.UNSIGNED_BYTE, p)); lay(layer, own); return; }
          gl.bindTexture(K, S.tex); list.forEach((p, l) => { if (l < levels) gl.texSubImage3D(K, l, 0, 0, layer, o.size >> l, o.size >> l, 1, gl.RGBA, gl.UNSIGNED_BYTE, p); }); gl.bindTexture(K, null); if (!own) make = true;
        },
        draw(layer, f) {
          if (!fbo) fbo = gl.createFramebuffer(); if (packed) { sheet(); gl.bindTexture(F, null); } gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
          if (packed) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, F, plain, 0); else gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, S.tex, 0, layer);
          gl.viewport(0, 0, o.size, o.size); f(); if (packed) lay(layer, false); else make = true;
        },
        finish() { if (make) { gl.activeTexture(gl.TEXTURE15); gl.bindTexture(K, S.tex); gl.generateMipmap(K); gl.bindTexture(K, null); make = false; } if (plain) gl.deleteTexture(plain); if (fbo) gl.deleteFramebuffer(fbo); plain = fbo = null; return S.tex; },
      };
    },
    /* the tools are put away once everything is packed */
    done(gl) { const k = kitOf(gl); if (k.sheet) { gl.deleteTexture(k.sheet); gl.deleteBuffer(k.box); k.sheet = k.box = k.bytes = null; k.size = 0; } return { layers: k.layers, ms: Math.round(k.ms) }; },
  };
})();
