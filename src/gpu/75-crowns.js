/* What the trees share with the new light: the round body of a crown (who of it lies in its own shade),
   where each kind keeps its leaves, and the colour a living leaf may have. */
(() => {
  'use strict';
  const SK = window.SK;

  SK.GLSL_CROWN_BODY = `
void tr_body(vec3 p, vec3 sun, vec4 egg, float ao, out vec3 n, out float open, out float own){
  vec3 r = vec3(egg.x, egg.y, egg.x); r.xz *= mix(1.0, mix(1.0, 0.34, smoothstep(-0.8, 0.9, p.y / egg.y)), egg.z);
  vec3 o = p / r, d = sun / r; float l = length(o); n = normalize(o / r * egg.x + vec3(0.0, 0.25, 0.0)); o *= min(1.0, 0.97 / max(l, 1e-3));
  float A = dot(d, d), B = dot(o, d), q = max(B * B - A * (dot(o, o) - 1.0), 0.0), tau = max((sqrt(q) - B) / A, 0.0) / (2.0 * min(egg.x, egg.y)) * egg.w;
  float grain = mix(0.34, 1.42, smoothstep(0.08, 0.82, ao)); own = clamp(exp(-0.5 * tau) * grain, 0.0, 1.0);
  open = clamp((0.16 + 0.84 * smoothstep(0.35, 1.0, l)) * (0.40 + 0.60 * smoothstep(-0.9, 0.8, o.y)) * grain, 0.006, 1.0);
}`;

  /* where a kind of tree has its leaves: how much of them in eight rings out and twelve floors up, from its own model */
  SK.leafProfile = (t) => {
    const l = t.levels[t.levels.length - 1], v = new Int16Array(l.vertices.slice().buffer), ix = new Uint32Array(l.indices.slice().buffer), seen = new Uint8Array(v.length / 14), out = new Float32Array(96); let all = 0;
    for (let i = l.woodTris * 3; i < ix.length; i++) { const k = ix[i]; if (seen[k]) continue; seen[k] = 1; const x = v[k * 14] * t.scale, y = v[k * 14 + 1] * t.scale, z = v[k * 14 + 2] * t.scale; const r = Math.min(7, Math.floor((Math.hypot(x, z) / t.radius) * 8)), h = Math.max(0, Math.min(11, Math.floor((y / t.height) * 12))); out[h * 8 + r]++; all++; }
    /* leaf over ground, five layers of it under a full crown and less under a thin one; from that, leaf in every cubic metre */
    const much = /^(snag|leaner|windfall)/.test(t.name) ? 0.15 : /^(birch|pine|pole|mast)/.test(t.name) ? 2.2 : /^(spruce)/.test(t.name) ? 4.4 : t.height < 6 ? 2.2 : 3.7, leaf = much * Math.PI * (t.radius * 0.8) ** 2;
    for (let h = 0; h < 12; h++) for (let r = 0; r < 8; r++) { const space = Math.PI * ((r + 1) ** 2 - r ** 2) * (t.radius / 8) ** 2 * (t.height / 12); out[h * 8 + r] = all ? (out[h * 8 + r] / all) * leaf / space : 0; }
    return out;
  };

  /* the colour of a living leaf, as it is written down: a dull olive green (spruce wood in July gives some 80 parts red and
     40 blue to 100 green, a broad leaf 72 and 30), never emerald and never paler than a lit page; and never so dark that
     it swallows the light that falls on it */
  SK.GLSL_LEAF_PAINT = `
vec3 sk_leafPaint(vec3 c, float needle){
  float l = max(dot(c, vec3(0.2126, 0.7152, 0.0722)), 1e-4);
  c.r = clamp(c.r, c.g * mix(0.66, 0.74, needle), c.g * mix(1.05, 0.96, needle)); c.b = clamp(c.b, c.g * mix(0.20, 0.36, needle), c.g * mix(0.44, 0.56, needle));
  c *= l / max(dot(c, vec3(0.2126, 0.7152, 0.0722)), 1e-4);
  if (l < K_leafPaint) c *= pow(K_leafPaint / l, 0.55);
  return c / (1.0 + max(0.0, dot(c, vec3(0.2126, 0.7152, 0.0722)) - 0.16) * 3.0);
}`;
})();
