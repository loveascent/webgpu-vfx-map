# WebGPU VFX Map

**English** · [Deutsch](README.de.md)

### ▶ [Live demo: runs in the browser, no download](https://loveascent.github.io/webgpu-vfx-map/)
Needs a browser with WebGPU (Chrome or Edge on a desktop PC). The interface is in German.

![All effects on one map](docs/karte.png)

28 real-time effects on **one** 3D map, 100 % WebGPU: no WebGL, no three.js, no packages. Effects act on each other.
Whatever is not on the map is neither loaded nor computed. The interface is in German.

## Run

Double-click `START.cmd`, or run `node server.mjs` and open <http://127.0.0.1:5320/> in Chrome with WebGPU.

## Effects

Fire, smoke, PyroLiquid (grid: flamethrower, napalm, explosion, rocket, mushroom cloud, volcano, ground fog, cloud planet, milk in tea;
grid-free: vortex particles), laser + moon, laser hits wall, volcano / bomb / impact on a planet, gas giant with switchable Argh volume, grass,
water (WaterBall, ocean, water sphere), Euler water sphere with glass, Flow, fire jet, fillable cup (coffee and cream), formula stage.
All 37 entries of the old lab are covered, see [docs/LABOR-ABGLEICH.md](docs/LABOR-ABGLEICH.md).

## Interaction

No effect knows any other. Each one publishes short "stimuli" in world space every frame ([core/reize.js](core/reize.js)):
heat, cold, wind, blast, water, solid body. Each receiver applies them with the means of its own method.

| | | |
|---|---|---|
| ![Fire heats smoke](docs/brand-heizt-rauch.png) | ![Laser ignites grass](docs/laser-zuendet-gras.png) | ![Explosion](docs/explosion-trifft-alles.png) |

Measured with `python werkzeug/pruefen.py wirkung` (Chrome, RTX 5080), burning grass cells after 3 / 8 / 14 s:
fire next to smoke 9 / 36 / 64, laser on grass 24 / 68 / 123, explosion next to grass 6 / 32 / 60.

## Only what runs costs anything

Empty map: 0 GPU submissions per second (`python werkzeug/pruefen.py ruhe`); only the catalogue is loaded. An effect's code is fetched on its
first spawn; removing it frees everything it allocated.

## Reusing single effects

```
node werkzeug/export.mjs liste
node werkzeug/export.mjs gras ../my-grass
```

An export holds exactly the effect's files, the small core and a runnable example page. `python werkzeug/export_pruefen.py` exports every
effect into an empty folder and loads it: **28 of 28 run**. Module contract: [docs/AUFBAU.md](docs/AUFBAU.md).
The gas giant is TypeScript in `vfx/gasriese/quelle/`, built to `gas.js` with `node werkzeug/planet_bauen.mjs gasriese`.

## Measured (RTX 5080, Chrome, headless)

Each effect alone: 60 fps, 0.7 to 4.4 ms GPU time, except grid-free PyroLiquid (15 to 29 ms, 34 fps). All 28 at once: 26 fps, no GPU errors.
No optimisation, no upscaling. **Nothing has been measured on phones or integrated graphics.**

## Limits

- Effects are composited back to front; there is no shared depth buffer, so intersecting effects do not occlude each other correctly.
- Coupling uses simple shapes (sphere, capsule), not the simulation fields.
- Only fire, smoke, PyroLiquid, laser, grass, laser wall and grid-free PyroLiquid take part in the coupling; the newer effects do not send or receive stimuli yet.
- Not on the map yet: rocky planets, hand gun, laser sub-menu. Known limits of single effects: [docs/LABOR-ABGLEICH.md](docs/LABOR-ABGLEICH.md).

Provenance: [NOTICE.md](NOTICE.md). Own code: PolyForm Noncommercial 1.0.0 ([LICENSE](LICENSE)); private use, research and teaching are free
with attribution, companies please ask first, a fee may apply. This repository contains no third-party code: Particles4All (MIT) and the CC0 sky images stay on the author's machine for now; without them the water effects use their own sky.
