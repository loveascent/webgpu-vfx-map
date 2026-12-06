// szenen.js – die Szenarien als STOFFWERTE und QUELLEN. Keine Szene hat eine eigene Formel: alle laufen durch dieselbe
// Rechenkette (FORMELWERK P0–P15). Je Wert steht der Beleg: [B] Quelle, [A] abgeleitet, [L] Lücke (ohne Beleg, gekennzeichnet).
import { umgebung } from './umgebung.js';

const K = 273.15;
// Ruß: massenspezifische Extinktion 8,7 m²/g bei 633 nm [B: Mulholland & Croarkin 2000, NIST], Streuanteil ≈ 15 % [B: Widmann et al. 2005, NIST]
const russ = (rho) => { const t = 8700 * rho; return { sa: [0.85 * t, 0.85 * t, 0.85 * t], ss: [0.15 * t, 0.15 * t, 0.15 * t], g: 0.3 /* [L] */ }; };
// Wolken-/Nebeltröpfchen: σ = 3 LWC/(2 ρ_w r_e) [B: UW-Madison „cloud optical properties“], LWC = q_c ρ_Luft, r_e = 10 µm [L], Albedo 1, g = 0.85 [L]
const tropfen = (rho, re = 10e-6) => { const t = (3 * rho) / (2 * 1000 * re); return { sa: [0, 0, 0], ss: [t, t, t], g: 0.85 }; };
// Asche/Staub: Extinktion 1 m²/g, Albedo 0,7, leicht braun [L: kein Beleg gefunden]
const asche = (rho) => { const t = 1000 * rho; return { sa: [0.3 * t, 0.33 * t, 0.36 * t], ss: [0.7 * t, 0.67 * t, 0.62 * t], g: 0.5 }; };
const nichts = { sa: [0, 0, 0], ss: [0, 0, 0], g: 0 };
// Weißabgleich: Kamera auf Tageslicht (Sonne 5772 K) wie die Zielbilder; Schalter „NG02-Anpassung“ = Auge auf die heißeste Flamme (NG02 Gl. 23)
let NG_ANPASSUNG = false;
export const setzeAnpassung = (b) => { NG_ANPASSUNG = b; };
const ui_weiss = (Tflamme) => (NG_ANPASSUNG ? Tflamme : 5772);

// Lux-Werte [B: Wikipedia „Lux“: direktes Sonnenlicht 32 000–100 000 lx, Tageslicht ohne Sonne 10 000–25 000 lx];
// Himmelsleuchtdichte L = E/π bei isotropem Himmel [A].
const SONNE_LX = 100000, HIMMEL_CD = 25000 / Math.PI;
// Feuer-Kenngrößen [B: WIKI-Adiabatic_flame_temperature, WIKI-Autoignition_temperature, WIKI-Napalm]
const T_BENZIN = 2138 + K, T_KEROSIN = 2093 + K, T_NAPALM = 1200 + K, ZUEND_BENZIN = 247 + K;
// Stöchiometrie Benzin 14,7 kg Luft/kg [B: Wikipedia „Air–fuel ratio“]; Rußausbeuten Sprühfeuer [B: NISTIR 7013 Tab. 6]:
// Heptan 0,0149, Jet A 0,097, Heptan/Toluol 60/40 (benzinähnlich) 0,114 g/g
const AFR = 14.7, Y_HEPTAN = 0.0149, Y_JETA = 0.097, Y_BENZIN = 0.114;
// NG02 §6 Flammenwerfer: h = 0,05 m, 30 m/s, Rohr 0,4 m, S = 0,1 m/s, ρ_f = 1 kg/m³, c_T = 3000 K/s, ε = 16 / 60
const NG = { h: 0.05, U: 30, rohr: 0.4, S: 0.1, rhoF: 1, cT: 3000, Ck: (16 * 0.05) / 30, Ch: (60 * 0.05) / 30 };
// c_T ∝ 1/L (FORMELWERK P8): Abstrahlung über die Oberfläche
const kuehl = (L) => (NG.cT * NG.rohr) / L;

