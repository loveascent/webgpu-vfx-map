// Ninja-Kern: kleines Wertrauschen (eigene Ganzzahl-Streufunktion) und Fließrauschen.
// Fließrauschen = „Flow Detail Map“ aus dem Ninja-Handbuch (4.10): ein statisches Rauschen wird von der Simulationsgeschwindigkeit verschoben.
// Technik: zwei Ebenen mit um eine halbe Periode versetzter Phase, überblendet (Dreiecksgewicht), damit der Rücksprung nie sichtbar wird.
fn rs_hash(c: vec2i) -> f32 {
  var h = bitcast<u32>(c.x) * 0x2f1c84e5u + bitcast<u32>(c.y) * 0x6b3a9d57u;
  h = (h ^ (h >> 15u)) * 0x47a9e3b1u;
  h = (h ^ (h >> 13u)) * 0x7d2b5c93u;
  h ^= h >> 17u;
  return f32(h >> 8u) / 16777216.0;
}
fn rs_vn(p: vec2f) -> f32 {
  let i = floor(p); let f = p - i; let w = f * f * (3.0 - 2.0 * f); let c = vec2i(i);
  return mix(mix(rs_hash(c), rs_hash(c + vec2i(1, 0)), w.x), mix(rs_hash(c + vec2i(0, 1)), rs_hash(c + vec2i(1, 1)), w.x), w.y);
}
fn rs_fbm(p: vec2f) -> f32 { return 0.55 * rs_vn(p) + 0.3 * rs_vn(p * 2.07 + vec2f(5.2, 1.3)) + 0.15 * rs_vn(p * 4.3 + vec2f(1.7, 9.2)); }

// q: Ort in Metern, v: Strömung in m/s, t: Zeit in s, T: Periode der Ebenen (s)
fn rs_fluss(q: vec2f, v: vec2f, t: f32, T: f32, k: f32) -> f32 {
  let p0 = fract(t / T); let p1 = fract(t / T + 0.5);
  let w0 = 1.0 - abs(2.0 * p0 - 1.0);
  let n0 = rs_fbm((q - v * (p0 * T)) * k);
  let n1 = rs_fbm((q - v * (p1 * T)) * k + vec2f(17.3, 4.1));
  return mix(n1, n0, w0);
}
