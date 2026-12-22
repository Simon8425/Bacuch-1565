/* Thin WebGL2 helpers: programs with typed uniform setters, buffers, textures. */
(() => {
  'use strict';
  const SK = window.SK;

  /* how far the blades are drawn into the sun's maps (26-groundcover): out to the second map, whose half width is 33 m */
  SK.GRASS_CAST = 34;
  SK.GLSL_HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler3D;
precision highp sampler2DArray;
precision highp sampler2DShadow;
precision highp sampler2DArrayShadow;
precision highp samplerCube;
/* ONE distance rule for grass, shared by the tufts (25d), the light of a blade (07b) and the sward painted on the ground (20):
   1 near, where each blade is drawn and lit for itself, 0 far, where the ground stands in for it. Before, three blends ran at 6-16, 12-30 and 15-36 m */
float sk_grassNear(float d){ return 1.0 - smoothstep(12.0, 32.0, d); }
/* how much of the sun's shade on and among the blades the shadow map holds: blades are drawn into it out to ${SK.GRASS_CAST} m.
   Inside, the map alone answers; the shade worked out from the ground's own picture of the tufts comes in only beyond, over the last 6 m */
float sk_grassCast(float d){ return 1.0 - smoothstep(${SK.GRASS_CAST}.0 - 6.0, ${SK.GRASS_CAST}.0, d); }
`;

  const numbered = (src) => src.split('\n').map((l, i) => `${String(i + 1).padStart(4)} ${l}`).join('\n');

  /* A program is only handed to the driver here. Nobody asks how it went until it is first used or until settle() at the end of
     loading: asking at once makes the driver finish one before it may start the next, and it can do several side by side */
  const born = [];
  /* WARMING. Under Direct3D (Chrome and Edge on Windows, through ANGLE) a program is compiled at its link for its first output alone, on a thread of the driver's own. One that
     writes several sheets at once is compiled a second time, whole, at its first draw: that one holds the card and everything that shares the card with the page, and no cache keeps
     it. All of them fell on the first picture: terrain 6.6 s, ground-paint 10.8 s, 40 s in one piece (tools/shaderlab, 18 December 2026, RTX 5080).
     So each such program is drawn with once, as soon as its link is through, into a 1x1 framebuffer with as many sheets as it writes, of the kinds it writes: the same work for the
     card, but beside the loading and not after it, one program at a time, and the page never waits for it. The draw leaves no trace: whatever it binds it binds back, and every sampler
     looks again at the unit it looked at before. tools/shaderlab/warm.html shows that it pays: 1.9 s at the warming draw, 2 ms at every draw after it.
     Nowhere else is it done (?warm=1 does it anywhere, for trying; ?warm=0 nowhere) */
  const warmth = { on: /[?&]warm=1/.test(location.search) || (/Direct3D/.test(SK.CARD || '') && !/[?&]warm=0/.test(location.search)), list: [], going: false, sheets: new Map(), spare: null, asked: [], done: 0, ms: 0 };
  /* what a fragment shader writes: the kind of each output, in the order of their places (flags of #define, #ifdef and #ifndef are followed; anything cleverer is taken as it stands) */
  const outputsOf = (src) => {
    const flags = new Set(), open = [], live = [];
    for (const line of src.replace(/\/\*[\s\S]*?\*\//g, ' ').split('\n')) {
      const l = line.replace(/\/\/.*$/, '').trim(); let m;
      if ((m = /^#\s*(ifdef|ifndef)\s+(\w+)/.exec(l))) { open.push(flags.has(m[2]) === (m[1] === 'ifdef')); continue; }
      if (/^#\s*if\b/.test(l)) { open.push(true); continue; }
      if (/^#\s*else\b/.test(l)) { if (open.length) open[open.length - 1] = !open[open.length - 1]; continue; }
      if (/^#\s*endif\b/.test(l)) { open.pop(); continue; }
      if (!open.every(Boolean)) continue;
      if ((m = /^#\s*define\s+(\w+)/.exec(l))) flags.add(m[1]);
      live.push(l);
    }
    const out = [], re = /layout\s*\(\s*location\s*=\s*(\d+)\s*\)\s*out\s+(?:(?:highp|mediump|lowp)\s+)?(\w+)/g; let m;
    for (const s = live.join('\n'); (m = re.exec(s));) out[Number(m[1])] = m[2][0] === 'u' ? 'u' : m[2][0] === 'i' ? 'i' : 'f';
    for (let i = 0; i < out.length; i++) if (!out[i]) return [];      /* a gap in the places: not for warming */
    return out;
  };
  const warmOne = (gl, q) => {
    const p = q.program.p, kinds = q.kinds, N = kinds.length; if (!p || !gl.getProgramParameter(p, gl.LINK_STATUS) || N > gl.getParameter(gl.MAX_DRAW_BUFFERS)) return false;
    const was = { draw: gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING), read: gl.getParameter(gl.READ_FRAMEBUFFER_BINDING), program: gl.getParameter(gl.CURRENT_PROGRAM), vao: gl.getParameter(gl.VERTEX_ARRAY_BINDING), view: gl.getParameter(gl.VIEWPORT), ubo: gl.getParameter(gl.UNIFORM_BUFFER_BINDING), block: gl.getIndexedParameter(gl.UNIFORM_BUFFER_BINDING, 0) };
    let f = warmth.sheets.get(kinds.join(''));
    if (!f) {
      const tex = gl.getParameter(gl.TEXTURE_BINDING_2D); f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      kinds.forEach((k, i) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, k === 'u' ? gl.RGBA8UI : k === 'i' ? gl.RGBA8I : gl.RGBA8, 1, 1); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0); });
      gl.drawBuffers(kinds.map((_, i) => gl.COLOR_ATTACHMENT0 + i)); gl.bindTexture(gl.TEXTURE_2D, tex); warmth.sheets.set(kinds.join(''), f);
    } else gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    if (!was.block) { if (!warmth.spare) { warmth.spare = gl.createBuffer(); gl.bindBuffer(gl.UNIFORM_BUFFER, warmth.spare); gl.bufferData(gl.UNIFORM_BUFFER, 65536, gl.STATIC_DRAW); } gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, warmth.spare); }
    gl.useProgram(p); gl.bindVertexArray(null); gl.viewport(0, 0, 1, 1);
    /* two samplers of different kinds may not look at one unit: for this one draw each gets a unit of its own */
    const lent = [], units = gl.getParameter(gl.MAX_COMBINED_TEXTURE_IMAGE_UNITS); let unit = 0;
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) {
      const u = gl.getActiveUniform(p, i); if (!u || !SAMPLERS.has(u.type)) continue; const loc = gl.getUniformLocation(p, u.name); if (!loc) continue;
      /* what the sampler looked at before is written down and given back: a module may have told it its unit once and for all */
      const base = u.name.replace(/\[0\]$/, ''), was = new Int32Array(u.size); for (let j = 0; j < u.size; j++) { const l = u.size > 1 ? gl.getUniformLocation(p, base + '[' + j + ']') : loc; was[j] = l ? gl.getUniform(p, l) : 0; }
      const a = new Int32Array(u.size); for (let j = 0; j < u.size; j++) a[j] = unit++ % units; gl.uniform1iv(loc, a); lent.push([loc, was]);
    }
    /* a corner number the program takes as a whole one must also be given as a whole one: else the draw is refused, nothing is compiled, and the first picture that needs the program stands still for it */
    const whole = []; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES); i < n; i++) { const a = gl.getActiveAttrib(p, i), at = a ? gl.getAttribLocation(p, a.name) : -1; if (at < 0) continue; if (a.type === gl.UNSIGNED_INT || a.type >= gl.UNSIGNED_INT_VEC2 && a.type <= gl.UNSIGNED_INT_VEC4) gl.vertexAttribI4ui(at, 0, 0, 0, 0); else if (a.type === gl.INT || a.type >= gl.INT_VEC2 && a.type <= gl.INT_VEC4) gl.vertexAttribI4i(at, 0, 0, 0, 0); else continue; whole.push(at); }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    for (const at of whole) gl.vertexAttrib4f(at, 0, 0, 0, 1);
    for (const [loc, was] of lent) gl.uniform1iv(loc, was);
    if (!was.block) gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, null); gl.bindBuffer(gl.UNIFORM_BUFFER, was.ubo);
    gl.useProgram(was.program); gl.bindVertexArray(was.vao); gl.viewport(was.view[0], was.view[1], was.view[2], was.view[3]);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, was.draw); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, was.read);
    return true;
  };
  let SAMPLERS = null;
  const warmStep = () => {
    const q = warmth.list[0]; if (!q) { warmth.going = false; for (const r of warmth.asked.splice(0)) r(warmth.done); return; }
    const gl = q.program.gl, ext = gl.getExtension('KHR_parallel_shader_compile'), next = (ms) => setTimeout(warmStep, ms);
    if (gl.isContextLost() || !ext) { warmth.list.length = 0; return next(0); }
    if (q.fence) {      /* the card is still at the last one: asked without waiting */
      const r = gl.clientWaitSync(q.fence, 0, 0); if (r === gl.TIMEOUT_EXPIRED && performance.now() - q.t0 < 120000) return next(20);
      gl.deleteSync(q.fence); warmth.ms += performance.now() - q.t0; warmth.list.shift(); return next(0);
    }
    if (!q.program.p) { warmth.list.shift(); return next(0); }
    if (!gl.getProgramParameter(q.program.p, ext.COMPLETION_STATUS_KHR)) return next(30);
    if (!SAMPLERS) SAMPLERS = new Set(['SAMPLER_2D', 'SAMPLER_3D', 'SAMPLER_CUBE', 'SAMPLER_2D_SHADOW', 'SAMPLER_2D_ARRAY', 'SAMPLER_2D_ARRAY_SHADOW', 'SAMPLER_CUBE_SHADOW', 'INT_SAMPLER_2D', 'INT_SAMPLER_3D', 'INT_SAMPLER_CUBE', 'INT_SAMPLER_2D_ARRAY', 'UNSIGNED_INT_SAMPLER_2D', 'UNSIGNED_INT_SAMPLER_3D', 'UNSIGNED_INT_SAMPLER_CUBE', 'UNSIGNED_INT_SAMPLER_2D_ARRAY'].map((n) => gl[n]));
    let ok = false; try { ok = warmOne(gl, q); } catch (e) { console.warn('warming ' + q.program.name + ': ' + e.message); }
    if (!ok) { warmth.list.shift(); return next(0); }
    warmth.done++; q.t0 = performance.now(); q.fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); if (!q.fence) { warmth.list.shift(); return next(0); }
    next(20);
  };
  const warmSoon = (program, fragment) => { const kinds = outputsOf(fragment); if (kinds.length < 2) return; warmth.list.push({ program, kinds, fence: null, t0: 0 }); if (!warmth.going) { warmth.going = true; setTimeout(warmStep, 0); } };

  /* REMEMBERING. A program can only begin to be compiled when its text is known, and the texts are put together module by module as the valley loads: the last of them a minute in. The first picture waited
     for those (the light of the trees alone takes the Direct3D compiler 38 s, and was begun at second 25), and whatever was drawn with before its compiling was through held the page until it was.
     So the texts of one visit are kept in the browser (IndexedDB, a list for each profile), and on the next visit all of them are handed to the driver before anything else is done: the longest first, a few
     at a time so that the processor is left to the rest of the machine. The driver compiles them on threads of its own (KHR_parallel_shader_compile) while the valley loads. A module that then asks for a
     program with exactly that text is given the one already made. A text that has changed is compiled when it is asked for, as before; what nobody asked for is thrown away after the first picture.
     Without the extension, and on a first visit, nothing here does anything.   ?recall=0 leaves it out */
  const memory = { on: !/[?&]recall=0/.test(location.search), gl: null, ext: null, made: new Map(), seen: new Set(), queue: [], out: [], list: null, expected: [], recalled: 0, given: 0, sign: '', max: Math.max(2, Math.min(12, Math.floor((navigator.hardwareConcurrency || 4) / 2))) };      /* max: so many at once, half the processor's threads: the three longest take forty seconds each, and the rest must get past them */
  const textKey = (vs, fs) => vs.length + ':' + vs + fs;
  const build = (gl, vs, fs) => { const compile = (type, body) => { const more = /^#extension [^\n]*\n/.exec(body), src = (more ? SK.GLSL_HEAD.replace('\n', '\n' + more[0]) : SK.GLSL_HEAD) + (more ? body.slice(more[0].length) : body) /* an extension is asked for right after the version, before the first word of the head */, s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return { s, src }; }, p = gl.createProgram(), parts = [compile(gl.VERTEX_SHADER, vs), compile(gl.FRAGMENT_SHADER, fs)]; for (const q of parts) gl.attachShader(p, q.s); gl.linkProgram(p); return { p, parts }; };
  const feed = () => {
    const gl = memory.gl; if (!gl || gl.isContextLost()) { memory.queue.length = 0; memory.out.length = 0; return; }
    memory.out = memory.out.filter((m) => m.p && !gl.getProgramParameter(m.p, memory.ext.COMPLETION_STATUS_KHR));
    while (memory.out.length < memory.max && memory.queue.length) {
      const [name, vs, fs] = memory.queue.shift(), key = textKey(vs, fs); if (memory.made.has(key) || memory.seen.has(key)) continue;
      const m = build(gl, vs, fs); m.name = name; m.gl = gl; m.warmed = warmth.on; memory.made.set(key, m); memory.out.push(m); gl.flush(); if (warmth.on) warmSoon(m, fs);
    }
    if (memory.out.length || memory.queue.length) setTimeout(feed, 30);
  };
  const shelf = (put) => new Promise((done, fail) => {
    const o = indexedDB.open('bacuch-programs', 1); o.onupgradeneeded = () => o.result.createObjectStore('lists'); o.onerror = () => fail(o.error);
    o.onsuccess = () => { const db = o.result, t = db.transaction('lists', put ? 'readwrite' : 'readonly'), s = t.objectStore('lists'), key = (SK.PROFILE && SK.PROFILE.key) || 'ultra', r = put ? s.put(put, key) : s.get(key); t.oncomplete = () => { db.close(); done(r.result); }; t.onerror = t.onabort = () => { db.close(); fail(t.error); }; };
  });

  SK.Program = class {
    constructor(gl, vs, fs, name) {
      this.gl = gl;
      this.name = name || 'program';
      /* profiling only (?perf=flatLight): replace the lighting evaluation of the two full-screen light passes with a constant */
      if (SK.PERF && SK.PERF.flatLight && /^(plate-light|trees-light)/.test(this.name)) fs = fs.replace(/evaluateLighting\(m\)/g, 'vec3(0.18)');
      if (SK.PERF && SK.PERF.overdraw && /\bout vec4 g0\b/.test(fs) && /\bout vec4 g2\b/.test(fs)) {
        const C_ = 'vec4(0.00392156862745098, 0.0, 0.0, 1.0)';
        fs = fs.replace(/void sk_plate\(SKSurface s, float own, int kind\)\{[\s\S]*?\n\}/, `void sk_plate(SKSurface s, float own, int kind){ g0 = ${C_}; g1 = vec4(0.0); g2 = vec4(0.0); }`);
        fs = fs.replace(/void sk_plateLive\(SKSurface s, float own, int kind, bool near_, vec2 moved\)\{[\s\S]*?\n\}/, `void sk_plateLive(SKSurface s, float own, int kind, bool near_, vec2 moved){ g0 = ${C_}; g1 = vec4(0.0); g2 = vec4(0.0); }`);
        fs = fs.replace(/\bg0\s*=\s*vec4\([^;]*\);/g, `g0 = ${C_};`).replace(/\bg1\s*=\s*vec4\([^;]*\);/g, 'g1 = vec4(0.0);').replace(/\bg2\s*=\s*vec4\([^;]*\);/g, 'g2 = vec4(0.0);');
      }
      const key = memory.list ? textKey(vs, fs) : '', had = key ? memory.made.get(key) : null;      /* made already, from the texts of the last visit? */
      if (had) { memory.made.delete(key); memory.given++; this.p = had.p; this.parts = had.parts; }
      else { const m = build(gl, vs, fs); this.p = m.p; this.parts = m.parts; if (key) memory.seen.add(key); }
      if (memory.list) memory.list.push([this.name, vs, fs]);
      this.names = null; born.push(this); if (warmth.on && !(had && had.warmed)) warmSoon(this, fs);
      if (SK.oneByOne) this.finish();      /* ?shaders=one: as it was before, for comparing */
      if (SK.PERF && SK.PERF.registry) { this.src = { vs, fs }; (SK.PROGRAMS = SK.PROGRAMS || []).push(this); }
    }
    /* did it work, and what are its numbers called */
    finish() {
      if (this.names) return;
      const gl = this.gl, p = this.p, parts = this.parts; this.parts = null; this.names = new Map(); born.splice(born.indexOf(this), 1);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) {
        this.p = null;      /* drawing with it draws nothing */
        for (const q of parts) if (!gl.getShaderParameter(q.s, gl.COMPILE_STATUS)) { const log = gl.getShaderInfoLog(q.s); console.error(`Shader "${this.name}" failed:\n${log}\n${numbered(q.src)}`); throw new Error(`shader ${this.name}: ${log}`); }
        throw new Error(`link ${this.name}: ${gl.getProgramInfoLog(p)}`);
      }
      for (const q of parts) gl.deleteShader(q.s);      /* the program keeps what it needs */
      { const b = gl.getUniformBlockIndex(p, 'SkRooms'); if (b !== gl.INVALID_INDEX) gl.uniformBlockBinding(p, b, 0); }      /* the light of the rooms (06e) */
      const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < n; i++) {
        const info = gl.getActiveUniform(p, i);
        const key = info.name.replace(/\[0\]$/, '');
        if (info.name.startsWith('uProbe')) continue; const loc = gl.getUniformLocation(p, info.name);
        if (loc !== null) this.names.set(key, { loc, type: info.type, size: info.size });
      }
    }
    /* waits, without holding the page up, until the driver is through with all of them; gives back what went wrong */
    static async settle(gl) {
      const ext = gl.getExtension('KHR_parallel_shader_compile'), wrong = [];
      while (ext && !gl.isContextLost() && born.some((q) => !gl.getProgramParameter(q.p, ext.COMPLETION_STATUS_KHR))) await new Promise((r) => setTimeout(r, 4));
      for (const q of born.slice()) try { q.finish(); } catch (e) { wrong.push(e); }
      return wrong;
    }
    /* A text that is known when the page is read, and takes the driver long: said here, it is handed over with the remembered ones, on a first visit too. The program made of it later must have the very same text */
    static expect(vs, fs, name) { memory.expected.push([name, vs, fs]); }
    /* before the first program is made: hands the texts of the last visit to the driver. Gives back how many there were */
    static async recall(gl) {
      memory.gl = gl; memory.ext = gl.getExtension('KHR_parallel_shader_compile'); if (!memory.on || !memory.ext || !window.indexedDB) return 0;
      memory.list = [];
      let kept = null; try { kept = await Promise.race([shelf(), new Promise((r) => setTimeout(r, 1500))]); } catch (e) { /* a browser that keeps nothing: every visit is a first one */ }
      if (kept && kept.head === SK.GLSL_HEAD && Array.isArray(kept.list)) { memory.sign = kept.sign; memory.recalled = kept.list.length; } else kept = null;
      memory.queue = memory.expected.concat(kept ? kept.list : []).sort((a, b) => b[2].length - a[2].length); if (memory.queue.length) feed();      /* a text twice in it is made once (feed) */
      return memory.recalled;
    }
    /* after the first picture: throws away what nobody asked for and keeps this visit's texts for the next, if they are not the same as last time's */
    static remember() {
      const gl = memory.gl, list = memory.list, said = { recalled: memory.recalled, given: memory.given, kept: false }; if (!gl || !list) return said;
      for (const m of memory.made.values()) { gl.deleteProgram(m.p); for (const q of m.parts) gl.deleteShader(q.s); m.p = null; } memory.made.clear(); memory.seen.clear(); memory.queue.length = 0; memory.list = null;
      setTimeout(() => { let h = 2166136261; for (const e of list) for (const t of e) for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619); const sign = list.length + ':' + (h >>> 0); if (sign !== memory.sign) shelf({ head: SK.GLSL_HEAD, sign, list }).catch(() => {}); }, 2000);
      said.kept = true; return said;
    }
    /* when every program that writes several sheets has been warmed (at once where nothing is warmed): how many, and how long the card was at it */
    static warmed() { return new Promise((r) => { if (!warmth.going) r(warmth.done); else warmth.asked.push(r); }).then((n) => ({ programs: n, ms: Math.round(warmth.ms) })); }
    get u() { if (!this.names) this.finish(); return this.names; }
    use() { if (!this.names) this.finish(); this.gl.useProgram(this.p); return this; }
    has(name) { return this.u.has(name); }
    /* set(name, value): the GL type is looked up, unknown names are ignored */
    set(name, v) {
      const info = this.u.get(name);
      if (!info) return this;
      const gl = this.gl, { loc, type } = info;
      switch (type) {
        case gl.FLOAT: if (typeof v === 'number') gl.uniform1f(loc, v); else gl.uniform1fv(loc, v); break;
        case gl.FLOAT_VEC2: gl.uniform2fv(loc, v); break;
        case gl.FLOAT_VEC3: gl.uniform3fv(loc, v); break;
        case gl.FLOAT_VEC4: gl.uniform4fv(loc, v); break;
        case gl.FLOAT_MAT3: gl.uniformMatrix3fv(loc, false, v); break;
        case gl.FLOAT_MAT4: gl.uniformMatrix4fv(loc, false, v); break;
        case gl.INT_VEC2: gl.uniform2iv(loc, v); break;
        case gl.INT_VEC3: gl.uniform3iv(loc, v); break;
        case gl.INT_VEC4: gl.uniform4iv(loc, v); break;
        case gl.UNSIGNED_INT: if (typeof v === 'number') gl.uniform1ui(loc, v); else gl.uniform1uiv(loc, v); break;
        default: if (typeof v === 'number' || typeof v === 'boolean') gl.uniform1i(loc, v); else gl.uniform1iv(loc, v);
      }
      return this;
    }
  };

  /* ?mem=1 only: what every live buffer and texture takes, and which module asked for it */
  SK.memoryLedger = (gl) => {
    const live = new Map(), bound = {}, unit = { n: 0 }, wrap = (name, f) => { const d = gl[name].bind(gl); gl[name] = (...a) => { const q = d(...a); f(a, q); return q; }; };
    const who = () => { const l = (new Error().stack || '').split('\n').slice(3).map((x) => (/at (?:async )?([\w.$<>\[\] ]+)? ?\(?.*?:(\d+):\d+\)?$/.exec(x.trim()) || []).slice(1, 3).join('@')).filter(Boolean); return l.slice(0, 4).join(' < '); };
    const FAT = { [gl.RGBA16F]: 8, [gl.RGBA32F]: 16, [gl.RGBA32UI]: 16, [gl.RG16F]: 4, [gl.RG32F]: 8, [gl.R16F]: 2, [gl.R8]: 1, [gl.RG8]: 2, [gl.RGB16F]: 8, [gl.R11F_G11F_B10F]: 4, [gl.DEPTH_COMPONENT32F]: 4, [gl.DEPTH_COMPONENT24]: 4, [gl.DEPTH_COMPONENT16]: 2, [gl.R16UI]: 2, [gl.R32F]: 4, [gl.RG32UI]: 8, [gl.RGBA16UI]: 8, 0x83F0: 0.5, 0x83F1: 0.5, 0x8C4C: 0.5, 0x8C4D: 0.5, 0x83F2: 1, 0x83F3: 1, 0x8C4E: 1, 0x8C4F: 1, 0x8E8C: 1, 0x8E8D: 1, 0x8DBB: 0.5, 0x8DBD: 1 }, bytes = (f) => FAT[f] || 4;      /* the last twelve: packed four points by four (S3TC, BPTC, RGTC). Left out, the pictures of the trees were counted at four times what they take */
    const add = (o, size, tag) => { if (o) live.set(o, { size, tag, by: who() }); };
    wrap('bindBuffer', (a) => { bound[a[0]] = a[1]; }); wrap('bindVertexArray', () => { bound[gl.ELEMENT_ARRAY_BUFFER] = null; });
    wrap('bufferData', (a) => add(bound[a[0]], typeof a[1] === 'number' ? a[1] : a[1] ? a[1].byteLength : 0, 'buffer')); wrap('deleteBuffer', (a) => live.delete(a[0]));
    wrap('activeTexture', (a) => { unit.n = a[0]; }); wrap('bindTexture', (a) => { bound[unit.n + ':' + a[0]] = a[1]; }); const tex = (t) => bound[unit.n + ':' + (t >= gl.TEXTURE_CUBE_MAP_POSITIVE_X && t <= gl.TEXTURE_CUBE_MAP_NEGATIVE_Z ? gl.TEXTURE_CUBE_MAP : t)];
    wrap('texStorage2D', (a) => add(tex(a[0]), a[3] * a[4] * bytes(a[2]) * (a[1] > 1 ? 4 / 3 : 1) * (a[0] === gl.TEXTURE_CUBE_MAP ? 6 : 1), 'texture ' + a[3] + 'x' + a[4])); wrap('texStorage3D', (a) => add(tex(a[0]), a[3] * a[4] * a[5] * bytes(a[2]) * (a[1] > 1 ? 4 / 3 : 1), 'texture ' + a.slice(3, 6).join('x')));
    wrap('texImage2D', (a) => { if (a[1] === 0) { const w = a.length > 6 ? a[3] : a[5].width, h = a.length > 6 ? a[4] : a[5].height; add(tex(a[0]), w * h * bytes(a[2]), 'texture ' + w + 'x' + h); } }); wrap('texImage3D', (a) => { if (a[1] === 0) add(tex(a[0]), a[3] * a[4] * a[5] * bytes(a[2]), 'texture ' + a.slice(3, 6).join('x')); }); wrap('deleteTexture', (a) => live.delete(a[0]));
    wrap('bindRenderbuffer', (a) => { bound.rb = a[1]; }); wrap('renderbufferStorage', (a) => add(bound.rb, a[2] * a[3] * bytes(a[1]), 'renderbuffer')); wrap('renderbufferStorageMultisample', (a) => add(bound.rb, a[1] * a[3] * a[4] * bytes(a[2]), 'renderbuffer')); wrap('deleteRenderbuffer', (a) => live.delete(a[0]));
    SK.memory = () => { const by = {}; let all = 0; for (const v of live.values()) { const k = v.tag.split(' ')[0] + ' ' + v.by, e = by[k] = by[k] || { mb: 0, n: 0, tag: v.tag }; e.mb += v.size / 1048576; e.n++; all += v.size / 1048576; } return { all: Math.round(all), list: Object.entries(by).sort((x, y) => y[1].mb - x[1].mb).slice(0, 26).map(([k, v]) => `${v.mb.toFixed(0)} MB  x${v.n}  ${v.tag}  ${k}`) }; };
  };

  SK.glx = {
    context(canvas) {
      const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
      if (!gl) return null;
      if (!gl.getExtension('EXT_color_buffer_float')) return null;
      gl.getExtension('OES_texture_float_linear'); SK.earlyDepth = !/[?&]early=0/.test(location.search) && !!gl.getExtension('EXT_conservative_depth');
      /* What is the same over a whole triangle ("flat") WebGL takes from its last corner, Metal from its first: to keep the rule
         the browser writes every index list anew for every draw, here some hundred and seventy megabytes a picture. Told that the first will do, it draws
         straight from what lies on the card. Nothing here differs from corner to corner */
      { const p = /[?&]oldflat=1/.test(location.search) ? null : gl.getExtension('WEBGL_provoking_vertex'); if (p) p.provokingVertexWEBGL(p.FIRST_VERTEX_CONVENTION_WEBGL); SK.firstCorner = !!p; }
      gl.getExtension('KHR_parallel_shader_compile'); SK.oneByOne = /[?&]shaders=one/.test(location.search);
      if (/[?&]mem=1/.test(location.search)) SK.memoryLedger(gl);
      /* profiling only (?perf=overdraw): count every plate fragment with additive blending, no depth test */
      if (SK.PERF && SK.PERF.overdraw) {
        const en = gl.enable.bind(gl), di = gl.disable.bind(gl), dm = gl.depthMask.bind(gl);
        gl.enable = (c) => { if (c !== gl.DEPTH_TEST) en(c); };
        gl.disable = (c) => { if (c !== gl.DEPTH_TEST) di(c); };
        gl.depthMask = () => dm(false);
        di(gl.DEPTH_TEST); dm(false);
      }
      return gl;
    },
    buffer(gl, data, usage, target) {
      const b = gl.createBuffer();
      const t = target || gl.ARRAY_BUFFER;
      gl.bindBuffer(t, b);
      gl.bufferData(t, data, usage || gl.STATIC_DRAW);
      return b;
    },
    /* opts: target, internal, format, type, width, height, depth, data, filter, wrap, mips, compare */
    texture(gl, o) {
      const target = o.target || gl.TEXTURE_2D;
      const tex = gl.createTexture();
      gl.bindTexture(target, tex);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      const internal = o.internal || gl.RGBA8, format = o.format || gl.RGBA, type = o.type || gl.UNSIGNED_BYTE;
      if (target === gl.TEXTURE_3D || target === gl.TEXTURE_2D_ARRAY) {
        gl.texImage3D(target, 0, internal, o.width, o.height, o.depth, 0, format, type, o.data || null);
      } else if (o.source) gl.texImage2D(target, 0, internal, format, type, o.source);
      else gl.texImage2D(target, 0, internal, o.width, o.height, 0, format, type, o.data || null);
      const filter = o.filter || gl.LINEAR, wrap = o.wrap || gl.CLAMP_TO_EDGE;
      if (o.mips) gl.generateMipmap(target);
      gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, o.mips ? (filter === gl.NEAREST ? gl.NEAREST_MIPMAP_LINEAR : gl.LINEAR_MIPMAP_LINEAR) : filter);
      gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, filter);
      gl.texParameteri(target, gl.TEXTURE_WRAP_S, wrap);
      gl.texParameteri(target, gl.TEXTURE_WRAP_T, wrap);
      if (target === gl.TEXTURE_3D) gl.texParameteri(target, gl.TEXTURE_WRAP_R, wrap);
      if (o.compare) {
        gl.texParameteri(target, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
        gl.texParameteri(target, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
      }
      return tex;
    },
    framebuffer(gl, setup) {
      const f = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      setup(f);
      const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
      if (status !== gl.FRAMEBUFFER_COMPLETE && !gl.isContextLost()) throw new Error('framebuffer incomplete 0x' + status.toString(16));
      return f;
    },
  };

  /* one triangle covering the screen, no vertex buffers needed */
  SK.GLSL_FULLSCREEN_VS = `
out vec2 vUv;
void main(){
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;
})();
