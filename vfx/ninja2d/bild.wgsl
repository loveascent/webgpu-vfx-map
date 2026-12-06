// Ninja-Kern 2D, Darstellung: das Höhenfeld der Simulation wird als 3D-Fläche gezeichnet (Strahlverfolgung durch ein Höhenfeld, 2,5D).
//   boden: Sand/Schnee/Matsche mit Spuren und Bachwasser (Fließrauschen aus der Strömung, Schaum, Fresnel, Sonnenglanz)
//   feuer: Kamerafläche (Zylinder-Billboard): Temperatur → Planck-Farbe, Dichte → Rauch, Fließrauschen für Feindetail über der Gitterauflösung
// Ausgabe: lineares HDR, vormultipliziert.
#include "../../lib/kern/kamera.wgsl"
#include "rausch.wgsl"
#include "../../lib/licht/planck_lesen.wgsl"

struct Rb {
  a: vec4f,   // Mitte xyz, Kantenlänge L (m)
  b: vec4f,   // Sonnenrichtung xyz, Sonnenstärke
  c: vec4f,   // Modus, Material, Zeit, größte Höhe (m)
  d: vec4f,   // Trübung, Schaum, Fließrauschen, Himmelshelligkeit
  e: vec4f,   // Planck-Maßstab, Rauchdichte, Feindetail, Wassertiefe bei Dichte 1 (m)
}
@group(0) @binding(0) var<uniform> C: Kamera;
@group(0) @binding(1) var<uniform> R: Rb;
@group(0) @binding(2) var lin: sampler;
@group(0) @binding(3) var hf: texture_2d<f32>;
@group(0) @binding(4) var velT: texture_2d<f32>;
@group(0) @binding(5) var densT: texture_2d<f32>;
@group(0) @binding(6) var planck: texture_1d<f32>;

fn himmel(d: vec3f) -> vec3f {
  let t = clamp(d.y, 0.0, 1.0);
  return mix(vec3f(0.62, 0.72, 0.88), vec3f(0.20, 0.40, 0.82), sqrt(t)) * R.d.w;
}
fn hohe(uv: vec2f) -> vec2f { let s = textureSampleLevel(hf, lin, uv, 0.0); return vec2f(s.r, s.r + s.g); }   // Boden, Oberfläche

fn albedo(mat: i32, q: vec2f) -> vec3f {
  let n = rs_fbm(q * 22.0);
  if (mat == 1) { return vec3f(0.86, 0.89, 0.94) * (0.93 + 0.1 * n); }
  if (mat == 2) { return vec3f(0.20, 0.145, 0.10) * (0.8 + 0.4 * n); }
  return vec3f(0.60, 0.48, 0.33) * (0.82 + 0.34 * n);
}

