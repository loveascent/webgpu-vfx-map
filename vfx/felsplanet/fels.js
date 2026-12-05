// vfx/felsplanet/quelle/src/i18n.ts
function initial() {
  try {
    const saved = localStorage.getItem("fgp-lang");
    if (saved === "en" || saved === "de") return saved;
  } catch {
  }
  return (navigator.language || "en").toLowerCase().startsWith("de") ? "de" : "en";
}
var lang = initial();
function setLang(l) {
  lang = l;
  try {
    localStorage.setItem("fgp-lang", l);
  } catch {
  }
  document.documentElement.lang = l;
}
var t = (de, en) => lang === "de" ? de : en;

// vfx/felsplanet/quelle/src/rocky/shader/common.js
var COMMON = (
  /* wgsl */
  `
const PI = 3.14159265359;
const QPI = 0.785398163397;
// W\xFCrfelseiten: Richtung = em + st.x\xB7ex + st.y\xB7ey, st = tan((2uv \u2212 1)\xB7\u03C0/4) (winkeltreu)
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
// Richtung -> Seite, uv, uv-Ableitungen im Bild (f\xFCr saubere Mipmaps ohne Nahtlinien) und Jacobi-Zeilen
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
// Texel-Mitten liegen exakt auf den W\xFCrfelkanten (keine N\xE4hte)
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
// Zufall aus Gleitkomma-Eingaben: Hash \xFCber die Bitmuster (gleiche Eingabe, gleiches Ergebnis)
fn streu13(q: vec3f) -> f32 { return streu_01(streu_3u(bitcast<vec3u>(q))); }
fn streu33(q: vec3f) -> vec3f {
  let h = streu_3u(bitcast<vec3u>(q));
  return vec3f(streu_01(h), streu_01(streu_u32(h ^ 0x68e31da4u)), streu_01(streu_u32(h ^ 0xb5297a4du)));
}
fn rotY(p: vec3f, a: f32) -> vec3f { let c = cos(a); let s = sin(a); return vec3f(c * p.x + s * p.z, p.y, -s * p.x + c * p.z); }
fn sq(x: f32) -> f32 { return x * x; }
`
);

// vfx/felsplanet/quelle/src/rocky/shader/texh.js
var TEXH = (
  /* wgsl */
  `
fn texFace(tx: texture_2d_array<f32>, F: Face, n: f32) -> vec4f { let s = (n - 1.0) / n; return textureSampleGrad(tx, samp, faceUv(F, n), F.f, F.gx * s, F.gy * s); }
fn texFaceLod(tx: texture_2d_array<f32>, F: Face, n: f32, lod: f32) -> vec4f { return textureSampleLevel(tx, samp, faceUv(F, n), F.f, lod); }
fn texDirLod(tx: texture_2d_array<f32>, d: vec3f, n: f32, lod: f32) -> vec4f {
  let F = toFace(d, vec3f(0.0), vec3f(0.0));
  return textureSampleLevel(tx, samp, faceUv(F, n), F.f, lod);
}
`
);

// vfx/felsplanet/quelle/src/rocky/shader/noise.js
var NOISE = (
  /* wgsl */
  `
// Gradient einer Gitterecke: drei 10-Bit-Werte aus dem Hash, auf L\xE4nge 1 gebracht (Richtung gleichverteilt genug, kein Tabellenzugriff)
fn gradEcke(z: vec3f) -> vec3f {
  let h = streu_zelle(z);
  let v = vec3f(f32(h & 1023u), f32((h >> 10u) & 1023u), f32((h >> 20u) & 1023u)) * (2.0 / 1023.0) - 1.0;
  return v * inverseSqrt(dot(v, v) + 1e-6);
}
// R\xFCckgabe: (Wert, Gradient nach p)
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
`
);

// vfx/felsplanet/quelle/src/rocky/shader/volc.js
var VOLC = (
  /* wgsl */
  `
fn volcCell(c: vec3f, seed: f32) -> vec4f {
  let hp = streu33(c + vec3f(seed * 0.0131, 7.1, 3.3));
  return vec4f(normalize(c + 0.15 + 0.7 * hp), hp.x);
}
fn volcanoes(d: vec3f, dens: f32, seed: f32, sup: f32) -> vec4f {
  let ip = floor(d * mix(11.0, 5.0, sup));
  var o = vec4f(0.0);
  let k = 3.0;
  let ek = exp(-k);
  for (var z = -1; z <= 1; z++) { for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let c = ip + vec3f(f32(x), f32(y), f32(z));
    let hq = streu33(c * 1.31 + vec3f(1.7, seed * 0.0071, 9.2));
    if (hq.x > dens * 0.3) { continue; }
    let cc = volcCell(c, seed).xyz;
    let R = (0.012 + 0.014 * hq.y) * mix(1.0, 3.5, sup);
    let H = (0.18 + 0.17 * hq.z) * mix(1.0, 0.8, sup);                 // H\xF6he \u2248 Radius/5 wie bei echten Schichtvulkanen (bei Relief \xD70,018)
    let dv = d - cc;
    let r = length(dv);
    if (r >= R) { continue; }
    let t = r / R;
    let tc = (0.2 + 0.08 * hq.y) * mix(1.0, 1.9, sup);   // Supervulkan: breite Caldera
    var v: f32;
    var dvdt: f32;
    if (t >= tc) {
      v = (exp(-k * t) - ek) / (1.0 - ek);
      dvdt = -k * exp(-k * t) / (1.0 - ek);
    } else {
      let vr = (exp(-k * tc) - ek) / (1.0 - ek);
      let s = t / tc;
      v = vr - 0.28 * (1.0 - s * s);
      dvdt = 0.56 * s / tc;
    }
    o += vec4f(H * v, (H * dvdt / R) * dv / max(r, 1e-5));
  } } }
  return o;
}
// 1 im Krater eines Vulkans, sonst 0
fn volcCrater(d: vec3f, dens: f32, seed: f32, sup: f32) -> f32 {
  let ip = floor(d * mix(11.0, 5.0, sup));
  var m = 0.0;
  for (var z = -1; z <= 1; z++) { for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let c = ip + vec3f(f32(x), f32(y), f32(z));
    let hq = streu33(c * 1.31 + vec3f(1.7, seed * 0.0071, 9.2));
    if (hq.x > dens * 0.3) { continue; }
    let R = (0.012 + 0.014 * hq.y) * mix(1.0, 3.5, sup);
    let tc = (0.2 + 0.08 * hq.y) * mix(1.0, 1.9, sup);
    let r = length(d - volcCell(c, seed).xyz);
    m = max(m, 1.0 - smoothstep(tc * R * 0.9, tc * R * 1.25, r));
  } } }
  return m;
}

// Einh\xE4ngepunkte: H\xF6henerzeugung (gen) und Bild (scene) kennen nur diese beiden Namen, nie die Vulkan-Funktionen selbst.
fn hook_vulkan_hoehe(d: vec3f, dens: f32, seed: f32, sup: f32) -> vec4f { return volcanoes(d, dens, seed, sup); }
fn hook_vulkan_krater(d: vec3f, dens: f32, seed: f32, sup: f32) -> f32 { return volcCrater(d, dens, seed, sup); }
`
);
var VOLC_AUS = (
  /* wgsl */
  `
fn hook_vulkan_hoehe(d: vec3f, dens: f32, seed: f32, sup: f32) -> vec4f { return vec4f(0.0); }
fn hook_vulkan_krater(d: vec3f, dens: f32, seed: f32, sup: f32) -> f32 { return 0.0; }
`
);

// vfx/felsplanet/quelle/src/rocky/shader/hydro.js
var HYDRO_WARP = (
  /* wgsl */
  `
// M\xE4ander: Flusskarte an leicht verbogener Stelle lesen (Domain Warping, Quilez); stetig, also keine Br\xFCche
fn hydroWarp(d: vec3f) -> vec3f {
  let w = vec3f(rausch(d * 90.0 + 11.0), rausch(d * 90.0 + 37.0), rausch(d * 90.0 + 71.0)) * 0.0035
        + vec3f(rausch(d * 260.0 + 5.0), rausch(d * 260.0 + 19.0), rausch(d * 260.0 + 43.0)) * 0.0009;
  return normalize(d + w - d * dot(w, d));
}
`
);

// vfx/felsplanet/quelle/src/rocky/shader/wellen.js
var WELLEN = (
  /* wgsl */
  `
struct WellenOut { gw: vec3f, varSub: f32, rau: f32 }
fn hook_wellen(d: vec3f, tm: f32, pix: f32, staerke: f32) -> WellenOut {
    var gw = vec3f(0.0);
    var varSub = 0.0;
    var f = 700.0;
    let sAmp = 0.05 * staerke;
    for (var i = 0; i < select(0, 4, staerke > 0.0); i++) {   // Modul Wellen: aus = Schleife l\xE4uft gar nicht
      // Wellen erst ab ~3 Pixeln Gr\xF6\xDFe einzeln zeigen, kleinere gehen in die Rauigkeit (kein Pixel-Flackern)
      let fade = smoothstep(3.0, 8.0, 1.0 / (f * pix));
      if (fade > 0.0) {
        let gi = rauschG(d * f + vec3f(tm * 0.21, tm * 0.13, -tm * 0.17) * (1.0 + f32(i) * 0.6) + f32(i) * 7.1).yzw;
        gw += (gi - d * dot(gi, d)) * (sAmp * fade * 0.6);
      }
      varSub += sAmp * sAmp * 0.36 * (1.0 - fade);
      f *= 2.13;
    }
    var o: WellenOut;
    o.gw = gw; o.varSub = varSub; o.rau = 0.003 * staerke;
    return o;
}
`
);
var WELLEN_AUS = (
  /* wgsl */
  `
struct WellenOut { gw: vec3f, varSub: f32, rau: f32 }
fn hook_wellen(d: vec3f, tm: f32, pix: f32, staerke: f32) -> WellenOut { return WellenOut(vec3f(0.0), 0.0, 0.0); }
`
);

// vfx/felsplanet/quelle/src/rocky/shader/cloudf.js
var CLOUDF = (
  /* wgsl */
  `
// Zonalwind als Winkelgeschwindigkeit: Passat (Ost), Westwinde, polare Ostwinde
fn windOmega(lat: f32) -> f32 {
  let a = abs(lat);
  let u = -0.9 * sin(6.0 * a) + 0.35 * exp(-sq((a - 0.75) / 0.18));
  return u / max(cos(lat), 0.3);
}
// Klimab\xE4nder: feuchte ITCZ, trockene Rossbreiten, Sturmbahnen um 55\u201360\xB0
fn climate(lat: f32) -> f32 {
  let a = abs(lat) * 57.2958;
  return 0.5 * exp(-sq(a / 9.0)) - 0.45 * exp(-sq((a - 24.0) / 9.0)) + 0.35 * exp(-sq((a - 58.0) / 12.0)) - 0.2 * smoothstep(75.0, 90.0, a);
}
fn cloudDensity(d: vec3f, lod: f32) -> f32 {
  let Cl = U.Cl;
  let Cl2 = U.Cl2;
  let Nc = U.T.y;
  if (Cl.x <= 0.0) { return 0.0; }
  let lat = asin(clamp(d.y, -1.0, 1.0));
  // Wirbel: Tiefdruckgebiete drehen die Wolkenb\xE4nder zu Spiralen (innen st\xE4rker als au\xDFen)
  var q = d;
  var boost = 0.0;
  for (var i = 0; i < 6; i++) {
    let cy = U.cyc[i];
    if (cy.w == 0.0) { continue; }
    let ca = dot(q, cy.xyz);
    if (ca < 0.8) { continue; }
    let ang = acos(min(ca, 1.0));
    let r = U.cycB[i].x;
    let fall = exp(-(ang * ang) / (r * r));
    let a = cy.w * fall;
    q = q * cos(a) + cross(cy.xyz, q) * sin(a) + cy.xyz * dot(cy.xyz, q) * (1.0 - cos(a));
    let env = sin(3.14159 * U.cycB[i].y);
    boost += env * (0.16 * exp(-(ang * ang) / (2.2 * r * r)) - U.cycB[i].z * 0.9 * exp(-(ang * ang) / (0.012 * r * r)));
  }
  let w = windOmega(lat) * Cl.z;
  let ph = fract(Cl.y);
  let ph2 = fract(Cl.y + 0.5);
  let A = texDirLod(tCloud, rotY(q, -w * ph), Nc, lod);
  let B = texDirLod(tCloud, rotY(q, -w * ph2), Nc, lod);
  let wa = 1.0 - abs(2.0 * ph - 1.0);
  let wb = 1.0 - wa;
  // zwei Phasen \xFCberblenden, Varianz erhalten: Wolken entstehen und vergehen, statt zu pulsieren
  var c = ((A.r - 0.5) * wa + (B.g - 0.5) * wb) * inverseSqrt(wa * wa + wb * wb) + 0.5;
  var det = A.a * wa + B.a * wb;
  // feine Quellwolken-Struktur beim Heranzoomen (live, damit Wolken nicht verschmieren)
  let pixC = exp2(lod) * 1.5708 / Nc;
  var fq = 90.0;
  for (var i = 0; i < 3; i++) {
    let fade = smoothstep(2.5, 6.0, 1.0 / (fq * pixC));
    if (fade <= 0.0) { break; }
    det += rausch(q * fq + f32(i) * 3.3) * 0.22 * fade * (0.6 - 0.15 * f32(i));
    fq *= 2.3;
  }
  // Gebirge fangen Wolken (Stau), trockene Landfl\xE4chen haben weniger
  let sea = U.T.z;
  let Tt = texDirLod(tHm, d, U.T.x, lod + log2(U.T.x / Nc) + 1.5);
  let land = smoothstep(sea - 0.01, sea + 0.03, Tt.x);
  c += smoothstep(sea + 0.06, sea + 0.35, Tt.x) * 0.2 + land * (Tt.y - 0.5) * 0.18;
  c += climate(lat) * 0.3 + (det - 0.5) * 0.3 + boost;
  let lo = 1.0 - Cl.x;
  let dn = smoothstep(lo, lo + 0.36, c);
  // d\xFCnne Schleier (Zirren) zwischen den dichten Feldern
  let veil = smoothstep(0.6, 0.95, det) * smoothstep(lo - 0.2, lo + 0.1, c) * 0.035;
  return max(dn * sqrt(dn), veil);
}
`
);

// vfx/felsplanet/quelle/src/rocky/shader/wolken.js
var WOLKEN = CLOUDF + /* wgsl */
`
fn hook_wolken_schatten(d: vec3f, Lo: vec3f, muS: f32, lod: f32) -> f32 {
  var cs = 1.0;
  if (U.Cl.w > 0.0 && U.Cl.x > 0.0) {
    let tS = Lo - d * muS;
    let pc = normalize(d + tS * (U.Cl2.x / max(muS, 0.12)));
    let cd = cloudDensity(pc, max(lod - 1.0, 0.0));
    cs = mix(1.0, exp(-cd * 3.0 * U.Cl2.z), U.Cl.w);
  }
  return cs;
}

// ---- Wolkenschale
@fragment fn fsCloud(vin: PV) -> @location(0) vec4f {
  let d = normalize(vin.obj);
  let pix = max(max(length(dpdx(d)), length(dpdy(d))), 1e-6);
  let Nc = U.T.y;
  let lod = log2(max(pix * Nc / 1.5708, 1.0));
  var dens = cloudDensity(d, lod);
  // Berge, die \xFCber die Wolkenschicht ragen: Wolke dort weich ausblenden (statt harter Dreieckskanten im Tiefentest)
  if (D.w > 0.0) {
    let top = D.w * max(texDirLod(tHm, d, U.T.x, lod + log2(U.T.x / Nc)).x - U.T.z, 0.0);
    dens *= 1.0 - smoothstep(0.6 * U.Cl2.x, U.Cl2.x, top);
  }
  if (dens <= 0.003) { discard; }
  let Mi = transpose(modelM());
  let sun = U.sun.xyz;
  let Lo = Mi * sun;
  let Vw = normalize(U.cam.xyz - vin.world);
  let muS = dot(d, Lo);
  // Pseudo-Normale aus dem Dichtegradienten: quellende Oberseiten fangen Licht
  let t1 = normalize(cross(d, select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 1.0, 0.0), abs(d.y) < 0.9)));
  let t2 = cross(d, t1);
  let e = max(pix * 1.5, 1.0 / Nc);
  let dx = cloudDensity(normalize(d + t1 * e), lod) - dens;
  let dy = cloudDensity(normalize(d + t2 * e), lod) - dens;
  let nC = normalize(d - (t1 * dx + t2 * dy) * (0.0025 / e));
  let E = hook_luft_sonne(U.At.x + U.Cl2.x, muS) * U.sun.w;
  let tau = dens * 7.0 * U.Cl2.z;
  let muV = max(dot(d, Mi * Vw), 0.03);
  let alpha = 1.0 - exp(-tau / muV);
  let NL = dot(nC, Lo);
  let diffuse = clamp(NL * 0.65 + 0.35, 0.0, 1.0) * smoothstep(-0.2, 0.08, muS);
  let cosT = dot(-Vw, sun);
  let g = 0.65;
  let hg = (1.0 - g * g) / pow(max(1.0 + g * g - 2.0 * g * cosT, 1e-4), 1.5) / (4.0 * PI);
  let thin = exp(-tau * 0.6);
  var col = E * (0.78 * diffuse / PI + hg * thin * 1.2);
  col += vec3f(0.25, 0.35, 0.5) * 0.03 * U.sun.w * smoothstep(-0.2, 0.3, muS);
  return vec4f(col * alpha, alpha);
}

`;
var WOLKEN_AUS = (
  /* wgsl */
  `
fn hook_wolken_schatten(d: vec3f, Lo: vec3f, muS: f32, lod: f32) -> f32 { return 1.0; }
`
);

// vfx/felsplanet/quelle/src/rocky/shader/bloom.js
var BLOOM = (
  /* wgsl */
  `
fn tp(uv: vec2f, o: vec2f) -> vec3f { return textureSampleLevel(tSrc, samp, uv + o * Pp.xy, 0.0).rgb; }
// Erste Stufe mit Karis-Mittel (Jimenez 2014, CoD: Advanced Warfare): jeder Abtastwert z\xE4hlt mit 1/(1+Helligkeit).
// Einzelne superhelle Pixel (Glanzpunkte auf Wellen und Fels) flackern sonst als Lichtblitze durch die \xDCberstrahlung.
fn karisTap(uv: vec2f, o: vec2f, k: f32, acc: ptr<function, vec4f>) {
  let s = tp(uv, o);
  let w = k / (1.0 + max(s.r, max(s.g, s.b)));
  *acc += vec4f(s * w, w);
}
@fragment fn fsDown(vin: VO) -> @location(0) vec4f {
  let uv = tuvOf(vin.uv);
  if (Pp.w > 0.5) {
    var a = vec4f(0.0);
    karisTap(uv, vec2f(0.0), 0.125, &a);
    karisTap(uv, vec2f(-2.0, 2.0), 0.03125, &a); karisTap(uv, vec2f(2.0, 2.0), 0.03125, &a);
    karisTap(uv, vec2f(-2.0, -2.0), 0.03125, &a); karisTap(uv, vec2f(2.0, -2.0), 0.03125, &a);
    karisTap(uv, vec2f(0.0, 2.0), 0.0625, &a); karisTap(uv, vec2f(-2.0, 0.0), 0.0625, &a);
    karisTap(uv, vec2f(2.0, 0.0), 0.0625, &a); karisTap(uv, vec2f(0.0, -2.0), 0.0625, &a);
    karisTap(uv, vec2f(-1.0, 1.0), 0.125, &a); karisTap(uv, vec2f(1.0, 1.0), 0.125, &a);
    karisTap(uv, vec2f(-1.0, -1.0), 0.125, &a); karisTap(uv, vec2f(1.0, -1.0), 0.125, &a);
    var c = a.rgb / max(a.w, 1e-6);
    let br = max(c.r, max(c.g, c.b));
    var soft = clamp(br - Pp.z + 0.5, 0.0, 1.0);
    soft = soft * soft * 0.5;
    c *= max(soft, br - Pp.z) / max(br, 1e-4);
    return vec4f(min(c, vec3f(60.0)), 1.0);
  }
  var c = tp(uv, vec2f(0.0)) * 0.125
    + (tp(uv, vec2f(-2.0, 2.0)) + tp(uv, vec2f(2.0, 2.0)) + tp(uv, vec2f(-2.0, -2.0)) + tp(uv, vec2f(2.0, -2.0))) * 0.03125
    + (tp(uv, vec2f(0.0, 2.0)) + tp(uv, vec2f(-2.0, 0.0)) + tp(uv, vec2f(2.0, 0.0)) + tp(uv, vec2f(0.0, -2.0))) * 0.0625
    + (tp(uv, vec2f(-1.0, 1.0)) + tp(uv, vec2f(1.0, 1.0)) + tp(uv, vec2f(-1.0, -1.0)) + tp(uv, vec2f(1.0, -1.0))) * 0.125;
  if (Pp.w > 0.5) {
    let br = max(c.r, max(c.g, c.b));
    var soft = clamp(br - Pp.z + 0.5, 0.0, 1.0);
    soft = soft * soft * 0.5;
    c *= max(soft, br - Pp.z) / max(br, 1e-4);
    c = min(c, vec3f(60.0));
  }
  return vec4f(c, 1.0);
}
@fragment fn fsUp(vin: VO) -> @location(0) vec4f {
  let uv = tuvOf(vin.uv);
  let c = tp(uv, vec2f(0.0)) * 4.0
    + (tp(uv, vec2f(-1.0, 0.0)) + tp(uv, vec2f(1.0, 0.0)) + tp(uv, vec2f(0.0, -1.0)) + tp(uv, vec2f(0.0, 1.0))) * 2.0
    + tp(uv, vec2f(-1.0, -1.0)) + tp(uv, vec2f(1.0, -1.0)) + tp(uv, vec2f(-1.0, 1.0)) + tp(uv, vec2f(1.0, 1.0));
  return vec4f(c / 16.0, 1.0);
}
fn hook_bloom(c: vec3f, uv: vec2f) -> vec3f {
  if (U.Fin.y > 0.0) { return c + textureSampleLevel(tSrc2, samp, uv, 0.0).rgb * U.Fin.y; }
  return c;
}
`
);
var BLOOM_AUS = (
  /* wgsl */
  `
fn hook_bloom(c: vec3f, uv: vec2f) -> vec3f { return c; }
`
);

// vfx/felsplanet/quelle/src/rocky/shader/flare.js
var FLARE_AUS = (
  /* wgsl */
  `
fn hook_blende(c: vec3f, uv: vec2f) -> vec3f { return c; }
`
);
var FLARE = FLARE_AUS;

// vfx/felsplanet/quelle/src/rocky/shader/schatten.js
var SCHATTEN = (
  /* wgsl */
  `
fn terrainShadow(d: vec3f, Lo: vec3f, h0: f32, k: f32) -> f32 {
  let N = U.T.x;
  let sea = U.T.z;
  let sinEl = dot(Lo, d);
  if (sinEl < -0.2) { return 0.0; }
  var tv = Lo - d * sinEl;
  let tl = length(tv);
  if (tl < 1e-4) { return 1.0; }
  tv /= tl;
  let tanEl = sinEl / tl;
  let z0 = k * max(h0 - sea, 0.0);
  var sh = 1.0;
  var s = 1.5 / N;
  for (var i = 0; i < 14; i++) {
    let q = d * cos(s) + tv * sin(s);
    let lod = log2(max(s * N / 1.5708 * 0.3, 1.0));
    let zq = k * max(texDirLod(tHm, q, N, lod).x - sea, 0.0);
    let zr = z0 + s * tanEl + 0.5 * s * s;
    sh = min(sh, clamp((zr - zq) / (s * 0.035) + 0.5, 0.0, 1.0));
    if (sh <= 0.0 || zr > k * 1.2) { break; }
    s *= 1.5;
  }
  return sh;
}
fn hook_gelaendeschatten(d: vec3f, Lo: vec3f, h: f32, kN: f32, muS: f32, staerke: f32) -> f32 {
  var ts = 1.0;
  if (staerke > 0.0 && muS > -0.1) { ts = mix(1.0, terrainShadow(d, Lo, h, kN), staerke); }
  return ts;
}
`
);
var SCHATTEN_AUS = (
  /* wgsl */
  `
fn hook_gelaendeschatten(d: vec3f, Lo: vec3f, h: f32, kN: f32, muS: f32, staerke: f32) -> f32 { return 1.0; }
`
);

// vfx/felsplanet/quelle/src/rocky/shader/saum.js
var SAUM = (
  /* wgsl */
  `
fn hook_saum(col0: vec3f, cam: vec3f, dir: vec3f, b: f32, c2: f32, sun: vec3f) -> vec3f {
  var col = col0;
  // Modul \u201ESaum wie Gasriese\u201C (aus src/shaders/render.wgsl \xFCbernommen): Saum au\xDFerhalb, Schimmer am Rand
  if (U.Gr.w > 0.0) {
    let dg0 = b * b - (c2 - 1.0);
    if (dg0 <= 0.0 || -b - sqrt(max(dg0, 0.0)) < 0.0) {
      let tc = max(-b, 0.0);
      let cp = cam + dir * tc;
      let hh = length(cp) - 1.0;
      let lit = smoothstep(-0.3, 0.4, dot(normalize(cp), sun));
      col += U.Gr.rgb * exp(-max(hh, 0.0) / 0.025) * U.Gr.w * lit * 1.7;
    } else {
      let nn = normalize(cam + dir * (-b - sqrt(dg0)));
      let ndv = max(dot(nn, -dir), 1e-3);
      let rim = pow(1.0 - ndv, 3.0) * U.Gr.w * smoothstep(-0.2, 0.3, dot(nn, sun));
      col += U.Gr.rgb * rim * 1.7;
    }
  }
  return col;
}
`
);
var SAUM_AUS = (
  /* wgsl */
  `
fn hook_saum(col0: vec3f, cam: vec3f, dir: vec3f, b: f32, c2: f32, sun: vec3f) -> vec3f { return col0; }
`
);

