// Headless Chrome driver with this Mac's GPU. Usage:
//   node tools/shot.mjs <page.html> <plan.json> [outDir]
// plan: { "steps": [ { "viewport":[w,h,dpr], "url":"?query", "mouse":[CDP mouse events], "key":[CDP key events],
//                      "wait":ms, "eval":"js", "label":"name", "shot":"file-name", "reducedMotion":true } ] }
// Within one step the order is: cdp, viewport, url, mouse, key, wait, eval, shot.
// Also: plan.minutes (longest run, default 8), plan.init (scripts that run before the page's own, as text), step.cdp ([[method, params], ...]: a slower
// processor, a slower line ...), step.bytes (what came over the line since the last time: label, requests, bytes, seconds from the first to the last).
// Console errors and warnings, exceptions and any outside request are printed.
// Runs take turns (tools/.shot-lock), so several helpers never share the GPU at once.
import { spawn } from 'node:child_process'; import { createServer } from 'node:http';
import { mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync, statSync, existsSync, createReadStream } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { homedir, tmpdir } from 'node:os';
import { resolve, join, dirname, sep } from 'node:path';

/* the owner can pause all browser testing: while tools/.no-browser exists, nothing starts */
if (existsSync(join(dirname(fileURLToPath(import.meta.url)), '.no-browser'))) {
  console.error('BROWSER TESTING IS PAUSED by the owner (no compute to spare). Do not run Chrome or any browser; check your work without one.');
  process.exit(3);
}
const [page, planFile, outArg] = process.argv.slice(2);
if (!page || !planFile) { console.error('usage: node tools/shot.mjs <page.html> <plan.json> [outDir]'); process.exit(2); }
/* a page named on localhost:5188 is handed out by this run itself, to this computer only and only
   while it lasts, so no test depends on a server somebody has to keep running */
let PAGE = page.startsWith('http') ? page : 'file://' + resolve(page);
const serveSelf = async () => {
  const m = /^http:\/\/localhost:5188\/(.*)$/.exec(PAGE); if (!m) return;
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..'), TYPE = { html: 'text/html; charset=utf-8', js: 'text/javascript', mjs: 'text/javascript', json: 'application/json', css: 'text/css', png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', woff2: 'font/woff2', svg: 'image/svg+xml' };
  const server = createServer((req, res) => {
    let f = resolve(root, '.' + decodeURIComponent(req.url.split('?')[0])); if (f !== root && !f.startsWith(root + sep)) { res.writeHead(403); res.end(); return; }
    try { let st = statSync(f); if (st.isDirectory()) { f = join(f, 'index.html'); st = statSync(f); }
      res.writeHead(200, { 'Content-Type': TYPE[f.split('.').pop()] || 'application/octet-stream', 'Content-Length': st.size, 'Cache-Control': 'no-store' }); createReadStream(f).on('error', () => res.destroy()).pipe(res);
    } catch { res.writeHead(404); res.end(); }
  });
  await new Promise((r) => server.listen(Number(process.env.BACUCH_PORT) || 0, 'localhost', r)); PAGE = `http://localhost:${server.address().port}/${m[1]}`;
};
const OUT = resolve(outArg || join(dirname(resolve(planFile)), 'shots'));
mkdirSync(OUT, { recursive: true });
const plan = JSON.parse(readFileSync(planFile, 'utf8'));
/* one headless browser at a time across every caller */
/* one lock for this computer, not for a folder: the worktrees of the helpers share one graphics card (and sixteen gigabytes of memory, which two games at once would fill) */
const SHARED = process.env.BACUCH_CACHE || join(homedir(), '.cache', 'bacuch');      /* BACUCH_CACHE=<folder>: kept elsewhere, for a computer whose first disk is full */
 mkdirSync(SHARED, { recursive: true });
const LOCK = join(SHARED, 'shot-lock');
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
/* first come, first served: each run takes a numbered ticket and only the oldest living one may
   take the lock, so a caller looping over many runs cannot keep cutting in front of the rest */
