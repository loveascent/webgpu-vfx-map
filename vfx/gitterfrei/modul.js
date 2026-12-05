// VFX „PyroLiquid gitterfrei“: Wirbelteilchen ohne Gitter (alle Summen O(N²) auf der GPU). Strahl nach unten auf Boden, Startring, Keile, Rumpf.
// Löser (loeser.js, *.wgsl) und Tabellen (tabellen.js) aus PyroLiquid public/pyro/frei/; Adapter nach public/raum/module/frei.js.
// Eingebettet: eigene rgba16float-Textur, vormultipliziert, HDR linear, ohne eigenen Boden und Himmel (ACES + Gamma macht die Karte).
// Die Szene rechnet in eigenen Metern; SZENE.breite Szenen-Meter werden auf „Breite auf der Karte“ skaliert. Der Szenenboden y = 0 (Spiegelwand
// der Rechnung) ist die Unterkante des Effekts. zeichne() wartet nie auf die GPU: alle CPU-Auslesen laufen im Hintergrund (loeser.js).
// WECHSELWIRKUNG (core/reize.js): meldet die heiße Düse (Kapsel bis zum Boden) und die heiße Wolke (aus der Hintergrund-Auslese). Empfängt nichts.
import { Frei } from './loeser.js';
import { FORMELN, REGLER, VORLAGEN, paramVon, optikVon } from './tabellen.js';

// breite: gewählter Bezugsrahmen (nichts wird abgeschnitten) · hoehe: Oberkante des Rumpfs = HR 5,6 + RL 46 (tabellen.js paramVon, fest)
const SZENE = { breite: 60, hoehe: 51.6 };
const KARTENBREITE = 8;
// Qualitätsstufe der Karte → die vier Stufen des Raum-Moduls: Bildbreite und Schatten-Teilchen; die Formeln bleiben unverändert
const STUFEN = { niedrig: { bb: 0.5, vd: 0.2 }, mittel: { bb: 0.65, vd: 0.35 }, hoch: { bb: 0.8, vd: 0.6 }, ultra: { bb: 1, vd: 1 } };
const LIVE = ['verdecker', 'schalter', 'turb', 'Cs', 'cT', 'konf', 'kutta', 'g', 'Zst', 'misch', 'dTstrahl', 'dTadiabat', 'sigMin'];
const norm = (v, max) => { const l = Math.hypot(...v); return l > max ? v.map((x) => (x / l) * max) : v; };
const gerade = (v) => Math.max(2, Math.round(v) & ~1);

class Gitterfrei {
  constructor(raum, name, pos, S) {
    this.raum = raum; this.dev = raum.gpu.device; this.name = name; this.pos = [...pos]; this.vel = [0, 0, 0];
    const ui = { darst: 'flaeche', groesse: KARTENBREITE };
    for (const r of REGLER) ui[r[0]] = r[5];
    for (const f of FORMELN) ui['F_' + f[0]] = f[3];
    this.ui = Object.assign(ui, S); this.S = this.ui;
    if (ui.darst !== 'flaeche' && !ui.markerJeScheibe) ui.markerJeScheibe = 300;
    this.f = null; this.bau = null; this.tot = false; this.aus = null; this.b = 0; this.h = 0; this.hatBild = false; this.stand = 0; this.schluessel = '';
    this.masse();
  }

  // ---------- Maße ----------
  masse() {
    const g = this.ui.groesse, unten = this.radius === undefined ? null : this.pos[1] - this.radius;
    this.s = g / SZENE.breite;                              // Karten-Meter je Szenen-Meter
    this.halb = [g / 2, (SZENE.hoehe * this.s) / 2, g / 2];
    this.radius = this.halb[1];
    if (unten !== null) this.pos[1] = Math.max(unten, this.raum.BODEN) + this.radius;
    this.groesseStand = g;
  }
  /** Weltpunkt des Szenen-Ursprungs: Szene liegt in x/z mittig, ihr Boden ist die Unterkante */
  get ursprung() { return [this.pos[0], this.pos[1] - this.radius, this.pos[2]]; }
  zuLokal(w) { const o = this.ursprung; return w.map((x, i) => (x - o[i]) / this.s); }
  zuWelt(l) { const o = this.ursprung; return l.map((x, i) => o[i] + x * this.s); }