// vfx/felsplanet/quelle/src/rocky/shader/erosion.js
var EROSION = (
  /* wgsl */
  `
// N\xE4herung des Stream-Power-Gesetzes im Rauschraum. Eine Rinnen-Oktave mit Wellenl\xE4nge \u2113 sammelt Wasser aus A \u221D \u2113^(1/0.6) (Hack), schneidet also \u221D A^m
// ein (m = 0.5): die Tiefe f\xE4llt je Oktave um 2^(\u2212m/0.6) \u2248 0.56. Die Neigung S^n (n = 1) geht als ges\xE4ttigte D\xE4mpfung tanh ein: auf flachem Grund gibt es keine
// Rinne, an steilen H\xE4ngen schneidet sie voll. Die Flie\xDFrichtung ist das steilste Gef\xE4lle der bis dahin erodierten Fl\xE4che; die Wellenfronten stehen
// quer zur H\xF6henlinie, die Rinnen laufen also hangabw\xE4rts und knicken in die schon gegrabenen Rinnen der gr\xF6beren Oktave (Zufl\xFCsse).
const ERO_STUFE: f32 = 0.56;
// Acht Gitterecken, je eine Welle cos(2\u03C0(k\xB7(q\u2212c)) + 2\u03C0\u03C6c) mit zuf\xE4lliger Phase \u03C6c, quintisch gewichtet (Summe der Gewichte 1): stetig,
// an den Zellgrenzen verschieben sich die Streifen gegeneinander (Verzweigung). R\xFCckgabe: (Wert, Gradient nach q).
fn rinnenFeld(q: vec3f, k: vec3f) -> vec4f {
  let ip = floor(q);
  let f = q - ip;
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let du = 30.0 * f * f * (f - 1.0) * (f - 1.0);
  var acc = vec4f(0.0);
  for (var j = 0; j < 8; j++) {
    let o = vec3f(f32(j & 1), f32((j >> 1) & 1), f32((j >> 2) & 1));
    let c = ip + o;
    let ph = 6.2831853 * (dot(k, q - c) + streu_01(streu_zelle(c)));
    let wv = mix(1.0 - u, u, o);
    let dw = (2.0 * o - 1.0) * du;
    let w = wv.x * wv.y * wv.z;
    let gw = vec3f(dw.x * wv.y * wv.z, wv.x * dw.y * wv.z, wv.x * wv.y * dw.z);
    let cs = cos(ph);
    let sn = sin(ph);
    acc += vec4f(w * cs, gw * cs - w * sn * 6.2831853 * k);
  }
  return acc;
}
fn octRot(o: i32) -> mat3x3f {
  let a = f32(o) * 2.39996 + 0.7;
  let b = f32(o) * 1.1 + 0.3;
  let ca = cos(a); let sa = sin(a); let cb = cos(b); let sb = sin(b);
  return mat3x3f(ca, sa, 0.0, -sa, ca, 0.0, 0.0, 0.0, 1.0) * mat3x3f(1.0, 0.0, 0.0, 0.0, cb, sb, 0.0, -sb, cb);
}
struct ErosionOut { h: f32, g: vec3f }
// Ero = (St\xE4rke K, Startfrequenz, Neigungsverst\xE4rkung, R\xFCckkopplung der gegrabenen Rinnen auf die Flie\xDFrichtung)
fn hook_erosion_karte(d: vec3f, h0: f32, gh0: vec3f, gDir: vec3f, belt: f32, sea: f32, Ero: vec4f, nOct: f32, mode: f32) -> ErosionOut {
  var h = h0;
  var gh = gh0;
  if (mode > 0.5 && Ero.x > 0.0) {
    var a = Ero.x * 0.015 * smoothstep(sea - 0.06, sea + 0.12, h) * (0.6 + 0.8 * belt);
    var f = 1.0;
    var gAcc = vec3f(0.0);
    for (var o = 0; o < 8; o++) {
      if (f32(o) >= nOct) { break; }
      let cr = cross(d, gDir + Ero.w * gAcc);
      let sl = length(cr);
      if (sl > 1e-5) {
        let t = cr / sl;
        let R = octRot(o);
        let fq = Ero.y * f;
        let e = rinnenFeld(R * (d * fq) + f32(o) * 19.19, R * t);
        let ao = a * tanh(sl * Ero.z * 0.25);
        h += ao * (e.x - 1.0);
        let ge = ao * fq * (transpose(R) * e.yzw);
        let gt = ge - d * dot(ge, d);
        gh += gt;
        gAcc += gt;
      }
      a *= ERO_STUFE;
      f *= 2.0;
    }
  }
  return ErosionOut(h, gh);
}
// Erosion geht beim Heranzoomen weiter: zwei weitere Rinnen-Oktaven entlang des \xF6rtlichen Gef\xE4lles
fn hook_erosion_nah(d: vec3f, h0: f32, g0: vec3f, sea: f32, calm: f32, pix: f32, Ero: vec2f) -> ErosionOut {
  var h = h0;
  var g = g0;
  if (Ero.x > 0.0 && h > sea) {
    var f = Ero.y;
    var a = Ero.x * 0.015 * smoothstep(sea, sea + 0.08, h) * calm;
    for (var o = 0; o < 2; o++) {
      let fade = smoothstep(3.0, 7.0, 1.0 / (f * pix));
      if (fade <= 0.0) { break; }
      let cr = cross(d, g);
      let sl = length(cr);
      if (sl > 1e-5) {
        let e = rinnenFeld(d * f + f32(o) * 7.77, cr / sl);
        let ao = a * fade * tanh(sl * 0.225);
        h += ao * (e.x - 1.0);
        let ge = ao * f * e.yzw;
        g += ge - d * dot(ge, d);
      }
      a *= ERO_STUFE;
      f *= 2.0;
    }
  }
  return ErosionOut(h, g);
}
`
);
var EROSION_AUS = (
  /* wgsl */
  `
struct ErosionOut { h: f32, g: vec3f }
fn hook_erosion_karte(d: vec3f, h0: f32, gh0: vec3f, gDir: vec3f, belt: f32, sea: f32, Ero: vec4f, nOct: f32, mode: f32) -> ErosionOut { return ErosionOut(h0, gh0); }
fn hook_erosion_nah(d: vec3f, h0: f32, g0: vec3f, sea: f32, calm: f32, pix: f32, Ero: vec2f) -> ErosionOut { return ErosionOut(h0, g0); }
`
);

// vfx/felsplanet/quelle/src/rocky/shader/fluss.js
var FLUSS_GEN = HYDRO_WARP + /* wgsl */
`
@group(0) @binding(2) var tHy: texture_2d_array<f32>;
@group(0) @binding(3) var sHy: sampler;
fn hydroAt(d: vec3f, n: f32) -> vec4f {
  let F = toFace(d, vec3f(0.0), vec3f(0.0));
  return textureSampleLevel(tHy, sHy, faceUv(F, n), F.f, 0.0);
}
struct FlussOut { h: f32, g: vec3f }
fn hook_fluss_tal(d: vec3f, h0: f32, gh0: vec3f, nHydro: f32, mode: f32) -> FlussOut {
  var h = h0;
  var gh = gh0;
  // Flusst\xE4ler: Eintiefung aus der Abflussberechnung (Karte tHy, Kanal r), an verbogener Stelle gelesen (M\xE4ander)
  if (mode > 0.5 && nHydro > 0.0) {
    let NH = nHydro;
    let dw = hydroWarp(d);
    let e = 0.6 / NH;
    let t1 = normalize(cross(d, select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(d.y) > 0.9)));
    let t2 = cross(d, t1);
    let c0 = hydroAt(dw, NH).x;
    let gx = (hydroAt(normalize(dw + t1 * e), NH).x - hydroAt(normalize(dw - t1 * e), NH).x) / (2.0 * e);
    let gy = (hydroAt(normalize(dw + t2 * e), NH).x - hydroAt(normalize(dw - t2 * e), NH).x) / (2.0 * e);
    h -= c0;
    gh -= t1 * gx + t2 * gy;
    // Flussbett: ebener Boden knapp unter dem Wasserspiegel, damit feinere Oktaven den Fluss nicht unterbrechen
    let hc = hydroAt(dw, NH);
    if (hc.z > 0.0 && hc.y > 0.0) {
      let bed = hc.y - 0.004;
      h = mix(h, min(h, bed), hc.z);
      gh *= 1.0 - 0.8 * hc.z;
    }
  }
  return FlussOut(h, gh);
}
`;
var FLUSS_GEN_AUS = (
  /* wgsl */
  `
struct FlussOut { h: f32, g: vec3f }
fn hook_fluss_tal(d: vec3f, h0: f32, gh0: vec3f, nHydro: f32, mode: f32) -> FlussOut { return FlussOut(h0, gh0); }
`
);
var FLUSS_SZENE = HYDRO_WARP + /* wgsl */
`
struct GrabenOut { depth: f32, inland: bool }
fn hook_fluss_karte(d: vec3f, nHydro: f32) -> vec4f {
  var hy = vec4f(0.0);
  if (nHydro > 0.0) { hy = texDirLod(tRiver, hydroWarp(d), nHydro, 0.0); }
  return hy;
}
fn hook_fluss_wasser(d: vec3f, pix: f32, nRiver: f32, mode: f32, depth: f32) -> f32 {
  var riverW = 0.0;
  if (nRiver > 0.0 && mode > 2.5 && depth <= 0.0) {
    let NRl = nRiver;
    riverW = smoothstep(0.3, 0.7, texDirLod(tRiverL, d, NRl, log2(max(pix * NRl / 1.5708, 1.0))).x);
  }
  return riverW;
}
fn hook_fluss_graben(hy: vec4f, h: f32, depth0: f32, nHydro: f32, mode: f32, crater: f32) -> GrabenOut {
  var o = GrabenOut(depth0, false);
  if (nHydro > 0.0 && mode > 1.5 && depth0 <= 0.0 && hy.y > h && crater < 0.5) { o.depth = hy.y - h; o.inland = true; }
  return o;
}
fn hook_fluss_farbe(d: vec3f, pix: f32, alb0: vec3f, rough0: f32, nRiver: f32, mode: f32) -> vec4f {
  var alb = alb0;
  var rough = rough0;
    if (nRiver > 0.0 && mode < 1.5) {
      let NR = nRiver;
      let rv = smoothstep(0.3, 0.7, texDirLod(tRiverL, d, NR, log2(max(pix * NR / 1.5708, 1.0))).x);
      alb = mix(alb, vec3f(0.012, 0.03, 0.04), rv);
      rough = mix(rough, 0.07, rv);
    }
  return vec4f(alb, rough);
}
`;
var FLUSS_SZENE_AUS = (
  /* wgsl */
  `
struct GrabenOut { depth: f32, inland: bool }
fn hook_fluss_karte(d: vec3f, nHydro: f32) -> vec4f { return vec4f(0.0); }
fn hook_fluss_wasser(d: vec3f, pix: f32, nRiver: f32, mode: f32, depth: f32) -> f32 { return 0.0; }
fn hook_fluss_graben(hy: vec4f, h: f32, depth0: f32, nHydro: f32, mode: f32, crater: f32) -> GrabenOut { return GrabenOut(depth0, false); }
fn hook_fluss_farbe(d: vec3f, pix: f32, alb0: vec3f, rough0: f32, nRiver: f32, mode: f32) -> vec4f { return vec4f(alb0, rough0); }
`
);

// vfx/felsplanet/quelle/src/rocky/shader/terrassen.js
var TERRASSEN = (
  /* wgsl */
  `
struct TerrOut { h: f32, g: vec3f }
fn hook_terrassen(h0: f32, g0: vec3f, mois: f32, sea: f32, st: f32) -> TerrOut {
  var h = h0;
  var g = g0;
  if (st > 0.0) {
    let T_y = mois;
    let stp = 0.022;
      let x = (h - sea) / stp + 0.25 * sin(T_y * 40.0);
      let fl = floor(x);
      let fr = x - fl;
      let w = 0.5 - 0.42 * st;
      let tt = clamp((fr - 0.5 + w) / (2.0 * w), 0.0, 1.0);
      let sm = tt * tt * (3.0 - 2.0 * tt);
      let dsm = 6.0 * tt * (1.0 - tt) / (2.0 * w);
      h = mix(h, sea + (fl + sm) * stp, st);
      g = mix(g, g * dsm, st);

  }
  return TerrOut(h, g);
}
`
);
var TERRASSEN_AUS = (
  /* wgsl */
  `
struct TerrOut { h: f32, g: vec3f }
fn hook_terrassen(h0: f32, g0: vec3f, mois: f32, sea: f32, st: f32) -> TerrOut { return TerrOut(h0, g0); }
`
);

// vfx/felsplanet/quelle/src/rocky/shader/feindetail.js
var FEINDETAIL = (
  /* wgsl */
  `
// Weitere fBm-Oktaven oberhalb der Karten-Nyquistgrenze, weich ausgeblendet unter ~3 Pixeln
fn detailNoise(d: vec3f, pix: f32, f0: f32, amp: f32) -> vec4f {
  var acc = vec4f(0.0);
  var f = f0;
  for (var i = 0; i < 5; i++) {
    let fade = smoothstep(2.0, 5.0, 1.0 / (f * pix));
    if (fade <= 0.0) { break; }
    let sn = rauschG(d * f + f32(i) * 17.31);
    let s = 1.0 - abs(sn.x);                     // Grate statt Beulen
    let gs = select(-1.0, 1.0, sn.x < 0.0) * sn.yzw;
    let a = amp / f;
    acc += vec4f((s - 0.6) * a, gs * (f * a)) * fade;
    f *= 2.0;
  }
  return acc;
}
struct DetOut { h: f32, g: vec3f }
fn hook_feindetail(d: vec3f, pix: f32, texAng: f32, h0: f32, g0: vec3f, calm: f32, amp: f32) -> DetOut {
  var h = h0;
  var g = g0;
  if (amp > 0.0) {
      let det = detailNoise(d, pix, 0.16 / texAng, amp * 0.9 * calm);
      let rug = clamp(length(g) * 0.12, 0.25, 1.6);
      h += det.x * rug;
      g += det.yzw * rug;
  }
  return DetOut(h, g);
}
`
);
var FEINDETAIL_AUS = (
  /* wgsl */
  `
struct DetOut { h: f32, g: vec3f }
fn hook_feindetail(d: vec3f, pix: f32, texAng: f32, h0: f32, g0: vec3f, calm: f32, amp: f32) -> DetOut { return DetOut(h0, g0); }
`
);

// vfx/felsplanet/quelle/src/rocky/shader/wasser.js
var WASSER = (
  /* wgsl */
  `
struct WasserOut { body: vec3f, deep: vec3f }
fn hook_wasserkoerper(F: Face, N: f32, sea: f32, depth: f32, inland: bool, nW: vec3f, Vl: vec3f, muS: f32, mois: f32, pal: i32, Esh: vec3f, klarheit: f32) -> WasserOut {
    let T = vec4f(0.0, mois, 0.0, 0.0);
    // Schelf: in K\xFCstenn\xE4he (gegl\xE4ttete H\xF6he nahe am Meeresspiegel) bleibt das Wasser flach und hell
    let hB = 0.5 * (texFaceLod(tHm, F, N, max(log2(N / 96.0), 0.0)).x + texFaceLod(tHm, F, N, max(log2(N / 256.0), 0.0)).x);
    let dEff = select(min(depth, max(sea - hB, 0.0) * 0.7 + depth * 0.1), depth * 0.6, inland);
    let z = dEff * 2500.0;
    let kap = vec3f(0.45, 0.065, 0.021) / max(klarheit, 0.05);
    let muV = max(dot(nW, Vl), 0.05);
    let muL = max(muS, 0.05);
    let Tz = exp(-kap * z * (1.0 / muV + 1.0 / muL));
    var deep = vec3f(0.004, 0.014, 0.034);
    var bed = vec3f(0.55, 0.49, 0.36);
    let body = (bed * Tz + deep * (1.0 - Tz)) * Esh * max(muS, 0.0) / PI;
    return WasserOut(body, deep);
}
`
);
var WASSER_AUS = (
  /* wgsl */
  `
struct WasserOut { body: vec3f, deep: vec3f }
fn hook_wasserkoerper(F: Face, N: f32, sea: f32, depth: f32, inland: bool, nW: vec3f, Vl: vec3f, muS: f32, mois: f32, pal: i32, Esh: vec3f, klarheit: f32) -> WasserOut {
  let deep = vec3f(0.004, 0.014, 0.034);
  return WasserOut(deep * Esh * max(muS, 0.0) / PI, deep);
}
`
);

// vfx/felsplanet/quelle/src/rocky/shader/brandung.js
var BRANDUNG = (
  /* wgsl */
  `
fn hook_brandung(col0: vec3f, d: vec3f, tm: f32, Esh: vec3f, muS: f32, skyAmb: vec3f, depth: f32, inland: bool, staerke: f32) -> vec3f {
  var col = col0;
    let zb = depth / 0.006;
    if (staerke > 0.0 && zb < 1.0 && !inland) {
      let band = 1.0 - smoothstep(0.0, 1.0, zb);
      let wv = 0.5 + 0.5 * sin(zb * 18.85 - tm * 1.3 + rausch(d * 900.0) * 2.5);
      var foam = band * smoothstep(0.55, 0.95, wv) * 0.8 + (1.0 - smoothstep(0.0, 0.12, zb)) * 0.7;
      foam *= staerke * (0.6 + 0.4 * rausch(d * 2500.0 + tm * 0.4));
      col = mix(col, vec3f(0.8) * Esh * max(muS, 0.0) / PI + skyAmb * 0.8, clamp(foam, 0.0, 1.0));
    }
  return col;
}
`
);
var BRANDUNG_AUS = (
  /* wgsl */
  `
fn hook_brandung(col0: vec3f, d: vec3f, tm: f32, Esh: vec3f, muS: f32, skyAmb: vec3f, depth: f32, inland: bool, staerke: f32) -> vec3f { return col0; }
`
);

// vfx/felsplanet/quelle/src/rocky/shader/meereis.js
var MEEREIS = (
  /* wgsl */
  `
struct EisOut { col: vec3f, alb: vec3f }
fn hook_meereis(col0: vec3f, alb0: vec3f, d: vec3f, depth: f32, pix: f32, M: mat3x3f, sun: vec3f, Esh: vec3f, skyAmb: vec3f, pal: i32) -> EisOut {
  var col = col0;
  var albOut = alb0;
  if (pal == 1) {
    let eisPlanet = U.Br.y > 0.5 && U.Br.y < 1.5;   // Vorlage Eis: das Meer ist zugefroren, nur Spalten bleiben dunkel
    let lat = abs(d.y);
    let iceN = rausch(d * 16.0) * 0.045 + rausch(d * 64.0) * 0.02;
    let ice = select(smoothstep(0.87, 0.9, lat + iceN - depth * 0.3), 1.0, eisPlanet);
    if (ice > 0.0) {
      let fadeL = smoothstep(2.0, 5.0, 1.0 / (140.0 * pix));
      var leads = 0.85;
      if (fadeL > 0.0) { leads = mix(0.85, smoothstep(0.02, 0.1, abs(rausch(d * 140.0 + 5.0))), fadeL); }
      let iceAlb = vec3f(0.72, 0.78, 0.84) * mix(0.55, 1.0, leads);
      let Ni = normalize(M * d);
      let NLi = max(dot(Ni, sun), 0.0);
      let iceCol = Esh * NLi * iceAlb / PI + iceAlb * skyAmb;
      col = mix(col, iceCol, ice);
      albOut = mix(albOut, iceAlb, ice);
    }
  }
  return EisOut(col, albOut);
}
`
);
var MEEREIS_AUS = (
  /* wgsl */
  `
struct EisOut { col: vec3f, alb: vec3f }
fn hook_meereis(col0: vec3f, alb0: vec3f, d: vec3f, depth: f32, pix: f32, M: mat3x3f, sun: vec3f, Esh: vec3f, skyAmb: vec3f, pal: i32) -> EisOut { return EisOut(col0, alb0); }
`
);

// vfx/felsplanet/quelle/src/rocky/shader/kavitaet.js
var KAVITAET = (
  /* wgsl */
  `
fn hook_kavitaet(F: Face, N: f32, lod: f32, hx: f32) -> f32 {
  let hb = texFaceLod(tHm, F, N, lod + 3.0).x;
  let cav = clamp((hx - hb) * 30.0, -1.0, 1.0);
  return clamp(1.0 + cav * 0.45, 0.45, 1.15);
}
`
);
var KAVITAET_AUS = (
  /* wgsl */
  `
fn hook_kavitaet(F: Face, N: f32, lod: f32, hx: f32) -> f32 { return 1.0; }
`
);

// vfx/felsplanet/quelle/src/rocky/shader/geomorph.js
var GEOMORPH = (
  /* wgsl */
  `
struct GeoOut { uv: vec2f, lod: f32 }
fn hook_geomorph(g: vec3f, inst: vec4f, uv0: vec2f, lod0: f32, gm: f32, dY: f32) -> GeoOut {
  var uv = uv0;
  var lod = lod0;
  if (gm > 0.5) {
    let M = modelM();
    let dist = length(U.cam.xyz - M * faceDir(i32(inst.x), uv));
    let rTile = inst.w * 1.1 * dY;
    let mk = clamp((dist / rTile - 1.3) / 0.5, 0.0, 1.0);
    uv = inst.yz + (g.xy - fract(g.xy * PATCH_G * 0.5) * (2.0 / PATCH_G) * mk) * inst.w;
    lod = max(log2(U.T.x * dist / (1.1 * dY * PATCH_G)), 0.0);
  }
  return GeoOut(uv, lod);
}
`
);
var GEOMORPH_AUS = (
  /* wgsl */
  `
struct GeoOut { uv: vec2f, lod: f32 }
fn hook_geomorph(g: vec3f, inst: vec4f, uv0: vec2f, lod0: f32, gm: f32, dY: f32) -> GeoOut { return GeoOut(uv0, lod0); }
`
);

// vfx/felsplanet/quelle/src/rocky/shader/relief.js
var RELIEF = (
  /* wgsl */
  `
fn hook_relief(d: vec3f, lod: f32, hz: f32) -> f32 {
  var disp = 0.0;
  if (hz > 0.0) { disp = hz * max(texDirLod(tHm, d, U.T.x, lod).x - U.T.z, 0.0); }
  return disp;
}
`
);
var RELIEF_AUS = (
  /* wgsl */
  `
fn hook_relief(d: vec3f, lod: f32, hz: f32) -> f32 { return 0.0; }
`
);

// vfx/felsplanet/quelle/src/rocky/shader/himmel.js
var HIMMEL_AUS = (
  /* wgsl */
  `
fn hook_himmel(dir: vec3f, pix: f32, n: f32, neb: f32, stars: f32) -> vec3f { return vec3f(0.0); }
`
);

// vfx/felsplanet/quelle/src/rocky/shader/sonne.js
var SONNE = (
  /* wgsl */
  `
fn hook_sonne(col0: vec3f, dir: vec3f, pix: f32) -> vec3f {
  var col = col0;
  let c = dot(dir, U.sun.xyz);
  let ang = acos(clamp(c, -1.0, 1.0));
  let sunR = U.Mq.w;
  let sunE = U.T.w;
  let disc = 1.0 - smoothstep(sunR - pix, sunR + pix, ang);
  let limb = sqrt(max(0.0, 1.0 - (ang / sunR) * (ang / sunR)));
  let sunCol = vec3f(1.0, 0.96, 0.9);
  col += sunCol * disc * (0.45 + 0.55 * limb) * sunE * 40.0;
  col += sunCol * sunE * (0.012 * exp(-ang / 0.02) + 0.002 * exp(-ang / 0.15));
  return col;
}
`
);
var SONNE_AUS = (
  /* wgsl */
  `
fn hook_sonne(col0: vec3f, dir: vec3f, pix: f32) -> vec3f { return col0; }
`
);

// vfx/felsplanet/quelle/src/rocky/shader/biom.js
var BIOM_ERDE = (
  /* wgsl */
  `
// Klimazonen (erd\xE4hnliche Palette, lineare Albedo). R\xFCckgabe: (Albedo, Rauigkeit)
fn earthBiome(d: vec3f, h: f32, m: f32, slope: f32, nz: f32) -> vec4f {
  // Mond (Vulkantyp 2): graue Hochl\xE4nder, dunkle Maria in den Senken des Feuchtefelds, steile H\xE4nge frisch und heller
  if (U.Vk.z > 1.5) {
    let mare = smoothstep(0.5, 0.62, m);
    let hl = vec3f(0.150, 0.145, 0.130);
    let ma = vec3f(0.062, 0.062, 0.062);
    var a = mix(hl, ma, mare) * (1.0 + 0.16 * nz);
    a *= 1.0 + 0.9 * smoothstep(0.08, 0.35, slope);
    return vec4f(a, 0.92);
  }
  let sea = U.T.z;
  let lat = abs(d.y);
  let elev = max(h - sea, 0.0);
  let eis = select(0.0, 1.0, U.Br.y > 0.5 && U.Br.y < 1.5);   // Vorlage Eis: global kalt, Schnee bis zum \xC4quator, Fels nur an steilen H\xE4ngen
  let temp = 1.0 - 1.25 * pow(lat, 1.35) - elev * 1.6 + nz * 0.08 - 1.4 * eis;
  let latDeg = asin(lat) * 57.2958;
  let circ = 0.35 * exp(-sq(latDeg / 10.0)) - 0.35 * exp(-sq((latDeg - 25.0) / 9.0)) + 0.15 * exp(-sq((latDeg - 55.0) / 12.0));
  let moist = clamp(m * 0.8 + circ + 0.08 - elev * 0.3 + nz * 0.05, 0.0, 1.0);
  let desert = mix(vec3f(0.56, 0.41, 0.25), vec3f(0.45, 0.24, 0.12), clamp(nz * 0.8 + 0.5, 0.0, 1.0));
  let steppe = vec3f(0.30, 0.26, 0.14);
  let grass = vec3f(0.12, 0.15, 0.055);
  let forest = vec3f(0.04, 0.075, 0.028);
  let jungle = vec3f(0.022, 0.055, 0.016);
  let taiga = vec3f(0.035, 0.055, 0.042);
  let tundra = vec3f(0.19, 0.18, 0.13);
  var warm = mix(desert, steppe, smoothstep(0.14, 0.3, moist));
  warm = mix(warm, grass, smoothstep(0.3, 0.46, moist));
  warm = mix(warm, forest, smoothstep(0.48, 0.64, moist));
  warm = mix(warm, jungle, smoothstep(0.66, 0.85, moist) * smoothstep(0.55, 0.85, temp));
  let cold = mix(tundra, taiga, smoothstep(0.35, 0.55, moist));
  var alb = mix(cold, warm, smoothstep(0.12, 0.38, temp));
  var rough = 0.86;
  let beach = (1.0 - smoothstep(0.002, 0.008, elev)) * smoothstep(0.1, 0.3, temp) * (1.0 - smoothstep(0.12, 0.3, slope));
  alb = mix(alb, vec3f(0.62, 0.55, 0.40), beach);
  let rk = smoothstep(0.1, 0.28, slope + elev * 0.15);
  // Gesteinsschichten weich (Sinus statt S\xE4gezahn): die harte Kante von fract() sah aus wie H\xF6henlinien
  let rock = vec3f(0.21, 0.19, 0.17) * (0.9 + 0.12 * sin(6.2832 * (h * 131.0 + nz * 0.7)));
  alb = mix(alb, rock, rk);
  rough = mix(rough, 0.6, rk);
  let sn = (1.0 - smoothstep(-0.08, 0.02, temp)) * (1.0 - smoothstep(0.3, 0.55, slope));
  alb = mix(alb, vec3f(0.86, 0.88, 0.92), sn);
  rough = mix(rough, 0.32, sn);
  return vec4f(alb, rough);
}
fn hook_biom_erde(F: Face, N: f32, lod: f32, d: vec3f, h: f32, mN: f32, g: vec3f, nz: f32) -> vec4f {
  var alb: vec3f;
  var rough: f32;
  // Bewuchs und Fels nach der Hangneigung im Gr\xF6\xDFeren, nicht nach jeder kleinen Rinne
  let Tb = texFaceLod(tHm, F, N, lod + 2.0);
  let kB = 0.075;                     // feste \xDCberh\xF6hung: Relief-Regler \xE4ndert nur das Licht, nicht den Bewuchs
  let slopeB = 1.0 - dot(normalize(d - kB * (Tb.z * F.jx + Tb.w * F.jy)), d);
  let slope0 = 1.0 - dot(normalize(d - kB * g), d);
  let eb = earthBiome(d, h, mN, mix(slope0, slopeB, 0.7), nz);
  alb = eb.rgb;
  rough = eb.a;
  return vec4f(alb, rough);
}
`
);

