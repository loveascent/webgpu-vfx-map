// SCHWERE – Richtung „oben“ und Fallbeschleunigung, gleichförmig (Erde, nah) oder radial (Planet, Mond).
//   gleichförmig:  ê_oben = −ĝ,                     a = −|g|·ê_oben
//   radial:        ê_oben = (x − M)/|x − M|,        a = −|g|·(R/r)²·ê_oben     (Newton: g ∝ 1/r², R = Kugelradius)
// W.schwere: xyz = Richtung ĝ (gleichförmig) bzw. Mittelpunkt M (radial), w = Modus.

fn obenRichtung(x: vec3f) -> vec3f {
  if (W.schwere.w > 0.5) { return normalize(x - W.schwere.xyz); }
  return -normalize(W.schwere.xyz);
}

fn schwereBeschl(x: vec3f) -> vec3f {
  if (W.schwere.w > 0.5) {
    let r = max(length(x - W.schwere.xyz), 1e-3);
    let R0 = max(W.kugel.w, 1e-3);
    return -R.umgebung.g * (R0 / r) * (R0 / r) * obenRichtung(x);
  }
  return -R.umgebung.g * obenRichtung(x);
}
