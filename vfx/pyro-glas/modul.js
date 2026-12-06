// Fassung „Milch in Tee mit Glas“: PyroLiquid aus loveascent/Liquid (fluessigkeiten/pyroliquid, Stand 25.11., Tasse als dickes Glas,
// Glasbaustein = vfx/euler/glas.js). Für die Karte nur dieselben Einbettungsstellen wie in vfx/pyro (loeser.js: k[3]; bild.wgsl: eigene
// Objekte, Himmel gehört der Karte, HDR mit Deckung). Kleber unten = Kopie von vfx/pyro/modul.js.
// VFX „PyroLiquid“: eine Rechenkette (Gitter-Strömung, Dichte im Druckschritt) für Explosion, Flammenwerfer, Napalm, Vulkan, Atompilz,
// Rakete, Bodennebel, Milch in Tee und Planetenwolken. Löser (loeser.js, wgsl/) und Szenen (szenen.js) stammen unverändert aus PyroLiquid;
// einzige Shader-Änderung: bild.wgsl kann eingebettet zeichnen (ohne eigenen Boden/Himmel, mit Deckung in Alpha).
// Das Rechengebiet (Meter der Szene) wird auf „Breite auf der Karte“ skaliert; die Physik rechnet in ihren echten Maßen.
// WECHSELWIRKUNG (core/reize.js) über zwei Anschlüsse, die der Löser schon hat:
//   fester Reiz              → bewegtes Hindernis mit Temperatur (hindernis.wgsl, FE01 §4)
//   Hitze/Wasser ohne Körper → Zündflamme (quellen.wgsl: setzt nur θ)  ·  meldet heiße Quellen, Auftriebssäule, Druckwelle
import { SZENEN, SCHALTER as B, vorbereiten, setzeAnpassung } from './szenen.js';
import { Loeser } from './loeser.js';
import { abstand } from '../../core/reize.js';

const VERFAHREN = [
  [B.KLASSISCH, 'ρ konstant im Druck (klassisch)', 'aus = Dichte bleibt im Druckschritt (NG02 Gl. 11) → Druckwirbel'],
  [B.MACCORMACK, 'MacCormack-Transport', 'SE08: 2. Ordnung, Rückfall bei neuen Extrema'],
  [B.KUBISCH, 'Monoton kubisch', 'FE01 Anhang B statt trilinear'],
  [B.KONFINEMENT, 'Wirbelverstärkung', 'FE01 Gl. 9–11'],
  [B.AUSDEHNUNG, 'Ausdehnung durch Wärme', 'NG02-Expansion aus der Zustandsgleichung'],
  [B.RUEHREN, 'Rühren (Curl-Noise)', 'BR07 + Kolmogorov, nur wo Wirbel sind'],
];
// Qualitätsstufe der Karte → Gitterfaktor, Anteil Druck-Iterationen, Bildauflösung, Lichttakt, Strahlschritt
const STUFEN = {
  niedrig: { gitter: 0.4, iter: 0.5, aufl: 0.45, takt: 4, schritt: 1.8 },
  mittel: { gitter: 0.55, iter: 0.8, aufl: 0.6, takt: 3, schritt: 1.4 },
  hoch: { gitter: 0.75, iter: 1, aufl: 0.8, takt: 2, schritt: 1.1 },
  ultra: { gitter: 1, iter: 1, aufl: 1, takt: 2, schritt: 1 },
};
// Belichtung relativ zum Szenenwert (die Karte entwickelt mit ACES statt Abschneiden): helle Feuerbälle knapper, Flammenwerfer heller
const BELICHTUNG = { explosion: 0.12, rakete: 0.5, flammenwerfer: 4, napalm: 2 };
const BREITE = { tee: 2.5, nebel: 7, flammenwerfer: 6, napalm: 7, explosion: 7, rakete: 8, vulkan: 7, atompilz: 7, planet: 5 };
const norm = (v, max) => { const l = Math.hypot(...v); return l > max ? v.map((x) => (x / l) * max) : v; };

