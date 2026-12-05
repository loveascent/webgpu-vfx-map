// VFX „Feuer“ und „Rauch“: 3D-Gaslöser (lib/physik/gas: Quellen/Phasen, MacCormack, Auftrieb, Wirbelverstärkung, Mehrgitter-Druck, Projektion)
// mit eigenem Volumenbild (volumen.js: Planck-Glühen + Mehrfachstreuung).
// Bezugssystem: das Gasgitter ruht im Bezugssystem des Balls; die Scheinbeschleunigung seiner Bewegung geht als wirksame Schwerkraft g − a in den Löser.
// WECHSELWIRKUNG (core/reize.js), ohne einen anderen Effekt zu kennen:
//   empfängt  fest → Wand im Randfeld des Lösers · Hitze/Kälte → Temperatur gleitet zum Reiz (dieselbe Relaxation wie die Kugelquelle)
//             Wasser → Newton-Abkühlung, Brennerwärme wird gelöscht, heißes Gas wird zu hellem Dampf · Wind/Druck → u gleitet zur Windgeschwindigkeit
//   meldet    heißen Kern und Auftriebssäule (Hitze + Aufwind)
import { GasVolumen } from '../../lib/physik/gas/gas.js';
import { FeuerVolumen } from './volumen.js';
import { schwarzkoerperTabelle } from '../../lib/licht/schwarzkoerper.js';
import { uniform, rechnen, binden, verteilen } from '../../lib/kern/gpu.js';
import { windBei } from '../../core/reize.js';

const MAX_REIZE = 8;
const GITTER = { niedrig: 48, mittel: 96, hoch: 128, ultra: 160 };      // Zellen je Kante des Gasgitters
const KASTEN = 6;      // Gitterbreite in Ballradien
const SCHRITT = 1 / 60; // Rechenschritt des Gases (s)

