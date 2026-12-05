# WebGPU VFX Map

[English](README.md) · **Deutsch**

### ▶ [Live-Demo: läuft im Browser, ohne Download](https://loveascent.github.io/webgpu-vfx-map/)
Braucht einen Browser mit WebGPU (Chrome oder Edge am PC).

![Alle Effekte auf einer Karte](docs/karte.png)

28 Echtzeit-Effekte auf **einer** 3D-Karte, zu 100 % WebGPU: kein WebGL, kein three.js, keine Pakete. Die Effekte wirken aufeinander.
Was nicht auf der Karte steht, wird weder geladen noch gerechnet.

## Starten

`START.cmd` doppelklicken, oder `node server.mjs` und <http://127.0.0.1:5320/> in Chrome mit WebGPU öffnen.

## Effekte

Feuer, Rauch, PyroLiquid (Gitter: Flammenwerfer, Napalm, Explosion, Rakete, Atompilz, Vulkan, Bodennebel, Wolkenplanet, Milch in Tee;
gitterfrei: Wirbelteilchen), Laser + Mond, Laser trifft Wand, Vulkan / Bombe / Einschlag auf dem Planeten, Gasriese mit schaltbarem
Argh-Volumen, Gras, Wasser (WaterBall, Ozean, Wasserkugel), Euler-Wasserkugel mit Glas, Flow, Feuerstrahl,
befüllbare Tasse (Kaffee und Sahne), Formel-Bühne. Alle 37 Einträge des alten Labors sind abgedeckt, siehe [docs/LABOR-ABGLEICH.md](docs/LABOR-ABGLEICH.md).

## Wechselwirkung

Kein Effekt kennt einen anderen. Jeder meldet je Bild „Reize“ in Weltkoordinaten ([core/reize.js](core/reize.js)): Hitze, Kälte,
Wind, Druckwelle, Wasser, fester Körper. Jeder Empfänger setzt sie mit den Mitteln seines Verfahrens um.

| | | |
|---|---|---|
| ![Brand heizt Rauch](docs/brand-heizt-rauch.png) | ![Laser zündet Gras](docs/laser-zuendet-gras.png) | ![Explosion](docs/explosion-trifft-alles.png) |

Gemessen mit `python werkzeug/pruefen.py wirkung` (Chrome, RTX 5080), brennende Grasszellen nach 3 / 8 / 14 s:
Feuer neben Rauch 9 / 36 / 64, Laser auf Gras 24 / 68 / 123, Explosion neben Gras 6 / 32 / 60.

## Nur was läuft, kostet

Leere Karte: 0 GPU-Übergaben je Sekunde (`python werkzeug/pruefen.py ruhe`); nur der Katalog ist geladen. Der Code eines Effekts kommt beim
ersten Spawn; Entfernen gibt alles frei.

## Einzelne Effekte wiederverwenden

```
node werkzeug/export.mjs liste
node werkzeug/export.mjs gras ../mein-gras
```

Ein Export enthält genau die Dateien des Effekts, den kleinen Kern und eine lauffähige Beispielseite. `python werkzeug/export_pruefen.py`
exportiert jeden Effekt in einen leeren Ordner und lädt ihn: **28 von 28 laufen**. Modulvertrag: [docs/AUFBAU.md](docs/AUFBAU.md).
Der Gasriese ist TypeScript in `vfx/gasriese/quelle/`, gebaut zu `gas.js` mit `node werkzeug/planet_bauen.mjs gasriese`.

## Gemessen (RTX 5080, Chrome, ohne Fenster)

Jeder Effekt allein: 60 fps, 0,7 bis 4,4 ms GPU-Zeit, außer gitterfreies PyroLiquid (15 bis 29 ms, 34 fps). Alle 28 zugleich: 26 fps, keine
GPU-Fehler. Keine Optimierung, keine Hochskalierung. **Auf Handys und integrierten Grafikkarten ist nichts gemessen.**

## Grenzen

- Die Effekte werden von hinten nach vorn übereinandergelegt; es gibt keinen gemeinsamen Tiefenpuffer.
- Die Kopplung nutzt einfache Formen (Kugel, Kapsel), nicht die Simulationsfelder.
- An der Kopplung nehmen nur Feuer, Rauch, PyroLiquid, Laser, Gras, Laser trifft Wand und gitterfreies PyroLiquid teil; die neueren Effekte senden und empfangen noch keine Reize.
- Noch nicht auf der Karte: Handgun, Laser-Untermenü, Schnee, Riesen-Einschlag. Grenzen einzelner Effekte: [docs/LABOR-ABGLEICH.md](docs/LABOR-ABGLEICH.md).

Herkunft: [NOTICE.md](NOTICE.md). Eigener Code: PolyForm Noncommercial 1.0.0 ([LICENSE](LICENSE)); privat, Forschung und Lehre frei mit
Namensnennung, Firmen bitte vorher anfragen, ggf. gegen Gebühr. Das Repository enthält keinen fremden Code: Particles4All (MIT) und die CC0-Himmelsbilder bleiben vorerst nur lokal; ohne sie nutzen die Wasser-Effekte einen eigenen Himmel.
