// kraefte.wgsl – Schritte 5–7 (FORMELWERK P3, P4, P11): Dichte, Wirbelstärke, Kräfte → u*.
@group(0) @binding(1) var<storage, read_write> U: array<f32>;
@group(0) @binding(2) var<storage, read_write> V: array<f32>;
@group(0) @binding(3) var<storage, read_write> W: array<f32>;
@group(0) @binding(4) var<storage, read> S: array<vec4f>;
@group(0) @binding(5) var<storage, read> TH: array<f32>;
@group(0) @binding(6) var<storage, read_write> RHO: array<f32>;
@group(0) @binding(7) var<storage, read_write> OM: array<vec4f>;
@group(0) @binding(8) var<storage, read> FEST: array<f32>;

fn cl(i: vec3i) -> vec3u { return vec3u(clamp(i, vec3i(0), vec3i(i32(P.n.x), i32(P.n.y), i32(P.n.z)) - 1)); }
fn omb(i: vec3i) -> f32 { let c = cl(i); return OM[iC(c.x, c.y, c.z)].w; }   // |ω| in Zelle i
// Zellmittengeschwindigkeit ū = Mittel der beiden Flächen (FE01 Anhang A)
fn umitte(i: vec3i) -> vec3f {
  let c = cl(i);
  return 0.5 * vec3f(U[iU(c.x, c.y, c.z)] + U[iU(c.x + 1u, c.y, c.z)],
                     V[iV(c.x, c.y, c.z)] + V[iV(c.x, c.y + 1u, c.z)],
                     W[iW(c.x, c.y, c.z)] + W[iW(c.x, c.y, c.z + 1u)]);
}

// P3: ρ = ρ_amb(z) Φ(θ,z)(1 + Σ m_k s_k)
@compute @workgroup_size(4, 4, 4)
fn dichtePass(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= P.n.x || id.y >= P.n.y || id.z >= P.n.z) { return; }
  let c = iC(id.x, id.y, id.z);
  RHO[c] = dichte(TH[c], S[c], hoehe(mitte(id.x, id.y, id.z)));
}

// FE01 Anhang A: ω¹ = (w̄_{j+1} − w̄_{j−1} − v̄_{k+1} + v̄_{k−1})/2h usw.
@compute @workgroup_size(4, 4, 4)
fn wirbel(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= P.n.x || id.y >= P.n.y || id.z >= P.n.z) { return; }
  let q = vec3i(id); let h2 = 2.0 * P.zt.x;
  let xp = umitte(q + vec3i(1,0,0)); let xm = umitte(q - vec3i(1,0,0));
  let yp = umitte(q + vec3i(0,1,0)); let ym = umitte(q - vec3i(0,1,0));
  let zp = umitte(q + vec3i(0,0,1)); let zm = umitte(q - vec3i(0,0,1));
  let om = vec3f((yp.z - ym.z) - (zp.y - zm.y), (zp.x - zm.x) - (xp.z - xm.z), (xp.y - xm.y) - (yp.x - ym.x)) / h2;
  OM[iC(id.x, id.y, id.z)] = vec4f(om, length(om));
}

// Kraft je Zellmitte: Auftrieb (P4) + Confinement (P11). Fläche = Mittel der Nachbarzellen (FE01 Anhang A).
fn kraftZelle(i: vec3i) -> vec3f {
  let c = cl(i); let ci = iC(c.x, c.y, c.z);
  if (FEST[ci] > 0.0) { return vec3f(0.0); }
  let x = mitte(c.x, c.y, c.z);
  var f = auftrieb(RHO[ci], x);
  if (an(KONFINEMENT)) {
    // η = ∇|ω|, N = η/|η|, f = ε h (N × ω), εh = C·U_Szene (FE01 Gl. 9–11; NG02 §6 Werte; Ähnlichkeit FORMELWERK P11)
    let q = vec3i(c); let h2 = 2.0 * P.zt.x;
    let eta = vec3f(omb(q + vec3i(1,0,0)) - omb(q - vec3i(1,0,0)), omb(q + vec3i(0,1,0)) - omb(q - vec3i(0,1,0)),
                    omb(q + vec3i(0,0,1)) - omb(q - vec3i(0,0,1))) / h2;
    let le = length(eta);
    if (le > 1e-9) {
      let N = eta / le;
      // χ = Anteil heißer Produkte (P11): mischt NG02s ε für Brennstoff und für heiße Produkte
      let ta = thetaAmb(hoehe(x));
      let chi = clamp((TH[ci] - ta) / max(P.fe.y / exner(hoehe(x)) - ta, 1.0), 0.0, 1.0);
      let C = mix(P.ko.x, P.ko.y, chi);
      f += C * P.ko.z * cross(N, OM[ci].xyz);
    }
  }
  return f;
}

// u* = u + Δt f (ST99 §2.2 Schritt 1, FE01 Anhang A Mittelung auf die Fläche). Override KOMP: 0 = u, 1 = v, 2 = w.
override KOMP: u32 = 0u;
@compute @workgroup_size(4, 4, 4)
fn kraft(@builtin(global_invocation_id) id: vec3u) {
  let q = vec3i(id); let d = P.zt.y;
  if (KOMP == 0u) {
    if (id.x > P.n.x || id.y >= P.n.y || id.z >= P.n.z) { return; }
    let f = 0.5 * (kraftZelle(q - vec3i(1,0,0)).x + kraftZelle(q).x);
    U[iU(id.x, id.y, id.z)] += d * f;
  } else if (KOMP == 1u) {
    if (id.x >= P.n.x || id.y > P.n.y || id.z >= P.n.z) { return; }
    let f = 0.5 * (kraftZelle(q - vec3i(0,1,0)).y + kraftZelle(q).y);
    V[iV(id.x, id.y, id.z)] += d * f;
  } else {
    if (id.x >= P.n.x || id.y >= P.n.y || id.z > P.n.z) { return; }
    let f = 0.5 * (kraftZelle(q - vec3i(0,0,1)).z + kraftZelle(q).z);
    W[iW(id.x, id.y, id.z)] += d * f;
  }
}