const QUELLE = /* wgsl */`
struct Quelle {
  zellen: vec4u,   // Zellen je Achse, w = Anzahl Reize
  gitter: vec4f,   // Kastenmitte im Rahmen des Balls [m], w = Zellgröße h [m]
  kugel: vec4f,    // Radius [m], Quelltemperatur [K], Relaxationsrate der Temperatur [1/s], Boden-Höhe im Rahmen des Balls [m]
  abgabe: vec4f,   // Abgabe je Sekunde: Kondensat, Dampf, Staub · w = Zeit [s]
  muster: vec4f,   // Flackern der Quelle: Stärke 0..1, Fleckgröße [m], Aufstieg [m/s] · w = Wandtemperatur [K]
  unruhe: vec4f,   // Turbulenz: Grundbeschleunigung [m/s²], Zuwachs je Strömungstempo [1/s], Wirbelgröße [m], Wandertempo [m/s]
}
@group(0) @binding(0) var<uniform> Q: Quelle;
@group(0) @binding(1) var skal: texture_3d<f32>;
@group(0) @binding(2) var vel: texture_3d<f32>;
@group(0) @binding(3) var raten_aus: texture_storage_3d<rgba32float, write>;
@group(0) @binding(4) var kraft_aus: texture_storage_3d<rgba32float, write>;
@group(0) @binding(5) var rand_aus: texture_storage_3d<rgba16float, write>;
// Reize anderer Effekte im Rahmen des Balls (Meter): a = (Anfang, Radius), b = (Ende, fest), w = (Wind m/s, T K), e = (Wasser, 0, 0, 0). Anzahl = Q.zellen.w
struct Reiz { a: vec4f, b: vec4f, w: vec4f, e: vec4f }
@group(0) @binding(6) var<uniform> rz: array<Reiz, 8>;
fn kapsel(p: vec3f, a: vec3f, b: vec3f) -> f32 { let ab = b - a; let l2 = dot(ab, ab); let t = select(0.0, clamp(dot(p - a, ab) / max(l2, 1e-9), 0.0, 1.0), l2 > 1e-9); return length(p - a - ab * t); }

// Wertrauschen: je Gitterpunkt ein Zufallswert aus einem Ganzzahl-Hash, dazwischen kubisch geglättet; Ergebnis in [-1, 1]
fn gitterwert(c: vec3i, kanal: u32) -> f32 {
  let k = bitcast<vec3u>(c);
  var h = k.x * 0x6b3a9d57u + k.y * 0x2f1c84e5u + k.z * 0x51e7b2c9u + kanal * 0x3c8f61abu;
  h = (h ^ (h >> 15u)) * 0x47a9e3b1u;
  h = (h ^ (h >> 13u)) * 0x7d2b5c93u;
  h ^= h >> 17u;
  return f32(h >> 8u) / 8388608.0 - 1.0;
}
fn wertrauschen(p: vec3f, kanal: u32) -> f32 {
  let fuss = floor(p); let i = vec3i(fuss); let f = p - fuss; let g = f * f * (3.0 - 2.0 * f);
  var summe = 0.0;
  for (var e = 0u; e < 8u; e++) {
    let ecke = vec3u(e & 1u, (e >> 1u) & 1u, e >> 2u);
    let w = mix(1.0 - g, g, vec3f(ecke));
    summe += w.x * w.y * w.z * gitterwert(i + vec3i(ecke), kanal);
  }
  return summe;
}
// Flackern: zwei Fleckgrößen, die mit der Zeit nach oben wandern; teilt die Quelle in starke und schwache Stellen
fn flackern(p: vec3f) -> f32 {
  if (Q.muster.x <= 0.0) { return 1.0; }
  let q = (p - vec3f(0.0, Q.muster.z * Q.abgabe.w, 0.0)) / Q.muster.y;
  let r = 0.7 * wertrauschen(q, 11u) + 0.3 * wertrauschen(q * 2.3, 12u);
  return mix(1.0, 1.8 * smoothstep(-0.35, 0.4, r), Q.muster.x);
}

@compute @workgroup_size(4, 4, 4)
fn quelle(@builtin(global_invocation_id) id: vec3u) {
  if (any(id >= Q.zellen.xyz)) { return; }
  let c = vec3i(id); let h = Q.gitter.w;
  let p = Q.gitter.xyz + (vec3f(id) + 0.5 - 0.5 * vec3f(Q.zellen.xyz)) * h;        // Zellmitte im Rahmen des Balls (Meter)
  let s = textureLoad(skal, c, 0);
  let u = textureLoad(vel, c, 0).xyz * h;                                          // Strömung in m/s
  var wand = (p.y - Q.kugel.w) / h; var wandT = Q.muster.w;                        // Boden = feste Wand (Abstand in Zellen, <0 = fest)

  // Kugelquelle mit weichem Rand: gibt Stoffe ab, die Temperatur strebt zur Quelltemperatur
  let form = 1.0 - smoothstep(Q.kugel.x - 1.5 * h, Q.kugel.x + 0.5 * h, length(p));
  var anteil = 0.0;
  if (form > 0.0) { anteil = form * flackern(p); }
  var raten = vec4f(Q.abgabe.x, 0.0, Q.abgabe.y, Q.abgabe.z) * anteil;             // Kondensat, Wärme [K/s], Dampf, Staub
  raten.g = Q.kugel.z * anteil * (Q.kugel.y - s.g);

  // Turbulenz: drei unabhängige Rauschkanäle als Kraft, nur wo warmes oder beladenes Gas ist; der Druck macht sie wieder divergenzfrei
  let belegt = clamp(max((s.g - 305.0) / 450.0, 7.0 * (s.r + s.a)), 0.0, 1.0);
  let staerke = Q.unruhe.x + Q.unruhe.y * length(u);
  var beschl = vec3f(0.0);                                                         // m/s²
  if (belegt > 0.0 && staerke > 0.0) {
    let q = (p - vec3f(0.0, Q.unruhe.w * Q.abgabe.w, 0.0)) / Q.unruhe.z;
    beschl = vec3f(wertrauschen(q, 21u), wertrauschen(q, 22u), wertrauschen(q, 23u)) * (staerke * belegt);
  }

  var loesch = 0.0;
  for (var i = 0u; i < Q.zellen.w; i++) {
    let z = rz[i]; let d = kapsel(p, z.a.xyz, z.b.xyz) - z.a.w;
    if (z.b.w > 0.5 && d / h < wand) { wand = d / h; wandT = select(Q.muster.w, z.w.w, z.w.w > 0.0); }
    let g = 1.0 - smoothstep(0.0, max(0.5 * z.a.w, 2.0 * h), d);                   // Einflusszone um den Reiz
    if (g <= 0.0) { continue; }
    if (z.w.w > 0.0 && z.b.w < 0.5) { raten.g += 6.0 * g * (z.w.w - s.g); }         // Temperatur gleitet zum Reiz (heizt oder kühlt)
    if (z.e.x > 0.0) {
      let nass = g * z.e.x; loesch = max(loesch, nass);
      raten.g -= 12.0 * nass * max(s.g - 290.0, 0.0);                               // Newton-Abkühlung durch Wasser
      raten.r += nass * clamp((s.g - 373.0) / 600.0, 0.0, 1.0) * 2.0;               // Wasser trifft heißes Gas: heller Dampf
    }
    if (dot(z.w.xyz, z.w.xyz) > 1e-4) { beschl += (z.w.xyz - u) * (3.0 * g); }      // Widerstand: u → Wind
  }
  if (loesch > 0.0) { raten.g = min(raten.g, mix(raten.g, 0.0, loesch)); raten.a *= 1.0 - loesch; raten.b *= 1.0 - loesch; }
  textureStore(rand_aus, c, vec4f(clamp(wand, -4.0, 64.0), wandT, 0.0, 0.0));
  textureStore(raten_aus, c, raten);
  textureStore(kraft_aus, c, vec4f(beschl / h, 0.0));                               // Zellen/s²
}`;

