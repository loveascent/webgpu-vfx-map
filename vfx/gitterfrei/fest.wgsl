// fest.wgsl – feste Körper der Rakete als geschlossene Formeln (keine Zellen): Startring (Kreisring-Quader), N Keilstreben, Raketenrumpf (Zylinder).
// Eindringende Teilchen werden auf die nächste Fläche gesetzt: SE05 §4 „project them back out of the object using an object level set“.
override NB: f32 = 8.0; override RI: f32 = 4.2; override RA: f32 = 6.3; override HY: f32 = 4.0; override HT: f32 = 1.2;
override K0: f32 = 2.6; override K1: f32 = 6.0; override KW: f32 = 1.25; override RR: f32 = 3.4; override HR: f32 = 6.5; override FEST: f32 = 1.0; override RL: f32 = 46.0;
// Abstand zur Keilstrebe (2D-Dreieck, Spitze zur Mitte, bis Höhe HY) – lokale Koordinaten: r längs, q quer
fn keil(x: vec3f, n: ptr<function, vec3f>) -> f32 {
  let r = length(x.xz); let w = 6.283185307 / NB; let th = atan2(x.z, x.x); let k = floor(th / w) + 0.5; let a = th - k * w;   // Strebenmitte zwischen zwei Armen
  let p = vec2f(r * cos(a), r * sin(a)); let L = normalize(vec2f(-KW, K1 - K0));
  let d1 = dot(vec2f(p.x - K0, abs(p.y)), L); let d2 = p.x - K1; let d3 = x.y - HY;
  let er = vec3f(cos(k * w), 0.0, sin(k * w)); let eq = vec3f(-sin(k * w), 0.0, cos(k * w));
  if (d1 >= d2 && d1 >= d3) { *n = er * L.x + eq * L.y * sign(p.y); return d1; }
  if (d2 >= d3) { *n = er; return d2; }
  *n = vec3f(0, 1, 0); return d3;
}
fn ring(x: vec3f, n: ptr<function, vec3f>) -> f32 {
  let r = length(x.xz); let er = vec3f(x.x, 0.0, x.z) / max(r, 1e-4); let d1 = RI - r; let d2 = r - RA; let d3 = HY - x.y; let d4 = x.y - (HY + HT);
  let m = max(max(d1, d2), max(d3, d4));
  if (m == d1) { *n = -er; } else if (m == d2) { *n = er; } else if (m == d3) { *n = vec3f(0, -1, 0); } else { *n = vec3f(0, 1, 0); }
  return m;
}
fn rumpf(x: vec3f, n: ptr<function, vec3f>) -> f32 {
  let r = length(x.xz); let er = vec3f(x.x, 0.0, x.z) / max(r, 1e-4); let d1 = r - RR; let d2 = HR - x.y;
  let d3 = x.y - HR - RL; if (d1 > d2 && d1 > d3) { *n = er; return d1; } if (d2 > d3) { *n = vec3f(0, -1, 0); return d2; } *n = vec3f(0, 1, 0); return d3;
}
fn raus(x0: vec3f) -> vec3f {
  var x = x0; if (FEST < 0.5) { return x; } var n = vec3f(0.0);
  let a = keil(x, &n); if (a < 0.05) { x += n * (0.05 - a); }
  let b = ring(x, &n); if (b < 0.05) { x += n * (0.05 - b); }
  if (x.y > HR + 0.3) { let c = rumpf(x, &n); if (c < 0.05 && abs(c - (length(x.xz) - RR)) < 1e-4) { x += n * (0.05 - c); } }
  x.y = max(x.y, 0.02); return x;
}
// ---------- „Stir“ ----------
fn hash3(n: u32) -> vec3f {   // Rechenfolge = pcg3d (Jarzynski & Olano, JCGT 9(3), 2020): fremde Vorlage
  var v = vec3u(n * 1664525u + 1013904223u, n * 22695477u + 1u, n * 69069u + 5u) * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> vec3u(16u); v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return vec3f(v) / 4294967295.0;
}
// P12 gitterfrei: v_sub = ∇×ψ mit ψ = Σ a_n cos(k_n·x) [BR07 Gl. 1; Zufalls-Fourier-Moden statt Perlin, weil Perlin ein Gitter ist]
// Amplitude nach Kolmogorov u_l = u_σ (l/σ)^{1/3} [FW P12], nur Skalen l ≤ σ
fn feinwirbel(x: vec3f, t: f32, us: f32, sg: f32) -> vec3f {
  var v = vec3f(0.0);
  for (var n = 0u; n < 24u; n++) {
    let h = hash3(n + 17u); let h2 = hash3(n + 211u);
    let l = sg * pow(2.0, 0.5 - f32(n % 6u) * 0.5);
    let ct = 2.0 * h.x - 1.0; let st = sqrt(1.0 - ct * ct); let k = vec3f(st * cos(6.2831853 * h.y), st * sin(6.2831853 * h.y), ct);
    let a = normalize(cross(k, h2 - vec3f(0.5)));
    let ul = us * pow(l / sg, 1.0 / 3.0) * 0.5;
    v += ul * a * sin(6.2831853 * (dot(k, x) / l + h.z + t * ul / l));
  }
  return v;
}
