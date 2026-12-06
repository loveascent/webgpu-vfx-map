# WebGPU VFX Map

[English](README.md) · **Deutsch**

### ▶ [Live-Demo: läuft im Browser, ohne Download](https://loveascent.github.io/webgpu-vfx-map/)
Braucht einen Browser mit WebGPU (Chrome oder Edge am PC).

![Alle Effekte auf einer Karte](docs/karte.png)

32 Echtzeit-Effekte auf **einer** 3D-Karte, zu 100 % WebGPU: kein WebGL, kein three.js, keine Pakete. Die Effekte wirken aufeinander.
Was nicht auf der Karte steht, wird weder geladen noch gerechnet.

## Starten

`START.cmd` doppelklicken, oder `node server.mjs` und <http://127.0.0.1:5320/> in Chrome mit WebGPU öffnen.

## Effekte

Feuer, Rauch, PyroLiquid (Gitter: Flammenwerfer, Napalm, Explosion, Rakete, Atompilz, Vulkan, Bodennebel, Wolkenplanet, Milch in Tee;
gitterfrei: Wirbelteilchen), Laser + Mond, Laser trifft Wand, schneidbarer Mond / Betonwand / Würfel, Vulkan / Bombe / Einschlag auf dem Planeten, Gasriese mit schaltbarem
Argh-Volumen, Gras, Wasser (WaterBall, Ozean, Wasserkugel), Euler-Wasserkugel mit Glas, Flow, Feuerstrahl,
befüllbare Tasse (Kaffee und Sahne), Formel-Bühne. Alle 37 Einträge des alten Labors sind abgedeckt, siehe [docs/LABOR-ABGLEICH.md](docs/LABOR-ABGLEICH.md).

## Effektauswahl

**＋ Effekte** in der Leiste klappt die Auswahl als Seitenfenster links ein und aus (Vorschaubild, Zähler „n× auf der Karte“, Suche; Klick setzt den
Effekt, das Fenster bleibt offen). Es ist dasselbe Fenster wie das Feintuning: am Kopf ziehen und frei ablegen, am Rand einrasten, ⇥ tauscht
links/rechts, ▾ klappt den Inhalt zu, Größe an der Ecke; Lage und Größe bleiben gespeichert, die Feintuning-Karte weicht ihm aus.
Körper, Planeten und Laser sind als „Modell“ gekennzeichnet (nicht im echten Maßstab); unter „Welt & Grafik“ gibt es eine Maßlatte (1,8 m).

## Schneiden

Katalogeintrag **Laser + 4-m-Würfel**. Unten liegt die Waffenleiste, einen Modus braucht es nicht: auf einem Körper drücken benutzt das
Werkzeug, daneben ziehen dreht die Kamera, den Todesstern selbst ziehen verschiebt ihn.

- **Schneiden:** drücken und ziehen, der Strahl schneidet der Maus nach (in Blickrichtung durch; unter „Fein“ auch entlang des Strahls).
- **Zeichnen:** Linie oder Muster auf den Körper malen, beim Loslassen fährt der Strahl sie ab.
- **Angriff:** Körper anklicken; Muster (Gitter, Stern, Spirale) Runde um Runde, bis er zerlegt ist.
- **Greifen:** Körper bewegen oder werfen. **Stopp** bricht ab, **Neu** stellt den Körper wieder her.
- Waffe: Todesstern oder Handlaser. Vorn nur Stärke, Breite, Tempo und drei Voreinstellungen (Skalpell, Trennschnitt, Brecheisen);
  alles Weitere im Feintuning unter „Fein“. **L** (Zielmodus) gibt es weiterhin.

Material verschwindet nur dort, wo der Strahl es überstreicht. Erst wenn es wirklich nicht mehr zusammenhängt, wird jedes Stück ein eigener
Starrkörper: es kippt, rutscht, fällt und stößt an. Die Physik rechnet [Rapier](https://rapier.rs) (Apache-2.0); er liegt nur lokal unter
`lib/extern/rapier/` (aus dem npm-Paket `@dimforge/rapier3d-compat` 0.12.0: `rapier.es.js` und `LICENSE`). Ohne ihn trennt der Schnitt
weiterhin, die Stücke fallen nur nicht. Ein ruhender, kalter Körper kostet keine Rechenzeit.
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
exportiert jeden Effekt in einen leeren Ordner und lädt ihn: **31 von 32 laufen** (dem Gasriesen-Export fehlt seine Menü-Stildatei). Modulvertrag: [docs/AUFBAU.md](docs/AUFBAU.md).
Der Gasriese ist TypeScript in `vfx/gasriese/quelle/`, gebaut zu `gas.js` mit `node werkzeug/planet_bauen.mjs gasriese`.

## Gemessen (RTX 5080, Chrome, ohne Fenster)

Jeder Effekt allein: 60 fps, 0,7 bis 4,4 ms GPU-Zeit, außer gitterfreies PyroLiquid (15 bis 29 ms, 34 fps). Alle 32 zugleich: 21 bis 23 fps.
Keine Hochskalierung. 4-m-Würfel bei 2560×1440 ohne Bildraten-Deckel: ganz 161 bis 173 fps, im Angriff mit rund 30 Brocken 125 bis 170 fps (mit Flammen und Staub am Einschlag),
in Ruhe 0 GPU-Übergaben. **Auf Handys und integrierten Grafikkarten ist nichts gemessen.**

## Grenzen

- Feste Körper und Boden verdecken je Pixel; Effekt gegen Effekt und Effekt gegen Strahl rechnen mit einer Kugel je Effekt.
- Funken und Staub sind freie Teilchen; das Rauchgitter gibt es nur noch auf Wunsch („Rauch“ unter Fein). Der Boden ist nicht schneidbar;
  höchstens 48 Körper und Stücke, was darüber hinausgeht, zerfällt zu Staub. Ein ausgeschnittenes Prisma kann in seiner Fuge stecken bleiben
  (Reibung; „Brecheisen“ stößt stärker).
- Die Kopplung nutzt einfache Formen (Kugel, Kapsel), nicht die Simulationsfelder.
- An der Kopplung nehmen nur Feuer, Rauch, PyroLiquid, Laser, Gras, Laser trifft Wand und gitterfreies PyroLiquid teil; die neueren Effekte senden und empfangen noch keine Reize.
- Noch nicht auf der Karte: Schnee, Riesen-Einschlag. Grenzen einzelner Effekte: [docs/LABOR-ABGLEICH.md](docs/LABOR-ABGLEICH.md).

Herkunft: [NOTICE.md](NOTICE.md). Eigener Code: PolyForm Noncommercial 1.0.0 ([LICENSE](LICENSE)); privat, Forschung und Lehre frei mit
Namensnennung, Firmen bitte vorher anfragen, ggf. gegen Gebühr. Das Repository enthält keinen fremden Code: Particles4All (MIT) und die CC0-Himmelsbilder bleiben vorerst nur lokal; ohne sie nutzen die Wasser-Effekte einen eigenen Himmel.
