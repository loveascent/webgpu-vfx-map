// CORIOLIS – Scheinkraft im rotierenden Bezugssystem (Planet, Wirbelsturm, Feuertornado):
//   f = −2 · Ω × u           Ω = Ω_betrag · ê_achse  (hier ê_achse = Welt-y = Drehachse)
// Größe, ob Drehung zählt: Rossby-Zahl  Ro = U / (2Ω·L).  Ro ≪ 1 → Drehung beherrscht alles
// (Hurrikan, Jupiter-Bänder),  Ro ≫ 1 → Drehung egal (Lagerfeuer).

fn kraftCoriolis(u: vec3f) -> vec3f {
  let omega = vec3f(0.0, R.coriolis.omega, 0.0);
  return -2.0 * cross(omega, u);
}
