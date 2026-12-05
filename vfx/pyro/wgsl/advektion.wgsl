// advektion.wgsl – Schritt 3 (FORMELWERK P10, P12): Transport eines Feldes durch die Strömung.
// Eine Vorlage für u, v, w (Flächen) und Stoffe/θ (Zellen); wgsl.js ersetzt TYP, ART und STOFF (ST99 §2.4: gleiche Routine
// für Geschwindigkeit und Stoffe). Zwei Durchgänge:
//   vor:  φ̂ⁿ⁺¹ = A(φⁿ)                Semi-Lagrange, Rückverfolgung RK2 (ST99 §3.2), Interpolation trilinear oder monoton kubisch (FE01 Anh. B)
//   rueck: φⁿ⁺¹ = φ̂ⁿ⁺¹ + ½(φⁿ − Aᴿ(φ̂ⁿ⁺¹))   MacCormack (SE08 §1, §5) mit Rückfall auf 1. Ordnung bei neuen Extrema (SE08 §4)
//                                          und nahe festen Wänden (SE08 §7).
@group(0) @binding(1) var<storage, read> U0: array<f32>;
@group(0) @binding(2) var<storage, read> V0: array<f32>;
@group(0) @binding(3) var<storage, read> W0: array<f32>;
@group(0) @binding(4) var<storage, read> FEST: array<f32>;
@group(0) @binding(5) var<storage, read> Q0: array<TYP>;        // φⁿ
@group(0) @binding(6) var<storage, read_write> QH: array<TYP>;  // φ̂ⁿ⁺¹ (1. Ordnung)
@group(0) @binding(7) var<storage, read_write> QN: array<TYP>;  // φⁿ⁺¹
@group(0) @binding(8) var<storage, read> OM: array<vec4f>;      // ω, |ω| (für P12)
// RUEHR_BINDUNG

fn geschw(x: vec3f) -> vec3f { return vec3f(su(x), sv(x), sw(x)); }
fn festAt(x: vec3f) -> bool { return sfest_at(vec3i(floor(x / P.zt.x))) > 0.5; }

// ---------- P12 Curl-Noise (BR07) – nur für Stoffe ----------
// ψ = A(x) · Σ_i a_i N(x/l_i, t);  A(x) = u_h = |ω| h (FE01 §3: Details nur, wo Wirbel sind);
// u_l = u_h (l/h)^{1/3} (Kolmogorov, BR07 §2.2), a_i = u_l l_i, Zeitverschiebung mit τ_l = l/u_l.
fn psi(x: vec3f) -> vec3f {
  let hh = P.zt.x; let uh = som(x).w * hh;
  var s = vec3f(0.0);
  for (var i = 0; i < 2; i++) {
    let l = hh * select(1.0, 2.0, i == 0);
    let ul = pow(l / hh, 1.0 / 3.0);                          // relativ zu u_h
    let tau = l / max(ul * uh, 1e-6);
    let p = x / l + vec3f(P.zt.z / tau * 0.37);                // zeitlich veränderliches Rauschen (BR07 §2.2)
    // drei Komponenten = dieselbe Funktion an weit versetzten Stellen (BR07 §2.2)
    s += ul * l * vec3f(rauschen(p), rauschen(p + vec3f(31.4, 17.3, 5.9)), rauschen(p + vec3f(-11.7, 43.1, 27.2)));
  }
  return uh * s;
}
// v = ∇ × ψ über finite Differenzen mit kleiner Verschiebung (BR07 §2.1, Gl. 1)
fn vsub(x: vec3f) -> vec3f {
  let e = P.zt.x * 0.01;
  let dx = (psi(x + vec3f(e, 0, 0)) - psi(x - vec3f(e, 0, 0))) / (2.0 * e);
  let dy = (psi(x + vec3f(0, e, 0)) - psi(x - vec3f(0, e, 0))) / (2.0 * e);
  let dz = (psi(x + vec3f(0, 0, e)) - psi(x - vec3f(0, 0, e))) / (2.0 * e);
  // ∇×ψ = (∂ψz/∂y − ∂ψy/∂z, ∂ψx/∂z − ∂ψz/∂x, ∂ψy/∂x − ∂ψx/∂y)
  var v = vec3f(dy.z - dz.y, dz.x - dx.z, dx.y - dy.x);
  // BR07 Gl. 3: nahe Objekten auf null rampen – hier über den Belegungsanteil im Umkreis einer Zelle.
  v *= 1.0 - clamp(sfest(x), 0.0, 1.0);
  return v * P.ko.w;
}

