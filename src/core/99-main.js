/* Boot, the scene modules, the frame loop and the test hooks. The pictures are drawn by the WebGPU
   engine (src/gpu).
   URL: ?shot=1..6  ?hour=evening|morning|noon  ?tex=512|1024  ?scale=  ?hud=0  ?pause=1 */
(() => {
  'use strict';
  const SK = window.SK;
  const $ = (id) => document.getElementById(id);

  const boot = async () => {
    const params = new URLSearchParams(location.search);
    const num = (k, d) => (params.has(k) && Number.isFinite(Number(params.get(k))) ? Number(params.get(k)) : d);
    const errors = [], timings = {}; timings.before = Math.round(performance.now());
    const text = $('loaderText'), bar = $('loaderBar');
    const pause = () => new Promise((r) => setTimeout(r, 0));
    const progress = async (label, k) => { text.textContent = label; bar.style.transform = `scaleX(${k})`; await pause(); };
    const timed = async (name, fn) => { const t0 = performance.now(); const v = await fn(); timings[name] = Math.round(performance.now() - t0); return v; };

    /* THE BIG FILES ARE ASKED FOR AT ONCE: four at a time, beside everything else, and whoever asks for one of them later is handed what has come. ?early=0 leaves it out */
    const early = new Map(), plainFetch = window.fetch.bind(window), href = (u) => new URL(u, location.href).href;
    if (params.get('early') !== '0') {
      const wanted = [SK.treesUrl || 'assets/trees_hero4.bin', 'assets/scans.bin', 'assets/floor.bin', 'assets/stones.bin', 'assets/rocks_scanned.bin', 'assets/flora.bin', 'assets/hory2.bin'].map(href);
      const next = () => { const u = wanted.shift(); if (!u) return; const p = plainFetch(u).then((r) => (r.ok ? r.blob().then((b) => new Response(b, { status: r.status, statusText: r.statusText, headers: r.headers })) : r)); early.set(u, p); p.then(next, next); };
      for (let i = 0; i < 4; i++) next();
      window.fetch = (input, init) => { if (typeof input === 'string' && init === undefined && !/^(data|blob):/.test(input)) { const u = href(input), had = early.get(u); if (had) { early.delete(u); return had; } const i = wanted.indexOf(u); if (i >= 0) wanted.splice(i, 1); } return plainFetch(input, init); };
    }
    await progress('Lighting the forge', 0.03);
    const canvas = $('view');
    const G = SK.gpu;
    const engine = await timed('engine', () => SK.createRenderer(canvas));
    const device = G.device;
    await progress('Painting timber, thatch and leaves', 0.08);
    const textures = await timed('textures', () => SK.createTextures(num('tex', SK.PROFILE.tex), (k) => { bar.style.transform = `scaleX(${0.08 + k * 0.52})`; }));
    engine.setTextures(textures);
    await timed('scans', () => SK.loadScans());

    /* THE LIGHT OF THE DAY (?svetlo=). dynamicke: the clock goes and the sun with it. zapecene: three fixed hours. ?cas=21.5 sets the clock, ?den=96 says how many minutes a whole day takes (0: the clock
       stands); ?hour=day stands at that hour. For photographs (?pause=1) it stands too */
    const daylight = SK.daylight = (params.get('svetlo') || 'dynamicke') !== 'zapecene', timeOf = (h) => (SK.HOUR_TIME[h] !== undefined ? SK.HOUR_TIME[h] : isNaN(parseFloat(h)) ? 15.23 : parseFloat(h));
    let hour = params.get('hour') || 'day', clock = daylight ? num('cas', timeOf(hour)) : 0, dayLong = num('den', params.has('hour') || params.get('pause') === '1' ? 0 : 96);
    if (daylight) SK.dayTime = clock;
    let sky = daylight ? SK.skyAt(clock) : SK.skyState(hour);
    await progress('Raising the sky', 0.62);
    await timed('sky', async () => { await engine.sky.load(sky); engine.sky.paint(sky); });

    const ctx = { engine, gl: engine.gl, land: SK.land, layout: SK.LAYOUT, colliders: SK.colliders, lights: engine.lighting, params, errors, occluders: [] };
    const skip = (params.get('skip') || '').split(',');   /* ?skip=trees,plants leaves modules out, for quick looks at one thing */
    const modules = SK.modules.filter((m) => !skip.includes(m.name)).sort((a, b) => (a.order || 0) - (b.order || 0));
    for (let i = 0; i < modules.length; i++) {
      const m = modules[i];
      await progress(`Building ${m.label || m.name}`, 0.64 + 0.32 * (i / modules.length));
      try { if (m.build) await timed(m.name, () => m.build(ctx)); G.flush(); } catch (err) { m.failed = true; errors.push(`${m.name}: ${err && err.stack ? err.stack.split('\n').slice(0, 4).join(' | ') : err}`); console.error(`Module "${m.name}" failed`, err); }
    }

    await progress('Letting the light in', 0.97);
    if (SK.fetchPictures) await timed('tree pictures', SK.fetchPictures);
    try { await timed('world light', () => engine.world.build(ctx)); } catch (err) { errors.push('world light: ' + (err && err.message || err)); console.error(err); }
    /* the forest module lays the last wear on the ground and sends the maps off; should it be missing or fail, it is done here */
    if (SK.GROUND && SK.GROUND.finish && !SK.GROUND.finished) try { SK.GROUND.finish(); } catch (err) { errors.push('ground: ' + (err && err.message || err)); console.error(err); }
    await timed('pipelines', () => G.ready());
    timings.built = Math.round(performance.now());

    const camera = SK.createCamera(canvas);
    const caption = $('shotName');
    camera.onShot = (s) => { if (camera.mode === 'shot') caption.textContent = s.name; document.querySelectorAll('#shots button').forEach((b, i) => b.setAttribute('aria-pressed', String(i === camera.shot && camera.mode === 'shot'))); };

    /* ---------- sizing ---------- */
    /* every point of the screen is drawn. ?scale= draws fewer (the canvas is then drawn smaller and stretched by the browser) */
    let sized = [0, 0], density = 0;
    const resize = () => {
      const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight), dpr = Math.min(window.devicePixelRatio || 1, 2);
      const fit = Math.min(1, Math.sqrt(Math.min(SK.PROFILE.out, SK.PROFILE.px) / (w * h * dpr * dpr))) * (params.has('scale') ? num('scale', 1) : 1);
      canvas.width = Math.max(2, Math.round(w * dpr * fit)); canvas.height = Math.max(2, Math.round(h * dpr * fit));
      if (SK.PROFILE.phone) document.body.classList.add('bare');
      density = window.devicePixelRatio || 1;
      engine.resize(canvas.width, canvas.height);
      sized = [w, h];
    };
    resize();

    let t = num('t', 4), snap = true, force = true, held = params.get('pause') === '1';
    const nav = $('shots');
    SK.SHOTS.forEach((s, i) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = String(i + 1); b.title = s.name; b.setAttribute('aria-label', s.name); b.addEventListener('click', () => { camera.setShot(i); b.blur(); }); nav.appendChild(b); });
    const setClock = async (t_) => { clock = ((t_ % 24) + 24) % 24; SK.dayTime = clock; const next = SK.skyAt(clock); await engine.sky.load(next); sky = next; engine.sky.paint(sky); snap = true; force = true; $('hourName').textContent = sky.label; };
    /* the clock goes: colours and the sun's height change with every picture */
    let photosFor = '';
    const tick = (dt) => {
      if (!daylight) return;
      if (dayLong > 0 && !held) { SK.weather.step(dt, dt * 24 / (dayLong * 60), clock); clock = (clock + dt * 24 / (dayLong * 60)) % 24; }
      SK.dayTime = clock;
      if (sky.time !== clock || SK.weather.now.cloud !== sky.over) {
        sky = SK.skyAt(clock);
        const names = (sky.photos || []).map((q) => q.name).join();
        if (names !== photosFor) { photosFor = names; engine.sky.load(sky); }
        $('hourName').textContent = sky.label;
      }
      sky.gain = sky.gainWorld = sky.gainNear = 1;
    };
    const setHour = async (name) => { if (daylight) { hour = name; return setClock(timeOf(name)); } hour = name; const next = SK.skyState(name); await engine.sky.load(next); if (hour !== name) return; sky = next; engine.sky.paint(sky); snap = true; force = true; $('hourName').textContent = sky.label; };
    const nextHour = () => { if (daylight) return setClock([5.8, 7.2, 12, 15.23, 17.35, 18.7, 22].find((v) => v > clock + 0.2) || 5.8); const names = Object.keys(SK.HOURS); setHour(names[(names.indexOf(hour) + 1) % names.length]); };
    $('hourButton').addEventListener('click', (e) => { nextHour(); e.currentTarget.blur(); });
    $('viewsButton').addEventListener('click', (e) => { const on = nav.classList.toggle('on'); e.currentTarget.setAttribute('aria-expanded', String(on)); e.currentTarget.blur(); });
    $('bareButton').addEventListener('click', (e) => { document.body.classList.add('bare'); e.currentTarget.blur(); });
    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyT') nextHour();
      if (e.code === 'KeyP') prof(!engine.prof.on);
      if (e.code === 'KeyH') document.body.classList.toggle('bare');
    });
    if (params.get('hud') === '0') document.body.classList.add('bare');
    /* it opens where one stands on the path, not on a view from outside */
    camera.setShot(num('shot', 1) - 1);
    $('hourName').textContent = sky.label;

    SK.clock = { get time() { return clock; }, set: setClock, get day() { return dayLong; }, set day(v) { dayLong = v; } }; ctx.camera = camera; ctx.hourName = () => hour;
    const journey = SK.createJourney(ctx, camera); SK.createPanel(ctx, camera, params); SK.createMenu(ctx, camera, params, { resize, map: () => journey.toggle(true) });
    /* the air: mist lies on the low ground round about; in a wood the light stands in shafts */
    const air = { x: 1e9, z: 1e9, base: 0, wood: 0, want: [0, 0], roof: 0, roofWant: 0, askedAt: [1e9, 1e9] }, ROUND_ABOUT = [0, 14, 40], OVERHEAD = [1, 7, 12];
    const breathe = (dt) => {
      const p = camera.pos;
      if (Math.hypot(p[0] - air.x, p[2] - air.z) > 4) {
        const jump = Math.hypot(p[0] - air.x, p[2] - air.z) > 30; air.x = p[0]; air.z = p[2];
        let low = 1e9, wood = 0; for (let a = 0; a < 8; a++) for (const R of ROUND_ABOUT) { const x = p[0] + Math.cos(a * 0.785) * R, z = p[2] + Math.sin(a * 0.785) * R; low = Math.min(low, ctx.land.height(x, z)); wood += ctx.land.forest(x, z).k > 0.14 ? 1 / 24 : 0; }
        air.want[0] = low; air.want[1] = wood; if (jump) { air.base = low; air.wood = wood; }
      }
      /* The eye answers to the roof over one's own head, not to a wood forty steps away: from the field the wood is dark, a few steps in it opens */
      if (Math.hypot(p[0] - air.askedAt[0], p[2] - air.askedAt[1]) > 0.5) { let n = 0; for (let a = 0; a < 8; a++) for (const R of OVERHEAD) n += ctx.land.forest(p[0] + Math.cos(a * 0.785) * R, p[2] + Math.sin(a * 0.785) * R).k > 0.14 ? 1 / 24 : 0; air.roofWant = n; air.askedAt[0] = p[0]; air.askedAt[1] = p[2]; }
      air.roof += (air.roofWant - air.roof) * (snap ? 1 : 1 - Math.exp(-dt * (air.roofWant > air.roof ? 0.75 : 1.6)));
      const k = 1 - Math.exp(-dt * 0.7); air.base += (air.want[0] - air.base) * k; air.wood += (air.want[1] - air.wood) * k;
    };
    /* the walker, as often as the screen is drawn */
    const walk = (dt) => { breathe(dt); camera.update(dt); camera.matrices(canvas.width / canvas.height); if (!held) journey.update(dt); };

    /* one picture of the valley, drawn for where the eye stands now */
    const eyeAt = [0, 0, 0], viewAt = new Float32Array(16), seen = { view: new Float32Array(16), proj: new Float32Array(16), camPos: [0, 0, 0] }, WIND = [0.55, 0.23, 0.7], put3 = (to, a) => { to[0] = a[0]; to[1] = a[1]; to[2] = a[2]; return to; };
    const picture = (dt) => {
      tick(dt);
      ctx.sunDir = sky.sunDir; ctx.fresh = force; SK.eye = put3(eyeAt, camera.pos); viewAt.set(camera.viewProj); SK.viewNow = viewAt;
      for (const m of modules) {
        if (m.failed || !m.update) continue;
        try { m.update(ctx, t, dt); } catch (err) { m.failed = true; errors.push(`${m.name}: ${err.message}`); console.error(err); }
      }
      const under = 1 - SK.smooth(12, 30, camera.pos[1] - ctx.land.height(camera.pos[0], camera.pos[2]));      /* the eye opens under the crowns, not high over them */
      seen.view.set(camera.view); seen.proj.set(camera.proj); put3(seen.camPos, camera.renderPos);
      const indoor = SK.indoor ? SK.indoor.k : 0;
      engine.render({
        view: seen.view, proj: seen.proj, camPos: seen.camPos, time: t % 3600, dt, sky, wind: WIND,
        beams: num('beams', 2.4) * SK.smooth(0.3, 0.85, air.wood),
        mist: (daylight ? sky.mist : hour === 'morning' ? 0.012 : hour === 'evening' ? 0.0026 : 0) + SK.smooth(0.12, 0.7, air.wood) * 0.0003,
        mistBase: air.base + (daylight ? sky.mistUp : hour === 'morning' ? 2.5 : 4) + air.wood * 4,
        bloom: SK.mix(0.09 + 0.025 * under * SK.smooth(0.25, 0.8, air.wood), 0.24, indoor),
        /* one camera for wood and field: under trees it is darker because it is, and the eye opens a little, slowly */
        exposure: SK.mix(sky.exposure, 0.74, indoor) * (1 + 0.28 * SK.smooth(0.12, 0.7, air.wood) * (1 - indoor)) /* under the trees the eye opens */ * (1 + (0.30 + 0.35 * under) * SK.smooth(0.0, 1.0, air.roof)) * (1 + 0.8 * (sky.stars || 0) * air.roof * (1 - indoor)),
        snapExposure: snap,
      });
      snap = false; force = false;
    };
    /* ---------- what each pass costs the card, on the screen (P) ---------- */
    let sheet = null, sheetAt = 0; const turns = [];
    const prof = (on) => { engine.prof.set(on); if (on && engine.prof.can && !sheet) { sheet = document.createElement('pre'); sheet.id = 'prof'; $('stage').appendChild(sheet); } if (sheet) sheet.hidden = !engine.prof.on; return engine.prof.on; };
    const tell = (now) => { turns.push(now); while (turns[0] < now - 2000) turns.shift(); if (!engine.prof.on || now - sheetAt < 1000) return; sheetAt = now; const q = engine.prof.table(); engine.prof.clear(); if (q.pictures) sheet.textContent = `${(turns.length / 2).toFixed(0)} pictures/s\ncard: ${q.sum} ms a picture\n` + Object.entries(q.ms).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k.padEnd(12)} ${v}`).join('\n'); };
    const frame = (dt) => { walk(dt); picture(dt); };

    /* ---------- rest: where nothing changes, nothing is drawn ---------- */
    const asleep = new Set(); let stale = false, drawnAt = 0;
    SK.rest = (why, on = true) => { if (on) asleep.add(why); else asleep.delete(why); SK.paused = asleep.size > 0; return [...asleep]; };
    SK.rest.again = () => { stale = true; }; SK.rest.drawn = () => drawnAt;
    /* ---------- the loop ---------- */
    const least = num('fps', 0) > 0 ? 1000 / num('fps', 0) - 1.5 : 0;
    /* the card is never given more than two pictures at once, so the rest of the machine stays quick; a window not in use draws a few a second.  ?rest=0: neither */
    const sharing = params.get('rest') !== '0';
    let inFlight = 0, cardMs = 0;
    const sent = () => { inFlight++; const t0 = performance.now(); device.queue.onSubmittedWorkDone().then(() => { inFlight--; cardMs = performance.now() - t0; }); };
    SK.card = () => ({ ms: Math.round(cardMs), sharing });
    let last = performance.now(), gap = 33;
    const loop = (now) => {
      requestAnimationFrame(loop);
      const elapsed = now - last;
      if (held || elapsed < least || G.lost) return;
      if (inFlight >= 2) return;
      if (sharing && !SK.paused && elapsed < 125 && !document.hasFocus()) return;
      if (SK.paused) { last = now; if (window.innerWidth !== sized[0] || window.innerHeight !== sized[1] || (window.devicePixelRatio || 1) !== density) { resize(); stale = true; } if (!stale) return; stale = false; snap = true; drawnAt++; frame(1 / 60); return; }
      last = now; drawnAt++;
      if (window.innerWidth !== sized[0] || window.innerHeight !== sized[1] || (window.devicePixelRatio || 1) !== density) resize();
      const dt = Math.min(0.1, elapsed / 1000);
      t += dt;
      frame(dt); sent(); tell(now); if (SK.countTurn) SK.countTurn(elapsed);
      if (elapsed < 400) gap += (elapsed - gap) * 0.08;
    };

    await progress('Opening the gates', 0.99);
    for (let i = 0; i < 3; i++) { const t0 = performance.now(); frame(1 / 60); await device.queue.onSubmittedWorkDone(); await G.ready(); timings['frame' + (i + 1)] = Math.round(performance.now() - t0); await pause(); }
    early.clear();
    if (params.has('prof')) prof(true);
    $('loader').classList.add('done');
    requestAnimationFrame(loop);

    const done = () => device.queue.onSubmittedWorkDone();
    window.__sk = {
      ready: true, ctx, engine, camera, errors, timings, journey,
      async advance(n) { for (let i = 0; i < (n || 1); i++) { if (!SK.STILL) t += 1 / 60; frame(1 / 60); if (i & 1) await done(); } await done(); return true; },
      hold(on) { held = on !== false; },
      /* a composed view by number (1..), optionally at another hour; draws until settled */
      async shot(i, h) { held = true; if (h && h !== hour) await setHour(h); camera.setShot(i - 1); snap = true; force = true; await this.advance(1); await this.advance(20); return camera.shot + 1; },
      /* any view: absolute positions; a null y means standing height */
      async view(pos, target, fov, h) {
        held = true;
        if (h && h !== hour) await setHour(h);
        const fix = (p) => [p[0], p[1] === null ? SK.land.height(p[0], p[2]) + 1.7 : p[1], p[2]];
        camera.look(fix(pos), fix(target), fov); snap = true; force = true; await this.advance(1); await this.advance(20);
        return true;
      },
      resume() { held = false; }, clock(v) { return v === undefined ? clock : setClock(v); }, time(v) { if (v !== undefined) t = v; return t; },
      flag(n, on) { const r = SK.flag(n, on); snap = true; force = true; return r; }, flags: () => SK.FLAG_NAMES,
      /* n pictures with every pass clocked by the card */
      async prof(n) { held = true; engine.prof.set(true); for (let i = 0; i < 3; i++) { t += 1 / 60; frame(1 / 60); await done(); } engine.prof.clear(); for (let i = 0; i < (n || 10); i++) { t += 1 / 60; frame(1 / 60); await done(); } await new Promise((r) => setTimeout(r, 100)); const q = engine.prof.table(); engine.prof.set(false); return q; },
      turn(dt) { t += dt || 1 / 60; frame(dt || 1 / 60); return true; },
      stats() { return { frameMs: +gap.toFixed(2), draws: engine.stats.drawCalls, triangles: Math.round(engine.stats.triangles), shadowTriangles: Math.round(engine.stats.shadowTriangles), objects: engine.stats.objects, render: engine.size, hour, timings }; },
      async bench(n) { held = true; await done(); const t0 = performance.now(); for (let i = 0; i < n; i++) { t += 1 / 60; frame(1 / 60); await done(); } return { msPerFrame: +((performance.now() - t0) / n).toFixed(2) }; },
    };
  };

  boot().catch((err) => {
    console.error(err);
    window.__sk = { ready: false, errors: [String((err && err.stack) || err)] };
    const t = $('loaderText');
    if (t) t.textContent = 'Could not open the scene: ' + err.message;
  });
})();
