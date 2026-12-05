// Grundlagen: Würfelkugel-Abbildung (gleiche Seitenbasis wie logik/wuerfel.js), Hilfsfunktionen. Eigene Umsetzung: sechs Würfelseiten, winkeltreue Abbildung tan((2uv-1)·π/4).
export const COMMON = /* wgsl */`
const PI = 3.14159265359;
const QPI = 0.785398163397;
// Würfelseiten: Richtung = em + st.x·ex + st.y·ey, st = tan((2uv − 1)·π/4) (winkeltreu)
struct Basis { ex: vec3f, ey: vec3f, em: vec3f }
fn faceBasis(f: i32) -> Basis {
  switch f {
    case 0: { return Basis(vec3f(0.0, 0.0, -1.0), vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0)); }
    case 1: { return Basis(vec3f(0.0, 0.0, 1.0), vec3f(0.0, 1.0, 0.0), vec3f(-1.0, 0.0, 0.0)); }
    case 2: { return Basis(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 0.0, -1.0), vec3f(0.0, 1.0, 0.0)); }
    case 3: { return Basis(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 0.0, 1.0), vec3f(0.0, -1.0, 0.0)); }
    case 4: { return Basis(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 1.0, 0.0), vec3f(0.0, 0.0, 1.0)); }
    default: { return Basis(vec3f(-1.0, 0.0, 0.0), vec3f(0.0, 1.0, 0.0), vec3f(0.0, 0.0, -1.0)); }
  }
}
fn majorFace(d: vec3f) -> i32 {
  let a = abs(d);
  if (a.x >= a.y && a.x >= a.z) { return select(1, 0, d.x > 0.0); }
  if (a.y >= a.z) { return select(3, 2, d.y > 0.0); }
  return select(5, 4, d.z > 0.0);
}
fn faceDir(f: i32, uv: vec2f) -> vec3f {
  let B = faceBasis(f);
  let st = tan((uv * 2.0 - 1.0) * QPI);
  return normalize(B.em + st.x * B.ex + st.y * B.ey);
}
// Richtung -> Seite, uv, uv-Ableitungen im Bild (für saubere Mipmaps ohne Nahtlinien) und Jacobi-Zeilen
struct Face { f: i32, uv: vec2f, gx: vec2f, gy: vec2f, jx: vec3f, jy: vec3f }
fn toFace(d: vec3f, ddx: vec3f, ddy: vec3f) -> Face {
  var r: Face;
  r.f = majorFace(d);
  let B = faceBasis(r.f);
  let m = dot(d, B.em);
  let st = vec2f(dot(d, B.ex), dot(d, B.ey)) / m;
  let k = 0.5 / (QPI * (1.0 + st * st));
  r.uv = atan(st) / QPI * 0.5 + 0.5;
  r.jx = (B.ex - st.x * B.em) * (k.x / m);
  r.jy = (B.ey - st.y * B.em) * (k.y / m);
  r.gx = vec2f(dot(r.jx, ddx), dot(r.jy, ddx));
  r.gy = vec2f(dot(r.jx, ddy), dot(r.jy, ddy));
  return r;
}
// Texel-Mitten liegen exakt auf den Würfelkanten (keine Nähte)
fn faceUv(F: Face, n: f32) -> vec2f { return F.uv * ((n - 1.0) / n) + 0.5 / n; }
// Ganzzahl-Streufunktion (eigene Fassung, gleich wie lib/kern/streu.wgsl): Versatz, dreimal multiplizieren, dazwischen obere Bits nach unten falten
fn streu_u32(v: u32) -> u32 {
  var h = (v + 0x2f8d5b17u) * 0x7d2b9a4fu;
  h = (h ^ (h >> 15u)) * 0x4e91c6a3u;
  h = (h ^ (h >> 13u)) * 0xb36a8f2du;
  return h ^ (h >> 16u);
}
fn streu_3u(p: vec3u) -> u32 { return streu_u32(p.x + streu_u32(p.y + streu_u32(p.z))); }
fn streu_01(h: u32) -> f32 { return f32(h >> 8u) / 16777216.0; }
fn streu_zelle(z: vec3f) -> u32 { return streu_3u(bitcast<vec3u>(vec3i(round(z)))); }
// Zufall aus Gleitkomma-Eingaben: Hash über die Bitmuster (gleiche Eingabe, gleiches Ergebnis)
fn streu13(q: vec3f) -> f32 { return streu_01(streu_3u(bitcast<vec3u>(q))); }
fn streu33(q: vec3f) -> vec3f {
  let h = streu_3u(bitcast<vec3u>(q));
  return vec3f(streu_01(h), streu_01(streu_u32(h ^ 0x68e31da4u)), streu_01(streu_u32(h ^ 0xb5297a4du)));
}
fn rotY(p: vec3f, a: f32) -> vec3f { let c = cos(a); let s = sin(a); return vec3f(c * p.x + s * p.z, p.y, -s * p.x + c * p.z); }
fn sq(x: f32) -> f32 { return x * x; }
`;
