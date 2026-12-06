// VFX „Feuerstrahl“: Düse und Körper (Kugel, Ball, Würfel) per Griff in der Karte. Die Düse ist eine Gasquelle mit Impuls für den Gaslöser der
// Karte (lib/physik/gas: Auftrieb des idealen Gases, Wirbelverstärkung, Druckprojektion); dazu Verbrennung, Funken, Lichtfeld, Volumenbild mit
// Planck-Glühen, Bloom (Gauß), erweitertes Reinhard und sRGB (IEC 61966-2-1). Alles eigener Code, die Dateiköpfe nennen die Verfahren.
// Das Gasfeld ist ein Kasten 24 x 12 x 12 m (Quelleneinheit = 1 m); beim Einblenden gilt 1 Einheit = 0,1 m x Maßstab, der Kastenboden liegt auf
// dem Kartenboden. Die Kamera kommt von der Karte; das Bild geht als rgba16float-Textur mit Alpha (vormultipliziert, schon entwickelt =
// Anzeigewerte) zurück. Empfängt und meldet noch nichts (kein Reiz-Anschluss).
import { mul4 } from '../../core/matrix.js';
import { uniform } from '../../lib/kern/gpu.js';
import { schwarzkoerperTabelle } from '../../lib/licht/schwarzkoerper.js';
import { baueSim, QUALITAET } from './sim.js';
import { baueSzene } from './szene.js';
import { GRUPPEN, VORLAGEN, vorgaben, strahlBerechnen, pack } from './werte.js';

const FORMAT = 'rgba16float';
const AUFL = { niedrig: 0.5, mittel: 0.7, hoch: 0.85, ultra: 1 };
const GITTER = { niedrig: 'low', mittel: 'med', hoch: 'high', ultra: 'ultra' };
const EINHEIT = 0.1;                         // Meter je Quelleneinheit bei Maßstab 1
const MITTE = [0, 6, 0];                     // Kastenmitte in Quelleneinheiten (Boden y = 0)
const AIM = 3.2;                             // Abstand des Zielgriffs vor der Düse
const DT = 1 / 60;                           // fester Rechenschritt des Gases (s)
const RAND = { x: [-11.5, 11.5], y: [0.15, 11], z: [-5.5, 5.5] };
const RAND_DUESE = { x: [-9.6, 9.6], y: [0.3, 10.6], z: [-4.7, 3.4] };
const KOERPERNAME = ['Kugel', 'Ball', 'Würfel', 'Zusatzkörper'];
const klemm = (v, [a, b]) => Math.max(a, Math.min(b, v));
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const punkt = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

const STANDARD = { ...vorgaben(), groesse: 1 };

export default {
  radius: 6 * EINHEIT, platz: 3.8, faellt: false,
  standard: STANDARD,
  erzeuge: async (raum, v) => { const e = new Feuerstrahl(raum, v); await e.baue(); return e; },
};

class Feuerstrahl {
  constructor(raum, v) {
    this.raum = raum; this.name = v.name; this.pos = [...v.pos]; this.vel = [0, 0, 0]; this.anzeigeWerte = true;
    this.standard = { ...STANDARD }; this.S = { ...STANDARD, ...v.S };
    this.S.q ??= GITTER[raum.stufe] ?? 'med';
    this.radius = 6 * this.s; this.frame = 0; this.rest = 0; this.B = 640; this.H = 360; this.baut = false; this.tot = false;
  }
  get s() { return EINHEIT * this.S.groesse; }
  zuLokal(w) { return w.map((x, i) => (x - this.pos[i]) / this.s + MITTE[i]); }
  zuWelt(l) { return l.map((x, i) => (x - MITTE[i]) * this.s + this.pos[i]); }

