//#import "kopf.wgsl"
//#import "../formeln/gas/fest.wgsl"
//#import "../formeln/gas/auftrieb.wgsl"
//#import "../formeln/gas/wirbel.wgsl"
//#import "../formeln/gas/turbulenz.wgsl"
//#import "../formeln/gas/coriolis.wgsl"
//#import "../formeln/gas/quelle.wgsl"
//#import "../formeln/szene/strahl.wgsl"
// Pass KRÄFTE – u ← u + Δt·( f_Auftrieb + f_Wirbel + f_Turbulenz + f_Coriolis ) + Quellen-Strahlen
// Neue Kraft = neue Datei in formeln/gas/ + eine Zeile hier.
// Bindungen: 3 = u, 4 = q (ρ,θ,F,ẇ), 5 = ω, 6 = Maske, 7 = u neu
@group(0) @binding(3) var uFeld: texture_3d<f32>;
@group(0) @binding(4) var qFeld: texture_3d<f32>;
@group(0) @binding(5) var wFeld: texture_3d<f32>;
@group(0) @binding(6) var maske: texture_3d<f32>;
@group(0) @binding(7) var uNeu: texture_storage_3d<rgba16float, write>;

@compute @workgroup_size(4, 4, 4)
fn kraeftePass(@builtin(global_invocation_id) id: vec3u) {
  let c = vec3i(id);
  if (!imGitter(c)) { return; }
  if (festBei(c)) { textureStore(uNeu, c, vec4f(0.0)); return; }
  let x = zelleZuWelt(c);
  let dt = W.zeit.y;
  let q = textureLoad(qFeld, c, 0);
  var u = textureLoad(uFeld, c, 0).xyz;
  let oben = obenRichtung(x);
  let f = kraftAuftrieb(x, q.x, q.y)
        + kraftWirbel(wFeld, c)
        + kraftTurbulenz(x, q.x, q.y, oben)
        + kraftCoriolis(u);
  u += dt * f;
  u = quelleU(x, u, oben, dt);
  u = strahlQuelleU(x, u, dt);
  // CFL-Sicherung (formeln/ablauf.js): |u| ≤ C_max·h/Δt
  let uMax = R.ablauf.cMax * W.gitter.y / max(dt, 1e-4);
  u *= min(1.0, uMax / max(length(u), 1e-6));
  textureStore(uNeu, c, vec4f(u, 0.0));
}
