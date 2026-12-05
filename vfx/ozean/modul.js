// VFX „Ozean“: MLS-MPM-Wasserbecken (Dammbruch) mit Screen-Space-Oberfläche, Becken mit verstellbarer Breite („Wellenmaschine“).
// Eigener Code: Löser lib/mpm/kern.js (Hu et al. 2018, Tait-Zustandsgleichung), Zeichner lib/mpm/flaeche.js (van der Laan et al. 2009). Kein SPH.
// Die hintere Wand ist ein Kolben: sie fährt mit der Wandgeschwindigkeit des Lösers heran und schiebt eine Welle; die Maus stößt das Wasser.
// Die Kamera kommt von der Karte; das Bild ist rgba16float, vormultipliziert, Hintergrund transparent (nur Wasser hat Alpha).
// WECHSELWIRKUNG (core/reize.js): meldet Wasser (kühlt Gas, löscht Feuer und brennendes Gras).
import { MpmKern, fuelleKasten } from '../../lib/mpm/kern.js';
import { Flaeche } from '../../lib/mpm/flaeche.js';
import { himmelWuerfel } from '../../lib/mpm/himmel.js';
import { Zeigerpunkt } from '../../lib/mpm/zeiger.js';

// Stufen: Teilchenzahl, Becken in Zellen, Bildauflösung
const STUFEN = { niedrig: { n: 40000, kasten: [35, 25, 55], aufl: 0.5 }, mittel: { n: 70000, kasten: [40, 30, 60], aufl: 0.7 },
  hoch: { n: 120000, kasten: [45, 40, 80], aufl: 0.85 }, ultra: { n: 200000, kasten: [50, 50, 80], aufl: 1 } };
const C0 = 60, GAMMA = 7, SCHLIESS = 0.42, WAND = 3, MAUS_R = 5;   // Schallgeschwindigkeit (Zellen/s), Exponent, größte Schließgeschwindigkeit (Anteil der Länge je s), Wanddicke
const STANDARD = { groesse: 1.8, breite: 1, kugeln: 0 };

export default {
  radius: 1.8, platz: 3.4, faellt: false,
  standard: STANDARD,
  erzeuge: async (raum, v) => { const o = new Ozean(raum, v); o.himmel = await himmelWuerfel(o.dev); o.flaeche = await Flaeche.erzeuge(o.dev, { name: o.name }); return o; },
};

class Ozean {
  constructor(raum, v) {
    this.raum = raum; this.dev = raum.gpu.device; this.name = v.name; this.pos = [...v.pos]; this.vel = [0, 0, 0];
    this.standard = { ...STANDARD }; this.S = { ...STANDARD, ...v.S }; this.radius = this.S.groesse;
    this.b = 0; this.h = 0; this.stufe = ''; this.verhaeltnis = 1; this.zp = new Zeigerpunkt(); this.abstand = 1;
  }
  get kasten() { return (STUFEN[this.stufe] ?? STUFEN.mittel).kasten; }
  /** Löser für eine Stufe neu bauen (Becken, Teilchenzahl); das Wasser startet neu */
  async bauenLoeser(stufe) {
    const st = STUFEN[stufe], k = st.kasten;
    this.kern?.frei();
    this.stufe = stufe;
    this.kern = await MpmKern.erzeuge(this.dev, { gitter: k, kapazitaet: st.n, name: this.name });
    Object.assign(this.kern.p, { steif: C0 * C0 / GAMMA, gamma: GAMMA, visk: 0.3, vmax: 90, zug: 0.04 * C0 * C0 / GAMMA, mausRadius: MAUS_R, mausRate: 30, schwere: [0, -1, 0], schwereBetrag: 20 });
    this.flaeche.setzeTeilchen(this.kern.ort);
    this.setzeWasser();
  }
  /** Dammbruch: ein Wasserblock über die ganze Breite am Anfang des Beckens (z klein), Höhe 70 %, Länge 40 % */
  setzeWasser() {
    const k = this.kasten, n = STUFEN[this.stufe].n;
    const von = [WAND, WAND, WAND], bis = [k[0] - WAND, WAND + 0.7 * (k[1] - 2 * WAND), WAND + 0.4 * (k[2] - 2 * WAND)];
    const { orte, abstand, volumen } = fuelleKasten(von, bis, n, 0.3);
    this.kern.p.masse = volumen / (orte.length / 3);
    this.kern.setzeTeilchen(orte);
    this.abstand = abstand; this.verhaeltnis = 1;
    Object.assign(this.kern.p, { wandMax: [k[0] - WAND, k[1] - WAND, k[2] - WAND], wandV: [0, 0, 0] });
  }
  reize() { return [{ a: [this.pos[0], this.pos[1] + 0.5 * this.hoehe(), this.pos[2]], r: 0.6 * this.radius, nass: 1, T: 290, art: 'Wasser' }]; }
  /** Meter je Zelle: Radius der Karte = halbe Kastendiagonale */
  get s() { const k = this.kasten; return this.radius / (0.5 * Math.hypot(k[0], k[1], k[2])); }
  hoehe() { return this.kasten[1] * this.s; }
  stats() { return this.kern ? `${this.kern.anzahl.toLocaleString('de')} Teilchen` : 'lädt …'; }
  neuAufsetzen() { if (this.kern) this.setzeWasser(); }

