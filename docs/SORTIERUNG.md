# Sortierung aller VFX (Stand 01.12.2026, abends)

**Aktueller Stand: 28 Effekte, alle 37 Laboreinträge abgedeckt, siehe [LABOR-ABGLEICH.md](LABOR-ABGLEICH.md).** Die folgenden Abschnitte sind der Stand vom Nachmittag.

**Stand der Karte (Nachmittag):** 17 Effekte, alle einzeln, zusammen, einzeln exportiert und mit Wechselwirkung geprüft (`werkzeug/pruefen.py`, `export_pruefen.py`).
Erledigt aus Gruppe 1: PyroLiquid (9 Szenen + Milch), gitterfrei, Feuer, Rauch, Laser + Mond, Laser trifft Wand, Gras, Ereignisse (Vulkan, Bombe, Einschlag), Gasriese + Argh.
**Noch offen aus Gruppe 1:** Euler-Wasserkugel und Glas, Formel-Bühne, Ball-Raum-Reste (Wasser- und Feuerball sind bis auf Feuer/Rauch nicht einzeln übernommen), Laser-Untermenü mit den übrigen Versionen.
**Erledigt am 01.12. (Gruppe 3 nach eigenem Code):** Wasser, Ozean, Flow, Feuerstrahl, Felsplanet; Nebelströmung neu. **Offen:** Particles4All (eigene PBF-Fassung), Schnee (die Quelle ist Apache-2.0-Übersetzung, Neuschreiben nach Stomakhin 2013), Riesen-Einschlag (Planeten-Kino, fremd und WebGL), Wasserkugel (Kern „nach dem Vorbild matsuoka-601“, prüfen).
**Nicht eingebaut, liegen unfertig außerhalb des Repos (`webgpu-vfx-gruppe3/unfertig`):** Handgerät, Körper.

Ziel: alles in diese Karte (Port 5320). Kein Neubau, keine Korrekturen, kein Feintuning. Nur Fremdcode wird ersetzt.
Die Kommentare des Auftraggebers stehen bei dem Eintrag, zu dem sie gehören. Wo ein Kommentar eine spätere Bauaufgabe ist, steht er auch unten im Rückstau; er wird erst nach dem Sortieren gelesen.

- **Gruppe 1**: reines WebGPU und eigener Code. Kommt unverändert in die Karte.
- **Gruppe 2**: eigener Code, aber noch nicht WebGPU. Wird danach in WebGPU geschrieben.
- **Gruppe 3**: enthält Fremdcode. Wird zuerst in eigenen Code geschrieben, dann in die Karte. Bis dahin nicht veröffentlichen.

## Gruppe 1: reines WebGPU, eigener Code

| Eintrag | Quelle | Kommentar des Auftraggebers |
|---|---|---|
| PyroLiquid, 9 Szenen (Milch, Nebel, Flammenwerfer, Napalm, Explosion, Rakete, Vulkan, Atompilz, Planet) | `PyroLiquid/public/pyro` | „Beim Anklicken laggt es zu Tode, viele Unterfunktionen dürfen nicht verloren gehen; vermutlich im 5320 schon großteils gefixt.“ Schon in der Karte. |
| Gitterfrei, Feuer und Rauch als Flüssigkeit | `PyroLiquid/public/pyro/frei`, `vfx/gitterfrei` | „Hatten wir irgendwo schon auf fps gefixt.“ → die schnellere Fassung suchen, nicht neu bauen. |
| Feuer, Rauch (Kugel) | `vfx/feuer` | Schon in der Karte. |
| Laser + Mond | `vfx/laser`, `lib/laser` | „Todesstern lässt sich mit Doppelklick nicht zentrieren.“ „Schon wieder ein anderer Laser.“ |
| Laser trifft Wand (Mehrgitter-Druck, Abtrag, Glut) | `Fluid-Gas-Planet/effekte/laser-wand`, `vfx/laserwand` | „Hat die beste Optik allen Rauches. Keine fps-Optimierung. Soll in 5320 spawnbar sein, gern mit Handgun. Wir haben gut 10 Laser-Versionen, die im Untermenü durchschaltbar sein sollen, sonst Überblick und Code verloren.“ |
| Gras | `vfx/gras` | Schon in der Karte. |
| Ball-Raum (alles ohne Fremdcode) | `Fluid-Gas-Planet/ballraum` | „Alles rein, was kein Fremdcode ist.“ Teile mit Niagara-Abgleich (`feuerball.js`) prüfen. |
| Euler-Gas mit Glas, Wasserkugel Euler | `planet-3d-labor/wasserkugel-labor/euler.html`, `Liquid/module/glas` | „Euler-Gas Glas ist okay als Glas.“ „5400 hat die besseren Gläser, dessen Code nehmen, falls neuer.“ |
| Ereignis-Labor (Vulkan, Bombe, Einschlag, Kanne) | `planet-3d-labor/ereignis-labor` | „Interessante Kanne, kenne ich gar nicht, kommt auch auf 5320.“ |
| Formel-Bühne | `Formel-Buehne` | „Mehrere Versionen in einem Paket, durcheinander; schauen, wohin sie sortiert werden müssen.“ Mehrere Laser darin (Bühne v0.1) → ins Laser-Untermenü. |
| Gasriese + Argh (neueste Fassung mit fps und repariertem Argh) | `procedural-planets*` (Zweige argh, fps, vorab) | „1.2 sieht top aus, wir haben irgendwo eine neuere Fassung. Sternenhintergrund soll in 5320 als Hintergrund wählbar sein, neben dem Gitter.“ |

