# Performance profiling hooks (`perf/analysis`)

All hooks are off unless `?perf=` or `SK.PERF` is set. Default rendering is unchanged.
Build the profiling page with `node build.mjs --out dev-perf.html`.

## Existing game hooks

- `?profil=ultra|medium|mobil`, `?p_px=`, `?p_veg=`, `?p_far=`, `?p_map=`, `?p_fog=`, `?off=flag` (see `src/core/08b-proof.js` `SK.FLAG_NAMES`).
- `__sk.bench(n)`, `__sk.prof(n)`, `__sk.pieces(move)`, `__sk.stats()`, `__sk.view(pos,to,fov,hour)`, `__sk.advance(n)`.
- `SK.PERF` keys added in this branch (query `?perf=key,key` or live `SK.perf('key', true)`):

| Key | Effect (profiling only) |
|---|---|
| `flatLight` | replace `evaluateLighting(m)` with `vec3(0.18)` in `plate-light`/`trees-light` (load-time) |
| `flatShadow` | `sk_shadowLooks`/`sk_shadowFast`/`sk_sunOf` return 1.0 (load-time) |
| `flatCrownShadow` | `tr_deep` returns 1.0 for both reflected and transmitted light (load-time). The close leaf shadow filter stays active. |
| `flatWorld` | `sk_worldAsk` returns empty `SKWorld` (load-time) |
| `flatNook` | the light of yards and under eaves (`sk_nook`, `sk_yardLight`) is one number (load-time) |
| `flatAO` | `sk_screenAO` is one number: the reading of the half-sized map, not the making of it (load-time) |
| `flatSkyLook` | `sk_skyLook`, the shade among blades and herbs, is one number (load-time) |
| `flatCloud` | no clouds' shadows, no leaves overhead in `sk_leaves` (load-time) |
| `noCrownsMain` | add `#define NO_CROWNS` to main `plate-light` (load-time) |
| `wholeCrowns` | light the trees with one program for bark, near leaf and far crown, as before the split (compiled only if set at load; then `SK.perf('wholeCrowns', false)` switches live, for A/B) |
| `registry` | store program objects + sources in `SK.PROGRAMS` for shader stats (load-time) |
| `overdraw` | additive plate-fragment counting mode; set other perf flags to skip lights/post; result in `SK.OVERDRAW` (load-time; see `src/core/01-gl.js`, `08-renderer.js`) |
| `noMainLight`, `noSky`, `noMountains`, `noAO`, `noBloom`, `noTone`, `noGrade`, `noTemporal`, `noPresent` | skip individual passes at runtime |
| `noShadowMaps`, `noShadowFull`, `noShadowJob`, `noSway`, `noCopy`, `noSkyEye` | disable parts of shadow updates at runtime |
| `noGrassPrep`, `noGrassEye`, `noGrassSun`, `noGrassShadow`, `no_grass`, `no_tallgrass`, `no_fartufts`, `no_carpet` | groundcover toggles |
| `SK.NONEAR`, `SK.noAir`, `SK.NOFEET` | existing toggles |
| `SK.LOOMGO=1` | force half-res loom + weave on Ultra (runtime) |
| `SK.LIGHT.values[SK.LIGHT.names.indexOf('ownSun'\|'ownCorner')] = 1` | enable existing temporal sun/AO switches at runtime (for ownSun also `SK.LOOMGO=1`) |
| `SK.AA='nic'; SK.STILL=1` | exact single-frame, no temporal accumulation, frozen time for image diffs |

## Commands used

- GPU probe: `node tools/shot.mjs http://localhost:5188/verejne/tools/gpu/probe.html plan.json out/`
- Counting coat: add `tools/routes/pocitadlo.js` as `plan.init[0]`; read `__gl.read()`.
- CPU profile / allocation / GC trace: serve repo on `http://127.0.0.1:5199/` then
  `node tools/perf/trace.mjs "http://127.0.0.1:5199/dev-perf.html?pause=1&hud=0&rest=0&perf=1" out.json 10 okraj`
  (writes V8 CPU profile, HeapProfiler sampling profile, tracing events, frame count and `land.forest` timing).
- Quality diff: screenshots from `tools/shot.mjs` `step.shot`; compare in Python (RGB→linear→XYZ→Lab, ΔE76/CIEDE2000, PSNR, Laplacian sharpness).
