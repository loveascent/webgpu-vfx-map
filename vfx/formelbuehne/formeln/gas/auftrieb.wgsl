// AUFTRIEB – Boussinesq-Näherung (Fedkiw, Stam, Jensen 2001, „Visual Simulation of Smoke“, Gl. 8):
//   f = ( β·θ − α·ρ ) · ê_oben          θ = T − T_umg (Übertemperatur in K),  ρ = Rauch-/Rußdichte
// Physikalischer Anhalt für Gas:  β ≈ g / T_umg = 9,81 / 293 ≈ 0,033 m/(s²·K)
// ê_oben hängt von der Schwere ab:  gleichförmig → −ĝ   ·   Planet (radial) → (x − M)/|x − M|
// Im Vakuum (Weltraum) gibt es kein Umgebungsgas → β = α = 0: dann zählt nur Ausdehnung + Ballistik.
//#import "../szene/schwere.wgsl"

fn kraftAuftrieb(x: vec3f, rho: f32, theta: f32) -> vec3f {
  return (R.auftrieb.beta * theta - R.auftrieb.alpha * rho) * obenRichtung(x);
}
