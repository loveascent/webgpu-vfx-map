// Welt-Uniform: alles, was kein Regler ist, aber jeder Pass braucht (Zeit, Gitter, Kamera, Geometrie, Strahl).
// Jedes Feld ist ein vec4f → keine Ausrichtungs-Fallen. Reihenfolge NUR hier festlegen, WGSL wird daraus erzeugt.
const FELDER = [
  'zeit',      // x = t [s], y = Δt [s], z = Bildnummer, w = Schrittzahl
  'gitter',    // x = N Zellen je Achse, y = h Zellgröße [m], z = 1/N, w = Druck-Iterationen
  'boxMin',    // xyz = Ecke der Simulationsbox [m]
  'boxMax',    // xyz = gegenüberliegende Ecke [m]
  'kamPos', 'kamVor', 'kamRechts', 'kamOben',   // Kamera; kamVor.w = Brennweite
  'bild',      // x,y = Pixel, z = Volumen-Schritte, w = Schatten-Schritte
  'sonne',     // xyz = Richtung ZUR Sonne, w = Stärke
  'himmel',    // xyz = Himmelsfarbe, w = 1 Weltraum (Sterne) / 0 Erde
  'schwere',   // xyz = Mittelpunkt (radial) bzw. Richtung (gleichförmig), w = Modus 0 gleichförmig / 1 radial
  'strahlA',   // xyz = Laser-Austritt, w = an (1) / aus (0)
  'strahlB',   // xyz = Treffpunkt H, w = Laufzeit an diesem Punkt [s]
  'strahlN',   // xyz = Flächennormale bei H, w = Farbton [0..1]
  'quelle',    // xyz = Ort einer Punktquelle (Vulkan/Explosion), w = Stoß (1 = jetzt zünden)
  'kugel',     // xyz = Mittelpunkt, w = Radius (0 = keine)
  'boden',     // x = Höhe y0, w = an
  'kegel',     // xyz = Spitze, w = Höhe (0 = kein Vulkankegel)
];
export const WELT_FELDER = FELDER;

export class Welt {
  constructor() {
    this.daten = new Float32Array(FELDER.length * 4);
    this.index = Object.fromEntries(FELDER.map((n, i) => [n, i * 4]));
  }
  set(name, x = 0, y = 0, z = 0, w = 0) {
    const i = this.index[name];
    if (i === undefined) throw new Error(`Weltfeld unbekannt: ${name}`);
    this.daten.set([x, y, z, w], i);
  }
  get(name) { const i = this.index[name]; return Array.from(this.daten.subarray(i, i + 4)); }
  wgsl(gruppe = 0, bindung = 1) {
    return `struct Welt { ${FELDER.map(n => `${n}: vec4f`).join(', ')} }\n@group(${gruppe}) @binding(${bindung}) var<uniform> W: Welt;\n`;
  }
}
