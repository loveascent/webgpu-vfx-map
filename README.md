# WebGPU VFX Map

**English** · [Deutsch](README.de.md)

### ▶ [Live demo: runs in the browser, no download](https://loveascent.github.io/webgpu-vfx-map/)
Needs a browser with WebGPU (Chrome or Edge on a desktop PC). The interface is in German.

![All effects on one map](docs/karte.png)

32 real-time effects on **one** 3D map, 100 % WebGPU: no WebGL, no three.js, no packages. Effects act on each other.
Whatever is not on the map is neither loaded nor computed. The interface is in German.

## Run

Double-click `START.cmd`, or run `node server.mjs` and open <http://127.0.0.1:5320/> in Chrome with WebGPU.

## Effects

Fire, smoke, PyroLiquid (grid: flamethrower, napalm, explosion, rocket, mushroom cloud, volcano, ground fog, cloud planet, milk in tea;
grid-free: vortex particles), laser + moon, laser hits wall, cuttable moon / concrete wall / cube, volcano / bomb / impact on a planet, gas giant with switchable Argh volume, grass,
water (WaterBall, ocean, water sphere), Euler water sphere with glass, Flow, fire jet, fillable cup (coffee and cream), formula stage.
All 37 entries of the old lab are covered, see [docs/LABOR-ABGLEICH.md](docs/LABOR-ABGLEICH.md).

## Effect picker

**＋ Effekte** in the top bar opens and closes the picker as a side window on the left (preview image, "n× auf der Karte" counter, search; a click adds the
effect and the window stays open). It is the same window kind as the fine-tuning card: drag it by its head and drop it anywhere, snap it to an edge, ⇥ swaps
left/right, ▾ collapses the content, resize at the corner; position and size are remembered and the fine-tuning card steps aside.
Bodies, planets and the laser are tagged "Modell" (not real-world scale); "Welt & Grafik" has a 1.8 m measuring stick.

## Cutting

Catalogue entry **Laser + 4-m-Würfel** (laser and 4 m cube). The weapon bar sits at the bottom and there is no mode to enter: pressing on a
body uses the tool, dragging beside it turns the camera, dragging the Death Star moves it.

- **Cut (Schneiden):** press and drag, the beam cuts along the mouse (through along the view direction; "Fein" also offers along the beam).
- **Draw (Zeichnen):** paint a line or pattern on the body; on release the beam traces it.
- **Attack (Angriff):** click a body; a pattern (grid, star, spiral) round after round until it is dismantled.
- **Grab (Greifen):** move or throw bodies. **Stopp** aborts, **Neu** restores the body.
- Weapon: Death Star or hand laser. Only strength, width, speed and three presets up front; everything else is under "Fein" in the tuning
  card. **L** (aim mode) still works.

Material disappears only where the beam sweeps it. Only when it is really no longer connected does each piece become its own rigid body that
tips, slides, falls and collides. Physics is [Rapier](https://rapier.rs) (Apache-2.0), kept local only under `lib/extern/rapier/` (from the
npm package `@dimforge/rapier3d-compat` 0.12.0: `rapier.es.js` and `LICENSE`). Without it the cut still separates, the pieces just do not
fall. A body that is resting and cold costs no compute.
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
effect into an empty folder and loads it: **31 of 32 run** (the gas giant export misses its menu stylesheet). Module contract: [docs/AUFBAU.md](docs/AUFBAU.md).
The gas giant is TypeScript in `vfx/gasriese/quelle/`, built to `gas.js` with `node werkzeug/planet_bauen.mjs gasriese`.

## Measured (RTX 5080, Chrome, headless)

Each effect alone: 60 fps, 0.7 to 4.4 ms GPU time, except grid-free PyroLiquid (15 to 29 ms, 34 fps). All 32 at once: 21 to 23 fps.
No upscaling. 4 m cube at 2560×1440, uncapped: whole 161 to 173 fps, under attack with about 30 chunks 125 to 170 fps (with flames and dust at the impact), at rest 0 GPU
submissions. **Nothing has been measured on phones or integrated graphics.**

## Limits

- Solid bodies and the ground occlude per pixel; effect against effect and effect against beam use one sphere per effect.
- Sparks and dust are free particles; the smoke grid is now optional ("Rauch" under Fein). The ground cannot be cut; at most 48 bodies and
  pieces, anything beyond turns to dust. A cut-out prism can stay lodged in its kerf (friction; "Brecheisen" pushes harder).
- Coupling uses simple shapes (sphere, capsule), not the simulation fields.
- Only fire, smoke, PyroLiquid, laser, grass, laser wall and grid-free PyroLiquid take part in the coupling; the newer effects do not send or receive stimuli yet.
- Not on the map yet: snow, giant impact. Known limits of single effects: [docs/LABOR-ABGLEICH.md](docs/LABOR-ABGLEICH.md).

Provenance: [NOTICE.md](NOTICE.md). Own code: PolyForm Noncommercial 1.0.0 ([LICENSE](LICENSE)); private use, research and teaching are free
with attribution, companies please ask first, a fee may apply. This repository contains no third-party code: Particles4All (MIT) and the CC0 sky images stay on the author's machine for now; without them the water effects use their own sky.
