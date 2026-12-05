// werte.js – alle Regler (Beschreibung für core/panel.js), Vorlagen, und die CPU-Seite der Düse: Richtung, Strahltreffer, Uniform-Packung.
// Längen in Metern des Gaskastens (24 x 12 x 12). Verbrennungs- und Kraftwerte sind physikalische Größen des eigenen Gaslösers (lib/physik/gas):
// Temperaturen in Kelvin, Raten je Sekunde, Beschleunigungen in m/s².
export const NOBJ = 4;   // Körper-Plätze im Uniform

const R = (k, name, min, max, wert, schritt, info) => ({ k, name, min, max, wert, schritt, info });
const rad = (d) => (d * Math.PI) / 180;

const koerper = (i, titel, kind, x, y, z, s) => ({
  id: `o${i}`, titel, info: 'Den Griff in der Karte ziehen (Umschalt = senkrecht). Größe: Radius bzw. halbe Kante.',
  wahl: [{ k: `o${i}k`, name: 'Form', optionen: [[0, 'aus'], [1, 'Kugel'], [2, 'Würfel']], wert: kind }],
  regler: [R(`o${i}x`, 'X', -11.5, 11.5, x, 0.05), R(`o${i}y`, 'Höhe', 0.1, 11, y, 0.05), R(`o${i}z`, 'Tiefe', -5.5, 5.5, z, 0.05), R(`o${i}s`, 'Größe', 0.3, 4, s, 0.05)],
});

