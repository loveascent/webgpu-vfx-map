// licht.wgsl – GITTERFREI. Licht je Stoffteilchen: optische Tiefe als analytisches Linienintegral durch Gauß-Teilchen
// (P14, FE01 §5.1: T = exp(−∫σ_t ds); Gauß-Linienintegral: Condor u. a. 2024 „Don't Splat your Gaussians“).
struct Mk { x: vec4f, m: vec4f }
struct Li { n: vec4u, k: vec4f, kam: vec4f, li: array<vec4f, 64>, lf: array<vec4f, 64> }
// n: Verdecker, Start, Anzahl, Lichter · k: σ_t·M je Verdecker, s, g, Albedo · li: Richtung/Ort, Art (0 Richtung, 1 Punkt) · lf: Farbe (E bzw. I), Mindestabstand
@group(0) @binding(0) var<storage, read> L: Li;
@group(0) @binding(1) var<storage, read> V: array<vec4f>;      // Verdecker: Ort, s
@group(0) @binding(2) var<storage, read> M: array<Mk>;
@group(0) @binding(3) var<storage, read_write> R: array<vec4f>;
fn erf_(x: f32) -> f32 { let t = 1.0 / (1.0 + 0.47047 * abs(x)); let y = 1.0 - t * (0.3480242 + t * (-0.0958798 + t * 0.7478556)) * exp(-x * x); return select(-y, y, x >= 0.0); } // Abramowitz/Stegun 7.1.25
fn hg(c: f32, g: f32) -> f32 { return (1.0 - g * g) / (12.566371 * pow(max(1.0 + g * g - 2.0 * g * c, 1e-4), 1.5)); }   // NG02 Gl. 19
@compute @workgroup_size(64) fn licht(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= L.n.z) { return; } let i = id.x + L.n.y;
  let x = M[i].x.xyz; var tau: array<f32, 64>; let nl = L.n.w;
  var D: array<vec3f, 64>; var len: array<f32, 64>;
  for (var l = 0u; l < nl; l++) {
    if (L.li[l].w < 0.5) { D[l] = L.li[l].xyz; len[l] = 1e6; }
    else { let d = L.li[l].xyz - x; let q = length(d); D[l] = d / max(q, 1e-3); len[l] = q; }
    tau[l] = 0.0;
  }
  for (var j = 0u; j < L.n.x; j++) {
    let v = V[j]; let d = v.xyz - x; let s = v.w; let d2 = dot(d, d); let is = 1.0 / s; let r9 = 9.0 * s * s;
    let w0 = L.k.x * 0.1591549431 * is * is;                    // 1/(2π s²)
    for (var l = 0u; l < nl; l++) {
      let p = dot(d, D[l]); let q2 = d2 - p * p;
      if (q2 < r9 && p > -3.0 * s) {
        tau[l] += w0 * exp(-0.5 * q2 * is * is) * 0.5 * (erf_((len[l] - p) * is * 0.70710678) + erf_(p * is * 0.70710678));
      }
    }
  }
  var c = vec3f(0.0); let wo = normalize(L.kam.xyz - x);
  for (var l = 0u; l < nl; l++) {
    var E = L.lf[l].xyz; if (L.li[l].w > 0.5) { E = E / (len[l] * len[l] + L.lf[l].w * L.lf[l].w); }
    let cs = dot(-D[l], wo); var ai = 1.0; var bi = 1.0; var ci = 1.0; var ms = 0.0;
    for (var o = 0; o < 4; o++) { ms += bi * hg(cs, ci * L.k.z) * exp(-ai * tau[l]); ai *= 0.5; bi *= 0.5; ci *= 0.5; }   // WR13 Gl. 1–2
    c += E * ms;
  }
  R[i] = vec4f(c * L.k.w, tau[0]);
}
