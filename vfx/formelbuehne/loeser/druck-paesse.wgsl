//#import "kopf.wgsl"
//#import "../formeln/gas/druck.wgsl"
// Zwei Pässe der Druck-Projektion (der dritte, u ← u − ∇p, steht in projektion.wgsl).
//   divergenzPass:  3 = u, 4 = q (ẇ in .w), 5 = Maske, 6 = d
//   jacobiPass:     3 = p alt, 4 = d, 5 = Maske, 6 = p neu
@group(0) @binding(3) var a3: texture_3d<f32>;
@group(0) @binding(4) var a4: texture_3d<f32>;
@group(0) @binding(5) var maske: texture_3d<f32>;
@group(0) @binding(6) var zielR: texture_storage_3d<r32float, write>;

@compute @workgroup_size(4, 4, 4)
fn divergenzPass(@builtin(global_invocation_id) id: vec3u) {
  let c = vec3i(id);
  if (!imGitter(c)) { return; }
  let ausdehnung = R.verbrennung.e * textureLoad(a4, c, 0).w;
  textureStore(zielR, c, vec4f(divergenz(a3, c) - ausdehnung, 0.0, 0.0, 0.0));
}

@compute @workgroup_size(4, 4, 4)
fn jacobiPass(@builtin(global_invocation_id) id: vec3u) {
  let c = vec3i(id);
  if (!imGitter(c)) { return; }
  if (festBei(c)) { textureStore(zielR, c, vec4f(0.0)); return; }
  textureStore(zielR, c, vec4f(jacobi(a3, c, textureLoad(a4, c, 0).x), 0.0, 0.0, 0.0));
}