export function pyroModul(szene) {
  const standard = { groesse: BREITE[szene] ?? 7, iter: 20, tempo: 1, maxSchritte: 1, cfl: 1, belichtung: BELICHTUNG[szene] ?? 1, ruehren: 1, wiederholen: ['explosion', 'atompilz'].includes(szene) ? 12 : 0 };
  return {
    radius: 1, platz: (BREITE[szene] ?? 7) * 0.55, faellt: false, standard,
    erzeuge: async (raum, vorgabe) => { const p = new Pyro(raum, vorgabe, szene, standard); await p.starte(); return p; },
  };
}

class Pyro {
  constructor(raum, vorgabe, szene, standard) {
    this.raum = raum; this.dev = raum.gpu.device; this.name = vorgabe.name; this.pos = [...vorgabe.pos]; this.vel = [0, 0, 0];
    this.standard = standard;
    this.ui = { ...standard, ...vorgabe.S, szene, schalter: null, aufl: 1, schrittweite: 1, lichtTeiler: 2, ansicht: 0, huegel: false, schwert: false, ngAnpassung: false, glas: true, glasNg: 1.52, glasTint: 1 };   // Glas wie in loveascent/Liquid (app.js: glas an, n 1,52, Tönung 1)
    this.S = this.ui; this.extQ = []; this.extO = []; this.eigene = 0; this.l = null; this.laedt = false; this.tot = false; this.bildNr = 0;
    this.masse();
  }
  get stufenWerte() { return STUFEN[this.stufe && this.stufe !== 'global' ? this.stufe : this.raum.stufe]; }
  /** Weltmaße aus Szenengitter und „Breite auf der Karte“ */
  masse() {
    const sz = SZENEN[this.ui.szene], [nx, ny, nz] = sz.n, g = this.ui.groesse;
    this.s = g / sz.breite;                               // Karten-Meter je Szenen-Meter
    this.halb = [g / 2, (g * ny) / nx / 2, (g * nz) / nx / 2];
    const unten = this.pos[1] - (this.radius ?? this.halb[1]);
    this.radius = this.halb[1];
    if (this.l) this.pos[1] = Math.max(unten, this.raum.BODEN) + this.radius;
  }
  get ursprung() { return this.pos.map((x, i) => x - this.halb[i]); }
  zuLokal(w) { const o = this.ursprung; return w.map((x, i) => (x - o[i]) / this.s); }
  zuWelt(l) { const o = this.ursprung; return l.map((x, i) => o[i] + x * this.s); }

  async starte() {
    if (this.laedt) return; this.laedt = true;
    const alt = this.l; this.l = null;
    try {
      await this.dev.queue.onSubmittedWorkDone(); alt?.zerstoere();
      setzeAnpassung(!!this.ui.ngAnpassung);
      const sz = vorbereiten(this.ui.szene, this.ui);
      const f = this.stufenWerte.gitter; this.gebautStufe = f;
      sz.n = SZENEN[this.ui.szene].n.map((n) => Math.max(32, Math.round((n * f) / 8) * 8));
      sz.h = sz.breite / sz.n[0];
      sz.boden = { ...sz.boden, an: false };              // der Boden gehört der Karte
      // Anschlüsse für fremde Reize: eigene Quellen/Objekte zuerst, dann die fremden (der Löser nimmt je höchstens 4)
      const q0 = sz.quellen, o0 = sz.objekte, opt0 = sz.optik;
      sz.quellen = (t, ui, s) => [...q0(t, ui, s), ...this.extQ].slice(0, 4);
      sz.objekte = (t, ui, s) => { const eigen = o0(t, ui, s).slice(0, 4); this.eigene = eigen.length; return [...eigen, ...this.extO].slice(0, 4); };
      sz.optik = (u) => { const o = opt0(u), l = this.raum.licht; return { ...o, sonne: l.richtung, lx: o.lx * l.staerke }; };   // die eine Sonne der Karte
      this.eigeneQuellen = q0;
      const n = new Loeser(this.dev, sz, this.ui);
      await n.init('rgba16float'); n.schreibeOptik();
      if (this.tot) { n.zerstoere(); return; }
      this.l = n; this.lichtStand = ''; this.bildNr = 0;
    } finally { this.laedt = false; }
    this.raum.menueNeu?.();
  }

