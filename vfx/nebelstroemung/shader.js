// Shader des Effekts „Nebelströmung“ (WGSL). Herkunft: eigene Arbeit des Auftraggebers, E:\Claude\Artemisia-Glas\gpu.js (Hintergrund-Strömung der Artemisia-Seite).
// Verfahren: Stable Fluids (Stam 1999, 2D: semi-Lagrange-Advektion, Druck per Jacobi-Iteration, Projektion). Die Rechenschritte ADV/DIV/JAC/PROJ sind die des
// Originals; geändert für die Karte: Farbe aus einem Regler (nicht fest grün), Zeigerkraft/Gelbstich als Werte, Bild transparent und vormultipliziert
// (Alpha aus der Nebeldichte), keine Vignette, kein Scroll-Wind, Staub in Einheiten der Bildhöhe, und die Hash-/Rauschfunktionen sind durch eine eigene
// Ganzzahl-Streufunktion ersetzt (wie vfx/gras, lib/kern/streu.wgsl) statt fract(sin(dot(..))).

const VOR = /* wgsl */`
struct S { a: vec4f, b: vec4f, c: vec4f, d: vec4f };
@group(0) @binding(0) var<uniform> s: S;
@group(0) @binding(1) var smp: sampler;
// a = (Fluid-Breite, -Höhe, dt, Zeit) · b = (Zeiger uv, Zeiger-Geschwindigkeit uv/s) · c = (Zeiger aktiv, Seitenverhältnis, Farb-Abklang, Zeigerkraft)
// d = (Nebelfarbe rgb, Gelbstich)
`;

export const ADV = VOR + /* wgsl */`
@group(0) @binding(2) var velIn: texture_2d<f32>;
@group(0) @binding(3) var dyeIn: texture_2d<f32>;
@group(0) @binding(4) var velOut: texture_storage_2d<rgba16float, write>;
@group(0) @binding(5) var dyeOut: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= u32(s.a.x) || id.y >= u32(s.a.y)) { return; }
  let uv = (vec2f(id.xy) + 0.5) / s.a.xy; let dt = s.a.z; let t = s.a.w; let asp = s.c.y;
  let F = s.d.xyz;
  let v = textureSampleLevel(velIn, smp, uv, 0.0).xy;
  let p = uv - v * dt;                                                   // semi-Lagrange: zurück verfolgen
  var nv = textureSampleLevel(velIn, smp, p, 0.0).xy * exp(-0.7 * dt);
  var nd = textureSampleLevel(dyeIn, smp, p, 0.0) * s.c.z;
  let d = (uv - s.b.xy) * vec2f(asp, 1.0);
  let g = exp(-dot(d, d) / 0.006) * s.c.x;                               // Zeiger, weich und breit
  nv += s.b.zw * g * 0.22 * s.c.w;
  nd += vec4f(F * 2.1, 0.0) * g * clamp(length(s.b.zw), 0.0, 1.0) * dt * 2.5 * s.c.w;
  for (var k = 0; k < 3; k++) {                                          // drei sehr langsame Quellen
    let kf = f32(k);
    let pos = vec2f(0.5 + 0.40 * sin(t * (0.030 + 0.008 * kf) + kf * 2.1), 0.5 + 0.34 * cos(t * (0.026 + 0.009 * kf) + kf * 1.3));
    let dir = vec2f(cos(t * 0.06 + kf * 2.0), sin(t * 0.05 + kf * 1.7)) * 0.05;
    let q = (uv - pos) * vec2f(asp, 1.0);
    let gk = exp(-dot(q, q) / 0.02);
    nv += dir * gk * dt * 2.6;
    nd += vec4f(mix(F * 1.9, vec3f(0.55, 0.52, 0.20), kf * 0.5 * s.d.w) * gk * dt * 0.42, 0.0);
  }
  textureStore(velOut, id.xy, vec4f(nv, 0.0, 0.0));
  textureStore(dyeOut, id.xy, nd);
}`;

export const DIV = VOR + /* wgsl */`
@group(0) @binding(2) var velIn: texture_2d<f32>;
@group(0) @binding(3) var divOut: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= u32(s.a.x) || id.y >= u32(s.a.y)) { return; }
  let uv = (vec2f(id.xy) + 0.5) / s.a.xy; let e = 1.0 / s.a.xy;
  let l = textureSampleLevel(velIn, smp, uv - vec2f(e.x, 0.0), 0.0).x;
  let r = textureSampleLevel(velIn, smp, uv + vec2f(e.x, 0.0), 0.0).x;
  let b = textureSampleLevel(velIn, smp, uv - vec2f(0.0, e.y), 0.0).y;
  let t = textureSampleLevel(velIn, smp, uv + vec2f(0.0, e.y), 0.0).y;
  textureStore(divOut, id.xy, vec4f(0.5 * (r - l + t - b), 0.0, 0.0, 0.0));
}`;

