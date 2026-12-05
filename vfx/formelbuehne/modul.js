// VFX „Formel-Bühne“: Formeln als Bausteine (Gas-Löser Euler-Gitter, Funkenteilchen, Volumen-Licht) in fünf Szenen: Laser, Todesstern, Vulkan, Explosion, Wirbel.
// Eigener Code aus E:\Claude\Formel-Buehne (Quellen je Formel im Steckbrief, formeln/**/*.js). Hier eingebettet:
//   - die Kamera kommt von der Karte, das Bild geht als rgba16float-Textur (HDR, vormultipliziert, Hintergrund durchsichtig) zurück;
//     Boden, Himmel und Sterne der Bühne entfallen (Boden und Himmel gehören der Karte), Bloom wirkt nur auf dem Effekt,
//     die Filmkurve macht die Karte (erweiterte Reinhard-Kurve statt ACES)
//   - die Simulationsbox steht auf der Karte: „Breite auf der Karte“ ↔ Kante der Szenenbox; die Physik rechnet in Szenen-Metern
//   - Szenenauswahl als Wahlliste, die Regler aller Formeln über `gruppen`; keine eigene Maussteuerung (der Laser schwenkt von selbst)
// Empfängt und meldet noch nichts (kein Reiz-Anschluss).
import { Reglerwerk } from './kern/regler.js';
import { Welt } from './kern/welt.js';
import { GasLoeser } from './loeser/gas.js';
import { Teilchen, TEILCHEN_MAX } from './loeser/teilchen.js';
import { Renderer } from './bild/renderer.js';
import { GRUPPEN, STECKBRIEFE } from './formeln/alle.js';
import { strahlTreffer } from './formeln/szene/hindernis-cpu.js';
import { SZENEN } from './szenen/alle.js';

// Qualitätsstufe der Karte → Gitterfaktor (auf „N“) und Bildauflösung (auf „Auflösung“)
const STUFEN = { niedrig: { n: 0.5, aufl: 0.6 }, mittel: { n: 0.67, aufl: 0.8 }, hoch: { n: 1, aufl: 1 }, ultra: { n: 1.33, aufl: 1 } };
const norm = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
const STANDARD = { szene: 0, groesse: SZENEN[0].kante };

export default {
  radius: 3, platz: 3.4, faellt: false,
  standard: STANDARD,
  erzeuge: async (raum, v) => { const f = new FormelBuehne(raum, v); await f.baue(); return f; },
};

class FormelBuehne {
  constructor(raum, v) {
    this.raum = raum; this.name = v.name; this.pos = [...v.pos]; this.vel = [0, 0, 0]; this.anzeigeWerte = false;
    this.standard = { ...STANDARD }; this.S = { ...STANDARD, ...v.S };
    this.S.szene = +this.S.szene || 0; this.S.groesse = +this.S.groesse || SZENEN[this.S.szene].kante;
    this.fertig = false; this.tot = false; this.neuBei = 0; this.stufeGebaut = null; this.t = 0; this.bildNr = 0; this.zuenden = false;
    this.masse();
  }

  async baue() {
    const d = this.dev = this.raum.gpu.device;
    this.regler = new Reglerwerk(STECKBRIEFE);
    this.welt = new Welt();
    const kopf = this.regler.wgsl(0, 0) + this.welt.wgsl(0, 1);
    const U = GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST;
    this.puffer = {
      R: d.createBuffer({ size: this.regler.daten.byteLength, usage: U }),
      W: d.createBuffer({ size: this.welt.daten.byteLength, usage: U }),
      lin: d.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge', addressModeW: 'clamp-to-edge' }),
    };
    this.stufeGebaut = this.stufeNr();
    [this.gas, this.teilchen, this.bild] = await Promise.all([
      GasLoeser.bauen(d, this.gitterN(), kopf, this.puffer),
      Teilchen.bauen(d, kopf, this.puffer),
      Renderer.bauen(d, 'rgba16float', kopf, this.puffer),
    ]);
    this.szeneLaden(this.S.szene, false);
    for (const [k, w] of Object.entries(this.S)) if (this.regler.ort.has(k)) this.regler.set(k, +w);   // gemerkte Reglerwerte der Karte
    this.fertig = true;
  }

