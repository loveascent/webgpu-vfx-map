// VFX „Gasriese“: strömungssimulierter Gasriese (Stable Fluids auf der Kugel, Stürme, Bänder, Ringe) mit schaltbarem Argh-Volumen.
// Eigener Code (procedural-planets, Zweig vorab, TypeScript in quelle/, gebaut mit werkzeug/gas_bauen.mjs → gas.js). Die Verfahren und ihre Quellen
// stehen in quelle/src/gas/*.ts und in CREDITS.md (Neyret 2003, Keller und Heidrich 2001, Reinhard 2002). Eingebettet über GasInstanz:
// die Karte gibt Kamera, Sonne und Drehung vor, der Gasriese liefert eine Textur mit Alpha (Planet, Atmosphärensaum, Ringe).
import { GasInstanz, invert, lookAt, multiply, perspective } from './gas.js';
function stilLaden() { if (document.getElementById("gasmenue-css")) return; const l = document.createElement("link"); l.id = "gasmenue-css"; l.rel = "stylesheet"; l.href = new URL("./menue.css", import.meta.url).href; document.head.append(l); }

const RAND = 2.9;                       // Bildausschnitt um die Kugel in Radien (Ringe, Atmosphäre)
const AUFL = { niedrig: 0.5, mittel: 0.7, hoch: 0.85, ultra: 1 };
const STANDARD = { groesse: 1.2, drehen: 1, argh: 0, seed: 1 };

export default {
  radius: 1.2, platz: 3.4, faellt: false,
  standard: STANDARD,
  erzeuge: async (raum, v) => new Gasriese(raum, v),
};

class Gasriese {
  constructor(raum, v) {
    this.raum = raum; this.name = v.name; this.pos = [...v.pos]; this.vel = [0, 0, 0]; this.anzeigeWerte = true;
    this.standard = { ...STANDARD }; this.S = { ...STANDARD, ...v.S }; this.radius = this.S.groesse; this.drehung = 0;
    this.B = 0; this.H = 0; this.fehler = null;
  }
  get menueElement() { if (!this._menue) { const w = this._menue = document.createElement('div'); w.className = 'gasmenue'; w.id = 'panel-body'; stilLaden(); } return this._menue; }
  holen(B, H) {
    if (!this.inst) {
      const i = this.inst = new GasInstanz(this.raum.gpu.device, B, H);
      i.app.warmSteps = 0; i.app.S.quality = 'welt'; i.app.applyQuality(true);
      // FPS-Verfahren (Zweig grafik-fps): Rechentakt 20/s, Zwischenwerte geschätzt, Farbpflege jeden 8. Schritt, Bindgruppen merken.
      // Gemessen auf AMD-iGPU (rdna-2): GPU-Zeit je Bild 22,7 ms → 1,2 ms (Bild ähnlich, Wolken etwas weicher); RTX 5080: 0,9 → 0,2 ms.
      Object.assign(i.app.S, { fxSimRate: '20', fxSimInterp: true, fxCare: '8', fxBind: true });
      const w = this.menueElement;
      i.menue(w);                                   // das volle Original-Menü (alle Regler, Schalter, Auswahlen, Erklärungen, DE/EN) kommt in die Seitenleiste
      i.setzePlanet(this.S.seed); this.setzeArgh();
    }
    this.inst.setzeGroesse(B, H);
    return this.inst;
  }
  setzeArgh() { const a = this.inst.app; a.S.arghOn = !!+this.S.argh; a.onChange('arghOn'); }

