# Bacúch 1565

> **This branch is an unfinished move to WebGPU.** What works, what does not and how to run it on Windows: [WEBGPU.md](WEBGPU.md). The text below still describes the WebGL2 version on `main`.

A medieval village in the Kingdom of Hungary, 1565, rendered in real time in the browser. The renderer is its own: WebGL2 with a Rust core compiled to WebAssembly. No Unity, no Unreal, no three.js.

![The valley at dawn](screenshots/valley-morning.jpg)

| | |
|---|---|
| ![The wooden church below the castle](screenshots/church.jpg) | ![Wheat field at the edge of the woods](screenshots/wheat-field.jpg) |
| ![Beech wood in the afternoon](screenshots/woods.jpg) | ![Sun through the beeches](screenshots/beech-wood.jpg) |
| ![Light on the forest floor](screenshots/forest-light.jpg) | ![Meadow under the trees](screenshots/meadow.jpg) |
| ![A thatched roof up close](screenshots/thatch.jpg) | ![Houses of the village](screenshots/houses.jpg) |

![The village and its roads](screenshots/village.jpg)

![One day, from morning to night](screenshots/day-cycle.jpg)

![Inside the houses and the inn](screenshots/interiors.jpg)

Some of these pictures were upscaled with AI. Everything in them is rendered by the game in real time, in the browser.

Bacúch is a real village in the Horehronie valley of central Slovakia. In 1565 it lay in Zvolen county, in the part of the Kingdom of Hungary the Habsburgs held. The terrain comes from a laser scan of the actual valley, and the mountains around it from satellite height data.

## How it was made

Claude agents wrote it over more than 100 hours of nearly nonstop work, mostly one or two at a time. They wrote the engine, grew the trees and plants, built the houses, rocks and ground, rendered thousands of test pictures, measured them against photographs and fixed what looked fake. A person steered the look and turned down what was not good enough.

## Run it

You need [Node.js](https://nodejs.org) 18 or newer and Python 3.

```bash
cd Bacuch-1565
node tools/data.mjs join          # puts the game data together into assets/ and checks every file
node build.mjs --out dev.html     # builds the whole game into one page
python3 -m http.server 5193 --bind 127.0.0.1
```

Then open http://127.0.0.1:5193/dev.html in Chrome, Edge or Brave. Other browsers are untested.

Loading takes a minute or so. The seven largest files are fetched from the first moment, and from the second visit on the shaders are compiled from the start as well (their texts are kept in the browser), so a second visit opens sooner than the first. `?early=0` and `?recall=0` turn these off.

The game data (`game-data/`, about 440 MB) is cut into parts under 50 MB, because GitHub takes no file over 100 MB. `tools/data.mjs` joins them and never writes over a file that differs.

### Quality and speed

The full picture (Ultra) wants a strong graphics card. Add to the address:

- `?profil=medium` for an ordinary laptop
- `?profil=mobil` for phones and tablets

Measured on an Apple M1 Pro, looking down the valley from the castle: Medium about 34 ms a frame, mobile about 21 ms.

The game shares the graphics card with everything else on the computer. Where a frame keeps the card longer than 28 ms, the next one waits until the card is through and has had a short rest; in a window that is not the one you are working in it draws eight frames a second. Otherwise it draws as many frames as the screen shows; `?fps=60` holds it to a number. `?rest=0` turns both off, for measuring. Medium and Mobile also draw fewer pixels when frames take too long; Ultra always draws every pixel of the screen.

### Keys

| Key | |
|---|---|
| W A S D / arrows | walk |
| Shift | run |
| Space | jump |
| 1–9 | fixed views |
| M | map |
| T | next hour of the day |
| H | hide the text on screen |
| O | panel: hour of the day, weather, how much is drawn |
| P | frame counter with timing of each step |
| Esc | menu: picture, world, controls |

## Find your way around

| Folder | What is in it |
|---|---|
| `src/core/` | the engine: WebGL, layout of the village, materials, sky, light, shadows, post effects, camera, menu |
| `src/scene/` | the world: terrain, ground, water, rocks, forest, plants, buildings, interiors, the church |
| `rust/`, `rust-light/` | the WebAssembly kernels that paint textures and work out light. The compiled `kernel.wasm` is included; `sh rust/build.sh` rebuilds it |
| `build.mjs` | joins everything into one page. `--only`, `--without` and `--extra` build parts of the scene |
| `tools/trees/`, `tools/plants/`, `tools/shrubs/` | grow trees and plants with ProcThreeTree and pack them |
| `tools/rocks/`, `tools/land/`, `tools/bake/` | rocks, terrain from the scan, light baked into the rooms with WebGPU |
| `tools/shot.mjs`, `tools/look/`, `tools/realism/`, `tools/lod_lab/` | the testing rig: renders fixed views with headless Chrome, measures them and compares them with photographs |
| `docs/` | the current state (`STATE.md`), known faults and how they were fixed (`KNOWN-ISSUES.md`), how the techniques work (`TECHNIQUE.md`), historical research (`history/`) and older plans (`plans/`) |
| `research/` | reference pictures of old rooms and their sources |

The asset tools need Python with numpy, Pillow, scipy and OpenCV. `tools/shot.mjs` drives the Chromium build that [Playwright](https://playwright.dev) installs (`npx playwright install chromium`); the path to it is near the top of the file.

## What is not here

- **Young beeches in the woods.** They were scanned plants under a licence that does not allow sharing (`beech.bin`). The game runs without them and says so once in the console.
- **People.** The characters live in another branch and are not ready.

## Licence

The code and everything this project made: MIT, see `LICENSE`. Data and pictures by others keep their own licences, listed in `CREDITS.md`. If you use the terrain, keep the ÚGKK SR, Copernicus and ESA credits with it.