const W_ALLE = 63, W_BODEN = 4;        // Wandbits x-,x+,y-,y+,z-,z+
const B = { RADIAL: 1, FLUESSIG: 2, KUBISCH: 4, MACCORMACK: 8, RUEHREN: 16, KONFINEMENT: 32, KLASSISCH: 64, AUSDEHNUNG: 128 };
export { B as SCHALTER };
// Grundeinstellung: MacCormack statt Confinement – SE08 §1: beide beheben dieselbe Dämpfung, zusammen gemessen Gitterrauschen (werkzeug/bilder/v_reihe.png)
const STANDARD = B.MACCORMACK | B.AUSDEHNUNG;

// Hilfen für Anfangszustände
function fuelle(f, fn) {
  const { nx, ny, nz, h } = f;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) fn(i + nx * (j + ny * k), [(i + 0.5) * h, (j + 0.5) * h, (k + 0.5) * h]);
}
function grund(f, sz, rh = 0) {
  const a = f.amb;
  fuelle(f, (c, x) => {
    const z = sz.radial ? Math.hypot(x[0] - sz.planet.c[0], x[1] - sz.planet.c[1], x[2] - sz.planet.c[2]) - sz.planet.R : x[1];
    f.T[c] = a.thetaAmb(Math.max(z, 0));
    if (rh > 0 && !sz.fluessig) f.S[c * 4 + 2] = rh * a.qvs(a.Tamb(Math.max(z, 0)), a.pAmb(Math.max(z, 0)));   // Umgebungsfeuchte
  });
}
const kugelIn = (x, c, r) => Math.hypot(x[0] - c[0], x[1] - c[1], x[2] - c[2]) < r;