  zeichne(enc, k, W, H) {
    const stufe = STUFEN[this.raum.stufe] ? this.raum.stufe : 'mittel', a = STUFEN[stufe].aufl, d = this.dev;
    const b = Math.max(16, Math.round(W * a)), h = Math.max(16, Math.round(H * a));
    this.radius = this.S.groesse;
    if (stufe !== this.stufe) { if (!this.baut) { this.baut = this.bauenLoeser(stufe).finally(() => { this.baut = null; }); } }   // Löser wird gebaut: dieses Bild leer
    if (this.baut || !this.kern) return null;
    if (b !== this.b || h !== this.h) {
      this.raum.kette.vergiss(this.bild); this.bild?.destroy();
      this.bild = d.createTexture({ label: `${this.name}: Bild`, size: [b, h], format: 'rgba16float', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
      this.flaeche.bauen(b, h, this.himmel.ansicht); this.b = b; this.h = h;
    }
    const kasten = this.kasten, s = this.s, p = this.kern.p, dt = this.raum.dt;
    // Kolben: schließt höchstens mit SCHLIESS je Sekunde, öffnet sofort; Breite = Regler „breite“ (0.5 … 1)
    if (this.physik && dt > 0) {
      const ziel = this.S.breite, alt = this.verhaeltnis;
      this.verhaeltnis = Math.max(ziel, alt - SCHLIESS * dt);
      if (ziel > alt) this.verhaeltnis = ziel;
      const zEcht = kasten[2] * this.verhaeltnis - WAND;
      p.wandMax = [kasten[0] - WAND, kasten[1] - WAND, zEcht];
      p.wandV = [0, 0, (kasten[2] * (this.verhaeltnis - alt)) / dt];
      const mz = [this.pos[0], this.pos[1] + 0.5 * this.hoehe(), this.pos[2]];
      const z = this.raum.zeiger.strahl && !this.raum.greift ? this.zp.bestimme(this.raum.zeiger.strahl, mz, 0, dt) : (this.zp.alt = null);
      if (z) {
        p.maus = zuSim(this, z.punkt); p.mausV = z.v.map((x) => x / s); const l = Math.hypot(...p.mausV); if (l > 30) p.mausV = p.mausV.map((x) => x * 30 / l);
        p.mausStaerke = Math.min(1, l / 8);
      } else p.mausStaerke = 0;
      this.kern.schritt(enc, dt);
    }
    const so = this.raum.sonne, li = this.raum.licht ?? {};
    this.flaeche.zeichne(enc, this.bild.createView(), {
      anzahl: this.kern.anzahl, auge: zuSim(this, k.pos), rechts: k.rechts, oben: k.oben, vor: k.vor, tanY: k.tanHalbFov, aspekt: W / H, nahe: 0.05 / s, ferne: 4000 / s,
      rTiefe: 1.0 * this.abstand, rDicke: 0.62 * this.abstand, iter: 8, filterBreite: 1.0, bereich: 1.2, sonne: so, sonneStaerke: 2.5 * (li.staerke ?? 1), sonneFarbe: li.farbe ?? [1, 0.95, 0.86],
      dichte: 0.3, farbe: [0.0, 0.7375, 0.95], kugeln: this.S.kugeln > 0.5, himmelHell: 1.5, ambient: 0.8,
    });
    return this.bild;
  }

  get gruppen() {
    const d = this.standard, r = (k, name, min, max, schritt, info) => ({ k, name, min, max, schritt, wert: d[k], info });
    return [{ id: 'ozean', titel: 'Ozean', offen: true,
      regler: [r('groesse', 'Radius (m)', 0.6, 4, 0.05, 'Größe des Beckens (halbe Diagonale, Meter).'),
        r('breite', 'Beckenbreite (Wellenmaschine)', 0.5, 1, 0.01, 'Die hintere Wand fährt heran und schiebt eine Welle.')],
      haken: [{ k: 'kugeln', name: 'Teilchen als Kugeln zeigen', an: d.kugeln, info: 'Statt der glatten Wasserfläche die einzelnen Teilchen.' }] }];
  }
  set(k, v) { this.S[k] = +v; }
  frei() { this.raum.kette.vergiss(this.bild); this.bild?.destroy(); this.flaeche?.frei(); this.kern?.frei(); this.himmel?.tex.destroy(); }
}

/** Weltpunkt → Löser-Zellen: Beckenmitte (x, z) über pos, Boden auf pos[1] (die Wand ist WAND−1 Zellen dick) */
function zuSim(o, q) { const k = o.kasten, s = o.s; return [k[0] / 2 + (q[0] - o.pos[0]) / s, 2 + (q[1] - o.pos[1]) / s, k[2] / 2 + (q[2] - o.pos[2]) / s]; }
