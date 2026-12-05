//#import "kopf.wgsl"
//#import "../formeln/gas/advektion.wgsl"
//#import "../formeln/gas/fest.wgsl"
//#import "../formeln/gas/verbrennung.wgsl"
//#import "../formeln/gas/abklingen.wgsl"
//#import "../formeln/gas/quelle.wgsl"
//#import "../formeln/szene/strahl.wgsl"
// Pass SKALARE – q = (ρ Rauch, θ Übertemperatur, F Brennstoff, ẇ Brennrate)
//   q ← Advektion → Verbrennung → Abklingen → Punktquelle → Strahlquelle
// Bindungen: 3 = q alt, 4 = u, 5 = Maske, 6 = q neu
@group(0) @binding(3) var qAlt: texture_3d<f32>;
@group(0) @binding(4) var uFeld: texture_3d<f32>;
@group(0) @binding(5) var maske: texture_3d<f32>;
@group(0) @binding(6) var qNeu: texture_storage_3d<rgba16float, write>;

@compute @workgroup_size(4, 4, 4)
fn skalarPass(@builtin(global_invocation_id) id: vec3u) {
  let c = vec3i(id);
  if (!imGitter(c)) { return; }
  if (festBei(c)) { textureStore(qNeu, c, vec4f(0.0)); return; }
  let x = zelleZuWelt(c);
  let dt = W.zeit.y;
  var q = advektiere(qAlt, uFeld, x, dt);
  q = verbrenne(q, dt);
  q = abklingenSkalar(q, dt);
  q = quelleSkalar(x, q, dt);
  q = strahlQuelleSkalar(x, q, dt);
  textureStore(qNeu, c, vec4f(max(q.xyz, vec3f(0.0)), q.w));
}
