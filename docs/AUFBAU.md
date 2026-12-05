# Aufbau und Modulvertrag

```
index.html       die eine Seite
core/            Kern: geraet (GPU), welt (Karte, Schleife), reize (Wechselwirkung), kamera, bildkette, ui, panel
vfx/<name>/      ein Effekt je Ordner; vfx/katalog.js ist die Liste (dynamische Importe)
lib/             von Effekten geteilte Löser: kern, physik/gas, physik/koerper, physik/strahl, physik/kopplung, licht, bild
werkzeug/        export, pruefen, export_pruefen, planet_bauen
```

## Ein neuer Effekt

```js
export default {
  radius: 1, platz: 2, faellt: true,                    // faellt: Schwerkraft, Werfen, Druckwellen
  standard: { staerke: 1 },
  regler: [['staerke', 'Stärke', 0, 2, 0.1, 1, 'Erklärung']],   // oder inst.gruppen (Format: core/panel.js)
  async erzeuge(raum, { name, pos, S }) { return new MeinEffekt(raum, name, pos, S); },
};
```

Die Instanz hat `pos`, `radius`, `S` und:

| Methode | Aufgabe |
|---|---|
| `zeichne(enc, kamera, W, H)` | rechnen (wenn `this.physik`) und in eine eigene Textur zeichnen: `rgba16float`, vormultipliziert, HDR. Rückgabe: die Textur oder `null` |
| `frei()` | eigene Zustände schließen; Texturen und Puffer von `raum.gpu.device` werden danach ohnehin zerstört |
| `reize()` *(wahlweise)* | was der Effekt anderen meldet, Format siehe `core/reize.js` |
| `neuAufsetzen()`, `stats()`, `aktionen`, `nachAbgabe()`, `vorFrei()` | wie in den vorhandenen Modulen |

Liefert die Textur schon fertig entwickelte Anzeigewerte, setzt die Instanz `anzeigeWerte = true`.

`raum` gibt: `gpu.device` (verfolgt je Instanz), `dt`, `BODEN`, `sonne`, `licht`, `stufe`, `schwerkraft()`,
`reizeFuer(mitte, halb, max)`, `andere()`, `zeiger`, `kette.vergiss(textur)` (nach jedem Ersetzen der Ausgabetextur).

## Wechselwirkung empfangen

```js
const reize = this.raum.reizeFuer(this.pos, [halbX, halbY, halbZ], 8);   // nur die, die die eigene Box berühren
```

Ein Effekt ohne Nachbarn bekommt eine leere Liste. Beispiele: `vfx/feuer/modul.js` (im Quellen-Shader),
`vfx/pyro/modul.js` (`anschliessen`), `vfx/gras/brand.js`.

## Last

Je Instanz stehen die GPU-Zeiten in der Liste links (`timestamp-query`). Die Schleife hält höchstens ein Bild in Arbeit
(`lib/kern/gpu.js: bildSchleife`) und zeichnet nur, wenn sich etwas bewegt.
