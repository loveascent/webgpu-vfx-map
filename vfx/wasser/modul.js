// VFX „Wasser“: frei fliegender Wasserball, MLS-MPM-Flüssigkeit (lib/mpm/kern.js: Hu et al. 2018, Tait-Zustandsgleichung) mit Screen-Space-Oberfläche
// (lib/mpm/flaeche.js: van der Laan et al. 2009). Eigener Code. Teilchenkugel im Kasten, die Schwere zieht zur Kastenmitte, die Maus stößt das Wasser.
// Die Kamera kommt von der Karte; das Bild ist rgba16float, vormultipliziert, Hintergrund transparent (nur Wasser hat Alpha).
// WECHSELWIRKUNG (core/reize.js): meldet Wasser (kühlt Gas, löscht Feuer und brennendes Gras). Druckwellen schieben den Ball (core/welt.js).
import { MpmKern, fuelleKugel } from '../../lib/mpm/kern.js';
import { Flaeche } from '../../lib/mpm/flaeche.js';
import { himmelWuerfel } from '../../lib/mpm/himmel.js';
import { Zeigerpunkt } from '../../lib/mpm/zeiger.js';

const KASTEN = 60, MITTE = KASTEN / 2, KUGEL = 20, MAUS_R = 6, KAPAZITAET = 100000;   // Zellen: Kasten 60³, Kugel Radius 20
const C0 = 60, GAMMA = 7;                                                           // Schallgeschwindigkeit der Zustandsgleichung (Zellen/s), Exponent
const STUFEN = { niedrig: { aufl: 0.4, teilchen: 15000 }, mittel: { aufl: 0.6, teilchen: 35000 }, hoch: { aufl: 0.85, teilchen: 60000 }, ultra: { aufl: 1, teilchen: 100000 } };
const STANDARD = { groesse: 1.1, teilchen: 35000, licht: 1, dichte: 0.12, maus: 1, kugeln: 0 };

export default {
  radius: 1.1, platz: 2.2, faellt: true,
  standard: STANDARD,
  erzeuge: async (raum, v) => { const w = new Wasserball(raum, v); await w.laden(); return w; },
};

class Wasserball {
  constructor(raum, v) {
    this.raum = raum; this.dev = raum.gpu.device; this.name = v.name;
    this.pos = [...v.pos]; this.vel = [...(v.vel ?? [0, 0, 0])]; this.start = [...v.pos];
    this.standard = { ...STANDARD }; this.S = { ...STANDARD, ...v.S }; this.radius = this.S.groesse;
    this.b = 0; this.h = 0; this.zp = new Zeigerpunkt(); this.nAkt = 0; this.abstand = 1;
  }
  async laden() {
    const d = this.dev;
    [this.kern, this.flaeche, this.himmel] = await Promise.all([MpmKern.erzeuge(d, { gitter: [KASTEN, KASTEN, KASTEN], kapazitaet: KAPAZITAET, name: this.name }),
      Flaeche.erzeuge(d, { name: this.name }), himmelWuerfel(d)]);
    const p = this.kern.p;
    Object.assign(p, { steif: C0 * C0 / GAMMA, gamma: GAMMA, visk: 0.4, vmax: 90, zug: 0.08 * C0 * C0 / GAMMA, mausRate: 30, schwereArt: 1, schwere: [MITTE, MITTE, MITTE], schwereBetrag: 20, mausRadius: MAUS_R });
    this.flaeche.setzeTeilchen(this.kern.ort);
    this.setzeBall();
  }
  get stufenWerte() { return STUFEN[this.raum.stufe] ?? STUFEN.mittel; }
  get teilchenZiel() { return Math.round(Math.min(this.S.teilchen, this.stufenWerte.teilchen, KAPAZITAET)); }

  /** Kugel aus Teilchen im Kasten; Masse so, dass das Gitter die Ruhedichte 1 hat */
  setzeBall() {
    const { orte, abstand } = fuelleKugel([MITTE, MITTE, MITTE], KUGEL, this.teilchenZiel, 0.3);
    const n = orte.length / 3;
    this.kern.p.masse = (4 / 3) * Math.PI * KUGEL ** 3 / n;
    this.kern.setzeTeilchen(orte);
    this.abstand = abstand; this.nAkt = this.teilchenZiel;
  }
  reize() { return [{ a: [...this.pos], r: 0.85 * this.radius, nass: 1, T: 290, art: 'Wasser' }]; }
  stats() { return this.kern ? `${this.kern.anzahl.toLocaleString('de')} Teilchen` : 'lädt …'; }
  neuAufsetzen() { this.pos = [...this.start]; this.vel = [0, 0, 0]; this.setzeBall(); }

