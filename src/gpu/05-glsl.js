/* The scene's shaders are written in GLSL ES 3.0 (the dialect the game was built in). This turns a
   vertex and a fragment source into two WGSL modules plus a description of what they want bound:
   one uniform block, textures with their samplers, vertex attributes. It covers the part of the
   language the game uses and says so loudly when it meets something else. */
(() => {
  'use strict';
  const SK = typeof window !== 'undefined' ? window.SK : globalThis.SK;

  const SAMPLERS = { sampler2D: ['texture_2d<f32>', '2d', 'float'], sampler2DArray: ['texture_2d_array<f32>', '2d-array', 'float'], sampler3D: ['texture_3d<f32>', '3d', 'float'],
    samplerCube: ['texture_cube<f32>', 'cube', 'float'], sampler2DShadow: ['texture_depth_2d', '2d', 'depth'], sampler2DArrayShadow: ['texture_depth_2d_array', '2d-array', 'depth'], usampler2D: ['texture_2d<u32>', '2d', 'uint'] };
  const BASIC = new Set(['void', 'float', 'int', 'uint', 'bool', 'vec2', 'vec3', 'vec4', 'ivec2', 'ivec3', 'ivec4', 'uvec2', 'uvec3', 'uvec4', 'bvec2', 'bvec3', 'bvec4', 'mat2', 'mat3', 'mat4', ...Object.keys(SAMPLERS)]);
  const RESERVED = new Set(('alias array as asm async atomic attribute auto await become binding_array cast catch class co_await co_return co_yield coherent column_major common compile compile_fragment concept const_cast consteval constexpr constinit ' +
    'crate debugger decltype delete demote demote_to_helper do dynamic_cast enum explicit export extends extern external fallthrough filter final finally friend from fxgroup get goto groupshared highp impl implements import inline instanceof interface ' +
    'layout lowp macro match mediump meta mod module move mut mutable namespace new nil noexcept noinline nointerpolation non_coherent noncoherent noperspective null nullptr of operator package packoffset partition pass patch pixelfragment precise precision ' +
    'premerge priv protected pub public readonly ref regardless register reinterpret_cast require resource restrict self set shared sizeof smooth snorm static static_assert static_cast std subroutine super target template this thread_local throw trait ' +
    'try type typedef typeid typename typeof union unless unorm unsafe unsized use using varying virtual volatile wgsl where with writeonly yield fn let var loop override workgroup storage private ptr read write read_write select sample texture sampler ' +
    'mat vec handle case default continuing enable requires diagnostic const_assert f16 f32 i32 u32 vec2f vec3f vec4f vec2i vec3i vec4i vec2u vec3u vec4u bitcast arrayLength fs vs main_stage').split(' '));

  /* ---------- words ---------- */
  const PUNCT = ['<<=', '>>=', '++', '--', '<=', '>=', '==', '!=', '&&', '||', '^^', '<<', '>>', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^='];
  const lex = (line, out) => {
    let i = 0; const n = line.length;
    while (i < n) {
      const c = line[i];
      if (c <= ' ') { i++; continue; }
      if (/[A-Za-z_]/.test(c)) { let j = i + 1; while (j < n && /[A-Za-z0-9_]/.test(line[j])) j++; out.push({ t: 'id', v: line.slice(i, j) }); i = j; continue; }
      if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(line[i + 1] || ''))) {
        const m = /^(0[xX][0-9a-fA-F]+[uU]?|(\d+\.\d*|\.\d+)([eE][+-]?\d+)?|\d+[eE][+-]?\d+|\d+[uU]?)[fF]?/.exec(line.slice(i));
        let v = m[0]; i += v.length;
        const hex = /^0[xX]/.test(v), isU = /[uU]$/.test(v), isF = !hex && /[.eE]/.test(v);
        if (/[fF]$/.test(v) && !hex) v = v.slice(0, -1);
        if (isF) { if (v.startsWith('.')) v = '0' + v; v = v.replace(/\.(?=$|[eE])/, '.0'); }
        out.push({ t: isF ? 'float' : isU ? 'uint' : 'int', v: isU ? v.slice(0, -1) + 'u' : v }); continue;
      }
      const three = line.substr(i, 3), two = line.substr(i, 2);
      if (PUNCT.includes(three)) { out.push({ t: 'p', v: three }); i += 3; continue; }
      if (PUNCT.includes(two)) { out.push({ t: 'p', v: two }); i += 2; continue; }
      out.push({ t: 'p', v: c }); i++;
    }
  };
  const tokens = (source, preset) => {
    const text = source.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).replace(/\/\/[^\n]*/g, '');
    const defines = new Map(preset || []), macros = new Map(), stack = [], out = [];
    let live = true;
    const expand = (tk, seen) => {
      if (tk.t === 'id' && defines.has(tk.v) && !seen.has(tk.v)) { seen.add(tk.v); for (const u of defines.get(tk.v)) expand(u, seen); seen.delete(tk.v); return; }
      out.push(tk);
    };
    for (const line of text.split('\n')) {
      const d = /^\s*#\s*(\w+)\s*(.*)$/.exec(line);
      if (d) {
        const [, word, rest] = d;
        if (word === 'ifdef' || word === 'ifndef') { const has = defines.has(rest.trim()); stack.push({ live, taken: word === 'ifdef' ? has : !has }); live = live && stack[stack.length - 1].taken; }
        else if (word === 'else') { const s = stack[stack.length - 1]; live = s.live && !s.taken; }
        else if (word === 'endif') { live = stack.pop().live; }
        else if (!live) continue;
        else if (word === 'define') { const m = /^(\w+)(?:\(([^)]*)\))?\s*(.*)$/.exec(rest), body = []; lex(m[3], body); if (m[2] !== undefined && rest[m[1].length] === '(') macros.set(m[1], { args: m[2].split(',').map((a) => a.trim()), body }); else { if (m[2] !== undefined) { body.length = 0; lex(rest.slice(m[1].length), body); } defines.set(m[1], body); } }
        else if (word === 'undef') defines.delete(rest.trim());
        else if (word !== 'version' && word !== 'extension' && word !== 'pragma') throw new Error('glsl: #' + word);
        continue;
      }
      if (!live) continue;
      const t = []; lex(line, t); for (const tk of t) expand(tk, new Set());
    }
    const calls = (list) => {
      if (!macros.size) return list;
      const res = [];
      for (let i = 0; i < list.length; i++) {
        const tk = list[i], m = tk.t === 'id' && macros.get(tk.v);
        if (!m || !list[i + 1] || list[i + 1].v !== '(') { res.push(tk); continue; }
        const args = [[]]; let depth = 0, j = i + 2;
        for (; j < list.length; j++) { const v = list[j].v; if (v === '(' || v === '[') depth++; if (v === ')' || v === ']') { if (depth === 0) break; depth--; } if (v === ',' && depth === 0) args.push([]); else args[args.length - 1].push(list[j]); }
        const body = m.body.flatMap((b) => { const k = b.t === 'id' ? m.args.indexOf(b.v) : -1; return k >= 0 ? args[k] : [b]; });
        res.push(...calls(body)); i = j;
      }
      return res;
    };
    const done = calls(out);
    done.push({ t: 'end', v: '' });
    return done;
  };

  /* ---------- sentences ---------- */
  const PRECEDENCE = { '||': 1, '^^': 2, '&&': 3, '|': 4, '^': 5, '&': 6, '==': 7, '!=': 7, '<': 8, '>': 8, '<=': 8, '>=': 8, '<<': 9, '>>': 9, '+': 10, '-': 10, '*': 11, '/': 11, '%': 11 };
  const ASSIGN = new Set(['=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>=']);
  const QUAL = new Set(['const', 'uniform', 'in', 'out', 'inout', 'flat', 'smooth', 'invariant', 'centroid', 'highp', 'mediump', 'lowp', 'precise']);

  const parse = (tk) => {
    let at = 0;
    const structs = new Map();
    const peek = (k = 0) => tk[at + k];
    const is = (v, k = 0) => tk[at + k].v === v && tk[at + k].t !== 'end';
    const take = () => tk[at++];
    const eat = (v) => { if (is(v)) { at++; return true; } return false; };
    const need = (v) => { if (!eat(v)) throw new Error(`glsl: expected "${v}" near "${tk.slice(Math.max(0, at - 8), at + 6).map((t) => t.v).join(' ')}"`); };
    const isType = (w) => BASIC.has(w) || structs.has(w);
    const quals = () => {
      const q = new Set(); let location = null;
      for (;;) {
        if (is('layout')) { take(); need('('); while (!is(')')) { const n = take().v; if (eat('=')) { const v = take().v; if (n === 'location') location = +v; } eat(','); } need(')'); continue; }
        if (QUAL.has(peek().v)) { q.add(take().v); continue; }
        return { q, location };
      }
    };
    const arraySuffix = () => { if (!eat('[')) return null; if (eat(']')) return -1; const e = expr(); need(']'); return e; };

    const primary = () => {
      const t = take();
      if (t.t === 'float' || t.t === 'int' || t.t === 'uint') return { k: 'lit', type: t.t, v: t.v };
      if (t.v === '(') { const e = comma(); need(')'); return { k: 'paren', e }; }
      if (t.t === 'id') {
        if (t.v === 'true' || t.v === 'false') return { k: 'lit', type: 'bool', v: t.v };
        if (isType(t.v)) {
          let n = null; if (is('[')) n = arraySuffix();
          need('('); const args = []; while (!is(')')) { args.push(expr()); if (!eat(',')) break; } need(')');
          return n === null ? { k: 'call', name: t.v, args, ctor: true } : { k: 'arrayctor', elem: t.v, n, args };
        }
        if (is('(')) { take(); const args = []; if (is('void')) take(); while (!is(')')) { args.push(expr()); if (!eat(',')) break; } need(')'); return { k: 'call', name: t.v, args }; }
        return { k: 'id', name: t.v };
      }
      throw new Error(`glsl: unexpected "${t.v}" near "${tk.slice(Math.max(0, at - 8), at + 4).map((x) => x.v).join(' ')}"`);
    };
    const postfix = () => {
      let e = primary();
      for (;;) {
        if (eat('[')) { const i = comma(); need(']'); e = { k: 'index', e, i }; }
        else if (eat('.')) { const name = take().v; if (is('(') && name === 'length') { take(); need(')'); e = { k: 'length', e }; } else e = { k: 'member', e, name }; }
        else if (is('++') || is('--')) e = { k: 'postinc', op: take().v, e };
        else return e;
      }
    };
    const unary = () => {
      if (is('-') || is('!') || is('~') || is('+')) { const op = take().v; const e = unary(); return op === '+' ? e : { k: 'unary', op, e }; }
      if (is('++') || is('--')) { const op = take().v; return { k: 'postinc', op, e: unary() }; }
      return postfix();
    };
    const binary = (min) => {
      let a = unary();
      for (;;) {
        const p = peek().t === 'p' ? PRECEDENCE[peek().v] : undefined;
        if (p === undefined || p < min) return a;
        const op = take().v; const b = binary(p + 1); a = { k: 'bin', op, a, b };
      }
    };
    const expr = () => {
      let c = binary(1);
      if (eat('?')) { const a = expr(); need(':'); const b = expr(); return { k: 'cond', c, a, b }; }
      if (peek().t === 'p' && ASSIGN.has(peek().v)) { const op = take().v; return { k: 'assign', op, l: c, r: expr() }; }
      return c;
    };
    const comma = () => { let e = expr(); if (is(',')) { const list = [e]; while (eat(',')) list.push(expr()); return { k: 'comma', list }; } return e; };

    const declaration = (q) => {
      const type = take().v; const typeArr = arraySuffix(); const items = [];
      do { const name = take().v; const arr = arraySuffix() ?? typeArr; let init = null; if (eat('=')) init = expr(); items.push({ name, arr, init }); } while (eat(','));
      need(';');
      return { k: 'decl', type, q, items };
    };
    const startsDecl = () => {
      let k = 0; while (QUAL.has(peek(k).v)) k++;
      if (!isType(peek(k).v)) return false;
      return peek(k + 1).t === 'id' || (peek(k + 1).v === '[' && !(peek(k + 2).v === ']' && peek(k + 3).v === '('));
    };
    const statement = () => {
      if (is('{')) return block();
      if (eat(';')) return { k: 'empty' };
      const w = peek().v;
      if (w === 'if') { take(); need('('); const c = comma(); need(')'); const a = statement(); const b = eat('else') ? statement() : null; return { k: 'if', c, a, b }; }
      if (w === 'for') {
        take(); need('(');
        let init = null; if (startsDecl()) init = declaration(quals().q); else if (!eat(';')) { init = { k: 'expr', e: comma() }; need(';'); }
        const c = is(';') ? null : comma(); need(';');
        const step = is(')') ? null : comma(); need(')');
        return { k: 'for', init, c, step, body: statement() };
      }
      if (w === 'while') { take(); need('('); const c = comma(); need(')'); return { k: 'for', init: null, c, step: null, body: statement() }; }
      if (w === 'return') { take(); const e = is(';') ? null : comma(); need(';'); return { k: 'return', e }; }
      if (w === 'break' || w === 'continue' || w === 'discard') { take(); need(';'); return { k: w }; }
      if (startsDecl()) return declaration(quals().q);
      const e = comma(); need(';'); return { k: 'expr', e };
    };
    const block = () => { need('{'); const list = []; while (!eat('}')) list.push(statement()); return { k: 'block', list }; };

    const unit = [];
    while (peek().t !== 'end') {
      if (eat(';')) continue;
      if (is('precision')) { while (!eat(';')) take(); continue; }
      if (is('struct')) {
        take(); const name = take().v; structs.set(name, null); need('{'); const fields = [];
        while (!eat('}')) { quals(); const type = take().v; const ta = arraySuffix(); do { const fname = take().v; const arr = arraySuffix() ?? ta; fields.push({ type, name: fname, arr }); } while (eat(',')); need(';'); }
        need(';'); structs.set(name, fields); unit.push({ k: 'struct', name, fields }); continue;
      }
      const { q, location } = quals();
      if (q.has('uniform') && !isType(peek().v) && peek(1).v === '{') {
        take(); need('{');
        while (!eat('}')) { const mq = quals().q; mq.add('uniform'); unit.push(declaration(mq)); }
        if (peek().t === 'id') take(); need(';'); continue;
      }
      if (q.has('invariant') && peek().v.startsWith('gl_')) { take(); need(';'); continue; }
      if (!isType(peek().v)) throw new Error(`glsl: not a type "${peek().v}" near "${tk.slice(Math.max(0, at - 8), at + 4).map((x) => x.v).join(' ')}"`);
      if (peek(2).v === '(') {
        const type = take().v, name = take().v; need('('); const params = [];
        if (is('void') && is(')', 1)) take();
        while (!is(')')) { const pq = quals().q; const pt = take().v; const ta = arraySuffix(); const pn = peek().t === 'id' ? take().v : '_u' + params.length; const arr = arraySuffix() ?? ta; params.push({ type: pt, name: pn, arr, q: pq }); if (!eat(',')) break; }
        need(')');
        if (eat(';')) continue;
        unit.push({ k: 'fn', type, name, params, body: block() }); continue;
      }
      const d = declaration(q); d.location = location; unit.push(d);
    }
    return { unit, structs };
  };

  /* ---------- meaning, and WGSL out of it ---------- */
  const WG = { void: '', float: 'f32', int: 'i32', uint: 'u32', bool: 'bool', vec2: 'vec2f', vec3: 'vec3f', vec4: 'vec4f', ivec2: 'vec2i', ivec3: 'vec3i', ivec4: 'vec4i', uvec2: 'vec2u', uvec3: 'vec3u', uvec4: 'vec4u', bvec2: 'vec2<bool>', bvec3: 'vec3<bool>', bvec4: 'vec4<bool>', mat2: 'mat2x2f', mat3: 'mat3x3f', mat4: 'mat4x4f' };
  const baseOf = (t) => (t[0] === 'i' ? 'int' : t[0] === 'u' && t !== 'uint' ? 'uint' : t[0] === 'b' && t !== 'bool' ? 'bool' : t[0] === 'v' || t[0] === 'm' ? 'float' : t);
  const widthOf = (t) => { const m = /^[iub]?vec([234])$/.exec(t); return m ? +m[1] : 1; };
  const vecOf = (base, n) => (n === 1 ? base : (base === 'float' ? '' : base[0]) + 'vec' + n);
  const isVec = (t) => widthOf(t) > 1;
  const isMat = (t) => /^mat[234]$/.test(t);
  const elemOf = (t) => { const m = /^(.*)\[(\d+)\]$/.exec(t); return m ? { elem: m[1], n: +m[2] } : null; };
  const SWIZZLE = { s: 'x', t: 'y', p: 'z', q: 'w' };

  /* the uniform block both stages share: WGSL's own packing */
  const layoutUniforms = (list) => {
    const SIZE = { float: [4, 4], int: [4, 4], uint: [4, 4], bool: [4, 4], vec2: [8, 8], ivec2: [8, 8], uvec2: [8, 8], vec3: [12, 16], ivec3: [12, 16], uvec3: [12, 16], vec4: [16, 16], ivec4: [16, 16], uvec4: [16, 16], mat2: [16, 8], mat3: [48, 16], mat4: [64, 16] };
    let off = 0; const fields = [], lines = [];
    for (const u of list) {
      let [size, align] = SIZE[u.type]; let stride = 0, decl = u.type === 'bool' ? 'i32' : WG[u.type];
      if (u.n) {
        stride = Math.ceil(size / 16) * 16; align = 16; size = stride * u.n;
        const wide = isMat(u.type) ? u.type : vecOf(baseOf(u.type), 4);
        decl = `array<${u.type === 'bool' ? 'vec4i' : WG[wide]}, ${u.n}>`;
      }
      off = Math.ceil(off / align) * align;
      fields.push({ name: u.name, type: u.type, n: u.n || 0, offset: off, stride });
      lines.push(`  ${u.name}: ${decl},`);
      off += size;
    }
    return { fields, size: Math.max(16, Math.ceil(off / 16) * 16), wgsl: lines.length ? `struct UniformBlock {\n${lines.join('\n')}\n}\n@group(0) @binding(0) var<uniform> ub_: UniformBlock;\n` : '' };
  };

  const emit = (ast, stage, shared, opts) => {
    const structs = ast.structs;
    const funcs = new Map(), globals = new Map(), helpers = new Map();
    let tmp = 0;
    const safe = (n) => (RESERVED.has(n) || n.startsWith('__') || n === '_' ? n.replace(/^__/, 'x_') + '_g' : n);
    const wt = (t) => { const a = elemOf(t); if (a) return `array<${wt(a.elem)}, ${a.n}>`; if (structs.has(t)) return safe(t); const w = WG[t]; if (w === undefined) throw new Error('glsl: type ' + t); return w; };

    const fnList = ast.unit.filter((d) => d.k === 'fn');
    for (const f of fnList) { if (!funcs.has(f.name)) funcs.set(f.name, []); funcs.get(f.name).push(f); }
    for (const [name, list] of funcs) list.forEach((f, i) => { f.wname = list.length > 1 ? `${safe(name)}_${i}` : (name === 'main' ? 'main_stage' : safe(name)); });

    const constValue = (e) => { if (e.k === 'lit') return parseInt(e.v, e.v.startsWith('0x') ? 16 : 10); if (e.k === 'id') { const g = globals.get(e.name); if (g && g.value !== undefined) return g.value; } if (e.k === 'paren') return constValue(e.e);
      if (e.k === 'bin') { const a = constValue(e.a), b = constValue(e.b); return e.op === '+' ? a + b : e.op === '-' ? a - b : e.op === '*' ? a * b : Math.trunc(a / b); }
      throw new Error('glsl: array size must be a number'); };
    const full = (type, arr) => (arr === null || arr === undefined ? type : `${type}[${constValue(arr)}]`);

    /* globals */
    const inputs = [], outputs = [];
    for (const d of ast.unit) {
      if (d.k !== 'decl') continue;
      for (const it of d.items) {
        if (d.q.has('uniform')) {
          if (SAMPLERS[d.type]) { globals.set(it.name, { kind: 'sampler', type: d.type, code: safe(it.name) }); if (!shared.textures.has(it.name)) shared.textures.set(it.name, { name: it.name, code: safe(it.name), type: d.type }); }
          else { const n = it.arr ? constValue(it.arr) : 0; globals.set(it.name, { kind: 'uniform', type: n ? `${d.type}[${n}]` : d.type, code: 'ub_.' + safe(it.name) }); if (!shared.uniforms.has(it.name)) shared.uniforms.set(it.name, { name: safe(it.name), orig: it.name, type: d.type, n }); }
          continue;
        }
        let type = d.type;
        let arr = it.arr; if (arr === -1) arr = { k: 'lit', type: 'int', v: String(it.init.args.length) };
        type = full(type, arr);
        const g = { kind: 'global', type, code: safe(it.name), init: it.init, q: d.q };
        if (d.q.has('const') && d.type === 'int' && it.init && !arr) { try { g.value = constValue(it.init); } catch { /* not a plain number */ } }
        if (d.q.has('in')) { g.kind = 'in'; inputs.push({ name: it.name, code: g.code, type, flat: d.q.has('flat'), location: d.location }); }
        if (d.q.has('out')) { g.kind = 'out'; outputs.push({ name: it.name, code: g.code, type, flat: d.q.has('flat'), location: d.location }); }
        globals.set(it.name, g);
      }
    }

    const scopes = [];
    const lookup = (name) => {
      for (let i = scopes.length - 1; i >= 0; i--) { const v = scopes[i].get(name); if (v) return v; }
      const g = globals.get(name); if (g) return g;
      if (name === 'gl_Position') return { code: 'gl_Position', type: 'vec4' };
      if (name === 'gl_PointSize') return { code: 'gl_PointSize', type: 'float' };
      if (name === 'gl_VertexID') return { code: 'gl_VertexID', type: 'int' };
      if (name === 'gl_InstanceID') return { code: 'gl_InstanceID', type: 'int' };
      if (name === 'gl_FragCoord') return { code: 'gl_FragCoord', type: 'vec4' };
      if (name === 'gl_FrontFacing') return { code: 'gl_FrontFacing', type: 'bool' };
      if (name === 'gl_FragDepth') { shared.depth = true; return { code: 'gl_FragDepth', type: 'float' }; }
      throw new Error('glsl: unknown name ' + name);
    };
    const declare = (name, type, extra) => {
      let code = safe(name);
      if (funcs.has(name)) code = code + '_v';
      const v = { code, type, ...extra };
      scopes[scopes.length - 1].set(name, v);
      return v;
    };

    const R = (code, type, more) => ({ code, type, ...more });
    const splat = (x, type) => (isVec(type) && !isVec(x.type) ? R(`${wt(vecOf(baseOf(x.type), widthOf(type)))}(${x.code})`, vecOf(baseOf(x.type), widthOf(type))) : x);
    const widest = (...xs) => xs.reduce((a, x) => (widthOf(x.type) > widthOf(a) ? x.type : a), xs[0].type);

    const construct = (name, args) => {
      if (structs.has(name)) return R(`${safe(name)}(${args.map((a) => a.code).join(', ')})`, name);
      if (isMat(name)) {
        const n = +name[3];
        if (args.length === 1 && isMat(args[0].type)) { const cols = []; for (let c = 0; c < n; c++) cols.push(`(${args[0].code})[${c}].${'xyzw'.slice(0, n)}`); return R(`${WG[name]}(${cols.join(', ')})`, name); }
        if (args.length === 1) { const cols = []; for (let c = 0; c < n; c++) { const col = []; for (let r = 0; r < n; r++) col.push(r === c ? args[0].code : '0.0'); cols.push(`vec${n}f(${col.join(', ')})`); } return R(`${WG[name]}(${cols.join(', ')})`, name); }
        return R(`${WG[name]}(${args.map((a) => a.code).join(', ')})`, name);
      }
      const base = baseOf(name), n = widthOf(name);
      if (n === 1) {
        let c = args[0].code; if (isVec(args[0].type)) c = `(${c}).x`;
        const from = isVec(args[0].type) ? baseOf(args[0].type) : args[0].type;
        return R(from === name ? `(${c})` : `${WG[name]}(${c})`, name);
      }
      const want = WG[name];
      if (args.length === 1) {
        const a = args[0];
        if (!isVec(a.type)) return R(`${want}(${baseOf(a.type) === base ? a.code : `${WG[base]}(${a.code})`})`, name);
        const cut = widthOf(a.type) > n ? `(${a.code}).${'xyzw'.slice(0, n)}` : a.code;
        return R(`${want}(${cut})`, name);
      }
      /* several parts: convert each to the right kind, cut what spills over */
      const parts = []; let have = 0;
      for (const a of args) {
        const w = widthOf(a.type), room = n - have, use = Math.min(w, room);
        let c = use < w ? `(${a.code}).${'xyzw'.slice(0, use)}` : a.code;
        if (baseOf(a.type) !== base) c = `${WG[vecOf(base, use)]}(${c})`;
        parts.push(c); have += use; if (have >= n) break;
      }
      return R(`${want}(${parts.join(', ')})`, name);
    };

    const helper = (key, body) => { if (!helpers.has(key)) helpers.set(key, body); return key; };
    const sampler = (x) => `${x.code}_s`;

    const builtin = (name, a, pre) => {
      const t0 = a[0] && a[0].type;
      const same = (fn, type) => R(`${fn}(${a.map((x) => x.code).join(', ')})`, type || t0);
      const spread = (fn) => { const t = widest(...a); return R(`${fn}(${a.map((x) => splat(x, t).code).join(', ')})`, t); };
      switch (name) {
        case 'texture': {
          const s = a[0], p = a[1], bias = a[2];
          if (s.type === 'sampler2DShadow') return R(`textureSampleCompareLevel(${s.code}, ${sampler(s)}, (${p.code}).xy, (${p.code}).z)`, 'float');
          if (s.type === 'sampler2DArrayShadow') return R(`textureSampleCompareLevel(${s.code}, ${sampler(s)}, (${p.code}).xy, i32(round((${p.code}).z)), (${p.code}).w)`, 'float');
          const at = s.type === 'sampler2DArray' ? `(${p.code}).xy, i32(round((${p.code}).z))` : p.code;
          if (stage === 'vs') return R(`textureSampleLevel(${s.code}, ${sampler(s)}, ${at}, 0.0)`, 'vec4');
          return R(bias ? `textureSampleBias(${s.code}, ${sampler(s)}, ${at}, ${bias.code})` : `textureSample(${s.code}, ${sampler(s)}, ${at})`, 'vec4');
        }
        case 'textureLod': {
          const s = a[0], p = a[1], l = a[2];
          if (s.type === 'sampler2DShadow') return R(`textureSampleCompareLevel(${s.code}, ${sampler(s)}, (${p.code}).xy, (${p.code}).z)`, 'float');
          const at = s.type === 'sampler2DArray' ? `(${p.code}).xy, i32(round((${p.code}).z))` : p.code;
          return R(`textureSampleLevel(${s.code}, ${sampler(s)}, ${at}, ${l.code})`, 'vec4');
        }
        case 'textureGrad': {
          const s = a[0], p = a[1];
          const at = s.type === 'sampler2DArray' ? `(${p.code}).xy, i32(round((${p.code}).z))` : p.code;
          return R(`textureSampleGrad(${s.code}, ${sampler(s)}, ${at}, ${a[2].code}, ${a[3].code})`, 'vec4');
        }
        case 'texelFetch': {
          const s = a[0], p = a[1], l = a[2];
          const type = s.type === 'usampler2D' ? 'uvec4' : 'vec4';
          if (s.type === 'sampler2DArray') return R(`textureLoad(${s.code}, (${p.code}).xy, (${p.code}).z, ${l.code})`, type);
          return R(`textureLoad(${s.code}, ${p.code}, ${l.code})`, type);
        }
        case 'textureSize': {
          const s = a[0];
          if (s.type === 'sampler2DArray') return R(`vec3i(vec2i(textureDimensions(${s.code}, ${a[1].code})), i32(textureNumLayers(${s.code})))`, 'ivec3');
          if (s.type === 'sampler3D') return R(`vec3i(textureDimensions(${s.code}, ${a[1].code}))`, 'ivec3');
          return R(`vec2i(textureDimensions(${s.code}, ${a[1].code}))`, 'ivec2');
        }
        case 'dFdx': return same('dpdx');
        case 'dFdy': return opts.flipY ? same('dpdy') : R(`(-dpdy(${a[0].code}))`, t0);
        case 'fwidth': return same('fwidth');
        case 'mix': {
          if (baseOf(a[2].type) === 'bool') return R(`select(${a[0].code}, ${a[1].code}, ${a[2].code})`, t0);
          const t = widest(a[0], a[1]);
          return R(`mix(${splat(a[0], t).code}, ${splat(a[1], t).code}, ${a[2].code})`, t);
        }
        case 'min': case 'max': return spread(name);
        case 'clamp': return spread('clamp');
        case 'step': return spread('step');
        case 'smoothstep': return spread('smoothstep');
        case 'pow': return spread('pow');
        case 'mod': {
          const t = a[0].type, k = `mod_${t}_${a[1].type}`;
          helper(k, `fn ${k}(x: ${wt(t)}, y: ${wt(a[1].type)}) -> ${wt(t)} { return x - y * floor(x / y); }`);
          return R(`${k}(${a[0].code}, ${a[1].code})`, t);
        }
        case 'atan': return a.length === 2 ? spread('atan2') : same('atan');
        case 'inversesqrt': return same('inverseSqrt');
        case 'dot': return isVec(t0) ? same('dot', 'float') : R(`(${a[0].code} * ${a[1].code})`, 'float');
        case 'length': return isVec(t0) ? same('length', 'float') : same('abs', 'float');
        case 'distance': return isVec(t0) ? same('distance', 'float') : R(`abs(${a[0].code} - ${a[1].code})`, 'float');
        case 'normalize': return isVec(t0) ? same('normalize') : same('sign');
        case 'cross': return same('cross', 'vec3');
        case 'reflect': case 'faceforward': return same(name === 'faceforward' ? 'faceForward' : name);
        case 'refract': return same('refract');
        case 'abs': case 'sign': case 'floor': case 'ceil': case 'fract': case 'round': case 'trunc': case 'exp': case 'exp2': case 'log': case 'log2': case 'sqrt': case 'sin': case 'cos': case 'tan': case 'asin': case 'acos': case 'sinh': case 'cosh': case 'tanh': case 'radians': case 'degrees': return same(name);
        case 'roundEven': return same('round');
        case 'any': case 'all': return same(name, 'bool');
        case 'not': return R(`(!${a[0].code})`, t0);
        case 'lessThan': return R(`(${a[0].code} < ${a[1].code})`, vecOf('bool', widthOf(t0)));
        case 'greaterThan': return R(`(${a[0].code} > ${a[1].code})`, vecOf('bool', widthOf(t0)));
        case 'lessThanEqual': return R(`(${a[0].code} <= ${a[1].code})`, vecOf('bool', widthOf(t0)));
        case 'greaterThanEqual': return R(`(${a[0].code} >= ${a[1].code})`, vecOf('bool', widthOf(t0)));
        case 'equal': return R(`(${a[0].code} == ${a[1].code})`, vecOf('bool', widthOf(t0)));
        case 'notEqual': return R(`(${a[0].code} != ${a[1].code})`, vecOf('bool', widthOf(t0)));
        case 'transpose': return same('transpose');
        case 'determinant': return same('determinant', 'float');
        case 'isnan': return R(`(${a[0].code} != ${a[0].code})`, vecOf('bool', widthOf(t0)));
        case 'floatBitsToUint': return R(`bitcast<${wt(vecOf('uint', widthOf(t0)))}>(${a[0].code})`, vecOf('uint', widthOf(t0)));
        case 'floatBitsToInt': return R(`bitcast<${wt(vecOf('int', widthOf(t0)))}>(${a[0].code})`, vecOf('int', widthOf(t0)));
        case 'uintBitsToFloat': case 'intBitsToFloat': if (/^0x7[fF][cC]00000u$/.test(a[0].code)) return R('(-1e9)', 'float'); return R(`bitcast<${wt(vecOf('float', widthOf(t0)))}>(${a[0].code})`, vecOf('float', widthOf(t0)));
        case 'unpackHalf2x16': return same('unpack2x16float', 'vec2');
        case 'packHalf2x16': return same('pack2x16float', 'uint');
        default: throw new Error('glsl: unknown function ' + name);
      }
    };

    const score = (f, args) => {
      if (f.params.length !== args.length) return -1;
      let s = 0;
      for (let i = 0; i < args.length; i++) { const want = f.params[i].arr ? full(f.params[i].type, f.params[i].arr) : f.params[i].type; if (args[i].type === want) s++; else return -1; }
      return s;
    };

    const ev = (e, pre) => {
      switch (e.k) {
        case 'lit': return R(e.v, e.type, { lit: true });
        case 'paren': { if (e.e.k === 'comma') throw new Error('glsl: comma inside brackets'); const x = ev(e.e, pre); return R(`(${x.code})`, x.type, { lit: x.lit, ref: x.ref }); }
        case 'id': {
          const v = lookup(e.name);
          if (v.kind === 'uniform' && v.type === 'bool') return R(`(${v.code} != 0)`, 'bool');
          return R(v.code, v.type, { ref: v.ref, plain: v.local, uniformArray: v.kind === 'uniform' && !!elemOf(v.type) });
        }
        case 'member': {
          const b = ev(e.e, pre);
          if (structs.has(b.type)) { const f = structs.get(b.type).find((f) => f.name === e.name); return R(`${b.code}.${safe(e.name)}`, full(f.type, f.arr)); }
          const sw = e.name.replace(/[stpq]/g, (c) => SWIZZLE[c]);
          if (!isVec(b.type)) return R(`${wt(vecOf(baseOf(b.type), sw.length))}(${b.code})`, vecOf(baseOf(b.type), sw.length));
          return R(`${b.code}.${sw}`, vecOf(baseOf(b.type), sw.length), { swizzle: sw.length > 1 ? { base: b, comps: sw } : null });
        }
        case 'index': {
          const b = ev(e.e, pre), i = ev(e.i, pre);
          const a = elemOf(b.type);
          if (a) {
            let code = `${b.code}[${i.code}]`;
            if (b.uniformArray && !isMat(a.elem)) { const n = widthOf(a.elem); if (n < 4) code += '.' + 'xyzw'.slice(0, n); if (a.elem === 'bool') code = `(${code} != 0)`; }
            return R(code, a.elem);
          }
          if (isMat(b.type)) return R(`${b.code}[${i.code}]`, 'vec' + b.type[3]);
          return R(`${b.code}[${i.code}]`, baseOf(b.type));
        }
        case 'unary': { const x = ev(e.e, pre); return R(`(${e.op}(${x.code}))`, x.type); }
        case 'bin': {
          let a = ev(e.a, pre), b = ev(e.b, pre);
          const op = e.op;
          if (op === '&&' || op === '||') return R(`(${a.code} ${op} ${b.code})`, 'bool');
          if (op === '^^') return R(`(${a.code} != ${b.code})`, 'bool');
          if (op === '==' || op === '!=') {
            if (isVec(a.type)) return R(`${op === '==' ? 'all' : 'any'}(${a.code} ${op} ${b.code})`, 'bool');
            return R(`(${a.code} ${op} ${b.code})`, 'bool');
          }
          if (op === '<' || op === '>' || op === '<=' || op === '>=') return R(`(${a.code} ${op} ${b.code})`, 'bool');
          if (op === '<<' || op === '>>') {
            let s = b.code;
            if (isVec(a.type)) s = isVec(b.type) ? `${wt(vecOf('uint', widthOf(a.type)))}(${s})` : `${wt(vecOf('uint', widthOf(a.type)))}(u32(${s}))`;
            else if (b.type !== 'uint') s = `u32(${s})`;
            return R(`(${a.code} ${op} ${s})`, a.type);
          }
          if (op === '&' || op === '|' || op === '^') { const t = widest(a, b); return R(`(${splat(a, t).code} ${op} ${splat(b, t).code})`, t); }
          let type = a.type;
          if (isMat(a.type) && isVec(b.type)) type = b.type;
          else if (isVec(a.type) && isMat(b.type)) type = a.type;
          else if (isMat(a.type) || isMat(b.type)) type = isMat(a.type) ? a.type : b.type;
          else if (!isVec(a.type) && isVec(b.type)) type = b.type;
          return R(`(${a.code} ${op} ${b.code})`, type);
        }
        case 'cond': {
          const c = ev(e.c, pre);
          const preA = [], preB = [];
          const a = ev(e.a, preA), b = ev(e.b, preB);
          const simple = !preA.length && !preB.length && /^([iub]?vec[234]|float|int|uint|bool)$/.test(a.type);
          if (simple) return R(`select(${b.code}, ${a.code}, ${c.code})`, a.type);
          const t = `t_${tmp++}`;
          pre.push(`var ${t}: ${wt(a.type)};`, `if (${c.code}) {`, ...preA, `${t} = ${a.code};`, '} else {', ...preB, `${t} = ${b.code};`, '}');
          return R(t, a.type);
        }
        case 'arrayctor': { const args = e.args.map((x) => ev(x, pre)); const n = e.n === -1 ? args.length : constValue(e.n); return R(`array<${wt(e.elem)}, ${n}>(${args.map((x) => x.code).join(', ')})`, `${e.elem}[${n}]`); }
        case 'length': { const b = ev(e.e, pre); return R(String(elemOf(b.type) ? elemOf(b.type).n : widthOf(b.type)), 'int'); }
        case 'call': {
          if (e.ctor) return construct(e.name, e.args.map((x) => ev(x, pre)));
          const list = funcs.get(e.name);
          const args = e.args.map((x) => ev(x, pre));
          if (!list) return builtin(e.name, args, pre);
          let f = list.find((f) => score(f, args) >= 0);
          if (!f) throw new Error(`glsl: no ${e.name}(${args.map((a) => a.type)})`);
          const passed = [], after = [];
          f.params.forEach((p, i) => {
            const a = args[i];
            if (SAMPLERS[p.type]) { passed.push(a.code, `${a.code}_s`); return; }
            if (p.q.has('out') || p.q.has('inout')) {
              if (a.plain && !a.ref) { passed.push(`&${a.code}`); return; }
              const t = `t_${tmp++}`;
              pre.push(`var ${t}: ${wt(a.type)} = ${a.code};`); passed.push(`&${t}`);
              after.push(...store(e.args[i], R(t, a.type), '=', []));
              return;
            }
            passed.push(a.code);
          });
          const call = `${f.wname}(${passed.join(', ')})`;
          const type = f.type;
          if (after.length) {
            if (type === 'void') { pre.push(call + ';', ...after); return R('', 'void', { done: true }); }
            const t = `t_${tmp++}`; pre.push(`var ${t}: ${wt(type)} = ${call};`, ...after); return R(t, type);
          }
          return R(call, type, { call: true });
        }
        case 'assign': { const r = ev(e.r, pre); pre.push(...store(e.l, r, e.op, pre)); const l = ev(e.l, pre); return l; }
        case 'postinc': { pre.push(...store(e.e, R('1', ev(e.e, []).type === 'float' ? 'float' : ev(e.e, []).type), e.op === '++' ? '+=' : '-=', pre)); return ev(e.e, pre); }
        default: throw new Error('glsl: cannot read ' + e.k);
      }
    };

    /* writing into something: WGSL will not write into several components at once */
    const store = (lhs, r, op, pre) => {
      const l = ev(lhs, pre);
      if (l.swizzle) {
        const { base, comps } = l.swizzle;
        const t = `t_${tmp++}`;
        let value = r.code;
        if (op !== '=') value = `(${l.code} ${op.slice(0, -1)} ${r.code})`;
        else if (!isVec(r.type)) value = `${wt(l.type)}(${r.code})`;
        return [`let ${t} = ${value};`, ...comps.split('').map((c, i) => `${base.code}.${c} = ${t}.${'xyzw'[i]};`)];
      }
      let code = r.code;
      if ((op === '<<=' || op === '>>=') && r.type !== 'uint') code = `u32(${code})`;
      return [`${l.code} ${op} ${code};`];
    };

    const effect = (e, pre) => {      /* an expression used as a sentence of its own */
      if (e.k === 'comma') { e.list.forEach((x) => effect(x, pre)); return; }
      if (e.k === 'paren') return effect(e.e, pre);
      if (e.k === 'assign') { if (e.r.k === 'assign') { effect(e.r, pre); const r = ev(e.r.l, pre); pre.push(...store(e.l, r, e.op, pre)); return; } const r = ev(e.r, pre); pre.push(...store(e.l, r, e.op, pre)); return; }
      if (e.k === 'postinc') { const cur = ev(e.e, pre); if (cur.swizzle || (cur.type !== 'int' && cur.type !== 'uint')) { pre.push(...store(e.e, R(cur.type === 'float' ? '1.0' : '1', cur.type === 'float' ? 'float' : 'int'), e.op === '++' ? '+=' : '-=', pre)); return; } pre.push(`${cur.code}${e.op};`); return; }
      if (e.k === 'cond') { const c = ev(e.c, pre); const a = [], b = []; effect(e.a, a); effect(e.b, b); pre.push(`if (${c.code}) {`, ...a, '} else {', ...b, '}'); return; }
      const x = ev(e, pre);
      if (x.done) return;
      if (x.call) pre.push(x.code + ';'); else if (x.code) pre.push(`_ = ${x.code};`);
    };

    const stmt = (s, out) => {
      switch (s.k) {
        case 'block': out.push('{'); scopes.push(new Map()); s.list.forEach((x) => stmt(x, out)); scopes.pop(); out.push('}'); return;
        case 'empty': return;
        case 'decl': {
          for (const it of s.items) {
            let arr = it.arr; if (arr === -1) arr = { k: 'lit', type: 'int', v: String(it.init.args.length) };
            const type = full(s.type, arr);
            let init = null;
            const pre = [];
            if (it.init) init = ev(it.init, pre);
            const v = declare(it.name, type, { local: true });
            out.push(...pre, `var ${v.code}: ${wt(type)}${init ? ` = ${init.code}` : ''};`);
          }
          return;
        }
        case 'expr': { const pre = []; effect(s.e, pre); out.push(...pre); return; }
        case 'if': {
          const pre = []; const c = ev(s.c, pre);
          out.push(...pre, `if (${c.code}) {`);
          scopes.push(new Map()); if (s.a.k === 'block') s.a.list.forEach((x) => stmt(x, out)); else stmt(s.a, out); scopes.pop();
          if (s.b) { out.push('} else {'); scopes.push(new Map()); if (s.b.k === 'block') s.b.list.forEach((x) => stmt(x, out)); else stmt(s.b, out); scopes.pop(); }
          out.push('}');
          return;
        }
        case 'for': {
          scopes.push(new Map());
          const init = []; if (s.init) stmt(s.init, init);
          const pre = []; const c = s.c ? ev(s.c, pre) : null;
          const step = []; if (s.step) effect(s.step, step);
          out.push('{', ...init, 'loop {');
          if (c) out.push(...pre, `if (!(${c.code})) { break; }`);
          out.push('{'); scopes.push(new Map()); if (s.body.k === 'block') s.body.list.forEach((x) => stmt(x, out)); else stmt(s.body, out); scopes.pop(); out.push('}');
          if (step.length) out.push('continuing {', ...step, '}');
          out.push('}', '}');
          scopes.pop();
          return;
        }
        case 'return': { if (!s.e) { out.push('return;'); return; } const pre = []; const x = ev(s.e, pre); out.push(...pre, `return ${x.code};`); return; }
        case 'break': case 'continue': case 'discard': out.push(s.k + ';'); return;
        default: throw new Error('glsl: statement ' + s.k);
      }
    };

    /* what main reaches: nothing else need be turned (and nothing else may trip the other stage) */
    const reached = new Set();
    const walk = (node) => {
      if (!node || typeof node !== 'object') return;
      if (Array.isArray(node)) { node.forEach(walk); return; }
      if (node.k === 'call' && !node.ctor && funcs.has(node.name) && !reached.has(node.name)) { reached.add(node.name); funcs.get(node.name).forEach((f) => walk(f.body)); }
      for (const key in node) if (key !== 'k') { const v = node[key]; if (v && typeof v === 'object') walk(v); }
    };
    reached.add('main');
    funcs.get('main').forEach((f) => walk(f.body));

    const bodies = [];
    for (const f of fnList) {
      if (!reached.has(f.name)) continue;
      scopes.length = 0; scopes.push(new Map());
      const params = [], head = [];
      for (const p of f.params) {
        const type = full(p.type, p.arr);
        if (SAMPLERS[p.type]) { const n = safe(p.name); scopes[0].set(p.name, { code: n, type }); params.push(`${n}: ${SAMPLERS[p.type][0]}`, `${n}_s: ${p.type.includes('Shadow') ? 'sampler_comparison' : 'sampler'}`); continue; }
        if (p.q.has('out') || p.q.has('inout')) { const n = safe(p.name) + '_ref'; scopes[0].set(p.name, { code: `(*${n})`, type, ref: true, local: true }); params.push(`${n}: ptr<function, ${wt(type)}>`); continue; }
        const v = declare(p.name, type, { local: true });
        params.push(`${v.code}_p: ${wt(type)}`); head.push(`var ${v.code}: ${wt(type)} = ${v.code}_p;`);
      }
      const out = [];
      scopes.push(new Map());
      f.body.list.forEach((s) => stmt(s, out));
      const ret = f.type === 'void' ? '' : ` -> ${wt(f.type)}`;
      const last = f.body.list[f.body.list.length - 1];
      if (f.type !== 'void' && (!last || last.k !== 'return')) out.push(`var t_end: ${wt(f.type)}; return t_end;`);
      bodies.push(`fn ${f.wname}(${params.join(', ')})${ret} {\n${[...head, ...out].join('\n')}\n}`);
    }

    /* globals used by those bodies */
    const decls = [];
    for (const s of ast.unit) if (s.k === 'struct') decls.push(`struct ${safe(s.name)} {\n${s.fields.map((f) => `  ${safe(f.name)}: ${wt(full(f.type, f.arr))},`).join('\n')}\n}`);
    for (const [, g] of globals) {
      if (g.kind === 'global') {
        const pre = [];
        scopes.length = 0; scopes.push(new Map());
        const init = g.init ? ev(g.init, pre) : null;
        const isConst = g.q.has('const') && !elemOf(g.type);
        decls.push(`${isConst ? 'const' : 'var<private>'} ${g.code}: ${wt(g.type)}${init ? ` = ${init.code}` : ''};`);
      } else if (g.kind === 'in' || g.kind === 'out') decls.push(`var<private> ${g.code}: ${wt(g.type)};`);
    }
    return { inputs, outputs, code: [...decls, ...helpers.values(), ...bodies].join('\n') };
  };

  /* both stages at once. opts: flipY (drawing into a texture, so rows come out as in GL), glDepth (the matrices are GL's,
     depth from -w to w), intAttribs ({location: 'i'|'u'}: whole numbers in the buffer that the shader takes as floats), defines */
  const translate = (vsSource, fsSource, opts = {}) => {
    const preset = Object.entries(opts.defines || {}).map(([k, v]) => { const t = []; lex(String(v), t); return [k, t]; });
    const shared = { uniforms: new Map(), textures: new Map(), depth: false };
    const vsAst = parse(tokens(vsSource, preset));
    const fsAst = fsSource ? parse(tokens(fsSource, preset)) : null;
    const vs = emit(vsAst, 'vs', shared, opts);
    const fs = fsAst ? emit(fsAst, 'fs', shared, opts) : null;

    const block = layoutUniforms([...shared.uniforms.values()]);
    const textures = []; let binding = 1, texDecl = '';
    for (const t of shared.textures.values()) {
      const [wgsl, dim, sampleType] = SAMPLERS[t.type];
      const entry = { name: t.name, binding, samplerBinding: binding + 1, dim, sampleType, comparison: t.type.includes('Shadow') };
      texDecl += `@group(0) @binding(${binding}) var ${t.code}: ${wgsl};\n`;
      if (t.type !== 'usampler2D') texDecl += `@group(0) @binding(${binding + 1}) var ${t.code}_s: ${entry.comparison ? 'sampler_comparison' : 'sampler'};\n`;
      else entry.samplerBinding = null;
      textures.push(entry); binding += 2;
    }
    const head = 'diagnostic(off, derivative_uniformity);\n' + block.wgsl + texDecl;

    /* vertex entry */
    const attributes = vs.inputs.map((a, i) => ({ name: a.name, code: a.code, type: a.type, location: a.location ?? i }));
    const varyings = [];
    let loc = 0;
    for (const o of vs.outputs) {
      if (isMat(o.type)) { const n = +o.type[3]; for (let c = 0; c < n; c++) varyings.push({ name: o.name, code: o.code, type: 'vec' + n, location: loc++, flat: o.flat, column: c }); continue; }
      const a = elemOf(o.type);
      if (a) { for (let c = 0; c < a.n; c++) varyings.push({ name: o.name, code: o.code, type: a.elem, location: loc++, flat: o.flat, column: c }); continue; }
      varyings.push({ name: o.name, code: o.code, type: o.type, location: loc++, flat: o.flat });
    }
    const field = (v) => `v${v.location}`;
    const interp = (v) => (v.flat || baseOf(v.type) !== 'float' ? '@interpolate(flat) ' : '');
    const stageT = (t) => WG[t];
    const vsIO = `struct VSOut {\n  @builtin(position) ${opts.invariant ? '@invariant ' : ''}pos: vec4f,\n${varyings.map((v) => `  @location(${v.location}) ${interp(v)}${field(v)}: ${stageT(v.type)},`).join('\n')}\n}`;
    const whole = (a) => (opts.intAttribs || {})[a.location];
    const asInt = (a) => { const t = stageT(a.type), e = whole(a) === 'u' ? 'u32' : 'i32'; return t === 'f32' ? e : `vec${t[3]}<${e}>`; };
    const vsArgs = [...attributes.map((a) => `@location(${a.location}) in_${a.code}: ${whole(a) ? asInt(a) : stageT(a.type)}`), '@builtin(vertex_index) vertex_index: u32', '@builtin(instance_index) instance_index: u32'];
    const vsMain = `@vertex fn vs(${vsArgs.join(', ')}) -> VSOut {
  gl_VertexID = i32(vertex_index); gl_InstanceID = i32(instance_index);
  ${attributes.map((a) => `${a.code} = ${whole(a) ? `${stageT(a.type)}(in_${a.code})` : `in_${a.code}`};`).join(' ')}
  main_stage();
  var vs_out: VSOut;
  vs_out.pos = vec4f(gl_Position.x, ${opts.flipY ? '-' : ''}gl_Position.y, ${opts.glDepth ? '(gl_Position.z + gl_Position.w) * 0.5' : 'gl_Position.z'}, gl_Position.w);
  ${varyings.map((v) => `vs_out.${field(v)} = ${v.code}${v.column !== undefined ? `[${v.column}]` : ''};`).join(' ')}
  return vs_out;
}`;
    const vsCode = `${head}var<private> gl_Position: vec4f;\nvar<private> gl_PointSize: f32;\nvar<private> gl_VertexID: i32;\nvar<private> gl_InstanceID: i32;\n${vs.code}\n${vsIO}\n${vsMain}\n`;

    /* fragment entry */
    let fsCode = null; let outs = [];
    if (fs) {
      const used = fs.inputs.map((i) => { const list = varyings.filter((v) => v.name === i.name); if (!list.length) throw new Error(`glsl: the fragment wants ${i.name}, the vertex does not give it`); return list; }).flat();
      outs = fs.outputs.map((o, i) => ({ ...o, location: o.location ?? i }));
      const args = `struct FSIn {\n  @builtin(position) pos: vec4f,\n  @builtin(front_facing) front: bool,\n${used.map((v) => `  @location(${v.location}) ${interp(v)}${field(v)}: ${stageT(v.type)},`).join('\n')}\n}`;
      const ret = outs.length || shared.depth ? `struct FSOut {\n${outs.map((o) => `  @location(${o.location}) o${o.location}: ${stageT(o.type)},`).join('\n')}\n${shared.depth ? '  @builtin(frag_depth) depth: f32,\n' : ''}}` : '';
      fsCode = `${head}var<private> gl_FragCoord: vec4f;\nvar<private> gl_FrontFacing: bool;\n${shared.depth ? 'var<private> gl_FragDepth: f32;\n' : ''}${fs.code}\n${args}\n${ret}
@fragment fn fs(fs_in: FSIn)${ret ? ' -> FSOut' : ''} {
  gl_FragCoord = fs_in.pos; gl_FrontFacing = fs_in.front;${shared.depth ? ' gl_FragDepth = fs_in.pos.z;' : ''}
  ${used.map((v) => `${v.code}${v.column !== undefined ? `[${v.column}]` : ''} = fs_in.${field(v)};`).join(' ')}
  main_stage();
  ${ret ? `var fs_out: FSOut; ${outs.map((o) => `fs_out.o${o.location} = ${o.code};`).join(' ')}${shared.depth ? ' fs_out.depth = gl_FragDepth;' : ''} return fs_out;` : ''}
}`;
    }
    return { vs: vsCode, fs: fsCode, uniforms: block.fields.map((f, i) => ({ ...f, name: [...shared.uniforms.values()][i].orig })), size: block.size, textures, attributes, outputs: outs };
  };

  SK.glsl = { translate, safeName: (n) => (RESERVED.has(n) || n.startsWith('__') || n === '_' ? n.replace(/^__/, 'x_') + '_g' : n) };
})();
