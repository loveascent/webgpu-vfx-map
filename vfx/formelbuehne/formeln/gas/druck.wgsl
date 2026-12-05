//#import "fest.wgsl"
// DRUCK-PROJEKTION – macht u quellenfrei (Helmholtz-Hodge-Zerlegung; Chorin 1968; Stam 1999, Abschn. 2.3)
//   1) d = ∇·u* − E·ẇ                       Divergenz minus gewollte Ausdehnung (aus der Verbrennung)
//      ∇·u ≈ [ (u_x)ᵢ₊₁ − (u_x)ᵢ₋₁ + (u_y)ⱼ₊₁ − (u_y)ⱼ₋₁ + (u_z)ₖ₊₁ − (u_z)ₖ₋₁ ] / 2h
//   2) ∇²p = d   per Jacobi:  p⁽ⁿ⁺¹⁾ = ( Σ₆ p_Nachbar − h²·d ) / 6,   Relaxation: p ← (1−ω)·p⁽ⁿ⁾ + ω·p⁽ⁿ⁺¹⁾
//   3) u = u* − ∇p                           (Δt/ρ steckt in p)
// Ränder: Hindernis → u = 0 und ∂p/∂n = 0 (Nachbar übernimmt den eigenen Wert) · Box-Rand offen → p = 0.
// Das Ergebnis ist das typische Rollen und Einrollen: Gas weicht seitlich aus, statt sich zu stauen.

fn uNachbar(uTex: texture_3d<f32>, c: vec3i, mitte: vec3f) -> vec3f {
  if (!imGitter(c)) { return mitte; }
  if (festBei(c)) { return vec3f(0.0); }
  return textureLoad(uTex, c, 0).xyz;
}

fn divergenz(uTex: texture_3d<f32>, c: vec3i) -> f32 {
  let m = textureLoad(uTex, c, 0).xyz;
  let ex = uNachbar(uTex, c + vec3i(1, 0, 0), m).x - uNachbar(uTex, c - vec3i(1, 0, 0), m).x;
  let ey = uNachbar(uTex, c + vec3i(0, 1, 0), m).y - uNachbar(uTex, c - vec3i(0, 1, 0), m).y;
  let ez = uNachbar(uTex, c + vec3i(0, 0, 1), m).z - uNachbar(uTex, c - vec3i(0, 0, 1), m).z;
  return (ex + ey + ez) / (2.0 * W.gitter.y);
}

fn pNachbar(pTex: texture_3d<f32>, c: vec3i, pMitte: f32) -> f32 {
  if (!imGitter(c)) { return 0.0; }
  if (festBei(c)) { return pMitte; }
  return textureLoad(pTex, c, 0).x;
}

fn jacobi(pTex: texture_3d<f32>, c: vec3i, d: f32) -> f32 {
  let pm = textureLoad(pTex, c, 0).x;
  let s = pNachbar(pTex, c + vec3i(1, 0, 0), pm) + pNachbar(pTex, c - vec3i(1, 0, 0), pm)
        + pNachbar(pTex, c + vec3i(0, 1, 0), pm) + pNachbar(pTex, c - vec3i(0, 1, 0), pm)
        + pNachbar(pTex, c + vec3i(0, 0, 1), pm) + pNachbar(pTex, c - vec3i(0, 0, 1), pm);
  let h = W.gitter.y;
  return mix(pm, (s - h * h * d) / 6.0, R.druck.omega);
}

fn druckGradient(pTex: texture_3d<f32>, c: vec3i) -> vec3f {
  let pm = textureLoad(pTex, c, 0).x;
  return vec3f(
    pNachbar(pTex, c + vec3i(1, 0, 0), pm) - pNachbar(pTex, c - vec3i(1, 0, 0), pm),
    pNachbar(pTex, c + vec3i(0, 1, 0), pm) - pNachbar(pTex, c - vec3i(0, 1, 0), pm),
    pNachbar(pTex, c + vec3i(0, 0, 1), pm) - pNachbar(pTex, c - vec3i(0, 0, 1), pm)) / (2.0 * W.gitter.y);
}