export const GRUPPEN = [
  {
    id: 'duese', titel: 'Düse', offen: true, schalter: { k: 'an', an: 1 },
    info: 'Düse und Ziel-Griff in der Karte ziehen (Umschalt = senkrecht).',
    regler: [
      R('dx', 'Position X', -9.6, 9.6, 9.4, 0.05, 'Die Düse braucht Platz: an den offenen Rändern des Kastens klingt das Gas aus'), R('dy', 'Position Höhe', 0.3, 10.6, 1.5, 0.05), R('dz', 'Position Tiefe', -4.7, 3.4, 0, 0.05),
      R('yaw', 'Richtung waagerecht °', -180, 180, 180, 0.5, '0° = nach rechts (+X), 90° = zum Betrachter (+Z), 180° = nach links'),
      R('pitch', 'Neigung °', -89, 89, 2.7, 0.5), R('reach', 'Reichweite', 2, 22, 10.6, 0.1, 'Ende des Strahls; trifft er vorher einen Körper, endet er dort'),
      R('beamSpeed', 'Strahlgeschwindigkeit (m/s)', 0, 80, 34), R('beamR0', 'Radius an der Düse', 0.05, 1.5, 0.3, 0.01), R('beamR1', 'Radius am Ende', 0.1, 2.5, 0.8, 0.01),
      R('fuelStart', 'Brennbeginn (Anteil der Länge)', 0.1, 0.85, 0.55, 0.01, 'Ab hier trägt der Strahl viel Brennstoff und wird heiß'),
      R('sway', 'Pendeln', 0, 3, 1, 0.05, 'Das Ziel wandert langsam (bis ±0,5 m hoch, ±0,7 m seitlich auf 10,6 m)'),
    ],
  },
  koerper(0, 'Kugel (Schild)', 1, -2.2, 2.0, 0, 2.1),
  koerper(1, 'Ball', 1, 3.5, 0.8, 2.6, 0.8),
  koerper(2, 'Würfel', 2, 2.5, 1.0, -2.8, 1.0),
  koerper(3, 'Zusatzkörper', 0, -6, 1.2, 2.5, 1.2),
  {
    id: 'verbrennung', titel: 'Verbrennung',
    info: 'Brennstoffdampf reagiert über der Zündtemperatur (Rate ω), setzt den Heizwert frei (bis zur Flammentemperatur) und bildet Ruß; beim Abkühlen kondensiert der Rest zu Rauch.',
    regler: [R('flamme', 'Flammentemperatur (K)', 800, 3200, 2300, 50, 'Obergrenze der Verbrennungswärme und Strahltemperatur. Die Farbe folgt dem Planckschen Gesetz: 1000 K dunkelrot, 1900 K orange, 3000 K gelbweiß.'),
      R('brennstoff', 'Brennstoffdampf (1/s)', 0, 12, 0.6, 0.05, 'Wie viel Brennstoff der Strahlkern je Sekunde abgibt'),
      R('zuend', 'Zündtemperatur (K)', 500, 1800, 1000, 10), R('brennrate', 'Brennrate (1/s)', 0, 30, 6, 0.5),
      R('heizwert', 'Heizwert (K je Dampf)', 0, 3000, 900, 10), R('russ', 'Rußausbeute', 0, 3, 0.15, 0.05),
      R('aufprall', 'Feuer am Aufprall', 0, 3, 1, 0.05, 'Der Strahl brennt auf dem Körper weiter')],
  },
  {
    id: 'kraefte', titel: 'Kräfte und Kühlung',
    info: 'Auftrieb g·(1 − T_Umgebung/T) und Wirbelverstärkung wirken im Gaslöser; der Strahl zieht das Gas im Kern zur Strahlgeschwindigkeit.',
    regler: [R('impuls', 'Strahl-Impuls (1/s)', 0, 100, 30, 0.5, 'Rate, mit der das Gas im Kern zur Strahlgeschwindigkeit gezogen wird'),
      R('wirbel', 'Wirbelverstärkung', 0, 2, 0.8, 0.05, 'Gibt dem Gas die Kleinwirbel zurück, die das Gitter verschluckt (Fedkiw, Stam, Jensen 2001)'),
      R('turb', 'Turbulenz (m/s²)', 0, 20, 6, 0.1), R('newton', 'Newton-Kühlung (1/s)', 0, 4, 1.6, 0.05),
      R('strahlung', 'Strahlungskühlung', 0, 0.2, 0.02, 0.005, 'Stefan-Boltzmann: Verlust ~ T⁴ − T_Umgebung⁴'), R('abkuehl', 'Lineare Abkühlung (K/s)', 0, 2500, 700, 25, 'Lässt die Flammenspitze enden')],
  },
  {
    id: 'aussehen', titel: 'Aussehen',
    regler: [R('dicht', 'Deckkraft', 2, 60, 16, 1, 'Auslöschung je Rauch- und Rußdichte'), R('glut', 'Helligkeit der Glut', 0.2, 4, 1.8, 0.05, 'Maßstab des Planck-Leuchtens im Bild'),
      R('dampfglut', 'Glühen des Brennstoffdampfs', 0, 20, 4, 0.5), R('feuerlicht', 'Feuerlicht auf Rauch', 0, 8, 0.7, 0.05), R('koerperlicht', 'Feuerlicht auf Körper', 0, 20, 7, 0.1),
      R('umgebung', 'Umgebungslicht', 0, 1, 0.15, 0.01), R('himmel', 'Himmelslicht auf Körper', 0, 3, 1, 0.05),
      R('belichtung', 'Belichtung', 0.2, 3, 1, 0.01), R('bloomStaerke', 'Bloom Stärke', 0, 2, 0.3, 0.01), R('bloomRadius', 'Bloom Radius', 0, 1, 0.5, 0.01),
      R('bloomSchwelle', 'Bloom Schwelle', 0, 3, 1.2, 0.01, 'Nur die Helligkeit über dieser Schwelle leuchtet nach'), R('funken', 'Funken (Anteil)', 0, 1, 1, 0.01)],
  },
  {
    id: 'rechnung', titel: 'Rechnung und Ansicht',
    wahl: [{ k: 'q', name: 'Gitter-Stufe (Neustart)', optionen: [['low', 'low 128×64×64'], ['med', 'med 192×96×96'], ['high', 'high 256×128×128'], ['ultra', 'ultra 320×160×160']], wert: 'med' }],
    regler: [],
  },
];

