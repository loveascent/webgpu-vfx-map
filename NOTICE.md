# Herkunft · Provenance

Required Notice: Copyright (c) 2026 loveascent (https://github.com/loveascent)

Alles in diesem Verzeichnis ist eigener Code (loveascent), aus diesen eigenen Projekten übernommen: PyroLiquid (`vfx/pyro/`, `vfx/gitterfrei/`,
`core/panel.js`), Gaslöser, Körper, Strahl, Kopplung, Volumenbild und Todesstern-Szene (`lib/`), Ball-Raum (Grundlage von `core/` und
`vfx/feuer`), Laser trifft Wand, Ereignis-Labor (`vfx/ereignis/`), Gasriese (`vfx/gasriese/`, TypeScript aus procedural-planets), Felsplanet (`vfx/felsplanet/`, Gesteinsplanet mit Vorlagen Gestein, Eis, Lava, Mond, JavaScript aus procedural-planets, `src/rocky`),
GrassTiles (Halm-Formeln in `vfx/gras`), Artemisia-Glas (Hintergrund-Strömung in `vfx/nebelstroemung`), Atrium-Design-Kit (`kit/`), MLS-MPM-Flüssigkeit und Screen-Space-Wasser (`lib/mpm/`, `vfx/wasser`, `vfx/ozean`, `vfx/flow`: selbst aus Hu u. a. 2018, Stomakhin u. a. 2013, van der Laan u. a. 2009 und Green 2010 geschrieben).
No third-party code or files are included. / Fremder Code und fremde Dateien sind nicht enthalten: Particles4All (matsuoka-601, MIT,
`vfx/partikel/`) und die Himmelsbilder (Polyhaven, CC0, `lib/mlsmpm/cubemap/`) liegen vorerst nur lokal beim Autor (`.gitignore`). Ohne sie
fehlt Particles4All im Katalog, und `lib/mpm/himmel.js` baut den Spiegelhimmel aus den eigenen Farben der Karte. Ebenfalls nur lokal liegt Rapier
(`lib/extern/rapier/`, dimforge, Apache-2.0, mit LICENSE) für die Starrkörper-Physik der schneidbaren Körper; ohne ihn trennt der Schnitt die
Stücke weiterhin, sie fallen aber nicht. / Rapier (Apache-2.0) is likewise local only; without it cut pieces separate but do not fall.

All other code in this repository is the author's own; no Epic/Unreal code and no GPL code is included.

Verfahren und Formeln aus der Literatur sind in den Dateiköpfen und neben den Formeln genannt (Stam, Fedkiw, Selle, Nguyen, Bridson,
Stomakhin, Wrenninge, Pike, Sedov und Taylor, Reinhard 2002 für die Filmkurve, Neyret 2003 und Keller und Heidrich 2001 für den Argh-Volumen-Baustein,
das Argh-Volumen nach dem Blender-Tutorial von Arghanion; Domain Warping und Schatten-Schätzer nach Quilez als Idee). Es wurde nur die Idee
oder Formel übernommen, kein fremder Quelltext.
Methods and formulas from the literature are cited in the file headers; only the ideas or formulas were used, not third-party source code.
