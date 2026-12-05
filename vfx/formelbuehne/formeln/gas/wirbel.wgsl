//#import "gitter.wgsl"
// WIRBELVERSTÄRKUNG – Vorticity Confinement (Fedkiw, Stam, Jensen 2001, Gl. 9–11; nach Steinhoff 1994):
//   ω = ∇ × u                       Wirbelstärke (wie schnell und um welche Achse es dreht)
//   N = ∇|ω| / |∇|ω||               zeigt zur Wirbelmitte
//   f = ε · h · ( N × ω )           schiebt Energie zurück in die kleinen Wirbel
// Warum: Semi-Lagrange glättet bei jedem Schritt. Diese Kraft gibt genau das zurück, was das Gitter „verschmiert“ hat.
// Weil h drinsteht, wirkt sie nur auf Zellgröße – wird das Gitter feiner, ändert sich das Bild kaum.

fn uBei(uTex: texture_3d<f32>, c: vec3i) -> vec3f { return textureLoad(uTex, klemme(c), 0).xyz; }

fn rotation(uTex: texture_3d<f32>, c: vec3i) -> vec3f {
  let dx = uBei(uTex, c + vec3i(1, 0, 0)) - uBei(uTex, c - vec3i(1, 0, 0));
  let dy = uBei(uTex, c + vec3i(0, 1, 0)) - uBei(uTex, c - vec3i(0, 1, 0));
  let dz = uBei(uTex, c + vec3i(0, 0, 1)) - uBei(uTex, c - vec3i(0, 0, 1));
  return vec3f(dy.z - dz.y, dz.x - dx.z, dx.y - dy.x) / (2.0 * W.gitter.y);
}

fn betragBei(wTex: texture_3d<f32>, c: vec3i) -> f32 { return length(textureLoad(wTex, klemme(c), 0).xyz); }

fn kraftWirbel(wTex: texture_3d<f32>, c: vec3i) -> vec3f {
  let w = textureLoad(wTex, c, 0).xyz;
  let eta = vec3f(
    betragBei(wTex, c + vec3i(1, 0, 0)) - betragBei(wTex, c - vec3i(1, 0, 0)),
    betragBei(wTex, c + vec3i(0, 1, 0)) - betragBei(wTex, c - vec3i(0, 1, 0)),
    betragBei(wTex, c + vec3i(0, 0, 1)) - betragBei(wTex, c - vec3i(0, 0, 1)));
  let N = eta / max(length(eta), 1e-6);
  return R.wirbel.eps * W.gitter.y * cross(N, w);
}