  // ---------- Löser ----------
  /** Löser neu aufbauen; das letzte Bild bleibt stehen, bis der neue zeichnet */
  starte() {
    if (this.bau || this.tot) return this.bau ?? Promise.resolve();
    this.bau = (async () => {
      const alt = this.f; this.f = null;
      await this.dev.queue.onSubmittedWorkDone(); alt?.frei();
      const n = new Frei(this.dev, paramVon(this.ui));
      await n.init('rgba16float');
      if (this.tot) { n.frei(); return; }
      this.f = n; this.stand++; this.heiss = null;
    })().finally(() => { this.bau = null; });
    return this.bau;
  }
  neuStarten() { this.starte().catch((e) => { console.error(this.name, e); this.raum.gpu.fehler.push(`${this.name}: ${e.message}`); }); }
  /** Werte, die ohne Neustart wirken */
  live(stufe) {
    const q = paramVon(this.ui), p = this.f.p;
    for (const k of LIVE) p[k] = q[k];
    p.verdecker = Math.round(q.verdecker * stufe.vd);
    p.duesen[0].U = this.ui.U; p.duesen[0].ende = this.ui.ende;
  }
  /** Licht des Raum-Moduls; das Himmelslicht von oben kommt aus der einen Sonne der Karte (Richtung und Stärke) */
  optik() {
    const o = optikVon(this.ui), l = this.raum.licht, i = o.lichter.findIndex((x) => !x.punkt);
    o.lichter[i] = { ...o.lichter[i], x: l.richtung, f: o.lichter[i].f.map((v) => v * l.staerke) };
    return o;
  }

