// Gasball zeichnen (Feuer + Rauch): Strahlverfolgung durch das Gitter.
// Angepasste Kopie von lib/licht/volumen.wgsl: ohne Strahl und Szenentiefe, ein Ziel (L, 1 − T), lineares HDR, vormultipliziert.
// Pro Schritt ds:  T *= e^(−σ_t ds);  L += T · Quelle · (1 − e^(−σ_t ds)) / σ_t
// Quelle = σ_s · [Sonne · T_L · Mehrfachstreuung + Umgebung] + Emission
// Mehrfachstreuung: Oktaven nach Wrenninge, Kulla, Lundqvist (2013), „Oz: The Great and Volumetric“:
//   Σ_i aⁱ · p(cosθ, cⁱg) · T_L^(bⁱ),  a = b = c = 0.5
// Emission (Kirchhoff): σ_a · B(T) für Ruß/Staub/Kondensat, plus Dampf-Glühen σ_D · Dampf · B(T).
#include "../../lib/kern/kamera.wgsl"
#include "../../lib/kern/raum.wgsl"
#include "../../lib/licht/volumen_bild_gemeinsam.wgsl"
#include "../../lib/licht/planck_lesen.wgsl"

@group(0) @binding(0) var<uniform> C: Kamera;
@group(0) @binding(1) var<uniform> V: Volumen;
@group(0) @binding(2) var<uniform> B: VolumenBild;
@group(0) @binding(3) var skal: texture_3d<f32>;
@group(0) @binding(4) var licht: texture_3d<f32>;
@group(0) @binding(5) var lin: sampler;
@group(0) @binding(6) var planck: texture_1d<f32>;

// Fester Zufallsversatz je Pixel (0…1) gegen Ringe durch die Schrittweite; ohne Zeitanteil, damit nichts flimmert
fn pixel_versatz(px: vec2u) -> f32 {
  var h = (px.x * 0x5d2e9a4bu) ^ (px.y * 0x39c7f16du);
  h = (h ^ (h >> 16u)) * 0x6a4b8e27u;
  h ^= h >> 15u;
  return f32(h >> 8u) / 16777216.0;
}

@fragment fn bild(i: VollbildAus) -> @location(0) vec4f {
  let ro = C.pos.xyz;
  let rd = blick(C, i.uv);
  let ab = quader_schnitt(V, ro, rd);
  let t0 = max(ab.x, 0.0);
  let t1 = ab.y;
  if (t1 <= t0) { return vec4f(0.0); }

  let n = vec3f(V.n.xyz);
  let ds = 0.8 * V.mitte.w;
  let schritte = min(i32((t1 - t0) / ds) + 1, 400);
  var t = t0 + ds * pixel_versatz(vec2u(i.pos.xy));
  var Tr = 1.0;
  var L = vec3f(0.0);
  let cth = dot(rd, B.sonne.xyz);
  var ms = 0.0;
  for (var o = 0; o < 3; o++) {
    let f = pow(0.5, f32(o));
    ms += f * phase_hg(cth, B.emis.w * f);
  }

  for (var k = 0; k < schritte; k++) {
    if (t > t1 || Tr < 0.003) { break; }
    let x = ro + t * rd;
    let u = welt_zu_zelle(V, x) / n;
    let s = textureSampleLevel(skal, lin, u, 0.0);
    let m = rand_maske(B, u, n);
    let sk = B.kond.w * s.r * m;
    let ss = B.staub.w * s.a * m;
    let st = sk + ss;
    let emD = B.emis.x * s.b * m;
    if (st > 1e-4 || emD > 1e-4) {
      let alb = (sk * B.kond.rgb + ss * B.staub.rgb) / max(st, 1e-6);
      let TL = textureSampleLevel(licht, lin, u, 0.0).r;
      var tl = 0.0;
      for (var o = 0; o < 3; o++) { tl += pow(0.5, f32(o)) * pow(TL, pow(0.5, f32(o))); }
      let ein = vec3f(B.sonne.w * ms * tl / 1.75) + vec3f(B.rand.y);
      let BT = planck_rgb(planck, s.g) * B.emis.z;
      let absorb = st * (vec3f(1.0) - alb);
      let quelle = st * alb * ein + absorb * BT + emD * BT;
      let a = exp(-st * ds);
      // analytische Integration über den Schritt (Hillaire 2015, energieerhaltend)
      L += Tr * select(quelle * ds, quelle * (1.0 - a) / max(st, 1e-4), st > 1e-4);
      Tr *= a;
    }
    t += ds;
  }
  return vec4f(L, 1.0 - Tr);
}
