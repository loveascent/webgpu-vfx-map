//#import "kopf.wgsl"
//#import "../formeln/gas/wirbel.wgsl"
// Pass ROTATION – ω = ∇×u für die Wirbelverstärkung.   Bindungen: 3 = u, 4 = ω
@group(0) @binding(3) var uFeld: texture_3d<f32>;
@group(0) @binding(4) var omega: texture_storage_3d<rgba16float, write>;

@compute @workgroup_size(4, 4, 4)
fn rotationPass(@builtin(global_invocation_id) id: vec3u) {
  let c = vec3i(id);
  if (!imGitter(c)) { return; }
  textureStore(omega, c, vec4f(rotation(uFeld, c), 0.0));
}
