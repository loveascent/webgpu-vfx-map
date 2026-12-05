// Feuerstrahl: Gasvolumen zeichnen (Flamme + Rauch), Strahlverfolgung durch das Gasgitter. Ausgabe (L, 1 − T), lineares HDR, vormultipliziert.
// Pro Schritt ds:  T *= e^(−σ_t ds);  L += T · Quelle · (1 − e^(−σ_t ds)) / σ_t   (analytisch über den Schritt, Hillaire 2015)
// Quelle = σ_s · E_Feuer + Umgebung   (Streuung des Flammenlichts am Rauch, isotrop)  +  Emission (Kirchhoff, Planck-Farbe B(T))
// Der Marsch endet an der Szenenfläche (Körper, Boden, Düse): Rauch hinter einem Körper wird nicht über ihn gemalt.
#include "../../lib/kern/kamera.wgsl"
#include "../../lib/kern/raum.wgsl"
#include "../../lib/licht/planck_lesen.wgsl"
#include "feuerstrahl_gemeinsam.wgsl"
#include "feuerstrahl_optik.wgsl"

@group(0) @binding(1) var<uniform> K: Kamera;
@group(0) @binding(2) var<uniform> V: Volumen;
@group(0) @binding(3) var skal: texture_3d<f32>;
@group(0) @binding(4) var licht: texture_3d<f32>;
@group(0) @binding(5) var lin: sampler;
@group(0) @binding(6) var planck: texture_1d<f32>;
@group(0) @binding(7) var szene_abstand: texture_2d<f32>;

// Fester Zufallsversatz je Pixel (0…1) gegen Ringe durch die Schrittweite; ohne Zeitanteil, damit nichts flimmert
fn pixel_versatz(px: vec2u) -> f32 {
  var h = (px.x * 0x5d2e9a4bu) ^ (px.y * 0x39c7f16du);
  h = (h ^ (h >> 16u)) * 0x6a4b8e27u;
  h ^= h >> 15u;
  return f32(h >> 8u) / 16777216.0;
}

// Ausblenden zu den offenen Flächen (Seiten, Decke); der Boden bleibt geschlossen
fn kantenmaske(u: vec3f, n: vec3f) -> f32 {
  let rand = max(n.x / 12.0, 1.0);
  let m = clamp(min(min(u.x, 1.0 - u.x) * n.x, min(min(u.z, 1.0 - u.z) * n.z, (1.0 - u.y) * n.y)) / rand, 0.0, 1.0);
  return m * m * (3.0 - 2.0 * m);
}

@fragment fn bild(i: VollbildAus) -> @location(0) vec4f {
  let ro = K.pos.xyz;
  let rd = blick(K, i.uv);
  let ab = quader_schnitt(V, ro, rd);
  // Szenenabstand: von den vier Szenenpixeln unter diesem Volumenpixel der nächste
  let sd = vec2i(textureDimensions(szene_abstand));
  let px = clamp(vec2i(i.uv * vec2f(sd)), vec2i(0), sd - 2);
  var z = textureLoad(szene_abstand, px, 0).r;
  z = min(z, textureLoad(szene_abstand, px + vec2i(1, 0), 0).r);
  z = min(z, textureLoad(szene_abstand, px + vec2i(0, 1), 0).r);
  z = min(z, textureLoad(szene_abstand, px + vec2i(1, 1), 0).r);
  let t0 = max(ab.x, 0.0);
  let t1 = min(ab.y, z);
  if (t1 <= t0) { return vec4f(0.0); }

  let n = vec3f(V.n.xyz);
  let ds = 0.8 * V.mitte.w;
  let schritte = min(i32((t1 - t0) / ds) + 1, 400);
  var t = t0 + ds * pixel_versatz(vec2u(i.pos.xy));
  var Tr = 1.0;
  var L = vec3f(0.0);
  let umgebung = vec3f(0.5, 0.6, 0.8) * (0.05 * W.bild2.x);
  for (var k = 0; k < schritte; k++) {
    if (t > t1 || Tr < 0.003) { break; }
    let u = welt_zu_zelle(V, ro + t * rd) / n;
    let m = kantenmaske(u, n);
    let s = textureSampleLevel(skal, lin, u, 0.0);
    let sk = sigma_kond(s) * m;
    let sr = sigma_russ(s) * m;
    let st = sk + sr;
    let em = W.bild.z * s.b * m;
    if (st > 1e-4 || em > 1e-4) {
      let alb = (sk * ALB_KOND + sr * ALB_RUSS) / max(st, 1e-6);
      let E = textureSampleLevel(licht, lin, u, 0.0).rgb;
      let BT = planck_rgb(planck, s.g) * W.bild.y;
      let quelle = st * alb * (E * W.bild.w + umgebung) + st * (vec3f(1.0) - alb) * BT + vec3f(em) * BT;
      let a = exp(-st * ds);
      L += Tr * select(quelle * ds, quelle * (1.0 - a) / max(st, 1e-4), st > 1e-4);
      Tr *= a;
    }
    t += ds;
  }
  return vec4f(L, 1.0 - Tr);
}