  /** fremde Reize → Hindernisse und Zündflammen des Lösers (Szenen-Meter) */
  anschliessen() {
    const reize = this.raum.reizeFuer(this.pos, this.halb, 8);
    this.extO = []; this.extQ = [];
    for (const z of reize) {
      const m = z.b ? z.a.map((x, i) => (x + z.b[i]) / 2) : z.a;
      if (z.fest) this.extO.push({ typ: 1, c: this.zuLokal(m), r: z.r / this.s, v: (z.wind ?? [0, 0, 0]).map((x) => x / this.s), T: z.T ?? 0 });
      else if (z.T || z.nass) {
        // Kapseln (Säulen, Strahlen): Punkt auf der Achse, der der Gebietsmitte am nächsten liegt
        let c = m;
        if (z.b) { const ab = z.b.map((x, i) => x - z.a[i]), l2 = ab.reduce((s, x) => s + x * x, 0) || 1;
          const t = Math.max(0, Math.min(1, ab.reduce((s, x, i) => s + (this.pos[i] - z.a[i]) * x, 0) / l2)); c = z.a.map((x, i) => x + ab[i] * t); }
        if (abstand(c, { a: this.pos, r: Math.hypot(...this.halb) }) > z.r) continue;
        this.extQ.push({ pos: this.zuLokal(c), r: z.r / this.s, vel: [0, 0, 0], an: 2, stoff: [0, 0, 0, 0], T: z.nass ? 285 : z.T, form: 0 });
      }
    }
  }

  /** Flammenwerfer: eine Kapsel entlang des Brennstoffstrahls (Ort und Richtung aus der Strahlquelle), nur solange Strahl und Zündflamme an sind.
   *  Länge = Quellgeschwindigkeit · Szenenzeit, höchstens bis zum Gebietsrand.
   *  Näherungen ohne Quelle: gerade Front ohne Bremsung/Auftrieb; 1100 K, Mindestradius 0,1 · Breite und Windgrenze 8 m/s (wie bei den Säulen unten). */
  reizStrahl(l) {
    const qs = this.eigeneQuellen(l.zeit, this.ui, l.sz), q = qs.find((x) => x.an === 1);
    if (!q || !qs.some((x) => x.an && x.T > 500)) return [];
    const U = Math.hypot(...q.vel), d = q.vel.map((x) => x / U);
    const rand = Math.min(...d.map((x, i) => (x ? ((x > 0 ? l.sz.n[i] * l.sz.h : 0) - q.pos[i]) / x : Infinity)));
    const lang = Math.min(U * l.zeit, rand);
    return [{ a: this.zuWelt(q.pos), b: this.zuWelt(q.pos.map((x, i) => x + d[i] * lang)), r: Math.max(q.r * this.s, this.ui.groesse * 0.1), T: 1100,
      wind: norm(q.vel.map((x) => x * this.s), 8) }];
  }