export const VORLAGEN = [
  { name: 'Strahl auf Kugel', werte: { an: 1, dx: 9.4, dy: 1.5, dz: 0, yaw: 180, pitch: 2.7, reach: 10.6, sway: 1, o0k: 1, o0x: -2.2, o0y: 2, o0z: 0, o0s: 2.1, o1k: 0, o2k: 0, o3k: 0 } },
  { name: 'Drei Körper', werte: { an: 1, dx: 9.4, dy: 1.5, dz: 0, yaw: 180, pitch: 2.7, reach: 10.6, o0k: 1, o0x: -2.2, o0y: 2, o0z: 0, o0s: 2.1, o1k: 1, o1x: 3.5, o1y: 0.8, o1z: 2.6, o1s: 0.8, o2k: 2, o2x: 2.5, o2y: 1, o2z: -2.8, o2s: 1, o3k: 0 } },
  { name: 'Auf den Würfel', werte: { an: 1, dx: 8.5, dy: 1, dz: -2.8, yaw: 180, pitch: 0, reach: 8, sway: 0.5, o0k: 0, o1k: 1, o1x: -4, o1y: 0.8, o1z: 2, o1s: 0.8, o2k: 2, o2x: 1.5, o2y: 1, o2z: -2.8, o2s: 1.2, o3k: 0 } },
  { name: 'Schräg nach oben', werte: { an: 1, dx: 6, dy: 0.5, dz: 1, yaw: 180, pitch: 40, reach: 11, sway: 0.5, o0k: 0, o1k: 0, o2k: 0, o3k: 0 } },
  { name: 'Senkrecht nach oben', werte: { an: 1, dx: 0, dy: 0.4, dz: 0, yaw: 0, pitch: 89, reach: 10, sway: 0.3, o0k: 0, o1k: 0, o2k: 0, o3k: 0 } },
  { name: 'Freier Strahl (keine Körper)', werte: { an: 1, o0k: 0, o1k: 0, o2k: 0, o3k: 0 } },
];

// Anfangswerte aus der Beschreibung
export function vorgaben() {
  const S = {};
  for (const g of GRUPPEN) {
    if (g.schalter) S[g.schalter.k] = g.schalter.an;
    for (const r of g.regler ?? []) S[r.k] = r.wert;
    for (const w of g.wahl ?? []) S[w.k] = w.wert;
    for (const h of g.haken ?? []) S[h.k] = h.an;
  }
  return S;
}

// ---- Körper und Strahl auf der CPU (muss mit sdScene in gpu.js übereinstimmen) -----------------------------------------------
export function koerperListe(S) {
  const a = [];
  for (let i = 0; i < NOBJ; i++) {
    const kind = +S[`o${i}k`] || 0, s = +S[`o${i}s`] || 1;
    a.push({ kind, c: [S[`o${i}x`], S[`o${i}y`], S[`o${i}z`]], s: [s, s, s] });
  }
  return a;
}
export function sdObj(o, p) {
  if (!o.kind) return 1e5;
  const q = [p[0] - o.c[0], p[1] - o.c[1], p[2] - o.c[2]];
  if (o.kind === 1) return Math.hypot(...q) - o.s[0];
  const d = [Math.abs(q[0]) - o.s[0], Math.abs(q[1]) - o.s[1], Math.abs(q[2]) - o.s[2]];
  return Math.hypot(Math.max(d[0], 0), Math.max(d[1], 0), Math.max(d[2], 0)) + Math.min(Math.max(d[0], d[1], d[2]), 0);
}
export function sdScene(objs, p) { let d = 1e5; for (const o of objs) d = Math.min(d, sdObj(o, p)); return d; }
export function normalAt(o, p) {
  const q = [p[0] - o.c[0], p[1] - o.c[1], p[2] - o.c[2]];
  if (o.kind === 1) { const l = Math.hypot(...q) || 1e-4; return [q[0] / l, q[1] / l, q[2] / l]; }
  const d = [Math.abs(q[0]) - o.s[0], Math.abs(q[1]) - o.s[1], Math.abs(q[2]) - o.s[2]];
  if (Math.max(...d) > 0) {
    const v = [Math.sign(q[0]) * Math.max(d[0], 0), Math.sign(q[1]) * Math.max(d[1], 0), Math.sign(q[2]) * Math.max(d[2], 0)];
    const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l];
  }
  if (d[0] > d[1] && d[0] > d[2]) return [Math.sign(q[0]) || 1, 0, 0];
  if (d[1] > d[2]) return [0, Math.sign(q[1]) || 1, 0];
  return [0, 0, Math.sign(q[2]) || 1];
}

