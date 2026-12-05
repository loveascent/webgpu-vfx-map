//#import "rauschen.wgsl"
// TURBULENZ – Curl-Noise (Bridson, Hourihan, Nordenstam 2007, „Curl-Noise for Procedural Fluid Flow“):
//   Ψ(p) = ( n₁(p), n₂(p+a), n₃(p+b) )      drei unabhängige Rauschfelder als Vektorpotential
//   f = A · m(θ, ρ) · ∇ × Ψ( k·x − s·t·ê_oben )
//   m = G_θ·min(θ/1000 K, 1) + G_ρ·min(ρ, 1)     Maske wie Niagara „Temperature/Density Gain“
// ∇·(∇×Ψ) = 0 → die Störung ist quellenfrei: sie verwirbelt, ohne Gas zu erzeugen oder zu vernichten.

fn psi(p: vec3f) -> vec3f {
  return vec3f(rauschen(p), rauschen(p + vec3f(31.4, 7.1, 11.9)), rauschen(p + vec3f(-5.3, 19.2, 41.7)));
}

fn curlPsi(p: vec3f) -> vec3f {
  let e = 0.05;
  let dx = psi(p + vec3f(e, 0.0, 0.0)) - psi(p - vec3f(e, 0.0, 0.0));
  let dy = psi(p + vec3f(0.0, e, 0.0)) - psi(p - vec3f(0.0, e, 0.0));
  let dz = psi(p + vec3f(0.0, 0.0, e)) - psi(p - vec3f(0.0, 0.0, e));
  return vec3f(dy.z - dz.y, dz.x - dx.z, dx.y - dy.x) / (2.0 * e);
}

fn kraftTurbulenz(x: vec3f, rho: f32, theta: f32, oben: vec3f) -> vec3f {
  let m = R.turbulenz.gTheta * min(theta / 1000.0, 1.0) + R.turbulenz.gRho * min(rho, 1.0);
  if (m <= 0.0 || R.turbulenz.a <= 0.0) { return vec3f(0.0); }
  let p = R.turbulenz.k * x - R.turbulenz.s * W.zeit.x * oben;
  return R.turbulenz.a * m * curlPsi(p);
}
