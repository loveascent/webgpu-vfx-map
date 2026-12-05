// Feuerstrahl: Szene in Rasterform: Körper (Kugel, Quader), Düse, Funken, Feuerlicht auf dem Boden.
// Zwei Ziele: lineare HDR-Farbe und Abstand zur Kamera (der Marsch des Gasvolumens endet dort).
// Beleuchtung: nur das Licht der Flamme (Lichtfeld aus feuerstrahl_licht.wgsl) plus ein schwaches kühles Himmelslicht.
#include "../../lib/kern/raum.wgsl"
#include "../../lib/licht/planck_lesen.wgsl"
#include "feuerstrahl_gemeinsam.wgsl"

struct Cam { vp: mat4x4f, eye: vec4f }
@group(0) @binding(1) var<uniform> C: Cam;
@group(0) @binding(2) var<uniform> V: Volumen;
@group(0) @binding(3) var licht: texture_3d<f32>;
@group(0) @binding(4) var fluss: texture_3d<f32>;
@group(0) @binding(5) var lin: sampler;
@group(0) @binding(6) var<storage, read> sp: array<vec4f>;
@group(0) @binding(7) var<storage, read> spv: array<vec4f>;
@group(0) @binding(8) var planck: texture_1d<f32>;

struct FOut { @location(0) c: vec4f, @location(1) d: f32 }

// Licht der Flamme am Weltpunkt pw auf einer Fläche mit Normale N (außerhalb des Kastens fällt es mit dem Abstand ab)
fn feuerlicht(pw: vec3f, N: vec3f) -> vec3f {
  let halb = vec3f(V.ax.w, V.ay.w, V.az.w);
  let rel = pw - V.mitte.xyz;
  let innen = clamp(rel, -halb, halb);
  let ausser = length(rel - innen);
  let u = (innen + halb) / (2.0 * halb);
  let E = textureSampleLevel(licht, lin, u, 0.0).rgb;
  let F = textureSampleLevel(fluss, lin, u, 0.0).xyz;
  let l = max(dot(E, vec3f(0.2126, 0.7152, 0.0722)), 1e-5);
  let ani = clamp(length(F) / l, 0.0, 1.0);
  let richt = F / max(length(F), 1e-6);
  return E * (0.5 + 0.5 * ani * dot(N, richt)) / (1.0 + ausser * ausser * 0.05);
}
fn beleuchten(pw: vec3f, N: vec3f, albedo: vec3f) -> vec3f {
  let himmel = vec3f(0.5, 0.62, 1.0) * (0.14 + 0.1 * N.y) * W.bild2.y;
  return albedo * (feuerlicht(pw, N) * W.bild2.z + himmel);
}

// ---- Feuerlicht auf dem Kartenboden: nur additives Licht im Fußabdruck des Gaskastens, zum Rand ausgeblendet ----
struct VB { @builtin(position) pos: vec4f, @location(0) pw: vec3f }
@vertex fn vs_boden(@builtin(vertex_index) vi: u32) -> VB {
  var q = array<vec2f, 6>(vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0), vec2f(-1.0, -1.0), vec2f(1.0, 1.0), vec2f(-1.0, 1.0));
  let pw = vec3f(V.mitte.x + q[vi].x * V.ax.w, 0.0, V.mitte.z + q[vi].y * V.az.w);
  var o: VB;
  o.pos = C.vp * vec4f(pw, 1.0);
  o.pw = pw;
  return o;
}
@fragment fn fs_boden(in: VB) -> FOut {
  let rel = abs(in.pw - V.mitte.xyz) / vec3f(V.ax.w, 1.0, V.az.w);
  let rand = (1.0 - smoothstep(0.55, 1.0, rel.x)) * (1.0 - smoothstep(0.55, 1.0, rel.z));
  var o: FOut;
  o.c = vec4f(feuerlicht(in.pw, vec3f(0.0, 1.0, 0.0)) * (0.16 * W.bild2.z) * rand, 0.0);
  o.d = 0.0;
  return o;
}

// ---- Körper: Instanz i = Körper i; die Pipeline wählt per Konstante ART Kugel oder Quader ----
override ART: f32 = 1.0;
struct VK { @builtin(position) pos: vec4f, @location(0) pw: vec3f, @location(1) n: vec3f, @location(2) @interpolate(flat) ii: u32 }
@vertex fn vs_koerper(@location(0) p: vec3f, @location(1) n: vec3f, @builtin(instance_index) ii: u32) -> VK {
  let o = W.koerper[ii];
  var out: VK;
  out.n = n; out.ii = ii; out.pw = vec3f(0.0);
  if (abs(o.art - ART) > 0.5) { out.pos = vec4f(2.0, 2.0, 2.0, 1.0); return out; }
  let pw = o.c + p * select(vec3f(o.s.x), o.s, ART > 1.5);
  out.pw = pw;
  out.pos = C.vp * vec4f(pw, 1.0);
  return out;
}
fn farbe_koerper(i: u32) -> vec3f {
  var t = array<vec3f, 4>(vec3f(0.16, 0.17, 0.2), vec3f(0.3, 0.075, 0.05), vec3f(0.07, 0.22, 0.17), vec3f(0.2, 0.11, 0.28));
  return t[i];
}
@fragment fn fs_koerper(in: VK) -> FOut {
  let N = normalize(in.n);
  let facing = max(dot(N, normalize(C.eye.xyz - in.pw)), 0.0);
  var col = beleuchten(in.pw, N, farbe_koerper(in.ii));
  col += vec3f(1.0, 0.32, 0.05) * pow(1.0 - facing, 5.0) * 0.12;
  var o: FOut;
  o.c = vec4f(col, 1.0);
  o.d = length(in.pw - C.eye.xyz);
  return o;
}

