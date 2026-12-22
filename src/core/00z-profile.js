/* How much is drawn. ?profil=ultra (the default on a computer: everything, at the screen's own size. It has no steps: drawn with fewer points than the screen has, the temporal pass (09) builds the picture up out of many and no longer treats a moving one as moving, see `build_` there), stredny (a laptop), mobil (a phone; the default there).
   px: at most so many points are drawn a picture, the temporal pass builds the screen out of them; veg: how many blades and tufts; far: how far small things are drawn; map: points a side of a shadow map; fog: steps of the air; tex: size of the painted textures; out: at most so many points of the finished picture (the browser stretches it over the screen); air: cells of the hazy air; near: how many times sooner the ground gives up its finest shape;
   steps: how many points it may go down or up to by itself, as fast as the machine turns out to be (99, suit);
   ray: steps of the eye's ray through a far sward; taps: how often the ground is read along a slanting point;
   casts: whether blades throw their own shade; gi: how much of the thrown-back light is worked out again a picture while the clock goes */
(() => {
  'use strict';
  const SK = window.SK, q = new URLSearchParams(window.location.search), phone = /iPhone|iPod|Android.*Mobile/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && Math.min(screen.width, screen.height) < 820);
  const P = SK.PROFILES = {
    ultra: { name: 'Ultra', px: Infinity, veg: 1, far: 1, map: 4096, fog: 16, tex: 1024, casts: true, every: 1, out: Infinity, air: [208, 117, 64], near: 1, ray: 9, taps: 6 },
    stredny: { name: 'Medium', px: 1.6e6, steps: [0.9e6, 1.2e6, 1.6e6, 2.0e6, 2.6e6, 3.4e6], veg: 0.42, far: 0.58, map: 2048, fog: 8, tex: 1024, casts: true, every: 2, out: 3.4e6, air: [128, 72, 40], near: 2.2, ray: 6, taps: 4 },
    mobil: { name: 'Mobile', px: 0.8e6, steps: [0.46e6, 0.6e6, 0.8e6, 1.05e6, 1.3e6], veg: 0.15, far: 0.34, map: 1024, fog: 4, tex: 512, casts: false, every: 4, phone: true, out: 1.3e6, air: [80, 45, 32], near: 2.6, ray: 4, taps: 2 },
  };
  /* Which card it is, as the browser names it ("ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 ... Direct3D11 ...)"). Ultra by itself only on the strong ones; every other NVIDIA, AMD or Intel card opens with Medium, a machine
     without a card at all with the phone's picture. Apple's chips and cards nobody names stay as they were. ?profil= and the panel (O) always have the last word */
  const cardName = () => { try { const gl = document.createElement('canvas').getContext('webgl2', { powerPreference: 'high-performance' }), i = gl && gl.getExtension('WEBGL_debug_renderer_info'), name = gl ? String(gl.getParameter(i ? i.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : ''; const l = gl && gl.getExtension('WEBGL_lose_context'); if (l) l.loseContext(); return name; } catch (e) { return ''; } };
  const byCard = (c) => {
    if (/SwiftShader|llvmpipe|Basic Render/i.test(c)) return 'mobil';
    if (/NVIDIA|GeForce|Quadro/i.test(c)) { const m = /RTX\s*(?:A|PRO\s*)?(\d{4})/i.exec(c), n = m ? +m[1] : 0; const tier = n % 100; return /Laptop|Max-Q|Mobile/i.test(c) ? (n >= 4000 && tier >= 70 ? 'ultra' : 'stredny') : (n >= 3000 && tier >= 60) || (n >= 2000 && tier >= 70) ? 'ultra' : 'stredny'; }      /* desktop: RTX 3060 and up, 2070 and up; laptop: 4070 and up */
    if (/AMD|Radeon|ATI /i.test(c)) { const m = /RX\s*(\d{4})(M|S)?\b/i.exec(c), n = m ? +m[1] : 0; return m && !m[2] && n >= 6000 && (n % 1000 >= 700 || (n >= 7000 && n % 1000 >= 600) || (n >= 9000 && n % 1000 >= 60)) ? 'ultra' : 'stredny'; }      /* RX 6700 and up, 7600 and up, 9060 and up */
    if (/Intel/i.test(c)) return 'stredny'; return 'ultra';
  };
  SK.CARD = phone ? '' : cardName();
  try { SK.KEPT = JSON.parse(localStorage.getItem('bacuch-nastavenia') || '{}') || {}; } catch (e) { SK.KEPT = {}; }      /* what was chosen in the menu (98d) */
  const want = q.get('profil') || (q.get('pause') === '1' ? '' : SK.KEPT.profil) || (phone ? 'mobil' : byCard(SK.CARD)), key = { medium: 'stredny', mobile: 'mobil', iphone: 'mobil' }[want] || want; SK.PROFILE = Object.assign({ key: P[key] ? key : 'ultra' }, P[key] || P.ultra); SK.PHONE = phone;
  for (const k of ['px', 'veg', 'far', 'map', 'fog', 'out', 'near']) if (q.has('p_' + k)) if (k === 'px') SK.PROFILE.steps = null, SK.PROFILE.px = Number(q.get('p_px')); else SK.PROFILE[k] = Number(q.get('p_' + k));
  /* Profiling hooks only (?perf=name,name or SK.perf('name', true)). Nothing here runs unless a key is set; rendering is unchanged when SK.PERF is empty. */
  SK.PERF = {};
  for (const k of (q.get('perf') || '').split(',').filter(Boolean)) SK.PERF[k] = true;
  if (SK.PERF.partSoft) SK.PARTSOFT = 1;
  SK.perf = (k, on = true) => { if (on) SK.PERF[k] = true; else delete SK.PERF[k]; return !!SK.PERF[k]; };
})();
