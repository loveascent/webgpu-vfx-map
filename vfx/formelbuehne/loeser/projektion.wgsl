//#import "kopf.wgsl"
//#import "../formeln/gas/druck.wgsl"
// Pass PROJEKTION – u ← u − ∇p  (jetzt quellenfrei bis auf die gewollte Ausdehnung).
// Bindungen: 3 = u, 4 = p, 5 = Maske, 6 = u neu
@group(0) @binding(3) var uFeld: texture_3d<f32>;
@group(0) @binding(4) var pFeld: texture_3d<f32>;
@group(0) @binding(5) var maske: texture_3d<f32>;
@group(0) @binding(6) var uNeu: texture_storage_3d<rgba16float, write>;

@compute @workgroup_size(4, 4, 4)
fn projektionPass(@builtin(global_invocation_id) id: vec3u) {
  let c = vec3i(id);
  if (!imGitter(c)) { return; }
  if (festBei(c)) { textureStore(uNeu, c, vec4f(0.0)); return; }
  let u = textureLoad(uFeld, c, 0).xyz - druckGradient(pFeld, c);
  textureStore(uNeu, c, vec4f(u, 0.0));
}
