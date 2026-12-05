// ABKLINGEN – was ohne Nachschub verschwindet (Niagara: Density/Temperature/Velocity Dissipation, Blender: Dissolve)
//   ρ ← ρ · e^(−k_ρ·Δt)                                  Rauch verdünnt sich
//   dθ/dt = −k_N·θ  −  c_S·[ (T/1000)⁴ − (T_umg/1000)⁴ ]·1000 K     Newton-Abkühlung + Strahlung (Stefan-Boltzmann ∝ T⁴)
//   u ← u · e^(−k_u·Δt)                                  Strömung kommt zur Ruhe
// Die T⁴-Strahlung macht: sehr Heißes kühlt anfangs blitzschnell (Flammenspitzen), Lauwarmes lange (Glut, Rauch).

fn abklingenSkalar(q: vec4f, dt: f32) -> vec4f {
  var r = q;
  r.x = q.x * exp(-R.abklingen.kRho * dt);
  let T0 = R.umgebung.tUmg;
  let T = T0 + max(q.y, 0.0);
  let strahlung = R.abklingen.cS * (pow(T / 1000.0, 4.0) - pow(T0 / 1000.0, 4.0)) * 1000.0;
  r.y = max(q.y * exp(-R.abklingen.kN * dt) - strahlung * dt, 0.0);
  return r;
}

fn abklingenU(u: vec3f, dt: f32) -> vec3f { return u * exp(-R.abklingen.kU * dt); }