  stufeNr() { return this.raum.stufe in STUFEN ? this.raum.stufe : 'mittel'; }
  gitterN() { return Math.max(32, Math.min(160, Math.round(this.regler.get('ablauf.n') * STUFEN[this.stufeNr()].n / 8) * 8)); }

  /** Weltmaße: Karten-Meter je Szenen-Meter, Halbmaße der Box auf der Karte (Box steht mit dem Boden der Szene auf dem Boden der Karte) */
  masse() {
    const sz = SZENEN[this.S.szene], g = this.S.groesse;
    this.s = g / sz.kante; this.halb = [g / 2, g / 2, g / 2];
    const unten = this.pos[1] - (this.radius ?? this.halb[1]);
    this.radius = this.halb[1];
    if (this.fertig) this.pos[1] = Math.max(unten, this.raum.BODEN) + this.radius;
  }
  zuLokal(w) { const sz = this.sz; return w.map((x, i) => sz.box[i] + (x - (this.pos[i] - this.halb[i])) / this.s); }

  szeneLaden(i, neu = true) {
    this.S.szene = i; this.sz = SZENEN[i]; this.manuellesZiel = null;
    this.regler.szene(this.sz.regler);
    this.szenenWerte = Object.fromEntries(STECKBRIEFE.flatMap((b) => b.regler.map(([k, , , , std]) => [`${b.id}.${k}`, this.sz.regler[`${b.id}.${k}`] ?? std])));
    if (neu) { this.S.groesse = this.sz.kante; this.masse(); }
    this.zuruecksetzen();
  }

  zuruecksetzen() {
    this.stufeGebaut = this.stufeNr();
    this.gas.neu(this.gitterN());
    this.teilchen.leeren();
    const sz = this.sz, n = this.gas.n, h = sz.kante / n, w = this.welt;
    w.set('gitter', n, h, 1 / n, 0);
    w.set('boxMin', ...sz.box);
    w.set('boxMax', sz.box[0] + sz.kante, sz.box[1] + sz.kante, sz.box[2] + sz.kante);
    w.set('himmel', ...sz.himmel, sz.weltraum ? 1 : 0);
    w.set('schwere', ...(sz.schwere === 'radial' ? [...sz.kugel.slice(0, 3), 1] : [0, -1, 0, 0]));
    w.set('kugel', ...sz.kugel);
    w.set('boden', sz.boden ?? 0, 0, 0, sz.boden == null ? 0 : 1);       // Boden = Wand für Gas und Funken; gezeichnet wird er nicht
    w.set('kegel', ...sz.kegel);
    this.geo = { boden: [sz.boden ?? 0, sz.boden == null ? 0 : 1], kugel: sz.kugel, kegel: sz.kegel };
    this.t = 0; this.zuenden = sz.quelle.zuenden;
  }

  strahlSetzen() {
    const s = this.sz.strahl, w = this.welt;
    if (!s.an) { w.set('strahlA', 0, 0, 0, 0); return false; }
    const ziel = s.ziel.map((z, k) => z + s.schwenk[k] * Math.sin(this.t * s.tempo * 2 * Math.PI));
    const tr = strahlTreffer(s.von, norm(ziel.map((z, k) => z - s.von[k])), this.geo, 200);
    if (!tr) { w.set('strahlA', 0, 0, 0, 0); return false; }
    w.set('strahlA', ...s.von, 1); w.set('strahlB', ...tr.p, this.t); w.set('strahlN', ...tr.n, s.farbton);
    return true;
  }