// vfx/felsplanet/quelle/src/rocky/shader/gebirge.js
var GEBIRGE = (
  /* wgsl */
  `
// Grat-Multifraktal nach Musgrave (1994): scharfe K\xE4mme, glatte T\xE4ler; jede Oktave gewichtet mit der vorigen
fn ridgedMF(p: vec3f, f0: f32, seed: f32) -> vec4f {
  var r = 0.0; var w = 1.0; var f = f0; var a = 1.0; var norm = 0.0;
  var g = vec3f(0.0);
  for (var i = 0; i < 10; i++) {
    if (f * 6.2832 > J.h.w) { break; }
    let sn = rauschG(p * f + octOff(seed, i));
    let s = 1.0 - abs(sn.x);
    let gs = select(-1.0, 1.0, sn.x < 0.0) * sn.yzw * f;
    let s2 = s * s;
    r += s2 * w * a;
    g += 2.0 * s * gs * w * a;
    norm += a;
    w = clamp(s2 * 1.7, 0.0, 1.0);
    f *= 2.03;
    a *= 0.5;
  }
  return vec4f(r, g) / max(norm, 1e-3);
}
struct GebirgeOut { h: f32, gh: vec3f, gDir: vec3f, belt: f32 }
fn hook_gebirge(d: vec3f, h0: f32, gh0: vec3f, gDir0: vec3f, sea: f32, mode: f32) -> GebirgeOut {
  var h = h0;
  var gh = gh0;
  var gDir = gDir0;
  var belt = 0.0;
  let Mt = J.e;
  if (mode > 0.5) {
    // Kontinente aus den unteren Oktaven, Feinrauschen ged\xE4mpft, daf\xFCr Gebirgsg\xFCrtel + Erosion
    let LC = composite(d, J.a, J.b.xy, 4);
    let hL = LC.x;
    let gL = LC.yzw - d * dot(LC.yzw, d);
    let nbG = rauschG(d * Mt.y + vec3f(J.b.y * 0.37, 5.1, 2.3));
    let nb = nbG.x;
    let gb = nbG.yzw * Mt.y;
    let bl = 1.0 - abs(nb);
    let tb = clamp((bl - 0.55) / 0.4, 0.0, 1.0);
    belt = tb * tb * (3.0 - 2.0 * tb);
    var gBelt = select(-1.0, 1.0, nb < 0.0) * gb * (6.0 * tb * (1.0 - tb) / 0.4);
    gBelt -= d * dot(gBelt, d);
    let RM = ridgedMF(d, Mt.z, J.b.y + 51.0);
    let rm = RM.x;
    let gr = RM.yzw - d * dot(RM.yzw, d);
    let landW = smoothstep(sea - 0.1, sea + 0.06, hL);
    let keep = mix(Mt.w, 0.9, belt);
    h = hL + (h - hL) * keep + landW * Mt.x * belt * (0.3 + 0.7 * rm);
    gh = gL + (gh - gL) * keep + landW * Mt.x * (gBelt * (0.3 + 0.7 * rm) + belt * 0.7 * gr);
    gDir = gL + landW * Mt.x * gBelt * 0.6;
  }
  return GebirgeOut(h, gh, gDir, belt);
}
`
);
var GEBIRGE_AUS = (
  /* wgsl */
  `
struct GebirgeOut { h: f32, gh: vec3f, gDir: vec3f, belt: f32 }
fn hook_gebirge(d: vec3f, h0: f32, gh0: vec3f, gDir0: vec3f, sea: f32, mode: f32) -> GebirgeOut { return GebirgeOut(h0, gh0, gDir0, 0.0); }
`
);

// vfx/felsplanet/quelle/src/rocky/shader/ansichten_debug.js
var ANSICHTEN_DEBUG = (
  /* wgsl */
  `
fn hook_debug_ansicht(col0: vec3f, view: i32, hy: vec4f, h: f32, mN: f32, nOut: vec3f, roughOut: f32, albOut: vec3f) -> vec3f {
  var col = col0;
  if (view == 6) { col = vec3f(hy.x * 20.0, select(0.0, 1.0, hy.y > h), hy.z) * 0.3; }
  if (view == 1) { col = vec3f(clamp(h, 0.0, 1.0)) * 0.3; }
  else if (view == 2) { col = vec3f(mN) * 0.3; }
  else if (view == 3) { col = (nOut * 0.5 + 0.5) * 0.3; }
  else if (view == 4) { col = vec3f(roughOut) * 0.3; }
  else if (view == 5) { col = albOut * 0.6; }
  return col;
}
`
);
var ANSICHTEN_DEBUG_AUS = (
  /* wgsl */
  `
fn hook_debug_ansicht(col0: vec3f, view: i32, hy: vec4f, h: f32, mN: f32, nOut: vec3f, roughOut: f32, albOut: vec3f) -> vec3f { return col0; }
`
);

// vfx/felsplanet/quelle/src/rocky/shader/jdecl.js
var JDECL = (
  /* wgsl */
  `
struct Jb { a: vec4f, b: vec4f, c: vec4f, d: vec4f, e: vec4f, f: vec4f, g: vec4f, h: vec4f,
  v: vec4f,    // v: Baustein Vulkane: Dichte, Seed, Typ, -
  r: vec4f }   // r: Baustein Fl\xFCsse: Gr\xF6\xDFe der Hydro-Karte (0 = keine), -, -, -
@group(0) @binding(0) var<uniform> J: Jb;
`
);

// vfx/felsplanet/quelle/src/rocky/shader/karte_feld.js
var KARTE_FELD = (
  /* wgsl */
  `
@group(0) @binding(1) var dst: texture_storage_2d_array<rgba16float, write>;
fn octOff(seed: f32, i: i32) -> vec3f { return (streu33(vec3f(seed * 0.1373, f32(i) * 1.7311 + 3.1, seed * 0.0719 + 11.0)) - 0.5) * 120.0; }
// Oktaven nur bis zur Nyquist-Grenze der Karte, der Rest kommt live im Pixel.
fn octFor(frq: f32) -> i32 {
  if (J.f.x < 0.5) { return 16; }
  return clamp(i32(floor(log2(J.h.w * frq / 6.2832))) + 1, 2, 16);
}
// fBm: \u03A3 Rauschen(p\xB72\u2071/frq)\xB7\xBD/2\u2071, danach Kontrast \xD72; Grat: \u03A3 (1 \u2212 |Rauschen|)\xB7\xBD/2\u2071, hoch 4. R\xFCckgabe: (Wert, Gradient)
fn fbm(p: vec3f, frq: f32, seed: f32, ridged: bool, oct: i32) -> vec4f {
  var n = 0.0;
  var gain = 1.0;
  var g = vec3f(0.0);
  for (var i = 0; i < 16; i++) {
    if (i >= oct) { break; }
    let q = p * (gain / frq) + octOff(seed, i);
    let sn = rauschG(q);
    var s = sn.x * 0.5 + 0.5;
    var gi = sn.yzw * 0.5;
    if (ridged) { s = 1.0 - abs(sn.x); gi = sn.yzw * select(-1.0, 1.0, sn.x < 0.0); }
    n += s * 0.5 / gain;
    g += gi * (0.5 / frq);
    gain *= 2.0;
  }
  if (ridged) { let n3 = n * n * n; g *= 4.0 * n3; n *= n3; }
  else { n = (n - 0.5) * 2.0 + 0.5; g *= 2.0; }
  return vec4f(n, g);
}
fn composite(p: vec3f, prm: vec4f, px: vec2f, cap: i32) -> vec4f {
  let ty = px.x;
  let seed = px.y;
  let r1 = ty > 1.5;
  let r2 = (ty > 0.5 && ty < 1.5) || ty > 2.5;
  let A = fbm(p, prm.x, seed + 11.437, r1, min(octFor(prm.x), cap));
  let B = fbm(p, prm.y, seed + 93.483, r2, min(octFor(prm.y), cap));
  let C = fbm(p, prm.z, seed + 23.675, false, min(octFor(prm.z), min(cap, 6)));
  let k = 1.0 + 3.0 * prm.w;
  let tm = (C.x - 0.5) * k + 0.5;
  let tt = clamp(tm, 0.0, 1.0);
  let gt = select(vec3f(0.0), C.yzw * k, tm > 0.0 && tm < 1.0);
  return vec4f(mix(A.x, B.x, tt), mix(A.yzw, B.yzw, tt) + (B.x - A.x) * gt);
}
`
);

// vfx/felsplanet/quelle/src/rocky/shader/karte_haupt.js
var KARTE_HAUPT = (
  /* wgsl */
  `
@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let px = vec2f(gid.xy) + J.h.xy;
  if (px.x >= J.g.x || px.y >= J.g.y) { return; }
  let N = J.h.w;
  let face = i32(J.h.z);
  let uv = px / (N - 1.0);
  let B = faceBasis(face);
  let st = tan((uv * 2.0 - 1.0) * QPI);
  let P = B.em + st.x * B.ex + st.y * B.ey;
  let il = inverseSqrt(dot(P, P));
  let d = P * il;
  let sea = J.f.z;
  let mode = J.f.x;
  let HC = composite(d, J.a, J.b.xy, 16);
  let MC = composite(d, J.c, J.b.zw, 16);
  var h = HC.x;
  var gh = HC.yzw;
  let m = MC.x;
  gh -= d * dot(gh, d);
  var gDir = gh;
  let gbg = hook_gebirge(d, h, gh, gDir, sea, mode);
  h = gbg.h;
  gh = gbg.gh;
  gDir = gbg.gDir;
  let belt = gbg.belt;
  // Vulkane vor der Erosion: die Rinnen laufen dann strahlenf\xF6rmig die Flanken hinab
  if (mode > 0.5 && J.v.x > 0.0) {
    let Vc = hook_vulkan_hoehe(d, J.v.x, J.v.y, J.v.z);
    h += Vc.x;
    let gv = Vc.yzw - d * dot(Vc.yzw, d);
    gh += gv;
    gDir += gv;
  }
  let er = hook_erosion_karte(d, h, gh, gDir, belt, sea, J.d, J.f.y, mode);
  h = er.h;
  gh = er.g;
  let fl = hook_fluss_tal(d, h, gh, J.r.x, mode);
  h = fl.h;
  gh = fl.g;
  // Gradient in Seitenkoordinaten (\u2202h/\u2202u, \u2202h/\u2202v) speichern
  let dPu = (B.ex - d * dot(d, B.ex)) * il * (2.0 * QPI * (1.0 + st.x * st.x));
  let dPv = (B.ey - d * dot(d, B.ey)) * il * (2.0 * QPI * (1.0 + st.y * st.y));
  textureStore(dst, vec2u(px), face, vec4f(h, m, dot(gh, dPu), dot(gh, dPv)));
}
`
);

// vfx/felsplanet/quelle/src/rocky/shader/gen.js
var GEN = JDECL + KARTE_FELD + KARTE_HAUPT;

// vfx/felsplanet/quelle/src/rocky/shader/cloudgen.js
var CLOUDGEN = JDECL + /* wgsl */
`
@group(0) @binding(1) var dst: texture_storage_2d_array<rgba8unorm, write>;
@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let px = vec2f(gid.xy) + J.h.xy;
  if (px.x >= J.g.x || px.y >= J.g.y) { return; }
  let seed = J.a.x;
  let face = i32(J.h.z);
  let d = faceDir(face, px / (J.h.w - 1.0));
  let p = d * vec3f(2.3, 3.8, 2.3) + seed;      // nord-s\xFCd gestaucht: Wolkenb\xE4nder ziehen sich ost-westlich
  let w = vec3f(fbmR(p + 1.3, 4), fbmR(p + 7.1, 4), fbmR(p + 3.7, 4));
  // Fronten: lange, gebogene Wolkenb\xE4nder entlang der Kammlinien eines tieffrequenten Rauschens
  let fa = pow(max(1.0 - abs(rausch(d * vec3f(1.1, 1.8, 1.1) + w * 0.7 + seed + 13.0)), 0.0), 5.0);
  let fb = pow(max(1.0 - abs(rausch(d * vec3f(1.1, 1.8, 1.1) + w.yzx * 0.7 + seed + 41.0)), 0.0), 5.0);
  // Gro\xDFwetterlage: weite klare Hochdruckgebiete neben gro\xDFen Wolkenfeldern
  let wa = fbmR(d * vec3f(1.3, 2.0, 1.3) + w * 0.5 + seed + 7.0, 4);
  let wb = fbmR(d * vec3f(1.3, 2.0, 1.3) + w.zxy * 0.5 + seed + 29.0, 4);
  let A = fbmR(p + w * 1.2, 8) * 0.75 + wa * 0.7 + fa * 0.2 - 0.07;
  let B = fbmR(p * 1.07 + w.zxy * 1.2 + 21.0, 8) * 0.75 + wb * 0.7 + fb * 0.2 - 0.07;
  let Dt = fbmR(d * vec3f(17.0, 26.0, 17.0) + w * 2.0 + seed * 1.3, 6) * 0.9 + 0.5;
  textureStore(dst, vec2u(px), face, clamp(vec4f(A * 0.8 + 0.5, B * 0.8 + 0.5, 0.0, Dt), vec4f(0.0), vec4f(1.0)));
}
`;

// vfx/felsplanet/quelle/src/rocky/shader/trans.js
var TRANS = JDECL + /* wgsl */
`
@group(0) @binding(1) var dst: texture_storage_2d<rgba16float, write>;
// Durchl\xE4ssigkeit bis zum oberen Rand, Tabelle \xFCber (H\xF6he, Richtung) nach Bruneton (2017)
@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= 256u || gid.y >= 64u) { return; }
  let x = vec2f(gid.xy) / vec2f(255.0, 63.0);
  let R = J.a.x;
  let Rt = J.a.y;
  let H = sqrt(Rt * Rt - R * R);
  let rho = H * x.y;
  let r = sqrt(rho * rho + R * R);
  let dmin = Rt - r;
  let dmax = rho + H;
  let dd = dmin + x.x * (dmax - dmin);
  var mu = 1.0;
  if (dd > 0.0) { mu = clamp((H * H - rho * rho - dd * dd) / (2.0 * r * dd), -1.0, 1.0); }
  var od = vec3f(0.0);
  let dx = dd / 64.0;
  for (var i = 0; i <= 64; i++) {
    let s = f32(i) * dx;
    let ri = sqrt(s * s + 2.0 * r * mu * s + r * r);
    let hh = max(ri - R, 0.0);
    let w = select(1.0, 0.5, i == 0 || i == 64);
    od += w * dx * (J.b.xyz * exp(-hh / J.a.z) + vec3f(J.b.w) * exp(-hh / J.a.w) + J.c.xyz * max(0.0, 1.0 - abs(hh - J.d.x) / J.d.y));
  }
  textureStore(dst, vec2u(gid.xy), vec4f(exp(-od), 1.0));
}
`;

// vfx/felsplanet/quelle/src/rocky/shader/mip.js
var MIP = (fmt) => (
  /* wgsl */
  `
@group(0) @binding(0) var src: texture_2d_array<f32>;
@group(0) @binding(1) var dst: texture_storage_2d_array<${fmt}, write>;
@compute @workgroup_size(8, 8, 1)
fn main(@builtin(global_invocation_id) g: vec3u) {
  let n = textureDimensions(dst);
  if (g.x >= n.x || g.y >= n.y) { return; }
  let p = vec2i(g.xy) * 2;
  let l = i32(g.z);
  let c = textureLoad(src, p, l, 0) + textureLoad(src, p + vec2i(1, 0), l, 0) + textureLoad(src, p + vec2i(0, 1), l, 0) + textureLoad(src, p + vec2i(1, 1), l, 0);
  textureStore(dst, vec2i(g.xy), l, c * 0.25);
}
`
);

// vfx/felsplanet/quelle/src/rocky/shader/udecl.js
var UDECL = (
  /* wgsl */
  `
struct Uf {
  vp: mat4x4f, ivp: mat4x4f,
  m0: vec4f, m1: vec4f, m2: vec4f,       // Planetendrehung (Spalten)
  cam: vec4f,    // Kamera, Zeit
  sun: vec4f,    // Sonnenrichtung, Sonnenst\xE4rke
  At: vec4f,     // R, R_oben, H_Rayleigh, H_Mie
  BR: vec4f,     // \u03B2_Rayleigh, \u03B2_Mie
  BO: vec4f,     // \u03B2_Ozon, \u03B2_Mie,ext
  Oz: vec4f,     // Ozon-H\xF6he, -Breite, Mie-g, Schritte
  O: vec4f,      // Material (nicht belegt)
  W: vec4f,      // Wasser: Wellen, Klarheit, Brandung, -
  L: vec4f,      // Land: Relief-Sch\xE4rfe, Glanz, Feindetail, Terrassen
  L2: vec4f,     // Gel\xE4ndeschatten, Himmelslicht, -, -
  Mq: vec4f,     // Feuchte-Normierung (2), Sonnenlicht, Sonnenradius
  EroRt: vec4f,  // Erosion zur Laufzeit: St\xE4rke, Startfrequenz
  Cl: vec4f,     // Bedeckung, Phase (Zeit/Periode), Wind, Schattenst\xE4rke
  Cl2: vec4f,    // H\xF6he, starre Drehung, Dichte/Deckkraft, Modus
  T: vec4f,      // N Gel\xE4nde, N Wolken, Meeresspiegel, Sonnenst\xE4rke Hintergrund
  Md: vec4f,     // Modus, Palette, Anzeige, Nebel fertig
  Bg: vec4f,     // Nebel, Sterne, N Nebel, -
  Glow: vec4f,
  Fin: vec4f,    // Belichtung, \xDCberstrahlung, Filmkurve, -
  Fl: vec4f,     // Sonne auf dem Bild (uv), St\xE4rke, Seitenverh\xE4ltnis
  cyc: array<vec4f, 6>,   // Wirbel: Mittelpunkt, Drehwinkel im Zentrum (Vorzeichen = Drehsinn)
  cycB: array<vec4f, 6>,  // Radius, Lebensphase 0..1, Auge (tropischer Wirbelsturm), -
  Gr: vec4f,     // Modul Saum wie Gasriese: Farbe, St\xE4rke (0 = aus)
  Wl: vec4f,     // Baustein Wellen: St\xE4rke (0 = aus), -, -, -
  Sh: vec4f,     // Baustein Gel\xE4ndeschatten: St\xE4rke (0 = aus), -, -, -
  Vk: vec4f,     // Baustein Vulkane: Dichte, Seed, Typ (0 normal, 1 Super), Kraterf\xFCllung (1 Wasser, 0 leer)
  Te: vec4f,     // Baustein Terrassen: St\xE4rke (0 = aus), -, -, -
  Fd: vec4f,     // Baustein Feindetail: St\xE4rke (0 = aus), -, -, -
  Rv: vec4f,     // Baustein Fl\xFCsse: Gr\xF6\xDFe Hydro-Karte (0 = aus), Gr\xF6\xDFe Linienkarte (0 = aus), Modus (0 aus, 1 Linien v23, 2 eingegraben, 3 Wasserlinien), -
  Br: vec4f,     // Baustein Brandung: St\xE4rke (0 = aus), -, -, -
}
@group(0) @binding(0) var<uniform> U: Uf;
@group(0) @binding(1) var samp: sampler;
@group(0) @binding(2) var tHm: texture_2d_array<f32>;
@group(0) @binding(3) var tBiome: texture_2d<f32>;
@group(0) @binding(4) var tCloud: texture_2d_array<f32>;
@group(0) @binding(5) var tNeb: texture_2d_array<f32>;
@group(0) @binding(6) var tTrans: texture_2d<f32>;
@group(0) @binding(7) var tRiver: texture_2d_array<f32>;
@group(0) @binding(8) var tRiverL: texture_2d_array<f32>;   // Flusslinien wie v23
fn modelM() -> mat3x3f { return mat3x3f(U.m0.xyz, U.m1.xyz, U.m2.xyz); }
struct VO { @builtin(position) pos: vec4f, @location(0) uv: vec2f }
// Bildschirmf\xFCllendes Dreieck; uv wie in GL (y nach oben), Texturen werden mit (u, 1 \u2212 v) gelesen
@vertex fn vsFull(@builtin(vertex_index) vi: u32) -> VO {
  let p = vec2f(f32((vi << 1u) & 2u), f32(vi & 2u));
  var o: VO;
  o.pos = vec4f(p * 2.0 - 1.0, 0.0, 1.0);
  o.uv = p;
  return o;
}
`
);

// vfx/felsplanet/quelle/src/rocky/shader/atmo.js
var ATMO = (
  /* wgsl */
  `
fn transmittance(r0: f32, mu: f32) -> vec3f {
  let R = U.At.x;
  let Rt = U.At.y;
  let r = clamp(r0, R, Rt);
  let H = sqrt(Rt * Rt - R * R);
  let rho = sqrt(max(r * r - R * R, 0.0));
  let disc = r * r * (mu * mu - 1.0) + Rt * Rt;
  let d = max(-r * mu + sqrt(max(disc, 0.0)), 0.0);
  let dmin = Rt - r;
  let dmax = rho + H;
  var uv = vec2f((d - dmin) / max(dmax - dmin, 1e-6), rho / H);
  uv = vec2f(0.5 / 256.0, 0.5 / 64.0) + uv * vec2f(255.0 / 256.0, 63.0 / 64.0);
  return textureSampleLevel(tTrans, samp, uv, 0.0).rgb;
}
// Sonnenlicht an einem Punkt: Luftweg + Planetenschatten mit weichem Rand (Sonnenscheibe)
fn sunTrans(r: f32, mu: f32) -> vec3f {
  let muH = -sqrt(max(1.0 - (U.At.x * U.At.x) / (r * r), 0.0));
  return transmittance(r, mu) * smoothstep(muH - 0.006, muH + 0.006, mu);
}
fn hook_luft_sonne(r: f32, mu: f32) -> vec3f { return sunTrans(r, mu); }
fn hook_luft_durchlass(r: f32, mu: f32) -> vec3f { return transmittance(r, mu); }
`
);
var ATMO_AUS = (
  /* wgsl */
  `
fn hook_luft_sonne(r: f32, mu: f32) -> vec3f {
  let muH = -sqrt(max(1.0 - (U.At.x * U.At.x) / (r * r), 0.0));
  return vec3f(smoothstep(muH - 0.006, muH + 0.006, mu));
}
fn hook_luft_durchlass(r: f32, mu: f32) -> vec3f { return vec3f(1.0); }
`
);
var ATMO_POST = (
  /* wgsl */
  `
fn hook_luft_streuung(col: vec3f, cam: vec3f, dir: vec3f, b: f32, c2: f32, sun: vec3f, fp: vec2f) -> vec4f {
  let R = U.At.x;
  let Rt = U.At.y;
  let disc = b * b - (c2 - Rt * Rt);
  if (disc <= 0.0) { return vec4f(col, 1.0); }
  let sq0 = sqrt(disc);
  let t0 = max(-b - sq0, 0.0);
  var t1 = -b + sq0;
  let dg = b * b - (c2 - R * R);
  if (dg > 0.0) { let tg = -b - sqrt(dg); if (tg > 0.0) { t1 = min(t1, tg); } }
  if (t1 <= t0) { return vec4f(col, 1.0); }
  let NS = i32(U.Oz.w);
  let dt = (t1 - t0) / f32(NS);
  let jit = flimmer(fp);
  let BR = U.BR.xyz;
  let BO = U.BO.xyz;
  var od = vec3f(0.0);
  var sR = vec3f(0.0);
  var sM = vec3f(0.0);
  for (var i = 0; i < 64; i++) {
    if (i >= NS) { break; }
    let tt = t0 + (f32(i) + jit) * dt;
    let p = cam + dir * tt;
    let r = length(p);
    let hh = max(r - R, 0.0);
    let dR = exp(-hh / U.At.z);
    let dM = exp(-hh / U.At.w);
    let dO = max(0.0, 1.0 - abs(hh - U.Oz.x) / U.Oz.y);
    let ext = BR * dR + vec3f(U.BO.w) * dM + BO * dO;
    let Tv = exp(-(od + ext * dt * 0.5));
    let Ts = sunTrans(r, dot(p, sun) / r);
    sR += Tv * Ts * dR * dt;
    sM += Tv * Ts * dM * dt;
    od += ext * dt;
  }
  let mu = dot(dir, sun);
  let pR = 3.0 / (16.0 * PI) * (1.0 + mu * mu);
  let g = U.Oz.z;
  let pM = 3.0 / (8.0 * PI) * ((1.0 - g * g) * (1.0 + mu * mu)) / ((2.0 + g * g) * pow(max(1.0 + g * g - 2.0 * g * mu, 1e-4), 1.5));
  let Ls = U.sun.w * (sR * BR * pR + sM * U.BR.w * pM);
  return vec4f(col * exp(-od) + Ls, 1.0);
}
`
);
var ATMO_POST_AUS = (
  /* wgsl */
  `
fn hook_luft_streuung(col: vec3f, cam: vec3f, dir: vec3f, b: f32, c2: f32, sun: vec3f, fp: vec2f) -> vec4f { return vec4f(col, 1.0); }
`
);

// vfx/felsplanet/quelle/src/rocky/shader/patch.js
var PATCH_G = 32;

// vfx/felsplanet/quelle/src/rocky/shader/scene_vertex.js
var SCENE_VERTEX = (
  /* wgsl */
  `
const PATCH_G = ${PATCH_G}.0;
@group(1) @binding(0) var<uniform> D: vec4f;   // Radius, LOD im Vertex-Shader, Relief-H\xF6he (Verschiebung), Relief-H\xF6he (f\xFCr Wolken)
struct PV { @builtin(position) pos: vec4f, @location(0) obj: vec3f, @location(1) world: vec3f }
@vertex fn vsPlanet(@location(0) aPos: vec3f) -> PV {
  let d = normalize(aPos);
  let disp = hook_relief(d, D.y, D.z);
  let p = d * (D.x + disp);
  var o: PV;
  o.obj = d;
  o.world = modelM() * p;
  o.pos = U.vp * vec4f(o.world, 1.0);
  return o;
}

// Gel\xE4nde-Kacheln (Quadtree wie CDLOD, Strugar 2009): pro Kachel ein Gitter, fein nahe der Kamera.
// Rand-Sch\xFCrzen (skirt) verdecken die Spalten zwischen Kacheln verschiedener Stufe.
// Geomorphing (Strugar 2009): nahe der Grenze zur gr\xF6beren Kachel wandern die ungeraden Gitterpunkte auf die Linie
// ihrer Nachbarn, und die Mipmap-Stufe h\xE4ngt nur vom Abstand ab. So haben Nachbarkacheln an der Naht dieselbe H\xF6he.
@vertex fn vsPatch(@location(0) g: vec3f, @location(1) inst: vec4f) -> PV {
  // D.w: Gel\xE4nde-Netz 0 = wie v23 (Mipmap-Stufe je Kachelgr\xF6\xDFe), 1 = Geomorphing (Versuch v24)
  var uv = inst.yz + g.xy * inst.w;
  var lod = max(log2(U.T.x * inst.w / PATCH_G), 0.0);
  let geo = hook_geomorph(g, inst, uv, lod, D.w, D.y);
  uv = geo.uv;
  lod = geo.lod;
  let d = faceDir(i32(inst.x), uv);
  let disp = hook_relief(d, lod, D.z);
  let p = d * (D.x + disp - g.z * (0.02 * inst.w + D.z * 0.3));
  var o: PV;
  o.obj = d;
  o.world = modelM() * p;
  o.pos = U.vp * vec4f(o.world, 1.0);
  return o;
}
`
);

// vfx/felsplanet/quelle/src/rocky/shader/scene_hilfen.js
var SCENE_HILFEN = (
  /* wgsl */
  `
fn ggxD(NH: f32, a: f32) -> f32 { let a2 = a * a; let d = NH * NH * (a2 - 1.0) + 1.0; return a2 / (PI * d * d); }
fn smithVis(NL: f32, NV: f32, a: f32) -> f32 {
  let a2 = a * a;
  let gv = NL * sqrt(a2 + (1.0 - a2) * NV * NV);
  let gl = NV * sqrt(a2 + (1.0 - a2) * NL * NL);
  return 0.5 / max(gv + gl, 1e-5);
}
fn toLin(c: vec3f) -> vec3f { return pow(max(c, vec3f(0.0)), vec3f(2.2)); }
fn luma(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }


// Horizontverfolgung zur Sonne \xFCber die H\xF6henkarte (weiche Schatten)
`
);