export const SZENEN = {
  // ------------------------------------------------------------------ Milch in Tee
  tee: {
    name: 'Milch in Tee', bild: 'Zielbilder 2 und 3',
    n: [128, 160, 128], breite: 0.08, fluessig: true, gBetrag: 9.81, rand: W_ALLE,   // Deckel oben: starre Oberfläche [A]
    amb: { T0: 80 + K, Gamma: 0, zT: 1e9, p0: 101325 },                     // Tee 80 °C [L: Temperatur gewählt], ρ_W(80 °C) = 971,79 [B: ETB]
    m: [0, 1030 / 998.21 - 1, 0, 0],                                         // Milch 1030 kg/m³ [B: GOFF], Wasser 20 °C 998,21 [B: ETB] → m_R [A]
    feuer: null, konf: { Ck: NG.Ck, Ch: NG.Ch, U: Math.sqrt(2 * 9.81 * 0.1) }, // U = √(2gH), Fallhöhe 0,1 m [A: Energieerhaltung; H aus Zielbild 2 geschätzt, L]
    kond: false, schalter: STANDARD,
    quellen: (t) => [{ pos: [0.046, 0.096, 0.04], r: 0.0025, vel: [0, -Math.sqrt(2 * 9.81 * 0.1), 0], an: t < 2.5 ? 1 : 0, stoff: [0, 1, 0, 0], T: 20 + K, form: 1, halb: 0.003 }],
    // Strahl ⌀ 5 mm [A: Verhältnis zur Tasse aus Zielbild 2], Gießdauer 2,5 s [L], Milch 20 °C [L]
    objekte: () => [{ typ: 3, c: [0.04, 0.05, 0.04], r: 0.0385 }],          // Tasse innen ⌀ 7,7 cm [L: aus Zielbild 2 geschätzt]
    init(f, sz) { grund(f, sz); },
    optik: (a) => ({
      stoffe: [nichts, { sa: [4, 4, 4], ss: [5000, 5000, 5000], g: 0.0 }, nichts, nichts],  // Milch μ_s 3–8 mm⁻¹, μ_a 1–8·10⁻³ mm⁻¹ [B: PMC10422425]; g = 0 [L]
      grund: { sa: [11.1, 21.4, 20.6], ss: [0, 0, 0], g: 0, verdraengt: true },          // Tee-Absorption [A: aus Zielbild 2 gemessen, T = (0,33/0,12/0,13) gegen Hintergrund, Weg 0,10 m angenommen]
      sonne: [0.5, 0.8, 0.6], lx: 30000, himmelCd: 8000, hint: [1, 0.97, 0.92], hintL: 9000, weiss: 5772, himmelT: 6500,
    }),
    kamera: { ziel: [0.04, 0.045, 0.04], abstand: 0.17, gier: 0, nick: 6, fov: 40 }, boden: { an: false }, belichtung: 1 / 9000,
  },

  // ------------------------------------------------------------------ Bodennebel mit Figur (VID)
  nebel: {
    name: 'Bodennebel', bild: 'Video (Ocarina-Nebel, Godot)',
    n: [192, 48, 192], breite: 12, gBetrag: 9.81, rand: W_ALLE & ~8,         // oben offen
    amb: { T0: 10 + K, Gamma: 0.0065, zT: 15000, p0: 101325 },               // Γ [B: WIKI-Eruption_column 6–7 K/km]
    m: [0, 1, -0.61, 1], feuer: null,                                         // HB03 Gl. 4: θ_v = θ(1+0,61 q_v), −q_H
    konf: { Ck: NG.Ck, Ch: NG.Ch, U: 1.4 },                                   // Gehgeschwindigkeit 1,4 m/s [L]
    kond: true, schalter: STANDARD | B.RUEHREN,
    quellen: () => [],
    objekte: (t, ui) => {
      const w = 1.4 / 3, a = w * t, cx = 6 + 3 * Math.cos(a), cz = 6 + 3 * Math.sin(a), vx = -3 * w * Math.sin(a), vz = 3 * w * Math.cos(a);
      const hy = ui.huegel ? 0.4 : 0;
      const o = [{ typ: ui.huegel ? 5 : 0, c: [0, 0, 0], r: 0, hHoehe: 0.8, hWelle: 3 },                                         // Hügel [L: Höhe/Welle frei, wie VID „Hills“]
        { typ: 2, c: [cx, 0.85 + hy, cz], r: 0.3, v: [vx, 0, vz], halbH: 0.5 }];                                                   // Figur [L: Maße]
      if (ui.schwert) { const s = 2 * Math.PI * 1.5 * t; o.push({ typ: 1, c: [cx + 0.8 * Math.cos(s), 0.6 + hy, cz + 0.8 * Math.sin(s)], r: 0.14, v: [vx - 0.8 * 2 * Math.PI * 1.5 * Math.sin(s), 0, vz + 0.8 * 2 * Math.PI * 1.5 * Math.cos(s)] }); }
      return o;
    },
    init(f, sz) {
      grund(f, sz, 0.9);                                                        // 90 % Feuchte über dem Nebel [L]
      fuelle(f, (c, x) => {
        const boden = f.ui.huegel ? 0.8 * 0.5 : 0, hoch = 1.4 + boden;                    // Nebelbank 1,4 m hoch [L]
        if (x[1] < hoch) {
          const T = f.amb.Tamb(x[1]) - 2;                                       // Kaltluftsee 2 K kälter [L]
          f.T[c] = T / f.amb.exner(x[1]);
          f.S[c * 4 + 2] = f.amb.qvs(T, f.amb.pAmb(x[1]));                      // gesättigt (Nebel existiert nur bei Sättigung, HB03 §2.5)
          f.S[c * 4 + 3] = 0.002;                                               // Wolkenwasser 2 g/kg [L: dichter Nebel wie VID]
        }
      });
    },
    optik: (a) => ({ stoffe: [nichts, nichts, nichts, tropfen(a.rhoAmb(0))], grund: null, sonne: [0.4, 0.55, 0.3], lx: 40000, himmelCd: 6000, hint: [0.75, 0.8, 0.9], hintL: 6000, weiss: 6500 }),
    kamera: { ziel: [6, 0.8, 6], abstand: 7, gier: 30, nick: 30, fov: 50 }, boden: { an: true, farbe: [0.32, 0.3, 0.27], kachel: 1 }, belichtung: 1 / 9000,
  },

  // ------------------------------------------------------------------ Flammenwerfer (NG02 §6)
  flammenwerfer: {
    name: 'Flammenwerfer', bild: 'Zielbilder 4/5 (Niagara Pyro)',
    n: [160, 80, 80], breite: 8, gBetrag: 9.81, rand: W_BODEN,               // Gitter 8 m / 160 = 0,05 m [B: NG02 §6]
    amb: { T0: 20 + K, Gamma: 0.0065, zT: 15000, p0: 101325 },
    m: [1, 1, -0.61, 1],                                                       // Brennstoff als Flüssigstrahl/Tröpfchen: Zuladung m = 1 (HB03 −q_H) [A]
    feuer: { Tz: ZUEND_BENZIN, Tmax: T_NAPALM, S: NG.S, vorgemischt: 0, Y: Y_BENZIN, cT: kuehl(NG.rohr), AFR },
    konf: { Ck: NG.Ck, Ch: NG.Ch, U: NG.U }, kond: false, schalter: STANDARD,
    quellen: (t) => {
      const d = [Math.cos(0.08), Math.sin(0.08), 0], v = d.map((x) => x * NG.U);
      return [{ pos: [0.5, 1.2, 2], r: NG.rohr / 2, vel: v, an: 1, stoff: [9, 0, 0, 0], T: 20 + K, form: 1, halb: 0.12 },   // Brennstoff 9 kg/kg (Y_F = 0,9) [L]
        { pos: [0.5 + 0.2 * d[0], 1.2 + 0.2 * d[1] - 0.22, 2], r: 0.08, vel: [0, 0, 0], an: 2, stoff: [0, 0, 0, 0], T: 900, form: 0 }];   // Zündflamme [A]
    },
    objekte: () => [], init(f, sz) { grund(f, sz); },
    optik: (a) => ({ stoffe: [nichts, russ(a.rhoAmb(0)), nichts, tropfen(a.rhoAmb(0))], grund: null, sonne: [0.3, 0.6, 0.5], lx: 3000, himmelCd: 300, hint: [0.45, 0.55, 0.7], hintL: 300, weiss: ui_weiss(T_NAPALM) }),
    kamera: { ziel: [4, 1.6, 2], abstand: 7.5, gier: -20, nick: 10, fov: 50 }, boden: { an: true, farbe: [0.2, 0.2, 0.22], kachel: 1 }, belichtung: 1 / 30000,
  },

  // ------------------------------------------------------------------ Napalm
  napalm: {
    name: 'Napalm', bild: 'Zielbilder 4/5',
    n: [160, 80, 160], breite: 16, gBetrag: 9.81, rand: W_BODEN,
    amb: { T0: 25 + K, Gamma: 0.0065, zT: 15000, p0: 101325 },
    m: [1, 1, -0.61, 1],                                                       // Brennstoff als schwere Tröpfchenwolke (Massenverhältnis, HB03 −q_H)
    feuer: { Tz: ZUEND_BENZIN, Tmax: T_NAPALM, S: NG.S, vorgemischt: 0, Y: Y_BENZIN, cT: kuehl(1.5), AFR },
    konf: { Ck: NG.Ck, Ch: NG.Ch, U: 15 }, kond: false, schalter: STANDARD,
    quellen: (t) => [{ pos: [3, 5, 8], r: 0.8, vel: [14, -2, 0], an: t < 0.35 ? 1 : 0, stoff: [3, 0, 0, 0], T: 25 + K, form: 0 },      // 3 kg/kg Gel-Tröpfchen [L]
      { pos: [3.7, 4.6, 8], r: 0.3, vel: [14, -2, 0], an: t < 0.35 ? 2 : 0, stoff: [0, 0, 0, 0], T: 1000, form: 0 }],               // Zünder an der Vorderkante (Luft + Brennstoff + Wärme) [A]
    objekte: () => [], init(f, sz) { grund(f, sz); },
    optik: (a) => ({ stoffe: [{ sa: [0.02, 0.03, 0.05], ss: [0.05, 0.04, 0.03], g: 0.5 } /* Gel [L] */, russ(a.rhoAmb(0)), nichts, tropfen(a.rhoAmb(0))], grund: null, sonne: [0.5, 0.5, 0.3], lx: 60000, himmelCd: 5000, hint: [0.55, 0.62, 0.72], hintL: 5000, weiss: 5772 }),
    kamera: { ziel: [9, 3, 8], abstand: 17, gier: -25, nick: 14, fov: 50 }, boden: { an: true, farbe: [0.35, 0.33, 0.28], kachel: 2 }, belichtung: 1 / 20000,
  },

  // ------------------------------------------------------------------ Explosion
  explosion: {
    name: 'Explosion', bild: 'Zielbild 5',
    n: [160, 160, 160], breite: 30, gBetrag: 9.81, rand: W_BODEN,
    amb: { T0: 20 + K, Gamma: 0.0065, zT: 15000, p0: 101325 },
    m: [0, 1, -0.61, 1],
    feuer: { Tz: ZUEND_BENZIN, Tmax: T_BENZIN, S: 8 /* [L] turbulente Flammengeschwindigkeit */, vorgemischt: 1, Y: Y_HEPTAN, cT: kuehl(6), AFR },
    konf: { Ck: NG.Ck, Ch: NG.Ch, U: 15 /* [A] Ausdehnungsgeschwindigkeit */ }, kond: true, schalter: STANDARD,
    quellen: (t) => [{ pos: [15, 4, 15], r: 0.5, vel: [0, 0, 0], an: t < 0.05 ? 2 : 0, stoff: [1, 0, 0, 0], T: 900, form: 0 }],      // Zündung in der Mitte
    objekte: () => [],
    init(f, sz) {
      grund(f, sz, 0.6);                                                       // 60 % Feuchte [L]
      fuelle(f, (c, x) => { if (kugelIn(x, [15, 4, 15], 3)) f.S[c * 4] = 1 / AFR; });   // stöchiometrische Benzin-Luft-Wolke r = 3 m [Radius L]
    },
    optik: (a) => ({ stoffe: [nichts, russ(a.rhoAmb(0)), nichts, tropfen(a.rhoAmb(0))], grund: null, sonne: [0.4, 0.7, 0.3], lx: 30000, himmelCd: 4000, hint: [0.4, 0.5, 0.65], hintL: 4000, weiss: ui_weiss(T_BENZIN) }),
    kamera: { ziel: [15, 8, 15], abstand: 34, gier: 20, nick: 22, fov: 50 }, boden: { an: true, farbe: [0.22, 0.22, 0.24], kachel: 3 }, belichtung: 1 / 60000,
  },

  // ------------------------------------------------------------------ Raketenstart
  rakete: {
    name: 'Raketenstart', bild: 'Zielbild 4 (Niagara Pyro)',
    n: [160, 112, 160], breite: 60, gBetrag: 9.81, rand: W_BODEN,
    amb: { T0: 22 + K, Gamma: 0.0065, zT: 15000, p0: 101325 },
    m: [0, 1, -0.61, 1],
    feuer: { Tz: 210 + K, Tmax: T_KEROSIN, S: 0.5 /* [L] */, vorgemischt: 0, Y: Y_JETA, cT: kuehl(4), AFR /* Kerosin ≈ Benzin [A] */ },
    konf: { Ck: NG.Ck, Ch: NG.Ch, U: 100 }, kond: true, schalter: STANDARD,
    // Austritt 100 m/s: Grenze „well below the speed of sound“ der inkompressiblen Rechnung [B: FE01 §2], echte Rakete ≈ 3 km/s
    quellen: () => [{ pos: [30, 13, 30], r: 2, vel: [0, -100, 0], an: 1, stoff: [0.5, 0, 0, 0], T: T_KEROSIN, form: 1, halb: 0.6 },   // brennstoffreiches Abgas [L]
      { pos: [30, 2.4, 30], r: 7.5, vel: [0, 0, 0], an: 2, stoff: [0, 0, 0.03, 0], T: 0, form: 1, halb: 0.4 }],                         // Wasserdampf vom Flutwasser [L]
    objekte: () => [{ typ: 6, c: [30, 1, 30], r: 7, halbH: 1 }, { typ: 2, c: [30, 27, 30], r: 2.2, halbH: 12 }],
    init(f, sz) { grund(f, sz, 0.7); },
    optik: (a) => ({ stoffe: [nichts, russ(a.rhoAmb(0)), nichts, tropfen(a.rhoAmb(0))], grund: null, sonne: [0.4, 0.35, 0.5], lx: 2000, himmelCd: 150, hint: [0.3, 0.38, 0.5], hintL: 150, weiss: ui_weiss(T_KEROSIN) }),
    kamera: { ziel: [30, 8, 30], abstand: 48, gier: 30, nick: 28, fov: 50 }, boden: { an: true, farbe: [0.25, 0.25, 0.26], kachel: 5 }, belichtung: 1 / 60000,
  },

  // ------------------------------------------------------------------ Vulkan
  vulkan: {
    name: 'Vulkan (Eruptionssäule)', bild: 'Zielbild 6',
    n: [128, 128, 128], breite: 24000, gBetrag: 9.81, rand: W_BODEN,
    amb: { T0: 15 + K, Gamma: 0.0065, zT: 15000, p0: 101325 },               // Tropopause ≈ 15 km [B: HB03 §2.4]
    m: [0, 1, -0.61, 1],
    feuer: { Tz: 1e9, Tmax: 1000 + K, S: 0, vorgemischt: 0, Y: 0, cT: 0, AFR },
    konf: { Ck: NG.Ck, Ch: NG.Ch, U: 150 }, kond: true, schalter: STANDARD,
    quellen: () => [{ pos: [12000, 300, 12000], r: 450, vel: [0, 150, 0], an: 1, stoff: [0, 1, 0.05, 0], T: 1000 + K, form: 1, halb: 250 }],
    // Austritt 150 m/s, 1000 °C, Asche 1 kg/kg, Wasser 0,05 kg/kg [L: keine Belegwerte gefunden]
    objekte: () => [], init(f, sz) { grund(f, sz, 0.5); },
    optik: (a) => ({ stoffe: [nichts, asche(a.rhoAmb(0)), nichts, tropfen(a.rhoAmb(0))], grund: null, sonne: [0.6, 0.45, 0.4], lx: 100000, himmelCd: 6000, hint: [0.42, 0.56, 0.78], hintL: 6000, weiss: 5772 }),
    kamera: { ziel: [12000, 9000, 12000], abstand: 30000, gier: 0, nick: 6, fov: 50 }, boden: { an: true, farbe: [0.3, 0.32, 0.3], kachel: 2000 }, belichtung: 1 / 35000,
  },

  // ------------------------------------------------------------------ Atompilz
  atompilz: {
    name: 'Atompilz', bild: 'Zielbild 6 (b, c: Schirm an der Tropopause)',
    n: [128, 176, 128], breite: 12000, gBetrag: 9.81, rand: W_BODEN,
    amb: { T0: 20 + K, Gamma: 0.0065, zT: 15000, p0: 101325 },
    m: [0, 1, -0.61, 1],
    feuer: { Tz: 1e9, Tmax: 4000, S: 0, vorgemischt: 0, Y: 0, cT: 100 /* [L] */, AFR },
    konf: { Ck: NG.Ck, Ch: NG.Ch, U: 100 }, kond: true, schalter: STANDARD,
    quellen: () => [],
    objekte: () => [],
    init(f, sz) {
      grund(f, sz, 0.6);
      fuelle(f, (c, x) => {
        if (kugelIn(x, [6000, 700, 6000], 350)) { f.T[c] = 4000 / f.amb.exner(700); f.S[c * 4 + 1] = 0.02; }   // Feuerball 4000 K, r = 350 m [L]
        if (x[1] < 160) f.S[c * 4 + 1] = 0.002;                                                               // lockere Staubschicht am Boden, 2 g/kg [L]
      });
    },
    optik: (a) => ({ stoffe: [nichts, asche(a.rhoAmb(0)), nichts, tropfen(a.rhoAmb(0))], grund: null, sonne: [0.5, 0.25, 0.4], lx: 60000, himmelCd: 4000, hint: [0.5, 0.58, 0.72], hintL: 4000, weiss: 5772 }),
    kamera: { ziel: [6000, 6000, 6000], abstand: 22000, gier: 0, nick: 5, fov: 50 }, boden: { an: true, farbe: [0.32, 0.3, 0.26], kachel: 1500 }, belichtung: 1 / 30000,
  },

  // ------------------------------------------------------------------ Planet mit Atmosphäre und Wolken (HB03)
  planet: {
    name: 'Planet: Atmosphäre und Wolken', bild: 'Zielbild 6 (d, e: Wolken von oben)',
    n: [144, 144, 144], breite: 1.0e6, radial: true, gBetrag: 1.0, rand: 0,   // g = 1 m/s² [L: Kleinplanet, Skalenhöhe R_d T/g ≈ 83 km]
    planet: { c: [5e5, 5e5, 5e5], R: 3.2e5 },
    amb: { T0: 15 + K, Gamma: 0.65e-3, zT: 1.0e5, p0: 101325 },               // Γ = 0,65·g/c_p [A: Verhältnis wie Erde 6,5/9,8], Tropopause [L]
    m: [0, 1, -0.61, 1], feuer: null,
    konf: { Ck: NG.Ck, Ch: NG.Ch, U: 15 }, kond: true, schalter: STANDARD | B.RADIAL,
    tag: 6 * 3600,                                                             // Tageslänge 6 h [L]
    quellen: () => [],
    objekte: (t, ui, sz) => [{ typ: 4, c: sz.planet.c, r: sz.planet.R, w: [0, (2 * Math.PI) / sz.tag, 0], T: 270, dT: 35, nass: 1 },   // Oberfläche 270 K + 35 K Tagseite [L]
      { typ: 7, c: sz.planet.c, r: sz.planet.R + 1.7e5, w: [0, (2 * Math.PI) / sz.tag, 0] }],                                         // Deckel 170 km über Grund [B: HB03 §3.1 fester Oberrand; Höhe L]
    init(f, sz) {
      grund(f, sz, 0.5);
      const w = (2 * Math.PI) / sz.tag, c = sz.planet.c;                       // Atmosphäre rotiert anfangs mit (Ω × r)
      f.drehung = (x) => [-w * (x[2] - c[2]), 0, w * (x[0] - c[0])];
    },
    optik: (a) => ({ stoffe: [nichts, nichts, nichts, tropfen(a.rhoAmb(0))], grund: null, sonne: [1, 0.25, 0.2], lx: 100000, himmelCd: 0, hint: [0, 0, 0], hintL: 0, weiss: 5772 }),
    kamera: { ziel: [5e5, 5e5, 5e5], abstand: 1.25e6, gier: 35, nick: 18, fov: 45 }, boden: { an: false }, belichtung: 1 / 30000,
  },
};

/** vollständige Szene mit abgeleiteten Größen */
export function vorbereiten(id, ui = {}) {
  const sz = { id, ...SZENEN[id] };
  sz.h = sz.breite / sz.n[0];
  sz.umg = umgebung(sz);
  return sz;
}