  zeichne(enc, k, W, H) {
    const a = AUFL[this.raum.stufe] ?? 0.7, B = Math.max(64, Math.round(W * a)), Hh = Math.max(64, Math.round(H * a));
    this.radius = this.S.groesse;
    const R = this.radius, inst = this.holen(B, Hh);
    if (!inst.bereit) { inst.vorrechnen(10); if (!inst.bereit) return null; }
    const real = this.physik ? Math.min(this.raum.dt, 0.1) : 0;
    if (real > 0) this.drehung += real * 0.05 * this.S.drehen;
    const c = [this.pos[0] - k.pos[0], this.pos[1] - k.pos[1], this.pos[2] - k.pos[2]];
    const auge = c.map((x) => -x / R), dist = Math.hypot(...auge);
    const fov = 2 * Math.atan(k.tanHalbFov), nah = Math.max(0.0008, (dist - 1.05) * 0.5), fern = dist + 8;
    const vp = multiply(perspective(fov, W / H, nah, fern), lookAt(auge, auge.map((x, i) => x + k.vor[i]), k.oben));
    // Bildausschnitt um die Kugel (Pixel); nah vor der Kamera: ganzes Bild
    const d = Math.hypot(...c), f = Hh / (2 * k.tanHalbFov), pr = d > RAND * R ? (f * RAND * R) / Math.sqrt(Math.max(d * d - (RAND * R) ** 2, 1e-6)) : 1e9;
    const p = multiply(perspective(fov, W / H, 0.05, 1e4), lookAt([0, 0, 0], k.vor, k.oben)), cl = c;
    const cw = p[3] * cl[0] + p[7] * cl[1] + p[11] * cl[2] + p[15];
    const sx = ((p[0] * cl[0] + p[4] * cl[1] + p[8] * cl[2] + p[12]) / cw * 0.5 + 0.5) * B, sy = (1 - ((p[1] * cl[0] + p[5] * cl[1] + p[9] * cl[2] + p[13]) / cw * 0.5 + 0.5)) * Hh;
    let x0 = Math.max(0, Math.floor(sx - pr)), y0 = Math.max(0, Math.floor(sy - pr)), x1 = Math.min(B, Math.ceil(sx + pr)), y1 = Math.min(Hh, Math.ceil(sy + pr));
    const rect = cw > 0 && d > RAND * R ? [x0, y0, Math.max(1, x1 - x0), Math.max(1, y1 - y0)] : [0, 0, B, Hh];
    if (cw > 0 && d > RAND * R && (x1 <= x0 || y1 <= y0)) return null;                // außerhalb des Bildes
    const s = this.raum.sonne, tex = inst.zeichne({ auge, invVP: invert(vp), sonne: [s[0] * 100, s[1] * 100, s[2] * 100], drehung: this.drehung,
      helligkeit: 1, tanHalbFov: k.tanHalbFov, ausschnitt: rect }, real, real);
    if (tex !== this.aus) { this.raum.kette.vergiss(this.aus); this.aus = tex; }
    return tex;
  }

  get gruppen() {
    const d = this.standard, r = (k, name, min, max, schritt, info) => ({ k, name, min, max, schritt, wert: d[k], info });
    return [{ id: 'gasriese', titel: 'Effekt', offen: true,
      wahl: [{ k: 'argh', name: 'Argh-Volumen', optionen: [['0', 'aus'], ['1', 'an']], wert: String(d.argh) }],
      regler: [r('groesse', 'Radius (m)', 0.4, 3, 0.05), r('drehen', 'Drehtempo (x)', 0, 10, 0.1)] }];
  }
  set(k, v) { this.S[k] = k === 'argh' ? String(v) : +v; if (k === 'argh' && this.inst) this.setzeArgh(); }
  get aktionen() { return [{ name: 'Neuer Planet', tat: () => { this.S.seed = 1 + Math.floor(Math.random() * 1e6); this.inst?.setzePlanet(this.S.seed); } }]; }
  neuAufsetzen() { this.inst?.setzePlanet(this.S.seed); }
  stats() { return this.inst ? (this.inst.bereit ? 'live' : 'rechnet vor') : 'startet'; }
  frei() { this.raum.kette.vergiss(this.aus); this.inst?.zerstoeren(); this.inst = null; }
}
