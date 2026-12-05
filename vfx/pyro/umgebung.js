// umgebung.js – CPU-Fassung der Umgebungsformeln (FORMELWERK P2, P9) für Anfangszustände; gleich wie kopf.wgsl.
export function umgebung(sz) {
  const { T0, Gamma, zT, p0 } = sz.amb, Rd = 287, kappa = 0.286, pRef = 100000, g = sz.gBetrag;
  const fl = !!sz.fluessig;
  const Tamb = (z) => (fl ? T0 : T0 - Gamma * Math.min(Math.max(z, 0), zT));                       // HB03 §2.4
  const pAmb = (z) => {                                                                              // HB03 Gl. 5 (+ Γ→0 über zT)
    const zz = Math.min(Math.max(z, 0), zT);
    let p = Gamma > 1e-9 ? p0 * Math.max(1 - (zz * Gamma) / T0, 1e-4) ** (g / (Gamma * Rd)) : p0 * Math.exp((-g * zz) / (Rd * T0));
    if (z > zT) p *= Math.exp((-g * (z - zT)) / (Rd * Tamb(zT)));
    return p;
  };
  const exner = (z) => (fl ? 1 : (pAmb(z) / pRef) ** kappa);                                       // HB03 Gl. 3
  const thetaAmb = (z) => Tamb(z) / exner(z);
  const qvs = (T, p) => { const c = T - 273.15; return (380.16 / p) * Math.exp((17.67 * c) / (c + 243.5)); };   // HB03 Gl. 6
  const rhoW = (T) => 998.21 + ((T - 293.15) * (971.79 - 998.21)) / 60;                            // ETB
  const rhoAmb = (z) => (fl ? rhoW(T0) : pAmb(z) / (Rd * Tamb(z)));
  return { Tamb, pAmb, exner, thetaAmb, qvs, rhoAmb, rhoW };
}
