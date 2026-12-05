//#import "kopf.wgsl"
//#import "../formeln/gas/gitter.wgsl"
//#import "../formeln/szene/hindernis.wgsl"
// Pass MASKE (einmal je Szene): SDF-Wert jeder Zellmitte → r32float.   Bindungen: 3 = Ziel
@group(0) @binding(3) var ziel: texture_storage_3d<r32float, write>;

@compute @workgroup_size(4, 4, 4)
fn maskePass(@builtin(global_invocation_id) id: vec3u) {
  let c = vec3i(id);
  if (!imGitter(c)) { return; }
  textureStore(ziel, c, vec4f(sdfSzene(zelleZuWelt(c)), 0.0, 0.0, 0.0));
}
