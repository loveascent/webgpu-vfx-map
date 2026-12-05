// wgsl.js – setzt Rechen-Module zusammen: kopf.wgsl + Abtastfunktionen für die genannten Felder + Modul.
// Abtastfunktionen werden je Feld erzeugt, weil WGSL Speicher-Zeiger nicht als Funktionsparameter erlaubt.
// Interpolationen: trilinear (ST99 §3.2 LinInterp, HA04 Gl. 13), Min/Max der 8 Ecken (SE08 §4 Begrenzer),
// monoton kubisch (FE01 Anhang B, Druckfehler a3 korrigiert – siehe unten).

const ART = {
  c: { dims: 'vec3u(P.n.x, P.n.y, P.n.z)', off: 'vec3f(0.5, 0.5, 0.5)', idx: 'iC' },
  u: { dims: 'vec3u(P.n.x + 1u, P.n.y, P.n.z)', off: 'vec3f(0.0, 0.5, 0.5)', idx: 'iU' },
  v: { dims: 'vec3u(P.n.x, P.n.y + 1u, P.n.z)', off: 'vec3f(0.5, 0.0, 0.5)', idx: 'iV' },
  w: { dims: 'vec3u(P.n.x, P.n.y, P.n.z + 1u)', off: 'vec3f(0.5, 0.5, 0.0)', idx: 'iW' },
  l: { dims: 'vec3u(max(P.n.x / P.rand.y, 1u), max(P.n.y / P.rand.y, 1u), max(P.n.z / P.rand.y, 1u))', off: 'vec3f(0.5, 0.5, 0.5)', idx: 'iL', schritt: 'f32(P.rand.y)' },
};

/** Abtastfunktionen für ein Feld. name: Funktionsname, buf: WGSL-Variable, art: c|u|v|w|l, typ: f32|vec4f */
export function abtast(name, buf, art, typ = 'f32') {
  const a = ART[art], hs = a.schritt ? `(P.zt.x * ${a.schritt})` : 'P.zt.x';
  return /* wgsl */`
fn ${name}_at(i: vec3i) -> ${typ} {
  let d = vec3i(${a.dims});
  let c = clamp(i, vec3i(0), d - 1);
  return ${buf}[${a.idx}(u32(c.x), u32(c.y), u32(c.z))];
}
fn ${name}_g(x: vec3f) -> vec3f { return clamp(x / ${hs} - ${a.off}, vec3f(0.0), vec3f(${a.dims}) - 1.0); }
// trilinear: ST99 §3.2 LinInterp, HA04 f4texRECTbilerp (3D), Randbehandlung CLAMP_TO_EDGE (HA04 §38.3.3)
fn ${name}(x: vec3f) -> ${typ} {
  let g = ${name}_g(x); let b = vec3i(floor(g)); let f = g - floor(g);
  let c000 = ${name}_at(b); let c100 = ${name}_at(b + vec3i(1,0,0)); let c010 = ${name}_at(b + vec3i(0,1,0)); let c110 = ${name}_at(b + vec3i(1,1,0));
  let c001 = ${name}_at(b + vec3i(0,0,1)); let c101 = ${name}_at(b + vec3i(1,0,1)); let c011 = ${name}_at(b + vec3i(0,1,1)); let c111 = ${name}_at(b + vec3i(1,1,1));
  return mix(mix(mix(c000, c100, f.x), mix(c010, c110, f.x), f.y), mix(mix(c001, c101, f.x), mix(c011, c111, f.x), f.y), f.z);
}
// Min/Max der 8 Ecken, aus denen ${name}(x) interpoliert (SE08 §4 Begrenzer)
fn ${name}_mm(x: vec3f) -> array<${typ}, 2> {
  let b = vec3i(floor(${name}_g(x)));
  var lo = ${name}_at(b); var hi = lo;
  for (var n = 1; n < 8; n++) { let v = ${name}_at(b + vec3i(n & 1, (n >> 1) & 1, (n >> 2) & 1)); lo = min(lo, v); hi = max(hi, v); }
  return array<${typ}, 2>(lo, hi);
}
// monoton kubisch je Achse (FE01 Anhang B), 4×4×4 Stützwerte
fn ${name}_kub(x: vec3f) -> ${typ} {
  let g = ${name}_g(x); let b = vec3i(floor(g)) - vec3i(1); let f = g - floor(g);
  var zl: array<${typ}, 4>;
  for (var k = 0; k < 4; k++) {
    var yl: array<${typ}, 4>;
    for (var j = 0; j < 4; j++) {
      yl[j] = mono_${typ}(${name}_at(b + vec3i(0,j,k)), ${name}_at(b + vec3i(1,j,k)), ${name}_at(b + vec3i(2,j,k)), ${name}_at(b + vec3i(3,j,k)), f.x);
    }
    zl[k] = mono_${typ}(yl[0], yl[1], yl[2], yl[3], f.y);
  }
  return mono_${typ}(zl[0], zl[1], zl[2], zl[3], f.z);
}`;
}

