# WebGPU version (unfinished)

This branch moves the renderer from WebGL2 to WebGPU. It builds and runs, but it is work in progress: the lighting is not good enough yet, three scene parts do not load, and it is still slow. `main` is the finished WebGL2 game.

## Run it on Windows

You need [Node.js](https://nodejs.org) 18 or newer, Python 3, and a current Chrome or Edge.

```bash
git clone --branch WebGPU-version https://github.com/Simon8425/Bacuch-1565.git
cd Bacuch-1565
node tools/data.mjs join
node build.mjs --out dev.html
python -m http.server 5193 --bind 127.0.0.1
```

Then open http://127.0.0.1:5193/dev.html. Loading takes a minute or more.

So far it has only been run on a Mac (Apple M1 Pro). On a Windows laptop with two graphics cards, set the browser to "High performance" in Windows Settings > System > Display > Graphics, because Chrome may otherwise pick the weaker one.

After changing anything in `src/`, run `node build.mjs --out dev.html` again and reload.

## Where things are

| File in `src/gpu/` | What it does |
|---|---|
| `00-device.js` | device, textures, buffers, pipeline helpers, and `SK.LOOK` (the knobs for exposure, shadow depth, contrast, sky, haze, mist, night) |
| `05-glsl.js` | translates the scene's GLSL ES 3.0 shaders to WGSL while the game loads |
| `06-program.js`, `08-gl.js` | the subset of WebGL2 calls the scene files still make, carried out on WebGPU |
| `07-glsl.js`, `10-wgsl.js` | what the shaders share: frame numbers, G-buffer layout, noise, wind |
| `20-engine.js` | the frame: culling, four sun shadow maps, depth prepass, G-buffer, the order of passes |
| `30-material.js` | material of built things |
| `40-sky.js` | sky from a photograph, stars, moon |
| `50-light.js` | ambient occlusion, mist and haze, and the one lighting pass |
| `60-post.js` | temporal anti-aliasing, bloom, eye adaptation, tone curve |
| `70-world.js` | the light volume of the whole valley (sky openness, far sun shade) |
| `75-crowns.js` | shared shading of tree crowns |

Lighting, shadows, haze, ambient occlusion, anti-aliasing, post effects and water are written in WGSL. Most scene geometry shaders are still GLSL and go through the translator.

The old WebGL2 renderer files stay in `src/core/` for reference. `build.mjs` leaves them out of the page.

## Known faults

- **Three scene files fail to translate and are missing from the picture:** air and smoke (`src/scene/37-air.js`), yard animals (`37b-yardlife.js`) and leaf litter (`27c-litter.js`). They still call the old renderer's lighting (`evaluateLighting`, `sk_sunlight`, `sk_sideFill`). Solid things should write the G-buffer with `sk_write` instead, as `src/scene/20b-hory.js` does. See-through things such as smoke need their own forward draw, as the water has.
- **Forest light looks flat and dated.** There is no real bounced light between ground, trunks and leaves. In `50-light.js` it is faked with a constant "canopy bounce" term and a uniform sky light scaled by openness.
- **Sun shadows** do not get softer with distance from what casts them, and contact shade is weak.
- **Colours** of leaves, bark and ground still differ from real ones. Dry and pale leaves in the grass show as bright flat polygons (albedo about 0.22, 0.15, 0.06; a real dry leaf is nearer 0.12, 0.08, 0.04). The recolouring is probably in `src/scene/27-plants.js`.
- **Speed:** the last measurement was about 107 to 123 ms a frame at 3024×1964 on an M1 Pro (about 8 to 9 fps), against 175 to 245 ms for the WebGL2 renderer. It was not measured again after the latest water and lighting changes. The goal is 30 fps.
- Nothing has been checked carefully in motion yet (flicker, ghosting, popping).
- The main `README.md` and the page description still say WebGL2.
- The open GitHub issues (#2, #3, #4, all about the cost of lighting) have not been verified as solved.

## Next steps

1. Compare the forest with photographs of real beech woods, at full size ([Wikimedia Commons: beech forests in Slovakia](https://commons.wikimedia.org/wiki/Category:Beech_forests_in_Slovakia)).
2. Replace the faked bounce with real indirect light (for example a world-space irradiance volume with the sun's bounce, or screen-space global illumination).
3. Contact-hardening sun shadows (a PCSS blocker search over the cascades), and better ambient occlusion gathered over frames.
4. Leaf, bark, litter and ground colours.
5. Port litter, smoke and animals.
6. Speed, then checks in motion.

## The look to aim for

Real daylight in this valley: dark but readable shade (never pure black), muted greens (no lime), pale blue-grey haze that thickens with distance and leaves the near ground clear, nothing washed out.

Starting values, roughly:

- Linear albedo: broadleaf (0.05, 0.10, 0.035), conifer (0.03, 0.06, 0.02), grass (0.07, 0.12, 0.03), spruce bark (0.10, 0.085, 0.065), beech bark 0.18 to 0.25, litter (0.08, 0.055, 0.03), dirt road 0.15 to 0.25.
- Distant wood: lightness spread (p90 − p10) at most 25, chroma p90 at most 15 (CIELAB). Far mountains b* −12 to −17. Near grass chroma p50 30 to 34.

## Checking from the browser console

```js
await __sk.view([-156.56, 43.20, -499.71], [-161.36, 42.76, -508.47], 64)   // a view in the forest
await __sk.view([-62.5, 35.9, -275.3], [-72.4, 35.8, -276.8], 64)           // another fixed view
await __sk.bench(30)                                                        // milliseconds per frame
await __sk.prof(10)                                                         // cost of each pass
SK.gpu.errors                                                               // WebGPU and shader errors
SK.LOOK.exposure = 1.0                                                      // the look can be tuned live
```

`__sk.view(position, target, fov, hour)` moves the camera; `__sk.engine.probe(x, y)` reads what the G-buffer holds at a pixel.
