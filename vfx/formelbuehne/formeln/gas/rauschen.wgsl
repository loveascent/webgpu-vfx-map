// Gradientenrauschen 3D (Perlin-Art, eigene kompakte Fassung) – Baustein für Turbulenz und Oberflächen.
// n(p) = Σ_Ecken  w(f) · ( g_Ecke · (p − Ecke) ),   w = Quintik 6t⁵ − 15t⁴ + 10t³ (Perlin 2002)

// Zufallsvektor je Gitterecke: eigene Ganzzahl-Streufunktion (wie lib/kern/streu.wgsl), auf die Bitmuster der Eingabe angewandt.
fn hash_streu(v: u32) -> u32 {
  var h = (v + 0x2f8d5b17u) * 0x7d2b9a4fu;
  h = (h ^ (h >> 15u)) * 0x4e91c6a3u;
  h = (h ^ (h >> 13u)) * 0xb36a8f2du;
  return h ^ (h >> 16u);
}
fn hash3(p: vec3f) -> vec3f {
  let b = bitcast<vec3u>(p);
  let h = hash_streu(b.x + hash_streu(b.y + hash_streu(b.z)));
  let u = vec3f(f32(h >> 8u), f32(hash_streu(h + 1u) >> 8u), f32(hash_streu(h + 2u) >> 8u)) / 16777216.0;
  return u * 2.0 - 1.0;
}

fn rauschen(p: vec3f) -> f32 {
  let i = floor(p);
  let f = p - i;
  let w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  var n = 0.0;
  for (var e = 0u; e < 8u; e++) {
    let o = vec3f(f32(e & 1u), f32((e >> 1u) & 1u), f32((e >> 2u) & 1u));
    let g = normalize(hash3(i + o) + 1e-4);
    let gew = mix(1.0 - w, w, o);
    n += gew.x * gew.y * gew.z * dot(g, f - o);
  }
  return n;
}

// fBm: Σ 0,5ᵏ · n(2ᵏ·p) – mehrere Größenordnungen übereinander (wie echte Turbulenz)
fn fbm(p: vec3f, oktaven: i32) -> f32 {
  var s = 0.0; var a = 0.5; var q = p;
  for (var k = 0; k < oktaven; k++) { s += a * rauschen(q); q = q * 2.03 + 17.1; a *= 0.5; }
  return s;
}