@fragment fn boden(i: VollbildAus) -> @location(0) vec4f {
  let ro = C.pos.xyz; let rd = blick(C, i.uv);
  let L = R.a.w; let y0 = R.a.y; let cz = R.a.xz;
  let lo = vec3f(cz.x - 0.5 * L, y0 - 0.15, cz.y - 0.5 * L); let hi = vec3f(cz.x + 0.5 * L, y0 + R.c.w, cz.y + 0.5 * L);
  let inv = 1.0 / select(rd, vec3f(1e-9), abs(rd) < vec3f(1e-9));
  let ta = (lo - ro) * inv; let tb = (hi - ro) * inv;
  let tn = max(max(min(ta.x, tb.x), min(ta.y, tb.y)), max(min(ta.z, tb.z), 0.0));
  let tf = min(min(max(ta.x, tb.x), max(ta.y, tb.y)), max(ta.z, tb.z));
  if (tf <= tn) { return vec4f(0.0); }
  let N = 112;
  let dt = (tf - tn) / f32(N);
  var t = tn; var hit = false; var tp = tn;
  for (var k = 0; k < N; k++) {
    let x = ro + rd * t; let uv = (x.xz - lo.xz) / L;
    if (x.y <= y0 + hohe(uv).y) { hit = true; break; }
    tp = t; t += dt;
  }
  if (!hit) { return vec4f(0.0); }
  var ta2 = tp; var tb2 = t;
  for (var k = 0; k < 6; k++) {                                              // Bisektion zwischen letztem Punkt über und erstem unter der Fläche
    let tm = 0.5 * (ta2 + tb2); let x = ro + rd * tm; let uv = (x.xz - lo.xz) / L;
    if (x.y <= y0 + hohe(uv).y) { tb2 = tm; } else { ta2 = tm; }
  }
  t = tb2;
  let x = ro + rd * t; let uv = clamp((x.xz - lo.xz) / L, vec2f(0.0), vec2f(1.0));
  let s = textureSampleLevel(hf, lin, uv, 0.0);
  let nz = 1.0 / 192.0; let e = nz * L * 2.0;
  let hx = hohe(uv + vec2f(nz, 0.0)).y - hohe(uv - vec2f(nz, 0.0)).y; let hz = hohe(uv + vec2f(0.0, nz)).y - hohe(uv - vec2f(0.0, nz)).y;
  var nrm = normalize(vec3f(-hx / e, 1.0, -hz / e));
  let sun = normalize(R.b.xyz);
  let wasser = s.g > 0.004;
  let mat = i32(R.c.y + 0.5);
  let q = uv * L;
  // Boden: Sonne mit weichem Schatten aus dem Höhenfeld, Himmelslicht, Dellen dunkler
  var gcol = albedo(mat, q);
  gcol = mix(gcol, vec3f(0.34, 0.33, 0.32) * (0.75 + 0.6 * rs_fbm(q * 40.0)), s.a);   // Felsen grau
  gcol *= 1.0 - clamp(s.b * 14.0, 0.0, 0.45);
  if (mat == 2) { gcol *= 0.8; }
  var licht = 1.0;
  for (var k = 1; k <= 12; k++) {
    let xs = x + sun * (0.035 * f32(k) * L * 0.25); let us = (xs.xz - lo.xz) / L;
    if (us.x < 0.0 || us.x > 1.0 || us.y < 0.0 || us.y > 1.0) { break; }
    let over = xs.y - (y0 + hohe(us).x);
    licht = min(licht, clamp(over * 22.0 + 0.35, 0.0, 1.0));
  }
  let ndl = max(dot(nrm, sun), 0.0);
  var col = gcol * (R.b.w * 2.6 * ndl * licht + himmel(nrm) * 0.55);
  if (wasser) {
    let v = textureSampleLevel(velT, lin, uv, 0.0).xy * L;                  // Strömung in m/s
    let sp = length(v);
    let fl = rs_fluss(q, v, R.c.z, 1.4, 9.0);
    let fl2 = rs_fluss(q + vec2f(0.013, 0.0), v, R.c.z, 1.4, 9.0);
    let fl3 = rs_fluss(q + vec2f(0.0, 0.013), v, R.c.z, 1.4, 9.0);
    let st = clamp(sp * 1.5, 0.0, 1.0) * R.d.z;
    nrm = normalize(nrm + vec3f(-(fl2 - fl), 0.0, -(fl3 - fl)) * 0.9 * st);   // kleine Wellen nur, wo es strömt
    let tiefe = s.g;
    let ab = exp(-tiefe * vec3f(16.0, 7.0, 4.5) * R.d.x);
    let koerper = vec3f(0.03, 0.10, 0.12) * (R.b.w * 1.2 + 0.5);
    var wc = gcol * (R.b.w * 2.2 * licht * max(dot(vec3f(0.0, 1.0, 0.0), sun), 0.0) + 0.6) * ab + koerper * (vec3f(1.0) - ab);
    let r = reflect(rd, nrm);
    let F = 0.02 + 0.98 * pow(1.0 - clamp(dot(nrm, -rd), 0.0, 1.0), 5.0);
    wc = mix(wc, himmel(r), clamp(F * 0.95, 0.0, 1.0));
    wc += vec3f(1.0, 0.95, 0.85) * pow(max(dot(r, sun), 0.0), 380.0) * R.b.w * 30.0;   // Sonnenglanz
    let schaum = smoothstep(0.35, 0.8, sp * 1.2 + (fl - 0.5) * 1.6 * R.d.y) * smoothstep(0.003, 0.02, tiefe) * R.d.y
               + (1.0 - smoothstep(0.004, 0.02, tiefe)) * smoothstep(0.45, 0.7, fl) * R.d.y * 0.8;   // Gischt in schneller Strömung, Saum am Ufer
    wc = mix(wc, vec3f(0.92, 0.95, 0.97) * (R.b.w * 1.6 * licht + 0.45), clamp(schaum, 0.0, 1.0));
    col = mix(col, wc, smoothstep(0.003, 0.012, tiefe));
  }
  // Rand der Fläche: weich auslaufen lassen, damit sie nicht wie ein Karton wirkt
  let rand = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
  let a = smoothstep(0.0, 0.05, rand);
  return vec4f(col * a, a);
}

@fragment fn feuer(i: VollbildAus) -> @location(0) vec4f {
  let ro = C.pos.xyz; let rd = blick(C, i.uv);
  var nrm = vec3f(-C.vor.x, 0.0, -C.vor.z);
  if (length(nrm) < 1e-3) { nrm = vec3f(0.0, 0.0, 1.0); }
  nrm = normalize(nrm);
  let rgt = normalize(cross(vec3f(0.0, 1.0, 0.0), nrm));
  let dn = dot(rd, nrm);
  if (abs(dn) < 1e-4) { return vec4f(0.0); }
  let t = dot(R.a.xyz - ro, nrm) / dn;
  if (t < 0.0) { return vec4f(0.0); }
  let loc = ro + rd * t - R.a.xyz; let W = R.a.w;
  let uv = vec2f(dot(loc, rgt) / W + 0.5, loc.y / W + 0.5);
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) { return vec4f(0.0); }
  let d = textureSampleLevel(densT, lin, uv, 0.0).xy;
  let v = textureSampleLevel(velT, lin, uv, 0.0).xy * W;
  let q = uv * W;
  let nz = rs_fluss(q, v, R.c.z, 0.9, 3.2);                                 // Feindetail, von der Strömung getragen (Ninja „Flow Detail Map“)
  let dd = d.x * (1.0 - R.e.z + R.e.z * 2.0 * nz);
  let tt = clamp(d.y * (1.0 - 0.5 * R.e.z + R.e.z * nz), 0.0, 1.0);
  let K = 290.0 + tt * 2600.0;
  let glut = planck_rgb(planck, K) * R.e.x * smoothstep(0.08, 0.5, tt);
  let rauch = vec3f(0.30, 0.29, 0.28) * (R.b.w * 1.4 + 0.35);
  let a = 1.0 - exp(-R.e.y * (dd + 0.9 * tt));
  let rand = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
  let af = a * smoothstep(0.0, 0.2, rand);
  let farbe = mix(rauch, vec3f(0.0), tt) + glut;
  return vec4f(farbe * af, af);
}