export const JAC = VOR + /* wgsl */`
@group(0) @binding(2) var pIn: texture_2d<f32>;
@group(0) @binding(3) var dIn: texture_2d<f32>;
@group(0) @binding(4) var pOut: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= u32(s.a.x) || id.y >= u32(s.a.y)) { return; }
  let uv = (vec2f(id.xy) + 0.5) / s.a.xy; let e = 1.0 / s.a.xy;
  let l = textureSampleLevel(pIn, smp, uv - vec2f(e.x, 0.0), 0.0).x;
  let r = textureSampleLevel(pIn, smp, uv + vec2f(e.x, 0.0), 0.0).x;
  let b = textureSampleLevel(pIn, smp, uv - vec2f(0.0, e.y), 0.0).x;
  let t = textureSampleLevel(pIn, smp, uv + vec2f(0.0, e.y), 0.0).x;
  let dv = textureSampleLevel(dIn, smp, uv, 0.0).x;
  textureStore(pOut, id.xy, vec4f((l + r + b + t - dv) * 0.25, 0.0, 0.0, 0.0));
}`;

export const PROJ = VOR + /* wgsl */`
@group(0) @binding(2) var velIn: texture_2d<f32>;
@group(0) @binding(3) var pIn: texture_2d<f32>;
@group(0) @binding(4) var velOut: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= u32(s.a.x) || id.y >= u32(s.a.y)) { return; }
  let uv = (vec2f(id.xy) + 0.5) / s.a.xy; let e = 1.0 / s.a.xy;
  let l = textureSampleLevel(pIn, smp, uv - vec2f(e.x, 0.0), 0.0).x;
  let r = textureSampleLevel(pIn, smp, uv + vec2f(e.x, 0.0), 0.0).x;
  let b = textureSampleLevel(pIn, smp, uv - vec2f(0.0, e.y), 0.0).x;
  let t = textureSampleLevel(pIn, smp, uv + vec2f(0.0, e.y), 0.0).x;
  let v = textureSampleLevel(velIn, smp, uv, 0.0).xy - 0.5 * vec2f(r - l, t - b);
  textureStore(velOut, id.xy, vec4f(v, 0.0, 0.0));
}`;

// Ganzzahl-Streufunktion (eigene Fassung, wie vfx/gras und lib/kern/streu.wgsl)
const STREU = /* wgsl */`
fn streu_u32(v: u32) -> u32 {
  var h = (v + 0x2f8d5b17u) * 0x7d2b9a4fu;
  h = (h ^ (h >> 15u)) * 0x4e91c6a3u;
  h = (h ^ (h >> 13u)) * 0xb36a8f2du;
  return h ^ (h >> 16u);
}
fn streu_01(h: u32) -> f32 { return f32(h >> 8u) / 16777216.0; }   // obere 24 Bit → [0, 1), in f32 exakt
`;

// Staub: wenige Körner, die der Strömung nur träge folgen. Ort und Geschwindigkeit in Einheiten der Bildbreite/-höhe (uv), gerechnet in virtuellen
// Pixeln (Höhe 900), damit die Bewegung vom Seitenverhältnis unabhängig bleibt.
export const STAUB_CS = STREU + /* wgsl */`
struct U { a: vec4f };   // a = (Seitenverhältnis, dt, Zeit, 0)
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read_write> P: array<vec4f>;
@group(0) @binding(2) var velT: texture_2d<f32>;
@group(0) @binding(3) var smp: sampler;

fn flow(p: vec2f, t: f32) -> vec2f {
  let q = p * 0.0022;
  let a = sin(q.y * 2.3 + t * 0.07) + sin(q.y * 5.1 - q.x * 1.7 + t * 0.05) * 0.5;
  let b = cos(q.x * 2.1 - t * 0.06) + cos(q.x * 4.3 + q.y * 2.2 + t * 0.08) * 0.5;
  return vec2f(a, b);
}

@compute @workgroup_size(64)
fn cs(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= arrayLength(&P)) { return; }
  let res = vec2f(u.a.x * 900.0, 900.0); let t = u.a.z; let dt = u.a.y;
  var pos = P[i].xy * res; var vel = P[i].zw * res;
  vel += flow(pos, t) * 1.6 * dt;
  let fv = textureSampleLevel(velT, smp, pos / res, 0.0).xy * res;   // die Strömung nimmt sie nur träge mit
  vel += (fv - vel) * 0.45 * dt;
  vel *= exp(-1.4 * dt);
  pos += vel * dt;
  if (pos.x < 0.0) { pos.x += res.x; } if (pos.x > res.x) { pos.x -= res.x; }
  if (pos.y < 0.0) { pos.y += res.y; } if (pos.y > res.y) { pos.y -= res.y; }
  P[i] = vec4f(pos / res, vel / res);
}`;

