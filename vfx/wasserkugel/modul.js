// VFX „Wasserkugel (Teilchen)“: MLS-MPM-Flüssigkeit als Kugel im Raum (Milch in Tee, Öl und Wasser) und als Planet mit Ozean, Gashülle, Mond- und Asteroideneinschlag.
// Eigener Code des Auftraggebers (planet-3d-labor/wasserkugel-labor, MLS-MPM nach Hu et al. 2018 und matsuoka-601/Splash und WaterBall, MIT, siehe LICENSE).
// Löser, Bildschicht und Szenen stehen unverändert in shader.js und kern.js (erzeugt von bauen.mjs aus dem Labor); hier nur der Modulvertrag:
// Kamera und Sonne von der Karte, Bild als rgba16float (Anzeigewerte, vormultipliziert) mit transparentem Hintergrund.
// Weggelassen gegenüber dem Labor: Bedienoberfläche, Orbit-Kamera, Maus-Stab, Messwerk, Tassen-Szenen und die Marker-Verfahren V3–V6 (nur V1 Oberfläche).
// WECHSELWIRKUNG (core/reize.js): meldet Wasser (kühlt Gas, löscht Feuer und brennendes Gras).
import { baueKern } from './kern.js';

// Stufen des Labors (Altes Handy, Gutes Handy, Laptop, Gaming-PC) auf die Stufen der Karte
const STUFEN = { niedrig: { nt: 300000, n: 50000, G: 60, rs: 0.45, ls: 16, sub: 1 }, mittel: { nt: 700000, n: 120000, G: 72, rs: 0.6, ls: 22, sub: 1 },
  hoch: { nt: 2000000, n: 300000, G: 96, rs: 0.8, ls: 30, sub: 2 }, ultra: { nt: 4000000, n: 600000, G: 112, rs: 1, ls: 36, sub: 2 } };
const STANDARD = { groesse: 1, szene: 'mond', ambK: 1, gmul: 1 };
const KUGEL = 0.26;                       // Körperradius im Labor ≈ 0.26 · Gitterweite

export default {
  radius: 1.3, platz: 3, faellt: false,
  standard: STANDARD,
  erzeuge: async (raum, v) => { const w = new Wasserkugel(raum, v); await w.baue(); return w; },
};

class Wasserkugel {
  constructor(raum, v) {
    this.raum = raum; this.dev = raum.gpu.device; this.name = v.name; this.pos = [...v.pos]; this.vel = [0, 0, 0]; this.anzeigeWerte = true;
    this.standard = { ...STANDARD }; this.S = { ...STANDARD, ...v.S }; this.radius = this.S.groesse * 1.3; this.b = 0; this.h = 0;
  }
  async baue() {
    const T = { ...(STUFEN[this.raum.stufe] ?? STUFEN.mittel) };
    this.out = { cw: 640, ch: 360 };
    this.kern = await baueKern(this.dev, T, this.out);
    this.kern.setScene(this.S.szene); this.kern.S.ambK = this.S.ambK; this.kern.S.gmul = this.S.gmul;
  }
  reize() { return [{ a: [...this.pos], r: this.radius, nass: 1, T: 290, art: 'Wasser' }]; }
  stats() { return `${((this.kern?.S.N ?? 0) / 1000).toFixed(0)}k Teilchen · ${this.kern?.G ?? 0}³`; }
  neuAufsetzen() { this.kern.setScene(this.S.szene); }

  zeichne(enc, k, W, H) {
    const K = this.kern, G = K.G, S = K.S, w = Math.max(64, W), h = Math.max(64, H);
    this.radius = this.S.groesse * 1.3;
    if (w !== this.b || h !== this.h) { K.neuGroesse(w, h, (t) => this.raum.kette.vergiss(t)); this.b = w; this.h = h; }
    const s = this.S.groesse / (KUGEL * G), c = G / 2;                                  // Meter je Gitterzelle; Mitte des Gitters über pos
    const zu = (q) => [c + (q[0] - this.pos[0]) / s, c + (q[1] - this.pos[1]) / s, c + (q[2] - this.pos[2]) / s];
    const auge = zu(k.pos), v = k.vor, ziel = [auge[0] + v[0], auge[1] + v[1], auge[2] + v[2]];
    K.setzeKamera(auge, ziel, k.oben, k.fov, Math.max(G * 8, Math.hypot(auge[0] - c, auge[1] - c, auge[2] - c) + G * 3));
    const so = this.raum.sonne, l = Math.hypot(...so) || 1;
    S.L = [so[0] / l, so[1] / l, so[2] / l]; S.paused = !this.physik;
    K.frame(Math.min(this.raum.dt, 0.1), enc);
    const aus = K.RT.out;
    if (aus !== this.aus) { this.raum.kette.vergiss(this.aus); this.aus = aus; }
    return aus;
  }

  get gruppen() {
    const d = this.standard, r = (k, name, min, max, schritt, info) => ({ k, name, min, max, schritt, wert: d[k], info });
    return [{ id: 'wasserkugel', titel: 'Wasserkugel', quelle: 'Wasserkugel-Labor (eigener Code, MLS-MPM)', offen: true,
      wahl: [{ k: 'szene', name: 'Szene', optionen: [['mond', 'Mond trifft Planet'], ['asteroid', 'Asteroid durch Gashülle'], ['milchtee', 'Wasserkugel (Milch in Tee)'], ['oel', 'Öl und Wasser']], wert: d.szene }],
      regler: [r('groesse', 'Größe (m)', 0.4, 3, 0.05, 'Radius der Hauptkugel in Metern.'), r('gmul', 'Gravitation (x)', 0.3, 3, 0.05, 'Eigengravitation der Planeten-Szenen: höher = festerer Planet, schnellerer Einschlag.'),
        r('ambK', 'Umgebungslicht (x)', 0, 4, 0.05, 'Streulicht der Nachtseite.')] }];
  }
  set(k, v) {
    if (k === 'szene') { this.S.szene = v; this.kern.setScene(v); this.kern.S.ambK = this.S.ambK; this.kern.S.gmul = this.S.gmul; return; }
    this.S[k] = +v; if (k === 'ambK' || k === 'gmul') this.kern.S[k] = +v;
  }
  frei() { this.raum.kette.vergiss(this.aus); }
}
