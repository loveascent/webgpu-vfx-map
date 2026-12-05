# Abgleich: alle 37 Einträge des alten Labors (Port 5300) gegen die Karte (Stand 01.12.2026, abends)

Quelle: `PyroLiquid/public/labor.json`. **37 von 37 erledigt: 30 in der Karte, 6 durch eine eigene Fassung ersetzt, 1 entfällt.**
„Ersetzt“ heißt: Der Eintrag wurde nicht übernommen, sondern durch einen eigenen Effekt der Karte abgedeckt (bei Epic-Code ist eine Übernahme nicht erlaubt).
Fremder Code steht nur noch in Particles4All (MIT, eigene `LICENSE`). Wasser, Ozean, Flow, Feuerstrahl und Felsplanet sind seit 01.12. eigener Code. Zusätzlich neu: Felsplanet, Nebelströmung (28 Effekte).

| Nr | Eintrag | Karte | Wie |
|---|---|---|---|
| 1 | Rauch/Feuer-Testraum | ja | die Karte ersetzt ihn |
| 2 | Feuerstrahl WebGPU (Düse, Körper) | ja | „Feuerstrahl“ (eigener Code, Gaslöser der Karte) |
| 3 | Gasriese mit Argh-Volumen v1.2.0 | ja | neuere Fassung als „Gasriese + Argh“ |
| 4 | Sahne im Kaffee v0.1 (2D) | ersetzt | durch „Tasse“ (3D); 2D-Schalter fehlt |
| 5 | Kaffee und Sahne v0.2 (3D) | ja | „Tasse (Kaffee und Sahne)“, befüllbar; Flüssigkeit nur Kaffee oder Wasser |
| 6 | Laser trifft Wand v0.1 | ja | „Laser trifft Wand“ |
| 7 | Mond zerschneiden v0.1 | ja | „Laser + Mond“ |
| 8 | Raketenstart v0.1 (Niagara-HLSL) | ersetzt | Epic-Code darf nicht öffentlich; eigene „Raketenstart“ (PyroLiquid) ist drin |
| 9 | Raketenstart v0.2 PyroLiquid | ja | „Raketenstart“ |
| 10 | v0.3 gitterfrei | ja | „PyroLiquid gitterfrei“ |
| 11 | Ball-Raum v0.1 | ja | Feuer, Rauch, „Wasser (WaterBall)“ |
| 12 | Planeten-Labor v0.1 | ja | „Vulkan, Bombe, Einschlag“ und „Wasserkugel (Teilchen)“ |
| 13 | Euler-Gas v0.1 | ja | „Wasserkugel (Euler-Gas)“ |
| 14 | Bühne v0.1 | ja | „Formel-Bühne“; Laser-Zielen per Maus entfällt |
| 15 | Euler-Gas v0.2 mit Glas | ja | „Wasserkugel (Euler-Gas)“ mit Glas (nur in der Tasse) |
| 16 | Planeten-Labor v0.2 mit Glas | ja | Euler mit Glas und „Wasserkugel (Teilchen)“ |
| 17 | Gitterfrei: Vermengung = Feuer | ja | „PyroLiquid gitterfrei“ |
| 18 | PyroLiquid 9 Szenen | ja | alle 9 |
| 19 | Feuerstrahl auf Schild, 12 Niagara-Verfahren (three.js) | ja | die WebGPU-Fassung desselben Originals, „Feuerstrahl“ |
| 20 | Gas-Kern PyroFluid | ersetzt | Epic-HLSL; ersetzt durch eigene „Explosion“ und „Raketenstart“ |
| 21 | Gas-Kern Niagara | ersetzt | Epic-HLSL; ersetzt durch eigene „Explosion“ |
| 22 | Gas-Kern erster Löser | ersetzt | Epic-HLSL; ersetzt durch eigenes „Feuer“ |
| 23 | Laser trifft Wand: Rauch und Feuer | ja | „Laser trifft Wand“ |
| 24 | Todesstern schneidet Mond | ja | „Laser + Mond“ |
| 25 | Formel-Bühne | ja | „Formel-Bühne“ (5 Szenen) |
| 26 | Cream in Coffee | ersetzt | durch „Tasse“ |
| 27 | Kaffee und Sahne 3D | ja | „Tasse“ |
| 28 | WaterBall (MLS-MPM) | ja | „Wasser (WaterBall)“ (eigener MLS-MPM-Kern `lib/mpm`) |
| 29 | WebGPU-Ocean | ja | „Ozean“ (nur MLS-MPM, ohne SPH) |
| 30 | Flow | ja | „Flow“ (eigener Kern `lib/mpm`; Idee von Holtsetio, kein Code); Beleuchtung nur eine Näherung |
| 31 | Particles4All | ja | „Particles4All“ (nur Teilchenanzeige, ohne Oberfläche) |
| 32 | Wasserkugel-Labor | ja | „Wasserkugel (Teilchen)“ (nur Oberflächenverfahren V1) |
| 33 | Wasserkugel-Labor Euler | ja | „Wasserkugel (Euler-Gas)“ |
| 34 | Ball-Raum: Feuer- und Wasserball | ja | Feuer, Rauch, Wasser |
| 35 | Arghanion-Gasriese | ja | „Gasriese + Argh“ |
| 36 | Gasplanet v0.4 | ja | „Gasriese + Argh“ |
| 37 | Strahl-Effekte Übersicht | entfällt | im Labor defekt; die Karte ist die Übersicht |

**Bekannte Einschränkungen:** Ozean ohne SPH; Particles4All ohne Oberfläche (die Quelle ist Position Based Fluids, die Karte zeigt die Teilchen); Wasserkugel nur Oberflächenverfahren V1, Volumenverfahren V2 ungetestet;
Tasse nur Kaffee oder Wasser, ohne 2D-Schalter; Formel-Bühne ohne Laser-Zielen per Maus, Rauch an den Boxwänden flach abgeschnitten; Flow ohne Betonkasten, Schatten und Bloom;
keiner der neuen Effekte sendet oder empfängt schon Reize. Gemessen ist nur auf der RTX 5080.
