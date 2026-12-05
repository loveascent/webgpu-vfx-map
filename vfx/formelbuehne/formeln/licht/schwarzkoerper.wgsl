// SCHWARZKÖRPER – EINE Funktion färbt alles Heiße: Flamme, Funken, Glut, Lava, Laser-Treffpunkt.
// Planck:  B(λ,T) = 2hc²/λ⁵ · 1/(e^(c₂/(λT)) − 1),   c₂ = hc/k = 1,4388·10⁻² m·K
// Farbart: B bei λ = 610 / 550 / 465 nm (R/G/B), auf den hellsten Kanal normiert
//          (Näherung an die Faltung mit den CIE-Farbabgleichsfunktionen; rechnet im Logarithmus, kein Überlauf)
// Helligkeit: L_e = k_e · (T/1500 K)ⁿ · Farbart · glüh(T)     n = 4 ⇔ Stefan-Boltzmann (Gesamtleistung ∝ T⁴)
// glüh(T) = smoothstep(T_g, T_g + 300 K, T)                    unter der Glühgrenze (Draper-Punkt ≈ 798 K) unsichtbar

fn lnPlanck(lamNm: f32, T: f32) -> f32 {
  let lam = lamNm * 1e-9;
  let x = 1.4388e-2 / (lam * max(T, 1.0));
  return -5.0 * log(lam) - (x + log(max(1.0 - exp(-x), 1e-30)));
}

fn schwarzkoerperFarbe(T: f32) -> vec3f {
  let l = vec3f(lnPlanck(610.0, T), lnPlanck(550.0, T), lnPlanck(465.0, T));
  return exp(l - max(l.x, max(l.y, l.z)));
}

fn schwarzkoerper(T: f32) -> vec3f {
  let gluehen = smoothstep(R.schwarzkoerper.tGlueh, R.schwarzkoerper.tGlueh + 300.0, T);
  return R.schwarzkoerper.ke * pow(T / 1500.0, R.schwarzkoerper.n) * gluehen * schwarzkoerperFarbe(T);
}
