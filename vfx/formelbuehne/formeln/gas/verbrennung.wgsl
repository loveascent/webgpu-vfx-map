// VERBRENNUNG – Brennstoff → Hitze + Ruß + Ausdehnung (vereinfacht nach Nguyen, Fedkiw, Jensen 2002,
// „Physically Based Modeling and Animation of Fire“; wie Blender-Flamme: Ignition, Max Temp, Smoke)
//   nur wo T > T_zünd:   b = F · (1 − e^(−r·Δt))         verbrannter Anteil in diesem Schritt
//   F ← F − b      θ ← θ + H·b      ρ ← ρ + s·b
//   Brennrate ẇ = b/Δt  →  im Druck-Pass:  ∇·u = E·ẇ     (heißes Gas braucht mehr Platz → Puffen, Explosionsfront)
// Kanal w des Skalarfelds speichert ẇ für den Druck-Pass.

fn verbrenne(q: vec4f, dt: f32) -> vec4f {
  var r = q;
  r.w = 0.0;
  let T = R.umgebung.tUmg + q.y;
  if (q.z > 1e-5 && T > R.verbrennung.tZuend) {
    let b = q.z * (1.0 - exp(-R.verbrennung.r * dt));
    r.z = q.z - b;
    r.y = q.y + R.verbrennung.h * b;
    r.x = q.x + R.verbrennung.s * b;
    r.w = b / dt;
  }
  return r;
}