  /** Napalm: die gezündete Wolke, auch nach dem Quellenende. Kapsel von der Hinter- zur Vorderkante auf der Wurfbahn ab dem Zünder
   *  (Ort, Tempo, g aus der Szene); sie bleibt liegen, sobald die Vorderkante einen Wolkenradius über der Bodenwand ist.
   *  Temperatur: Kühlgesetz des Lösers (reaktion.wgsl P8, NG02 Gl. 17) dq/dt = −k q⁴ → q = (1 + 3kτ)^(−1/3), τ ab Quellenende.
   *  Näherungen ohne Quelle für diese Szene: Wurfbahn ohne Luftwiderstand/Mitnahme/Auftrieb; Mischung mit Kaltluft und Nachbrennen fehlen in der
   *  Temperatur; Mindestradius 0,1 · Breite. Meldeende am Draper-Punkt 798 K (Literaturwert für sichtbares Glühen); Ort und Dauer nicht am Bild gemessen. */
  reizNapalm(l) {
    const sz = l.sz, ENDE = 0.35;                          // Quellenende wie in szenen.js napalm.quellen
    const [stoff, zuender] = this.eigeneQuellen(0, this.ui, sz), p = zuender.pos, v = zuender.vel, g = sz.gBetrag;
    const Ta = sz.amb.T0, Tm = sz.feuer.Tmax, k = sz.feuer.cT / (Tm - Ta);
    const T = Ta + (Tm - Ta) * Math.cbrt(1 / (1 + 3 * k * Math.max(0, l.zeit - ENDE)));
    if (T < 798) return [];
    const landung = (v[1] + Math.sqrt(v[1] ** 2 + 2 * g * (p[1] - stoff.r))) / g, te = Math.min(l.zeit, landung);
    const bahn = (t) => this.zuWelt([p[0] + v[0] * t, p[1] + v[1] * t - 0.5 * g * t * t, p[2] + v[2] * t]);
    return [{ a: bahn(Math.max(te - ENDE, 0)), b: bahn(te), r: Math.max(stoff.r * this.s, this.ui.groesse * 0.1), T,
      wind: l.zeit < ENDE ? norm(v.map((x) => x * this.s), 8) : [0, 0, 0] }];
  }

  reize() {
    const l = this.l; if (!l) return [];
    const sz = l.sz, aus = [], t = l.zeit;
    if (sz.id === 'flammenwerfer') return this.reizStrahl(l);
    if (sz.id === 'napalm') return this.reizNapalm(l);
    for (const q of this.eigeneQuellen(t, this.ui, sz)) {
      if (!q.an || !(q.T > 500)) continue;
      const a = this.zuWelt(q.pos), r = Math.max(q.r * this.s, 0.25), wind = norm(q.vel.map((x) => x * this.s), 8);
      aus.push({ a, r, T: Math.min(q.T, 2400), wind });
      const d = Math.hypot(...wind) > 0.2 ? norm(wind.map((x) => x * 100), 1) : [0, 1, 0], lang = this.ui.groesse * 0.4;
      aus.push({ a, b: a.map((x, i) => Math.max(i === 1 ? this.raum.BODEN : -1e9, x + d[i] * lang)), r: Math.max(r, this.ui.groesse * 0.1), T: 1100, wind });
    }
    if (this.ui.szene === 'explosion' || this.ui.szene === 'atompilz') {
      const m = this.zuWelt([sz.breite / 2, sz.breite * (this.ui.szene === 'explosion' ? 0.13 : 0.1), sz.breite / 2]);
      const seit = l.schritte / 60;                         // Karten-Sekunden seit der Zündung
      if (seit < 5) aus.push({ a: [m[0], m[1] + seit * 0.35, m[2]], r: this.ui.groesse * (0.1 + 0.06 * Math.min(seit, 2)), T: Math.max(600, 2200 - 350 * seit), wind: [0, 2, 0] });
      if (seit < 0.8) aus.push({ a: m, r: this.ui.groesse * 0.85, druck: 14 * (1 - seit / 0.8) });
    }
    return aus;
  }