## Gruppe 2: eigener Code, noch nicht reines WebGPU

| Eintrag | Quelle | Kommentar |
|---|---|---|
| Kaffee und Sahne 3D | `Fable52-Demos` (WebGL2) | „Wir haben massenhaft bessere Tassen. In 5320 soll eine Tasse stehen, die man beliebig füllen kann.“ |
| Fluid-Gas-Planet-Welt (`src/engine`, three.js, 133 Dateien) | `Fluid-Gas-Planet` | Port 5197. „Sieht irgendwie besser aus als 5174, vielleicht ein Regler oder eine Codezeile anders.“ → Unterschied zu `procedural-planets` (5174) vergleichen, nicht raten. |
| Atrium-Teile mit three.js | `Atrium` | nur falls ein Effekt davon gebraucht wird |

## Gruppe 3: enthält Fremdcode

| Eintrag | Fremdanteil | Kommentar |
|---|---|---|
| Feuerstrahl WebGPU (Düse, Körper per Maus) | Port von lejrimostfa (MIT), Licht/Beleuchtung | „Schon 50 % mein Code; Fremdanteile wie das Licht entfernen, dann hier einfügen.“ |
| Gas-Kern (PyroFluid, Niagara, erster Löser) | Epic-HLSL übersetzt | „Kommt in 5320.“ Erst Epic-Anteile durch eigenen Code ersetzen. |
| Raketenstart v0.1 (Euler-Gas nach Niagara-Fluids-HLSL) | Epic-HLSL | „Sieht gut aus.“ |
| Wasser (WaterBall, Ocean, Flow) | matsuoka-601 und holtsetio, MIT | |
| Particles4All | matsuoka-601, MIT | „Hätte ich gern in einer eigenen Version.“ |
| Schnee | threejs-particles, Apache-2.0 | |
| three.js-Feuerstrahl (Lej), 12 Niagara-Verfahren | lejrimostfa, MIT | |
| Felsplanet, Lava-, Eis-, Mond-Planet (`procedural-planets/src/rocky`, einsatzbereit in `webgpu-vfx-gruppe3/felsplanet`) | Simplexrauschen (Ashima Arts / Gustavson, MIT), Hash without Sine (Hoskins, MIT), Nachbau von colordodge ProceduralPlanet (WTFPL); Idee Erosion aus zwei Shadertoys | Läuft schon in der Karte, darf aber erst nach dem Ersetzen dieser Teile hinein. |
| force-field-vfx-threejs (5199) | nicht von ihm | „Nicht meins und nicht gut genug, höhere Ansprüche.“ → verwerfen |

## Verworfen oder nicht einsortiert

- „Sahne im Kaffee v0.1, Stable Fluids 2D“: „Wurde mit kaum 2k Token geschrieben, gehört eigentlich in den Müll. Bräuchte einen Tassenkörper.“ Nicht einsortiert.
- „Strahl-Effekte Übersicht“: im Labor als defekt markiert, nicht einsortiert.
- Port 5300 (Rauch/Feuer-Testraum): „Wird nicht mehr gebaut, 5320 hat schon die einheitliche 3D-Welt.“ Nur noch Quelle.
- Port 5400 (Liquid): Kartenversuch ist schlechter als 5320. Nur die Gläser übernehmen.

## Rückstau (Bauaufträge, erst nach der Sortierung)

- Leistung: 9 Effekte gleichzeitig = 41–52 fps auf der RTX 5080; keine fps-Optimierung, keine Hochskalierung.
- Optik ist roh.
- Hintergrund der Karte wählbar: Gitter oder Sternenhimmel.
- Befüllbare Tasse als Objekt auf der Karte.
- Handgun zum Spawnen von Lasern; die rund 10 Laser-Versionen im Untermenü.
- Todesstern: Doppelklick zentriert nicht.
- PyroLiquid: Lag beim Anklicken prüfen.
- Gitterfrei: schnellere (fps-gefixte) Fassung finden.
- Gasriese: neueste Fassung mit fps und repariertem Argh finden.
- Gruppen 2 und 3 abarbeiten.
- **Optik und Oberfläche (Auftraggeber 01.12.: „extrem banal und langweilig, wir hatten schon viel bessere CSS“):** nicht neu schreiben, sondern vorhandenes Besseres übernehmen.
  Befund: Die Karte nutzt vom Atrium-Kit nur die CSS-Dateien (byte-gleich mit `procedural-planets-vorab/demo/verfahren/_kit`); dort gibt es zusätzlich `glass.js`, `icons.js`, `kit.js`, die die Karte nicht nutzt.
  Weitere Fundorte der besseren Optik, vor dem Bauen vergleichen: Sonnensystem-Oberfläche (`procedural-planets*/src/welt/oberflaeche`, `src/shell.css`), `Liquid/liquid.css` (Glas, Planeten-CSS), `Atrium/`.
  3D-Raum: Gitterboden und Verlauf sind roh; Sternenhimmel als Hintergrund wählbar (siehe oben).