const REGLER_GEMEINSAM = [
  ['wirbel', 'Wirbelverstärkung', 0, 2, 0.05, 0.8, 'Gibt dem Gas die Kleinwirbel zurück, die das Gitter verschluckt (Fedkiw, Stam, Jensen 2001).'],
  ['turb', 'Turbulenz (m/s²)', 0, 6, 0.1, 2.5, 'Zufällige Wirbelkraft im Gas. 0 = glatte Strömung.'],
  ['licht', 'Licht', 0, 3, 0.05, 1, 'Helligkeit der Sonne im Rauch.'],
  ['umgebung', 'Umgebungslicht', 0, 1, 0.01, 0.15, 'Gleichmäßiges Licht von allen Seiten, das auch die Schattenseite des Rauchs aufhellt.'],
  ['dicht', 'Deckkraft', 2, 60, 1, 22, 'Auslöschung je Rauch- und Rußdichte. Hoch = dichte Schwaden, niedrig = durchscheinend.'],
];

export const FEUERBALL = {
  art: 'feuerball', name: 'Feuer', faellt: true, platz: 2.4, verfahren: 'V-STABLE-FLUID (3D-Gas) + Planck-Glühen', modus: 'feuer', radius: 0.8,
  regler: [
    ['hitze', 'Quelltemperatur (K)', 800, 3200, 50, 2300, 'Temperatur der brennenden Kugel. Die Farbe folgt dem Planckschen Strahlungsgesetz: 1000 K dunkelrot, 1900 K orange, 3000 K gelbweiß.'],
    ['russ', 'Rußmenge', 0, 3, 0.05, 0.5, 'Wie viel Ruß die Flamme führt. Heißer Ruß leuchtet (Kirchhoff: was absorbiert, strahlt), kalter wird Rauch.'],
    ['brennstoff', 'Brennstoffdampf', 0, 3, 0.05, 2, 'Heller Dampfkern der Flamme (Dampf glüht bei hoher Temperatur und kondensiert beim Abkühlen zu Rauch).'],
    ['dampfglut', 'Glühen des Flammenkerns', 0, 20, 0.5, 4, 'Wie stark der heiße Brennstoffdampf selbst leuchtet.'],
    ['glut', 'Helligkeit der Glut', 0.2, 4, 0.05, 1.8, 'Maßstab des Planck-Leuchtens im Bild.'],
    ['rauschen', 'Quellen-Rauschen', 0, 1, 0.05, 0.9, 'Rauschen teilt die Quelle in starke und schwache Stellen und bricht die Flamme in Zungen auf.'],
    ['korn', 'Rauschgröße (× Radius)', 0.1, 1.5, 0.05, 0.5, 'Größe der Rauschmuster.'],
    ['abkuehl', 'Lineare Abkühlung (K/s)', 0, 2500, 25, 700, 'Gleichmäßiger Temperaturverlust je Sekunde. Lässt die Flammenspitze enden.'],
    ['turbtempo', 'Turbulenz nach Tempo', 0, 2, 0.05, 0.6, 'Zusätzliche Turbulenz, wo das Gas schnell strömt.'],
    ...REGLER_GEMEINSAM,
  ],
  standard: { hitze: 2300, russ: 0.5, brennstoff: 2, dampfglut: 4, glut: 1.8, umgebung: 0.15, dicht: 22, rauschen: 0.9, korn: 0.5, abkuehl: 700, turbtempo: 0.6, wirbel: 0.8, turb: 2.5, licht: 1 },
  erzeuge(raum, vorgabe) { return new Gasball(raum, vorgabe, FEUERBALL); },
};

