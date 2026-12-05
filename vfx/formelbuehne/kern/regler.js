// Reglersystem: EINE Quelle der Wahrheit für jede Formel.
// Ein Steckbrief (formeln/**/x.js) beschreibt Formel, Quelle, Ort im Ablauf und seine Regler.
// Daraus entstehen automatisch: (1) die WGSL-Struktur R.<id>.<regler>, (2) der Uniform-Puffer, (3) die Formelkarte im Panel.
//
// Regler-Zeile: [schlüssel, symbol, min, max, standard, regelt, schritt?]

export class Reglerwerk {
  constructor(steckbriefe) {
    this.briefe = steckbriefe;
    this.ort = new Map();          // 'id.schluessel' -> Float-Index im Puffer
    this.werte = new Map();        // 'id.schluessel' -> aktueller Wert
    let i = 0;
    for (const b of steckbriefe) {
      const n = b.regler.length;
      b.regler.forEach(([k, , , , std], j) => { this.ort.set(`${b.id}.${k}`, i + j); this.werte.set(`${b.id}.${k}`, std); });
      i += Math.max(4, Math.ceil(n / 4) * 4);   // jede Formel-Struktur auf 16 Byte runden (WGSL-Uniform-Regel)
    }
    this.daten = new Float32Array(Math.max(4, i));
    for (const [k, v] of this.werte) this.daten[this.ort.get(k)] = v;
  }

  /** WGSL-Text: struct R_<id> {...}; struct Regler {...}; var<uniform> R */
  wgsl(gruppe = 0, bindung = 0) {
    let s = '';
    for (const b of this.briefe) {
      const felder = b.regler.map(([k]) => `${k}: f32`);
      while (felder.length % 4 || felder.length === 0) felder.push(`_f${felder.length}: f32`);
      s += `struct R_${b.id} { ${felder.join(', ')} }\n`;
    }
    s += `struct Regler { ${this.briefe.map(b => `${b.id}: R_${b.id}`).join(', ')} }\n`;
    s += `@group(${gruppe}) @binding(${bindung}) var<uniform> R: Regler;\n`;
    return s;
  }

  get(pfad) { return this.werte.get(pfad); }
  set(pfad, wert) {
    if (!this.ort.has(pfad)) throw new Error(`Regler unbekannt: ${pfad}`);
    this.werte.set(pfad, wert);
    this.daten[this.ort.get(pfad)] = wert;
  }
  /** Ganze Szene setzen: { 'auftrieb.beta': 1.2, ... }; nicht genannte Regler gehen auf Standard. */
  szene(werte) {
    for (const b of this.briefe) for (const [k, , , , std] of b.regler) this.set(`${b.id}.${k}`, std);
    for (const [k, v] of Object.entries(werte)) this.set(k, v);
  }
}