  zeichne(enc, k, W, H) {
    if (this.ui.groesse !== this.groesseStand) this.masse();
    const f = this.f, bisher = () => (this.hatBild ? this.aus : null);
    if (!f) return bisher();
    const ui = this.ui, stufenName = this.stufe && this.stufe !== 'global' ? this.stufe : this.raum.stufe, stufe = STUFEN[stufenName] ?? STUFEN.mittel;
    this.live(stufe);
    if (this.physik) {
      if (f.zeit > ui.tmax || f.nE > f.maxE - 3000) { this.neuStarten(); return bisher(); }
      for (let i = 0; i < ui.jeBild; i++) f.schritt((ui.cfl * ui.h) / Math.max(ui.U, 10));
    }
    const b = gerade(Math.max(160, Math.min(W, ui.breite * stufe.bb))), h = gerade((b * H) / W);
    if (b !== this.b || h !== this.h) {
      this.raum.kette.vergiss(this.aus); this.aus?.destroy();
      this.aus = this.dev.createTexture({ label: this.name + ': Bild', size: [b, h], format: 'rgba16float', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
      this.b = b; this.h = h; this.hatBild = false; this.schluessel = '';
    }
    const licht = this.raum.licht;
    const schluessel = [...k.pos, ...k.vor, k.fov, W / H, ...this.pos, this.s, ...licht.richtung, licht.staerke, stufenName, this.stand].join();
    if (!this.physik && this.hatBild && schluessel === this.schluessel) return this.aus;   // angehalten und nichts geändert: kein neues Bild rechnen
    if (f.nE > f.fix || ui.darst !== 'gas') {
      const ziel = { canvas: { width: b, height: h }, getCurrentTexture: () => this.aus };
      const kam = { pos: this.zuLokal(k.pos), vor: k.vor, rechts: k.rechts, hoch: k.oben, fov: (k.fov * 180) / Math.PI, aspekt: W / H };
      if (ui.darst === 'gas' && f.nM) f.zeichne(ziel, kam, this.optik()); else f.zeichneFl(ziel, kam, this.optik());
      this.hatBild = true; this.schluessel = schluessel;
    }
    return bisher();
  }

  // ---------- Wechselwirkung ----------
  /** heiße Wolke (T > 500 K) aus der letzten fertigen Hintergrund-Auslese: Schwerpunkt, quadratisch gemittelter Abstand, mittlere Temperatur (Szenen-Meter) */
  wolke(f) {
    const q = this.ui.darst === 'flaeche' ? f.pre : f.mA?.fertig;
    if (!q?.N) return null;
    if (this.heiss?.q === q) return this.heiss.w;
    const T0 = f.p.T0 ?? 290, a = q.mk;
    let n = 0, G = 0, T = 0, rr = 0; const c = [0, 0, 0];
    for (let i = 0; i < q.N; i++) { const o = i * 8, dT = a[o + 3]; if (!(T0 + dT > 500)) continue; n++; G += dT; for (let j = 0; j < 3; j++) c[j] += a[o + j] * dT; }
    let w = null;
    if (n) {
      for (let j = 0; j < 3; j++) c[j] /= G;
      for (let i = 0; i < q.N; i++) { const o = i * 8, dT = a[o + 3]; if (!(T0 + dT > 500)) continue; T += dT; rr += (a[o] - c[0]) ** 2 + (a[o + 1] - c[1]) ** 2 + (a[o + 2] - c[2]) ** 2; }
      w = { c, r: Math.sqrt(rr / n), T: T0 + T / n };
    }
    this.heiss = { q, w };
    return w;
  }
  reize() {
    const f = this.f; if (!f || f.nE <= f.fix) return [];
    const ui = this.ui, du = f.p.duesen[0], T0 = f.p.T0 ?? 290, aus = [], U = f.U(du, f.zeit);
    if (U > 1) {
      const dT = ui.F_FLAMME ? ui.dTstrahl : du.dT;
      aus.push({ a: this.zuWelt(du.c), b: this.zuWelt([du.c[0], 0.3, du.c[2]]), r: Math.max(du.a * this.s, 0.25), T: Math.min(T0 + dT, 2400), wind: norm([0, -U * this.s, 0], 8) });
    }
    const w = this.wolke(f);
    if (w) aus.push({ a: this.zuWelt(w.c), r: Math.max(w.r * this.s, 0.25), T: Math.min(w.T, 2400) });
    return aus;
  }

  // ---------- Bedienung (core/panel.js) ----------
  get gruppen() {
    const gr = [...new Set(REGLER.map((r) => r[6]))];
    return [
      { id: 'effekt', titel: 'Effekt', offen: true,
        wahl: [{ k: 'darst', name: 'Darstellung', optionen: [['flaeche', 'Flüssigkeit (Mischung)'], ['marker', 'Flüssigkeit (Farbteilchen)'], ['gas', 'Wolke (Gas-Darstellung)']], wert: 'flaeche' }],
        regler: [{ k: 'groesse', name: 'Breite auf der Karte (m)', min: 2, max: 16, schritt: 0.5, wert: KARTENBREITE, info: `${SZENE.breite} Szenen-Meter werden auf diese Breite abgebildet` }] },
      { id: 'formeln', titel: 'Formeln (jede einzeln)', offen: true, haken: FORMELN.map(([k, name, info, an]) => ({ k: 'F_' + k, name, info, an: !!an })),
        knoepfe: Object.entries(VORLAGEN).map(([name, werte]) => ({ name, tat: () => { Object.assign(this.ui, werte); this.stand++; this.raum.menueNeu?.(); } })) },
      ...gr.map((g) => ({ id: g, titel: g, offen: g === 'Vermengung und Feuer', regler: REGLER.filter((r) => r[6] === g).map(([k, name, min, max, schritt, wert, , neu]) => ({ k, name, min, max, schritt, wert, neu: !!neu })) })),
    ];
  }
  set(k, v) {
    if (!(k in this.ui)) return;
    this.stand++;
    if (k !== 'darst') { this.ui[k] = +v; return; }
    this.ui.darst = v;
    if (v !== 'flaeche' && !this.ui.markerJeScheibe) { this.ui.markerJeScheibe = 300; this.neuStarten(); return 'panel'; }
  }
  get aktionen() { return [{ name: 'Neustart', tat: () => this.neuStarten() }]; }
  neuAufsetzen() { this.pos = [...this.start]; this.neuStarten(); }
  stats() { const f = this.f; return f ? `t = ${f.zeit.toFixed(2)} s · ${f.nE - f.fix} Wirbelelemente (O(N²)) · Bild ${this.b}×${this.h} · Verdecker ${f.p.verdecker}` : 'baut …'; }
  async vorFrei() { this.tot = true; await this.bau?.catch(() => {}); }
  frei() {
    this.tot = true; this.f?.frei(); this.f = null;
    this.raum.kette.vergiss(this.aus); this.aus?.destroy(); this.aus = null; this.hatBild = false;
  }
}

export default {
  radius: (SZENE.hoehe * KARTENBREITE) / SZENE.breite / 2, platz: KARTENBREITE * 0.55, faellt: false, standard: { groesse: KARTENBREITE },
  async erzeuge(raum, { name, pos, S }) {
    const g = new Gitterfrei(raum, name, pos, S);
    await g.starte();
    return g;
  },
};