  zeichne(enc, k, W, H) {
    const d = this.dev, a = this.stufenWerte.aufl, b = Math.max(16, Math.round(W * a)), h = Math.max(16, Math.round(H * a));
    this.radius = this.S.groesse;
    if (b !== this.b || h !== this.h) {
      this.raum.kette.vergiss(this.bild); this.bild?.destroy();
      this.bild = d.createTexture({ label: `${this.name}: Bild`, size: [b, h], format: 'rgba16float', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
      this.flaeche.bauen(b, h, this.himmel.ansicht); this.b = b; this.h = h;
    }
    if (this.teilchenZiel !== this.nAkt) this.setzeBall();
    const s = this.radius / KUGEL;                                          // Meter je Gitterzelle
    const zuSim = (q) => [MITTE + (q[0] - this.pos[0]) / s, MITTE + (q[1] - this.pos[1]) / s, MITTE + (q[2] - this.pos[2]) / s];
    const p = this.kern.p, dt = this.raum.dt;
    if (this.physik && dt > 0) {
      const z = this.S.maus > 0.5 && !this.raum.greift ? this.zp.bestimme(this.raum.zeiger.strahl, this.pos, this.radius, dt) : (this.zp.alt = null);
      if (z) {
        p.maus = zuSim(z.punkt); p.mausV = z.v.map((x) => x / s); const l = Math.hypot(...p.mausV); if (l > 30) p.mausV = p.mausV.map((x) => x * 30 / l);
        p.mausStaerke = Math.min(1, Math.hypot(...p.mausV) / 8);
      } else p.mausStaerke = 0;
      this.kern.schritt(enc, dt);
    }
    const so = this.raum.sonne, li = this.raum.licht ?? {};
    this.flaeche.zeichne(enc, this.bild.createView(), {
      anzahl: this.kern.anzahl, auge: zuSim(k.pos), rechts: k.rechts, oben: k.oben, vor: k.vor, tanY: k.tanHalbFov, aspekt: W / H, nahe: 0.05 / s, ferne: 4000 / s,
      rTiefe: 1.0 * this.abstand, iter: 8, filterBreite: 1.0, bereich: 1.2, rDicke: 0.62 * this.abstand, sonne: so, sonneStaerke: 2.5 * this.S.licht * (li.staerke ?? 1), sonneFarbe: li.farbe ?? [1, 0.95, 0.86],
      dichte: this.S.dichte, farbe: [0.0, 0.7375, 0.95], kugeln: this.S.kugeln > 0.5, himmelHell: 1.5, ambient: 0.8,
    });
    return this.bild;
  }

  get gruppen() {
    const d = this.standard, r = (k, name, min, max, schritt, info) => ({ k, name, min, max, schritt, wert: d[k], info });
    return [{ id: 'wasser', titel: 'Wasser', offen: true,
      regler: [r('groesse', 'Radius (m)', 0.4, 3, 0.05, 'Größe des Balls (Meter).'),
        r('teilchen', 'Teilchenzahl', 1000, 100000, 1000, 'Obergrenze; die Stufe der Karte begrenzt zusätzlich. Mehr = glatter, mehr GPU-Zeit. Eine Änderung formt den Ball neu.'),
        r('licht', 'Licht', 0, 4, 0.05, 'Helligkeit der Sonne auf dem Wasser.'),
        r('dichte', 'Farbdichte', 0, 3, 0.05, 'Wie stark das Wasser sich einfärbt (Beer-Lambert).')],
      haken: [{ k: 'maus', name: 'Maus schiebt Wasser', an: d.maus, info: 'Der Zeiger schiebt das Wasser an (wirkt auch beim Kamera-Ziehen).' },
        { k: 'kugeln', name: 'Teilchen als Kugeln zeigen', an: d.kugeln, info: 'Statt der glatten Wasserfläche die einzelnen Teilchen.' }] }];
  }
  set(k, v) { this.S[k] = +v; }
  frei() {
    this.raum.kette.vergiss(this.bild); this.bild?.destroy(); this.flaeche?.frei(); this.kern?.frei(); this.himmel?.tex.destroy();
  }
}