export const STAUB = STREU + /* wgsl */`
struct U { a: vec4f, b: vec4f };   // a = (Seitenverhältnis, Staubstärke, 0, 0) · b = (Nebelfarbe rgb, 0)
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read> P: array<vec4f>;
struct VO { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) col: vec4f };

@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  var q = array<vec2f, 6>(vec2f(-1, -1), vec2f(1, -1), vec2f(-1, 1), vec2f(-1, 1), vec2f(1, -1), vec2f(1, 1));
  let p = P[ii]; let r1 = streu_01(streu_u32(ii)); let r2 = streu_01(streu_u32(ii * 3u + 17u));
  let size = 1.5 + r1 * r1 * r1 * 5.0;                                    // virtuelle Pixel (Höhe 900)
  let c = p.xy + q[vi] * size * 2.0 / vec2f(u.a.x * 900.0, 900.0);
  var o: VO;
  o.pos = vec4f(c.x * 2.0 - 1.0, 1.0 - c.y * 2.0, 0.0, 1.0);
  o.uv = q[vi];
  let F = u.b.xyz;
  let hell = mix(vec3f(1.0), F / max(max(F.r, F.g), max(F.b, 0.001)), 0.4);
  let tint = mix(hell, hell * vec3f(1.22, 1.02, 1.0), r2);
  o.col = vec4f(tint, (0.035 + 0.075 * r2) / (0.6 + size * 0.25) * u.a.y);
  return o;
}
@fragment fn fs(v: VO) -> @location(0) vec4f {
  let a = pow(max(1.0 - length(v.uv), 0.0), 2.0) * v.col.a;
  return vec4f(v.col.rgb * a, a);        // vormultipliziert
}`;

// Nebel: Fließrauschen (fbm) mit Domain-Warping, gebogen von der Strömung, gefärbt vom Farbfeld. Alpha = Nebeldichte.
export const NEBEL = STREU + /* wgsl */`
struct U { a: vec4f, b: vec4f, c: vec4f };
// a = (Bildbreite, Bildhöhe, Zeit, Seitenverhältnis) · b = (Nebelfarbe rgb, Dichte) · c = (Helligkeit, Zeiger uv, Bildzähler)
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var smp: sampler;
@group(0) @binding(2) var dyeT: texture_2d<f32>;
@group(0) @binding(3) var velT: texture_2d<f32>;

fn gitter(c: vec2f) -> f32 { let b = bitcast<vec2u>(vec2i(round(c))); return streu_01(streu_u32(b.x + streu_u32(b.y))); }
fn vn(p: vec2f) -> f32 {
  let i = floor(p); let f = fract(p); let w = f * f * (3.0 - 2.0 * f);
  return mix(mix(gitter(i), gitter(i + vec2f(1, 0)), w.x), mix(gitter(i + vec2f(0, 1)), gitter(i + vec2f(1, 1)), w.x), w.y);
}
fn fbm(p: vec2f) -> f32 {
  var a = 0.5; var s = 0.0; var q = p;
  for (var k = 0; k < 4; k++) { s += a * vn(q); q = q * 2.03 + vec2f(5.2, 1.3); a *= 0.5; }
  return s;
}
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return vec4f(p * 2.0 - 1.0, 0.0, 1.0);
}
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let uv = fc.xy / u.a.xy; let t = u.a.z; let asp = u.a.w;
  let F = u.b.xyz;
  let fv = textureSampleLevel(velT, smp, uv, 0.0).xy;
  let dye = textureSampleLevel(dyeT, smp, uv, 0.0).rgb;

  var p = vec2f(uv.x * asp, uv.y) * 1.2;
  p += fv * 0.035;                                 // die Strömung biegt das Licht nur leicht
  let w = vec2f(fbm(p + vec2f(t * 0.012, 0.0)), fbm(p + vec2f(3.1, t * 0.015)));
  let f = fbm(p + w * 1.4 + t * 0.006);
  let k = smoothstep(0.25, 0.75, f);               // Nebeldichte des Rauschens
  var col = mix(F * 0.30, F, k);
  col += F * 3.0 * pow(smoothstep(0.55, 0.95, f), 2.0) * 0.20;
  col += F * 2.0 * exp(-pow((uv.y + 0.1) * 1.8, 2.0)) * 0.08;
  col += dye * 0.26;                               // Farblicht der Strömung
  let dm = length((uv - u.c.yz) * vec2f(asp, 1.0));
  let zg = exp(-dm * dm * 9.0);
  col += F * 4.0 * zg * 0.06;
  col = min(col * u.c.x, vec3f(0.74));
  // Alpha: Dichte des Rauschens (hell = dichter) plus Farbfeld der Strömung und Zeigerschein
  let dichte = u.b.w * (0.25 + 0.75 * k) + dot(dye, vec3f(0.3333)) * 0.26 * 3.0 + zg * 0.06;
  let a = clamp(dichte, 0.0, 1.0);
  let dither = (streu_01(streu_u32(u32(fc.x) + streu_u32(u32(fc.y) + u32(u.c.w)))) - 0.5) / 255.0;
  return vec4f(max(col + dither, vec3f(0.0)) * a, a);   // vormultipliziert
}`;
