// Gitter-Gradientenrauschen, eigene Fassung nach dem Verfahren von Perlin (SIGGRAPH 1985, Verbesserung 2002: Quintic-Überblendung 6t^5-15t^4+10t^3).
// Pro Gitterecke ein Gradient aus dem Ganzzahl-Hash `streu_*` (COMMON, wie lib/kern/streu.wgsl), Wert = Überblendung der acht Ecken-Skalarprodukte,
// der Gradient wird analytisch mitgeführt. Skalierung 1.5: Wertebereich gemessen etwa -1 bis 1 (Standardabweichung 0.29, Maximum 0.98).
// fBm = Summe der Oktaven mit Halbierung der Amplitude (Mandelbrot 1982; Musgrave, Texturing & Modeling, 1994).
export const NOISE = /* wgsl */`
// Gradient einer Gitterecke: drei 10-Bit-Werte aus dem Hash, auf Länge 1 gebracht (Richtung gleichverteilt genug, kein Tabellenzugriff)
fn gradEcke(z: vec3f) -> vec3f {
  let h = streu_zelle(z);
  let v = vec3f(f32(h & 1023u), f32((h >> 10u) & 1023u), f32((h >> 20u) & 1023u)) * (2.0 / 1023.0) - 1.0;
  return v * inverseSqrt(dot(v, v) + 1e-6);
}
// Rückgabe: (Wert, Gradient nach p)
fn rauschG(p: vec3f) -> vec4f {
  let ip = floor(p);
  let f = p - ip;
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let du = 30.0 * f * f * (f - 1.0) * (f - 1.0);
  var wert = 0.0;
  var grad = vec3f(0.0);
  for (var k = 0; k < 8; k++) {
    let o = vec3f(f32(k & 1), f32((k >> 1) & 1), f32((k >> 2) & 1));
    let g = gradEcke(ip + o);
    let a = dot(g, f - o);
    let wv = mix(1.0 - u, u, o);
    let dw = (2.0 * o - 1.0) * du;
    let w = wv.x * wv.y * wv.z;
    let gw = vec3f(dw.x * wv.y * wv.z, wv.x * dw.y * wv.z, wv.x * wv.y * dw.z);
    wert += w * a;
    grad += w * g + a * gw;
  }
  return vec4f(wert, grad) * 1.5;
}
fn rausch(p: vec3f) -> f32 { return rauschG(p).x; }
fn fbmR(p0: vec3f, oct: i32) -> f32 {
  var n = 0.0;
  var a = 0.5;
  var p = p0;
  for (var i = 0; i < 12; i++) { if (i >= oct) { break; } n += a * rausch(p); p = p * 2.02 + vec3f(1.7, 9.2, 3.1); a *= 0.5; }
  return n;
}
`;