// Rückverfolgung RK2 (ST99 §3.2), Pfad an festen Zellen abgeschnitten (FE01 Abb. 2: „clip the path against the voxel boundary“).
fn spur(x: vec3f, richtung: f32) -> vec3f {
  let d = richtung * P.zt.y;
  let mid = x - 0.5 * d * geschw(x);
  var x0 = x - d * geschw(mid);
  if (STOFF && an(RUEHREN)) { x0 -= d * RUEHR_WERT; }   // Zellmitte: vsub(x) einmal je Zelle und Schritt vorberechnet (Kernel ruehr), nicht je Feld und Spur
  if (festAt(x0)) {
    var a = x; var b = x0;
    for (var n = 0; n < 6; n++) { let m = 0.5 * (a + b); if (festAt(m)) { b = m; } else { a = m; } }
    x0 = a;
  }
  return x0;
}
// monoton kubisch nur für Stoffe und θ: FE01 §1.2 „especially effective when moving densities and temperatures“;
// auf der Geschwindigkeit gemessen instabil (NaN nach ~550 Schritten, werkzeug/nan.py), FE01s Bedingung ist nur notwendig.
fn interp(x: vec3f) -> TYP {
  if (STOFF && an(KUBISCH)) { return sq_kub(x); }
  return sq(x);
}

@compute @workgroup_size(4, 4, 4)
fn vor(@builtin(global_invocation_id) id: vec3u) {
  if (!gueltig(id)) { return; }
  let x = ort(id);
  var r = interp(spur(x, 1.0));
  if (STOFF) { r = max(r, TYP(0.0)); }
  QH[ix(id)] = r;
}

@compute @workgroup_size(4, 4, 4)
fn rueck(@builtin(global_invocation_id) id: vec3u) {
  if (!gueltig(id)) { return; }
  let i = ix(id); let x = ort(id);
  var r = QH[i];
  if (an(MACCORMACK)) {
    // SE08 §7: nahe Wänden erster Ordnung – Rückverfolgung könnte festes Gebiet berühren
    let reich = length(geschw(x)) * P.zt.y + P.zt.x;
    var nahWand = false;
    let o = array<vec3f, 6>(vec3f(1,0,0), vec3f(-1,0,0), vec3f(0,1,0), vec3f(0,-1,0), vec3f(0,0,1), vec3f(0,0,-1));
    let gr = vec3f(f32(P.n.x), f32(P.n.y), f32(P.n.z)) * P.zt.x;
    for (var n = 0; n < 6; n++) {
      let y = x + o[n] * reich;
      if (festAt(y) || any(y < vec3f(0.0)) || any(y > gr)) { nahWand = true; }   // Gitterrand zählt als Wand
    }
    if (!nahWand) {
      let x0 = spur(x, 1.0);
      let xr = spur(x, -1.0);                     // Aᴿ: Vorwärtsspur = Rückwärtsgleichung (SE08 §1)
      let hatN = sqh(xr);                          // φ̂ⁿ = Aᴿ(φ̂ⁿ⁺¹)
      let neu = QH[i] + 0.5 * (Q0[i] - hatN);      // SE08: φⁿ⁺¹ = φ̂ⁿ⁺¹ + ½(φⁿ − φ̂ⁿ)
      let mm = sq_mm(x0);                          // SE08 §4: Grenzen aus dem ersten Schritt
      let raus = any(neu < mm[0]) || any(neu > mm[1]);
      r = select(neu, QH[i], raus);                // Rückfall auf 1. Ordnung (SE08 §4 „we prefer the reversion approach“)
    }
  }
  if (STOFF) { r = max(r, TYP(0.0)); }
  if (DISS) { r = r / (1.0 + P.zt.y * P.wa.w); }                     // Dissipation ST99 §3.2 Dissipate (a = 0: aus)
  QN[i] = r;
}
// RUEHR_KERNEL
