/* Grass, blade by blade.

   Nothing here is a card. The ground is cut into 3 m cells; each frame the cells in view
   are sorted into a few lists and drawn instanced, and the vertex shader grows every blade
   from nothing but its number: where it stands (a low-discrepancy sequence, so any first
   part of it covers the cell evenly), which clump it belongs to, and from the shared maps
   whether anything grows there and how high.

   Far cells draw only the first part of the sequence and make each blade wider. A blade
   shrinks to nothing just before its cell would stop drawing it, so there is no ring and
   nothing pops. At the rim the sward leans out over the drop; along the path whole tufts
   invade the bare earth. */
(() => {
  'use strict';
  const SK = window.SK;
  const CELL = 3;

  /* kmax: tufts (of other fields, blades) in a full cell. Beyond d0 metres the number falls as (d0/d)^exp, never
     under 'floor' (the whole island is looked at from 40 m). lods: where blades lose joints */
  const GRASS = { name: 'grass', casts: SK.GRASS_CAST, kmax: 360, d0: 9, exp: 1.12, floor: 0.05, range: 95, lods: [...SK.TUFTS.LODS, 1e9], tall: 1.4 };
  const SHARES = [1, 0.82, 0.67, 0.55, 0.45, 0.36, 0.29, 0.23, 0.185, 0.148, 0.118, 0.094, 0.075, 0.06, 0.047, 0.037, 0.029, 0.022, 0.016, 0.011, 0.007];

  const HEAD = (G, cell = CELL) => `
layout(location = 0) in vec4 aBlade;   /* t along, side -1..1, part */
layout(location = 1) in vec4 aCell;    /* the cell's corner; z of this = blades drawn per cell */
uniform mat4 uViewProj;
uniform vec3 uCamPos;
uniform float uTime;
uniform vec3 uWind;
uniform vec3 uSunDir;
uniform float uKmax, uD0, uExp, uRange, uPixel, uFloor;
${G.GLSL}
out vec3 vPos;
out vec3 vNormal;
out vec3 vGround;
out vec3 vColor;
out vec4 vData;       /* across the blade, sky seen, light through, softness of the normal */
out vec2 vMore;       /* sunlight let in by the blades around, roughness */
float fAt(float d){ float f = d <= uD0 ? 1.0 : max(pow(uD0 / d, uExp), uFloor); return f * (1.0 - smoothstep(uRange - 20.0, uRange, d)); }
void drop(){ gl_Position = vec4(0.0, 0.0, 2.0, 1.0); vPos = vec3(0.0); vNormal = vec3(0.0, 1.0, 0.0); vGround = vec3(0.0, 1.0, 0.0); vColor = vec3(0.0); vData = vec4(0.0); vMore = vec2(0.0); }
/* is a plant standing about here surely out of the picture? (cheap: one rough height) */
bool offScreen(vec2 xz){
  float y = texelFetch(uGH, ivec2(clamp(floor((xz - G_ORIGIN) / G_STEP + 0.5), vec2(0.0), G_SIZE - 1.0)), 0).r;
  vec4 c = uViewProj * vec4(xz.x, y + 0.35, xz.y, 1.0);
  return c.w < -1.2 || abs(c.x) > c.w + 1.7 || c.y > c.w + 2.4 || c.y < -c.w - 2.4;
}
/* where blade number id of this cell stands, and its own dice */
vec2 bladeSpot(out int id, out uvec2 seed, out float rank){
  id = gl_InstanceID % int(aCell.z);
  uvec2 cs = uvec2(ivec2(floor(aCell.xy / ${cell}.0 + 0.5)) + 4096);
  vec4 hc = g_hash4(cs, 1u);
  uvec2 r2 = uvec2(uint(id)) * uvec2(3242174889u, 2447445414u) + uvec2(hc.xy * 4294967000.0);
  seed = uvec2(uint(id) + cs.x * 7919u, cs.y);
  rank = (float(id) + 0.5) / uKmax;
  return aCell.xy + vec2(r2 >> 8u) * (${cell}.0 / 16777216.0);
}`;

  /* the tufts of 25d-tufts.js, set out over the cells */
  const VS_GRASS = (G) => `
${HEAD(G)}
${SK.TUFTS.help}
void main(){
${SK.TUFTS.plant}
${SK.TUFTS.cut}
${SK.TUFTS.blade.replace('NONE;', 'drop();')}`;

  /* ---------- the same blades, worked out once each ----------
     VS_GRASS grows a blade anew for every one of its corners. For the picture the work is
     split: first a small image is painted in which every texel is one blade (where it
     stands, its curve, its colours), then the corners only read their blade back. */
  const BW = 2048;
  /* keep: what a corner needs to know of its blade, [type, name] of at most 25 numbers in
     all, next to R, where it stands. cut: the line where blade ends and corner begins */
  const halves = (G, src, cell, cut, keep, tail, prologue) => {
    const size = { float: 1, vec2: 2, vec3: 3 }, parts = [], read = [];
    for (const [type, name] of keep) {
      const at = [];
      for (let c = 0; c < size[type]; c++) { at.push(parts.length + 1); parts.push(size[type] > 1 ? `${name}.${'xyz'[c]}` : name); }
      const get = at.map((k) => `h_[${k >> 1}].${k & 1 ? 'y' : 'x'}`); read.push(`${type} ${name} = ${size[type] > 1 ? `${type}(${get.join(', ')})` : get[0]};`);
    }
    if (parts.length > 25) throw new Error('a blade must fit into four texels');
    const all = ['1.0', ...parts]; while (all.length < 26) all.push('0.0');
    const word = (k) => `packHalf2x16(vec2(${all[k * 2]}, ${all[k * 2 + 1]}))`;
    const head = HEAD(G, cell).replace(/layout\(location = \d\) in vec4 aBlade;.*\n/, 'flat in vec4 vCell; flat in float vBase;\n').replace(/layout\(location = 1\).*\n/, '').replace(/^out .*\n/gm, '')
      .replace(/void drop\(\)\{.*\}/, 'layout(location = 0) out uvec4 o0; layout(location = 1) out uvec4 o1; layout(location = 2) out uvec4 o2; layout(location = 3) out uvec4 o3;\nvoid drop(){ o0 = o1 = o2 = o3 = uvec4(0u); }')
      .replace('id = gl_InstanceID % int(aCell.z);', 'id = int(texelFetch(uIds, ivec2(gl_FragCoord.xy), 0).r);').replace('flat in vec4 vCell;', 'uniform highp usampler2D uIds; flat in vec4 vCell;').replace(/aCell/g, 'vCell');
    const from = src.indexOf('void main(){'), first = '  vec2 xz = bladeSpot(id, seed, rank);', mid = src.indexOf(cut);
    if (mid < 0 || !src.includes(first)) throw new Error('the blade cannot be cut in two');
    const bake = head + src.slice(from, mid).replace(first, `${first}\n  if (float(id) >= vCell.z) { drop(); return; }`) + (tail || '') + `
  o0 = uvec4(floatBitsToUint(R), ${word(0)});
  o1 = uvec4(${[1, 2, 3, 4].map(word).join(', ')});
  o2 = uvec4(${[5, 6, 7, 8].map(word).join(', ')});
  o3 = uvec4(${[9, 10, 11, 12].map(word).join(', ')});
}`;
    const helpers = (prologue && prologue.helpers) || '', grow = `
layout(location = 0) in vec4 aBlade;
layout(location = 1) in vec4 aCell;    /* the cell's corner, blades drawn in it, its first texel */
layout(location = 2) in float aId;     /* which blade of the cell */
uniform highp usampler2D uB0, uB1, uB2, uB3;
uniform mat4 uViewProj; uniform vec3 uCamPos; uniform vec3 uSunDir; uniform float uPixel;
out vec3 vPos; out vec3 vNormal; out vec3 vGround; out vec3 vColor; out vec4 vData; out vec2 vMore;
${helpers}
void main(){
  int at_ = int(aCell.w) + int(aId); ivec2 px_ = ivec2(at_ % ${BW}, at_ / ${BW});
  uvec4 b0 = texelFetch(uB0, px_, 0);
  if (b0.w == 0u) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); vPos = vec3(0.0); vNormal = vec3(0.0, 1.0, 0.0); vGround = vec3(0.0, 1.0, 0.0); vColor = vec3(0.0); vData = vec4(0.0); vMore = vec2(0.0); return; }
  uvec4 b1 = texelFetch(uB1, px_, 0), b2 = texelFetch(uB2, px_, 0), b3 = texelFetch(uB3, px_, 0);
  vec2 h_[13]; h_[0] = unpackHalf2x16(b0.w);
  ${[1, 2, 3].map((t) => [0, 1, 2, 3].map((c) => `h_[${t * 4 - 3 + c}] = unpackHalf2x16(b${t}.${'xyzw'[c]});`).join(' ')).join('\n  ')}
  vec3 R = uintBitsToFloat(b0.xyz); ${read.join(' ')}
${prologue.code}
` + prologue.body;
    return { bake, grow, cast: prologue.cast ? grow.replace(prologue.body, () => prologue.cast) : null };
  };
  /* What the blades throw on one another is asked of them as they stand in no wind. Their shadow used to sway with them, but it is painted on one picture in three: it lagged behind, jumped after, and the light
     on the grass at one's feet changed all the time. Standing still it needs no repainting to be right */
  const uncast = (t) => t.replace(/#ifdef CASTER[\s\S]*?#endif\n/, '');
  const BIT = (k) => `(int(flags + 0.5) & ${1 << k}) != 0`;
  const halfGrass = (G) => halves(G, VS_GRASS(G), CELL, SK.TUFTS.cut, SK.TUFTS.keep, '', { helpers: SK.TUFTS.help, code: '', body: SK.TUFTS.cut + uncast(SK.TUFTS.blade).replace('NONE;', SK.TUFTS.none + ';'), cast: SK.TUFTS.cut + SK.TUFTS.blade.replace('NONE;', SK.TUFTS.none + ';') });
  const halfTall = (G) => {
    const src = VS_TALL(G), cut = '  float t0 = aBlade.x, side = aBlade.y;', tail = `
  float pick_ = (0.8 + 0.36 * h3.w) * (0.88 + 0.24 * drift), blown_ = (gust - 0.6) * (crop ? 0.30 : 0.16) * uWind.z; stemC *= pick_ * (1.0 + 0.5 * blown_); headC *= pick_ * (1.0 + blown_);
  float flags = (leaf ? 1.0 : 0.0) + (crop ? 2.0 : 0.0) + float(kind) * 4.0, turn_ = atan(dir.y, dir.x), h3w = h3.w; vec2 gxz = gs;`;
    return halves(G, src, CELL, cut, [['float', 'flags'], ['vec3', 'P1'], ['vec3', 'P2'], ['float', 'turn_'], ['float', 'headAt'], ['float', 'headW'], ['float', 'stemW'], ['float', 'swell'], ['vec3', 'stemC'], ['vec3', 'headC'], ['vec2', 'gxz'], ['float', 'h3w'], ['float', 'clump0']], tail, {
      code: `  bool leaf = ${BIT(0)}, crop = ${BIT(1)}; int kind = int(flags + 0.5) >> 2; vec2 dir = vec2(cos(turn_), sin(turn_)), gs = gxz; vec4 h3 = vec4(h3w); float dB = distance(uCamPos, R);`,
      body: uncast(src.slice(src.indexOf(cut))).replace(/  col \*= \(0\.8 \+ 0\.36 \* h3\.w\).*\n/, '') });
  };
  const halfCarpet = (G) => {
    const src = VS_CARPET(G), cut = '  float t = aBlade.x, side = aBlade.y;', from = src.indexOf('  vec3 col = mix(m.tone'), to = src.indexOf('  col = mix(col * 0.88'), lift = /  pos\.y \+= (bloom .*);\n/;
    const tail = src.slice(from, to) + `
  if (bloom) col = h2.x < 0.56 ? vec3(0.72, 0.52, 0.035) : vec3(0.62, 0.62, 0.52);
  float lift = ${src.match(lift)[1]}, lying = bloom ? 0.0 : g_tussockShade(xz, uSunDir, g_tussockRank(C.g, 0.0), g_swardHigh(C.g), 0.03);
  float flags = (leaf ? 1.0 : 0.0) + (bloom ? 2.0 : 0.0), turn_ = atan(dir.y, dir.x), h1y = h1.y; vec2 gxz = ground.xz;`;
    const body = src.slice(src.indexOf(cut), from).replace(lift, '  pos.y += lift;\n') + src.slice(to).replace(/  if \(bloom\) col = .*\n/, '').replace('  col = mix(col * 0.88', '  if (!bloom) col = mix(col * 0.88').replace(/  float lying = .*\n/, '');
    return halves(G, src, CELL, cut, [['float', 'flags'], ['vec3', 'P1'], ['vec3', 'P2'], ['float', 'turn_'], ['float', 'wide'], ['float', 'lift'], ['vec3', 'col'], ['vec2', 'gxz'], ['float', 'lying'], ['float', 'h1y']], tail, {
      code: `  bool leaf = ${BIT(0)}, bloom = ${BIT(1)}; vec2 dir = vec2(cos(turn_), sin(turn_)); vec4 h1 = vec4(h1y); vec3 ground = vec3(gxz.x, sqrt(max(1.0 - dot(gxz, gxz), 0.0)), gxz.y);`, body: uncast(body) });
  };
  const halfTuft = (G) => {
    const src = VS_TUFT(G), cut = '  float point = g_hash(', tail = `
  float gust = g_gust(xz, uTime) * (1.0 - smoothstep(60.0, 160.0, dB)), along = pow(1.0 - clamp(V.y, 0.0, 1.0), 3.0), lean = (0.1 + 0.16 * gust) * H, dice = h1.w, shine = crop ? 2.0 : (0.3 + 0.6 * along) * (0.5 + 0.7 * h2.y);
  GMeadow m = g_meadow(xz); vec3 low = g_leafTone(m, S) * 0.8 * (0.8 + 0.4 * h2.z), top = g_headTone(m, S) * (0.8 + 0.4 * h2.z); vec2 gxz = normalize(vec3(-gs.x, 1.0, -gs.y)).xz, blow = normalize(uWind.xy + 1e-4);`;
    return halves(G, src, WIDE, cut, [['float', 'H'], ['float', 'W'], ['float', 'lean'], ['float', 'dice'], ['float', 'shine'], ['vec3', 'low'], ['vec3', 'top'], ['vec2', 'gxz'], ['vec2', 'blow']], tail, {
      code: `  vec3 V = normalize(uCamPos - R), sd = normalize(vec3(V.z, 0.0, -V.x));`, body: `
  float t = aBlade.x, b_ = aBlade.z, dF = distance(uCamPos, R);
  vec4 k_ = fract(sin(vec4(b_ * 12.9898, b_ * 39.346, b_ * 73.156, b_ * 93.989) + dice * vec4(78.233, 11.135, 52.235, 27.17)) * 437.585);
  float a_ = k_.x * 6.2832, out_ = sqrt(k_.y), way_ = a_ + (k_.z - 0.5) * 2.4, tilt = 0.16 + 0.75 * out_ * k_.w, tip = 0.42 + 0.62 * fract(k_.z * 7.0 + k_.x * 3.0);
  vec3 foot_ = vec3(cos(a_), 0.0, sin(a_)) * out_ * W; foot_.y = -dot(gxz, foot_.xz) / max(sqrt(1.0 - dot(gxz, gxz)), 0.3);
  vec3 pos = R + foot_ + vec3(cos(way_) * tilt, 1.0 - 0.32 * tilt, sin(way_) * tilt) * (t * H * tip) + sd * aBlade.y * max(H * 0.05, dF * uPixel * 1.15); pos.y -= 0.03; pos.xz += blow * t * t * lean;
  vPos = pos; vGround = vec3(gxz.x, sqrt(max(1.0 - dot(gxz, gxz), 0.0)), gxz.y); vNormal = normalize(vGround * 1.6 + V * 0.35 + vec3(cos(way_), 0.0, sin(way_)) * 0.4);
  vColor = (0.84 + 0.36 * k_.y) * mix(low * 1.18, top, shine > 1.5 ? 0.3 + 0.7 * t : t * shine);
  vData = vec4(0.3, mix(0.5, 1.0, t), 0.4 * t, 0.72); vMore = vec2(mix(0.74, 1.0, t), 0.95);
  gl_Position = uViewProj * vec4(pos, 1.0);
}` });
  };
  const VS_BAKE = `
layout(location = 1) in vec4 aCell;
layout(location = 2) in vec4 aBox;     /* first column, first row, columns, rows */
uniform float uRows;
flat out vec4 vCell; flat out float vBase;
void main(){ vCell = aCell; vBase = aCell.w; vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)); gl_Position = vec4((aBox.xy + q * aBox.zw) / vec2(${BW}.0, uRows) * 2.0 - 1.0, 0.0, 1.0); }`;

  /* ---------- the sward underfoot ----------
     what makes a meadow read as one skin of growth when you look down on it: very short fine
     grass lying every way, with drifts of clover and other small round leaves, thick enough
     that the soil only peeps through. Only near the eye; a few triangles a leaf. */
  const CARPET = { name: 'carpet', casts: 6, kmax: 10500, d0: 4.4, exp: 1.75, floor: 0.02, range: 30, lods: [5.5, 1e9], tall: 0.3 };
  const carpetShapes = () => [[0, 0.28, 0.56, 0.80], [0, 0.55]].map((ts) => { const v = [], i = []; strip(v, i, ts, 0); return { v, i }; });
  const VS_CARPET = (G) => `
${HEAD(G)}
void main(){
  int id; uvec2 seed; float rank;
  vec2 xz = bladeSpot(id, seed, rank);
  vec4 h1 = g_hash4(seed, 21u), h2 = g_hash4(seed, 23u);
  xz += (h1.xy - 0.5) * 0.34;
  if (fAt(distance(uCamPos.xz, xz)) <= rank || offScreen(xz) || g_inMap(xz) < 0.5) { drop(); return; }
  vec4 A = g_A(xz), B = g_B(xz), C = g_C(xz);
  float edge, crown;
  float pg = g_pathGrass(xz, A, edge, crown);
  float cover = max(C.r * pg, smoothstep(-0.06, 0.14, edge) * step(0.03, C.r)) * (1.0 - smoothstep(0.2, 0.6, B.r)) * (1.0 - 0.45 * smoothstep(0.35, 0.95, B.g)) * (1.0 - 0.75 * smoothstep(0.3, 0.8, B.a)) * (1.0 - smoothstep(0.25, 0.55, A.b));
  cover *= mix(1.0, smoothstep(0.50, 0.68, g_noise(xz * 1.1 + 57.0) * 0.75 + g_noise(xz * 4.3 + 9.0) * 0.25) * smoothstep(0.08, 0.65, g_W(xz).w), smoothstep(0.10, 0.34, B.g));      /* in the closed wood blades stand together where a little light falls; strewn one by one over the needles they were stubble */
  if (h1.z >= cover || g_rim(xz) < 0.03) { drop(); return; }
  /* a tussock is thick to its foot: hardly anything lives under it */
  { vec2 a_; float R_; if (h2.w * 0.999 < 0.8 && g_tussockIn(xz, g_tussockRank(C.g, 0.0), 1.0, a_, R_).x > 0.15) { drop(); return; } }
  /* fine grass too comes up in small tufts, five or ten blades from one foot. Each for itself they stood on the bare earth like chives */
  vec2 q_ = xz / 0.115, c_ = floor(q_); vec4 hc = g_hash4(uvec2(ivec2(c_) + 65536), 27u); vec2 from_ = xz - (c_ + 0.5 + (hc.xy - 0.5) * 0.7) * 0.115; bool lone = h2.w * 0.999 > 0.86; if (!lone) xz -= from_ * (0.62 + 0.24 * hc.z);
  vec2 gs;
  float y = g_height(xz, gs);
  vec3 R = vec3(xz.x, y, xz.y);
  float dB = distance(uCamPos, R);
  float f = fAt(dB);
  float grow = clamp((f - rank) / (f * 0.3 + 0.0004), 0.0, 1.0);
  if (grow <= 0.0) { drop(); return; }
  vec3 ground = normalize(vec3(-gs.x, 1.0, -gs.y));
  GMeadow m = g_meadow(xz);

  /* drifts of clover and small round-leaved herbs among the fine grass */
  float drift = g_noise(xz * 1.9 + 31.0) * 0.62 + g_noise(xz * 5.7 + 7.0) * 0.38;
  bool leaf = drift > 0.6 && h2.x < 0.24 + smoothstep(0.6, 0.76, drift) * 0.56 && B.g < 0.12 && h2.y < smoothstep(4.0, 11.0, dB);      /* from nearby they were green coins: there the modelled herbs stand */
  float len = (0.044 + 0.096 * h1.w * h1.w + 0.06 * C.g * h1.w) * mix(0.75, 1.35, hc.w);
  float wide = mix(0.0030, 0.0066, h2.y * h2.y);
  float droop = clamp(0.22 + 0.55 * h2.z + (lone ? 0.2 : length(from_) * 4.0), 0.2, 0.92);
  if (leaf) { len = 0.02 + 0.03 * h1.w; wide = len * (0.72 + 0.45 * h2.y); droop = 0.86 + 0.1 * h2.z; }
  /* a few small flower heads over the turf: yellow and white, thicker in some drifts */
  float bloomy = smoothstep(0.58, 0.8, g_noise(xz * 0.72 + 131.0));
  bool bloom = fract(h1.y * 53.7 + h2.w * 19.3) < 0.0016 + 0.011 * bloomy;
  if (bloom) { leaf = true; len = 0.011 + 0.008 * h1.w; wide = len * 1.05; droop = 0.92; }
  len *= grow * mix(1.0, 1.3, smoothstep(4.0, 15.0, dB)) * mix(0.6, 1.0, smoothstep(0.0, 0.45, edge));
  len *= smoothstep(0.1, 0.4, distance(uCamPos, R));
  if (len < 0.006) { drop(); return; }
  float swell = min(pow(1.0 / max(f, 0.01), 0.55), 5.0);
  wide = max(wide * (leaf ? min(swell, 2.6) : swell), dB * uPixel * 0.9);

  float a = h2.w * 43.7;
  vec2 dir = normalize(vec2(cos(a), sin(a)) * 0.55 + (lone ? vec2(0.0) : from_ / 0.05) + 1e-4);
  vec2 windDir = normalize(uWind.xy + vec2(1e-4));
  vec2 sway = windDir * (g_gust(xz, uTime) * 0.05 + sin(uTime * 1.4 + h1.w * 17.0) * 0.006) * len * uWind.z;
  vec3 d3 = vec3(dir.x, 0.0, dir.y);
  float reach = droop * 0.85, rise = 1.0 - droop * droop * 0.55 - max(droop - 0.74, 0.0) * 1.1;
  vec3 P1 = vec3(0.0, len * (0.78 - droop * 0.1), 0.0) + d3 * len * reach * 0.2;
  vec3 P2 = d3 * len * reach + vec3(0.0, len * max(rise, 0.1), 0.0);
  P2.xz += sway; P1.xz += sway * 0.3;
  float t = aBlade.x, side = aBlade.y;
  vec3 c = P1 * (2.0 * (1.0 - t) * t) + P2 * (t * t);
  vec3 tg = normalize(P1 * (2.0 * (1.0 - t)) + (P2 - P1) * (2.0 * t));
  vec3 sd = vec3(-dir.y, 0.0, dir.x);
  vec3 n = normalize(cross(sd, tg));
  if (dot(n, uCamPos - (R + c)) < 0.0) n = -n;
  float wt = t > 0.995 ? 0.0 : leaf ? pow(sin(3.14159 * clamp(t * 0.82 + 0.1, 0.0, 1.0)), 0.5) : (1.0 - pow(t, 1.8)) * (0.7 + 0.3 * smoothstep(0.0, 0.3, t));
  vec3 pos = R + c + sd * (side * wide * 0.5 * wt);
  pos.y += bloom ? 0.07 + 0.09 * h2.y + 0.05 * C.g : leaf ? 0.008 + 0.03 * h1.y * h1.y : -0.006;

  vec3 col = mix(m.tone, vec3(0.070, 0.092, 0.026), 0.25 + h1.x * 0.45) * (0.90 + 0.24 * h2.x);
  if (!leaf && h2.z > mix(0.86, 0.58, max(smoothstep(0.5, -0.1, edge), m.dry * 0.7))) col = mix(col, vec3(0.122, 0.106, 0.052) * (0.7 + 0.5 * h1.y), 0.72);
  if (leaf) col = mix(col, vec3(0.062, 0.104, 0.030), 0.62) * (0.9 + 0.30 * h1.y);
  col = mix(col * 0.88, col * 1.24 + vec3(0.01, 0.015, 0.0), smoothstep(0.0, 0.9, t));
  if (bloom) col = h2.x < 0.56 ? vec3(0.72, 0.52, 0.035) : vec3(0.62, 0.62, 0.52);

  vPos = pos;
  vNormal = normalize(mix(n, ground, 0.3) + sd * side * 0.34);
  vGround = ground;
  vColor = col;
  float up = smoothstep(0.0, 0.8, t);
  float lying = bloom ? 0.0 : g_tussockShade(xz, uSunDir, g_tussockRank(C.g, 0.0), g_swardHigh(C.g), 0.03);
  vData = vec4(side, bloom ? 1.0 : leaf ? mix(0.34, 1.0, up) : mix(0.12, 1.0, up * (0.6 + 0.4 * up)), bloom ? 0.2 : 0.42 * up, bloom ? 0.85 : leaf ? 0.45 : 0.62);
  vMore = vec2((bloom ? 1.0 : leaf ? mix(0.72, 1.0, h1.y) : mix(0.56, 1.0, up)) * (1.0 - 0.74 * lying), leaf ? 0.74 : 0.84);
  gl_Position = uViewProj * vec4(pos, 1.0);
}`;

  /* ---------- what stands above the sward ----------
     flowering culms of the big grasses with their own heads, broad reed leaves, and the
     crops: wheat with ears, flax in flower. Which, where and how thick comes from the map. */
  const TALL = { name: 'tallgrass', casts: SK.GRASS_CAST, kmax: 1150, d0: 9, exp: 1.3, floor: 0.06, range: 95, lods: [5.5, 20, 1e9], tall: 1.9 };
  const tallShapes = () => [[0, 0.22, 0.46, 0.66, 0.74].concat(Array.from({ length: 30 }, (_, i) => 0.745 + (i + (i & 1 ? 0.62 : 0)) * 0.0082)), [0, 0.4, 0.74, 0.8, 0.87, 0.94], [0, 0.74, 0.87]].map((ts) => {
    const v = [], i = [];
    /* near by the head is cut into spikelets, left and right in turn; further off a plain spindle */
    const many = ts.length > 20; ts.forEach((t, r) => v.push(t, -1, 0, many ? ((r >> 1) & 1 ? (r & 1 ? 1 : 0.25) : 0.6) : 0.5, t, 1, 0, many ? ((r >> 1) & 1 ? 0.6 : r & 1 ? 1 : 0.25) : 0.5)); v.push(1, 0, 0, 0);
    for (let r = 0; r + 1 < ts.length; r++) { const a = r * 2; i.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
    const a = (ts.length - 1) * 2; i.push(a, a + 1, a + 2);
    return { v, i };
  });
  const VS_TALL = (G) => `
${HEAD(G)}
void main(){
  int id; uvec2 seed; float rank;
  vec2 xz = bladeSpot(id, seed, rank);
  vec4 h1 = g_hash4(seed, 41u), h2 = g_hash4(seed, 43u), h3 = g_hash4(seed, 47u);
  xz += (h1.xy - 0.5) * 0.3;
  if (fAt(distance(uCamPos.xz, xz)) <= rank || offScreen(xz) || g_inMap(xz) < 0.5) { drop(); return; }
  int kind = int(g_stand(xz + (h3.xy - 0.5) * 1.2).y);
  float big = g_stand(xz).x;
  if (kind == 0 || big < 0.08) { drop(); return; }
  bool crop = kind > 6;
  float want = kind == 1 ? 0.36 : kind == 2 ? 0.7 : kind == 3 ? 0.26 + 0.34 * smoothstep(0.72, 0.95, big) : kind == 4 ? 0.24 : kind == 5 ? 0.5 : kind == 6 ? 0.4 : 1.0;
  if (kind == 1) want *= 0.35 + 1.1 * g_noise(xz * 0.31 + 5.0);
  if (h1.z >= want * smoothstep(0.1, 0.6, big)) { drop(); return; }
  if (!crop) { vec4 A = g_A(xz); if (A.r * 6.0 - A.g * 4.0 < 0.35 || A.b > 0.4) { drop(); return; } }
  if (!crop && kind != 1) { vec2 c = floor(xz / 0.62); vec4 k = g_hash4(uvec2(ivec2(c) + 8192), 51u); xz = mix(xz, (c + 0.25 + 0.5 * k.xy) * 0.62, 0.62); }
  /* once more where it really stands: a clump may have been drawn into the stream. Only reeds wade, and no deeper than a hand */
  if (!crop && g_A(xz).a * 4.0 - 1.0 < (kind == 2 ? -0.12 : -0.03)) { drop(); return; }
  vec2 gs; float y = g_height(xz, gs);
  vec3 R = vec3(xz.x, y, xz.y);
  float dB = distance(uCamPos, R), f = fAt(dB);
  float grow = clamp((f - rank) / (f * 0.25 + 0.0004), 0.0, 1.0);
  if (grow <= 0.0) { drop(); return; }

  bool leaf = kind == 2 ? h3.z < 0.82 : kind == 7 ? h3.z < 0.24 : kind == 8 ? h3.z < 0.3 : kind == 3 ? h3.z < 0.3 : false;
  float drift = g_noise(xz * 0.22 + 63.0), H, stemW = 0.0027, headAt = 0.82, headW = 0.012, droop = 0.16 + 0.22 * h2.z;
  vec3 stemC = vec3(0.138, 0.126, 0.056), headC = vec3(0.3, 0.24, 0.12);
  if (kind == 1) {
    H = 0.68 + 0.42 * h1.w;
    float q = clamp((g_noise(xz * 0.061 + 163.0) - 0.5) * 1.9 + 0.5 + (h2.x - 0.5) * 0.5, 0.0, 1.0);      /* each kind keeps to its own drifts */
    if (q < 0.38) { headAt = 0.92; headW = 0.0075; headC = vec3(0.165, 0.130, 0.068); droop *= 0.6; }
    else if (q < 0.72) { headAt = 0.83; headW = 0.0125; headC = vec3(0.180, 0.108, 0.066); droop += 0.14; }
    else { headAt = 0.81; headW = 0.0135; headC = vec3(0.215, 0.155, 0.084); droop += 0.2; }
  } else if (kind == 2) { H = 1.15 + 0.6 * h1.w; stemW = 0.005; headAt = 0.86; headW = 0.026; headC = vec3(0.17, 0.115, 0.085); stemC = vec3(0.13, 0.15, 0.06); if (leaf) H *= 0.86; }
  else if (kind == 3) { float full = smoothstep(0.72, 0.95, big); H = 1.0 + 0.4 * h1.w + 0.35 * full; headAt = mix(0.82, 0.78, full); headW = mix(0.013, 0.0175, full); headC = mix(vec3(0.26, 0.21, 0.11), vec3(0.235, 0.165, 0.10), full) * (0.75 + 0.5 * h2.w); droop += 0.16; }
  else if (kind == 4) { H = 0.75 + 0.35 * h1.w; headAt = 0.88; headW = 0.016; headC = vec3(0.16, 0.165, 0.08); }
  else if (kind == 5) { H = 0.32 + 0.2 * h1.w; stemW = 0.0016; headAt = 0.6; headW = 0.017; headC = vec3(0.2, 0.155, 0.085); droop += 0.12; }
  else if (kind == 6) { H = 0.3 + 0.2 * h1.w; stemW = 0.0018; headAt = 0.78; headW = 0.011; headC = vec3(0.32, 0.26, 0.13); droop += 0.1; }
  else if (kind == 7) { H = 0.88 + 0.2 * h1.w + 0.14 * (drift - 0.5); stemW = 0.0036; headAt = 0.9; headW = 0.017; stemC = vec3(0.285, 0.222, 0.118) * (0.82 + 0.36 * h2.x); headC = vec3(0.335, 0.248, 0.122) * (0.8 + 0.4 * h1.w); droop = 0.1 + 0.2 * h2.z + 0.12 * drift; }
  else { H = 0.56 + 0.16 * h1.w; stemW = 0.0026; headAt = 0.95; headW = 0.026; stemC = vec3(0.085, 0.125, 0.05); headC = h2.x < 0.36 ? vec3(0.19, 0.25, 0.44) : vec3(0.16, 0.165, 0.07); droop = 0.08 + 0.14 * h2.z; }
  if (leaf) { H *= 0.82; droop = kind == 2 ? 0.34 + 0.42 * h2.z : 0.6 + 0.32 * h2.z; if (kind != 2) stemC = mix(stemC, vec3(0.2, 0.17, 0.08), 0.4); else stemC = mix(vec3(0.05, 0.092, 0.036), vec3(0.1, 0.13, 0.045), h3.w); }
  if (!crop) { H *= kind == 2 ? 0.8 : kind == 1 ? 0.74 : 0.6; stemW *= 1.5; }
  H *= grow * mix(0.6, 1.0, smoothstep(0.1, 0.7, big)) * smoothstep(0.4, 1.7, distance(uCamPos.xz, xz));
  if (H < 0.08) { drop(); return; }
  float swell = min(pow(1.0 / max(f, 0.01), 0.5), 4.0);

  vec2 windDir = normalize(uWind.xy + vec2(1e-4));
  float a = h2.w * 6.2832, comb = g_noise(xz / 3.1 + 11.0) * 14.0;
  vec2 dir = normalize(vec2(cos(a), sin(a)) * 0.7 + windDir * 0.7 + vec2(cos(comb), sin(comb)) * 0.5);
  float calm = 1.0 - smoothstep(18.0, 46.0, dB);
  float gust = g_gust(xz, uTime);
  vec2 sway = (windDir * (gust * 0.16 + 0.02 * sin(uTime * (1.7 + h1.w) + h2.y * 6.28)) + vec2(-windDir.y, windDir.x) * 0.018 * sin(uTime * 1.3 + h1.w * 17.0)) * H * uWind.z * calm;
  vec3 d3 = vec3(dir.x, 0.0, dir.y);
  float reach = droop * 0.8, rise = 1.0 - droop * droop * 0.5;
  vec3 P1 = vec3(0.0, H * 0.72, 0.0) + d3 * H * reach * 0.14, P2 = d3 * H * reach + vec3(0.0, H * rise, 0.0);
  P2.xz += sway; P1.xz += sway * 0.3;
  float clump0 = g_tussockShade(xz, uSunDir, 0.6, 0.42, 0.1);
  float t0 = aBlade.x, side = aBlade.y;
  float t = leaf ? t0 : t0 < 0.74 ? t0 / 0.74 * headAt : headAt + (t0 - 0.74) / 0.26 * (1.0 - headAt);
  vec3 c = P1 * (2.0 * (1.0 - t) * t) + P2 * (t * t);
  vec3 tg = normalize(P1 * (2.0 * (1.0 - t)) + (P2 - P1) * (2.0 * t));
  vec3 toCam = normalize(uCamPos - (R + c));
  vec3 sd = normalize(cross(tg, toCam) + 1e-4);
  if (leaf) { vec3 own = normalize(vec3(-dir.y, 0.0, dir.x)); sd = normalize(mix(own, sd * sign(dot(own, sd) + 1e-5), 0.45)); }
  float wide, head = leaf ? 0.0 : step(0.741, t0);
  if (leaf) wide = (kind == 2 ? 0.016 + 0.011 * h3.w : 0.0125) * (1.0 - pow(t, 2.4) * 0.92) * (0.6 + 0.4 * smoothstep(0.0, 0.25, t));
  else if (head > 0.5) { float u = (t0 - 0.74) / 0.26; wide = headW * (crop ? 1.0 : kind == 1 ? 0.95 : 0.66) * pow(sin(3.14159 * clamp(u * 0.86 + 0.12, 0.0, 1.0)), 0.7) * mix(1.0, 0.3 + 0.9 * aBlade.w, kind == 7 || kind == 8 ? 0.5 : 0.95); }
  else wide = stemW * (1.0 - 0.35 * t);
  if (t0 > 0.995) wide = 0.0;
  else wide = max(wide * mix(swell, min(swell, 2.0), head), dB * uPixel * (head > 0.5 ? 1.4 : 1.15));
#ifdef CASTER
  wide = max(wide, 0.0085);
#endif
  vec3 n = normalize(cross(sd, tg)); if (dot(n, toCam) < 0.0) n = -n;
  vec3 pos = R + c + sd * side * wide * 0.5; pos.y -= 0.01;
#ifdef CASTER
  gl_Position = uViewProj * vec4(pos, 1.0); return;
#endif
  vec3 col = leaf ? mix(stemC * 0.8, stemC * 1.25, t) : mix(mix(stemC * vec3(0.62, 0.72, 0.6), stemC, smoothstep(0.1, 0.6, t)), headC, head);
  col *= (0.8 + 0.36 * h3.w) * (0.88 + 0.24 * drift);      /* (halfTall) a gust lays the ears over and shows their pale side: it runs through the corn as a light */
  vPos = pos;
  vNormal = normalize(n + sd * side * (leaf ? 0.4 : 0.9));
  vGround = normalize(vec3(-gs.x, 1.0, -gs.y));
  vColor = col;
  float up = clamp(c.y / max(crop ? 0.85 : 0.6, 0.1), 0.0, 1.0);
  vData = vec4(side, mix(crop ? 0.2 : 0.22, 1.0, up * up), leaf ? 0.26 * up : 0.14 * up, 0.5);
  vMore = vec2(mix(crop ? 0.16 : 0.20, 1.0, smoothstep(0.2, 0.9, up)) * (1.0 - 0.55 * (1.0 - smoothstep(0.5, 1.1, up)) * clump0), 0.82);
  gl_Position = uViewProj * vec4(pos, 1.0);
}`;

  /* ---------- the sward seen from far ----------
     past the reach of single blades, whole tufts: five points on one foot, as tall as the
     stand they speak for and wider the further off, so the meadow keeps its rough skyline
     and its movement of light out to where a tuft is smaller than a pixel */
  const WIDE = 12;
  const TUFT = { name: 'fartufts', kmax: 420, d0: 46, exp: 1.12, floor: 0, range: 380, lods: [1e9], tall: 1.5 };
  const tuftShapes = () => [(() => { const v = [], i = []; for (let b = 0; b < 11; b++) { const o = v.length / 4; v.push(0, -1, b, 0, 0, 1, b, 0, 1, 0, b, 0); i.push(o, o + 1, o + 2); } return { v, i }; })()];      /* eleven loose blades about one foot: set out in the round, each with its own height and lean */
  const VS_TUFT = (G) => `
${HEAD(G, WIDE)}
void main(){
  int id; uvec2 seed; float rank;
  vec2 xz = bladeSpot(id, seed, rank);
  vec4 h1 = g_hash4(seed, 61u), h2 = g_hash4(seed, 63u);
  xz += (h1.xy - 0.5) * 1.1;
  float flatD = distance(uCamPos.xz, xz);
  if (flatD < 26.0 || fAt(flatD) <= rank || offScreen(xz) || g_inMap(xz) < 0.5) { drop(); return; }
  vec4 A = g_A(xz), B = g_B(xz), C = g_C(xz); vec2 S = g_stand(xz).xy;
  bool crop = S.y > 6.5;
  float edge = A.r * 6.0 - A.g * 4.0;
  float cover = crop ? S.x : C.r * smoothstep(0.1, 0.5, edge) * (1.0 - smoothstep(0.15, 0.4, A.b)) * (1.0 - smoothstep(0.2, 0.6, B.r)) * (1.0 - 0.6 * smoothstep(0.3, 0.9, B.g)) * (1.0 - smoothstep(0.3, 0.7, B.a));
  if (h1.z >= cover) { drop(); return; }
  vec2 gs; float y = g_height(xz, gs);
  vec3 R = vec3(xz.x, y, xz.y);
  float dB = distance(uCamPos, R), f = fAt(dB);
  float grow = clamp((f - rank) / (f * 0.3 + 0.0004), 0.0, 1.0) * smoothstep(26.0, 60.0, dB);
  float H = g_standHeight(C.g, S) * (0.72 + 0.6 * h1.w) * grow;
  if (H < 0.04) { drop(); return; }
  float swell = min(pow(1.0 / max(f, 0.01), 0.5), 3.4);
  float W = (0.16 + 0.12 * h2.x) * swell;
  vec3 V = normalize(uCamPos - R), sd = normalize(vec3(V.z, 0.0, -V.x));
  float point = g_hash(vec2(float(id) + aBlade.z * 17.0, aCell.x + aCell.y * 3.0));
  float t = aBlade.x, tip = (0.55 + 0.6 * point);
  vec3 pos = R + sd * aBlade.y * W + vec3(0.0, t * H * tip - 0.03, 0.0);
  float gust = g_gust(xz, uTime);
  pos.xz += normalize(uWind.xy + 1e-4) * t * t * H * (0.1 + 0.16 * gust * (1.0 - smoothstep(60.0, 160.0, dB)));
  GMeadow m = g_meadow(xz);
  float along = pow(1.0 - clamp(V.y, 0.0, 1.0), 3.0);
  vec3 col = mix(g_leafTone(m, S) * 0.8, g_headTone(m, S), crop ? 0.3 + 0.7 * t : t * (0.3 + 0.6 * along) * (0.5 + 0.7 * h2.y)) * (0.8 + 0.4 * h2.z);
  vPos = pos; vGround = normalize(vec3(-gs.x, 1.0, -gs.y)); vNormal = normalize(vGround * 1.4 + V * 0.5 + sd * aBlade.y * 0.5);
  vColor = col;
  vData = vec4(0.3, mix(0.12, 1.0, t * (0.55 + 0.45 * t)), 0.3 * t, 0.6); vMore = vec2(mix(0.28, 1.0, t), 0.95);
  gl_Position = uViewProj * vec4(pos, 1.0);
}`;

  const FS = () => `
${SK.GLSL_FRAME}
${SK.GLSL_LIGHTING}
uniform float uTaps, uDebug;
in vec3 vPos;
in vec3 vNormal;
in vec3 vGround;
in vec3 vColor;
in vec4 vData;
in vec2 vMore;
${SK.GLSL_PLATES}
void main(){
  vec3 Ng = normalize(vGround);
  vec3 N = normalize(mix(normalize(vNormal), Ng, vData.w));
  SKSurface s;
  s.P = vPos; s.N = N; s.Ng = Ng;
  /* a pale midrib down the middle, darker edges */
  s.albedo = vColor * (0.96 + 0.1 * (1.0 - smoothstep(0.04, 0.42, abs(vData.x))));
  /* further off one looks along the sward, into its own shade between the blades: it sinks to a deeper,
     duller olive with distance (references: 64 67 29 near, 68 72 36 at sixty metres) */
  { float off = smoothstep(7.0, 38.0, length(vPos - uCamPos)); s.albedo = mix(s.albedo, mix(s.albedo, vec3(dot(s.albedo, vec3(0.3, 0.6, 0.1))) * vec3(0.90, 1.04, 0.36), 0.25) * 0.9, off); }
  s.ao = vData.y; s.rough = vMore.y; s.metal = 0.0; s.thin = vData.z;
  sk_plate(s, vMore.x, 4);
}`;

  /* ---------- blade shapes: rows of two vertices and a point at the tip ---------- */
  const strip = (verts, idx, ts, part) => {
    const first = verts.length / 4;
    for (const t of ts) verts.push(t, -1, part, 0, t, 1, part, 0);
    verts.push(1, 0, part, 0);
    for (let i = 0; i + 1 < ts.length; i++) { const a = first + i * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
    const a = first + (ts.length - 1) * 2;
    idx.push(a, a + 1, a + 2);
  };
  const stem = (verts, idx, ts, part) => {
    const first = verts.length / 4;
    for (const t of ts) verts.push(t, -1, part, 0, t, 1, part, 0);
    for (let i = 0; i + 1 < ts.length; i++) { const a = first + i * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
  };
  /* a pointed oval: tip, rows, tip */
  const oval = (verts, idx, ts, part) => {
    const first = verts.length / 4;
    verts.push(0, 0, part, 0);
    for (const t of ts) verts.push(t, -1, part, 0, t, 1, part, 0);
    verts.push(1, 0, part, 0);
    idx.push(first, first + 2, first + 1);
    for (let i = 0; i + 1 < ts.length; i++) { const a = first + 1 + i * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
    const a = first + 1 + (ts.length - 1) * 2;
    idx.push(a, a + 1, a + 2);
  };
  /* ---------- the sieve ----------
     Every cell sent its full number of tufts to the card, and the card threw out those that found no light, no soil or no meadow of their kind. In a closed wood that was nearly all of them: six million triangles a
     picture to draw a dozen tufts. Whether a blade may stand at all depends on its place alone, never on the walker, so it is asked once, here, with the same dice and the same maps, a hair more kindly than the card asks.
     Only those that pass are sent; the card still has the last word */
  const H4 = new Float64Array(4), hash4 = (x, y, salt) => {
    let n = Math.imul(x, 1597334677) ^ Math.imul(y, -482951495) ^ Math.imul(salt, -1496170881); n = Math.imul(n ^ (n >>> 16), -2048144777); n ^= n >>> 13;
    for (let i = 0; i < 4; i++) { let v = i === 0 ? n : i === 1 ? (Math.imul(n, 1664525) + 1013904223) | 0 : i === 2 ? (Math.imul(n, 22695477) + 1) | 0 : (Math.imul(n, 69069) + 12345) | 0; v ^= v >>> 16; v = Math.imul(v, -1640531527); v ^= v >>> 15; H4[i] = (v >>> 8) / 16777216; }
  };
  const sieves = (G, sm = SK.smooth) => {
    const M = G.MAP, N = M.w; let k0 = 0, fx = 0, fz = 0; const near = (x, z) => { const px = Math.min(Math.max((x - M.x0) / M.step, 0), N - 1.001), pz = Math.min(Math.max((z - M.z0) / M.step, 0), N - 1.001), i = px | 0, j = pz | 0; fx = px - i; fz = pz - j; k0 = j * N + i; };
    const of = (T, c, w = 4) => { const k = k0 * w + c, r = w, d = N * w; return ((T[k] * (1 - fx) + T[k + r] * fx) * (1 - fz) + (T[k + d] * (1 - fx) + T[k + d + r] * fx) * fz) / 255; };
    const walk = (cell, salt, loose, test) => (x, z, from, to, out) => {
      const cx = (Math.floor(x / cell + 0.5) + 4096) | 0, cz = (Math.floor(z / cell + 0.5) + 4096) | 0; hash4(cx, cz, 1); const ox = Math.fround(H4[0] * 4294967040), oz = Math.fround(H4[1] * 4294967040), s0 = Math.imul(cx, 7919);
      for (let id = from; id < to; id++) { const rx = (Math.imul(id, -1052792407) + ox) >>> 0, rz = (Math.imul(id, -1847521882) + oz) >>> 0, sx = (id + s0) | 0; hash4(sx, cz, salt); const a = x + (rx >>> 8) * (cell / 16777216) + (H4[0] - 0.5) * loose, b = z + (rz >>> 8) * (cell / 16777216) + (H4[1] - 0.5) * loose; if (test(a, b, H4[2], sx, cz)) out.push(id); }
    };
    return {
      grass: walk(CELL, 2, 0.13, (x, z, die) => {
        near(x, z); if (of(G.A, 0) * 6 - of(G.A, 1) * 4 < 0.7) return true; const lit = of(G.B, 1), c = of(G.C, 0), open = (c >= 0.026 ? 1 : c) * (1 - sm(0.2, 0.6, of(G.B, 0))) * (1 - 0.42 * sm(0.35, 0.95, lit)) * (1 - 0.6 * sm(0.3, 0.8, of(G.B, 3))), w = sm(0.10, 0.34, lit);
        return die < open + (w > 0 ? (0.9 * sm(0.58, 0.68, G.lattice(x * 1.1 + 57, z * 1.1 + 57) + 0.006) * sm(0.10, 0.70, of(G.W, 3) + 0.006) - open) * w : 0) + 0.015;
      }),
      carpet: walk(CELL, 21, 0.34, (x, z, die) => {
        near(x, z); if (of(G.A, 0) * 6 - of(G.A, 1) * 4 < 0.7) return true; const lit = of(G.B, 1), c = of(G.C, 0), open = (c >= 0.026 ? 1 : c) * (1 - sm(0.2, 0.6, of(G.B, 0))) * (1 - 0.45 * sm(0.35, 0.95, lit)) * (1 - 0.75 * sm(0.3, 0.8, of(G.B, 3))), w = sm(0.10, 0.34, lit); if (die >= open + 0.015) return false; if (w <= 0) return true;
        return die < open * (1 + (sm(0.50, 0.68, G.lattice(x * 1.1 + 57, z * 1.1 + 57) * 0.75 + G.lattice(x * 4.3 + 9, z * 4.3 + 9) * 0.25 + 0.006) * sm(0.08, 0.65, of(G.W, 3) + 0.006) - 1) * w) + 0.015;
      }),
      tall: walk(CELL, 41, 0.3, (x, z, die, sx, sz) => {
        near(x, z); const big = of(G.F, 0, 2); if (big < 0.076) return false; hash4(sx, sz, 47); const a = x + (H4[0] - 0.5) * 1.2, b = z + (H4[1] - 0.5) * 1.2, i = Math.min(Math.max(Math.floor((a - M.x0) / M.step + 0.5), 0), N - 1), j = Math.min(Math.max(Math.floor((b - M.z0) / M.step + 0.5), 0), N - 1), kind = Math.floor(G.F[(j * N + i) * 2 + 1] / 255 * 9.1071 + 0.5); if (kind === 0) return false;
        let want = kind === 1 ? 0.36 : kind === 2 ? 0.7 : kind === 3 ? 0.26 + 0.34 * sm(0.72, 0.95, big + 0.004) : kind === 4 ? 0.24 : kind === 5 ? 0.5 : kind === 6 ? 0.4 : 1; if (kind === 1) want *= 0.35 + 1.1 * (G.lattice(x * 0.31 + 5, z * 0.31 + 5) + 0.006); return die < want * sm(0.1, 0.6, big + 0.004) + 0.005;
      }),
      tufts: walk(WIDE, 61, 1.1, (x, z, die) => {
        near(x, z); const i = fx >= 0.5 ? 1 : 0, j = fz >= 0.5 ? 1 : 0, crop = G.F[(k0 + i + j * N) * 2 + 1] / 255 * 9.1071 > 6.4, big = of(G.F, 0, 2); const c = of(G.C, 0) * (1 - sm(0.2, 0.6, of(G.B, 0))) * (1 - 0.6 * sm(0.3, 0.9, of(G.B, 1))) * (1 - sm(0.3, 0.7, of(G.B, 3))); return die < (crop ? Math.max(big, c) : c) + 0.012;
      }),
    };
  };
  /* one field of blades: its program, its shapes, and the per-frame cell lists */
  const makeField = (gl, engine, cfg, vsSource, shapes, cells, flag) => {
    { const Q = SK.PROFILE; if (Q.key !== 'ultra') { cfg = Object.assign({}, cfg, { kmax: Math.max(8, Math.round(cfg.kmax * Q.veg)), range: Math.max(28, cfg.range * Q.far), lods: cfg.lods.map((v) => v * Q.far) }); if (!Q.casts) cfg.casts = 0; } }
    const CELL = cells.size;
    const split = cfg.halves, program = new SK.Program(gl, split ? split.grow : vsSource, FS(), cfg.name);
    /* the very same blades, seen from the sun, for the fine shadow map */
    const caster = cfg.casts ? new SK.Program(gl, '#define CASTER\n' + (split && split.cast ? split.cast : vsSource), 'void main(){}', cfg.name + '-shadow') : null;
    const cellBuffer = gl.createBuffer();
    const MAXCELLS = 4200;
    const counts = SHARES.map((s) => Math.max(8, Math.round(cfg.kmax * s)));
    const geos = shapes.map((s) => {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      SK.glx.buffer(gl, new Float32Array(s.v));
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0);
      gl.enableVertexAttribArray(1);
      SK.glx.buffer(gl, new Uint16Array(s.i), gl.STATIC_DRAW, gl.ELEMENT_ARRAY_BUFFER);
      gl.bindVertexArray(null);
      if (!split) return { vao, count: s.i.length };
      /* a whole cell of blades as one mesh: a card is slow at hundreds of thousands of copies
         of something with five corners, and quick at a hundred copies of something big */
      const per = s.v.length / 4, many = counts[0], V = new Float32Array(per * many * 5), I = new Uint32Array(s.i.length * many);
      for (let b = 0, v = 0, i = 0; b < many; b++) { for (let q = 0; q < per; q++) { V[v++] = s.v[q * 4]; V[v++] = s.v[q * 4 + 1]; V[v++] = s.v[q * 4 + 2]; V[v++] = s.v[q * 4 + 3]; V[v++] = b; } for (const q of s.i) I[i++] = q + b * per; }
      const big = gl.createVertexArray(); gl.bindVertexArray(big);
      SK.glx.buffer(gl, V); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 20, 0); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 20, 16);
      gl.enableVertexAttribArray(1); gl.vertexAttribDivisor(1, 1);
      SK.glx.buffer(gl, I, gl.STATIC_DRAW, gl.ELEMENT_ARRAY_BUFFER); gl.bindVertexArray(null);
      return { vao, big, count: s.i.length };
    });
    /* the image of blades (see halves): four words of four, one texel a blade */
    /* the blades seen from the sun reach out to the second map now (SK.GRASS_CAST), not 14 m: six times the room */
    let sheet = null, sunSheet = null; const BH = cfg.rows, SUN_ROWS = 48;
    if (split) for (const forSun_ of split.cast ? [false, true] : [false]) {
      const tex = [0, 1, 2, 3].map(() => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32UI, BW, forSun_ ? SUN_ROWS : BH); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); return t; });
      gl.bindTexture(gl.TEXTURE_2D, null);
      const fbo = gl.createFramebuffer(), all = [0, 1, 2, 3].map((i) => gl.COLOR_ATTACHMENT0 + i); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); tex.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, all[i], gl.TEXTURE_2D, t, 0)); gl.drawBuffers(all); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      const vao = gl.createVertexArray(), buffer = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      for (const i of [1, 2]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, (i - 1) * 16); gl.vertexAttribDivisor(i, 1); } gl.bindVertexArray(null);
      const R_ = forSun_ ? SUN_ROWS : BH, ids = gl.createTexture(); gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D, ids); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R16UI, BW, R_); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); gl.bindTexture(gl.TEXTURE_2D, null);
      const one = { ids, list: new Uint16Array(BW * R_), used: 0, tex, fbo, all, vao, buffer, rows: forSun_ ? SUN_ROWS : BH, quads: 0, data: new Float32Array((forSun_ ? 1600 : MAXCELLS) * 24), program: sheet ? sheet.program : new SK.Program(gl, VS_BAKE, split.bake, cfg.name + '-once') };
      if (forSun_) sunSheet = one; else sheet = one;
    }
    /* one set of lists for the picture, one for the sun's map: both are in use at once */
    const listed = () => { const lists = []; for (let l = 0; l < geos.length; l++) for (let b = 0; b < counts.length; b++) lists.push({ lod: l, k: counts[b], cells: [] }); return { lists, data: new Float32Array(MAXCELLS * 4) }; };
    const forEye = listed(), forSun = cfg.casts ? listed() : null;
    const fAt = (d) => (d <= cfg.d0 ? 1 : Math.max(Math.pow(cfg.d0 / d, cfg.exp), cfg.floor)) * (1 - SK.smooth(cfg.range - 20, cfg.range, d));
    const found = [];
    /* who passed the sieve, cell by cell, kept as long as the walker is about; so many questions a picture and no more: a cell not yet asked sends all it has */
    const passed = new Map(), sieve = split && SK.sown('sieve') ? cfg.sieve : null; let asked = 0;
    const pass = (c, x, z, k) => {
      let p = passed.get(c); if (p && p.to >= k) return p; const from = p ? p.to : 0; if (asked > 60000 || (cfg.thin && !cfg.thin[c])) return null; asked += k - from; if (!p) { if (passed.size > 9000) passed.clear(); passed.set(c, (p = { to: 0, ids: [] })); }
      sieve(x, z, from, k, p.ids); p.to = k; return p;
    };
    const min = [0, 0, 0], max = [0, 0, 0], sunSix = SK.m4.sixPlanes(), mapSix = SK.m4.sixPlanes(), inMap = new Float32Array(MAXCELLS * 4);
    /* LOD of each cell as last drawn for the eye. It changes only 8 % past the line, so a cell on the line does not flick back and forth, and the sun is given the very same one */
    const lodKept = new Map(), lowSun = SK.PROFILE.key !== 'ultra';
    let packed = 0, packedSun = 0;
    const EVERYWHERE = new Float32Array(16); EVERYWHERE[15] = 1;
    return {
      name: cfg.name,
      /* which cells, how many blades in each; then, for the split field, the image of them */
      gather(frame, sun, wide) { if (sun && !forSun) return 0;
        const { lists, data } = sun ? forSun : forEye, sheet_ = sun ? sunSheet : sheet; let quads = 0;
        const G = SK.GROUND, M = G.MAP, cam = frame.camPos, R = sun ? Math.min(cfg.range, cfg.casts) : cfg.range;
        const planes = sun === 'all' ? null : sun ? SK.m4.frustum(sun, sunSix) : wide || frame.planes;
        const nx = cells.nx, nz = cells.nz;
        const i0 = Math.max(0, Math.floor((cam[0] - R - M.x0) / CELL)), i1 = Math.min(nx - 1, Math.floor((cam[0] + R - M.x0) / CELL));
        const j0 = Math.max(0, Math.floor((cam[2] - R - M.z0) / CELL)), j1 = Math.min(nz - 1, Math.floor((cam[2] + R - M.z0) / CELL));
        found.length = 0;
        for (const l of lists) l.cells.length = 0;
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
          const c = j * nx + i;
          if (!(cells.flags[c] & flag)) continue;
          const x = M.x0 + i * CELL, z = M.z0 + j * CELL;
          const lo = cells.lo[c] - 0.15, hi = cells.hi[c] + cfg.tall;
          const d = Math.hypot(Math.max(x - cam[0], 0, cam[0] - x - CELL), Math.max(lo - cam[1], 0, cam[1] - hi), Math.max(z - cam[2], 0, cam[2] - z - CELL));
          if (d >= R) continue;
          min[0] = x - 0.7; min[1] = lo; min[2] = z - 0.7; max[0] = x + CELL + 0.7; max[1] = hi; max[2] = z + CELL + 0.7;
          if (planes && !SK.m4.visible(planes, min, max)) continue;
          found.push({ d, x, z, c });
        }
        found.sort((a, b) => a.d - b.d); asked = 0; const zoom_ = SK.clamp(((frame.lod || frame.proj)[5] || 1.73) / 1.73, 0.7, 4); if (!sun && lodKept.size > 20000) lodKept.clear();
        for (const c of found) {
          const need = cfg.kmax * fAt(c.d);
          if (need < 1) continue;
          let b = counts.length - 1;
          while (b > 0 && counts[b] < need) b--;
          /* by how big it is on the screen: the distance as at the usual field of view */
          const de = c.d / zoom_, was = lodKept.get(c.c); let l = 0;
          while (de > cfg.lods[l]) l++;
          if (sun) { if (was !== undefined) l = was; if (lowSun) l = Math.min(geos.length - 1, l + 1); }      /* the sun takes what the eye has; Medium and the phone a level coarser */
          else { if (was !== undefined && l > was && de <= cfg.lods[was] * 1.08) l = was; else if (was !== undefined && l < was && de >= cfg.lods[was - 1] * 0.92) l = was; lodKept.set(c.c, l); }
          /* of its first so many blades these pass: the shortest run that holds them */
          let p = sheet_ && sieve && !SK.COVER.loose ? pass(c.c, c.x, c.z, counts[b]) : null, n_ = 0, to = counts[b]; if (p) { if (p.to === to) n_ = p.ids.length; else { let lo = 0, hi = p.ids.length; while (lo < hi) { const m = (lo + hi) >> 1; if (p.ids[m] < to) lo = m + 1; else hi = m; } n_ = lo; } if (!n_) continue; while (b + 1 < counts.length && counts[b + 1] >= n_) b++; }
          lists[l * counts.length + b].cells.push(c.x, c.z, to, p ? p.ids : null, n_);
        }
        let n = 0, used = 0, full = false;
        for (const l of lists) {
          l.first = n;
          for (let k = 0; k < l.cells.length && n < MAXCELLS && !full; k += 5, n++) {
            data[n * 4] = l.cells[k]; data[n * 4 + 1] = l.cells[k + 1]; data[n * 4 + 2] = l.k; data[n * 4 + 3] = used;
            if (!sheet_) continue;
            if (used + l.k > BW * sheet_.rows) { full = true; break; }
            { const list = sheet_.list, ids = l.cells[k + 3], m = l.cells[k + 4]; if (ids) { for (let q = 0; q < m; q++) list[used + q] = ids[q]; list.fill(65535, used + m, used + l.k); } else for (let q = 0; q < l.k; q++) list[used + q] = q; }
            /* one run of blades after the other without a gap: the end of a row, whole rows,
               the start of one more */
            for (let at = used, left = l.k; left > 0;) {
              const col = at % BW, row = Math.floor(at / BW), w = Math.min(left, BW - col), h = col === 0 && left >= BW ? Math.floor(left / BW) : 1, q = sheet_.data, o = quads++ * 8;
              q[o] = data[n * 4]; q[o + 1] = data[n * 4 + 1]; q[o + 2] = l.cells[k + 2]; q[o + 3] = used; q[o + 4] = col; q[o + 5] = row; q[o + 6] = w; q[o + 7] = h; at += w * h; left -= w * h;
            }
            used += l.k;
          }
          l.n = n - l.first;
        }
        if (sheet_) { sheet_.quads = quads; sheet_.used = used; }
        return n;
      },
      /* for the tests: how many blades the card was sent, and how many of them it let stand */
      standing() { const n = sheet.used, rows = Math.ceil(n / BW), px = new Uint32Array(BW * rows * 4); let up = 0; gl.bindFramebuffer(gl.FRAMEBUFFER, sheet.fbo); gl.readBuffer(gl.COLOR_ATTACHMENT0); gl.readPixels(0, 0, BW, rows, gl.RGBA_INTEGER, gl.UNSIGNED_INT, px); gl.bindFramebuffer(gl.FRAMEBUFFER, null); for (let i = 0; i < n; i++) if (px[i * 4 + 3]) up++; return [n, up]; },
      settings(used, frame, sun) { used.set('uKmax', cfg.kmax).set('uD0', cfg.d0).set('uExp', cfg.exp).set('uRange', cfg.range).set('uFloor', cfg.floor).set('uPixel', sun ? 0 : 1.4 / (frame.proj[5] * engine.size[1])); },
      prepare(frame, vp, planes) {
        const PF = SK.PERF || {}; if (PF.noGrassPrep || PF['no_' + cfg.name]) return;
        if (!PF.noGrassEye) { packed = this.gather(frame, null, planes); if (packed) this.bake(frame, vp, sheet); }
        if (sunSheet && !PF.noGrassSun) { packedSun = this.gather(frame, 'all'); if (packedSun) this.bake(frame, EVERYWHERE, sunSheet); }      /* with the picture's own wind: the shadow sways with the blade */
      },
      bake(frame, vp, sheet) {
        const BH = sheet.rows, quads = sheet.quads, p = sheet.program.use(), G = SK.GROUND;
        p.set('uRows', BH).set('uViewProj', vp).set('uCamPos', frame.camPos).set('uTime', frame.time).set('uWind', frame.wind).set('uSunDir', frame.sky.sunDir);
        G.bind(gl, p); this.settings(p, frame, null);
        gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D, sheet.ids); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, BW, Math.ceil(sheet.used / BW), gl.RED_INTEGER, gl.UNSIGNED_SHORT, sheet.list); p.set('uIds', 15);
        gl.bindFramebuffer(gl.FRAMEBUFFER, sheet.fbo); gl.invalidateFramebuffer(gl.FRAMEBUFFER, sheet.all); gl.viewport(0, 0, BW, BH);
        gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.depthMask(false);
        gl.bindVertexArray(sheet.vao); gl.bindBuffer(gl.ARRAY_BUFFER, sheet.buffer); gl.bufferData(gl.ARRAY_BUFFER, sheet.data.subarray(0, quads * 8), gl.STREAM_DRAW);
        const probe = SK.COVER.probe; if (probe === 'tiny') { gl.enable(gl.SCISSOR_TEST); gl.scissor(0, 0, 1, 1); }
        if (probe !== 'none') gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, quads);
        if (probe === 'tiny') gl.disable(gl.SCISSOR_TEST);
        gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.depthMask(true); gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D, null); G.unbind(gl);
      },
      draw(frame, sun) {
        const PF = SK.PERF || {}; if (PF['no_' + cfg.name] || (sun && PF.noGrassShadow)) return;
        if (sun && !forSun) return;      /* on a slower machine the blades throw no shade of their own */
        const G = SK.GROUND, cam = frame.camPos, mine = sun ? sunSheet : sheet, baked = !!mine, n = baked ? (sun ? packedSun : packed) : this.gather(frame, sun), { lists, data } = sun ? forSun : forEye;
        if (!n) return;
        const used = sun ? caster : program;
        used.use();
        if (sun) used.set('uViewProj', sun).set('uCamPos', cam).set('uTime', frame.time).set('uWind', frame.wind).set('uSunDir', frame.sky.sunDir);
        else engine.bindFrame(used);
        if (baked && sun) used.set('uPixel', 0);
        if (baked) mine.tex.forEach((t, i) => { gl.activeTexture(gl.TEXTURE11 + i); gl.bindTexture(gl.TEXTURE_2D, t); used.set('uB' + i, 11 + i); });
        else { G.bind(gl, used); this.settings(used, frame, sun); }
        if (cfg.tufts) { gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D, cfg.tufts); used.set('uTufts', 15); }
        gl.disable(gl.CULL_FACE);
        const probe = (SK.COVER && SK.COVER.probe) || '';
        if (!sun) program.set('uDebug', probe === 'flat' ? 1 : 0);
        if (probe === 'vertex') gl.enable(gl.RASTERIZER_DISCARD);
        gl.bindBuffer(gl.ARRAY_BUFFER, cellBuffer);
        /* The blades seen from the sun are worked out once for all the maps, every cell to 34 m all round. Into one map go only the cells it holds: the finest is some
           metres across, and three cells in four were drawn into it to be thrown away after every corner of every blade had been reckoned. The same blades, the same shade */
        let src = data, cut = false;
        if (sun && baked) { const M = SK.GROUND.MAP; SK.m4.frustum(sun, mapSix); let m = 0; cut = true;
          for (const l of lists) { l.cf = m; for (let i = l.first, e = l.first + l.n; i < e; i++) { const x = data[i * 4], z = data[i * 4 + 1], c = Math.round((z - M.z0) / CELL) * cells.nx + Math.round((x - M.x0) / CELL);
            min[0] = x - 0.7; min[1] = cells.lo[c] - 0.15; min[2] = z - 0.7; max[0] = x + CELL + 0.7; max[1] = cells.hi[c] + cfg.tall; max[2] = z + CELL + 0.7;
            if (!SK.m4.visible(mapSix, min, max)) continue; inMap[m * 4] = x; inMap[m * 4 + 1] = z; inMap[m * 4 + 2] = data[i * 4 + 2]; inMap[m * 4 + 3] = data[i * 4 + 3]; m++; } l.cn = m - l.cf; }
          src = inMap; if (!m) { if (probe === 'vertex') gl.disable(gl.RASTERIZER_DISCARD); gl.bindVertexArray(null); if (baked) for (let i = 0; i < 4; i++) { gl.activeTexture(gl.TEXTURE11 + i); gl.bindTexture(gl.TEXTURE_2D, null); } G.unbind(gl); return; } }
        gl.bufferData(gl.ARRAY_BUFFER, src.subarray(0, (cut ? lists.reduce((a, l) => a + l.cn, 0) : n) * 4), gl.STREAM_DRAW);
        for (const l of lists) {
          const first_ = cut ? l.cf : l.first, count_ = cut ? l.cn : l.n; if (!count_) continue;
          const g = geos[l.lod];
          gl.bindVertexArray(baked ? g.big : g.vao);
          gl.bindBuffer(gl.ARRAY_BUFFER, cellBuffer);
          gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 16, first_ * 16);
          if (!baked) gl.vertexAttribDivisor(1, l.k);
          if (!sun) program.set('uTaps', l.lod < 1 ? 4 : 2);
          if (baked) gl.drawElementsInstanced(gl.TRIANGLES, g.count * l.k, gl.UNSIGNED_INT, 0, count_);
          else gl.drawElementsInstanced(gl.TRIANGLES, g.count, gl.UNSIGNED_SHORT, 0, l.k * l.n);
          if (sun) { engine.stats.shadowCalls++; engine.stats.shadowTriangles += (g.count / 3) * l.k * count_; continue; }
          engine.stats.drawCalls++;
          engine.stats.triangles += (g.count / 3) * l.k * l.n;
          if (this.tally) { const q = this.tally; q.tris += (g.count / 3) * l.k * l.n; q.blades += l.k * l.n; q.draws++; q.lod[l.lod] += l.k * l.n; q.cells[l.lod] += l.n; }
        }
        gl.bindVertexArray(null);
        if (baked) for (let i = 0; i < 4; i++) { gl.activeTexture(gl.TEXTURE11 + i); gl.bindTexture(gl.TEXTURE_2D, null); }
        if (probe === 'vertex') gl.disable(gl.RASTERIZER_DISCARD);
        G.unbind(gl);
      },
    };
  };

  SK.module({
    name: 'groundcover', label: 'the grass', order: 26,
    build({ gl, engine }) {
      const G = SK.GROUND;
      if (!G || !G.ready) throw new Error('the ground maps are missing');
      const M = G.MAP;
      /* the trees stand already: keep the sward out of their trunks and surface roots */
      G.clearFootprints(gl, SK.trees && SK.trees.footprints);
      /* what each cell holds, and its lowest and highest ground */
      const per = Math.round(CELL / M.step);
      const nx = Math.floor((M.w - 1) / per), nz = Math.floor((M.h - 1) / per);
      const cells = { size: CELL, nx, nz, flags: new Uint8Array(nx * nz), thin: new Uint8Array(nx * nz), lo: new Float32Array(nx * nz), hi: new Float32Array(nx * nz) };
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        let lo = 1e9, hi = -1e9, grass = 0, thin = 0;
        for (let b = 0; b <= per; b += 2) for (let a = 0; a <= per; a += 2) {
          const k = (j * per + b) * M.w + i * per + a, h = G.H[k];
          if (h < -20) continue;
          if (h < lo) lo = h;
          if (h > hi) hi = h;
          if (G.C[k * 4] > 14 && G.B[k * 4] < 140 && G.A[k * 4 + 2] < 140) grass |= 1;
          if (G.F[k * 2] > 24) grass |= 2;
          if (G.B[k * 4 + 1] > 40 || G.C[k * 4] < 150) thin = 1;
        }
        const c = j * nx + i;
        cells.flags[c] = grass; cells.thin[c] = thin; cells.lo[c] = grass ? lo : 0; cells.hi[c] = grass ? hi : 0;
      }
      /* where scanned clumps stand (27a), the blades only fill between and behind them */
      GRASS.halves = halfGrass(G); GRASS.rows = 64; GRASS.tufts = SK.TUFTS.library(gl); TALL.halves = halfTall(G); TALL.rows = 360; CARPET.halves = halfCarpet(G); CARPET.rows = 160; TUFT.halves = halfTuft(G); TUFT.rows = 160;
      { const S = sieves(G); GRASS.sieve = S.grass; CARPET.sieve = S.carpet; TALL.sieve = S.tall; TUFT.sieve = S.tufts; GRASS.thin = CARPET.thin = cells.thin; }
      const grass = makeField(gl, engine, GRASS, VS_GRASS(G), SK.TUFTS.shapes(), cells, 1);
      const wide = (() => { const q = WIDE / CELL, a = Math.ceil(nx / q), b = Math.ceil(nz / q), w = { size: WIDE, nx: a, nz: b, flags: new Uint8Array(a * b), lo: new Float32Array(a * b).fill(1e9), hi: new Float32Array(a * b).fill(-1e9) };
        for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const c = j * nx + i, k = Math.floor(j / q) * a + Math.floor(i / q); if (!cells.flags[c]) continue; w.flags[k] = 1; w.lo[k] = Math.min(w.lo[k], cells.lo[c]); w.hi[k] = Math.max(w.hi[k], cells.hi[c]); } return w; })();
      const tufts = makeField(gl, engine, TUFT, VS_TUFT(G), tuftShapes(), wide, 1);
      tufts.tally = { tris: 0, blades: 0, draws: 0, lod: [0], cells: [0] };
      const tall = makeField(gl, engine, TALL, VS_TALL(G), tallShapes(), cells, 2);
      tall.tally = { tris: 0, blades: 0, draws: 0, lod: [0, 0, 0], cells: [0, 0, 0] };
      const carpet = makeField(gl, engine, CARPET, VS_CARPET(G), carpetShapes(), cells, 1);
      grass.tally = { tris: 0, blades: 0, draws: 0, lod: [0, 0, 0, 0], cells: [0, 0, 0, 0] };
      carpet.tally = { tris: 0, blades: 0, draws: 0, lod: [0, 0], cells: [0, 0] };
      SK.COVER = { cells, CELL, grass, carpet, tall, tufts };
      engine.addCustom({ plates: true,
        name: 'grass', castShadow: true,
        /* half the kinds on one frame, the other half on the next: the wind is slow enough, and the
           view they are worked out for is a little wider than the picture */
        prepare(frame, vp, planes) { const all = frame.cut || frame.swing, one = frame.tick & 1; if (all || one) grass.prepare(frame, vp, planes); if (all || !one) for (const f of [tall, tufts, carpet]) f.prepare(frame, vp, planes); },
        sways: true, drawShadow(frame, vp, cascade) {
          /* the finest map and the next: the blades of the second are the same ones, each at the level the eye sees it at, and far off that is the coarse one.
             Without them the second map had no grass at all, and where the two maps meet the shade of the sward went out */
          if (cascade < 2) { grass.draw(frame, vp); tall.draw(frame, vp); if (cascade === 0) carpet.draw(frame, vp); } },
        draw(frame) { const q = grass.tally; q.tris = 0; q.blades = 0; q.draws = 0; q.lod.fill(0); q.cells.fill(0); grass.draw(frame); tall.draw(frame); tufts.draw(frame); const c = carpet.tally; c.tris = 0; c.blades = 0; c.draws = 0; c.lod.fill(0); c.cells.fill(0); carpet.draw(frame); },
      });
      /* drawn before the ground, so the earth under the sward is never shaded for nothing
         (addCustom keeps its own copy: it is the last in the list) */
      engine.customs.unshift(engine.customs.pop());
    },
  });
})();
