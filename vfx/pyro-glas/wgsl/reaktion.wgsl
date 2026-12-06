// reaktion.wgsl – Schritt 4 (FORMELWERK P7, P8, P9): Verbrennung, Strahlungskühlung, Kondensation und daraus die Ausdehnung Θ.
// Liest den transportierten Zustand (S0, T0), schreibt den neuen (SN, TN) und Θ (AUS). Getrennte Puffer, weil |∇φ| die Nachbarn braucht.
@group(0) @binding(1) var<storage, read> S0: array<vec4f>;
@group(0) @binding(2) var<storage, read> T0: array<f32>;
@group(0) @binding(3) var<storage, read_write> SN: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> TN: array<f32>;
@group(0) @binding(5) var<storage, read_write> AUS: array<f32>;
@group(0) @binding(6) var<storage, read> FEST: array<f32>;
@group(0) @binding(7) var<storage, read> PR0: array<f32>;            // Produktanteil p (verbrauchter Sauerstoff), transportiert
@group(0) @binding(8) var<storage, read_write> PRN: array<f32>;
@group(0) @binding(9) var<storage, read> FL0: array<f32>;            // 1 = Zelle hat im letzten Schritt gebrannt (Flammenfläche mit T_max)
@group(0) @binding(10) var<storage, read_write> FLN: array<f32>;
fn fl(i: vec3i) -> f32 {
  let c = clamp(i, vec3i(0), vec3i(i32(P.n.x), i32(P.n.y), i32(P.n.z)) - 1);
  return FL0[iC(u32(c.x), u32(c.y), u32(c.z))];
}

fn sb(i: vec3i) -> f32 {
  let c = clamp(i, vec3i(0), vec3i(i32(P.n.x), i32(P.n.y), i32(P.n.z)) - 1);
  let b = S0[iC(u32(c.x), u32(c.y), u32(c.z))].x;
  return b / (1.0 + b);                                                   // Brennstoff-Massenanteil Y_F = s_B/(1+s_B)
}
fn tn(i: vec3i) -> f32 {
  let c = clamp(i, vec3i(0), vec3i(i32(P.n.x), i32(P.n.y), i32(P.n.z)) - 1);
  return T0[iC(u32(c.x), u32(c.y), u32(c.z))];
}