// vfx/felsplanet/quelle/src/rocky/shader/scene_planet.js
var SCENE_PLANET = (
  /* wgsl */
  `
@fragment fn fsPlanet(vin: PV) -> @location(0) vec4f {
  let d = normalize(vin.obj);
  let ddx = dpdx(d);
  let ddy = dpdy(d);
  let N = U.T.x;
  let sea = U.T.z;
  let F = toFace(d, ddx, ddy);
  let T = texFace(tHm, F, N);
  var h = T.x;
  var g = T.z * F.jx + T.w * F.jy;
  let pix = max(max(length(ddx), length(ddy)), 1e-6);
  let lod = log2(max(pix * N / 1.5708, 1.0));
  let M = modelM();
  let Mi = transpose(M);
  let sun = U.sun.xyz;
  let Lo = Mi * sun;
  let Vw = normalize(U.cam.xyz - vin.world);
  let muS = dot(d, Lo);
  let view = i32(U.Md.z);


  // ============================== Verbessert ==============================
  let pal = i32(U.Md.y);
  let mN = clamp((T.y - U.Mq.x) / max(U.Mq.y - U.Mq.x, 1e-3), 0.0, 1.0);
  let texAng = 1.5708 / N;
  // Flusskarte (r Eintiefung, g Wasserspiegel, b Flussbett) an verbogener Stelle, wie beim Eingraben
  let hy = hook_fluss_karte(d, U.Rv.x);
  let calm = 1.0 - hy.z * step(1.5, U.Rv.z);                            // im Flussbett keine Feinrillen und keine Detail-Oktaven
  let fd = hook_feindetail(d, pix, texAng, h, g, calm, U.Fd.x);
  h = fd.h;
  g = fd.g;
  g -= d * dot(g, d);
  let er = hook_erosion_nah(d, h, g, sea, calm, pix, U.EroRt.xy);
  h = er.h;
  g = er.g;
  var depth = sea - h;
  // Flussmodus 3: dieselben Linien wie v23, aber als Wasser mit Wellen und Glitzern wie das Meer
  let riverW = hook_fluss_wasser(d, pix, U.Rv.y, U.Rv.z, depth);
  // Fl\xFCsse und Seen: Wasser, wo das Gel\xE4nde unter dem berechneten Spiegel liegt (Ufer pixelgenau aus der H\xF6he)
  var inland = false;
  // Kraterf\xFCllung: Kratersee oder leer (Vk.w: 1 = Wasser, 0 = leer)
  var crater = 0.0;
  if (U.Vk.x > 0.0 && U.Vk.w < 0.5 && depth <= 0.0 && h > sea + 0.03) { crater = hook_vulkan_krater(d, U.Vk.x, U.Vk.y, U.Vk.z); }
  // Flussmodus (L2.z): 2 = eingegraben mit Wasserspiegel; 1 = Linien wie v23 (nur Farbe, Gel\xE4nde unber\xFChrt)
  let gr = hook_fluss_graben(hy, h, depth, U.Rv.x, U.Rv.z, crater);
  depth = gr.depth;
  if (gr.inland) { inland = true; }
  if (riverW > 0.5) { depth = 0.02 * riverW; inland = true; }
  let water = depth > 0.0;
  if (!water) {
    let te = hook_terrassen(h, g, T.y, sea, U.Te.x);
    h = te.h;
    g = te.g;
  }
  let kN = U.L.x * 0.06;                           // \xDCberh\xF6hung f\xFCr Normalen und Schatten
  let nL = normalize(d - kN * g);
  let slope = 1.0 - dot(nL, d);
  let nz = rausch(d * 23.0 + 3.7) * 0.6 + rausch(d * 97.0) * 0.25;

  // Licht an diesem Ort: Sonne durch die Luft, Wolken- und Gel\xE4ndeschatten
  let E = hook_luft_sonne(U.At.x, muS) * U.sun.w;
  let cs = hook_wolken_schatten(d, Lo, muS, lod);
  let ts = hook_gelaendeschatten(d, Lo, h, kN, muS, U.Sh.x);
  let Esh = E * cs * ts;
  let up = M * d;
  let day = smoothstep(-0.12, 0.25, muS);
  let skyAmb = select(vec3f(0.30, 0.45, 0.75), vec3f(0.30), U.Vk.z > 1.5) * U.L2.y * 0.25 * day * U.sun.w * hook_luft_durchlass(U.At.x, max(muS, 0.05));

  var col: vec3f;
  var albOut = vec3f(0.0);
  var roughOut = 0.0;
  var nOut = nL;
  if (water) {
    // Wellen: Neigungen aus animiertem Rauschen; was unter ein Pixel f\xE4llt, wird Rauigkeit (Toksvig/Cox\u2013Munk)
    let tm = U.cam.w;
    let wo = hook_wellen(d, tm, pix, U.Wl.x);
    let gw = wo.gw;
    let varSub = wo.varSub;
    let nW = normalize(d - gw);
    nOut = nW;
    let alpha = sqrt(0.0064 + wo.rau + varSub * 2.0);
    let Nn = normalize(M * nW);
    let V = Vw;
    let L = sun;
    let Hh = normalize(V + L);
    let NV = max(dot(Nn, V), 1e-3);
    let NL = max(dot(Nn, L), 0.0);
    let NH = max(dot(Nn, Hh), 0.0);
    let VH = max(dot(V, Hh), 0.0);
    let Fv = 0.02 + 0.98 * pow(1.0 - NV, 5.0);
    let Fs = 0.02 + 0.98 * pow(1.0 - VH, 5.0);
    let spec = Esh * (ggxD(NH, alpha) * smithVis(NL, NV, alpha) * Fs * NL);
    // Himmel spiegeln
    let Rw = reflect(-V, Nn);
    let ru = clamp(dot(Rw, up), 0.0, 1.0);
    let sky = mix(vec3f(0.55, 0.65, 0.8), vec3f(0.12, 0.28, 0.65), sqrt(ru)) * E * 0.05;
    let wkb = hook_wasserkoerper(F, N, sea, depth, inland, nW, Mi * V, muS, T.y, pal, Esh, U.W.y);
    let deep = wkb.deep;
    let body = wkb.body;
    col = (1.0 - Fv) * body + Fv * sky + spec;
    col = hook_brandung(col, d, tm, Esh, muS, skyAmb, depth, inland, U.Br.x);
    col += deep * skyAmb * 0.5;
    albOut = deep;
    roughOut = alpha;
    let ei = hook_meereis(col, albOut, d, depth, pix, M, sun, Esh, skyAmb, pal);
    col = ei.col;
    albOut = ei.alb;
    if (U.Br.y > 1.5) {   // Vorlage Lava: statt Meer eine Schmelze mit Krustenplatten
      let lv = vorlageLava(d, tm, pix);
      col = lv.alb * Esh * max(muS, 0.0) / PI + lv.alb * skyAmb + lv.glut;
      albOut = lv.alb;
      roughOut = 0.8;
    }
  } else {
    var alb: vec3f;
    var rough: f32;
    let be = hook_biom_erde(F, N, lod, d, h, mN, g, nz);
    alb = be.rgb;
    rough = be.a;
    if (U.Br.y > 1.5) {   // Vorlage Lava: dunkler Basalt
      alb = mix(vec3f(0.045, 0.040, 0.040), vec3f(0.095, 0.080, 0.070), clamp(nz * 0.5 + 0.5, 0.0, 1.0));
      rough = 0.9;
    }
    // Fl\xFCsse wie in v23: weiche Maske mit Mipmaps, Wasser dunkel und glatt, spiegelt Himmel und Sonne
    let fc = hook_fluss_farbe(d, pix, alb, rough, U.Rv.y, U.Rv.z);
    alb = fc.rgb;
    rough = fc.a;
    let ao = hook_kavitaet(F, N, lod, T.x);
    rough = clamp(rough * (1.0 - 0.55 * U.L.y), 0.08, 1.0);
    let Nn = normalize(M * nL);
    let V = Vw;
    let L = sun;
    let Hh = normalize(V + L);
    let NL = max(dot(Nn, L), 0.0);
    let NV = max(dot(Nn, V), 1e-3);
    let NH = max(dot(Nn, Hh), 0.0);
    let VH = max(dot(V, Hh), 0.0);
    let a = rough * rough;
    let Fs = 0.04 + 0.96 * pow(1.0 - VH, 5.0);
    let diff = alb * (1.0 - Fs) / PI;
    let spec = vec3f(ggxD(NH, a) * smithVis(NL, NV, a) * Fs);
    col = Esh * NL * (diff + spec);
    col += alb * skyAmb * ao * (0.6 + 0.4 * dot(nL, d));
    albOut = alb;
    roughOut = rough;
    if (U.Br.y > 1.5) { col += vorlageLava(d, U.cam.w, pix).glut * (1.0 - smoothstep(0.0, 0.1, h - sea)) * 0.6; }   // Glutadern im Tiefland
  }
  col = hook_debug_ansicht(col, view, hy, h, mN, nOut, roughOut, albOut);
  return vec4f(col, 1.0);
}
`
);

// vfx/felsplanet/quelle/src/rocky/shader/scene_hintergrund.js
var SCENE_HINTERGRUND = (
  /* wgsl */
  `
// ---- Hintergrund: gemeinsamer Himmel (src/sky), dazu die Sonne
@fragment fn fsBg(vin: VO) -> @location(0) vec4f {
  let w = U.ivp * vec4f(vin.uv * 2.0 - 1.0, 1.0, 1.0);
  let dir = normalize(w.xyz / w.w - U.cam.xyz);
  let pix = max(length(fwidth(dir)), 1e-5);
  var col = hook_himmel(dir, pix, select(0.0, U.Bg.z, U.Md.w > 0.5), U.Bg.x, U.Bg.y);
  col = hook_sonne(col, dir, pix);
  return vec4f(col, 1.0);
}
`
);

// vfx/felsplanet/quelle/src/rocky/shader/scene.js
var SCENE = SCENE_VERTEX + SCENE_HILFEN + SCENE_PLANET + SCENE_HINTERGRUND;

// vfx/felsplanet/quelle/src/rocky/shader/post.js
var POST = (
  /* wgsl */
  `
@group(1) @binding(0) var<uniform> Pp: vec4f;          // Texelgr\xF6\xDFe, Schwelle, erste Stufe
@group(1) @binding(1) var tSrc: texture_2d<f32>;
@group(1) @binding(2) var tSrc2: texture_2d<f32>;
fn tuvOf(uv: vec2f) -> vec2f { return vec2f(uv.x, 1.0 - uv.y); }
fn flimmer(p: vec2f) -> f32 { return streu_01(streu_3u(vec3u(vec2u(p), 0u))); }   // Pixel-Zufall (eigener Ganzzahl-Hash) f\xFCr Strahlverschiebung und Ausgabe-Rauschen
@fragment fn fsComp(vin: VO) -> @location(0) vec4f {
  var col = textureSampleLevel(tSrc, samp, tuvOf(vin.uv), 0.0).rgb;
  let w = U.ivp * vec4f(vin.uv * 2.0 - 1.0, 1.0, 1.0);
  let cam = U.cam.xyz;
  let sun = U.sun.xyz;
  let dir = normalize(w.xyz / w.w - cam);
  let b = dot(cam, dir);
  let c2 = dot(cam, cam);
  col = hook_saum(col, cam, dir, b, c2, sun);
  return hook_luft_streuung(col, cam, dir, b, c2, sun, vin.pos.xy);
}
fn filmkurve(x: vec3f) -> vec3f { return x * (1.0 + x / 16.0) / (1.0 + x); }
@fragment fn fsFinal(vin: VO) -> @location(0) vec4f {
  let uv = tuvOf(vin.uv);
  var c = textureSampleLevel(tSrc, samp, uv, 0.0).rgb;
  c = hook_bloom(c, uv);
  c = hook_blende(c, vin.uv);
  c *= U.Fin.x;
  if (U.Fin.z > 0.5) { c = pow(clamp(filmkurve(c), vec3f(0.0), vec3f(1.0)), vec3f(1.0 / 2.2)); }
  else { c = clamp(c, vec3f(0.0), vec3f(1.0)); }
  c += (flimmer(vin.pos.xy + vec2f(0.37)) - 0.5) / 255.0;
  return vec4f(c, 1.0);
}
`
);

// vfx/felsplanet/quelle/src/rocky/zustand/zustand.js
function createZustand(Q, coarse) {
  const randomSeed = () => String(Math.floor(1e7 + Math.random() * 89999999));
  const hashSeed = /^#?(\d{3,12})$/.exec(location.hash);
  const MSAA_Q = Number(new URLSearchParams(location.search).get("msaa")) === 4 ? 4 : 1;
  const S = {
    seed: Q.get("seed") || (hashSeed ? hashSeed[1] : randomSeed()),
    style: "plus",
    res: Number(Q.get("res")) || (coarse ? 1024 : 2048),
    palette: "earth",
    vorlage: 0,
    // 0 Gestein, 1 Eis, 2 Lava (Baustein Vorlagen)
    sea: -1,
    // -1 = Wert des Planeten (aus dem Seed)
    // Material (Standardwerte der Beleuchtung)
    nscale: 1,
    rough: 0.8,
    metal: 0.5,
    sunI: 1.6,
    ambient: 0.22,
    glow: 0.6,
    cloudOpO: 0.6,
    // Land, Wasser, Wolken, Luft
    waves: 1,
    clarity: 1,
    foam: 0.7,
    bump: 1.5,
    relief: 0.018,
    erosion: 1,
    terrace: 0,
    detail: 1,
    shadows: 1,
    gloss: 0.75,
    exposure: 1,
    ambientP: 0.35,
    cloudOp: 1,
    cloudH: 0.012,
    wind: 1,
    cloudShadow: 0.8,
    atmo: 1,
    thick: 2.5,
    haze: 1,
    bloom: 0.6,
    // gemeinsam
    sunAz: -58,
    sunEl: 12,
    cover: 0.5,
    nebula: 1,
    stars: 1,
    flare: 0.5,
    mwWidth: 1,
    mwCore: 1,
    mwDust: 1,
    mwHii: 1,
    rotate: true,
    spin: 1.2,
    spinZoom: 1,
    volcanoes: 0.15,
    volcanoOn: true,
    volcanoType: 0,
    rivers: 3,
    riverAmount: 1,
    mesh: 0,
    craterFill: 1,
    profile: "full",
    modWaves: true,
    modClouds: true,
    modShadows: true,
    modAtmo: true,
    modRim: false,
    rimStr: 0.35,
    modBloom: true,
    modFlare: true,
    modWaterBody: true,
    modIce: true,
    modCavity: true,
    modSun: true,
    modMountains: true,
    tilt: 23,
    fov: 36,
    view: 0,
    quality: -1,
    msaa: MSAA_Q,
    moon: Q.get("body") === "moon" ? 1 : 0
  };
  if (S.moon) Object.assign(S, {
    sea: 0,
    modClouds: false,
    modAtmo: false,
    modWaves: false,
    modWaterBody: false,
    modIce: false,
    modRim: false,
    rivers: 0,
    erosion: 0,
    foam: 0,
    volcanoOn: true,
    volcanoType: 2,
    craterFill: 0,
    volcanoes: 0.5,
    cover: 0,
    spin: 0.15,
    sunEl: 10,
    modBloom: false,
    modFlare: false,
    modCavity: false
  });
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) S.rotate = false;
  const DEF = { ...S };
  const numQ = (k) => {
    const v = Q.get(k);
    if (v !== null && v !== "" && !isNaN(Number(v)) && k in S) S[k] = Number(v);
  };
  for (const k of Object.keys(S)) if (typeof S[k] === "number" && k !== "res") numQ(k);
  const cloudRes = Number(Q.get("cres")) || (coarse ? 512 : 2048);
  const nebRes = Number(Q.get("nres")) || (coarse ? 512 : 2048);
  return { S, DEF, randomSeed, cloudRes, nebRes };
}

// vfx/felsplanet/quelle/src/rocky/logik/zufall.js
function textHash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
function streu32(v) {
  let h = Math.imul(v + 797793047 >>> 0, 2100009551);
  h = Math.imul(h ^ h >>> 15, 1318176419);
  h = Math.imul(h ^ h >>> 13, 3010105133);
  return (h ^ h >>> 16) >>> 0;
}
var streu01 = (v) => (streu32(v) >>> 8) / 16777216;
function rng(seed) {
  const s = streu32(textHash(String(seed)));
  let n = 0;
  return () => streu01(s + Math.imul(++n, 2654435769) >>> 0);
}
var clamp = (x, a, b) => Math.min(b, Math.max(a, x));
function planetParams(seed) {
  const R = rng(seed + "|planet");
  const rr = (a, b) => a + (b - a) * R();
  const field = () => ({ res1: rr(0.35, 1.2), res2: rr(0.2, 1), resMix: rr(0.3, 1.1), mixScale: rr(0.5, 1), type: Math.floor(rr(0, 4)) });
  return {
    noiseSeed: rr(0, 400),
    h: field(),
    m: field(),
    water: rr(0.3, 0.72),
    // Wasseranteil
    cloudSeed: rr(0, 400),
    cloudCover: rr(0.16, 0.36),
    nebSeed: rr(0, 400),
    nebHue: R(),
    nebHue2: R(),
    nebSat: rr(0.45, 0.9),
    nebBright: rr(0.5, 1.2),
    moistM: rr(0.8, 1.2),
    mountains: rr(0.18, 0.34),
    beltFreq: rr(1.1, 1.9)
  };
}

