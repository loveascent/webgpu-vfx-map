// Feuerstrahl: gemeinsame Werte aller Shader (Uniform W, vier Körper als Abstandsfeld).
// Längen in Metern des Gaskastens (1 Quelleneinheit = 1 m, Kasten 24 x 12 x 12, Boden y = 0); die Karte skaliert das Bild beim Einblenden.
// Körper: art 0 aus, 1 Kugel (s.x = Radius), 2 Quader (s = halbe Kanten). Abstand vorzeichenbehaftet, < 0 = innen.
struct Koerper { c: vec3f, art: f32, s: vec3f, pad: f32 }
struct Werte {
  zeit: f32, dt: f32, an: f32, wahl: f32,
  duese: vec3f, reichweite: f32,
  richtung: vec3f, tempo: f32,          // Strahlgeschwindigkeit [m/s]
  strahl: vec4f,                        // Radius an der Düse, Radius am Ende, Brennbeginn (Anteil der Länge), Aufprallfeuer
  treff: vec3f, streuung: f32,          // Aufprallpunkt, Streubreite der Funken
  treffN: vec3f, funken: f32,           // Normale dort, Anteil der Funken
  chem: vec4f,                          // Flammentemperatur [K], Brennstoff [1/s], Zündtemperatur [K], Brennrate [1/s]
  chem2: vec4f,                         // Heizwert [K je Dampf], Rußausbeute, Impulsrate [1/s], Turbulenz [m/s²]
  bild: vec4f,                          // Deckkraft σ, Glühskala (Planck), Dampfglühen, Feuerlicht auf Rauch
  bild2: vec4f,                         // Umgebungslicht, Himmelslicht auf Körper, Feuerlicht auf Körper, -
  koerper: array<Koerper, 4>,
}
@group(0) @binding(0) var<uniform> W: Werte;

fn abstand_koerper(i: i32, p: vec3f) -> f32 {
  let o = W.koerper[i];
  if (o.art < 0.5) { return 1e5; }
  let q = p - o.c;
  if (o.art < 1.5) { return length(q) - o.s.x; }
  let d = abs(q) - o.s;
  return length(max(d, vec3f(0.0))) + min(max(d.x, max(d.y, d.z)), 0.0);
}
fn normale_koerper(i: i32, p: vec3f) -> vec3f {
  let o = W.koerper[i];
  let q = p - o.c;
  if (o.art < 1.5) { return q / max(length(q), 1e-4); }
  let d = abs(q) - o.s;
  if (max(d.x, max(d.y, d.z)) > 0.0) { return normalize(sign(q) * max(d, vec3f(0.0)) + vec3f(1e-6)); }
  if (d.x > d.y && d.x > d.z) { return vec3f(sign(q.x), 0.0, 0.0); }
  if (d.y > d.z) { return vec3f(0.0, sign(q.y), 0.0); }
  return vec3f(0.0, 0.0, sign(q.z));
}
fn abstand_szene(p: vec3f) -> f32 {
  var d = 1e5;
  for (var i = 0; i < 4; i++) { d = min(d, abstand_koerper(i, p)); }
  return d;
}
// xyz = Normale des nächsten Körpers, w = Abstand
fn naechster_koerper(p: vec3f) -> vec4f {
  var best = 1e5; var bi = -1;
  for (var i = 0; i < 4; i++) { let d = abstand_koerper(i, p); if (d < best) { best = d; bi = i; } }
  if (bi < 0) { return vec4f(0.0, 1.0, 0.0, 1e5); }
  return vec4f(normale_koerper(bi, p), best);
}
