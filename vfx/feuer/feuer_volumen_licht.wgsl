// Durchlässigkeit zur Sonne für jede Zelle des Gasballs (halbe Auflösung): T_L(x) = exp(−∫ σ_t ds) entlang x + s·l.
// Angepasste Kopie von lib/licht/volumen_licht.wgsl: ohne festen Körper und Schattenkugel.
#include "../../lib/kern/raum.wgsl"
#include "../../lib/licht/volumen_bild_gemeinsam.wgsl"

@group(0) @binding(0) var<uniform> V: Volumen;
@group(0) @binding(1) var<uniform> B: VolumenBild;
@group(0) @binding(2) var skal: texture_3d<f32>;
@group(0) @binding(3) var lin: sampler;
@group(0) @binding(4) var licht_aus: texture_storage_3d<rgba16float, write>;

@compute @workgroup_size(4, 4, 4)
fn licht(@builtin(global_invocation_id) id: vec3u) {
  let nl = textureDimensions(licht_aus);
  if (any(id >= nl)) { return; }
  let n = vec3f(V.n.xyz);
  let zelle = (vec3f(id) + 0.5) / vec3f(nl) * n;
  let x = zelle_zu_welt(V, zelle);
  let l = B.sonne.xyz;
  let ab = quader_schnitt(V, x, l);
  let ds = 1.5 * V.mitte.w;
  var tau = 0.0;
  var t = 0.5 * ds;
  for (var k = 0; k < 256; k++) {
    if (t > ab.y) { break; }
    let u = welt_zu_zelle(V, x + t * l) / n;
    tau += sigma_t(B, textureSampleLevel(skal, lin, u, 0.0), u, n) * ds;
    t += ds;
  }
  textureStore(licht_aus, vec3i(id), vec4f(exp(-tau), 0.0, 0.0, 0.0));
}
