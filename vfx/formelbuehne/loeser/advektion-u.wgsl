//#import "kopf.wgsl"
//#import "../formeln/gas/advektion.wgsl"
//#import "../formeln/gas/fest.wgsl"
//#import "../formeln/gas/abklingen.wgsl"
// Pass ADVEKTION-U – die Strömung trägt sich selbst: (u·∇)u, danach Dämpfung.
// Bindungen: 3 = u alt, 4 = Maske, 5 = u neu
@group(0) @binding(3) var uAlt: texture_3d<f32>;
@group(0) @binding(4) var maske: texture_3d<f32>;
@group(0) @binding(5) var uNeu: texture_storage_3d<rgba16float, write>;

@compute @workgroup_size(4, 4, 4)
fn advektionUPass(@builtin(global_invocation_id) id: vec3u) {
  let c = vec3i(id);
  if (!imGitter(c)) { return; }
  if (festBei(c)) { textureStore(uNeu, c, vec4f(0.0)); return; }
  let x = zelleZuWelt(c);
  let u = abklingenU(advektiere(uAlt, uAlt, x, W.zeit.y).xyz, W.zeit.y);
  textureStore(uNeu, c, vec4f(u, 0.0));
}
