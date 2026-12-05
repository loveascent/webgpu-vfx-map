// planck.js – Farbtabelle Eigenleuchten L_e(T) für den Strahlmarsch (FORMELWERK P14).
// Weg: Planck-Spektrum (NG02 Gl. 22) → CIE-XYZ (Messfit WY13, Summe asymmetrischer Gaußkurven) → von-Kries-Anpassung (NG02 Gl. 23,
// Hunt-Pointer-Estevez-Matrix laut Wikipedia „LMS color space“) → linear sRGB (IEC 61966-2-1, Matrix laut Wikipedia „SRGB“).
// Einheit der Tabelle: Leuchtdichte-gewichtet in cd/m² (683 lm/W · ∫ȳ L_λ dλ), damit Feuer und Sonnenlicht in denselben
// Einheiten stehen und eine gemeinsame Belichtung gilt.

// NG02 Gl. 22: C1 = 3,7418e-16 W m², C2 = 1,4388e-2 m K. Ergebnis: spektrale Strahldichte W/(m² sr m).
const C1 = 3.7418e-16, C2 = 1.4388e-2;
export const planck = (lambdaM, T) => (2 * C1) / (lambdaM ** 5 * (Math.exp(C2 / (lambdaM * T)) - 1));

// Fit-Daten für die CIE-1931-Normspektralwerte (2°): Wyman, Sloan, Shirley (2013), „Simple Analytic Approximations to the CIE XYZ
// Color Matching Functions“, JCGT 2(2), Mehrkeulen-Fit. Je Gaußkurve: Kanal (0 x̄, 1 ȳ, 2 z̄), Gewicht, Gipfel [nm],
// Kehrwert der Breite [1/nm] unterhalb und oberhalb des Gipfels.
const KURVEN = [
  // Kanal, Gewicht, Gipfel, unten, oben
  [0, 1.056, 599.8, 0.0264, 0.0323],
  [0, 0.362, 442.0, 0.0624, 0.0374],
  [0, -0.065, 501.1, 0.0490, 0.0382],
  [1, 0.821, 568.8, 0.0213, 0.0247],
  [1, 0.286, 530.9, 0.0613, 0.0322],
  [2, 1.217, 437.0, 0.0845, 0.0278],
  [2, 0.681, 459.0, 0.0385, 0.0725],
];

/** [x̄, ȳ, z̄] bei der Wellenlänge w [nm] */
export function cie(w) {
  const xyz = [0, 0, 0];
  for (const [kanal, gewicht, gipfel, unten, oben] of KURVEN) {
    const u = (w - gipfel) * (w < gipfel ? unten : oben);
    xyz[kanal] += gewicht * Math.exp(-0.5 * u * u);
  }
  return xyz;
}

// XYZ (W/(m² sr), ȳ-gewichtet) eines Planck-Strahlers; Integration 380–780 nm in 1-nm-Schritten (WY13: 1-nm-Raster).
export function xyzPlanck(T) {
  let X = 0, Y = 0, Z = 0;
  if (T < 200) return [0, 0, 0];
  for (let w = 380; w <= 780; w++) {
    const L = planck(w * 1e-9, T) * 1e-9;            // pro nm
    const [x, y, z] = cie(w);
    X += x * L; Y += y * L; Z += z * L;
  }
  return [X, Y, Z];
}

// Hunt-Pointer-Estevez (von Kries) XYZ→LMS, gleich-energie-normiert (Wikipedia „LMS color space“, Fairchild).
const HPE = [[0.38971, 0.68898, -0.07868], [-0.22981, 1.18340, 0.04641], [0, 0, 1]];
const inv3 = (m) => {
  const [a, b, c] = m[0], [d, e, f] = m[1], [g, h, i] = m[2];
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C;
  return [[A / det, -(b * i - c * h) / det, (b * f - c * e) / det], [B / det, (a * i - c * g) / det, -(a * f - c * d) / det], [C / det, -(a * h - b * g) / det, (a * e - b * d) / det]];
};
const mul = (m, v) => m.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
const HPEi = inv3(HPE);
// IEC 61966-2-1:2003, XYZ (D65, Y=1) → linear sRGB (Wikipedia „SRGB“).
const SRGB = [[3.2406255, -1.5372080, -0.4986286], [-0.9689307, 1.8757561, 0.0415175], [0.0557101, -0.2040211, 1.0569959]];
const D65 = [0.9505, 1.0, 1.0890];                    // Wikipedia „SRGB“: Weißpunkt D65 X,Y,Z

/** von-Kries-Anpassung (NG02 Gl. 23): das Auge ist auf das Spektrum der Weißtemperatur Tw eingestellt; dieses Weiß soll
 *  auf dem Monitor als D65-Weiß erscheinen. Gibt eine 3×3-Matrix XYZ_roh → XYZ_angepasst zurück. */
export function vonKries(Tw) {
  const w = xyzPlanck(Tw), s = 1 / w[1];
  const lw = mul(HPE, w.map((v) => v * s)), ld = mul(HPE, D65);
  const D = [[ld[0] / lw[0], 0, 0], [0, ld[1] / lw[1], 0], [0, 0, ld[2] / lw[2]]];
  const t = (A, B) => A.map((r) => [0, 1, 2].map((j) => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j]));
  return t(HPEi, t(D, HPE));
}

/** Tabelle 0..Tmax K in Schritten dT: je Eintrag lineares sRGB in cd/m² (683 · ȳ-gewichtete Strahldichte). */
export function leuchtTabelle(Tw, { Tmax = 6000, dT = 10 } = {}) {
  const M = vonKries(Tw), n = Math.floor(Tmax / dT) + 1, out = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const xyz = mul(M, xyzPlanck(i * dT)).map((v) => v * 683);   // 683 lm/W: photometrisches Strahlungsäquivalent
    const rgb = mul(SRGB, xyz);
    out.set([Math.max(rgb[0], 0), Math.max(rgb[1], 0), Math.max(rgb[2], 0), xyz[1]], i * 4);
  }
  return { daten: out, n, dT };
}

/** Farbe (lineares sRGB, Leuchtdichte 1) eines Planck-Strahlers nach Anpassung – für Sonne/Himmel. */
export function farbeVon(T, Tw) {
  const M = vonKries(Tw), xyz = mul(M, xyzPlanck(T)), rgb = mul(SRGB, xyz).map((v) => Math.max(v, 0));
  return rgb.map((v) => v / xyz[1]);
}
