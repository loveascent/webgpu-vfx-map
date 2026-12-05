// Feuerstrahl: Licht der Flamme auf Rauch und Körper. Zwei Schritte auf groben Gittern:
//   1. strahlung:  Die abgestrahlte Leistung (Kirchhoff, B(T) aus der Planck-Tabelle) wird in Blöcken von 16³ Zellen gemittelt und
//                  mit dem Blockvolumen multipliziert: P_j.
//   2. leuchten:   Für jede Lichtzelle (8³ Zellen) die Summe über alle Blöcke, Punktquellen mit Abstandsgesetz und Erweichung ε
//                  (E = Σ P_j / (4π (r² + ε²)); dazu der Flussvektor F = Σ L_j · d / (4π (r² + ε²)^{3/2}), der die Hauptrichtung des
//                  Lichts angibt: auf einer Fläche mit Normale n wirkt E · ½ (1 + |F|/E · n·F̂), die Hälfte rundum, der Rest gerichtet).
//   Ohne Verdeckung (kein Rauchschatten): das ist die Grenze dieses Verfahrens.
#include "../../lib/kern/raum.wgsl"
#include "../../lib/licht/planck_lesen.wgsl"
#include "feuerstrahl_gemeinsam.wgsl"
#include "feuerstrahl_optik.wgsl"

@group(0) @binding(1) var<uniform> V: Volumen;
@group(0) @binding(2) var skal: texture_3d<f32>;
@group(0) @binding(3) var lin: sampler;
@group(0) @binding(4) var planck: texture_1d<f32>;
@group(0) @binding(5) var leistung_aus: texture_storage_3d<rgba16float, write>;
@group(0) @binding(6) var leistung: texture_3d<f32>;
@group(0) @binding(7) var licht_aus: texture_storage_3d<rgba16float, write>;
@group(0) @binding(8) var fluss_aus: texture_storage_3d<rgba16float, write>;

const BLOCK: f32 = 16.0;     // Zellen je Leistungsblock
const LICHT: f32 = 8.0;      // Zellen je Lichtzelle

@compute @workgroup_size(4, 4, 4)
fn strahlung(@builtin(global_invocation_id) id: vec3u) {
  let nb = textureDimensions(leistung_aus);
  if (any(id >= nb)) { return; }
  let n = vec3f(V.n.xyz);
  var summe = vec3f(0.0);
  for (var k = 0u; k < 64u; k++) {
    let o = vec3f(f32(k & 3u), f32((k >> 2u) & 3u), f32(k >> 4u));
    let zelle = vec3f(id) * BLOCK + (o + 0.5) * (BLOCK / 4.0);
    let s = textureSampleLevel(skal, lin, zelle / n, 0.0);
    summe += ausstrahlung(s, planck_rgb(planck, s.g) * W.bild.y);
  }
  let h = V.mitte.w * BLOCK;
  textureStore(leistung_aus, vec3i(id), vec4f(summe / 64.0 * (h * h * h), 0.0));
}

@compute @workgroup_size(4, 4, 4)
fn leuchten(@builtin(global_invocation_id) id: vec3u) {
  let nl = textureDimensions(licht_aus);
  if (any(id >= nl)) { return; }
  let x = zelle_zu_welt(V, (vec3f(id) + 0.5) * LICHT);
  let nb = textureDimensions(leistung);
  let eps2 = pow(0.75 * BLOCK * V.mitte.w, 2.0);
  var E = vec3f(0.0);
  var F = vec3f(0.0);
  for (var z = 0u; z < nb.z; z++) {
    for (var y = 0u; y < nb.y; y++) {
      for (var xx = 0u; xx < nb.x; xx++) {
        let P = textureLoad(leistung, vec3u(xx, y, z), 0).rgb;
        let l = dot(P, vec3f(0.2126, 0.7152, 0.0722));
        if (l < 1e-3) { continue; }
        let d = zelle_zu_welt(V, (vec3f(f32(xx), f32(y), f32(z)) + 0.5) * BLOCK) - x;
        let r2 = dot(d, d) + eps2;
        let w = 0.0795775 / r2;                       // 1 / (4π r²)
        E += P * w;
        F += d * (l * w * inverseSqrt(r2));
      }
    }
  }
  textureStore(licht_aus, vec3i(id), vec4f(E, 0.0));
  textureStore(fluss_aus, vec3i(id), vec4f(F, 0.0));
}