// FE01 Anhang B: f(t) = a3 t³ + a2 t² + a1 t + a0, d_k = (f_{k+1} − f_{k−1})/2, Δ_k = f_{k+1} − f_k,
// Steigung = 0, wenn ihr Vorzeichen von Δ_k abweicht (oder Δ_k = 0).
// Druckfehler im Paper: a3 = d_k + d_{k+1} − Δ_k erfüllt f(1) = f_{k+1} nicht; Hermite-Basis ergibt a3 = d_k + d_{k+1} − 2Δ_k
// (Probe: a3 + a2 + a1 + a0 = d_k + d_{k+1} − 2Δ + 3Δ − 2d_k − d_{k+1} + d_k + f_k = f_k + Δ = f_{k+1}).
const MONO = /* wgsl */`
fn mono_f32(f0: f32, f1: f32, f2: f32, f3: f32, t: f32) -> f32 {
  let D = f2 - f1; var d1 = (f2 - f0) * 0.5; var d2 = (f3 - f1) * 0.5;
  if (abs(D) < 1e-30) { d1 = 0.0; d2 = 0.0; }
  else { if (sign(d1) != sign(D)) { d1 = 0.0; } if (sign(d2) != sign(D)) { d2 = 0.0; } }
  let a3 = d1 + d2 - 2.0 * D; let a2 = 3.0 * D - 2.0 * d1 - d2;
  return ((a3 * t + a2) * t + d1) * t + f1;
}
fn mono_vec4f(f0: vec4f, f1: vec4f, f2: vec4f, f3: vec4f, t: f32) -> vec4f {
  return vec4f(mono_f32(f0.x, f1.x, f2.x, f3.x, t), mono_f32(f0.y, f1.y, f2.y, f3.y, t),
               mono_f32(f0.z, f1.z, f2.z, f3.z, t), mono_f32(f0.w, f1.w, f2.w, f3.w, t));
}
fn iL(i: u32, j: u32, k: u32) -> u32 { let lx = max(P.n.x / P.rand.y, 1u); let ly = max(P.n.y / P.rand.y, 1u); return i + lx * (j + ly * k); }   // Lichtgitter: Teiler P.rand.y (1 voll, 2 halb wie HB03 §7.1)
`;

const cache = new Map();
async function lade(datei) {
  if (!cache.has(datei)) cache.set(datei, fetch(new URL(`./wgsl/${datei}`, import.meta.url)).then((r) => { if (!r.ok) throw new Error(`${datei}: ${r.status}`); return r.text(); }));
  return cache.get(datei);
}

/** Baut den Quelltext eines Moduls: kopf + MONO + Abtastfunktionen + Modultext. felder: [[name, buf, art, typ]] */
export async function baue(datei, felder = []) {
  const [kopf, text] = await Promise.all([lade('kopf.wgsl'), lade(datei)]);
  return [kopf, MONO, ...felder.map((f) => abtast(...f)), text].join('\n');
}
