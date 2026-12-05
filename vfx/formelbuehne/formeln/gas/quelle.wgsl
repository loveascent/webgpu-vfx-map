// PUNKTQUELLE (Vulkanschlot, Explosion, Einschlag-Feuerball) – Gaußförmiger Eintrag um x_q:
//   G(x) = e^(−|x − x_q|²/r_q²)
//   dauerhaft:  ρ̇ = S_ρ·G,   θ̇ = S_θ·G,   Ḟ = S_F·G,   u̇ = v_q·G·ê_oben
//   Stoß (einmal, beim Zünden):  dieselben Raten × M Sekunden auf einmal  → Explosion, Einschlag
// Ort x_q = W.quelle.xyz,  W.quelle.w = 1 im Bild des Zündens.

fn quelleGauss(x: vec3f) -> f32 {
  let d = x - W.quelle.xyz;
  return exp(-dot(d, d) / (R.quelle.r * R.quelle.r));
}

// Wie viele Sekunden Vorrat kommen in diesem Schritt hinein?
fn quelleMenge(dt: f32) -> f32 { return dt * R.quelle.dauer + W.quelle.w * R.quelle.stoss; }

fn quelleSkalar(x: vec3f, q: vec4f, dt: f32) -> vec4f {
  let m = quelleMenge(dt) * quelleGauss(x);
  return q + m * vec4f(R.quelle.sRho, R.quelle.sTheta, R.quelle.sF, 0.0);
}

fn quelleU(x: vec3f, u: vec3f, oben: vec3f, dt: f32) -> vec3f {
  return u + quelleMenge(dt) * quelleGauss(x) * R.quelle.v * oben;
}
