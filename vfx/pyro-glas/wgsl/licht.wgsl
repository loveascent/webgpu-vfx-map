// licht.wgsl – Schritt 9a (FORMELWERK P14): Lichtvolumen in halber Auflösung (HB03 §7.1 „light volume … one half the resolution“).
// Teiler P.rand.y: 1 = volle Auflösung (gemessen: halbe Auflösung erzeugt Streifen in optisch dichter Milch), 2 = halb.
// Je Zelle die Durchlässigkeit zur Sonne T_L = exp(−∫σ_t ds) (FE01 §5.1: T_vox = exp(−C_ext ρ h), Strahl multipliziert)
// und zum Zenit (Himmel; gleiches Verfahren, Richtung entgegen der Schwerkraft).
@group(0) @binding(1) var<storage, read> S: array<vec4f>;
@group(0) @binding(2) var<storage, read> FEST: array<f32>;
@group(0) @binding(3) var<storage, read_write> LS: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> LH: array<vec4f>;
@group(0) @binding(5) var<uniform> O: Optik;
@group(0) @binding(6) var<storage, read> TH: array<f32>;             // θ für die örtliche Dichte (P3) der Rußmenge je m³

fn gross() -> vec3f { return vec3f(f32(P.n.x), f32(P.n.y), f32(P.n.z)) * P.zt.x; }
fn festAt(x: vec3f) -> bool {
  let id = festBei(x);                                                // analytisch statt gerastert (keine Voxeltreppe)
  let t = u32(P.o[max(id, 1u) - 1u].b.w);
  return id > 0u && t != 7u && t != 3u;                              // Deckel (7) und Glastasse (3) sind lichtdurchlässig
}
// Weg bis zum Verlassen des Gitters (Quader-Schnitt)
fn austritt(x: vec3f, d: vec3f) -> f32 {
  let inv = 1.0 / select(d, vec3f(1e-9), abs(d) < vec3f(1e-9));
  let t1 = (vec3f(0.0) - x) * inv; let t2 = (gross() - x) * inv;
  let tm = max(t1, t2);
  return max(min(min(tm.x, tm.y), tm.z), 0.0);
}
fn marsch(x0: vec3f, d: vec3f) -> vec3f {
  let ds = P.zt.x; let L = austritt(x0, d);
  let n = min(u32(L / ds) + 1u, 768u);
  var tau = vec3f(0.0);
  for (var i = 0u; i < n; i++) {
    let x = x0 + d * (f32(i) + 0.5) * ds;
    if (festAt(x)) { return vec3f(30.0); }
    let s = sS(x);
    tau += sigmaT(s, O, select(1.0, 0.0, festBei(x) > 0u), dichteFaktor(s, sTH(x), x)) * ds;
    if (all(tau > vec3f(30.0))) { break; }
  }
  return tau;
}
fn lc() -> vec3u { return vec3u(max(P.n.x / P.rand.y, 1u), max(P.n.y / P.rand.y, 1u), max(P.n.z / P.rand.y, 1u)); }

@compute @workgroup_size(4, 4, 4)
fn sonne(@builtin(global_invocation_id) id: vec3u) {
  let l = lc();
  if (any(id >= l)) { return; }
  let x = (vec3f(id) + 0.5) * f32(P.rand.y) * P.zt.x;
  LS[iL(id.x, id.y, id.z)] = vec4f(exp(-marsch(x, normalize(O.sonne.xyz))), 1.0);
}

// Himmel: isotrope Leuchtdichte aus der oberen Halbkugel. Eine einzige Zenitrichtung wirft harte senkrechte Schattenstreifen
// (gemessen in dichter Milch, werkzeug/bilder/h_tee_ziel.png). Quadratur: Zenit + 6 Richtungen bei 30° Höhe, gleiche Gewichte
// (Volumenstreuung ist nicht kosinusgewichtet) [A].
@compute @workgroup_size(4, 4, 4)
fn himmel(@builtin(global_invocation_id) id: vec3u) {
  let l = lc();
  if (any(id >= l)) { return; }
  let x = (vec3f(id) + 0.5) * f32(P.rand.y) * P.zt.x;
  let hoch = -normalize(gvec(x));
  var t1 = normalize(cross(hoch, vec3f(0.0, 0.0, 1.0)));
  if (length(cross(hoch, vec3f(0.0, 0.0, 1.0))) < 0.1) { t1 = normalize(cross(hoch, vec3f(1.0, 0.0, 0.0))); }
  let t2 = cross(hoch, t1);
  var summe = exp(-marsch(x, hoch));
  for (var k = 0; k < 6; k++) {
    let a = f32(k) * 1.0471976;                                       // 60°-Schritte
    let d = normalize(0.5 * hoch + 0.8660254 * (cos(a) * t1 + sin(a) * t2));   // 30° über dem Horizont
    summe += exp(-marsch(x, d));
  }
  LH[iL(id.x, id.y, id.z)] = vec4f(summe / 7.0, 1.0);
}