@compute @workgroup_size(4, 4, 4)
fn reaktion(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= P.n.x || id.y >= P.n.y || id.z >= P.n.z) { return; }
  let c = iC(id.x, id.y, id.z);
  var s = S0[c]; var th = T0[c];
  if (FEST[c] > 0.0) { SN[c] = s; TN[c] = th; AUS[c] = 0.0; PRN[c] = 0.0; FLN[c] = 0.0; return; }
  let x = mitte(id.x, id.y, id.z); let z = hoehe(x); let Pi = exner(z);
  let thAlt = th; let dtt = P.zt.y; let hh = P.zt.x;
  let Ta = Tamb(z);

  // ---- P8 Verbrennung (NG02 §3, Gl. 1; Abb. 5 vorgemischt/Diffusion) ----
  // Zündung: die Zelle oder ein Nachbar hat T ≥ T_Zünd. Mit dem Nachbarn wandert die Front je h/S eine Zelle weiter,
  // also mit Geschwindigkeit S relativ zum Gas – wie die Flammenfläche in NG02 §4.1 (w = u_f + S n).
  var T = th * Pi;
  let q0 = vec3i(id);
  let o6 = array<vec3i, 6>(vec3i(1,0,0), vec3i(-1,0,0), vec3i(0,1,0), vec3i(0,-1,0), vec3i(0,0,1), vec3i(0,0,-1));
  // Eine brennende Zelle enthält die dünne Flammenfläche, die nach NG02 §4.3 Gas mit T_max ausstößt – unabhängig vom Zellmittel.
  var flamme = FL0[c];
  for (var m = 0; m < 6; m++) { T = max(T, tn(q0 + o6[m]) * Pi); flamme = max(flamme, fl(q0 + o6[m])); }
  if (flamme > 0.5) { T = max(T, P.fe.y); }
  var brennt = 0.0;
  var pr = PR0[c];
  if (s.x > 1e-6 && T >= P.fe.x && P.fe.z > 0.0) {
    // Massenanteile: Brennstoff Y_F, übriges Gas 1 − Y_F, davon Anteil pr schon verbrannte Produkte (kein O₂ mehr).
    let YF = s.x / (1.0 + s.x);
    let luft = (1.0 - YF) * (1.0 - pr);                                   // noch sauerstoffhaltige Luft
    var r: f32;
    if (P.fe.w > 0.5) {
      r = P.fe.z / hh;                                                    // vorgemischt: Front durchläuft Zelle in h/S (NG02 Gl. 1)
    } else {
      let q = vec3i(id);
      let gphi = vec3f(sb(q + vec3i(1,0,0)) - sb(q - vec3i(1,0,0)), sb(q + vec3i(0,1,0)) - sb(q - vec3i(0,1,0)),
                       sb(q + vec3i(0,0,1)) - sb(q - vec3i(0,0,1))) / (2.0 * hh);
      r = P.fe.z * length(gphi) / max(YF, 1e-6);                          // Diffusionsflamme: S·|∇Y_F| je Brennstoffmenge (NG02 Gl. 1, Abb. 5)
    }
    // Umsatz begrenzt durch die Front (r) und durch den Sauerstoff: 1 kg Brennstoff braucht AFR kg Luft (Wikipedia „Air–fuel ratio“)
    let dYF = min(YF * min(r * dtt, 1.0), luft / P.fe2.z);
    let prod = dYF * (1.0 + P.fe2.z);                                      // entstandene Produktmasse (Brennstoff + verbrauchte Luft)
    let YFn = YF - dYF;
    pr = clamp((pr * (1.0 - YF) + prod) / max(1.0 - YFn, 1e-6), 0.0, 1.0);
    s.x = YFn / max(1.0 - YFn, 1e-6);
    s.y += P.fe2.x * dYF / max(1.0 - YFn, 1e-6);                          // Ruß-Ausbeute Y_s je kg Brennstoff (NISTIR 7013 Tab. 6)
    th += min(prod, 1.0) * (P.fe.y / Pi - th);                            // Produkte mit T_max (NG02 §4.3), Massenmischung bei gleichem c_p
    if (dYF > 1e-7) { brennt = 1.0; }
  }

  // ---- P8 Strahlungskühlung NG02 Gl. 17 am Produktgas: ∂T_p/∂t = −c_T ((T_p − T_air)/(T_max − T_air))⁴, Mittel ändert sich um p·ΔT_p ----
  let T2 = th * Pi;
  if (P.fe2.y > 0.0 && T2 > Ta) {
    let Tp = produktT(T2, pr, Ta);
    let gew = select(1.0, pr, pr >= 0.02);
    let q = (Tp - Ta) / max(P.fe.y - Ta, 1.0);
    let dT = gew * P.fe2.y * q * q * q * q * dtt;
    th = max(th - dT / Pi, Ta / Pi);
  }

  // ---- P9 Kondensation HB03 Gl. 6, 13, 14 – Gleichgewicht gleichzeitig gelöst ----
  // HB03 Gl. 13/14 explizit (Δ in einem Zug, Wärme danach) schwingt: Wärme hebt q_vs, im nächsten Schritt verdunstet alles wieder
  // (gemessen: θ < 100 K und NaN im Planeten). Gleichgewicht beider Gleichungen: q_v − Δ = q_vs(T + L/c_p·Δ, p), Δ = kondensierte Menge,
  // −q_c ≤ Δ ≤ q_v. Linke Seite minus rechte fällt monoton in Δ → Bisektion [A].
  if (P.wa.z > 0.5 && !an(FLUESSIG)) {
    let p = pAmb(z); let T0k = th * Pi; let Lc = P.wa.x / P.wa.y;
    let qvs = 380.16 / p * exp(17.67 * (T0k - 273.15) / (T0k - 273.15 + 243.5));
    if (s.z > qvs || s.w > 0.0) {
      var lo = -s.w; var hi = max(s.z, 0.0);
      for (var it = 0; it < 24; it++) {
        let m = 0.5 * (lo + hi); let Tm = T0k + Lc * m - 273.15;
        let f = (s.z - m) - 380.16 / p * exp(17.67 * Tm / (Tm + 243.5));
        if (f > 0.0) { lo = m; } else { hi = m; }
      }
      let D = 0.5 * (lo + hi);
      s.z -= D; s.w += D;                                                 // HB03 Gl. 13 mit ΔC = D
      th += Lc / Pi * D;                                                  // HB03 Gl. 14: θ += L/(c_p Π) ΔC
    }
  }

  // ---- P7 Ausdehnung Θ = (1/θ)(∂θ/∂t)_Quellen ----
  var aus = 0.0;
  if (an(AUSDEHNUNG) && !an(FLUESSIG)) { aus = (th - thAlt) / (thAlt * dtt); }
  SN[c] = max(s, vec4f(0.0)); TN[c] = th; AUS[c] = aus; PRN[c] = pr; FLN[c] = brennt;
}
