/* Boot, the scene modules, the frame loop and the test hooks.
   URL: ?shot=1..6  ?hour=evening|morning|noon  ?tex=512|1024  ?scale=  ?msaa=  ?hud=0  ?pause=1 */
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

    /* THE BIG FILES ARE ASKED FOR AT ONCE. Each was asked for only when its module's turn came, one after the other: the trees (150 MB) half a minute in. Now the seven largest are fetched from the first moment,
       four at a time, beside everything else, and whoever asks for one of them later is handed what has come. Only a plain fetch(url) of exactly these is answered so; all else goes its usual way.   ?early=0: as it was */
    const early = new Map(), plainFetch = window.fetch.bind(window), href = (u) => new URL(u, location.href).href;
    if (params.get('early') !== '0') {
      const wanted = [SK.treesUrl || 'assets/trees_hero4.bin', 'assets/scans.bin', 'assets/floor.bin', 'assets/stones.bin', 'assets/rocks_scanned.bin', 'assets/flora.bin', 'assets/hory2.bin'].map(href);
      const next = () => { const u = wanted.shift(); if (!u) return; const p = plainFetch(u).then((r) => (r.ok ? r.blob().then((b) => new Response(b, { status: r.status, statusText: r.statusText, headers: r.headers })) : r)); early.set(u, p); p.then(next, next); };
      for (let i = 0; i < 4; i++) next();
      window.fetch = (input, init) => { if (typeof input === 'string' && init === undefined && !/^(data|blob):/.test(input)) { const u = href(input), had = early.get(u); if (had) { early.delete(u); return had; } const i = wanted.indexOf(u); if (i >= 0) wanted.splice(i, 1); } return plainFetch(input, init); };
    }
    await progress('Lighting the forge', 0.03);
    const canvas = $('view');
    const gl = SK.glx.context(canvas);
    if (!gl) throw new Error('This scene needs WebGL 2 with floating point render targets.');
    timings.recalled = await SK.Program.recall(gl);      /* the shader texts of the last visit go to the driver before anything else (01-gl) */
    SK.pack.ready(gl);
    const engine = await timed('shaders', () => SK.createRenderer(gl, canvas));
    await progress('Painting timber, thatch and leaves', 0.08);
    const textures = await timed('textures', () => SK.createTextures(gl, num('tex', SK.PROFILE.tex), (k) => { bar.style.transform = `scaleX(${0.08 + k * 0.52})`; }));
    engine.setTextures(textures);
    await timed('scans', () => SK.loadScans(gl));

    /* THE LIGHT OF THE DAY (?svetlo=). dynamicke: the clock goes and the sun with it. zapecene: the three fixed hours, as it was until 17 December. ?cas=21.5 sets the clock, ?den=96 says how many minutes a whole day takes (0: the clock
       stands); ?hour=day stands at that hour. For photographs (?pause=1) it stands too */
    const daylight = SK.daylight = (params.get('svetlo') || 'dynamicke') !== 'zapecene', timeOf = (h) => (SK.HOUR_TIME[h] !== undefined ? SK.HOUR_TIME[h] : isNaN(parseFloat(h)) ? 15.23 : parseFloat(h));
    let hour = params.get('hour') || 'day', clock = daylight ? num('cas', timeOf(hour)) : 0, dayLong = num('den', params.has('hour') || params.get('pause') === '1' ? 0 : 96), moving = null, castLevel = 1, cubeLevel = 1; if (daylight) { SK.dayTime = clock; SK.weather.set(params.get('pocasie') || 'auto', true); }
    let sky = daylight ? SK.skyAt(clock) : SK.skyState(hour); if (daylight) castLevel = cubeLevel = sky.level;
    await progress('Raising the sky', 0.62);
    const light = await timed('lightKernel', () => SK.createLightKernel());
    const noise = await timed('cloudNoise', () => light.noise(96));
    await engine.sky.load(sky); await timed('sky', () => { engine.sky.setNoise(noise, 96); engine.sky.paint(sky); });

    /* occluders: modules that draw with their own shaders may add { vertices, indices, instances }
       (32-byte vertices) here so they still darken and bounce light */
    const ctx = { gl, engine, land: SK.land, layout: SK.LAYOUT, colliders: SK.colliders, lights: engine.lighting, params, errors, occluders: [] };
    const skip = (params.get('skip') || '').split(',');   /* ?skip=trees,plants leaves modules out, for quick looks at one thing */
    const modules = SK.modules.filter((m) => !skip.includes(m.name)).sort((a, b) => (a.order || 0) - (b.order || 0));
    for (let i = 0; i < modules.length; i++) {
      const m = modules[i];
      await progress(`Building ${m.label || m.name}`, 0.64 + 0.34 * (i / modules.length));
      try { if (m.build) await timed(m.name, () => m.build(ctx)); } catch (err) { m.failed = true; errors.push(`${m.name}: ${err && err.stack ? err.stack.split('\n').slice(0, 3).join(' | ') : err}`); console.error(`Module "${m.name}" failed`, err); }
    }

    await progress('Letting the light in', 0.97);
    if (SK.fetchPictures) await timed('tree pictures', SK.fetchPictures); timings.packed = SK.pack.done(gl);
    try { if (engine.early) engine.early(); } catch (err) { errors.push('early: ' + (err && err.message || err)); console.error(err); }
    await timed('shaders', async () => { for (const e of await SK.Program.settle(gl)) errors.push(String(e.message || e)); });
    try { await timed('world light: what stands where', () => engine.world.build(ctx, (x, z, size, F) => engine.roofs(x, z, size, F))); await timed('nooks', () => engine.nooks.build((...a) => engine.roofs(...a), SK.land.height, SK.models.list)); await timed('world light', () => { engine.world.cast(sky, engine.sky.cube, sky.skyK); engine.nooks.cast(sky, engine.sky.cube, sky.skyK); engine.finish(); }); } catch (err) { errors.push('world light: ' + (err && err.stack || err)); console.error(err); }
    timings.warmed = await timed('warming', () => SK.Program.warmed());      /* Direct3D only: see 01-gl */
    timings.built = Math.round(performance.now());
    if (params.has('slow')) { engine.finish(); timings.uploaded = Math.round(performance.now()); }

    const camera = SK.createCamera(canvas);
    const caption = $('shotName');
    camera.onShot = (s) => { if (camera.mode === 'shot') caption.textContent = s.name; document.querySelectorAll('#shots button').forEach((b, i) => b.setAttribute('aria-pressed', String(i === camera.shot && camera.mode === 'shot'))); };

    /* ---------- sizing ---------- */
    /* Every picture is built up at the screen's own full size out of many smaller ones, each drawn a
       part of a pixel aside (a temporal upscaler, as in Unreal and CryEngine). How many points of it
       are drawn anew each frame: on Ultra all of them, always. Medium and the phone draw fewer where the machine cannot keep up (suit, below), and pay for it on the move: with fewer points than the screen has, the temporal pass
       gathers many pictures into one whether the eye moves or not. Ultra was given such steps on 18 December and they were taken away again the same day: walking, the picture smeared */
    const aa = 'temporal'; if (params.has('aa')) SK.AA = params.get('aa');
    let sized = [0, 0], density = 0;
    const resize = () => {
      const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight), dpr = Math.min(window.devicePixelRatio || 1, 2) * Math.min(1, Math.sqrt(SK.PROFILE.out / (w * h * Math.min(window.devicePixelRatio || 1, 2) ** 2)));
      canvas.width = Math.round(w * Math.min(dpr, 2)); if (SK.PROFILE.phone) document.body.classList.add('bare'); canvas.height = Math.round(h * Math.min(dpr, 2));
      density = window.devicePixelRatio || 1;
      /* every point of the screen is drawn: never fewer. ?scale= draws fewer and lets the temporal pass build the screen out of them (keen() in 09),
         with the sharpening raised in the same measure. Measured on the M1 Pro at 3024x1800 (tools/look/vykon.py, 2026-12-15): ?scale=0.85 gives
         114 -> 94 ms in the wood and 109 -> 89 ms in the village, a little softer at rest (sharpness 0.91-0.98 of full); it is not the default */
      const all = canvas.width * canvas.height, scale = params.has('scale') ? num('scale', 1) * (canvas.width > w ? w / canvas.width : 1) : SK.PROFILE.part || Math.min(1, Math.sqrt(SK.PROFILE.px / all));
      engine.resize(Math.max(2, Math.round(canvas.width * scale)), Math.max(2, Math.round(canvas.height * scale)));
      sized = [w, h];
    };
    resize();

    SK.SHOW = Math.max(0, ['', 'direct', 'ambient', 'ao', 'shadow', 'stops', 'sunlit', 'shaded', 'seen', 'nook', 'penumbra', 'canopy', 'glow'].indexOf(params.get('show') || ''));
    SK.TAAVIEW = num('taa', 0);      /* ?taa=1 motion, 2 depth, 3 what became of the past, 4 past against now: what the temporal pass sees (09-post) */
    SK.CHECK = num('check', 0);      /* ?check=1 red where a part of the light is missing; 2 which map answered for the sun; 3 how much sun; a click names the thing */
    let t = num('t', 4), snap = true, force = true, held = params.get('pause') === '1';
    const nav = $('shots');
    SK.SHOTS.forEach((s, i) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = String(i + 1); b.title = s.name; b.setAttribute('aria-label', s.name); b.addEventListener('click', () => { camera.setShot(i); b.blur(); }); nav.appendChild(b); });
    const setClock = async (t_) => { clock = ((t_ % 24) + 24) % 24; SK.dayTime = clock; moving = null; const next = SK.skyAt(clock); await engine.sky.load(next); sky = next; engine.sky.paint(sky); engine.world.cast(sky, engine.sky.cube, sky.skyK); engine.nooks.cast(sky, engine.sky.cube, sky.skyK); castLevel = cubeLevel = engine.world.nearLevel = sky.level; snap = true; force = true; $('hourName').textContent = sky.label; };
    /* The clock goes. Colours and the height of the sun change with every picture; what has to be worked out anew (the sky, the light thrown about in the village and the valley, the shade of far trees) is done again and again a little at a time, and until it is
       there, what is there is brought up to now by one number (sky.level) */
    let photosFor = -1;
    function* round() { const s = sky; stage = 'sky'; yield* engine.sky.painting(s, 3, true); stage = 'world'; engine.sky.swap(); cubeLevel = s.level; up_ = s.upNow; upLevel = s.level;
      let nets = 0; const w = engine.world.casting(s, () => engine.sky.cube, s.skyK, true, 2); for (;;) { const r = w.next(); if (r.done) break; if (r.value === 'net') castLevel = Math.exp(Math.log(castLevel) + (Math.log(s.level) - Math.log(castLevel)) / (3 - nets++)); yield; }
      castLevel = s.level; stage = 'nooks'; yield* engine.nooks.casting(s, () => engine.sky.cube, s.skyK, 10); stage = 'crest'; yield* engine.lighting.crestSteps(s.sunDir); }
    let odd = 0, stage = '', up_ = null, upLevel = 1;
    const tick_ = (dt) => {
      if (!daylight) return; if (dayLong > 0 && !held) SK.weather.step(dt, dt * 24 / (dayLong * 60), clock); if (dayLong > 0 && !held) clock = (clock + dt * 24 / (dayLong * 60)) % 24; SK.dayTime = clock; const was = sky; if (was.time !== clock || SK.weather.now.cloud !== was.over) { sky = SK.skyAt(clock); sky.up = up_ ? () => up_.map((v) => v * sky.level / upLevel) : was.up; if (!up_ && was.up) { const u = was.up(), l = was.level; up_ = u; upLevel = l; } const h = Math.floor(clock * 12); if (h !== photosFor) { photosFor = h; $('hourName').textContent = sky.label; const soon = SK.skyAt(clock + 0.35), names = [...sky.photos, ...soon.photos].map((q) => q.name); engine.sky.spare(names); engine.sky.load(soon, true); } }
      sky.gain = sky.level / cubeLevel; sky.gainWorld = sky.level / castLevel; sky.gainNear = sky.level / (engine.world.nearLevel || castLevel);
      if (dayLong > 0 && !held && (odd = (odd + 1) % (dayLong < 30 ? 1 : 2 * SK.PROFILE.every), odd === 0)) { if (!moving) moving = round(); if (SK.STEPLOG) { SK.STEPLOG.stage = stage; if (!SK.STEPLOG.skip && moving.next().done) moving = null; } else if (moving.next().done) moving = null; }
    };
    const setHour = async (name) => { if (daylight) { hour = name; return setClock(timeOf(name)); } hour = name; const next = SK.skyState(name); await engine.sky.load(next); if (hour !== name) return; sky = next; engine.sky.paint(sky); engine.world.cast(sky, engine.sky.cube, sky.skyK); engine.nooks.cast(sky, engine.sky.cube, sky.skyK); snap = true; force = true; $('hourName').textContent = sky.label; };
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
    const air = { x: 1e9, z: 1e9, base: 0, wood: 0, want: [0, 0], roof: 0, roofAt: null, roofWant: 0, askedAt: [1e9, 1e9] }, ROUND_ABOUT = [0, 14, 40], OVERHEAD = [1, 7, 12];
    const breathe = (dt) => {
      const p = camera.pos;
      if (Math.hypot(p[0] - air.x, p[2] - air.z) > 4) {
        const jump = Math.hypot(p[0] - air.x, p[2] - air.z) > 30; air.x = p[0]; air.z = p[2];
        let low = 1e9, wood = 0; for (let a = 0; a < 8; a++) for (const R of ROUND_ABOUT) { const x = p[0] + Math.cos(a * 0.785) * R, z = p[2] + Math.sin(a * 0.785) * R; low = Math.min(low, ctx.land.height(x, z)); wood += ctx.land.forest(x, z).k > 0.14 ? 1 / 24 : 0; }
        air.want[0] = low; air.want[1] = wood; if (jump) { air.base = low; air.wood = wood; }
      }
      /* The eye answers to the roof over one's own head, not to a wood forty steps away: so from the field the wood is dark, a few steps in it opens, and whoever walks out is dazzled for a moment */
      /* the 24 looks at the wood overhead cost a millisecond: asked again only once the walker has gone half a metre, standing still they answer the same */
      { if (Math.hypot(p[0] - air.askedAt[0], p[2] - air.askedAt[1]) > 0.5) { let n = 0; for (let a = 0; a < 8; a++) for (const R of OVERHEAD) n += ctx.land.forest(p[0] + Math.cos(a * 0.785) * R, p[2] + Math.sin(a * 0.785) * R).k > 0.14 ? 1 / 24 : 0; air.roofWant = n; air.askedAt[0] = p[0]; air.askedAt[1] = p[2]; } const r = air.roofWant; air.roof = air.roof + (r - air.roof) * (1 - Math.exp(-dt * (r > air.roof ? 0.75 : 2.4))); if (!(air.roofAt && Math.hypot(p[0] - air.roofAt[0], p[2] - air.roofAt[1]) < 30)) air.roof = r; if (!air.roofAt) air.roofAt = [0, 0]; air.roofAt[0] = p[0]; air.roofAt[1] = p[2]; }
      const k = 1 - Math.exp(-dt * 0.7); air.base += (air.want[0] - air.base) * k; air.wood += (air.want[1] - air.wood) * k;
    };
    /* the walker, as often as the screen is drawn */
    const walk = (dt) => { breathe(dt); camera.update(dt); camera.matrices(canvas.width / canvas.height); if (!held) journey.update(dt); };
    /* one picture of the valley, as pieces of work. It is drawn for where the eye stood at its start, so that is written down: into the same few arrays every time, which stay as they are until the next picture begins */
    const eyeAt = [0, 0, 0], viewAt = new Float32Array(16), seen = { viewProj: new Float32Array(16), view: new Float32Array(16), proj: new Float32Array(16), camPos: [0, 0, 0] }, WIND = [0.55, 0.23, 0.7], put3 = (to, a) => { to[0] = a[0]; to[1] = a[1]; to[2] = a[2]; return to; };
    const picture = (dt, turning = [0, 0]) => {
      tick_(dt);
      ctx.sunDir = sky.sunDir; ctx.fresh = force; SK.eye = put3(eyeAt, camera.pos); viewAt.set(camera.viewProj); SK.viewNow = viewAt;
      for (const m of modules) {
        if (m.failed || !m.update) continue;
        const t0_ = SK.TRACE && performance.now(); try { m.update(ctx, t, dt); if (SK.TRACE && performance.now() - t0_ > 2) (SK.SLOW = SK.SLOW || []).push([+performance.now().toFixed(0), 'update ' + m.name, +(performance.now() - t0_).toFixed(1)]); } catch (err) { m.failed = true; errors.push(`${m.name}: ${err.message}`); console.error(err); }
      }
      const under = 1 - SK.smooth(12, 30, camera.pos[1] - ctx.land.height(camera.pos[0], camera.pos[2]));      /* the eye opens under the crowns, not high over them */
      seen.viewProj.set(camera.viewProj); seen.view.set(camera.view); seen.proj.set(camera.proj); put3(seen.camPos, camera.renderPos);
      const work = engine.steps({
        viewProj: seen.viewProj, view: seen.view, proj: seen.proj, turning: Math.max(SK.smooth(0.04, 0.2, Math.hypot(turning[0], turning[1])), SK.smooth(0.15, 0.7, Math.hypot(turning[2] || 0, turning[4] || 0)))      /* on the move every picture stands alone: nothing old is laid into it, so nothing is soft */, camPos: seen.camPos, time: t % 3600, dt, sky,
        take: SK.TAKE || num('take', 0.12), wind: WIND, spots: camera.spots(), forceShadows: force,
        aa, cardBias: Math.log2(engine.size[0] / canvas.width) - 0.6,
        occlusion: true, volumeSteps: num('fog', SK.PROFILE.fog) + Math.round(8 * air.wood), volumeReach: 75 - 27 * air.wood, wooded: SK.smooth(0.25, 0.8, air.roof), woodish: SK.smooth(0.05, 0.40, air.wood), beams: num('beams', 2.4) * SK.smooth(0.3, 0.85, air.wood), flare: num('flare', 1), mist: (daylight ? sky.mist : hour === 'morning' ? 0.012 : hour === 'evening' ? 0.0026 : 0) + SK.smooth(0.12, 0.7, air.wood) * 0.0012,
        mistBase: air.base + (daylight ? sky.mistUp : hour === 'morning' ? 2.5 : 4) + air.wood * 4, bloom: SK.mix(0.09 + 0.025 * under * SK.smooth(0.25, 0.8, air.wood), 0.24, SK.indoor ? SK.indoor.k : 0) /* in the dark of a room a flame has a glow about it */, bloomThreshold: SK.mix(1.15, 0.85, SK.indoor ? SK.indoor.k : 0), /* one camera for wood and field: in the shade of trees it is darker because it is, and the eye opens a little, slowly (FS_ADAPT) */ exposure: SK.mix(sky.exposure, 0.74, SK.indoor ? SK.indoor.k : 0) /* a flame is as bright at noon as at dusk: within doors the camera is the same at every hour */ * (1 + (0.30 + 0.35 * under) * SK.smooth(0.0, 1.0, air.roof)) * (1 + 0.8 * (sky.stars || 0) * air.roof * (1 - (SK.indoor ? SK.indoor.k : 0))) * (1 + (SK.ROOM.eye * ((SK.roomHold = held || snap), SK.roomEye || 1) - 1) * (SK.indoor ? SK.indoor.k : 0)), snapExposure: snap,
      });
      snap = false; force = false; return work;
    };
    /* ---------- what each step costs the card, on the screen (P) ---------- */
    let sheet = null, sheetAt = 0; const turns = [];
    const prof = (on) => { engine.prof.set(on); if (on && engine.prof.can && !sheet) { sheet = document.createElement('pre'); sheet.id = 'prof'; $('stage').appendChild(sheet); } if (sheet) sheet.hidden = !engine.prof.on; return engine.prof.on; };
    const tell = (now) => { turns.push(now); while (turns[0] < now - 2000) turns.shift(); if (!engine.prof.on || now - sheetAt < 1000) return; sheetAt = now; engine.prof.poll(); const q = engine.prof.table(); engine.prof.clear(); if (q.pictures) sheet.textContent = `${(turns.length / 2).toFixed(0)} turns/s, ${q.pictures} whole pictures/s\none whole picture ${q.sum} ms\n` + Object.entries(q.ms).sort((a, b) => b[1] - a[1]).map(([k, v]) => k.padEnd(13) + v.toFixed(2).padStart(7)).join('\n'); };
    const frame = (dt) => { walk(dt); for (const _ of picture(dt)); engine.show(t % 3600); };
    /* how fast the head turns and the feet walk: on the move the newest picture counts for more */
    const going = { at: [0, 0, 0, 0, 0], begun: false, v: [0, 0, 0, 0, 0] }, gone = [0, 0, 0, 0, 0];
    const pace = (dt) => {
      const was = going.at, d = gone, p = camera.pos, k = 1 - Math.exp(-dt / 0.045), begun = going.begun;
      d[0] = camera.yaw - was[0]; d[1] = camera.pitch - was[1]; d[2] = p[0] - was[2]; d[3] = p[1] - was[3]; d[4] = p[2] - was[4];
      was[0] = camera.yaw; was[1] = camera.pitch; was[2] = p[0]; was[3] = p[1]; was[4] = p[2]; going.begun = true; if (!begun) return;
      d[0] -= Math.round(d[0] / (2 * Math.PI)) * 2 * Math.PI; if (Math.abs(d[0]) > 1.2 || Math.hypot(d[2], d[3], d[4]) > 2) { going.v.fill(0); return; }
      for (let i = 0; i < 5; i++) going.v[i] += (d[i] / dt - going.v[i]) * k;
    };
    /* One turn: the whole valley is drawn, once, for where the eye stands now, and that is what is shown */
    const turn = (dt) => { walk(dt); pace(dt); for (const _ of picture(dt, going.v)); engine.show(t % 3600); };

    /* ---------- rest: where nothing changes, nothing is drawn ---------- */
    /* The map today; a menu, a pause and an inventory when there are any: whoever covers or stops the valley says so by name, SK.rest('map', true), and takes it back with false. The canvas keeps the last whole
       picture and the browser shows it again for nothing. One more is drawn only when the window has changed its size, or when somebody asks for it: SK.rest.again() */
    const asleep = new Set(); let stale = false, drawnAt = 0;
    SK.rest = (why, on = true) => { if (on) asleep.add(why); else asleep.delete(why); SK.paused = asleep.size > 0; return [...asleep]; };
    SK.rest.again = () => { stale = true; }; SK.rest.drawn = () => drawnAt;
    /* ---------- the loop: every picture whole and true, as many a second as the screen shows ---------- */
    /* It was sixty a second at most, by passing over any turn of the screen that came sooner than 12 ms after the last picture: on a screen of 144 turns a second that is every other turn, 72 pictures,
       whatever the card could do.   ?fps=60 holds it to so many */
    const least = num('fps', 0) > 0 ? 1000 / num('fps', 0) - 1.5 : 0;
    /* Medium and phone: the picture takes as many points as the machine can carry. Looked at every second and a half; a step that proved too dear is not tried again, so it settles after a few and stays */
    const times = []; let barred = Infinity, wait = 0;
    const suit = (ms) => {
      const S = SK.PROFILE.steps; if (!S || params.has('scale') || ms > 400) return; times.push(ms); if (times.length < 45 && times.reduce((a, b) => a + b, 0) < 1500) return;
      const mid = times.sort((a, b) => a - b)[times.length >> 1], i = S.indexOf(SK.PROFILE.px); times.length = 0; if (i < 0 || wait-- > 0) return;
      /* down: to the first step that is fewer points than are drawn now (in a small window the steps above that change nothing, and going through them one by one took a quarter of a minute) */
      let to = i; if (mid > 30 && i > 0) { const drawn = engine.size[0] * engine.size[1]; to = i - 1; while (to > 0 && S[to] >= drawn) to--; barred = to + 1; } else if (mid < 19 && i + 1 < Math.min(S.length, barred) && S[i] < canvas.width * canvas.height) to = i + 1;
      if (to !== i) { SK.PROFILE.px = S[to]; wait = 1; resize(); }
    };
    /* ---------- the card is not ours alone ---------- */
    /* The desktop and every other program are drawn by the same card. Its work is handed over in pieces, and a piece once begun is not broken off: a picture that keeps the card for a tenth of a second keeps
       everything else on the machine waiting for a tenth of a second, and pictures sent one upon the other leave it no gap at all. Then the whole computer crawls, whatever card it has: a strong card only
       means that Ultra is chosen, at the screen's full size, which asks as much of it as it has.
       So (1) a picture is followed by a fence, and the card is asked, without waiting, whether it is through. A picture that took it longer than 28 ms is never followed at once by the next: first the card
       must be through, and then it is left alone for a quarter of the time it was kept. Fast pictures are not touched. (2) When the window is not the one being worked in, eight pictures a second are
       enough.   ?rest=0: neither, for measuring */
    const sharing = params.get('rest') !== '0'; let fence = null, sentAt = 0, cardMs = 0, restUntil = 0;
    /* asked every few milliseconds, between the pictures: asked only when a picture begins, a card that took 25 ms would seem to have taken 40, and quick pictures would be held back as slow ones */
    const watch = () => {
      if (!fence) return; const now = performance.now(), r = gl.clientWaitSync(fence, 0, 0);
      if (r === gl.TIMEOUT_EXPIRED && !gl.isContextLost() && now - sentAt < 4000) { setTimeout(watch, 4); return; }
      gl.deleteSync(fence); fence = null; if (r === gl.TIMEOUT_EXPIRED || r === gl.WAIT_FAILED) return;
      cardMs = now - sentAt; if (cardMs > 28) restUntil = now + 0.25 * Math.min(cardMs, 250);
    };
    /* still at it? Where pictures are slow (the last one was, or this one is by now) the card is waited for; where they are quick the next may follow at once */
    const cardBusy = (now) => sharing && !!fence && (cardMs > 28 || now - sentAt > 28);
    const fenced = () => { if (!sharing || fence) return; fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); sentAt = performance.now(); if (fence) setTimeout(watch, 4); };      /* one fence at a time: the oldest picture still out is the one that is timed */
    SK.card = () => ({ ms: Math.round(cardMs), sharing });
    let last = performance.now(), gap = 33;
    const loop = (now) => {
      requestAnimationFrame(loop);
      const elapsed = now - last;
      if (held || elapsed < least) return;
      if (sharing && !SK.paused && (cardBusy(now) || now < restUntil || (elapsed < 125 && !document.hasFocus()))) return;
      if (SK.paused) { last = now; if (window.innerWidth !== sized[0] || window.innerHeight !== sized[1] || (window.devicePixelRatio || 1) !== density) { resize(); stale = true; } if (!stale) return; stale = false; snap = true; drawnAt++; frame(1 / 60); return; }
      last = now; drawnAt++;
      if (window.innerWidth !== sized[0] || window.innerHeight !== sized[1] || (window.devicePixelRatio || 1) !== density) resize();
      const dt = Math.min(0.1, elapsed / 1000);
      t += dt;
      turn(dt); fenced(); tell(now); SK.countTurn(elapsed); if (!sharing || document.hasFocus()) suit(elapsed);      /* eight pictures a second in a window nobody works in say nothing about the machine */
      if (elapsed < 400) gap += (elapsed - gap) * 0.08;
    };

    await progress('Opening the gates', 0.99);
    { const C = params.has('slow') ? engine.customs : [], was = []; for (const c of C) for (const f of ['draw', 'drawShadow']) if (c[f]) { const g = c[f]; was.push([c, f, g]); c[f] = function (...a) { const t0 = performance.now(), v = g.apply(this, a); engine.finish(); timings['1st ' + c.name + ' ' + f] = Math.round((timings['1st ' + c.name + ' ' + f] || 0) + performance.now() - t0); return v; }; }
      /* The first picture is where every shader is drawn with for the first time, and under Direct3D (Chrome and Edge on Windows) that is when it is truly compiled: three quarters of a minute of work for the card in all.
         Drawn in one go, that held the whole page, and everything else that shares the card with it, until it was through. So the first pictures are handed over a piece at a time, and after each piece the page waits for the
         card without holding anything (a fence, asked about between turns of the page). ?slow=1 measures each part with a hard wait instead, as before */
      const drained = async () => { const s = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); if (!s) return; gl.flush(); for (let n = 0; n < 6000 && !gl.isContextLost() && gl.clientWaitSync(s, 0, 0) === gl.TIMEOUT_EXPIRED; n++) await new Promise((r) => setTimeout(r, 25)); gl.deleteSync(s); };
      const gently = async (dt, list) => { walk(dt); const w = picture(dt); for (;;) { engine.now = ''; const t0 = performance.now(), r = w.next(), cpu = performance.now() - t0; if (r.done) break; const name = engine.now || 'part ' + r.value; await drained(); if (list) list.push([name, Math.round(cpu), Math.round(performance.now() - t0)]); } engine.now = ''; const t0 = performance.now(); engine.show(t % 3600); await drained(); if (list) list.push(['show', 0, Math.round(performance.now() - t0)]); };
      for (let i = 0; i < 3; i++) { const t0 = performance.now(); if (C.length) { frame(1 / 60); engine.finish(); } else await gently(1 / 60, i ? null : (timings.firstPicture = []));      /* firstPicture: [piece, ms the page was held, ms until the card was through] */ timings['frame' + (i + 1)] = Math.round(performance.now() - t0); await pause(); } for (const [c, f, g] of was) c[f] = g; }
    timings.programs = SK.Program.remember(); early.clear();      /* a file nobody came for is let go */
    if (params.has('prof')) prof(true);
    $('loader').classList.add('done');
    requestAnimationFrame(loop);

    window.__sk = {
      ready: true, ctx, engine, camera, errors, timings, journey,
      /* the card is let finish every second frame: twenty frames queued at once filled its memory, and it stayed slow afterwards */
      advance(n) { for (let i = 0; i < (n || 1); i++) { if (!SK.STILL) t += 1 / 60; frame(1 / 60); if (i & 1) engine.finish(); } return true; },
      hold(on) { held = on !== false; },
      /* a composed view by number (1..), optionally at another hour; renders until settled */
      async shot(i, h) { held = true; if (h && h !== hour) await setHour(h); camera.setShot(i - 1); snap = true; force = true; this.advance(1); snap = false; this.advance(20); return camera.shot + 1; },
      /* any view: absolute positions; a null y means standing height (1.7 m above ground) */
      async view(pos, target, fov, h) {
        held = true;
        if (h && h !== hour) await setHour(h);
        const fix = (p) => [p[0], p[1] === null ? SK.land.height(p[0], p[2]) + 1.7 : p[1], p[2]];
        camera.look(fix(pos), fix(target), fov); snap = true; force = true; this.advance(1); snap = false; this.advance(20);
        return true;
      },
      resume() { held = false; }, clock(v) { return v === undefined ? clock : setClock(v); }, time(v) { if (v !== undefined) t = v; return t; },
      flag(n, on) { const r = SK.flag(n, on); snap = true; force = true; return r; }, flags: () => SK.FLAG_NAMES,
      /* n whole pictures, every step of them clocked by the card */
      async prof(n) { held = true; engine.prof.set(true); for (let i = 0; i < 3; i++) { t += 1 / 60; frame(1 / 60); engine.finish(); } for (let i = 0; i < 40 && engine.prof.left(); i++) { engine.prof.poll(); await new Promise((r) => setTimeout(r, 10)); } engine.prof.clear(); for (let i = 0; i < (n || 10); i++) { t += 1 / 60; frame(1 / 60); engine.finish(); } for (let i = 0; i < 100 && engine.prof.left(); i++) { engine.prof.poll(); await new Promise((r) => setTimeout(r, 10)); } const q = engine.prof.table(); q.size = engine.size; engine.prof.set(false); return q; }, poke(s, f) { snap = !!s; force = !!f; },
      /* one part of the light alone: 'direct', 'ambient', 'ao', 'shadow', 'stops', or nothing for the whole picture */
      show(what) { SK.SHOW = Math.max(0, ['', 'direct', 'ambient', 'ao', 'shadow', 'stops', 'sunlit', 'shaded', 'seen', 'nook', 'penumbra', 'canopy', 'glow'].indexOf(what || '')); snap = false; return SK.SHOW; },
      /* one turn of the screen, as in play */
      /* what each piece costs, in milliseconds */
      pieces(move) { if (move) { camera.yaw += 0.04; camera.pos[0] += 0.1; camera.pos[2] += 0.07; } walk(1 / 60); const out = [], w = picture(1 / 60); let r; engine.finish(); engine.settle(); do { const t0 = performance.now(); engine.now = ''; r = w.next(); const cpu = performance.now() - t0; if (r.done) { engine.now = ''; engine.show(0); engine.finish(); } else engine.settle(); out.push([r.done ? 'post' : engine.now || r.value, +(performance.now() - t0).toFixed(1), +cpu.toFixed(1)]);  } while (!r.done); return out; },
      turn(dt) { t += dt || 1 / 60; turn(dt || 1 / 60); return true; },
      stats() { return { frameMs: +gap.toFixed(2), draws: engine.stats.drawCalls, triangles: Math.round(engine.stats.triangles), shadowTriangles: Math.round(engine.stats.shadowTriangles), objects: engine.stats.objects, render: engine.size, samples: engine.samples, aa, hour, cost: this.last, timings }; },
      /* what each part costs: the frame again without it, in milliseconds */
      cost(n) {
        const one = () => this.bench(n || 8).msPerFrame, out = {}; one(); out.all = one();
        for (const c of engine.customs) { if (!c.visible || out[c.name] !== undefined) continue; const same = engine.customs.filter((k) => k.name === c.name); for (const k of same) k.visible = false; out[c.name] = +(out.all - one()).toFixed(1); for (const k of same) k.visible = true; }
        const s = engine.customs.filter((c) => c.castShadow); for (const c of s) c.castShadow = false; out.castShadows = +(out.all - one()).toFixed(1); for (const c of s) c.castShadow = true;
        this.last = out; return out;
      },
      bench(n) { held = true; engine.finish(); const t0 = performance.now(); for (let i = 0; i < n; i++) { t += 1 / 60; frame(1 / 60); engine.finish(); } return { msPerFrame: +((performance.now() - t0) / n).toFixed(2) }; },
    };
  };

  boot().catch((err) => {
    console.error(err);
    window.__sk = { ready: false, errors: [String((err && err.stack) || err)] };
    const t = $('loaderText');
    if (t) t.textContent = 'Could not open the scene: ' + err.message;
  });
})();
