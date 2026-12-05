// Feuerstrahl: optische Eigenschaften des Gases (gebraucht von Lichtfeld und Volumenbild; setzt feuerstrahl_gemeinsam.wgsl voraus).
// Kanäle des Gasfeldes: r = Kondensat (Rauch), g = Temperatur [K], b = Brennstoffdampf, a = Ruß.
// Extinktion σ_t = σ·(Kondensat + Ruß); Streualbedo je Stoff; Kirchhoff: was absorbiert, strahlt bei T mit B(T) wieder aus
// (Chandrasekhar 1950, Strahlungstransport); Planck-Farbe B(T) kommt aus der Schwarzkörper-Tabelle (lib/licht).
const ALB_KOND = vec3f(0.75, 0.72, 0.68);
const ALB_RUSS = vec3f(0.30, 0.28, 0.26);

fn sigma_kond(s: vec4f) -> f32 { return W.bild.x * s.r; }
fn sigma_russ(s: vec4f) -> f32 { return W.bild.x * s.a; }
// Leistungsdichte je Meter: absorbierender Anteil mal B(T), dazu das Glühen des heißen Brennstoffdampfs
fn ausstrahlung(s: vec4f, BT: vec3f) -> vec3f {
  return (sigma_kond(s) * (vec3f(1.0) - ALB_KOND) + sigma_russ(s) * (vec3f(1.0) - ALB_RUSS) + vec3f(W.bild.z * s.b)) * BT;
}
