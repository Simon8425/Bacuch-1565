# Handoff: faster lighting, smoother joins

Branch `perf-and-joins`, cut from `main` at 03ddbff. `main` is untouched. State of 22 December 2026.

## Set up on Windows

Needs Git, Node.js 18 or newer, Python 3 and Chrome.

```
git clone -b perf-and-joins https://github.com/Simon8425/Bacuch-1565.git
cd Bacuch-1565
node tools/data.mjs join
node build.mjs --out dev.html
python -m http.server 5193 --bind 127.0.0.1
```

Open http://127.0.0.1:5193/dev.html. `beech.bin` is left out on purpose (its licence does not allow sharing); the game runs without it.

To compare with the game as it was, build `main` in a second worktree and copy its page here as `dev-base.html`.

The first load on Windows compiles all shaders through Direct3D, which is slower than on a Mac, and this branch adds more of them. Measure it (see "Next steps").

## Prompt for the next session

Copy this into a new Claude Code session opened in the cloned folder:

> You are continuing work on Bacúch 1565, a realistic medieval valley in its own WebGL2 engine. Read docs/HANDOFF.md first, then docs/STATE.md, docs/KNOWN-ISSUES.md and docs/perf/PERF-ANALYSIS.md. Stay on the branch perf-and-joins.
>
> Goals, in this order: (1) much better performance on Ultra, with the picture unchanged (GitHub issues 2, 3 and 4); (2) smooth, natural transitions between small elements: tree bottoms and roots above all, then moss edges, grass to bare earth, and the feet of stones, logs and bushes.
>
> Rules: the approved look is frozen apart from those joins. No lower resolution, no frame generation, no reprojection, no blur standing in for detail, no popping or shimmer. Judge pictures at full size and in motion with your own eyes, not only by numbers. Only one copy of the game may run at a time, and test runs must be short: one page load, switches flipped inside it. If you use helpers, use Claude Opus only, never Fable. Commit in small steps. Ask before pushing or touching main. Report plainly what is measured, what is only believed and what is unfinished.
>
> Start with "Next steps" in docs/HANDOFF.md.

## What is on this branch

| Work | Where | State |
|---|---|---|
| Issue 2: light volume read in two where it was read in three | `06b-world-light.js`, `07c-near-light.js` | Done. Picture checked. Its own share of the gain was never measured on a quiet machine |
| Issue 3: crown light in four small programs, points sorted by depth | `25b-trees.js`, `07b-evaluate.js`, `targets.sorted()` and `engine.light(..., part)` in `08-renderer.js` | Works, picture checked in stills |
| Main light sorted the same way: solid things, blades, herbs, the rest | `GLSL_PLATE_SORT`, `GLSL_PLATE_PART` in `07-lighting.js`, `programs.parts` in `08-renderer.js` | Works, picture checked in stills |
| Issue 4: soft light at half size | `SOFT_HERE`, `SOFT_ONLY` in `07-lighting.js`, `engine.softly` | Off. Picture good (mean dE up to 0.53), but 7 to 9 ms slower in the woods inside the old single program. Try it again inside the "solid" program only: `?perf=partSoft`. That combination has never been run |
| `tools/shot.mjs` finds Chrome on Windows | | Never tried on Windows |

Why sorting helps: one large program knew every kind of surface, and where kinds lie mixed, a group of pixels pays for all of them. Now each kind has a small program and the depth test decides which points it runs on.

## Measured

Apple M1 Pro, Ultra, 3024x1800, `__sk.bench(3)` four times, `main` and this branch in the same run. The machine was busy (load average 27 to 55), so take the size of the gain and not the last digit.

| View | main | this branch | crown light | main light |
|---|---|---|---|---|
| `moj` (edge of the woods) | 221 ms | 156 ms | 100 to 45 ms | 37 to 29 ms |
| `dedina` (village) | 210 ms | 163 ms | 41 to 16 ms | 68 to 61 ms |
| `okraj` | 215 ms | 155 ms | 80 to 38 ms | 43 to 34 ms |

Picture, one frozen frame, sorted against unsorted in the same page: mean dE 0.06 to 0.16 over `moj`, `dedina`, `okraj`, `husty`, `dvor` and `moj` in the evening, sharpness within 0.2 %. The small differences that remain are specks where grass meets ground.

Not checked: 1920x1080, picture and light while walking, the seams at 36 m and 50 m in the crowns, the loom path (`SK.LOOMGO`), morning light, start-up time (about 9 s more in the one run made, but that was a first load against a second one, so not a fair comparison), and Windows.

## Tree bottoms and other joins

On the branch `look-transitions`, kept apart because **it has never been run in the game**: it builds, but its shaders may not compile. It holds:

- `25c-feet.js`: the lowest 0.72 m of each tree is reshaped at load into one body with tapering roots that sink into the soil. The old roots were pipes stuck into the trunk.
- `25b-trees.js`: darker, broken moss instead of one flat pale green; bark gives way to root bark by noise; a torn, earthy lower edge.
- `21a-relief.js`, `21-ground.js`, `20-terrain.js`: the random ridges beside trees are gone (they were the source of the stripes); earth is banked along the real roots.
- `23-rocks.js`, `24-deadwood.js`, `27c-litter.js`: the same torn edge for stones and logs; leaves gather at the roots.
- `tools/look/joins.json`: a ready plan of pictures for all this.

Known doubts: reshaping took about 2.2 s in an offline test, which is too long at load; the coarse tree level may have a hole above the foot; a faint straight line round the oak trunk was there before and is not traced. Not started: bush feet, moss patch edges, grass to bare earth, small sticks.

## Next steps

1. Build and open the game on Windows. Look for shader errors in the console. Time the first and second load, and compare with `main`.
2. Walk through the woods and the village. Look for popping, shimmer and seams in the crowns, and for a hitch when a house comes into view.
3. Merge `look-transitions`, fix shader errors, then compare with `main` at full size: oak, beech, spruce and a slim tree, standing and crouched. Tune moss tone, torn edge and banked earth. Cut the load time. Then do the joins not started.
4. Run `?perf=partSoft` against the default in `dedina`, `moj` and `okraj`. Keep it only if it is faster in all three; otherwise remove the soft light code.
5. Look at `docs/perf/experiments/`: patches with ideas that are not in the game. The best one lights the crowns after the houses and the ground, so hidden tree points are never lit (in the village three quarters of them are hidden). None had its picture checked. The patches apply to 65e8ab2 or need small changes: they touch the same lines as the sorting.
6. More ideas, not measured: grass in the village sends 5.2 million triangles for very few pixels (`26-groundcover.js`); shadows cost 13 to 17 ms in the village (`07-lighting.js`); village models cost 14 to 16 ms, mostly in shading (`28-models.js`).

## Tools

`node tools/shot.mjs "http://localhost:5188/<folder of this clone>/dev.html?pause=1&hud=0&rest=0" plan.json outdir` drives Chrome without a window, serves the page itself and lets only one run through at a time. Views are in `tools/look/zlate.json`; the head of the script explains plans. `CHROME=<path>` names another browser.

- Still pictures: `SK.AA='nic'; SK.STILL=1`, then `__sk.advance(24)`. `__sk.bench()` lets the wind move even then, so pictures taken after it differ in every blade.
- Old against new in one page: `SK.NOPARTS=true` lights the ground and things with the single program. With `?perf=wholeCrowns` at load, `SK.perf('wholeCrowns', false)` and `true` switch the crowns.
- Harmless in the console: `beech.bin is missing`, one 404, `stall shade out of date`.