  zeichne(enc, k, W, H) {
    const e = this.stufenWerte;
    if (e.gitter !== this.gebautStufe && !this.laedt) this.starte();
    if (Math.abs(this.s - this.ui.groesse / SZENEN[this.ui.szene].breite) > 1e-12) this.masse();
    const l = this.l; if (!l) return null;
    if (this.physik) {
      this.anschliessen();
      const sz = l.sz, dt = (this.ui.cfl * sz.h) / Math.max(l.umax, 0.5 * sz.konf.U, 1e-6);
      const n = Math.max(1, Math.min(this.ui.maxSchritte, Math.ceil((this.ui.tempo * this.raum.dt) / dt)));
      for (let i = 0; i < n; i++) l.schritt(dt, Math.max(3, Math.round(this.ui.iter * e.iter)));
      l.letztesDt = dt;
      if (this.ui.wiederholen > 0 && l.schritte / 60 > this.ui.wiederholen) this.starte();
    }
    const b = Math.max(16, Math.round(W * e.aufl)), h = Math.max(16, Math.round(H * e.aufl));
    let neu = false;
    if (b !== this.b || h !== this.h) {
      this.aus?.destroy(); this.raum.kette.vergiss(this.aus);
      this.aus = this.dev.createTexture({ label: this.name + ': Bild', size: [b, h], format: 'rgba16float', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
      this.b = b; this.h = h; neu = true;
    }
    const licht = this.raum.licht, stand = [...licht.richtung, licht.staerke].join();
    const lichtNeu = stand !== this.lichtStand;
    if (lichtNeu) { this.lichtStand = stand; l.schreibeOptik(); }
    const p = this.zuLokal(k.pos);
    const sw = this.ui.schrittweite; this.ui.schrittweite = e.schritt;
    l.zeichne({ getCurrentTexture: () => this.aus }, { pos: p, vor: k.vor, rechts: k.rechts, hoch: k.oben, fov: (k.fov * 180) / Math.PI, aspekt: W / H, eingebettet: () => this.eigene + 1 },
      lichtNeu || neu || (this.physik && this.bildNr++ % e.takt === 0));
    this.ui.schrittweite = sw;
    return this.aus;
  }

  get gruppen() {
    const s = this.ui.schalter ?? SZENEN[this.ui.szene].schalter;
    const r = (k, name, min, max, schritt, info) => ({ k, name, min, max, schritt, wert: this.standard[k], info });
    return [
      { id: 'regler', titel: 'Effekt', offen: true, wahl: [{ k: '~szene', name: 'Szene', optionen: Object.entries(SZENEN).map(([id, z]) => [id, z.name]), wert: this.ui.szene }], regler: [
        r('groesse', 'Breite auf der Karte (m)', 1.5, 16, 0.5), r('tempo', 'Zeit je Sekunde (×)', 0.05, 4, 0.05), r('wiederholen', 'Neu zünden alle … s (0 = nie)', 0, 40, 1),
        r('belichtung', 'Belichtung (×)', 0.05, 8, 0.05), r('iter', 'Druck-Iterationen', 8, 120, 2), r('maxSchritte', 'Schritte je Bild höchstens', 1, 6, 1),
        r('cfl', 'CFL-Zahl', 0.25, 1.75, 0.05), r('ruehren', 'Rühr-Faktor', 0, 3, 0.1)] },
      { id: 'verfahren', titel: 'Rechenverfahren', haken: VERFAHREN.map(([bit, name, info]) => ({ k: '~b' + bit, name, info, an: !!(s & bit) })) },
    ];
  }
  set(k, v) {
    if (k === '~szene') { this.ui.szene = v; this.ui.schalter = null; this.masse(); this.starte(); return 'panel'; }
    if (k.startsWith('~b')) { const bit = +k.slice(2), s = this.ui.schalter ?? SZENEN[this.ui.szene].schalter; this.ui.schalter = v ? s | bit : s & ~bit; return; }
    if (typeof this.ui[k] === 'number') this.ui[k] = +v;
  }
  get aktionen() { return [{ name: 'Neu zünden', tat: () => this.starte() }]; }
  neuAufsetzen() { this.pos = [...this.start]; this.starte(); }
  stats() { const l = this.l; return l ? `Gitter ${l.sz.n.join('×')} · ${(l.N / 1e6).toFixed(2)} M Zellen` : 'baut …'; }
  frei() { this.tot = true; this.l?.zerstoere(); this.l = null; this.aus?.destroy(); this.raum.kette.vergiss(this.aus); }
}
