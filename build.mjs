// Builds the scene into one self-contained page:   node build.mjs
// The Rust kernel must be compiled once:           sh rust/build.sh
//   --out <file>          write somewhere else
//   --without a,b         leave out scene files whose names contain a or b
//   --only a,b            of the scene files, take only those whose names contain a or b
//   --extra <file.js>     also include a scratch script (for tests), after the scene
// A scene file with a syntax error is skipped with a warning, so one broken file never
// stops anyone else from seeing the scene.
import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join, resolve, basename, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const option = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const out = resolve(option('--out') || join(root, 'index.html'));
const list = (n) => (option(n) || '').split(',').filter(Boolean);
const without = list('--without'), only = list('--only');
const js = (dir) => readdirSync(dir).filter((f) => f.endsWith('.js')).sort().map((f) => join(dir, f));
/* the files of the earlier WebGL2 renderer stay in the tree for reference, out of the page */
const OLD = /^(01-gl|06a-|06b-|06c-|06e-|06g-|07-lighting|07b-|07c-|07d-|08-renderer|09-post|09a-)/;
const core = js(join(root, 'src', 'core')).filter((f) => !OLD.test(basename(f)));
/* the WebGPU engine; it goes in before the first core file that needs it (05-textures) */
const gpu = js(join(root, 'src', 'gpu')), needsGpu = core.findIndex((f) => basename(f) >= '05');
core.splice(needsGpu, 0, ...gpu);
const main = core.filter((f) => basename(f) === '99-main.js');
const scene = js(join(root, 'src', 'scene')).filter((f) => !without.some((w) => basename(f).includes(w)) && (!only.length || only.some((w) => basename(f).includes(w))));
if (option('--extra')) scene.push(resolve(option('--extra')));
const files = [...core.filter((f) => !main.includes(f)), ...scene, ...main];

const wasm = readFileSync(join(root, 'rust', 'kernel.wasm')).toString('base64');
const light = readFileSync(join(root, 'rust-light', 'kernel.wasm')).toString('base64');
// photo textures (CC0), written by tools/pack-assets.py. The shipped page loads them from
// assets/pack.js beside it; test builds elsewhere carry their own copy.
const pack = join(root, 'assets', 'pack.js');
const assets = !existsSync(pack) ? '' : dirname(out) === root ? '<script src="assets/pack.js"></script>' : `<script>\n${readFileSync(pack, 'utf8')}\n</script>`;
const scripts = [`<script>window.SK = window.SK || {}; window.SK.wasmBase64 = '${wasm}'; window.SK.lightWasmBase64 = '${light}';</script>`];
let skipped = 0;
if (assets) scripts.push(assets);
for (const file of files) {
  const code = readFileSync(file, 'utf8');
  /* always src/core/... with forward slashes, whatever the machine's own separator: the workers of 21-ground and 98-journey find their code by this name */
  const name = relative(root, file).split(sep).join('/');
  try { new Function(code); if (/<\/script/i.test(code)) throw new Error('contains a closing script tag'); } catch (err) {
    if (scene.includes(file)) { console.warn(`SKIPPED ${name}: ${err.message}`); skipped++; continue; }
    throw new Error(`${name}: ${err.message}`);
  }
  scripts.push(`<script>\n/* ===== ${name} ===== */\n${code.trimEnd()}\n</script>`);
}
/* the same on every system: those workers pick their scripts out of the page by these names, and without them they start empty and the ground is never built */
for (const n of ['00-math', '01z-heights', '02-layout', '02c-woodplaces']) if (!scripts.some((s) => s.startsWith(`<script>\n/* ===== src/core/${n}.js ===== */`))) throw new Error(`src/core/${n}.js is not in the page under that name: the workers of 21-ground and 98-journey would not find it`);
const css = readFileSync(join(root, 'src', 'style.css'), 'utf8').trimEnd();
const html = readFileSync(join(root, 'src', 'template.html'), 'utf8').replace('/*{{CSS}}*/', () => css).replace('<!--{{SCRIPTS}}-->', () => scripts.join('\n'));
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, html);
console.log(`${out}  ${(Buffer.byteLength(html) / 1024).toFixed(0)} KB  ${scripts.length} scripts${skipped ? `, ${skipped} skipped` : ''}`);