// Richtung der Düse (mit Pendeln), erster Treffer entlang des Strahls (Kugelschritt), Aufprallpunkt für Funken und Feuer auf der Haut.
export function strahlBerechnen(S, t) {
  const sw = +S.sway || 0;
  const yaw = rad(S.yaw - sw * 3.78 * Math.sin(t * 0.43)), pitch = rad(Math.max(-89.5, Math.min(89.5, S.pitch + sw * 2.7 * Math.sin(t * 0.7))));
  const dir = [Math.cos(pitch) * Math.cos(yaw), Math.sin(pitch), Math.cos(pitch) * Math.sin(yaw)];
  const nozzle = [S.dx, S.dy, S.dz];
  const objs = koerperListe(S);
  let tt = 0, hit = -1;
  for (let i = 0; i < 96 && tt < S.reach; i++) {
    const p = [nozzle[0] + dir[0] * tt, nozzle[1] + dir[1] * tt, nozzle[2] + dir[2] * tt];
    const d = sdScene(objs, p);
    if (d < 0.01) { hit = tt; break; }
    tt += Math.max(d, 0.02);
  }
  const out = { dir, nozzle, objs, reach: S.reach, flare: 0, impact: [0, -50, 0], impactN: [0, 1, 0], spread: 1 };
  if (hit >= 0) {
    const p = [nozzle[0] + dir[0] * hit, nozzle[1] + dir[1] * hit, nozzle[2] + dir[2] * hit];
    let best = 1e5, bo = null;
    for (const o of objs) { const d = sdObj(o, p); if (d < best) { best = d; bo = o; } }
    const n = normalAt(bo, p);
    out.flare = 1;
    out.impact = [p[0] + n[0] * 0.35, p[1] + n[1] * 0.35, p[2] + n[2] * 0.35];
    out.impactN = n;
    out.reach = Math.max(hit + 0.6, 1.0);
    out.spread = Math.max(0.4, Math.min(1.8, bo.s[0] * 0.6));
  }
  return out;
}

// Uniform-Packung: 18 Zeilen zu 4 Zahlen (siehe struct Werte in feuerstrahl_gemeinsam.wgsl)
export function pack(S, b, zeit, dt) {
  const a = new Float32Array(18 * 4);
  const row = (r, ...v) => a.set(v, r * 4);
  row(0, zeit, dt, S.an ? 1 : 0, -1);
  row(1, ...b.nozzle, b.reach);
  row(2, ...b.dir, S.beamSpeed);
  row(3, S.beamR0, S.beamR1, S.fuelStart, b.flare * S.aufprall);
  row(4, ...b.impact, b.spread);
  row(5, ...b.impactN, S.funken);
  row(6, S.flamme, S.brennstoff, S.zuend, S.brennrate);
  row(7, S.heizwert, S.russ, S.impuls, S.turb);
  row(8, S.dicht, 5e-6 * S.glut, S.dampfglut, S.feuerlicht);
  row(9, S.umgebung, S.himmel, S.koerperlicht, 0);
  b.objs.forEach((o, i) => { row(10 + i * 2, ...o.c, o.kind); row(11 + i * 2, ...o.s, 0); });
  return a;
}