// vfx/felsplanet/quelle/src/rocky/logik/wuerfel.js
var BASIS = [
  [[0, 0, -1], [0, 1, 0], [1, 0, 0]],
  [[0, 0, 1], [0, 1, 0], [-1, 0, 0]],
  [[1, 0, 0], [0, 0, -1], [0, 1, 0]],
  [[1, 0, 0], [0, 0, 1], [0, -1, 0]],
  [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  [[-1, 0, 0], [0, 1, 0], [0, 0, -1]]
];
var faceDirJS = (f, u, v) => {
  const [ex, ey, em] = BASIS[f];
  const s = Math.tan((u * 2 - 1) * Math.PI / 4), t2 = Math.tan((v * 2 - 1) * Math.PI / 4);
  const x = em[0] + s * ex[0] + t2 * ey[0], y = em[1] + s * ex[1] + t2 * ey[1], z = em[2] + s * ex[2] + t2 * ey[2];
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
};
var QP = Math.PI / 4;
function toFaceJS(d) {
  let best = 0, bv = -2;
  for (let f = 0; f < 6; f++) {
    const em = BASIS[f][2];
    const v = em[0] * d[0] + em[1] * d[1] + em[2] * d[2];
    if (v > bv) {
      bv = v;
      best = f;
    }
  }
  return [best, ...faceUvJS(best, d)];
}
function faceUvJS(f, d) {
  const [ex, ey, em] = BASIS[f];
  const z = em[0] * d[0] + em[1] * d[1] + em[2] * d[2];
  const x = ex[0] * d[0] + ex[1] * d[1] + ex[2] * d[2], y = ey[0] * d[0] + ey[1] * d[1] + ey[2] * d[2];
  return [(Math.atan2(x, z) / QP + 1) / 2, (Math.atan2(y, z) / QP + 1) / 2];
}
var f32h = new Float32Array(1);
var u32h = new Uint32Array(f32h.buffer);
function toHalf(v) {
  f32h[0] = v;
  const x = u32h[0], sgn = x >>> 16 & 32768;
  let e = (x >>> 23 & 255) - 112, m = x & 8388607;
  if (e <= 0) return sgn;
  if (e >= 31) return sgn | 31743;
  return sgn | e << 10 | m >>> 13;
}
var half = (x) => {
  const e = x >> 10 & 31, m = x & 1023, sg = x & 32768 ? -1 : 1;
  return e === 0 ? sg * m * 5960464477539063e-23 : e === 31 ? sg * 65504 : sg * (1 + m / 1024) * Math.pow(2, e - 15);
};

// vfx/felsplanet/quelle/src/rocky/fluesse/fluesse.js
function createFluesse(ext) {
  const { S, RS, coarse, mipLevels, tagged, makeCtx, dispatch, genParams, genBG, tileParams } = ext;
  let riverToken = 0;
  async function buildRiverLines() {
    if (!ext.device || !RS.river) return;
    const token = ++riverToken;
    if (S.rivers !== 1 && S.rivers !== 3) {
      RS.nRiver = 0;
      return;
    }
    const n = coarse ? 256 : 512, NR = coarse ? 1024 : 2048;
    const mode = 1, ero = S.erosion;
    const tx = ext.device.createTexture({ size: [n, n, 6], format: "rgba16float", usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_SRC });
    const bg = genBG(tx.createView({ dimension: "2d-array" }));
    const enc = ext.device.createCommandEncoder();
    const ctx = makeCtx(enc);
    for (let f = 0; f < 6; f++) dispatch(ctx, ext.P.gen, bg, tileParams(genParams(mode, n, ero), f, 0, 0, n, n, n), n / 8, n / 8);
    const rb = ext.device.createBuffer({ size: n * 8 * n * 6, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    enc.copyTextureToBuffer({ texture: tx }, { buffer: rb, bytesPerRow: n * 8, rowsPerImage: n }, [n, n, 6]);
    ext.device.queue.submit([enc.finish()]);
    await rb.mapAsync(GPUMapMode.READ);
    const hb = new Uint16Array(rb.getMappedRange().slice(0));
    rb.unmap();
    rb.destroy();
    tx.destroy();
    if (token !== riverToken) return;
    const C = 6 * n * n, sea = ext.seaH;
    const H = new Float32Array(C), rain = new Float32Array(C);
    for (let i = 0; i < C; i++) {
      H[i] = half(hb[i * 4]);
      rain[i] = 0.4 + clamp((half(hb[i * 4 + 1]) - ext.moistQ[0]) / (ext.moistQ[1] - ext.moistQ[0] + 1e-6), 0, 1.2);
    }
    const n1 = n - 1;
    const idx = (f, i, j) => (f * n + j) * n + i;
    const nb = (f, i, j, di, dj) => {
      const a = i + di, b = j + dj;
      if (a >= 0 && a <= n1 && b >= 0 && b <= n1) return idx(f, a, b);
      const [g, u, v] = toFaceJS(faceDirJS(f, a / n1, b / n1));
      return idx(g, clamp(Math.round(u * n1), 0, n1), clamp(Math.round(v * n1), 0, n1));
    };
    const hk = new Float32Array(C + 8), hv = new Int32Array(C + 8);
    let hn = 0;
    const push = (k, v) => {
      let i = hn++;
      while (i > 0) {
        const p = i - 1 >> 1;
        if (hk[p] <= k) break;
        hk[i] = hk[p];
        hv[i] = hv[p];
        i = p;
      }
      hk[i] = k;
      hv[i] = v;
    };
    const pop = () => {
      const v = hv[0], k = hk[--hn], x = hv[hn];
      let i = 0;
      for (; ; ) {
        let c = 2 * i + 1;
        if (c >= hn) break;
        if (c + 1 < hn && hk[c + 1] < hk[c]) c++;
        if (hk[c] >= k) break;
        hk[i] = hk[c];
        hv[i] = hv[c];
        i = c;
      }
      hk[i] = k;
      hv[i] = x;
      return v;
    };
    const down = new Int32Array(C).fill(-2), fill = new Float32Array(C), order = new Int32Array(C);
    let seeds = 0;
    for (let c = 0; c < C; c++) if (H[c] < sea) {
      down[c] = -1;
      fill[c] = H[c];
      push(H[c], c);
      seeds++;
    }
    if (!seeds) {
      let m2 = 0;
      for (let c = 1; c < C; c++) if (H[c] < H[m2]) m2 = c;
      down[m2] = -1;
      fill[m2] = H[m2];
      push(H[m2], m2);
    }
    let on = 0;
    const DI = [1, -1, 0, 0, 1, 1, -1, -1], DJ = [0, 0, 1, -1, 1, -1, 1, -1];
    while (hn) {
      const c = pop();
      order[on++] = c;
      const f = c / (n * n) | 0, r = c - f * n * n, j = r / n | 0, i = r - j * n;
      for (let k = 0; k < 8; k++) {
        const q = nb(f, i, j, DI[k], DJ[k]);
        if (down[q] !== -2) continue;
        down[q] = c;
        fill[q] = Math.max(H[q], fill[c] + 1e-7);
        push(fill[q], q);
      }
    }
    const acc = new Float32Array(C), up = new Int32Array(C).fill(-1);
    for (let c = 0; c < C; c++) if (H[c] >= sea) acc[c] = rain[c];
    for (let k = on - 1; k >= 0; k--) {
      const c = order[k], d = down[c];
      if (d < 0 || H[c] < sea) continue;
      acc[d] += acc[c];
      if (up[d] < 0 || acc[c] > acc[up[d]]) up[d] = c;
    }
    if (token !== riverToken) return;
    const T = C * 15e-5 / Math.max(S.riverAmount, 0.05), sc = (NR - 1) / n1;
    const mask = new Uint8Array(6 * NR * NR);
    const jit = (c) => [(streu01(c) - 0.5) * 0.7, (streu01(c + 7919) - 0.5) * 0.7];
    const posOn = (f, c) => {
      const g = c / (n * n) | 0, r = c - g * n * n, j = r / n | 0, i = r - j * n;
      const J = jit(c);
      if (g === f) return [(i + J[0]) * sc, (j + J[1]) * sc];
      const [u, v] = faceUvJS(f, faceDirJS(g, i / n1, j / n1));
      return [u * n1 * sc, v * n1 * sc];
    };
    const stamp = (f, x, y, w) => {
      const R = Math.ceil(w + 1.5), base = f * NR * NR;
      const x0 = Math.max(0, Math.floor(x - R)), x1 = Math.min(NR - 1, Math.ceil(x + R));
      const y0 = Math.max(0, Math.floor(y - R)), y1 = Math.min(NR - 1, Math.ceil(y + R));
      for (let py = y0; py <= y1; py++) for (let px = x0; px <= x1; px++) {
        const v = clamp(w + 0.5 - Math.hypot(px - x, py - y), 0, 1) * 255;
        const o = base + py * NR + px;
        if (v > mask[o]) mask[o] = v;
      }
    };
    const wK = NR / 2048;
    for (let c = 0; c < C; c++) {
      if (H[c] < sea || acc[c] < T || down[c] < 0) continue;
      const f = c / (n * n) | 0;
      const Pc = posOn(f, c), Pd = posOn(f, down[c]);
      const u = up[c];
      const Pa = u >= 0 && acc[u] >= T ? posOn(f, u) : Pc;
      const A = [(Pa[0] + Pc[0]) / 2, (Pa[1] + Pc[1]) / 2], B = [(Pc[0] + Pd[0]) / 2, (Pc[1] + Pd[1]) / 2];
      const w0 = clamp(0.55 * Math.sqrt(acc[c] / T), 0.7, 5) * wK;
      const w1 = clamp(0.55 * Math.sqrt(acc[down[c]] / T), 0.7, 5) * wK;
      const len = Math.hypot(A[0] - Pc[0], A[1] - Pc[1]) + Math.hypot(B[0] - Pc[0], B[1] - Pc[1]);
      const steps = Math.max(2, Math.ceil(len / 0.7));
      for (let s = 0; s <= steps; s++) {
        const t2 = s / steps, a = (1 - t2) * (1 - t2), b = 2 * t2 * (1 - t2), e = t2 * t2;
        stamp(f, a * A[0] + b * Pc[0] + e * B[0], a * A[1] + b * Pc[1] + e * B[1], w0 + (w1 - w0) * t2 * 0.5);
      }
    }
    if (token !== riverToken) return;
    const levels = mipLevels(NR);
    const tex = tagged(ext.device.createTexture({ size: [NR, NR, 6], format: "r8unorm", mipLevelCount: levels, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST }));
    let cur = mask, m = NR;
    for (let l = 0; l < levels; l++) {
      const bpr = Math.max(256, m);
      for (let f = 0; f < 6; f++) {
        let data = cur.subarray(f * m * m, (f + 1) * m * m);
        if (bpr !== m) {
          const pad = new Uint8Array(bpr * m);
          for (let y = 0; y < m; y++) pad.set(data.subarray(y * m, y * m + m), y * bpr);
          data = pad;
        }
        ext.device.queue.writeTexture({ texture: tex, mipLevel: l, origin: [0, 0, f] }, data, { bytesPerRow: bpr, rowsPerImage: m }, [m, m, 1]);
      }
      if (m === 1) break;
      const h2 = m >> 1, nx = new Uint8Array(6 * h2 * h2);
      for (let f = 0; f < 6; f++) for (let y = 0; y < h2; y++) for (let x = 0; x < h2; x++) {
        const o = f * m * m + 2 * y * m + 2 * x;
        nx[f * h2 * h2 + y * h2 + x] = cur[o] + cur[o + 1] + cur[o + m] + cur[o + m + 1] + 2 >> 2;
      }
      cur = nx;
      m = h2;
    }
    const old = RS.river;
    RS.river = tex;
    RS.nRiver = NR;
    if (old) setTimeout(() => old.destroy(), 500);
  }
  async function buildHydro(token) {
    RS.nHydro = 0;
    RS.hydro = RS.hydroNone;
    const n = coarse ? 256 : 512, NH = coarse ? 512 : 1024;
    const tx = ext.device.createTexture({ size: [n, n, 6], format: "rgba16float", usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_SRC });
    const bg = genBG(tx.createView({ dimension: "2d-array" }));
    const enc = ext.device.createCommandEncoder();
    const ctx = makeCtx(enc);
    for (let f = 0; f < 6; f++) dispatch(ctx, ext.P.gen, bg, tileParams(genParams(1, n, S.erosion), f, 0, 0, n, n, n), n / 8, n / 8);
    const rb = ext.device.createBuffer({ size: n * 8 * n * 6, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    enc.copyTextureToBuffer({ texture: tx }, { buffer: rb, bytesPerRow: n * 8, rowsPerImage: n }, [n, n, 6]);
    ext.device.queue.submit([enc.finish()]);
    await rb.mapAsync(GPUMapMode.READ);
    const hb = new Uint16Array(rb.getMappedRange().slice(0));
    rb.unmap();
    rb.destroy();
    tx.destroy();
    if (token !== ext.genToken) return;
    if (S.rivers !== 2) return;
    const C = 6 * n * n, sea = ext.seaH, n1 = n - 1, nn = n * n;
    const H = new Float32Array(C), rain = new Float32Array(C), dirs = new Float32Array(C * 3);
    for (let f = 0; f < 6; f++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const c = f * nn + j * n + i, d = faceDirJS(f, i / n1, j / n1);
      dirs.set(d, c * 3);
      const h = half(hb[c * 4]);
      H[c] = h;
      const moist = clamp((half(hb[c * 4 + 1]) - ext.moistQ[0]) / (ext.moistQ[1] - ext.moistQ[0] + 1e-6), 0, 1);
      const lat = Math.abs(d[1]);
      const temp = 1 - 1.25 * Math.pow(lat, 1.35) - Math.max(h - sea, 0) * 1.6;
      rain[c] = (0.15 + moist) * clamp((temp + 0.02) / 0.15, 0, 1);
    }
    const nb = (f, i, j, di, dj) => {
      const a = i + di, b = j + dj;
      if (a >= 0 && a <= n1 && b >= 0 && b <= n1) return f * nn + b * n + a;
      const [g, u, v] = toFaceJS(faceDirJS(f, a / n1, b / n1));
      return g * nn + clamp(Math.round(v * n1), 0, n1) * n + clamp(Math.round(u * n1), 0, n1);
    };
    const hk = new Float32Array(C + 8), hv = new Int32Array(C + 8);
    let hn = 0;
    const push = (k, v) => {
      let i = hn++;
      while (i > 0) {
        const p = i - 1 >> 1;
        if (hk[p] <= k) break;
        hk[i] = hk[p];
        hv[i] = hv[p];
        i = p;
      }
      hk[i] = k;
      hv[i] = v;
    };
    const pop = () => {
      const v = hv[0], k = hk[--hn], x = hv[hn];
      let i = 0;
      for (; ; ) {
        let c = 2 * i + 1;
        if (c >= hn) break;
        if (c + 1 < hn && hk[c + 1] < hk[c]) c++;
        if (hk[c] >= k) break;
        hk[i] = hk[c];
        hv[i] = hv[c];
        i = c;
      }
      hk[i] = k;
      hv[i] = x;
      return v;
    };
    const down = new Int32Array(C).fill(-2), fill = new Float32Array(C), fillE = new Float32Array(C), order = new Int32Array(C);
    let seeds = 0;
    for (let c = 0; c < C; c++) if (H[c] < sea) {
      down[c] = -1;
      fill[c] = fillE[c] = sea;
      push(H[c], c);
      seeds++;
    }
    if (!seeds) {
      let m = 0;
      for (let c = 1; c < C; c++) if (H[c] < H[m]) m = c;
      down[m] = -1;
      fill[m] = fillE[m] = H[m];
      push(H[m], m);
    }
    let on = 0;
    const DI = [1, -1, 0, 0, 1, 1, -1, -1], DJ = [0, 0, 1, -1, 1, -1, 1, -1];
    while (hn) {
      const c = pop();
      order[on++] = c;
      const f = c / nn | 0, r = c - f * nn, j = r / n | 0, i = r - j * n;
      for (let k = 0; k < 8; k++) {
        const q = nb(f, i, j, DI[k], DJ[k]);
        if (down[q] !== -2) continue;
        down[q] = c;
        fill[q] = Math.max(H[q], fill[c]);
        fillE[q] = Math.max(H[q], fillE[c] + 2e-6);
        push(fillE[q], q);
      }
    }
    const acc = new Float32Array(C);
    for (let c = 0; c < C; c++) if (H[c] >= sea) acc[c] = rain[c];
    for (let k = on - 1; k >= 0; k--) {
      const c = order[k], d = down[c];
      if (d >= 0 && H[c] >= sea) acc[d] += acc[c];
    }
    if (token !== ext.genToken) return;
    const T = C * 4e-5 / Math.max(S.riverAmount, 0.05);
    const cellA = QP * 2 / n1;
    const sc = (NH - 1) / n1;
    const D = new Float32Array(6 * NH * NH), W = new Float32Array(6 * NH * NH), CH = new Float32Array(6 * NH * NH), best = new Float32Array(6 * NH * NH).fill(1e9);
    const NN = NH * NH;
    const jit = (c) => [(streu01(c) - 0.5) * 0.6, (streu01(c + 7919) - 0.5) * 0.6];
    const posOn = (f, c) => {
      const g = c / nn | 0, r = c - g * nn, j = r / n | 0, i = r - j * n;
      if (g === f) {
        const J = jit(c);
        return [(i + J[0]) * sc, (j + J[1]) * sc];
      }
      const [u, v] = faceUvJS(f, dirs.subarray(c * 3, c * 3 + 3));
      return [u * n1 * sc, v * n1 * sc];
    };
    const stamp = (f, x, y, wb, dep, lvl) => {
      const Rr = Math.ceil(wb + 1), base = f * NN;
      const x0 = Math.max(0, Math.floor(x - Rr)), x1 = Math.min(NH - 1, Math.ceil(x + Rr));
      const y0 = Math.max(0, Math.floor(y - Rr)), y1 = Math.min(NH - 1, Math.ceil(y + Rr));
      for (let py = y0; py <= y1; py++) for (let px = x0; px <= x1; px++) {
        const q = Math.hypot(px - x, py - y) / wb;
        if (q >= 1) continue;
        const o = base + py * NH + px;
        const prof = (1 - q * q) * (1 - q * q);
        if (dep * prof > D[o]) D[o] = dep * prof;
        if (q < best[o]) {
          best[o] = q;
          W[o] = lvl;
        }
        const ch = 1 - Math.min(Math.max((q - 0.3) / 0.25, 0), 1);
        if (ch > CH[o]) CH[o] = ch;
      }
    };
    const geo = (a) => {
      const q = a / T;
      return { wb: clamp(2.6 * Math.pow(q, 0.5), 2.2, 16) * (NH / 1024) * (512 / n), dep: clamp(0.012 * Math.pow(q, 0.4), 0.01, 0.05), wd: clamp(4e-3 * Math.pow(q, 0.4), 3e-3, 0.02) };
    };
    const lakeMin = T * 0.05;
    const isLake = new Uint8Array(C);
    for (let c = 0; c < C; c++) if (H[c] >= sea && fill[c] > H[c] + 15e-4 && acc[c] >= lakeMin) isLake[c] = 1;
    for (let c = 0; c < C; c++) {
      if (H[c] < sea || acc[c] < T || down[c] < 0) continue;
      if (isLake[c]) continue;
      const f = c / nn | 0, dn = down[c];
      const Pc = posOn(f, c), Pd = posOn(f, dn);
      let up = -1, ua = 0;
      const fr = c - f * nn, jj = fr / n | 0, ii = fr - jj * n;
      for (let k = 0; k < 8; k++) {
        const q = nb(f, ii, jj, DI[k], DJ[k]);
        if (down[q] === c && acc[q] > ua) {
          ua = acc[q];
          up = q;
        }
      }
      const Pa = up >= 0 && ua >= T ? posOn(f, up) : Pc;
      const A = [(Pa[0] + Pc[0]) / 2, (Pa[1] + Pc[1]) / 2], B = [(Pc[0] + Pd[0]) / 2, (Pc[1] + Pd[1]) / 2];
      const g0 = geo(acc[c]), g1 = geo(Math.max(acc[dn], acc[c]));
      const l0 = fillE[c] - g0.dep + g0.wd, l1 = dn >= 0 && H[dn] < sea ? sea : fillE[dn] - g1.dep + g1.wd;
      const len = Math.hypot(A[0] - Pc[0], A[1] - Pc[1]) + Math.hypot(B[0] - Pc[0], B[1] - Pc[1]);
      const steps = Math.max(2, Math.ceil(len / 0.8));
      for (let s = 0; s <= steps; s++) {
        const t2 = s / steps, a = (1 - t2) * (1 - t2), b = 2 * t2 * (1 - t2), e = t2 * t2, m = t2 * 0.5;
        stamp(
          f,
          a * A[0] + b * Pc[0] + e * B[0],
          a * A[1] + b * Pc[1] + e * B[1],
          g0.wb + (g1.wb - g0.wb) * m,
          g0.dep + (g1.dep - g0.dep) * m,
          Math.min(l0, l0 + (l1 - l0) * m)
        );
      }
    }
    for (let c = 0; c < C; c++) {
      if (!isLake[c]) continue;
      const f = c / nn | 0, r = c - f * nn, j = r / n | 0, i = r - j * n;
      const cx = i * sc, cy = j * sc, rr = sc * 1.2;
      for (let py = Math.max(0, Math.floor(cy - rr)); py <= Math.min(NH - 1, Math.ceil(cy + rr)); py++)
        for (let px = Math.max(0, Math.floor(cx - rr)); px <= Math.min(NH - 1, Math.ceil(cx + rr)); px++) {
          const o = f * NN + py * NH + px;
          if (fill[c] > W[o]) {
            W[o] = fill[c];
            best[o] = 0;
            CH[o] = 0;
          }
        }
    }
    if (token !== ext.genToken) return;
    const data = new Uint16Array(6 * NN * 4);
    for (let o = 0; o < 6 * NN; o++) {
      data[o * 4] = toHalf(D[o]);
      data[o * 4 + 1] = toHalf(W[o]);
      data[o * 4 + 2] = toHalf(CH[o]);
    }
    const tex = tagged(ext.device.createTexture({ size: [NH, NH, 6], format: "rgba16float", usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST }));
    for (let f = 0; f < 6; f++) ext.device.queue.writeTexture({ texture: tex, origin: [0, 0, f] }, data.subarray(f * NN * 4, (f + 1) * NN * 4), { bytesPerRow: NH * 8, rowsPerImage: NH }, [NH, NH, 1]);
    RS.hydro = tex;
    RS.nHydro = NH;
  }
  return { buildRiverLines, buildHydro };
}

// vfx/felsplanet/quelle/src/rocky/ressourcen/ressourcen.js
function createRessourcen(ext) {
  const { J_SLOTS, J_STRIDE, ubuf, RS, tagged, texArray, mipLevels, cloudRes, nebRes, genBG, lvl0, arrView, patchGrid, PATCH_G: PATCH_G2, cubeSphere, coarse } = ext;
  function initResources() {
    ext.samp = ext.device.createSampler({ magFilter: "linear", minFilter: "linear", mipmapFilter: "linear", maxAnisotropy: 8, addressModeU: "clamp-to-edge", addressModeV: "clamp-to-edge" });
    ext.jBuf = ext.device.createBuffer({ size: J_SLOTS * J_STRIDE, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    ext.uBuf = ubuf(ext.uData.byteLength);
    ext.dPlanet = ubuf(16);
    ext.dCloud = ubuf(16);
    ext.ppDummy = ubuf(16);
    RS.hmPrev = tagged(texArray(RS.nPrev, "rgba16float", mipLevels(RS.nPrev), GPUTextureUsage.COPY_SRC));
    RS.cloud = texArray(cloudRes, "rgba8unorm", mipLevels(cloudRes));
    RS.neb = texArray(nebRes, "rgba16float", 1);
    RS.trans = ext.device.createTexture({ size: [256, 64], format: "rgba16float", usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING });
    RS.biome = ext.device.createTexture({ size: [512, 512], format: "rgba8unorm", usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT });
    const g = (lay, tx) => ext.device.createBindGroup({ layout: lay, entries: [{ binding: 0, resource: { buffer: ext.jBuf, size: 160 } }, { binding: 1, resource: tx }] });
    RS.hydroNone = tagged(ext.device.createTexture({ size: [1, 1, 6], format: "rgba16float", usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST }));
    RS.hydro = RS.hydroNone;
    RS.nHydro = 0;
    RS.river = tagged(ext.device.createTexture({ size: [1, 1, 6], format: "r8unorm", usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST }));
    RS.nRiver = 0;
    RS.bgGenPrev = genBG(lvl0(RS.hmPrev));
    RS.bgCloudGen = g(ext.L.gen8, lvl0(RS.cloud));
    RS.bgNebGen = g(ext.L.gen16, arrView(RS.neb));
    RS.bgTrans = g(ext.L.trans, RS.trans.createView());
    RS.bgDrawPlanet = ext.device.createBindGroup({ layout: ext.L.draw, entries: [{ binding: 0, resource: { buffer: ext.dPlanet } }] });
    RS.bgDrawCloud = ext.device.createBindGroup({ layout: ext.L.draw, entries: [{ binding: 0, resource: { buffer: ext.dCloud } }] });
    RS.views = { cloud: arrView(RS.cloud), neb: arrView(RS.neb), trans: RS.trans.createView(), biome: RS.biome.createView() };
    RS.shown = RS.hmPrev;
    RS.nShown = RS.nPrev;
    ext.meshPlanet = patchGrid(PATCH_G2);
    ext.meshCloud = cubeSphere(coarse ? 48 : 72);
  }
  function mainGroup() {
    const key = RS.shown.fgpId + ":" + RS.hydro.fgpId + ":" + RS.river.fgpId;
    if (RS.mainKey === key) return RS.mainBG;
    RS.mainKey = key;
    RS.mainBG = ext.device.createBindGroup({ layout: ext.L.main, entries: [
      { binding: 0, resource: { buffer: ext.uBuf } },
      { binding: 1, resource: ext.samp },
      { binding: 2, resource: arrView(RS.shown) },
      { binding: 3, resource: RS.views.biome },
      { binding: 4, resource: RS.views.cloud },
      { binding: 5, resource: RS.views.neb },
      { binding: 6, resource: RS.views.trans },
      { binding: 7, resource: arrView(RS.hydro) },
      { binding: 8, resource: arrView(RS.river) }
    ] });
    return RS.mainBG;
  }
  return { initResources, mainGroup };
}

// vfx/felsplanet/quelle/src/rocky/shader/vorlage.js
var VORLAGE = (
  /* wgsl */
  `
struct LavaOut { alb: vec3f, glut: vec3f }
// relative Strahldichte der Schmelze bei T (Kelvin), 1 = gr\xFCner Kanal bei 1500 K
fn planckRGB(T: f32) -> vec3f {
  let l = vec3f(610e-9, 550e-9, 465e-9);
  let c1 = 1.191042972e-16;
  let c2 = 1.438776877e-2;
  let l5 = l * l * l * l * l;
  let b = c1 / (l5 * (exp(min(c2 / (l * T), vec3f(80.0))) - 1.0));
  let bRef = c1 / (l5.y * (exp(c2 / (l.y * 1500.0)) - 1.0));
  return b / bRef;
}
fn vorlageLava(d: vec3f, tm: f32, pix: f32) -> LavaOut {
  let fluss = vec3f(tm * 0.004, 0.0, tm * 0.003);
  let f2 = smoothstep(2.0, 5.0, 1.0 / (23.0 * pix));
  let f3 = smoothstep(2.0, 5.0, 1.0 / (71.0 * pix));
  let n1 = rausch(d * 7.0 + fluss);
  let n2 = rausch(d * 23.0 - fluss * 2.0 + 5.0);
  let n3 = rausch(d * 71.0 + 9.0);
  let riss1 = 1.0 - smoothstep(0.0, 0.07, abs(n1));
  let riss2 = (1.0 - smoothstep(0.0, 0.1, abs(n2))) * f2 * 0.75;
  let riss = max(riss1, riss2);
  let T = 1000.0 + 550.0 * pow(riss, 1.5);
  let kruste = vec3f(0.036, 0.031, 0.030) * (0.75 + 0.5 * mix(0.0, n3, f3));
  return LavaOut(kruste, planckRGB(T) * 4.0 * smoothstep(0.02, 0.2, riss));
}
`
);

// vfx/felsplanet/quelle/src/rocky/shader/krater.js
var KRATER = (
  /* wgsl */
  `
const MOND_KM = 1737.4;
const REL_E = 0.018;
// Profil in t = r/R (R = Kraterradius): R\xFCckgabe (H\xF6he in Radien, d/dt)
fn kraterProfil(t: f32, dRad: f32, rimRad: f32, komplex: f32, peak: f32) -> vec2f {
  var h = 0.0;
  var dh = 0.0;
  if (t < 1.0) {
    // Sch\xFCssel (einfach: Parabel, komplex: breiter flacher Boden mit steilem Wandanstieg)
    let t0 = 0.55 * komplex;
    let u = clamp((t - t0) / (1.0 - t0), 0.0, 1.0);
    let w = u * u * (3.0 - 2.0 * u);
    let wq = mix(t * t, w, komplex);
    h = -dRad * (1.0 - wq);
    let dwq = mix(2.0 * t, 6.0 * u * (1.0 - u) / (1.0 - t0) * select(0.0, 1.0, t > t0), komplex);
    dh = dRad * dwq;
    // Zentralberg (nur komplexe Krater): Glockenform, H\xF6he \u2248 0,3 d
    let pk = komplex * peak * dRad * 0.3;
    let e = exp(-(t * t) / 0.045);
    h += pk * e;
    dh += pk * e * (-2.0 * t / 0.045);
    // Rand: scharfer Wulst bei t = 1
    let rw = 0.11;
    let er = exp(-((t - 1.0) * (t - 1.0)) / (rw * rw));
    h += rimRad * er;
    dh += rimRad * er * (-2.0 * (t - 1.0) / (rw * rw));
  } else {
    // Auswurfdecke: f\xE4llt ~ t^-3 ab, endet bei t = 1,3
    let fade = 1.0 - smoothstep(1.0, 1.3, t);
    let s = pow(1.0 / t, 3.0);
    h = rimRad * s * fade;
    dh = rimRad * (-3.0 * s / t) * fade - rimRad * s * (6.0 * (t - 1.0) * (1.3 - t) / 0.027) * select(0.0, 1.0, t < 1.3);
  }
  return vec2f(h, dh);
}
// Krater aller Gr\xF6\xDFenstufen: R\xFCckgabe (H\xF6he in Reliefeinheiten, Gradient 3D) \u2013 gleiche Form wie volcanoes()
fn kraterAlle(d: vec3f, dens: f32, seed: f32) -> vec4f {
  var o = vec4f(0.0);
  var frq = 3.0;
  for (var k = 0; k < 8; k++) {
    let q = d * frq;
    let base = floor(q - 0.5);
    let pk = clamp(dens * 2.2 * pow(1.2, f32(k)), 0.0, 1.0);
    for (var c = 0; c < 8; c++) {
      let id = base + vec3f(f32(c & 1), f32((c >> 1) & 1), f32((c >> 2) & 1));
      let hv = streu33(id + vec3f(31.7 * f32(k) + seed * 0.0071, 17.3, 7.1));
      if (hv.x > pk) { continue; }
      let ctr = id + 0.5 + (hv.yzx - 0.5) * 0.5;
      let rc = 0.17 + 0.22 * streu13(id * 1.7 + vec3f(f32(k), 4.0, 2.0));
      let lc = length(ctr);
      let w = lc - frq;
      if (abs(w) >= rc) { continue; }
      let rq = sqrt(rc * rc - w * w);                  // Radius des Schnitts mit der Kugelschale
      let cc = ctr / lc;                                // Mittelpunkt auf der Einheitskugel
      let dv = d - cc;
      let r = length(dv);
      let R = rq / frq;                                 // Kraterradius in Kugelradien
      let t = r / R;
      if (t >= 1.3) { continue; }
      let Dkm = 2.0 * R * MOND_KM;
      // Tiefengesetze des Mondes
      let dSimple = 0.196 * Dkm;
      let dComplex = 1.044 * pow(Dkm, 0.301);
      let komplex = smoothstep(11.0, 22.0, Dkm);
      let dKm = mix(dSimple, dComplex, komplex);
      let rimKm = 0.036 * pow(Dkm, 0.399);
      // Verfall: Bodenkriechen ~ 1/D\xB2, dazu zuf\xE4lliges Alter
      let age = clamp(streu13(id * 0.77 + vec3f(5.0, f32(k), 1.0)) * 0.8 + clamp(0.3 * log2(30.0 / max(Dkm, 0.5)), 0.0, 0.9), 0.0, 1.0);
      let keep = 1.0 - 0.85 * age;
      let dRad = dKm / MOND_KM * keep;
      let rimRad = rimKm / MOND_KM * (1.0 - 0.9 * age);
      let P = kraterProfil(t, dRad, rimRad, komplex, step(0.5, streu13(id * 3.1 + 1.0)));
      let dir = dv / max(r, 1e-6);
      o += vec4f(P.x / REL_E, (P.y / R / REL_E) * dir);
    }
    frq *= 2.0;
  }
  return o;
}

// Einh\xE4ngepunkte (siehe volc.js)
fn hook_vulkan_hoehe(d: vec3f, dens: f32, seed: f32, sup: f32) -> vec4f { return kraterAlle(d, dens, seed); }
fn hook_vulkan_krater(d: vec3f, dens: f32, seed: f32, sup: f32) -> f32 { return 0.0; }
`
);

// vfx/felsplanet/quelle/src/rocky/gpustart/gpustart.js
function createGpuStart(ext) {
  const { fail, OFFSCREEN, canvas, S, VF, COMMON: COMMON2, NOISE: NOISE2, GEN: GEN2, CLOUDGEN: CLOUDGEN2, SKY_GEN_WGSL: SKY_GEN_WGSL2, TRANS: TRANS2, MIP: MIP2, UDECL: UDECL2, TEXH: TEXH2, VOLC: VOLC2, VOLC_AUS: VOLC_AUS2, HYDRO_WARP: HYDRO_WARP2, WELLEN: WELLEN2, WELLEN_AUS: WELLEN_AUS2, ATMO: ATMO2, ATMO_AUS: ATMO_AUS2, ATMO_POST: ATMO_POST2, ATMO_POST_AUS: ATMO_POST_AUS2, BLOOM: BLOOM2, BLOOM_AUS: BLOOM_AUS2, FLARE: FLARE2, FLARE_AUS: FLARE_AUS2, SCHATTEN: SCHATTEN2, SCHATTEN_AUS: SCHATTEN_AUS2, SAUM: SAUM2, SAUM_AUS: SAUM_AUS2, EROSION: EROSION2, EROSION_AUS: EROSION_AUS2, FLUSS_GEN: FLUSS_GEN2, FLUSS_GEN_AUS: FLUSS_GEN_AUS2, FLUSS_SZENE: FLUSS_SZENE2, FLUSS_SZENE_AUS: FLUSS_SZENE_AUS2, STIL_ORIGINAL, STIL_ORIGINAL_AUS, TERRASSEN: TERRASSEN2, TERRASSEN_AUS: TERRASSEN_AUS2, FEINDETAIL: FEINDETAIL2, FEINDETAIL_AUS: FEINDETAIL_AUS2, WASSER: WASSER2, WASSER_AUS: WASSER_AUS2, BRANDUNG: BRANDUNG2, BRANDUNG_AUS: BRANDUNG_AUS2, MEEREIS: MEEREIS2, MEEREIS_AUS: MEEREIS_AUS2, KAVITAET: KAVITAET2, KAVITAET_AUS: KAVITAET_AUS2, GEOMORPH: GEOMORPH2, GEOMORPH_AUS: GEOMORPH_AUS2, RELIEF: RELIEF2, RELIEF_AUS: RELIEF_AUS2, HIMMEL, HIMMEL_AUS: HIMMEL_AUS2, SONNE: SONNE2, SONNE_AUS: SONNE_AUS2, BIOM_CD, BIOM_CD_AUS, BIOM_ERDE: BIOM_ERDE2, BIOM_ERDE_AUS, GEBIRGE: GEBIRGE2, GEBIRGE_AUS: GEBIRGE_AUS2, STIL_ORIGINAL_WOLKEN, STIL_ORIGINAL_WOLKEN_AUS, STIL_ORIGINAL_LEUCHTSAUM, STIL_ORIGINAL_LEUCHTSAUM_AUS, ANSICHTEN_DEBUG: ANSICHTEN_DEBUG2, ANSICHTEN_DEBUG_AUS: ANSICHTEN_DEBUG_AUS2, WOLKEN: WOLKEN2, WOLKEN_AUS: WOLKEN_AUS2, SCENE: SCENE2, SKY_DRAW_WGSL: SKY_DRAW_WGSL2, POST: POST2, MSAA } = ext;
  async function initGPU() {
    if (ext.kopflos) {
      ext.device = ext.kopflos.device;
      ext.format = "rgba8unorm";
      return;
    }
    if (!navigator.gpu) fail(t("Dieser Browser kann kein WebGPU. Bitte Chrome oder Edge ab 113, Safari ab 26 oder Firefox ab 141 nehmen.", "This browser has no WebGPU. Please use Chrome or Edge 113+, Safari 26+ or Firefox 141+."));
    ext.adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
    if (!ext.adapter) fail(t("Keine WebGPU-Grafikkarte gefunden.", "No WebGPU ext.adapter found."));
    const maxTex = ext.adapter.limits.maxTextureDimension2D;
    ext.device = await ext.adapter.requestDevice({ requiredLimits: { maxTextureDimension2D: maxTex } });
    ext.device.lost.then((info) => {
      if (info.reason !== "destroyed") fail(t("Die Grafikkarte wurde verloren: ", "The GPU ext.device was lost: ") + info.message);
    });
    ext.device.addEventListener("uncapturederror", (e) => console.error("WebGPU: " + e.error.message));
    if (OFFSCREEN) ext.format = "rgba8unorm";
    else {
      ext.context = canvas.getContext("webgpu");
      ext.format = navigator.gpu.getPreferredCanvasFormat();
      ext.context.configure({ device: ext.device, format: ext.format, alphaMode: "opaque" });
    }
    if (S.res > maxTex) S.res = maxTex;
  }
  function makeLayouts() {
    const tex = (b, dim) => ({ binding: b, visibility: VF, texture: dim ? { viewDimension: dim } : {} });
    const genL = (fmt, dim) => ext.device.createBindGroupLayout({ entries: [
      { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { hasDynamicOffset: true, minBindingSize: 160 } },
      { binding: 1, visibility: GPUShaderStage.COMPUTE, storageTexture: { access: "write-only", format: fmt, viewDimension: dim } }
    ] });
    const mipL = (fmt) => ext.device.createBindGroupLayout({ entries: [
      { binding: 0, visibility: GPUShaderStage.COMPUTE, texture: { sampleType: "unfilterable-float", viewDimension: "2d-array" } },
      { binding: 1, visibility: GPUShaderStage.COMPUTE, storageTexture: { access: "write-only", format: fmt, viewDimension: "2d-array" } }
    ] });
    ext.L = {
      main: ext.device.createBindGroupLayout({ entries: [
        { binding: 0, visibility: VF, buffer: {} },
        { binding: 1, visibility: VF, sampler: {} },
        tex(2, "2d-array"),
        tex(3),
        tex(4, "2d-array"),
        tex(5, "2d-array"),
        tex(6),
        tex(7, "2d-array"),
        tex(8, "2d-array")
      ] }),
      draw: ext.device.createBindGroupLayout({ entries: [{ binding: 0, visibility: VF, buffer: {} }] }),
      post: ext.device.createBindGroupLayout({ entries: [{ binding: 0, visibility: VF, buffer: {} }, tex(1), tex(2)] }),
      genH: ext.device.createBindGroupLayout({ entries: [
        { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { hasDynamicOffset: true, minBindingSize: 160 } },
        { binding: 1, visibility: GPUShaderStage.COMPUTE, storageTexture: { access: "write-only", format: "rgba16float", viewDimension: "2d-array" } },
        { binding: 2, visibility: GPUShaderStage.COMPUTE, texture: { viewDimension: "2d-array" } },
        { binding: 3, visibility: GPUShaderStage.COMPUTE, sampler: {} }
      ] }),
      gen16: genL("rgba16float", "2d-array"),
      gen8: genL("rgba8unorm", "2d-array"),
      trans: genL("rgba16float", "2d"),
      mip16: mipL("rgba16float"),
      mip8: mipL("rgba8unorm")
    };
  }
  const BAUSTEINE = {
    volcano: { an: () => S.volcanoOn, pipelines: ["gen", "bg", "planet", "cloud"] },
    waves: { an: () => S.modWaves, pipelines: ["bg", "planet", "cloud"] },
    clouds: { an: () => S.modClouds, pipelines: ["bg", "planet", "cloud", "cloudGen"] },
    air: { an: () => S.modAtmo, pipelines: ["bg", "planet", "cloud", "comp", "trans"] },
    bloom: { an: () => S.modBloom, pipelines: ["down", "up", "fin"] },
    flare: { an: () => S.modFlare, pipelines: ["fin"] },
    shadows: { an: () => S.modShadows, pipelines: ["planet"] },
    rim: { an: () => S.modRim, pipelines: ["comp"] },
    erosion: { an: () => S.erosion > 0, pipelines: ["gen", "planet"] },
    rivers: { an: () => S.rivers !== 0, pipelines: ["gen", "planet"] },
    terraces: { an: () => S.terrace > 0, pipelines: ["planet"] },
    detail: { an: () => S.detail > 0, pipelines: ["planet"] },
    surf: { an: () => S.foam > 0, pipelines: ["planet"] },
    waterbody: { an: () => S.modWaterBody, pipelines: ["planet"] },
    ice: { an: () => S.modIce, pipelines: ["planet"] },
    cavity: { an: () => S.modCavity, pipelines: ["planet"] },
    geomorph: { an: () => S.mesh === 1, pipelines: ["planet"] },
    relief: { an: () => S.relief > 0, pipelines: ["planet", "cloud"] },
    sky: { an: () => S.nebula > 0 || S.stars > 0, pipelines: ["bg", "nebGen"] },
    sun: { an: () => S.modSun, pipelines: ["bg"] },
    mountains: { an: () => S.modMountains, pipelines: ["gen"] },
    debug: { an: () => Number(S.view) !== 0, pipelines: ["planet"] }
  };
  const schalter = () => Object.fromEntries(Object.entries(BAUSTEINE).map(([k, bs]) => [k, !!bs.an()]));
  const aktiv = Object.fromEntries(Object.keys(BAUSTEINE).map((k) => [k, true]));
  function startPipelines(opts = schalter(), only = null) {
    if (!only) Object.assign(aktiv, Object.fromEntries(Object.keys(BAUSTEINE).map((k) => [k, opts[k] !== false])));
    const an = (k) => opts[k] !== false;
    const wel = an("waves") ? WELLEN2 : WELLEN_AUS2;
    const wol = an("clouds") ? WOLKEN2 : WOLKEN_AUS2;
    const vol = an("volcano") ? S.moon ? KRATER : VOLC2 : VOLC_AUS2;
    const luft = an("air") ? ATMO2 : ATMO_AUS2;
    const luftPost = an("air") ? ATMO_POST2 : ATMO_POST_AUS2;
    const blm = an("bloom") ? BLOOM2 : BLOOM_AUS2;
    const flr = an("flare") ? FLARE2 : FLARE_AUS2;
    const sch = an("shadows") ? SCHATTEN2 : SCHATTEN_AUS2;
    const saum = an("rim") ? SAUM2 : SAUM_AUS2;
    const ero = an("erosion") ? EROSION2 : EROSION_AUS2;
    const fluGen = an("rivers") ? FLUSS_GEN2 : FLUSS_GEN_AUS2;
    const fluSzene = an("rivers") ? FLUSS_SZENE2 : FLUSS_SZENE_AUS2;
    const ter = an("terraces") ? TERRASSEN2 : TERRASSEN_AUS2;
    const fdt = an("detail") ? FEINDETAIL2 : FEINDETAIL_AUS2;
    const wsb = an("waterbody") ? WASSER2 : WASSER_AUS2;
    const brd = an("surf") ? BRANDUNG2 : BRANDUNG_AUS2;
    const eis = an("ice") ? MEEREIS2 : MEEREIS_AUS2;
    const kav = an("cavity") ? KAVITAET2 : KAVITAET_AUS2;
    const geo = an("geomorph") ? GEOMORPH2 : GEOMORPH_AUS2;
    const rel = an("relief") ? RELIEF2 : RELIEF_AUS2;
    const him = HIMMEL_AUS2;
    const son = an("sun") ? SONNE2 : SONNE_AUS2;
    const geb = an("mountains") ? GEBIRGE2 : GEBIRGE_AUS2;
    const dbg = an("debug") ? ANSICHTEN_DEBUG2 : ANSICHTEN_DEBUG_AUS2;
    const mods = {
      gen: [COMMON2 + NOISE2 + ero + vol + fluGen + geb + GEN2, "gen"],
      cloudGen: [COMMON2 + NOISE2 + CLOUDGEN2, "cloudGen"],
      nebGen: [SKY_GEN_WGSL2, "nebGen"],
      trans: [TRANS2, "trans"],
      mip16: [MIP2("rgba16float"), "mip16"],
      mip8: [MIP2("rgba8unorm"), "mip8"],
      scene: [UDECL2 + COMMON2 + TEXH2 + NOISE2 + ter + fdt + wsb + brd + eis + kav + geo + rel + BIOM_ERDE2 + dbg + fluSzene + ero + vol + wel + sch + luft + wol + VORLAGE + SCENE2 + him + son, "scene"],
      post: [UDECL2 + COMMON2 + TEXH2 + luft + luftPost + blm + flr + saum + POST2, "post"]
    };
    const M = {};
    const braucht = (...ks) => !only || ks.some((k) => only.includes(k));
    const mkeys = { gen: braucht("gen"), scene: braucht("bg", "planet", "cloud"), post: braucht("comp", "down", "up", "fin"), cloudGen: braucht("cloudGen") && an("clouds"), nebGen: braucht("nebGen") && an("sky"), trans: braucht("trans") && an("air") };
    for (const [k, [code, label]] of Object.entries(mods)) if (k === "cloudGen" || k === "nebGen" || k === "trans" ? mkeys[k] : !only || mkeys[k]) M[k] = ext.device.createShaderModule({ code, label });
    const pl = (...ls) => ext.device.createPipelineLayout({ bindGroupLayouts: ls });
    const comp = (m, lay, entry = "main") => ext.device.createComputePipelineAsync({ layout: pl(lay), compute: { module: m, entryPoint: entry } });
    const hdr = "rgba16float";
    const vtx = [{ arrayStride: 12, attributes: [{ shaderLocation: 0, offset: 0, format: "float32x3" }] }];
    const vtxPatch = [vtx[0], { arrayStride: 16, stepMode: "instance", attributes: [{ shaderLocation: 1, offset: 0, format: "float32x4" }] }];
    const premul = { color: { srcFactor: "one", dstFactor: "one-minus-src-alpha" }, alpha: { srcFactor: "one", dstFactor: "one-minus-src-alpha" } };
    const add = { color: { srcFactor: "one", dstFactor: "one" }, alpha: { srcFactor: "one", dstFactor: "one" } };
    const rend = (m, vs, fs, layout, fmt, o = {}) => ext.device.createRenderPipelineAsync({
      layout,
      vertex: { module: m, entryPoint: vs, buffers: o.mesh === "patch" ? vtxPatch : o.mesh ? vtx : [] },
      fragment: { module: m, entryPoint: fs, targets: [{ format: fmt, ...o.blend ? { blend: o.blend } : {} }] },
      primitive: { topology: "triangle-list", cullMode: o.mesh ? "back" : "none" },
      ...o.ms && MSAA > 1 ? { multisample: { count: MSAA } } : {},
      ...o.depth ? { depthStencil: { format: "depth24plus", depthWriteEnabled: o.depth === "write", depthCompare: o.depth === "always" ? "always" : "less" } } : {}
    });
    const scene = pl(ext.L.main, ext.L.draw), post = pl(ext.L.main, ext.L.post);
    const fabrik = {
      gen: () => comp(M.gen, ext.L.genH),
      cloudGen: () => comp(M.cloudGen, ext.L.gen8),
      nebGen: () => comp(M.nebGen, ext.L.gen16, "skyGen"),
      trans: () => comp(M.trans, ext.L.trans),
      mip16: () => comp(M.mip16, ext.L.mip16),
      mip8: () => comp(M.mip8, ext.L.mip8),
      bg: () => rend(M.scene, "vsFull", "fsBg", scene, hdr, { depth: "always", ms: true }),
      planet: () => rend(M.scene, "vsPatch", "fsPlanet", scene, hdr, { mesh: "patch", depth: "write", ms: true }),
      cloud: () => rend(M.scene, "vsPlanet", "fsCloud", scene, hdr, { mesh: true, depth: "always", blend: premul, ms: true }),
      comp: () => rend(M.post, "vsFull", "fsComp", post, hdr),
      down: () => rend(M.post, "vsFull", "fsDown", post, hdr),
      up: () => rend(M.post, "vsFull", "fsUp", post, hdr, { blend: add }),
      fin: () => rend(M.post, "vsFull", "fsFinal", post, ext.format)
    };
    const list = Object.fromEntries(Object.entries(fabrik).filter(([k]) => (!only || only.includes(k)) && !(k === "cloud" && !an("clouds")) && !(k === "cloudGen" && !an("clouds")) && !(k === "nebGen" && !an("sky")) && !(k === "trans" && !an("air")) && !((k === "down" || k === "up") && !an("bloom"))).map(([k, f]) => [k, f()]));
    return { list, mods: M };
  }
  let bau = null;
  async function neueVarianten() {
    while (bau) {
      try {
        await bau;
      } catch {
      }
    }
    const jetzt = schalter();
    const geaendert = Object.keys(BAUSTEINE).filter((k) => jetzt[k] !== aktiv[k]);
    if (!geaendert.length) return null;
    const nur = [...new Set(geaendert.flatMap((k) => BAUSTEINE[k].pipelines))];
    bau = (async () => {
      const { list } = startPipelines(jetzt, nur);
      const keys = Object.keys(list);
      const res = await Promise.all(keys.map((k) => list[k]));
      Object.assign(aktiv, jetzt);
      return Object.fromEntries(keys.map((k, i) => [k, res[i]]));
    })();
    try {
      return await bau;
    } finally {
      bau = null;
    }
  }
  return { initGPU, makeLayouts, startPipelines, neueVarianten };
}

// vfx/felsplanet/quelle/src/rocky/netz/netz.js
function createNetz(ext) {
  const { coarse } = ext;
  function cubeSphere(G) {
    const nv = (G + 1) * (G + 1);
    const pos = new Float32Array(6 * nv * 3);
    const idx = new Uint32Array(6 * G * G * 6);
    let vi = 0, ii = 0;
    for (let f = 0; f < 6; f++) {
      const [ex, ey, em] = BASIS[f];
      const base = f * nv;
      for (let j = 0; j <= G; j++) for (let i = 0; i <= G; i++) {
        const s = Math.tan((i / G * 2 - 1) * Math.PI / 4), tt = Math.tan((j / G * 2 - 1) * Math.PI / 4);
        const x = em[0] + s * ex[0] + tt * ey[0], y = em[1] + s * ex[1] + tt * ey[1], z = em[2] + s * ex[2] + tt * ey[2];
        const l = Math.hypot(x, y, z);
        pos[vi++] = x / l;
        pos[vi++] = y / l;
        pos[vi++] = z / l;
      }
      for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
        const a = base + j * (G + 1) + i, b = a + 1, c = a + G + 1, d = c + 1;
        idx[ii++] = a;
        idx[ii++] = b;
        idx[ii++] = d;
        idx[ii++] = a;
        idx[ii++] = d;
        idx[ii++] = c;
      }
    }
    const vb = ext.device.createBuffer({ size: pos.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    ext.device.queue.writeBuffer(vb, 0, pos);
    const ib = ext.device.createBuffer({ size: idx.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
    ext.device.queue.writeBuffer(ib, 0, idx);
    return { vb, ib, count: idx.length, G };
  }
  function patchGrid(G) {
    const W = G + 3, pos = new Float32Array(W * W * 3), idx = new Uint32Array((W - 1) * (W - 1) * 6);
    let vi = 0, ii = 0;
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
      const ci = Math.min(Math.max(i - 1, 0), G), cj = Math.min(Math.max(j - 1, 0), G);
      pos[vi++] = ci / G;
      pos[vi++] = cj / G;
      pos[vi++] = i === 0 || j === 0 || i === W - 1 || j === W - 1 ? 1 : 0;
    }
    for (let j = 0; j < W - 1; j++) for (let i = 0; i < W - 1; i++) {
      const a = j * W + i, b = a + 1, c = a + W, d = c + 1;
      idx[ii++] = a;
      idx[ii++] = b;
      idx[ii++] = d;
      idx[ii++] = a;
      idx[ii++] = d;
      idx[ii++] = c;
    }
    const vb = ext.device.createBuffer({ size: pos.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    ext.device.queue.writeBuffer(vb, 0, pos);
    const ib = ext.device.createBuffer({ size: idx.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
    ext.device.queue.writeBuffer(ib, 0, idx);
    const MAXI = 6144;
    const inst = ext.device.createBuffer({ size: MAXI * 16, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    return { vb, ib, count: idx.length, G, inst, MAXI, data: new Float32Array(MAXI * 4), n: 0 };
  }
  const SPLIT = coarse ? 3.5 : 6;
  function buildPatches(M, eo, maxDepth) {
    const el = Math.hypot(eo[0], eo[1], eo[2]);
    const horizon = 1 / el;
    M.n = 0;
    const visit = (f, u0, v0, sz, depth) => {
      const c = faceDirJS(f, u0 + sz / 2, v0 + sz / 2);
      const arc = sz * 1.1;
      const cosV = (c[0] * eo[0] + c[1] * eo[1] + c[2] * eo[2]) / el;
      if (cosV < horizon - arc - 0.03) return;
      const dx = eo[0] - c[0], dy = eo[1] - c[1], dz = eo[2] - c[2];
      const dist = Math.hypot(dx, dy, dz);
      if (depth < maxDepth && dist < arc * SPLIT && M.n < M.MAXI - 4) {
        const h = sz / 2;
        visit(f, u0, v0, h, depth + 1);
        visit(f, u0 + h, v0, h, depth + 1);
        visit(f, u0, v0 + h, h, depth + 1);
        visit(f, u0 + h, v0 + h, h, depth + 1);
        return;
      }
      if (M.n >= M.MAXI) return;
      M.data.set([f, u0, v0, sz], M.n * 4);
      M.n++;
    };
    for (let f = 0; f < 6; f++) visit(f, 0, 0, 1, 0);
    ext.device.queue.writeBuffer(M.inst, 0, M.data, 0, M.n * 4);
  }
  return { cubeSphere, patchGrid, SPLIT, buildPatches };
}

// vfx/felsplanet/quelle/src/rocky/rechnen/rechnen.js
function createRechnen(ext) {
  const { J_STRIDE, J_SLOTS } = ext;
  function makeCtx(enc) {
    return { enc, used: 0 };
  }
  function dispatch(ctx, pipe, bg, params, wx, wy, wz = 1) {
    const off = ext.jSlot * J_STRIDE;
    ext.jSlot = (ext.jSlot + 1) % J_SLOTS;
    ctx.used++;
    ext.device.queue.writeBuffer(ext.jBuf, off, params);
    const pass = ctx.enc.beginComputePass();
    pass.setPipeline(pipe);
    pass.setBindGroup(0, bg, [off]);
    pass.dispatchWorkgroups(wx, wy, wz);
    pass.end();
  }
  function genMips(enc, tx, N, lay, pipe) {
    for (let l = 1; l < tx.mipLevelCount; l++) {
      const n = Math.max(1, N >> l);
      const bg = ext.device.createBindGroup({ layout: lay, entries: [
        { binding: 0, resource: tx.createView({ dimension: "2d-array", baseMipLevel: l - 1, mipLevelCount: 1 }) },
        { binding: 1, resource: tx.createView({ dimension: "2d-array", baseMipLevel: l, mipLevelCount: 1 }) }
      ] });
      const pass = enc.beginComputePass();
      pass.setPipeline(pipe);
      pass.setBindGroup(0, bg);
      pass.dispatchWorkgroups(Math.ceil(n / 8), Math.ceil(n / 8), 6);
      pass.end();
    }
  }
  function tileParams(p, face, x, y, w, h, N) {
    p.set([x + w, y + h], 24);
    p.set([x, y, face, N], 28);
    return p;
  }
  return { makeCtx, dispatch, genMips, tileParams };
}

// vfx/felsplanet/quelle/src/rocky/neuberechnung/neuberechnung.js
function createNeuberechnung(ext) {
  const { S, RS, makeCtx, dispatch, tileParams, genParams, genMips, quantile, seaFromFraction, drawBiome, buildRiverLines, buildHydro, makeFullMap, genBG, lvl0, queueTiles, initCyclones, cloudRes, queueSky } = ext;
  async function regenerate(full) {
    const token = ++ext.genToken;
    ext.jobs = [];
    ext.jobTotal = 0;
    ext.jobDone = 0;
    ext.regenBusy++;
    try {
      await ext.variantenNachziehen();
      if (token !== ext.genToken) return;
      const mode = 1;
      const ero = S.erosion;
      const n = RS.nPrev;
      const enc = ext.device.createCommandEncoder();
      const ctx = makeCtx(enc);
      for (let f = 0; f < 6; f++) dispatch(ctx, ext.P.gen, RS.bgGenPrev, tileParams(genParams(mode, n, 0), f, 0, 0, n, n, n), n / 8, n / 8);
      genMips(enc, RS.hmPrev, n, ext.L.mip16, ext.P.mip16);
      const rb = ext.device.createBuffer({ size: n * 8 * n * 6, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
      enc.copyTextureToBuffer({ texture: RS.hmPrev }, { buffer: rb, bytesPerRow: n * 8, rowsPerImage: n }, [n, n, 6]);
      ext.device.queue.submit([enc.finish()]);
      RS.shown = RS.hmPrev;
      RS.nShown = n;
      RS.fullReady = false;
      await rb.mapAsync(GPUMapMode.READ);
      const hb = new Uint16Array(rb.getMappedRange().slice(0));
      rb.unmap();
      rb.destroy();
      if (token !== ext.genToken) return;
      const hs = [], ms = [];
      for (let i = 0; i < 6 * n * n; i += 3) {
        hs.push(half(hb[i * 4]));
        ms.push(half(hb[i * 4 + 1]));
      }
      hs.sort((a, b) => a - b);
      ms.sort((a, b) => a - b);
      ext.cdf = Float32Array.from(hs);
      ext.moistQ = [quantile(ms, 0.04), quantile(ms, 0.96)];
      if (S.sea < 0) S.sea = ext.PP.water;
      ext.seaH = seaFromFraction(S.sea);
      drawBiome(S.seed, clamp(ext.seaH, 0, 1));
      buildRiverLines();
      if (full !== false) {
        const old = RS.hydro;
        await buildHydro(token);
        if (token !== ext.genToken) return;
        if (old !== RS.hydro && old !== RS.hydroNone) setTimeout(() => old.destroy(), 2e3);
      }
      if (full !== false) {
        let N = S.res;
        if (!RS.hmFull || RS.nFull !== N) {
          if (RS.hmFull) RS.hmFull.destroy();
          RS.hmFull = await makeFullMap(N);
          while (!RS.hmFull && N > 512) {
            N = S.res = N >> 1;
            RS.hmFull = await makeFullMap(N);
          }
          RS.nFull = N;
          if (token !== ext.genToken) return;
        }
        if (RS.hmFull) {
          const full2 = RS.hmFull;
          const bgFull = genBG(lvl0(full2), RS.hydro);
          const nCarve = S.rivers === 2 ? RS.nHydro : 0;
          queueTiles(N, 256, () => genParams(mode, N, ero, nCarve), () => ext.P.gen, () => bgFull, (c) => {
            genMips(c.enc, full2, N, ext.L.mip16, ext.P.mip16);
            RS.shown = full2;
            RS.nShown = N;
            RS.fullReady = true;
          });
        }
      }
      wolkenErzeugen();
      himmelErzeugen();
    } finally {
      ext.regenBusy--;
    }
  }
  function wolkenErzeugen() {
    if (!S.modClouds) return;
    if (RS.cloudSeed !== S.seed) initCyclones(S.seed);
    if (RS.cloudSeed !== S.seed || !RS.cloudReady) {
      RS.cloudSeed = S.seed;
      RS.cloudReady = false;
      queueTiles(cloudRes, 256, () => new Float32Array([ext.PP.cloudSeed, 0, 0, 0, ...new Array(28).fill(0)]), () => ext.P.cloudGen, () => RS.bgCloudGen, (c) => {
        genMips(c.enc, RS.cloud, cloudRes, ext.L.mip8, ext.P.mip8);
        RS.cloudReady = true;
      });
    }
  }
  function himmelErzeugen() {
    if (!(S.nebula > 0 || S.stars > 0)) return;
    if (RS.nebSeed !== S.seed || !RS.nebReady) queueSky();
  }
  return { regenerate, wolkenErzeugen, himmelErzeugen };
}

// vfx/felsplanet/quelle/src/rocky/reaktion/reaktion.js
function createReaktion(ext) {
  const { S, RS, menu, regenerate, DEF, queueSky, seaFromFraction, buildRiverLines, buildUI, $, setLang: setLang2, randomSeed } = ext;
  function changed(it) {
    const k = it.k;
    if (!ext.device) return;
    ext.variantenNachziehen();
    if (k === "modClouds" || k === "nebula" || k === "stars") ext.variantenNachziehen().then(() => {
      ext.wolkenErzeugen();
      ext.himmelErzeugen();
    });
    if (k === "profile" && S.profile === "minimal") {
      Object.assign(S, { modClouds: false, modAtmo: false, modShadows: false, modBloom: false, modFlare: false, modRim: false, volcanoOn: false, rivers: 0, detail: 0, quality: -1 });
      RS.transKey = "";
      menu.panel?.refresh();
      regenerate();
      return;
    }
    if (k === "profile") {
      Object.assign(S, { modClouds: DEF.modClouds, modAtmo: DEF.modAtmo, modShadows: DEF.modShadows, modBloom: DEF.modBloom, modFlare: DEF.modFlare, volcanoOn: DEF.volcanoOn, rivers: DEF.rivers, detail: DEF.detail });
      RS.transKey = "";
      menu.panel?.refresh();
      regenerate();
      return;
    }
    if (k === "res" || k === "erosion" || k === "volcanoes" || k === "volcanoOn" || k === "volcanoType" || k === "rivers" || k === "riverAmount") {
      regenerate();
    } else if (k === "modAtmo") {
      RS.transKey = "";
    } else if (k === "msaa" && !ext.kopflos) {
      const u = new URL(location.href);
      u.searchParams.set("msaa", String(S.msaa));
      u.searchParams.set("seed", S.seed);
      location.href = u.toString();
    } else if (it.regen === "sky") {
      if (S.nebula > 0 || S.stars > 0) queueSky();
    } else if (k === "sea") {
      ext.seaH = seaFromFraction(S.sea);
      ext.lutDirty = true;
      clearTimeout(ext.riverT);
      ext.riverT = setTimeout(() => {
        if (S.rivers === 2) regenerate();
        else buildRiverLines();
      }, 400);
    } else if (k === "lang") buildUI();
  }
  function setStyle(st, already) {
    if (!already && S.style === st) return;
    S.style = st;
    buildUI();
    if (ext.device) regenerate();
  }
  $("lang").addEventListener("click", () => {
    setLang2(lang === "de" ? "en" : "de");
    buildUI();
  });
  function newSeed(sd) {
    S.seed = String(sd).trim() || randomSeed();
    ext.PP = planetParams(S.seed);
    if (!S.moon) S.sea = ext.PP.water;
    S.cover = ext.PP.cloudCover;
    if (!ext.kopflos) try {
      const u = new URL(location.href);
      u.searchParams.set("seed", S.seed);
      history.replaceState(null, "", u);
    } catch {
    }
    buildUI();
    if (ext.device) regenerate();
  }
  return { changed, setStyle, newSeed };
}

// vfx/felsplanet/quelle/src/rocky/schleife/schleife.js
function createSchleife(ext) {
  const { S, canvas, urlScale, coarse, pointers, cam, runJobs, $, OFFSCREEN, render, RS, buildUI, regenerate, newSeed, changed, fitDist, Q } = ext;
  function resize() {
    const r = canvas.getBoundingClientRect();
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (urlScale) dpr *= urlScale;
    else if (S.quality > 0) dpr *= S.quality;
    else {
      dpr *= ext.dynScale;
      const px = r.width * r.height * dpr * dpr;
      const cap = coarse ? 36e5 : 17e6;
      if (px > cap) dpr *= Math.sqrt(cap / px);
    }
    const w = Math.max(2, Math.round(r.width * dpr)), h = Math.max(2, Math.round(r.height * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
  }
  function adaptScale(dt, now) {
    if (S.quality > 0 || urlScale || ext.jobs.length) return;
    ext.perfAcc += dt;
    ext.perfN++;
    if (now - ext.perfT < 1200) return;
    const ms = 1e3 * ext.perfAcc / Math.max(ext.perfN, 1);
    ext.perfAcc = 0;
    ext.perfN = 0;
    ext.perfT = now;
    if (S.quality === -1) {
      if (ms > 24 && ext.dynScale > 0.45) ext.dynScale = Math.max(0.45, ext.dynScale * 0.85);
      else if (ms < 14 && ext.dynScale < 1) ext.dynScale = Math.min(1, ext.dynScale * 1.1);
      return;
    }
    const top = coarse ? 1 : 2;
    if (ms > (coarse ? 24 : 17.5) && ext.dynScale > 0.45) ext.dynScale = Math.max(0.45, ext.dynScale * 0.85);
    else if (ms < (coarse ? 14 : 11) && ext.dynScale < top) ext.dynScale = Math.min(top, ext.dynScale * 1.08);
  }
  function step(now) {
    const dt = Math.min(0.1, (now - ext.last) / 1e3);
    ext.last = now;
    adaptScale(dt, now);
    resize();
    if (!pointers.size) {
      cam.yaw += cam.vYaw;
      cam.pitch = clamp(cam.pitch + cam.vPitch, -1.45, 1.45);
      cam.vYaw *= 0.92;
      cam.vPitch *= 0.92;
    }
    if (S.rotate) ext.spin += S.spin * Math.PI / 180 * dt * Math.pow(clamp((cam.dist - 1.05) / 1.2, 0, 1), S.spinZoom);
    ext.simTime += dt;
    const enc = ext.device.createCommandEncoder();
    if (ext.jobs.length) {
      ext.budget = dt < 0.03 ? Math.min(ext.budget * 1.3, 8e6) : dt > 0.05 ? Math.max(ext.budget * 0.6, 32768) : ext.budget;
      runJobs(enc, ext.budget);
    }
    const gb = $("genbar");
    if (ext.jobs.length) {
      gb.hidden = false;
      $("gen-text").textContent = `${t("Erzeuge Planet", "Generating planet")} ${Math.round(100 * ext.jobDone / Math.max(ext.jobTotal, 1))} %`;
      $("gen-fill").style.width = `${100 * ext.jobDone / Math.max(ext.jobTotal, 1)}%`;
    } else gb.hidden = true;
    const bewegtSich = S.modWaves && ext.seaH > 0.01 || S.modClouds && S.cover > 0;
    const sig = [
      JSON.stringify(S),
      cam.yaw,
      cam.pitch,
      cam.dist,
      cam.tDist,
      Math.floor(ext.spin / 87e-5),
      bewegtSich ? Math.floor(ext.simTime * 30) : 0,
      ext.seaH,
      RS.nebReady,
      RS.cloudReady,
      ext.regenBusy,
      canvas.width,
      canvas.height
    ].join("|");
    const gleich = sig === ext.letzteSig && ext.P.planet === ext.letztePipe && !ext.jobs.length && Math.abs(cam.dist - cam.tDist) < 1e-4;
    if (!OFFSCREEN && !gleich) {
      render(enc);
      ext.letzteSig = sig;
      ext.letztePipe = ext.P.planet;
    }
    ext.device.queue.submit([enc.finish()]);
    ext.fpsAcc += dt;
    ext.fpsN++;
    if (now - ext.fpsT > 500) {
      $("fps").textContent = `${Math.round(ext.fpsN / Math.max(ext.fpsAcc, 1e-3))} fps \xB7 ${(1e3 * ext.fpsAcc / Math.max(ext.fpsN, 1)).toFixed(2)} ms`;
      ext.fpsAcc = 0;
      ext.fpsN = 0;
      ext.fpsT = now;
    }
    requestAnimationFrame(step);
  }
  async function readOut(enc) {
    const w = RS.w, h = RS.h, bpr = Math.ceil(w * 4 / 256) * 256;
    const buf = ext.device.createBuffer({ size: bpr * h, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    enc.copyTextureToBuffer({ texture: RS.out }, { buffer: buf, bytesPerRow: bpr }, [w, h]);
    ext.device.queue.submit([enc.finish()]);
    await buf.mapAsync(GPUMapMode.READ);
    const src = new Uint8Array(buf.getMappedRange());
    const img = new ImageData(w, h);
    for (let y = 0; y < h; y++) img.data.set(src.subarray(y * bpr, y * bpr + w * 4), y * w * 4);
    buf.unmap();
    buf.destroy();
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    c.getContext("2d").putImageData(img, 0, 0);
    return c.toDataURL("image/png");
  }
  const planetsApi = {
    S,
    get busy() {
      return ext.jobs.length > 0 || ext.regenBusy > 0;
    },
    set(k, v) {
      S[k] = v;
      if (k === "style") {
        buildUI();
        regenerate();
      } else if (k === "seed") newSeed(v);
      else changed({ k });
      buildUI();
    },
    async finish() {
      await ext.variantenNachziehen();
      while (ext.regenBusy > 0 || ext.jobs.length) {
        if (ext.regenBusy > 0) {
          await new Promise((r) => setTimeout(r, 20));
          continue;
        }
        const enc = ext.device.createCommandEncoder();
        runJobs(enc, Infinity);
        ext.device.queue.submit([enc.finish()]);
      }
      await ext.variantenNachziehen();
      await ext.device.queue.onSubmittedWorkDone();
    },
    shot(opt = {}) {
      if (opt.spin !== void 0) ext.spin = opt.spin;
      if (opt.time !== void 0) ext.simTime = opt.time;
      if (opt.yaw !== void 0) cam.yaw = opt.yaw;
      if (opt.pitch !== void 0) cam.pitch = opt.pitch;
      if (opt.core && RS.galCore) {
        const c = RS.galCore;
        cam.yaw = Math.atan2(-c[0], -c[2]);
        cam.pitch = clamp(Math.asin(-c[1]), -1.45, 1.45);
      }
      if (opt.dist !== void 0) {
        cam.dist = cam.tDist = opt.dist;
        cam.zoomed = true;
      } else if (!cam.zoomed) {
        cam.dist = cam.tDist = fitDist(canvas.width / canvas.height);
      }
      const enc = ext.device.createCommandEncoder();
      render(enc);
      if (!OFFSCREEN) {
        ext.device.queue.submit([enc.finish()]);
        return canvas.toDataURL("image/png");
      }
      return readOut(enc);
    }
  };
  S.sea = S.sea < 0 ? ext.PP.water : S.sea;
  if (!Q.get("cover")) S.cover = ext.PP.cloudCover;
  buildUI();
  return { step, planetsApi };
}

// vfx/felsplanet/quelle/src/rocky/logik/mathe.js
var V = {
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  norm: (a) => {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  }
};
function persp(fovy, aspect, n, f) {
  const tt = 1 / Math.tan(fovy / 2);
  return new Float32Array([tt / aspect, 0, 0, 0, 0, tt, 0, 0, 0, 0, f / (n - f), -1, 0, 0, n * f / (n - f), 0]);
}
function lookAt(e, c, up) {
  const z = V.norm(V.sub(e, c)), x = V.norm(V.cross(up, z)), y = V.cross(z, x);
  return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -V.dot(x, e), -V.dot(y, e), -V.dot(z, e), 1]);
}
function mul4(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    let s = 0;
    for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
    o[c * 4 + r] = s;
  }
  return o;
}
function inv4(m) {
  const a = m, o = new Float32Array(16);
  const b00 = a[0] * a[5] - a[1] * a[4], b01 = a[0] * a[6] - a[2] * a[4], b02 = a[0] * a[7] - a[3] * a[4];
  const b03 = a[1] * a[6] - a[2] * a[5], b04 = a[1] * a[7] - a[3] * a[5], b05 = a[2] * a[7] - a[3] * a[6];
  const b06 = a[8] * a[13] - a[9] * a[12], b07 = a[8] * a[14] - a[10] * a[12], b08 = a[8] * a[15] - a[11] * a[12];
  const b09 = a[9] * a[14] - a[10] * a[13], b10 = a[9] * a[15] - a[11] * a[13], b11 = a[10] * a[15] - a[11] * a[14];
  const det = 1 / (b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06);
  o[0] = (a[5] * b11 - a[6] * b10 + a[7] * b09) * det;
  o[1] = (a[2] * b10 - a[1] * b11 - a[3] * b09) * det;
  o[2] = (a[13] * b05 - a[14] * b04 + a[15] * b03) * det;
  o[3] = (a[10] * b04 - a[9] * b05 - a[11] * b03) * det;
  o[4] = (a[6] * b08 - a[4] * b11 - a[7] * b07) * det;
  o[5] = (a[0] * b11 - a[2] * b08 + a[3] * b07) * det;
  o[6] = (a[14] * b02 - a[12] * b05 - a[15] * b01) * det;
  o[7] = (a[8] * b05 - a[10] * b02 + a[11] * b01) * det;
  o[8] = (a[4] * b10 - a[5] * b08 + a[7] * b06) * det;
  o[9] = (a[1] * b08 - a[0] * b10 - a[3] * b06) * det;
  o[10] = (a[12] * b04 - a[13] * b02 + a[15] * b00) * det;
  o[11] = (a[9] * b02 - a[8] * b04 - a[11] * b00) * det;
  o[12] = (a[5] * b07 - a[4] * b09 - a[6] * b06) * det;
  o[13] = (a[0] * b09 - a[1] * b07 + a[2] * b06) * det;
  o[14] = (a[13] * b01 - a[12] * b03 - a[14] * b00) * det;
  o[15] = (a[8] * b03 - a[9] * b01 + a[10] * b00) * det;
  return o;
}
function planetMatrix(spin, tilt) {
  const c = Math.cos(spin), s = Math.sin(spin), ct = Math.cos(tilt), st = Math.sin(tilt);
  const ry = [c, 0, -s, 0, 1, 0, s, 0, c];
  const rz = [ct, st, 0, -st, ct, 0, 0, 0, 1];
  const o = new Float32Array(9);
  for (let col = 0; col < 3; col++) for (let r = 0; r < 3; r++) {
    let v = 0;
    for (let k = 0; k < 3; k++) v += rz[k * 3 + r] * ry[col * 3 + k];
    o[col * 3 + r] = v;
  }
  return o;
}

// vfx/felsplanet/quelle/src/rocky/zeichnen/zeichnen.js
function createZeichnen(ext) {
  const { S, coarse, RS, eroOct, cloudRes, nebRes, cycA, cycB, canvas, ensureTargets, updateTrans, drawBiome, atmoParams, cam, fitDist, updateCyclones, CLOUD_PERIOD, SPLIT, mainGroup, buildPatches, PATCH_G: PATCH_G2, OFFSCREEN } = ext;
  function sunDir() {
    const az = S.sunAz * Math.PI / 180, el = S.sunEl * Math.PI / 180;
    return [Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)];
  }
  function fillUniforms(o) {
    const u = ext.uData;
    u.set(o.vp, 0);
    u.set(o.ivp, 16);
    const m = o.model;
    u.set([m[0], m[1], m[2], 0, m[3], m[4], m[5], 0, m[6], m[7], m[8], 0], 32);
    u.set([...o.eye, ext.simTime], 44);
    u.set([...o.sun, o.sunE], 48);
    const A = o.A;
    u.set([1, A.Rt, A.HR, A.HM], 52);
    u.set([...A.bR, A.bM], 56);
    u.set([...A.bO, A.bMe], 60);
    u.set([A.oz[0], A.oz[1], 0.8, coarse ? 16 : 28], 64);
    u.set([S.nscale, S.rough, S.metal, S.ambient], 68);
    u.set([0, S.clarity, 0, 0], 72);
    u.set([S.bump, S.gloss, 0, 0], 76);
    u.set([0, S.ambientP, 0, 0], 80);
    u.set([ext.moistQ[0], ext.moistQ[1], S.sunI, 95e-4], 84);
    u.set([S.erosion * Math.pow(0.5, eroOct(RS.nShown)), 34 * Math.pow(2, eroOct(RS.nShown)), 0, 0], 88);
    u.set(o.clU, 92);
    u.set(o.clU2, 96);
    u.set([RS.nShown, cloudRes, ext.seaH, o.sunE], 100);
    u.set([1, S.palette === "earth" ? 1 : 0, S.view, RS.nebReady ? 1 : 0], 104);
    u.set([S.nebula, S.stars, nebRes, 0], 108);
    u.set([S.modWaves ? S.waves : 0, 0, 0, 0], 176);
    u.set([S.modShadows ? S.shadows : 0, 0, 0, 0], 180);
    u.set([S.volcanoOn ? S.volcanoes : 0, ext.PP.noiseSeed, S.volcanoType, S.craterFill], 184);
    u.set([S.rivers === 2 ? RS.nHydro : 0, S.rivers === 1 || S.rivers === 3 ? RS.nRiver : 0, S.rivers, 0], 196);
    u.set([S.terrace, 0, 0, 0], 188);
    u.set([S.detail, 0, 0, 0], 192);
    u.set([S.foam, S.vorlage, 0, 0], 200);
    u.set([0.45, 0.7, 1, S.glow], 112);
    u.set([S.exposure * 1.25, o.bloomOn ? S.bloom * 0.12 : 0, 1, 0], 116);
    u.set(o.fl, 120);
    u.set(cycA, 124);
    u.set(cycB, 148);
    u.set([0.35, 0.55, 1, S.modRim ? S.rimStr : 0], 172);
    ext.device.queue.writeBuffer(ext.uBuf, 0, u);
  }
  function render(enc) {
    const w = canvas.width, h = canvas.height;
    ensureTargets(w, h);
    updateTrans(enc);
    if (ext.lutDirty) {
      drawBiome(S.seed, clamp(ext.seaH, 0, 1));
      ext.lutDirty = false;
    }
    const A = atmoParams();
    const aspect = w / h, fov = S.fov * Math.PI / 180;
    const ov = ext.ansicht;
    if (!ov) {
      if (!cam.zoomed) cam.tDist = fitDist(aspect);
      cam.dist += (cam.tDist - cam.dist) * 0.18;
    }
    const eye = ov ? ov.auge : [cam.dist * Math.cos(cam.pitch) * Math.sin(cam.yaw), cam.dist * Math.sin(cam.pitch), cam.dist * Math.cos(cam.pitch) * Math.cos(cam.yaw)];
    const camDist = ov ? Math.hypot(eye[0], eye[1], eye[2]) : cam.dist;
    let vp;
    if (ov) vp = ov.vp;
    else {
      const near = Math.max(15e-4, (cam.dist - 1.05) * 0.6), far = cam.dist + 4;
      vp = mul4(persp(fov, aspect, near, far), lookAt(eye, [0, 0, 0], [0, 1, 0]));
    }
    const ivp = inv4(vp);
    const model = planetMatrix(ext.spin, S.tilt * Math.PI / 180);
    const sun = ov ? V.norm(ov.sonne) : sunDir();
    const sunE = 3.2 * (ov ? ov.helligkeit : 1);
    const cloudOn = RS.cloudReady && S.cover > 0 && S.modClouds;
    updateCyclones();
    const clU = [cloudOn ? S.cover : 0, ext.simTime / CLOUD_PERIOD, S.wind * 0.35, S.cloudShadow];
    const clU2 = [S.cloudH, ext.spin * 0.12, S.cloudOp, 1];
    const bloomOn = S.bloom > 0 && S.modBloom && RS.bloom.length > 1 && !!ext.P.down && !!ext.P.up;
    const far4 = mul4(vp, new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, eye[0] + sun[0] * 50, eye[1] + sun[1] * 50, eye[2] + sun[2] * 50, 1]));
    const cw = far4[15];
    let fl = [0, 0, 0, aspect];
    if (cw > 0 && S.flare > 0 && S.modFlare) {
      const sx = far4[12] / cw * 0.5 + 0.5, sy = far4[13] / cw * 0.5 + 0.5;
      const toC = V.norm([-eye[0], -eye[1], -eye[2]]);
      const alpha = Math.asin(Math.min(1, 1.01 / camDist));
      const beta = Math.acos(clamp(V.dot(sun, toC), -1, 1));
      const vis = clamp((beta - alpha + 0.012) / 0.024, 0, 1);
      const onScreen = clamp(1.4 - Math.max(Math.abs(sx - 0.5), Math.abs(sy - 0.5)) * 2, 0, 1);
      fl = [sx, sy, vis * onScreen * S.flare * 0.5, aspect];
    }
    fillUniforms({ vp, ivp, model, eye, sun, sunE, A, clU, clU2, bloomOn, fl });
    ext.device.queue.writeBuffer(ext.dPlanet, 0, new Float32Array([1, SPLIT, S.relief, S.mesh]));
    ext.device.queue.writeBuffer(ext.dCloud, 0, new Float32Array([1 + clU2[0], 0, 0, S.relief]));
    const g0 = mainGroup();
    const sp = enc.beginRenderPass({
      colorAttachments: [RS.msaaV ? { view: RS.msaaV, resolveTarget: RS.sceneV, loadOp: "clear", clearValue: [0, 0, 0, 1], storeOp: "discard" } : { view: RS.sceneV, loadOp: "clear", clearValue: [0, 0, 0, 1], storeOp: "store" }],
      depthStencilAttachment: { view: RS.depthV, depthClearValue: 1, depthLoadOp: "clear", depthStoreOp: "discard" }
    });
    sp.setBindGroup(0, g0);
    sp.setBindGroup(1, RS.bgDrawPlanet);
    sp.setPipeline(ext.P.bg);
    sp.draw(3);
    sp.setPipeline(ext.P.planet);
    {
      const eo = [0, 1, 2].map((c) => model[c * 3] * eye[0] + model[c * 3 + 1] * eye[1] + model[c * 3 + 2] * eye[2]);
      buildPatches(ext.meshPlanet, eo, Math.max(2, Math.round(Math.log2(RS.nShown / PATCH_G2)) + 1));
    }
    sp.setVertexBuffer(0, ext.meshPlanet.vb);
    sp.setVertexBuffer(1, ext.meshPlanet.inst);
    sp.setIndexBuffer(ext.meshPlanet.ib, "uint32");
    sp.drawIndexed(ext.meshPlanet.count, ext.meshPlanet.n);
    if (cloudOn && S.view === 0 && ext.P.cloud) {
      sp.setPipeline(ext.P.cloud);
      sp.setBindGroup(1, RS.bgDrawCloud);
      sp.setVertexBuffer(0, ext.meshCloud.vb);
      sp.setIndexBuffer(ext.meshCloud.ib, "uint32");
      sp.drawIndexed(ext.meshCloud.count);
    }
    sp.end();
    const full = (view, pipe, group, load) => {
      const p = enc.beginRenderPass({ colorAttachments: [{ view, loadOp: load ? "load" : "clear", clearValue: [0, 0, 0, 1], storeOp: "store" }] });
      p.setPipeline(pipe);
      p.setBindGroup(0, g0);
      p.setBindGroup(1, group);
      p.draw(3);
      p.end();
    };
    full(RS.hdr2V, ext.P.comp, RS.pgComp);
    if (bloomOn) {
      let sw = w, sh = h;
      RS.bloom.forEach((b, i) => {
        ext.device.queue.writeBuffer(b.pd, 0, new Float32Array([1 / sw, 1 / sh, 1.2 / Math.max(S.exposure, 0.05), i === 0 ? 1 : 0]));
        ext.device.queue.writeBuffer(b.pu, 0, new Float32Array([1 / b.w, 1 / b.h, 0, 0]));
        full(b.v, ext.P.down, b.gDown);
        sw = b.w;
        sh = b.h;
      });
      for (let i = RS.bloom.length - 1; i > 0; i--) full(RS.bloom[i - 1].v, ext.P.up, RS.bloom[i].gUp, true);
    }
    full(OFFSCREEN ? RS.outV : ext.context.getCurrentTexture().createView(), ext.P.fin, bloomOn ? RS.pgFin : RS.pgFinNoBloom);
  }
  return { render };
}

// vfx/felsplanet/quelle/src/rocky/erzeugung/erzeugung.js
function createErzeugung(ext) {
  const { S, dispatch, tileParams, makeCtx, J_SLOTS, texArray, mipLevels, tagged, RS, skyParams: skyParams2, nebRes } = ext;
  const eroOct = (N) => clamp(Math.floor(Math.log2(N / 213)) + 1, 1, 6);
  function genParams(mode, N, erosion, nHydro = 0) {
    const f = ext.PP.h, m = ext.PP.m;
    return new Float32Array([
      f.res1,
      f.res2,
      f.resMix,
      f.mixScale,
      f.type,
      ext.PP.noiseSeed,
      m.type,
      ext.PP.noiseSeed + 392.253,
      m.res1 * ext.PP.moistM,
      m.res2,
      m.resMix,
      m.mixScale,
      erosion,
      34,
      0.9,
      1,
      ext.PP.mountains,
      ext.PP.beltFreq,
      7,
      0.35,
      mode,
      eroOct(N),
      ext.seaH,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      N,
      S.volcanoOn ? S.volcanoes : 0,
      ext.PP.noiseSeed,
      S.volcanoType,
      0,
      // v: Baustein Vulkane
      nHydro,
      0,
      0,
      0
      // r: Baustein Flüsse
    ]);
  }
  function queueTiles(N, tile, params, pipe, bg, onDone) {
    const token = ext.genToken;
    for (let f = 0; f < 6; f++) for (let y = 0; y < N; y += tile) for (let x = 0; x < N; x += tile) {
      const w = Math.min(tile, N - x), h = Math.min(tile, N - y);
      ext.jobs.push({ cost: w * h, run: (ctx) => {
        if (token !== ext.genToken) return;
        dispatch(ctx, pipe(), bg(), tileParams(params(), f, x, y, w, h, N), Math.ceil(w / 8), Math.ceil(h / 8));
      } });
      ext.jobTotal += w * h;
    }
    ext.jobs.push({ cost: 0, run: (ctx) => {
      if (token === ext.genToken) onDone(ctx);
    } });
  }
  function runJobs(enc, budget) {
    const ctx = makeCtx(enc);
    let spent = 0;
    while (ext.jobs.length && spent < budget && ctx.used < J_SLOTS - 8) {
      const j = ext.jobs.shift();
      j.run(ctx);
      spent += j.cost;
      ext.jobDone += j.cost;
    }
  }
  function quantile(arr, q) {
    return arr[clamp(Math.round(q * (arr.length - 1)), 0, arr.length - 1)];
  }
  function seaFromFraction(fr) {
    if (!ext.cdf) return 0.5;
    if (fr <= 0) return ext.cdf[0] - 0.01;
    if (fr >= 1) return ext.cdf[ext.cdf.length - 1] + 0.01;
    return quantile(ext.cdf, fr);
  }
  async function makeFullMap(N) {
    ext.device.pushErrorScope("out-of-memory");
    const tx = texArray(N, "rgba16float", mipLevels(N));
    const err = await ext.device.popErrorScope();
    if (err) {
      tx.destroy();
      return null;
    }
    return tagged(tx);
  }
  function queueSky() {
    if (RS.nebSeed !== S.seed) RS.nebReady = false;
    RS.nebSeed = S.seed;
    const prm = skyParams2(String(S.seed), { width: S.mwWidth, core: S.mwCore, dust: S.mwDust, hii: S.mwHii, bright: ext.PP.nebBright, hue: ext.PP.nebHue });
    RS.galCore = [prm[8], prm[9], prm[10]];
    queueTiles(nebRes, 256, () => prm.slice(), () => ext.P.nebGen, () => RS.bgNebGen, () => {
      RS.nebReady = true;
    });
  }
  return { eroOct, genParams, queueTiles, runJobs, quantile, seaFromFraction, makeFullMap, queueSky };
}

// vfx/felsplanet/quelle/src/rocky/kamera/kamera.js
function createKamera(ext) {
  const { S, canvas } = ext;
  const cam = { yaw: 0.25, pitch: 0.12, dist: 3.4, tDist: 3.4, vYaw: 0, vPitch: 0, zoomed: false };
  function fitDist(aspect) {
    const hv = S.fov * Math.PI / 360, hh = Math.atan(Math.tan(hv) * aspect);
    return 1 / Math.sin(0.78 * Math.min(hv, hh));
  }
  const pointers = /* @__PURE__ */ new Map();
  let pinch0 = 0, dist0 = 0;
  canvas.addEventListener("pointerdown", (e) => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    canvas.classList.add("drag");
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinch0 = Math.hypot(a.x - b.x, a.y - b.y);
      dist0 = cam.tDist;
    }
  });
  canvas.addEventListener("pointermove", (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    if (pointers.size === 1) {
      const k = 45e-4 * Math.min(1, (cam.dist - 1) / 1.5);
      cam.vYaw = -dx * k;
      cam.vPitch = dy * k;
      cam.yaw += cam.vYaw;
      cam.pitch = clamp(cam.pitch + cam.vPitch, -1.45, 1.45);
    } else if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch0 > 0) {
        cam.tDist = clamp(1 + (dist0 - 1) * pinch0 / d, 1.03, 14);
        cam.zoomed = true;
      }
    }
  });
  const endPtr = (e) => {
    pointers.delete(e.pointerId);
    if (!pointers.size) canvas.classList.remove("drag");
    pinch0 = 0;
  };
  canvas.addEventListener("pointerup", endPtr);
  canvas.addEventListener("pointercancel", endPtr);
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    cam.tDist = clamp(1 + (cam.tDist - 1) * Math.exp(e.deltaY * 12e-4), 1.03, 14);
    cam.zoomed = true;
  }, { passive: false });
  return { cam, fitDist, pointers };
}

// vfx/felsplanet/quelle/src/rocky/ziele/ziele.js
function createZiele(ext) {
  const { RS, MSAA, OFFSCREEN, ubuf } = ext;
  function ensureTargets(w, h) {
    if (RS.w === w && RS.h === h) return;
    for (const k of ["scene", "hdr2", "depth", "msaa"]) if (RS[k]) RS[k].destroy();
    for (const b of RS.bloom || []) b.tx.destroy();
    RS.w = w;
    RS.h = h;
    const rt = (W, H, fmt) => ext.device.createTexture({ size: [W, H], format: fmt || "rgba16float", usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
    RS.scene = rt(w, h);
    RS.hdr2 = rt(w, h);
    RS.depth = ext.device.createTexture({ size: [w, h], format: "depth24plus", sampleCount: MSAA, usage: GPUTextureUsage.RENDER_ATTACHMENT });
    RS.msaa = MSAA > 1 ? ext.device.createTexture({ size: [w, h], format: "rgba16float", sampleCount: MSAA, usage: GPUTextureUsage.RENDER_ATTACHMENT }) : null;
    RS.sceneV = RS.scene.createView();
    RS.hdr2V = RS.hdr2.createView();
    RS.depthV = RS.depth.createView();
    RS.msaaV = RS.msaa ? RS.msaa.createView() : null;
    if (OFFSCREEN) {
      if (RS.out) RS.out.destroy();
      RS.out = ext.device.createTexture({ size: [w, h], format: ext.format, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC | GPUTextureUsage.TEXTURE_BINDING });
      RS.outV = RS.out.createView();
    }
    RS.bloom = [];
    let bw = w >> 1, bh = h >> 1;
    for (let i = 0; i < 6 && bw >= 4 && bh >= 4; i++) {
      const tx = rt(bw, bh);
      RS.bloom.push({ tx, v: tx.createView(), w: bw, h: bh, pd: ubuf(16), pu: ubuf(16) });
      bw >>= 1;
      bh >>= 1;
    }
    const pg = (buf, a, b) => ext.device.createBindGroup({ layout: ext.L.post, entries: [{ binding: 0, resource: { buffer: buf } }, { binding: 1, resource: a }, { binding: 2, resource: b || a }] });
    RS.pgComp = pg(ext.ppDummy, RS.sceneV);
    RS.pgFinNoBloom = pg(ext.ppDummy, RS.hdr2V);
    RS.pgFin = RS.bloom.length ? pg(ext.ppDummy, RS.hdr2V, RS.bloom[0].v) : RS.pgFinNoBloom;
    RS.bloom.forEach((b, i) => {
      b.gDown = pg(b.pd, i === 0 ? RS.hdr2V : RS.bloom[i - 1].v);
      b.gUp = pg(b.pu, b.v);
    });
  }
  return { ensureTargets };
}

// vfx/felsplanet/quelle/src/rocky/atmosphaere/atmosphaere.js
function createAtmosphaere(ext) {
  const { S, RS, dispatch, makeCtx } = ext;
  function atmoParams() {
    const k = S.thick, Rkm = 6371, on = S.modAtmo ? 1 : 0;
    const scale = Rkm * 1e3 / k;
    return {
      HR: 8 / Rkm * k,
      HM: 1.2 / Rkm * k,
      Rt: 1 + 60 / Rkm * k,
      bR: [5802e-9, 13558e-9, 331e-7].map((v) => v * scale * S.atmo * on),
      bM: 3996e-9 * scale * S.haze * on,
      bMe: 444e-8 * scale * S.haze * on,
      bO: [65e-8, 1881e-9, 85e-9].map((v) => v * scale * S.atmo * on),
      oz: [25 / Rkm * k, 15 / Rkm * k]
    };
  }
  function updateTrans(enc) {
    if (!S.modAtmo || !ext.P.trans) return;
    const key = `${S.thick}|${S.atmo}|${S.haze}|${S.modAtmo}`;
    if (key === RS.transKey) return;
    RS.transKey = key;
    const A = atmoParams();
    const p = new Float32Array(32);
    p.set([1, A.Rt, A.HR, A.HM, ...A.bR, A.bMe, ...A.bO, 0, A.oz[0], A.oz[1], 0, 0]);
    dispatch(makeCtx(enc), ext.P.trans, RS.bgTrans, p, 32, 8);
  }
  return { atmoParams, updateTrans };
}

// vfx/felsplanet/quelle/src/rocky/logik/wirbel.js
function windOmegaJS(lat) {
  const a = Math.abs(lat);
  const u = -0.9 * Math.sin(6 * a) + 0.35 * Math.exp(-(((a - 0.75) / 0.18) ** 2));
  return u / Math.max(Math.cos(lat), 0.3);
}
function spawnCyclone(R, birth, tropical) {
  const north = R() < 0.5;
  const lat = (north ? 1 : -1) * (tropical ? 0.2 + R() * 0.2 : 0.55 + R() * 0.5);
  return {
    R,
    tropical,
    lat,
    lon: R() * Math.PI * 2,
    birth,
    life: tropical ? 90 + R() * 60 : 55 + R() * 55,
    s: (north ? -1 : 1) * (tropical ? 5.5 + R() * 2 : 2.2 + R() * 2.2),
    r: tropical ? 0.045 + R() * 0.025 : 0.1 + R() * 0.09
  };
}

// vfx/felsplanet/quelle/src/rocky/wirbel/wirbel.js
function createWirbel(ext) {
  const { S } = ext;
  const CLOUD_PERIOD = 70;
  const cyclones = [];
  function initCyclones(seed) {
    const R = rng(seed + "|cyclones");
    cyclones.length = 0;
    for (let i = 0; i < 6; i++) {
      const c = spawnCyclone(R, 0, i === 0);
      c.birth = ext.simTime - R() * c.life;
      cyclones.push(c);
    }
  }
  const cycA = new Float32Array(24), cycB = new Float32Array(24);
  function updateCyclones() {
    for (let i = 0; i < cyclones.length; i++) {
      let c = cyclones[i];
      let age = ext.simTime - c.birth;
      if (age > c.life || age < 0) {
        c = cyclones[i] = spawnCyclone(c.R, ext.simTime, c.tropical);
        age = 0;
      }
      const lon = c.lon + windOmegaJS(c.lat) * S.wind * 0.35 * age / CLOUD_PERIOD;
      const env = Math.sin(Math.PI * age / c.life);
      cycA.set([Math.cos(c.lat) * Math.sin(lon), Math.sin(c.lat), Math.cos(c.lat) * Math.cos(lon), c.s * env], i * 4);
      cycB.set([c.r, age / c.life, c.tropical ? 1 : 0, 0], i * 4);
    }
  }
  return { CLOUD_PERIOD, initCyclones, cycA, cycB, updateCyclones };
}

// vfx/felsplanet/quelle/src/sky/sky.js
var SKY_GEN_WGSL = "";
var SKY_DRAW_WGSL = "";
var skyParams = () => new Float32Array(32);

// vfx/felsplanet/quelle/src/rocky/main.js
function run(opts = {}) {
  const kopflos = opts.kopflos || null;
  const Q = kopflos ? new URLSearchParams({ offscreen: "1", seed: String(kopflos.seed), nebula: "0", stars: "0", flare: "0", res: String(kopflos.aufloesung || 1024), cres: "1024", nres: "64", ...kopflos.mond ? { body: "moon" } : {}, ...Object.fromEntries(Object.entries(kopflos.q || {}).map(([k, v]) => [k, String(v)])) }) : new URLSearchParams(location.search);
  const coarse = matchMedia("(max-width: 760px), (pointer: coarse)").matches;
  const { S, DEF, randomSeed, cloudRes, nebRes } = createZustand(Q, coarse);
  if (kopflos) {
    S.modSun = false;
    S.rotate = false;
  }
  let PP = planetParams(S.seed);
  const ersatz = /* @__PURE__ */ new Map();
  const $ = (id) => kopflos && id === "panel-body" && kopflos.menuWurzel || document.getElementById(kopflos ? "" : id) || (kopflos ? ersatz.get(id) ?? (ersatz.set(id, document.createElement("div")), ersatz.get(id)) : null);
  const menu = { panel: null };
  const buildUI = () => {
  };
  const drawBiome = () => {
  };
  const lutCanvas = null;
  const canvas = kopflos ? Object.assign(document.createElement("canvas"), { width: kopflos.breite, height: kopflos.hoehe }) : $("view");
  function fail(msg) {
    const el = $("status");
    el.hidden = false;
    el.textContent = msg;
    throw new Error(msg);
  }
  let device, adapter, context, format, P, L;
  const OFFSCREEN = Q.has("offscreen");
  let ansicht = null;
  const MSAA = Number(Q.get("msaa")) === 4 ? 4 : 1;
  const GPU_RS = {};
  const VF = 3;
  const mipLevels = (n) => Math.floor(Math.log2(n)) + 1;
  const J_SLOTS = 1024, J_STRIDE = 256;
  let jBuf, jSlot = 0;
  let uBuf, uData = new Float32Array(204), dPlanet, dCloud, ppDummy, samp;
  const { initGPU, makeLayouts, startPipelines, neueVarianten } = createGpuStart({ fail, OFFSCREEN, kopflos, canvas, S, VF, COMMON, NOISE, GEN, CLOUDGEN, SKY_GEN_WGSL, TRANS, MIP, UDECL, TEXH, VOLC, VOLC_AUS, HYDRO_WARP, WELLEN, WELLEN_AUS, ATMO, ATMO_AUS, ATMO_POST, ATMO_POST_AUS, BLOOM, BLOOM_AUS, FLARE, FLARE_AUS, SCHATTEN, SCHATTEN_AUS, SAUM, SAUM_AUS, EROSION, EROSION_AUS, FLUSS_GEN, FLUSS_GEN_AUS, FLUSS_SZENE, FLUSS_SZENE_AUS, TERRASSEN, TERRASSEN_AUS, FEINDETAIL, FEINDETAIL_AUS, WASSER, WASSER_AUS, BRANDUNG, BRANDUNG_AUS, MEEREIS, MEEREIS_AUS, KAVITAET, KAVITAET_AUS, GEOMORPH, GEOMORPH_AUS, RELIEF, RELIEF_AUS, HIMMEL_AUS, SONNE, SONNE_AUS, BIOM_ERDE, GEBIRGE, GEBIRGE_AUS, ANSICHTEN_DEBUG, ANSICHTEN_DEBUG_AUS, WOLKEN, WOLKEN_AUS, SCENE, SKY_DRAW_WGSL, POST, MSAA, get adapter() {
    return adapter;
  }, set adapter(v) {
    adapter = v;
  }, get device() {
    return device;
  }, set device(v) {
    device = v;
  }, get format() {
    return format;
  }, set format(v) {
    format = v;
  }, get context() {
    return context;
  }, set context(v) {
    context = v;
  }, get L() {
    return L;
  }, set L(v) {
    L = v;
  } });
  function texArray(N, fmt, levels, extra = 0) {
    return device.createTexture({
      size: [N, N, 6],
      format: fmt,
      mipLevelCount: levels,
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING | extra
    });
  }
  const arrView = (tx) => tx.createView({ dimension: "2d-array" });
  const lvl0 = (tx) => tx.createView({ dimension: "2d-array", baseMipLevel: 0, mipLevelCount: 1 });
  const genBG = (target, hydro) => device.createBindGroup({ layout: L.genH, entries: [
    { binding: 0, resource: { buffer: jBuf, size: 160 } },
    { binding: 1, resource: target },
    { binding: 2, resource: arrView(hydro || RS.hydroNone) },
    { binding: 3, resource: samp }
  ] });
  const ubuf = (size) => device.createBuffer({ size, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  let texIds = 0;
  const tagged = (tx) => {
    tx.fgpId = ++texIds;
    return tx;
  };
  let meshPlanet, meshCloud;
  const { cubeSphere, patchGrid, SPLIT, buildPatches } = createNetz({ coarse, get device() {
    return device;
  }, set device(v) {
    device = v;
  } });
  const RS = { nPrev: 128, nFull: 0, fullReady: false, cloudReady: false, nebReady: false, transKey: "", w: 0, h: 0 };
  const { initResources, mainGroup } = createRessourcen({ J_SLOTS, J_STRIDE, ubuf, RS, tagged, texArray, mipLevels, cloudRes, nebRes, genBG, lvl0, arrView, patchGrid, PATCH_G, cubeSphere, coarse, get samp() {
    return samp;
  }, set samp(v) {
    samp = v;
  }, get device() {
    return device;
  }, set device(v) {
    device = v;
  }, get jBuf() {
    return jBuf;
  }, set jBuf(v) {
    jBuf = v;
  }, get uBuf() {
    return uBuf;
  }, set uBuf(v) {
    uBuf = v;
  }, get uData() {
    return uData;
  }, set uData(v) {
    uData = v;
  }, get dPlanet() {
    return dPlanet;
  }, set dPlanet(v) {
    dPlanet = v;
  }, get dCloud() {
    return dCloud;
  }, set dCloud(v) {
    dCloud = v;
  }, get ppDummy() {
    return ppDummy;
  }, set ppDummy(v) {
    ppDummy = v;
  }, get L() {
    return L;
  }, set L(v) {
    L = v;
  }, get meshPlanet() {
    return meshPlanet;
  }, set meshPlanet(v) {
    meshPlanet = v;
  }, get meshCloud() {
    return meshCloud;
  }, set meshCloud(v) {
    meshCloud = v;
  } });
  const { makeCtx, dispatch, genMips, tileParams } = createRechnen({ J_STRIDE, J_SLOTS, get jSlot() {
    return jSlot;
  }, set jSlot(v) {
    jSlot = v;
  }, get device() {
    return device;
  }, set device(v) {
    device = v;
  }, get jBuf() {
    return jBuf;
  }, set jBuf(v) {
    jBuf = v;
  } });
  let jobs = [], jobTotal = 0, jobDone = 0, genToken = 0, regenBusy = 0;
  let cdf = null, moistQ = [0, 1];
  let seaH = 0.5;
  let lutDirty = false;
  const { eroOct, genParams, queueTiles, runJobs, quantile, seaFromFraction, makeFullMap, queueSky } = createErzeugung({ S, dispatch, tileParams, makeCtx, J_SLOTS, texArray, mipLevels, tagged, RS, skyParams, nebRes, get PP() {
    return PP;
  }, set PP(v) {
    PP = v;
  }, get seaH() {
    return seaH;
  }, set seaH(v) {
    seaH = v;
  }, get genToken() {
    return genToken;
  }, set genToken(v) {
    genToken = v;
  }, get jobs() {
    return jobs;
  }, set jobs(v) {
    jobs = v;
  }, get jobTotal() {
    return jobTotal;
  }, set jobTotal(v) {
    jobTotal = v;
  }, get jobDone() {
    return jobDone;
  }, set jobDone(v) {
    jobDone = v;
  }, get cdf() {
    return cdf;
  }, set cdf(v) {
    cdf = v;
  }, get device() {
    return device;
  }, set device(v) {
    device = v;
  }, get P() {
    return P;
  }, set P(v) {
    P = v;
  } });
  let riverT = 0;
  const { buildRiverLines, buildHydro } = createFluesse({
    S,
    RS,
    coarse,
    mipLevels,
    tagged,
    makeCtx,
    dispatch,
    genParams,
    genBG,
    tileParams,
    get device() {
      return device;
    },
    get P() {
      return P;
    },
    get moistQ() {
      return moistQ;
    },
    get genToken() {
      return genToken;
    },
    get seaH() {
      return seaH;
    }
  });
  const { CLOUD_PERIOD, initCyclones, cycA, cycB, updateCyclones } = createWirbel({ S, get simTime() {
    return simTime;
  }, set simTime(v) {
    simTime = v;
  } });
  async function variantenNachziehen() {
    const neu = await neueVarianten();
    if (neu) Object.assign(P, neu);
  }
  const { regenerate, wolkenErzeugen, himmelErzeugen } = createNeuberechnung({ S, RS, makeCtx, dispatch, tileParams, genParams, genMips, quantile, seaFromFraction, drawBiome, buildRiverLines, buildHydro, makeFullMap, genBG, lvl0, queueTiles, initCyclones, cloudRes, queueSky, variantenNachziehen, get genToken() {
    return genToken;
  }, set genToken(v) {
    genToken = v;
  }, get jobs() {
    return jobs;
  }, set jobs(v) {
    jobs = v;
  }, get jobTotal() {
    return jobTotal;
  }, set jobTotal(v) {
    jobTotal = v;
  }, get jobDone() {
    return jobDone;
  }, set jobDone(v) {
    jobDone = v;
  }, get regenBusy() {
    return regenBusy;
  }, set regenBusy(v) {
    regenBusy = v;
  }, get device() {
    return device;
  }, set device(v) {
    device = v;
  }, get P() {
    return P;
  }, set P(v) {
    P = v;
  }, get L() {
    return L;
  }, set L(v) {
    L = v;
  }, get cdf() {
    return cdf;
  }, set cdf(v) {
    cdf = v;
  }, get moistQ() {
    return moistQ;
  }, set moistQ(v) {
    moistQ = v;
  }, get PP() {
    return PP;
  }, set PP(v) {
    PP = v;
  }, get seaH() {
    return seaH;
  }, set seaH(v) {
    seaH = v;
  } });
  const { atmoParams, updateTrans } = createAtmosphaere({ S, RS, dispatch, makeCtx, get P() {
    return P;
  }, set P(v) {
    P = v;
  } });
  const { ensureTargets } = createZiele({ RS, MSAA, OFFSCREEN, ubuf, get device() {
    return device;
  }, set device(v) {
    device = v;
  }, get L() {
    return L;
  }, set L(v) {
    L = v;
  }, get format() {
    return format;
  }, get ppDummy() {
    return ppDummy;
  }, set ppDummy(v) {
    ppDummy = v;
  } });
  const { cam, fitDist, pointers } = createKamera({ S, canvas });
  const { changed, setStyle, newSeed } = createReaktion({ kopflos, variantenNachziehen, wolkenErzeugen, himmelErzeugen, S, RS, menu, regenerate, DEF, queueSky, seaFromFraction, buildRiverLines, buildUI, $, setLang, randomSeed, get device() {
    return device;
  }, set device(v) {
    device = v;
  }, get seaH() {
    return seaH;
  }, set seaH(v) {
    seaH = v;
  }, get lutDirty() {
    return lutDirty;
  }, set lutDirty(v) {
    lutDirty = v;
  }, get riverT() {
    return riverT;
  }, set riverT(v) {
    riverT = v;
  }, get PP() {
    return PP;
  }, set PP(v) {
    PP = v;
  } });
  let spin = 0.6, simTime = 0;
  const { render } = createZeichnen({ get ansicht() {
    return ansicht;
  }, S, coarse, RS, eroOct, cloudRes, nebRes, cycA, cycB, canvas, ensureTargets, updateTrans, drawBiome, atmoParams, cam, fitDist, updateCyclones, CLOUD_PERIOD, SPLIT, mainGroup, buildPatches, PATCH_G, OFFSCREEN, get uData() {
    return uData;
  }, set uData(v) {
    uData = v;
  }, get simTime() {
    return simTime;
  }, set simTime(v) {
    simTime = v;
  }, get moistQ() {
    return moistQ;
  }, set moistQ(v) {
    moistQ = v;
  }, get PP() {
    return PP;
  }, set PP(v) {
    PP = v;
  }, get seaH() {
    return seaH;
  }, set seaH(v) {
    seaH = v;
  }, get device() {
    return device;
  }, set device(v) {
    device = v;
  }, get uBuf() {
    return uBuf;
  }, set uBuf(v) {
    uBuf = v;
  }, get lutDirty() {
    return lutDirty;
  }, set lutDirty(v) {
    lutDirty = v;
  }, get spin() {
    return spin;
  }, set spin(v) {
    spin = v;
  }, get dPlanet() {
    return dPlanet;
  }, set dPlanet(v) {
    dPlanet = v;
  }, get dCloud() {
    return dCloud;
  }, set dCloud(v) {
    dCloud = v;
  }, get P() {
    return P;
  }, set P(v) {
    P = v;
  }, get meshPlanet() {
    return meshPlanet;
  }, set meshPlanet(v) {
    meshPlanet = v;
  }, get meshCloud() {
    return meshCloud;
  }, set meshCloud(v) {
    meshCloud = v;
  }, get context() {
    return context;
  }, set context(v) {
    context = v;
  } });
  let last = performance.now(), budget = 256 * 256 * 2, fpsAcc = 0, fpsN = 0, fpsT = 0;
  const urlScale = Number(Q.get("scale")) || 0;
  let dynScale = 1, perfT = 0, perfAcc = 0, perfN = 0;
  const { step, planetsApi } = createSchleife({ get P() {
    return P;
  }, get seaH() {
    return seaH;
  }, variantenNachziehen, S, canvas, urlScale, coarse, pointers, cam, runJobs, $, OFFSCREEN, render, RS, buildUI, regenerate, newSeed, changed, fitDist, Q, get dynScale() {
    return dynScale;
  }, set dynScale(v) {
    dynScale = v;
  }, get jobs() {
    return jobs;
  }, set jobs(v) {
    jobs = v;
  }, get perfAcc() {
    return perfAcc;
  }, set perfAcc(v) {
    perfAcc = v;
  }, get perfN() {
    return perfN;
  }, set perfN(v) {
    perfN = v;
  }, get perfT() {
    return perfT;
  }, set perfT(v) {
    perfT = v;
  }, get last() {
    return last;
  }, set last(v) {
    last = v;
  }, get spin() {
    return spin;
  }, set spin(v) {
    spin = v;
  }, get simTime() {
    return simTime;
  }, set simTime(v) {
    simTime = v;
  }, get device() {
    return device;
  }, set device(v) {
    device = v;
  }, get budget() {
    return budget;
  }, set budget(v) {
    budget = v;
  }, get jobDone() {
    return jobDone;
  }, set jobDone(v) {
    jobDone = v;
  }, get jobTotal() {
    return jobTotal;
  }, set jobTotal(v) {
    jobTotal = v;
  }, get fpsAcc() {
    return fpsAcc;
  }, set fpsAcc(v) {
    fpsAcc = v;
  }, get fpsN() {
    return fpsN;
  }, set fpsN(v) {
    fpsN = v;
  }, get fpsT() {
    return fpsT;
  }, set fpsT(v) {
    fpsT = v;
  }, get regenBusy() {
    return regenBusy;
  }, set regenBusy(v) {
    regenBusy = v;
  }, get PP() {
    return PP;
  }, set PP(v) {
    PP = v;
  } });
  async function boot() {
    await initGPU();
    makeLayouts();
    const { list, mods } = startPipelines();
    const names = Object.keys(list);
    let done = 0;
    const show = () => {
      $("genbar").hidden = false;
      $("gen-text").textContent = `${t("\xDCbersetze Shader", "Compiling shaders")} ${done}/${names.length}`;
      $("gen-fill").style.width = `${100 * done / names.length}%`;
    };
    show();
    try {
      const res = await Promise.all(names.map((k) => list[k].then((p) => {
        done++;
        show();
        return p;
      })));
      P = Object.fromEntries(names.map((k, i) => [k, res[i]]));
    } catch (e) {
      const msgs = [];
      for (const [k, m] of Object.entries(mods)) {
        const info = await m.getCompilationInfo();
        for (const x of info.messages) if (x.type === "error") msgs.push(`${k}:${x.lineNum}:${x.linePos} ${x.message}`);
      }
      console.error(msgs.join("\n"));
      fail("Shader: " + (msgs.slice(0, 6).join("\n") || String(e.message || e)));
    }
    initResources();
    regenerate();
    if (!kopflos) {
      window.planets = planetsApi;
      requestAnimationFrame(step);
    }
  }
  if (!kopflos) {
    boot().catch((e) => {
      if (!$("status").textContent) fail(String(e.message || e));
    });
    return;
  }
  const api = {
    S,
    /** Pipelines übersetzt, Karten erzeugt (keine offenen Aufgaben) */
    get bereit() {
      return !!P && jobs.length === 0 && regenBusy === 0;
    },
    setzeGroesse(w, h) {
      canvas.width = w;
      canvas.height = h;
    },
    /** Steckbrief des echt berechneten Planeten als Zeilen. */
    fakten() {
      return [
        ["Seed", String(S.seed)],
        ["Wasseranteil", `${Math.round(100 * PP.water)} %`],
        ["Wolkenbedeckung", `${Math.round(100 * S.cover)} %`],
        ["Gebirgsanteil", `${Math.round(100 * PP.mountains)} %`],
        ["Kartenaufl\xF6sung", `${S.res}\xB2`],
        ["Vulkane", S.volcanoOn ? `an (${Math.round(S.volcanoes * 100)} %)` : "aus"]
      ];
    },
    /** Einen Regler von außen setzen (wie im Menü), z. B. die Kartenauflösung `res`. */
    setze(k, v) {
      S[k] = v;
      changed({ k });
    },
    /** Das Menü des Gesteinsplaneten (alle Regler und Bausteine-Schalter) in `wurzel` aufbauen; null = entfernen. */
    /** Neuer Planet aus dem Seed der Welt; die Karten entstehen in den nächsten Bildern (`arbeite`). */
    setzeSeed(seed) {
      newSeed(String(seed));
    },
    /** Erzeugungsaufgaben im Zeitbudget (Pixel pro Aufruf) abarbeiten. */
    arbeite(pixel = 3e6) {
      if (!P || !jobs.length) return;
      const enc = device.createCommandEncoder();
      runJobs(enc, pixel);
      device.queue.submit([enc.finish()]);
    },
    /** Alle GPU-Ressourcen dieser Instanz freigeben (Texturen, Puffer); danach nicht mehr benutzen. */
    freigeben() {
      const weg = (x) => {
        if (x && typeof x.destroy === "function") {
          try {
            x.destroy();
          } catch {
          }
        } else if (Array.isArray(x)) x.forEach(weg);
      };
      Object.values(RS).forEach(weg);
      [jBuf, uBuf, dPlanet, dCloud, ppDummy].forEach(weg);
      jBuf = uBuf = dPlanet = dCloud = ppDummy = null;
    },
    /** Zeichnet aus der Kamera der Welt; Rückgabe: Textur (RGBA8, Hintergrund schwarz). */
    zeichne(a, dt) {
      ansicht = a;
      spin = a.drehung;
      simTime += dt;
      const enc = device.createCommandEncoder();
      render(enc);
      device.queue.submit([enc.finish()]);
      return RS.out;
    }
  };
  return boot().then(() => api);
}

// vfx/felsplanet/quelle/src/math.ts
function perspective(fovY, aspect, near, far) {
  const f = 1 / Math.tan(fovY / 2);
  const m = new Float32Array(16);
  m[0] = f / aspect;
  m[5] = f;
  m[10] = far / (near - far);
  m[11] = -1;
  m[14] = near * far / (near - far);
  return m;
}
function lookAt2(eye, target, up) {
  const z = normalize(sub(eye, target));
  const x = normalize(cross(up, z));
  const y = cross(z, x);
  return new Float32Array([
    x[0],
    y[0],
    z[0],
    0,
    x[1],
    y[1],
    z[1],
    0,
    x[2],
    y[2],
    z[2],
    0,
    -dot(x, eye),
    -dot(y, eye),
    -dot(z, eye),
    1
  ]);
}
function multiply(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
      o[c * 4 + r] = s;
    }
  return o;
}
function invert(m) {
  const inv = new Float32Array(16);
  inv[0] = m[5] * m[10] * m[15] - m[5] * m[11] * m[14] - m[9] * m[6] * m[15] + m[9] * m[7] * m[14] + m[13] * m[6] * m[11] - m[13] * m[7] * m[10];
  inv[4] = -m[4] * m[10] * m[15] + m[4] * m[11] * m[14] + m[8] * m[6] * m[15] - m[8] * m[7] * m[14] - m[12] * m[6] * m[11] + m[12] * m[7] * m[10];
  inv[8] = m[4] * m[9] * m[15] - m[4] * m[11] * m[13] - m[8] * m[5] * m[15] + m[8] * m[7] * m[13] + m[12] * m[5] * m[11] - m[12] * m[7] * m[9];
  inv[12] = -m[4] * m[9] * m[14] + m[4] * m[10] * m[13] + m[8] * m[5] * m[14] - m[8] * m[6] * m[13] - m[12] * m[5] * m[10] + m[12] * m[6] * m[9];
  inv[1] = -m[1] * m[10] * m[15] + m[1] * m[11] * m[14] + m[9] * m[2] * m[15] - m[9] * m[3] * m[14] - m[13] * m[2] * m[11] + m[13] * m[3] * m[10];
  inv[5] = m[0] * m[10] * m[15] - m[0] * m[11] * m[14] - m[8] * m[2] * m[15] + m[8] * m[3] * m[14] + m[12] * m[2] * m[11] - m[12] * m[3] * m[10];
  inv[9] = -m[0] * m[9] * m[15] + m[0] * m[11] * m[13] + m[8] * m[1] * m[15] - m[8] * m[3] * m[13] - m[12] * m[1] * m[11] + m[12] * m[3] * m[9];
  inv[13] = m[0] * m[9] * m[14] - m[0] * m[10] * m[13] - m[8] * m[1] * m[14] + m[8] * m[2] * m[13] + m[12] * m[1] * m[10] - m[12] * m[2] * m[9];
  inv[2] = m[1] * m[6] * m[15] - m[1] * m[7] * m[14] - m[5] * m[2] * m[15] + m[5] * m[3] * m[14] + m[13] * m[2] * m[7] - m[13] * m[3] * m[6];
  inv[6] = -m[0] * m[6] * m[15] + m[0] * m[7] * m[14] + m[4] * m[2] * m[15] - m[4] * m[3] * m[14] - m[12] * m[2] * m[7] + m[12] * m[3] * m[6];
  inv[10] = m[0] * m[5] * m[15] - m[0] * m[7] * m[13] - m[4] * m[1] * m[15] + m[4] * m[3] * m[13] + m[12] * m[1] * m[7] - m[12] * m[3] * m[5];
  inv[14] = -m[0] * m[5] * m[14] + m[0] * m[6] * m[13] + m[4] * m[1] * m[14] - m[4] * m[2] * m[13] - m[12] * m[1] * m[6] + m[12] * m[2] * m[5];
  inv[3] = -m[1] * m[6] * m[11] + m[1] * m[7] * m[10] + m[5] * m[2] * m[11] - m[5] * m[3] * m[10] - m[9] * m[2] * m[7] + m[9] * m[3] * m[6];
  inv[7] = m[0] * m[6] * m[11] - m[0] * m[7] * m[10] - m[4] * m[2] * m[11] + m[4] * m[3] * m[10] + m[8] * m[2] * m[7] - m[8] * m[3] * m[6];
  inv[11] = -m[0] * m[5] * m[11] + m[0] * m[7] * m[9] + m[4] * m[1] * m[11] - m[4] * m[3] * m[9] - m[8] * m[1] * m[7] + m[8] * m[3] * m[5];
  inv[15] = m[0] * m[5] * m[10] - m[0] * m[6] * m[9] - m[4] * m[1] * m[10] + m[4] * m[2] * m[9] + m[8] * m[1] * m[6] - m[8] * m[2] * m[5];
  const det = m[0] * inv[0] + m[1] * inv[4] + m[2] * inv[8] + m[3] * inv[12];
  for (let i = 0; i < 16; i++) inv[i] /= det;
  return inv;
}
var sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
var dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
var cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
var normalize = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export {
  invert,
  lookAt2 as lookAt,
  multiply,
  perspective,
  run
};