export const RAUCHBALL = {
  art: 'rauchball', name: 'Rauch', faellt: true, platz: 2.8, verfahren: 'V-STABLE-FLUID (3D-Gas), Streuung nach Wrenninge 2013', modus: 'rauch', radius: 1.0,
  regler: [
    ['waerme', 'Quelltemperatur (K)', 290, 700, 10, 380, 'Temperatur des Rauchs an der Quelle. Warmer Rauch steigt (Auftrieb g·(1 − T_umg/T)).'],
    ['menge', 'Rauchmenge', 0, 5, 0.05, 0.7, 'Rauchdichte, die die Kugel je Sekunde abgibt.'],
    ...REGLER_GEMEINSAM,
  ],
  standard: { waerme: 380, menge: 0.7, umgebung: 0.15, dicht: 22, wirbel: 0.8, turb: 2.5, licht: 1 },
  erzeuge(raum, vorgabe) { return new Gasball(raum, vorgabe, RAUCHBALL); },
};

class Gasball {
  constructor(raum, vorgabe, modul) {
    this.raum = raum; this.gpu = raum.gpu; this.dev = raum.gpu.device; this.modul = modul;
    this.art = modul.art; this.name = vorgabe.name; this.id = vorgabe.id;
    this.pos = [...vorgabe.pos]; this.vel = [0, 0, 0]; this.start = [...vorgabe.pos];
    this.radius = modul.radius; this.S = { ...modul.standard, ...vorgabe.S };
    this.stufe = 'global'; this.physik = true; this.zuletzt = performance.now();
    this.anzeigeWerte = false;   // das Bild ist lineares HDR; Filmkurve und Gamma macht die Bildkette
    this.bereit = false; this.baut = false; this.gebautFuer = ''; this.vorPos = null; this.vf = [0, 0, 0]; this.vfSchritt = [0, 0, 0]; this.acc = 0; this.oben = [0, 1, 0];
  }
  get stufenName() { return this.stufe === 'global' ? this.raum.stufe : this.stufe; }
  /** Gaslöser, Volumenbild und Quellrechnung bauen (asynchron: Shader laden); bis dahin zeichnet der Ball nichts */
  async baue(schluessel) {
    this.baut = true;
    try {
      const { gpu, dev } = this, R = this.radius, n = GITTER[this.stufenName];
      this.planck ??= await schwarzkoerperTabelle(gpu);
      const feuer = this.modul.modus === 'feuer';
      const gas = await GasVolumen.erstellen(gpu, { n: [n, n, n], groesse: KASTEN * R, mitte: [0, R, 0], name: this.art,
        g: 9.8, oben: [0, 1, 0], T0: 290, alpha: 0.05, newton: feuer ? 1.0 : 0.06, strahlung: feuer ? 0.02 : 0.005,   // Feuer: stärkere Abkühlung brennt die Flamme aus, statt sie bis zum Gitterrand steigen zu lassen
        wand: 4, zerfallKondensat: 0.2, zerfallStaub: feuer ? 0.25 : 0.1,
        Tref: 2600, LRv: 40000, tau: 0.05, latent: 300, Tmax: 5000, vZyklen: 2, vmax: 8 * Math.max(1, R) });
      const vol = await FeuerVolumen.erstellen(gpu, gas, this.planck);
      const uQ = uniform(gpu, 96, 'feuerball.quelle');
      const mQ = dev.createShaderModule({ label: 'Feuerball: Quelle', code: QUELLE });
      mQ.getCompilationInfo().then((i) => i.messages.filter((x) => x.type === 'error').forEach((x) => console.error('Feuerball-Quelle:', x.lineNum, x.message)));
      const plQ = rechnen(gpu, mQ, 'quelle');
      const uR = uniform(gpu, MAX_REIZE * 64, 'feuerball.reize');
      const bgQ = binden(gpu, plQ, 0, [uQ, gas.S[0], gas.V[0], gas.quelleS, gas.quelleV, gas.rand, uR]);
      this.alt = this.teile; this.teile = { gas, vol, uQ, uR, plQ, bgQ, n, feuer };
      this.gebautFuer = schluessel; this.bereit = true; this.vorPos = null; this.acc = 0;
      this.raum.menueNeu?.();
      this.freigeben(this.alt); this.alt = null;
    } catch (e) { console.error('Feuer-/Rauchball:', e); this.gebautFuer = schluessel; this.bereit = false; }
    finally { this.baut = false; }
  }
  freigeben(t) {
    if (!t) return;
    const weg = (o, tiefe = 0) => {
      if (!o || tiefe > 4) return;
      if (o instanceof GPUTexture || o instanceof GPUBuffer) { try { o.destroy(); } catch { /* schon weg */ } return; }
      if (Array.isArray(o)) { o.forEach((x) => weg(x, tiefe + 1)); return; }
      if (typeof o === 'object' && !(o instanceof GPUBindGroup) && !(o instanceof GPUShaderModule)) for (const [k, v] of Object.entries(o)) if (k !== 'gpu' && k !== 'planck') weg(v, tiefe + 1);   // Planck-Tabelle gehört allen Bällen
    };
    weg(t.gas); weg(t.vol); t.uQ?.destroy(); t.uR?.destroy();
  }
  /** Was dieser Effekt den anderen meldet (Weltkoordinaten) */
  reize() {
    if (!this.bereit) return [];
    const R = this.radius, [x, y, z] = this.pos, feuer = this.modul.modus === 'feuer', T = feuer ? this.S.hitze : this.S.waerme;
    // Aufwind: Auftriebs-Geschwindigkeit über die Höhe R, v = √(g R (T/T_umg − 1))
    const auf = Math.sqrt(this.raum.schwerkraft() * R * Math.max(T / 290 - 1, 0));
    const kern = { a: [x, y, z], r: 0.8 * R, T, wind: [0, auf, 0] };
    const saeule = { a: [x, y + R, z], b: [x, y + 3.2 * R, z], r: 0.7 * R, T: feuer ? 290 + 0.4 * (T - 290) : T, wind: [0, auf, 0] };
    return [kern, saeule];
  }
  neuAufsetzen() { this.pos = [...this.start]; this.vel = [0, 0, 0]; this.teile?.gas.zuruecksetzen(); this.acc = 0; this.vorPos = null; }
  setze() { /* Regler wirken beim nächsten Bild */ }
  texturen(b, h) {
    if (this.b === b && this.h === h) return;
    this.aus?.destroy(); this.raum.kette.vergiss(this.aus);
    this.aus = this.dev.createTexture({ label: 'Feuerball: Bild', size: [b, h], format: 'rgba16float', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
    this.b = b; this.h = h;
  }
  zeichne(enc, k, W, H) {
    const dt = this.raum.dt, R = this.radius, S = this.S, feuer = this.modul.modus === 'feuer', schluessel = `${R}|${this.stufenName}`;
    if (this.gebautFuer !== schluessel && !this.baut) this.baue(schluessel);
    if (!this.bereit || !this.teile) return null;
    const { gas, vol, uQ, uR, plQ, bgQ } = this.teile;
    // Reize der anderen Effekte, die den Gaskasten berühren, in den Rahmen des Balls umrechnen
    const halbK = KASTEN * R / 2;
    const reize = this.raum.reizeFuer([this.pos[0], this.pos[1] + R, this.pos[2]], [halbK, halbK, halbK], MAX_REIZE);
    // Bewegung des Balls im Raum → Scheinbeschleunigung → wirksame Schwerkraft; Teleport (|v| > 150 m/s) ohne Stoß
    let A = [0, 0, 0]; const g = this.raum.schwerkraft();
    if (this.vorPos && dt > 1e-4) {
      const vn = [0, 1, 2].map((i) => (this.pos[i] - this.vorPos[i]) / dt);
      if (Math.hypot(...vn) < 150) this.vf = vn; else { this.vf = [0, 0, 0]; this.vfSchritt = [0, 0, 0]; }
    }
    this.vorPos = [...this.pos];
    const ak = Math.max(0, S.licht);
    if (this.physik) {
      this.acc += dt;
      if (this.acc >= SCHRITT) {
        const sd = Math.min(this.acc, 1 / 30);
        A = [0, 1, 2].map((i) => Math.max(-300, Math.min(300, (this.vf[i] - this.vfSchritt[i]) / sd))); this.vfSchritt = [...this.vf];
        const ge = [-A[0], -g - A[1], -A[2]], gl = Math.hypot(...ge);
        if (gl > 0.05) this.oben = ge.map((x) => -x / gl);
        gas.setzen({ g: gl, oben: this.oben, wirbel: S.wirbel, abkuehlung: feuer ? (S.abkuehl ?? 0) : 0 });
        const boden = this.raum.BODEN - this.pos[1], hh = gas.h;
        const Ts = feuer ? S.hitze : S.waerme;
        // Abgabe je Sekunde (Kondensat, Dampf, Staub) und Tempo, mit dem die Temperatur zum Quellwert strebt
        const [kondensat, dampf, staub] = feuer ? [0, 0.8 * S.brennstoff, 2.0 * S.russ] : [3.0 * S.menge, 0, 0.3 * S.menge];
        const waermeRate = feuer ? 5.5 : 3.5, rq = 0.8 * R;
        const fleck = Math.max(0.05, S.korn ?? 0.5) * R;
        const f = new Float32Array(24); new Uint32Array(f.buffer, 0, 4).set([...gas.n, reize.length]);   // zellen ist vec4u: als ganze Zahlen schreiben
        f.set([...gas.mitte, hh, rq, Ts, waermeRate, boden, kondensat, dampf, staub, gas.t,
          S.rauschen ?? 0, fleck, 1.4 * R, 300, S.turb, S.turbtempo ?? 0, 0.36 * rq, 0.55 * rq], 4);
        this.dev.queue.writeBuffer(uQ, 0, f);
        if (reize.length) {
          const rf = new Float32Array(MAX_REIZE * 16);
          reize.forEach((z, i) => {
            const rel = (p) => [p[0] - this.pos[0], p[1] - this.pos[1], p[2] - this.pos[2]];
            const mitte = z.druck ? [this.pos[0], this.pos[1] + R, this.pos[2]] : z.a;
            rf.set([...rel(z.a), z.r, ...rel(z.b ?? z.a), z.fest ? 1 : 0, ...windBei(mitte, z), z.T ?? 0, z.nass ?? 0, 0, 0, 0], i * 16);
          });
          this.dev.queue.writeBuffer(uR, 0, rf);
        }
        const pass = enc.beginComputePass({ label: 'Feuerball: Quelle' });
        verteilen(pass, plQ, [bgQ], gas.n, [4, 4, 4]); pass.end();
        gas.schritt(enc, sd);
        this.acc = 0;
      }
    }
    // Bild: Volumen in eigener Auflösung, dann vormultipliziert in das Ballbild
    const a = { niedrig: 0.5, mittel: 0.75, hoch: 1, ultra: 1 }[this.stufenName];
    this.texturen(Math.max(16, Math.round(W * a)), Math.max(16, Math.round(H * a)));
    const c = [this.pos[0] - k.pos[0], this.pos[1] - k.pos[1], this.pos[2] - k.pos[2]];   // Ball relativ zur Kamera; im Rahmen des Balls steht die Kamera bei −c
    // Ruß (Staubkanal) ist beim Feuer dunkel: was er absorbiert, strahlt er heiß wieder ab
    vol.setzen({ sigmaKond: S.dicht, sigmaStaub: S.dicht, umgebung: S.umgebung, randZellen: this.teile.n / 12,
      kond: feuer ? [0.75, 0.72, 0.68] : [0.82, 0.82, 0.82], staub: feuer ? [0.3, 0.28, 0.26] : [0.76, 0.75, 0.73],
      planckSkala: feuer ? 5e-6 * S.glut : 0, dampfGluehen: feuer ? S.dampfglut : 0 });
    vol.kamera({ pos: [-c[0], -c[1], -c[2]], vor: k.vor, rechts: k.rechts, oben: k.oben, tanHalbFov: k.tanHalbFov }, this.b, this.h, performance.now() / 1000);
    vol.schreiben([...this.raum.sonne, (feuer ? 2.3 : 8) * ak]);
    // Das Lichtgitter ist kameraunabhängig: sein Shader liest nur das Gas, die Sonnenrichtung und die Werte unten (Lichtstärke wirkt erst beim Zeichnen).
    // Angehalten deshalb nur bei neuem Volumen (neue teile) oder geänderten Eingaben neu rechnen; ein Gas-Neustart wirkt erst beim nächsten Rechenschritt.
    const vp = vol.p, lichtStand = [...this.raum.sonne, vp.sigmaKond, vp.sigmaStaub, vp.randZellen].join();
    if (this.physik || lichtStand !== this.teile.lichtStand) { vol.lichtRechnen(enc); this.teile.lichtStand = lichtStand; }
    vol.zeichnen(enc, this.aus.createView());
    return this.aus;
  }
  stats() { return this.teile ? `Gas ${this.teile.n}³` : 'lädt …'; }
  frei() { this.freigeben(this.teile); this.aus?.destroy(); this.raum.kette.vergiss(this.aus); this.teile = null; this.bereit = false; }
}