  zeichne(enc, k, W, H) {
    if (!this.fertig || this.tot) return null;
    const R = this.regler, w = this.welt, sz = this.sz;
    if (Math.abs(this.s - this.S.groesse / sz.kante) > 1e-12) this.masse();
    if (this.stufeNr() !== this.stufeGebaut || (this.neuBei && performance.now() > this.neuBei)) { this.neuBei = 0; this.zuruecksetzen(); }
    const dt = this.physik && this.raum.dt > 0 ? Math.min(this.raum.dt, R.get('ablauf.dtMax')) * R.get('ablauf.z') : 0;
    this.t += dt;

    const trifft = this.strahlSetzen();
    const l = this.raum.licht, sonne = norm(this.raum.sonne);
    w.set('sonne', ...sonne, sz.sonne[3] * l.staerke);
    w.set('quelle', ...sz.quelle.ort, this.zuenden ? 1 : 0);
    w.set('zeit', this.t, dt, this.bildNr++, 0);

    const a = R.get('tonemap.aufl') * STUFEN[this.stufeNr()].aufl;
    const bw = Math.max(64, Math.round(W * a)), bh = Math.max(64, Math.round(H * a));
    const alt = this.bild.aus;
    if (this.bild.ziele(bw, bh)) this.raum.kette.vergiss(alt);
    w.set('bild', bw, bh, 0, 0);
    w.set('kamPos', ...this.zuLokal(k.pos)); w.set('kamVor', ...k.vor, 1 / k.tanHalbFov); w.set('kamRechts', ...k.rechts); w.set('kamOben', ...k.oben);

    this.dev.queue.writeBuffer(this.puffer.R, 0, R.daten);
    this.dev.queue.writeBuffer(this.puffer.W, 0, w.daten);
    if (dt > 0) this.gas.schritt(enc, Math.round(R.get('druck.iter')));
    this.gas.licht(enc);
    const ausstoss = (sz.strahl.an && trifft) || (!sz.strahl.an && R.get('quelle.dauer') > 0);
    this.teilchen.schritt(enc, dt, ausstoss ? R.get('funken.rate') : 0, this.zuenden ? R.get('funken.rate') * 0.5 + 400 : 0);
    this.bild.zeichnen(enc, this.gas, this.teilchen, TEILCHEN_MAX);
    this.zuenden = false;
    return this.bild.aus;
  }

  get gruppen() {
    const sz = this.sz ?? SZENEN[this.S.szene], std = this.standard;
    const szenen = SZENEN.map((z, i) => [i, z.name]);
    const gr = [{ id: 'effekt', titel: 'Effekt', offen: true, info: sz.text,
      wahl: [{ k: '~szene', name: 'Szene', optionen: szenen, wert: this.S.szene }],
      regler: [{ k: 'groesse', name: 'Breite auf der Karte (m)', min: 1.5, max: 16, schritt: 0.1, wert: sz.kante }] }];
    for (const g of GRUPPEN) for (const b of g.briefe) {
      gr.push({ id: b.id, titel: `${g.titel.split(' – ')[0]}: ${b.titel}`, info: `${b.formel} — ${b.erklaerung}`, quelle: b.quelle,
        regler: b.regler.map(([k, sym, min, max, , regelt, schritt]) => ({ k: `${b.id}.${k}`, name: `${sym}  ${regelt.split(' – ')[0]}`, min, max, schritt,
          wert: this.szenenWerte?.[`${b.id}.${k}`] ?? std[k], info: regelt, neu: `${b.id}.${k}` === 'ablauf.n' })) });
    }
    return gr;
  }
  set(k, v) {
    if (k === '~szene') { this.szeneLaden(+v); return 'panel!'; }
    if (k === 'groesse') { this.S.groesse = +v; return; }
    if (this.regler.ort.has(k)) {
      this.regler.set(k, +v); this.S[k] = +v;
      if (k === 'ablauf.n') this.neuBei = performance.now() + 400;      // erst nach dem Ziehen neu aufsetzen
    }
  }
  get aktionen() { return [{ name: 'Zünden', tat: () => { this.zuenden = true; } }]; }
  neuAufsetzen() { this.zuruecksetzen(); }
  stats() { return this.gas ? `Gitter ${this.gas.n}³ · ${this.sz.name}` : 'baut …'; }
  frei() { this.tot = true; this.raum.kette.vergiss(this.bild?.aus); }
}
