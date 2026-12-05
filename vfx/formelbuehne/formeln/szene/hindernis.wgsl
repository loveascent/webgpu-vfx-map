// HINDERNISSE als signierte Abstandsfunktion (SDF):  d(x) < 0 innen, d(x) > 0 außen, |∇d| ≈ 1
//   Boden:        d = x.y − y₀
//   Kugel:        d = |x − c| − r
//   Vulkankegel:  d ≈ 0,8 · ( x.y − y_Fuß − h(ϱ) ),   ϱ = waagrechter Abstand zur Achse
//                 h(ϱ) = H·(1 − ϱ/R_F) außen,  im Krater: h_Rand − t·(1 − (ϱ/r_K)²)
//   Szene = Vereinigung:  d = min(d_Boden, d_Kugel, d_Kegel)
// Dieselben Formeln stehen in hindernis-cpu.js (für den Laser-Zielstrahl auf der CPU).

fn sdfKegel(x: vec3f) -> f32 {
  let H = W.kegel.w;
  if (H <= 0.0) { return 1e9; }
  let rF = 1.7 * H; let rK = 0.16 * rF; let t = 0.22 * H;
  let rho = length(x.xz - W.kegel.xz);
  let rand = H * (1.0 - rK / rF);
  var h = max(H * (1.0 - rho / rF), 0.0);
  if (rho < rK) { h = rand - t * (1.0 - (rho / rK) * (rho / rK)); }
  return 0.8 * (x.y - W.kegel.y - h);
}

// x = Abstand, y = Art (0 Boden, 1 Kugel, 2 Kegel)
fn sdfArt(x: vec3f) -> vec2f {
  var r = vec2f(1e9, -1.0);
  if (W.boden.w > 0.5) { r = vec2f(x.y - W.boden.x, 0.0); }
  if (W.kugel.w > 0.0) { let d = length(x - W.kugel.xyz) - W.kugel.w; if (d < r.x) { r = vec2f(d, 1.0); } }
  let dk = sdfKegel(x); if (dk < r.x) { r = vec2f(dk, 2.0); }
  return r;
}

fn sdfSzene(x: vec3f) -> f32 { return sdfArt(x).x; }

fn sdfNormale(x: vec3f) -> vec3f {
  let e = 0.004;
  return normalize(vec3f(
    sdfSzene(x + vec3f(e, 0.0, 0.0)) - sdfSzene(x - vec3f(e, 0.0, 0.0)),
    sdfSzene(x + vec3f(0.0, e, 0.0)) - sdfSzene(x - vec3f(0.0, e, 0.0)),
    sdfSzene(x + vec3f(0.0, 0.0, e)) - sdfSzene(x - vec3f(0.0, 0.0, e))));
}