// ---- Düse: Kegelstumpf, im Eckpunktprogramm aus Position und Richtung gebaut (Mantel, hintere Kappe, glühender Ausgang) ----
struct VD { @builtin(position) pos: vec4f, @location(0) pw: vec3f, @location(1) n: vec3f, @location(2) @interpolate(flat) vorn: f32 }
const SEG = 28u;
const LAENGE = 1.5;
@vertex fn vs_duese(@builtin(vertex_index) vi: u32) -> VD {
  let d = W.richtung;
  let up = select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(d.y) > 0.95);
  let a = normalize(cross(up, d));
  let b = cross(d, a);
  let spitze = W.duese;
  let hinten = W.duese - d * LAENGE;
  let mantel = SEG * 6u;
  let kappe = SEG * 3u;
  var pos3 = spitze;
  var nrm = d;
  var vorn = 0.0;
  if (vi < mantel) {
    let s = vi / 6u;
    let ecke = vi % 6u;
    var cs = array<u32, 6>(0u, 1u, 1u, 0u, 1u, 0u);
    var ts = array<f32, 6>(0.0, 0.0, 1.0, 0.0, 1.0, 1.0);
    let ang = f32(s + cs[ecke]) / f32(SEG) * 6.2831853;
    let t = ts[ecke];
    let radial = cos(ang) * a + sin(ang) * b;
    pos3 = mix(hinten, spitze, t) + radial * mix(0.42, 0.25, t);
    nrm = normalize(radial + d * 0.17);
  } else {
    let k = vi - mantel;
    let vorne = k >= kappe;
    let kk = select(k, k - kappe, vorne);
    let s = kk / 3u;
    let ecke = kk % 3u;
    let t = select(0.0, 1.0, vorne);
    let ang = f32(select(s, s + 1u, ecke == 2u)) / f32(SEG) * 6.2831853;
    let radial = cos(ang) * a + sin(ang) * b;
    let mitte = mix(hinten, spitze, t);
    pos3 = select(mitte + radial * mix(0.42, 0.25, t), mitte, ecke == 0u);
    nrm = select(-d, d, vorne);
    vorn = select(0.0, 1.0, vorne);
  }
  var o: VD;
  o.pos = C.vp * vec4f(pos3, 1.0);
  o.pw = pos3; o.n = nrm; o.vorn = vorn;
  return o;
}
@fragment fn fs_duese(in: VD) -> FOut {
  let N = normalize(in.n);
  let facing = max(dot(N, normalize(C.eye.xyz - in.pw)), 0.0);
  var col = beleuchten(in.pw, N, vec3f(0.07, 0.07, 0.08)) + vec3f(0.07, 0.07, 0.08) * vec3f(0.5, 0.62, 1.0) * 0.1;
  col += vec3f(1.0, 0.32, 0.05) * pow(1.0 - facing, 5.0) * 0.12;
  // Der Ausgang glüht mit der Flammentemperatur (Planck)
  col = mix(col, planck_rgb(planck, 0.75 * W.chem.x) * W.bild.y * W.an + vec3f(0.01), in.vorn * 0.9);
  var o: FOut;
  o.c = vec4f(col, 1.0);
  o.d = length(in.pw - C.eye.xyz);
  return o;
}

// ---- Funken: Strich entlang der Bewegung, Farbe nach der Restlebenszeit (Temperatur) ----
struct VF { @builtin(position) pos: vec4f, @location(0) heiss: f32 }
@vertex fn vs_funken(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VF {
  var q = array<vec2f, 6>(vec2f(-0.5, -0.5), vec2f(0.5, -0.5), vec2f(0.5, 0.5), vec2f(-0.5, -0.5), vec2f(0.5, 0.5), vec2f(-0.5, 0.5));
  let g = q[vi];
  let P = sp[ii]; let v = spv[ii];
  var o: VF;
  o.heiss = clamp(P.w / 1.2, 0.0, 1.0);
  if (P.y < -5.0) { o.pos = vec4f(2.0, 2.0, 2.0, 1.0); return o; }
  let a = C.vp * vec4f(P.xyz, 1.0);
  let b = C.vp * vec4f(P.xyz - v.xyz * 0.028, 1.0);
  var clip = mix(a, b, g.x + 0.5);
  let d = b.xy / b.w - a.xy / a.w;
  let dir = d / max(length(d), 0.0001);
  let seite = vec2f(-dir.y, dir.x) * g.y * 0.0024 * (v.w * 0.6 + 0.6);
  clip = vec4f(clip.xy + seite * clip.w, clip.zw);
  o.pos = clip;
  return o;
}
@fragment fn fs_funken(in: VF) -> FOut {
  var o: FOut;
  let T = 900.0 + 1500.0 * in.heiss;
  o.c = vec4f(planck_rgb(planck, T) * W.bild.y * (0.25 + 1.2 * in.heiss * in.heiss), 0.0);
  o.d = 0.0;
  return o;
}