const QUEUE = join(SHARED, 'shot-queue');
mkdirSync(QUEUE, { recursive: true });
/* FIRST=1 (the coordinator, when the owner waits for an answer): ahead of all who wait, never in the middle of a run */
const ticket = `${String(process.env.FIRST ? Date.now() % 1e9 : Date.now()).padStart(15, '0')}-${process.pid}`;
writeFileSync(join(QUEUE, ticket), '');
const leaveQueue = () => { try { rmSync(join(QUEUE, ticket), { force: true }); } catch {} };
process.on('exit', leaveQueue);
const myTurn = () => {
  /* another run may tidy the folder away while this one waits: put the ticket back */
  mkdirSync(QUEUE, { recursive: true });
  if (!existsSync(join(QUEUE, ticket))) writeFileSync(join(QUEUE, ticket), '');
  for (const name of readdirSync(QUEUE).sort()) {
    if (name === ticket) return true;
    if (alive(Number(name.split('-')[1]))) return false;
    rmSync(join(QUEUE, name), { force: true });
  }
  return true;
};
{
  const since = Date.now();
  let announced = false;
  for (;;) {
    if (!myTurn()) {
      if (Date.now() - since > 5400000) { console.error('gave up waiting for another screenshot run'); process.exit(1); }
      if (!announced) { console.log('waiting for another screenshot run to finish'); announced = true; }
      await new Promise((r) => setTimeout(r, 500));
      continue;
    }
    try { mkdirSync(LOCK); writeFileSync(join(LOCK, 'pid'), String(process.pid)); break; } catch {
      let owner = 0, age = 0;
      try { owner = Number(readFileSync(join(LOCK, 'pid'), 'utf8')); } catch {}
      try { age = Date.now() - statSync(LOCK).mtimeMs; } catch {}
      if ((owner && !alive(owner)) || (!owner && age > 30000) || age > 2400000) { rmSync(LOCK, { recursive: true, force: true }); continue; }
      if (Date.now() - since > 5400000) { console.error('gave up waiting for another screenshot run'); process.exit(1); }
      if (!announced) { console.log('waiting for another screenshot run to finish'); announced = true; }
      await new Promise((r) => setTimeout(r, 1500));
    }
  }
  leaveQueue();
  process.on('exit', () => { try { if (Number(readFileSync(join(LOCK, 'pid'), 'utf8')) === process.pid) rmSync(LOCK, { recursive: true, force: true }); } catch {} });
}
console.log('began');
await serveSelf();
/* CHROME=<path> names another browser. Without Playwright's own build the Chrome of this computer is taken, with a fresh profile of its own like the other */
const BIN = process.env.CHROME || [`${homedir()}/Library/Caches/ms-playwright/chromium-1234/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ...['ProgramFiles', 'ProgramFiles(x86)', 'LOCALAPPDATA'].filter((k) => process.env[k]).map((k) => join(process.env[k], 'Google', 'Chrome', 'Application', 'chrome.exe'))].find((f) => existsSync(f));
if (!BIN) { console.error('no Chrome found: name one with CHROME=<path>'); process.exit(2); }
/* BACUCH_PROFILE=<folder>: the browser's profile is kept from run to run, and with it the shaders the driver has compiled: under Direct3D that is minutes of every first load. With BACUCH_PORT=<number> the page also
   keeps its address, so what it remembers itself (01-gl, REMEMBERING) is found again. Without them every run is a first visit */
const KEEP = process.env.BACUCH_PROFILE, profile = KEEP || join(tmpdir(), 'lh3-chrome-' + process.pid);
const args = ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--hide-scrollbars', '--mute-audio'];
if (!plan.softwareGL) args.push(...(process.platform === 'darwin' ? ['--use-angle=metal'] : []), '--enable-gpu', '--ignore-gpu-blocklist', '--enable-gpu-rasterization');
const chrome = spawn(BIN, args, { stdio: ['ignore', 'ignore', 'pipe'] });
/* Windows holds the files of a browser for a moment after it is gone: the profile is asked away again until it goes */
const kill = () => { try { chrome.kill('SIGKILL'); } catch {} if (!KEEP) try { rmSync(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); } catch {} };
/* stopped from outside, or its reader gone: never leave a browser behind, it holds gigabytes of the card's memory */
for (const q of ['SIGTERM', 'SIGINT', 'SIGHUP', 'SIGPIPE']) process.on(q, () => { kill(); process.exit(1); });
process.stdout.on('error', () => { kill(); process.exit(1); }); process.on('exit', kill);
const minutes = Math.min(38, plan.minutes || 8), watchdog = setTimeout(() => { console.error(`watchdog: run exceeded ${minutes} minutes`); kill(); process.exit(1); }, minutes * 60000);
const wsUrl = await new Promise((res, rej) => {
  let buf = '';
  chrome.stderr.on('data', (d) => { buf += d; const m = buf.match(/DevTools listening on (ws:\/\/\S+)/); if (m) res(m[1]); });
  setTimeout(() => rej(new Error('chrome did not start\n' + buf)), 20000);
});
const ws = new WebSocket(wsUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0;
const waiting = new Map(), events = [], line = { n: 0, bytes: 0, from: 0, to: 0, big: {} }, named = new Map();
const line_ = ({ method: m, params: p }) => {
  if (m === 'Network.requestWillBeSent') { named.set(p.requestId, p.request.url); if (!line.from) line.from = p.timestamp; }
  if (m === 'Network.loadingFinished') { const u = (named.get(p.requestId) || '').split('?')[0].split('/').pop().slice(0, 60); if (!(named.get(p.requestId) || '').startsWith('data:')) { line.n++; line.bytes += p.encodedDataLength; line.to = p.timestamp; line.big[u] = (line.big[u] || 0) + p.encodedDataLength; } }
};
ws.onmessage = (m) => {
  const d = JSON.parse(m.data);
  if (d.id && waiting.has(d.id)) { const [res, rej] = waiting.get(d.id); waiting.delete(d.id); d.error ? rej(new Error(d.error.message)) : res(d.result); }
  else if (d.method) { line_(d); events.push(d); }
};
const send = (method, params = {}, sessionId) => new Promise((res, rej) => { const i = ++id; waiting.set(i, [res, rej]); ws.send(JSON.stringify({ id: i, method, params, sessionId })); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
const S = (m, p) => send(m, p, sessionId);
await S('Runtime.enable'); await S('Page.enable'); await S('Log.enable'); await S('Network.enable');
for (const source of plan.init || []) await S('Page.addScriptToEvaluateOnNewDocument', { source });
await S('Page.bringToFront'); // otherwise the tab is throttled to about 1 fps
const evaluate = async (expression) => {
  const r = await S('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) return { error: r.exceptionDetails.exception?.description || r.exceptionDetails.text };
  return r.result.value;
};
const problems = () => events.splice(0).flatMap((e) => {
  if (e.method === 'Runtime.exceptionThrown') return ['EXCEPTION ' + (e.params.exceptionDetails.exception?.description || e.params.exceptionDetails.text)];
  if (e.method === 'Runtime.consoleAPICalled' && ['error', 'warning', 'assert', 'log'].includes(e.params.type)) return [`CONSOLE.${e.params.type} ` + e.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 1500)];
  if (e.method === 'Log.entryAdded' && ['error', 'warning'].includes(e.params.entry.level)) return [`LOG.${e.params.entry.level} ${e.params.entry.text.slice(0, 600)}`];
  if (e.method === 'Network.requestWillBeSent' && !/^(file|data|about|blob):|^http:\/\/localhost/.test(e.params.request.url)) return ['EXTERNAL REQUEST ' + e.params.request.url];
  return [];
});
let loaded = '';
const seen = new Map();
const report = (tag) => {
  for (const p of problems()) {
    const n = (seen.get(p) || 0) + 1;
    seen.set(p, n);
    if (n <= 2) console.log(`[${tag}]`, p);
  }
};
let shut = false;      /* a scene that did not open answers nothing: the rest of the plan is left */
for (const step of plan.steps) {
  if (shut) break;
  if (step.cdp) for (const [m, p] of step.cdp) { try { const v = await S(m, p || {}); if (step.say) console.log(step.say, JSON.stringify(v)); } catch (e) { console.log('cdp', m, e.message); } }
  if (step.viewport) {
    const [w, h, dpr] = step.viewport;
    await S('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dpr || 1, mobile: !!step.mobile });
    if (step.mobile) await S('Emulation.setTouchEmulationEnabled', { enabled: true });
  }
  if (step.reducedMotion !== undefined) await S('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: step.reducedMotion ? 'reduce' : 'no-preference' }] });
  if (step.url !== undefined) {
    await S('Page.navigate', { url: PAGE + step.url });
    let ok = false;
    await sleep(300);
    for (let i = 0; i < 1600; i++) { if (await evaluate('!!((window.__lh3 || window.__sk || {}).ready)')) { ok = true; break; } if (i % 8 === 7 && /^Could not open/.test(await evaluate('document.getElementById("loaderText")?.textContent') || '')) break; await sleep(150); }
    loaded = step.url;
    if (!ok) { shut = true; console.log('NOT READY', step.url, await evaluate('document.getElementById("loaderText")?.textContent')); }
    await sleep(600);
  }
  if (step.mouse) for (const m of step.mouse) { await S('Input.dispatchMouseEvent', m); await sleep(30); }
  if (step.key) for (const k of step.key) { await S('Input.dispatchKeyEvent', k); await sleep(k.hold || 40); }
  if (step.wait) await sleep(step.wait);
  if (step.eval) { const v = await evaluate(step.eval); console.log(step.label || 'eval', JSON.stringify(v)); }
  if (step.shot) {
    const r = await Promise.race([S('Page.captureScreenshot', { format: 'png' }), sleep(20000).then(() => null)]);
    if (r) { writeFileSync(join(OUT, step.shot + '.png'), Buffer.from(r.data, 'base64')); console.log('shot', join(OUT, step.shot + '.png')); }
    else console.log('shot timed out', step.shot);
  }
  if (step.bytes) { console.log(step.bytes, JSON.stringify({ n: line.n, bytes: Math.round(line.bytes), s: +(line.to - line.from).toFixed(2), big: line.big })); line.n = line.bytes = line.from = line.to = 0; line.big = {}; }
  report(step.shot || step.label || loaded);
}
for (const [p, n] of seen) if (n > 2) console.log(`(repeated ${n} times) ${p.slice(0, 200)}`);
clearTimeout(watchdog);
if (KEEP) { send('Browser.close').catch(() => {}); await Promise.race([new Promise((r) => chrome.on('exit', r)), sleep(15000)]); }      /* asked to go, it writes down what it has compiled; killed, it does not */
ws.close();
kill();
process.exit(0);