  async baue() {
    const gpu = this.raum.gpu, d = gpu.device;
    this.planck = await schwarzkoerperTabelle(gpu);
    this.uW = uniform(gpu, 18 * 16, 'feuerstrahl.W');
    this.szene = await baueSzene(gpu, this.planck, this.uW);
    await this.tausche(this.S.q, this.B, this.H, false);
  }
  /** Simulation (neu, wenn q wechselt) und Bildziele in der Größe B x H aufbauen und gegen die alten tauschen */
  async tausche(q, B, H, neueSim) {
    const Q = QUALITAET[q] ?? QUALITAET.med, d = this.raum.gpu.device;
    const sim = neueSim || !this.sim ? await baueSim(this.raum.gpu, Q, this.uW, this.planck) : this.sim;
    const vis = await this.szene.verbinde(sim, B, H, Q.march);
    const aus = d.createTexture({ label: 'Feuerstrahl', size: [B, H], format: FORMAT, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
    const alt = { sim: this.sim, vis: this.vis, aus: this.aus };
    if (this.tot) { vis.frei(); aus.destroy(); if (sim !== alt.sim) sim.destroy(); return; }
    Object.assign(this, { sim, vis, aus, B, H });
    if (sim !== alt.sim) this.S.q = q;
    if (alt.aus) {
      this.raum.kette.vergiss(alt.aus);
      await d.queue.onSubmittedWorkDone();
      alt.vis?.frei(); alt.aus.destroy(); if (alt.sim && alt.sim !== sim) alt.sim.destroy();
    }
  }
  umbauen(q, B, H, neueSim) {
    if (this.baut) return;
    this.baut = true;
    this.tausche(q, B, H, neueSim).catch((e) => console.error(this.name, e)).finally(() => { this.baut = false; this.raum.menueNeu?.(); });
  }

  /** Projektion und Ansicht im Kastenrahmen (Meter); die Welt unterscheidet sich vom Kasten nur durch Verschiebung und Maßstab */
  blick(k, W, H) {
    const e = this.zuLokal(k.pos), f = 1 / k.tanHalbFov, nah = 0.1, fern = 800;
    const P = new Float32Array([f / (W / H), 0, 0, 0, 0, f, 0, 0, 0, 0, fern / (nah - fern), -1, 0, 0, fern * nah / (nah - fern), 0]);
    const V = new Float32Array([k.rechts[0], k.oben[0], -k.vor[0], 0, k.rechts[1], k.oben[1], -k.vor[1], 0, k.rechts[2], k.oben[2], -k.vor[2], 0,
      -punkt(k.rechts, e), -punkt(k.oben, e), punkt(k.vor, e), 1]);
    return { vp: mul4(P, V), auge: e };
  }

  zeichne(enc, k, W, H) {
    const a = AUFL[this.raum.stufe] ?? 0.7, B = Math.max(64, Math.round(W * a)), Hh = Math.max(64, Math.round(H * a));
    this.radius = 6 * this.s;
    if (!this.vis) return null;
    if ((B !== this.B || Hh !== this.H) && !this.baut) this.umbauen(this.S.q, B, Hh, false);
    let schritt = false;
    if (this.physik && this.raum.dt > 0) {
      this.rest += Math.min(this.raum.dt, 0.1);
      if (this.rest >= DT) { schritt = true; this.rest = this.rest > 0.05 ? 0 : this.rest - DT; }
    }
    const zeit = this.frame * DT;
    this.strahl = strahlBerechnen(this.S, zeit);
    const m = this.blick(k, W, H);
    this.raum.gpu.device.queue.writeBuffer(this.uW, 0, pack(this.S, this.strahl, zeit, DT));
    this.vis.kamera(m, k, zeit);
    this.vis.nachbild(this.S);
    if (schritt) {
      this.sim.schritt(enc, DT, this.S, this.raum.schwerkraft?.() ?? 9.8);
      this.frame++;
    }
    this.vis.zeichne(enc, this.aus.createView());
    return this.aus;
  }

  /** Griffe in der Karte: Düse, Ziel (Richtung), jeder eingeschaltete Körper. ziehe(neuPos) bekommt Weltkoordinaten. */
  griffe() {
    if (!this.vis) return [];
    const b = this.strahl ?? strahlBerechnen(this.S, this.frame * DT), S = this.S, aus = [];
    aus.push({ name: 'Düse', pos: this.zuWelt(b.nozzle), farbe: '#ff8a3d', ziehe: (n) => { const l = this.zuLokal(n); S.dx = klemm(l[0], RAND_DUESE.x); S.dy = klemm(l[1], RAND_DUESE.y); S.dz = klemm(l[2], RAND_DUESE.z); } });
    aus.push({ name: 'Ziel', pos: this.zuWelt(b.nozzle.map((x, i) => x + b.dir[i] * AIM)), farbe: '#3aa0f0', ziehe: (n) => this.ziele(this.zuLokal(n)) });
    b.objs.forEach((o, i) => {
      if (!o.kind) return;
      aus.push({ name: KOERPERNAME[i], pos: this.zuWelt(o.c), farbe: '#cfd6e6', ziehe: (n) => {
        const l = this.zuLokal(n); S[`o${i}x`] = klemm(l[0], RAND.x); S[`o${i}y`] = klemm(l[1], RAND.y); S[`o${i}z`] = klemm(l[2], RAND.z);
      } });
    });
    return aus;
  }
  /** Richtung zum Ziel; das Pendeln wird herausgerechnet, gespeichert wird die Grundrichtung */
  ziele(l) {
    const S = this.S, d = norm(l.map((x, i) => x - [S.dx, S.dy, S.dz][i])), sw = +S.sway || 0, t = this.frame * DT;
    S.yaw = (Math.atan2(d[2], d[0]) * 180) / Math.PI + sw * 3.78 * Math.sin(t * 0.43);
    if (S.yaw > 180) S.yaw -= 360; if (S.yaw < -180) S.yaw += 360;
    S.pitch = klemm((Math.asin(klemm(d[1], [-1, 1])) * 180) / Math.PI - sw * 2.7 * Math.sin(t * 0.7), [-89, 89]);
  }

  get gruppen() {
    return [{ id: 'masstab', titel: 'Maßstab', offen: false, regler: [{ k: 'groesse', name: 'Maßstab (x)', min: 0.4, max: 12, schritt: 0.05, wert: this.S.groesse, info: '1 = Kasten 2,4 m breit, 10 = echte Größe der Quelle (24 m); der Boden bleibt auf dem Kartenboden' }] },
      ...GRUPPEN.map((g) => (g.id === 'rechnung' ? { ...g, wahl: g.wahl.map((w) => ({ ...w, wert: this.S.q })) } : g))];
  }
  get vorlagen() { return VORLAGEN; }
  set(k, v) {
    if (k === 'q') { if (v !== this.S.q && !this.baut) this.umbauen(v, this.B, this.H, true); return; }
    this.S[k] = +v;
    if (k === 'groesse') this.pos[1] = 6 * this.s;
  }
  get aktionen() { return [{ name: 'Strahl an/aus', tat: () => { this.S.an = this.S.an ? 0 : 1; this.raum.menueNeu?.(); } }]; }
  neuAufsetzen() { this.umbauen(this.S.q, this.B, this.H, true); }
  stats() { return this.sim ? `${this.sim.res.join('×')} · ${(this.sim.cells / 1e6).toFixed(2)} M Zellen · Schritt ${this.frame}` : 'startet'; }
  frei() {
    this.tot = true;
    this.raum.kette.vergiss(this.aus);
    this.vis?.frei(); this.sim?.destroy(); this.aus?.destroy(); this.szene?.frei(); this.uW?.destroy(); this.planck?.destroy();
  }
}
