//#import "kopf.wgsl"
//#import "../formeln/gas/fest.wgsl"
// Pass SCHATTEN – Lichtdurchlass zur Sonne je Zelle (Beer-Lambert entlang ŝ):
//   T_Sonne(x) = e^(−Σ σ_ρ·ρ(x + k·Δs·ŝ)·Δs)      trifft der Weg Fels/Boden → 0
// Einmal je Bild fürs ganze Gitter statt je Pixel und Schritt: das macht Selbstschatten bezahlbar (wie Niagaras Licht-Gitter).
// Bindungen: 3 = q (ρ in .x), 4 = Maske, 5 = Ziel (.x = T_Sonne)
@group(0) @binding(3) var qFeld: texture_3d<f32>;
@group(0) @binding(4) var maske: texture_3d<f32>;
@group(0) @binding(5) var ziel: texture_storage_3d<rgba16float, write>;

fn festAm(x: vec3f) -> bool {
  let c = vec3i(floor((x - W.boxMin.xyz) / W.gitter.y));
  return imGitter(c) && textureLoad(maske, c, 0).x < 0.0;
}

@compute @workgroup_size(4, 4, 4)
fn schattenPass(@builtin(global_invocation_id) id: vec3u) {
  let c = vec3i(id);
  if (!imGitter(c)) { return; }
  let s = normalize(W.sonne.xyz);
  let n = R.volumen.schatten;
  let ds = length(W.boxMax.xyz - W.boxMin.xyz) / n;
  var x = zelleZuWelt(c) + s * 0.5 * W.gitter.y;
  var tau = 0.0;
  for (var k = 0.0; k < n; k += 1.0) {
    x += s * ds;
    let uvw = weltZuUvw(x);
    if (any(uvw < vec3f(0.0)) || any(uvw > vec3f(1.0))) { break; }
    if (festAm(x)) { tau = 60.0; break; }
    tau += R.volumen.sigma * feldBei(qFeld, x).x * ds;
  }
  textureStore(ziel, c, vec4f(exp(-tau), 0.0, 0.0, 0.0));
}
