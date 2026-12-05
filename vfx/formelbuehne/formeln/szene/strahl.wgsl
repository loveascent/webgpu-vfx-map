// STRAHL (Laser / Todesstern) – Gaußstrahl TEM₀₀:  I(r) = I₀ · e^(−2r²/w²)
// 1) Wärme ins Gas am Treffpunkt H:   θ̇ = P_θ · e^(−|x−H|²/r_h²)
//    mit P_θ ≈ (1 − R_refl)·P / (ρ_Gas · c_p · π^(3/2) · r_h³)   (Leistung je Wärmekapazität des Gauß-Volumens)
// 2) Dampfstrahl/Rückstoß:            u̇ = v_d · e^(−|x−H|²/r_h²) · n̂      (verdampftes Material fliegt entlang der Normalen)
// 3) Rauch/Ruß aus dem Treffpunkt:    ρ̇ = S_ρ · e^(−|x−H|²/r_h²)
//    verdampftes Material als Brennstoff: Ḟ = S_F · e^(−|x−H|²/r_h²)   → brennt in der aufsteigenden Säule nach (Verbrennung)
//    Grund: ohne Nachbrennen gilt im Gleichgewicht θ_max ≈ P_θ·r_h/U – der Auftrieb trägt die Wärme weg, bevor sie glüht.
// 4) Leuchten im Bild – Linienintegral des Gaußprofils entlang des Blickstrahls (geschlossen lösbar):
//    ∫ I ds = I₀ · w · √(π/2) / |sin φ| · e^(−2d²/w²)      d = kürzester Abstand Blickstrahl↔Laserachse, φ = Winkel

fn strahlGauss(x: vec3f) -> f32 {
  if (W.strahlA.w < 0.5) { return 0.0; }
  let d = x - W.strahlB.xyz;
  return exp(-dot(d, d) / (R.strahl.rh * R.strahl.rh));
}

fn strahlQuelleSkalar(x: vec3f, q: vec4f, dt: f32) -> vec4f {
  let G = strahlGauss(x);
  return q + dt * G * vec4f(R.strahl.sRho, R.strahl.p, R.strahl.sF, 0.0);
}

fn strahlQuelleU(x: vec3f, u: vec3f, dt: f32) -> vec3f {
  return u + dt * strahlGauss(x) * R.strahl.vd * W.strahlN.xyz;
}

// Farbton h ∈ [0,1] → RGB (Todesstern grün ≈ 0,33, Laser orange ≈ 0,07)
fn farbton(h: f32) -> vec3f {
  return clamp(abs(fract(h + vec3f(0.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0) - 1.0, vec3f(0.0), vec3f(1.0));
}

// (4) Leuchten: nächste Punkte von Blickgerade o + t·d̂ und Strahlachse A + s·ê:
//     t = (b·(ê·w₀) − d̂·w₀)/(1 − b²),  s = ê·w₀ + t·b,  b = d̂·ê,  w₀ = o − A,  sin φ = √(1 − b²)
// Rückgabe: rgb = Linienintegral (Kern + Saum), w = t des nächsten Punkts (für die Verdeckung durch Rauch)
fn strahlLeuchten(o: vec3f, d: vec3f) -> vec4f {
  if (W.strahlA.w < 0.5) { return vec4f(0.0, 0.0, 0.0, -1.0); }
  let A = W.strahlA.xyz;
  let lang = length(W.strahlB.xyz - A);
  let e = (W.strahlB.xyz - A) / lang;
  let w0 = o - A;
  let b = dot(d, e);
  let sinPhi = sqrt(max(1.0 - b * b, 1e-6));
  let tGer = (b * dot(e, w0) - dot(d, w0)) / max(1.0 - b * b, 1e-6);
  let s = clamp(dot(e, w0) + tGer * b, 0.0, lang);
  let t = max(dot(A + s * e - o, d), 0.0);
  let abst = length(o + t * d - (A + s * e));
  let w = R.strahl.w; let wh = 6.0 * w;
  let k = 1.2533 / max(sinPhi, 0.03);                       // √(π/2) / |sin φ|
  let kern = R.strahl.i0 * w * k * exp(-2.0 * abst * abst / (w * w));
  let saum = R.strahl.i0 * R.strahl.halo * wh * k * exp(-2.0 * abst * abst / (wh * wh)) * 0.2;
  let f = farbton(W.strahlN.w);
  return vec4f(kern * mix(f, vec3f(1.0), 0.65) + saum * f, t);
}
