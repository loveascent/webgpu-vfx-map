// Feuerstrahl: Düse als Gasquelle für den Gaslöser (lib/physik/gas). Schreibt je Zelle
//   rand     Abstand zur nächsten festen Fläche in Zellen (Boden, Körper) und deren Temperatur
//   raten    Quellraten je Sekunde: Kondensat, Wärme [K/s], Brennstoffdampf, Ruß
//   kraft    Beschleunigung [Zellen/s²]
// Physik:
//   Impuls     Das Gas im Strahlkern wird mit der Rate k zur Strahlgeschwindigkeit u_s gezogen: a = k (u_s − u) (Relaxationsquelle).
//   Wärme      Im Kern strebt T zur Strahltemperatur; vor dem Brennbeginn ist sie niedriger (Brennstoff noch nicht gezündet).
//   Verbrennung  Brennstoffdampf reagiert, sobald T über die Zündtemperatur steigt: Rate ω = k_b · S(T − T_z) · b (Schaltfunktion statt
//              Arrhenius). Je Umsatz wird die Wärme Δh frei, aber nur bis zur adiabatischen Flammentemperatur; Ruß entsteht mit der
//              Ausbeute Y. Die Wärmefreisetzung dehnt das Gas aus (Divergenzterm im Druckschritt des Lösers).
//   Aufprall   Trifft der Strahl einen Körper, brennt es dort in einer Gauß-Zone weiter (Strahl-Stau).
//   Turbulenz  Wertrauschen als Kraftdichte, nur wo warmes oder beladenes Gas ist; der Druckschritt macht sie wieder divergenzfrei.
#include "../../lib/kern/raum.wgsl"
#include "feuerstrahl_gemeinsam.wgsl"

@group(0) @binding(1) var<uniform> V: Volumen;
@group(0) @binding(2) var skal: texture_3d<f32>;
@group(0) @binding(3) var vel: texture_3d<f32>;
@group(0) @binding(4) var raten_aus: texture_storage_3d<rgba32float, write>;
@group(0) @binding(5) var kraft_aus: texture_storage_3d<rgba32float, write>;
@group(0) @binding(6) var rand_aus: texture_storage_3d<rgba16float, write>;

// Wertrauschen: je Gitterpunkt ein Zufallswert aus einem Ganzzahl-Hash, dazwischen kubisch geglättet; Ergebnis in [-1, 1]
fn gitterwert(c: vec3i, kanal: u32) -> f32 {
  let k = bitcast<vec3u>(c);
  var h = k.x * 0x6b3a9d57u + k.y * 0x2f1c84e5u + k.z * 0x51e7b2c9u + kanal * 0x3c8f61abu;
  h = (h ^ (h >> 15u)) * 0x47a9e3b1u;
  h = (h ^ (h >> 13u)) * 0x7d2b5c93u;
  h ^= h >> 17u;
  return f32(h >> 8u) / 8388608.0 - 1.0;
}
fn wertrauschen(p: vec3f, kanal: u32) -> f32 {
  let fuss = floor(p); let i = vec3i(fuss); let f = p - fuss; let g = f * f * (3.0 - 2.0 * f);
  var summe = 0.0;
  for (var e = 0u; e < 8u; e++) {
    let ecke = vec3u(e & 1u, (e >> 1u) & 1u, e >> 2u);
    let w = mix(1.0 - g, g, vec3f(ecke));
    summe += w.x * w.y * w.z * gitterwert(i + vec3i(ecke), kanal);
  }
  return summe;
}

const ANSPRECHEN: f32 = 40.0;   // [1/s] Tempo, mit dem T im Kern zur Strahltemperatur gleitet

