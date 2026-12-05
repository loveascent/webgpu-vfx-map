//#import "gitter.wgsl"
// ADVEKTION – Transport mit der Strömung (der Term (u·∇)q in jeder Navier-Stokes/Euler-Gleichung).
//   ∂q/∂t + (u·∇)q = 0
// Semi-Lagrange (Stam 1999, „Stable Fluids“, Abschn. 2.2): Wert holen, wo das Teilchen vor Δt war:
//   q(x, t+Δt) = q( x − Δt·u(x), t )                         Ordnung 1 (Euler-Schritt rückwärts)
//   x_m = x − ½Δt·u(x);  q(x, t+Δt) = q( x − Δt·u(x_m), t )   Ordnung 2 (Mittelpunkt, RK2)
// Bedingungslos stabil – dafür etwas numerische Zähigkeit (glättet). Gegenmittel: Wirbelverstärkung.

fn rueckverfolgen(x: vec3f, dt: f32, uTex: texture_3d<f32>) -> vec3f {
  let u0 = feldBei(uTex, x).xyz;
  if (R.advektion.ordnung < 1.5) { return x - dt * u0; }
  let um = feldBei(uTex, x - 0.5 * dt * u0).xyz;
  return x - dt * um;
}

fn advektiere(tex: texture_3d<f32>, uTex: texture_3d<f32>, x: vec3f, dt: f32) -> vec4f {
  return feldBei(tex, rueckverfolgen(x, dt, uTex));
}
