// quellen.wgsl – Schritt 1 (FORMELWERK P15): Quellen einspritzen.
// Quellgebiet als Einströmrand: dort Geschwindigkeit, Stoffe und θ auf die Quellwerte setzen
// (ST03 Extensions „fixed velocity on some parts of the boundary to simulate an inflow“; ST03 add_source).
// Kantenglättung über eine Zellbreite, damit der Rand nicht treppig einströmt.
@group(0) @binding(1) var<storage, read_write> U: array<f32>;
@group(0) @binding(2) var<storage, read_write> V: array<f32>;
@group(0) @binding(3) var<storage, read_write> W: array<f32>;
@group(0) @binding(4) var<storage, read_write> S: array<vec4f>;
@group(0) @binding(5) var<storage, read_write> TH: array<f32>;

// Gewicht 0..1, wie stark Punkt x im Quellgebiet q liegt.
fn gewicht(q: Quelle, x: vec3f) -> f32 {
  let r = q.a.w; let d = x - q.a.xyz; let hh = P.zt.x;
  if (q.d.y < 0.5) { return clamp((r - length(d)) / hh + 0.5, 0.0, 1.0); }
  var ax = vec3f(0.0, 1.0, 0.0);
  if (length(q.b.xyz) > 1e-6) { ax = normalize(q.b.xyz); }
  let a = dot(d, ax); let rad = length(d - a * ax);
  return clamp((r - rad) / hh + 0.5, 0.0, 1.0) * clamp((q.d.z - abs(a)) / hh + 0.5, 0.0, 1.0);
}

@compute @workgroup_size(4, 4, 4)
fn quellen(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; let j = id.y; let k = id.z; let hh = P.zt.x;
  for (var n = 0u; n < P.rand.z; n++) {
    let q = P.q[n];
    if (q.b.w < 0.5) { continue; }
    let stroemung = q.b.w < 1.5;                                          // 2 = Zündflamme: nur Stoffe/θ
    // u-Fläche (i h, (j+½)h, (k+½)h)
    if (i <= P.n.x && j < P.n.y && k < P.n.z) {
      let w = gewicht(q, vec3f(f32(i), f32(j) + 0.5, f32(k) + 0.5) * hh);
      if (w > 0.0 && stroemung) { let id2 = iU(i, j, k); U[id2] = mix(U[id2], q.b.x, w); }
    }
    if (i < P.n.x && j <= P.n.y && k < P.n.z) {
      let w = gewicht(q, vec3f(f32(i) + 0.5, f32(j), f32(k) + 0.5) * hh);
      if (w > 0.0 && stroemung) { let id2 = iV(i, j, k); V[id2] = mix(V[id2], q.b.y, w); }
    }
    if (i < P.n.x && j < P.n.y && k <= P.n.z) {
      let w = gewicht(q, vec3f(f32(i) + 0.5, f32(j) + 0.5, f32(k)) * hh);
      if (w > 0.0 && stroemung) { let id2 = iW(i, j, k); W[id2] = mix(W[id2], q.b.z, w); }
    }
    if (i < P.n.x && j < P.n.y && k < P.n.z) {
      let w = gewicht(q, mitte(i, j, k));
      if (w > 0.0) {
        let c = iC(i, j, k);
        if (any(q.c > vec4f(0.0)) || stroemung) { S[c] = mix(S[c], q.c, w); }
        if (q.d.x > 0.0) { TH[c] = mix(TH[c], q.d.x / exner(hoehe(mitte(i, j, k))), w); }   // θ = T/Π (HB03 Gl. 3)
      }
    }
  }
}