@compute @workgroup_size(4, 4, 4)
fn quelle(@builtin(global_invocation_id) id: vec3u) {
  if (any(id >= V.n.xyz)) { return; }
  let c = vec3i(id);
  let h = V.mitte.w;
  let p = zelle_zu_welt(V, vec3f(id) + 0.5);
  let s = textureLoad(skal, c, 0);
  let u = textureLoad(vel, c, 0).xyz * h;                 // Strömung in m/s

  // feste Flächen: die unterste Zellschicht ist der Boden, dazu die Körper
  let wand = min(p.y - h, abstand_szene(p)) / h;
  textureStore(rand_aus, c, vec4f(clamp(wand, -4.0, 64.0), 300.0, 0.0, 0.0));

  var raten = vec4f(0.0);
  var kraft = vec3f(0.0);

  // Strahlkern: nächster Punkt der Strecke Düse → Ziel, dazu Wabern und Zungen (Rauschen entlang des Strahls)
  let ab = W.richtung * W.reichweite;
  let t = clamp(dot(p - W.duese, ab) / dot(ab, ab), 0.0, 1.0);
  let qw = vec3f(t * 1.6, W.zeit * 0.4, 0.0);
  let wabern = vec3f(wertrauschen(qw, 1u), wertrauschen(qw, 2u), wertrauschen(qw, 3u)) * (0.65 * t);
  let achse = W.duese + ab * t + wabern;
  let zunge = 1.0 + 0.65 * wertrauschen(vec3f(t * 3.0 - W.zeit * 0.55, W.zeit * 0.12, 5.5), 4u);
  let radius = mix(W.strahl.x, W.strahl.y, t) * zunge;
  let kern = (1.0 - smoothstep(0.3 * radius, radius, length(p - achse))) * W.an;
  let puls = 0.8 + 0.8 * wertrauschen(vec3f(t * 2.4 - W.zeit * 0.4, 0.2, 7.5), 5u);
  let gezuendet = smoothstep(W.strahl.z - 0.08, W.strahl.z + 0.12, t);

  raten.b += W.chem.y * kern * gezuendet * puls;                                         // Brennstoffdampf: erst ab dem Brennbeginn
  raten.a += 2.0 * kern * (1.0 - gezuendet) * puls;                                      // davor führt der heiße Kern etwas Ruß (glüht nach Kirchhoff)
  raten.g += ANSPRECHEN * kern * (mix(0.8, 1.0, gezuendet) * W.chem.x - s.g);           // Wärme
  kraft += (W.richtung * W.tempo - u) * (kern * W.chem2.z);                              // Impuls

  // Aufprall: Gauß-Zone um den Treffpunkt auf dem Körper
  if (W.strahl.w > 0.0) {
    let d = p - W.treff;
    let boe = 0.5 + 0.5 * wertrauschen(p * 0.5 + vec3f(W.zeit * 0.25, 0.6, 0.1), 6u);
    let zone = exp(-dot(d, d) * 0.9) * W.an * (1.4 * boe) * W.strahl.w;
    raten.b += W.chem.y * 1.2 * zone;
    raten.g += ANSPRECHEN * zone * (W.chem.x - s.g);
  }

  // Verbrennung
  let omega = W.chem.w * smoothstep(W.chem.z, W.chem.z + 150.0, s.g);
  let umsatz = omega * s.b;
  let deckel = 1.0 - smoothstep(W.chem.x, W.chem.x + 300.0, s.g);
  raten.b -= umsatz;
  raten.g += W.chem2.x * umsatz * deckel;
  raten.a += W.chem2.y * umsatz;

  // Turbulenz
  let belegt = clamp(max((s.g - 305.0) / 450.0, 7.0 * (s.r + s.a)), 0.0, 1.0);
  if (belegt > 0.0 && W.chem2.w > 0.0) {
    let q = (p - vec3f(0.0, 1.6 * W.zeit, 0.0)) / 1.1;
    kraft += vec3f(wertrauschen(q, 21u), wertrauschen(q, 22u), wertrauschen(q, 23u)) * (W.chem2.w * belegt * (1.0 + 0.05 * length(u)));
  }

  textureStore(raten_aus, c, raten);
  textureStore(kraft_aus, c, vec4f(kraft / h, 0.0));
}
