// kopf.wgsl – gemeinsame Daten und Funktionen aller Rechenschritte. Formelnummern = FORMELWERK.md.
// Wird vor jedes Rechen-Modul gesetzt (wgsl.js). Enthält: Parameterblock, Gitterindizes (P0), Umgebung (P2),
// Zustandsgleichung (P3), Schwerkraft relativ zur Umgebung (P4), Objekte (P13).

struct Quelle { a: vec4f, b: vec4f, c: vec4f, d: vec4f }
// a: Mittelpunkt xyz [m], Radius [m]
// b: Geschwindigkeit xyz [m/s], an (0 aus, 1 alles setzen, 2 nur Stoffe und θ – Zündflamme ohne Strömung)
// c: Stoffwerte s_B, s_R, q_v, q_c im Quellgebiet
// d: θ im Quellgebiet [K] (0 = unverändert), Form (0 Kugel, 1 Zylinder entlang b.xyz), Halblänge [m], -
struct Objekt { a: vec4f, b: vec4f, c: vec4f, d: vec4f }
// a: Mittelpunkt xyz [m], Radius [m]
// b: Geschwindigkeit xyz [m/s], Typ (0 aus, 1 Kugel, 2 Kapsel senkrecht, 3 Tasse (Zylinder innen frei), 4 Planet, 5 Hügelboden, 6 Zylinder senkrecht, 7 Deckel-Kugelschale, lichtdurchlässig)
// c: Winkelgeschwindigkeit xyz [rad/s], Halbhöhe [m] (Kapsel)
// d: T an der Oberfläche [K] (0 = nicht setzen), Hügelhöhe [m] bzw. Tag-Erwärmung ΔT [K] (Planet), Hügel-Wellenlänge [m], nass (1: Oberfläche verdunstet bis Sättigung)

struct Param {
  n: vec4u,      // nx, ny, nz, Schalter (Bits siehe unten)
  rand: vec4u,   // Wandbits x-,x+,y-,y+,z-,z+ (Bit 0..5; 1 = Wand, 0 = offen), Lichtteiler (1/2), Anzahl Quellen, Anzahl Objekte
  zt: vec4f,     // h [m], Δt [s], Zeit [s], Schrittzähler
  g: vec4f,      // Schwerevektor [m/s²] (flach), |g|
  pl: vec4f,     // Planetenmitte xyz [m], Planetenradius [m] (nur Schalter RADIAL)
  amb: vec4f,    // T0 [K], Γ [K/m], z_Tropopause [m], p0 [Pa]                         (P2, HB03 Gl. 5)
  amb2: vec4f,   // R_d [J/(kg K)], κ, Bezugsdruck p̂ [Pa] (θ-Definition), Umgebungs-q_v-Anteil der Sättigung (rel. Feuchte)
  m: vec4f,      // Zuladung m_B, m_R, m_qv, m_qc                                          (P3)
  fe: vec4f,     // T_Zünd [K], T_max [K], S [m/s], vorgemischt (0/1)                    (P8, NG02)
  fe2: vec4f,    // Y_Ruß [kg/kg Brennstoff], c_T [K/s], AFR (stöchiometrisch Luft/Brennstoff), -   (P8)
  ko: vec4f,     // C_kalt, C_heiß, U_Szene [m/s], Rühr-Faktor                             (P11, P12)
  wa: vec4f,     // L_v [J/kg], c_p [J/(kg K)], Kondensation (0/1), Dissipation a [1/s]     (P9, P10)
  sonne: vec4f,  // Richtung zur Sonne xyz (für Planetenoberfläche), -
  q: array<Quelle, 4>,
  o: array<Objekt, 4>,
}
@group(0) @binding(0) var<uniform> P: Param;

// Optik (FORMELWERK P14) – nur Licht- und Bildmodul binden sie.
struct Optik {
  sa: array<vec4f, 4>,   // σ_a RGB [1/m] je Einheit s_B, s_R, q_v, q_c (FE01 σ_t = C_ext ρ; MO26 Kubelka-Munk-Mischung)
  ss: array<vec4f, 4>,   // σ_s RGB [1/m] je Einheit; w = Henyey-Greenstein g (NG02 Gl. 19)
  sa0: vec4f,            // Grundmedium (Tee) σ_a RGB; w = 1: Schwebstoff s_R verdrängt das Grundmedium (Milch als Volumenanteil)
  ss0: vec4f,            // Grundmedium σ_s RGB; w = g
  sonne: vec4f,          // Richtung zur Sonne xyz, Beleuchtungsstärke [lx]
  sonneF: vec4f,         // Sonnenfarbe rgb (Leuchtdichte 1), Himmelsleuchtdichte [cd/m²]
  himmelF: vec4f,        // Himmelsfarbe rgb, Lichtvolumen an (1)
}
// rf = örtliche Dichte / Bezugsdichte: Stoffmenge je Volumen = Mischungsverhältnis · ρ (heißes Gas trägt weniger Ruß je m³)
fn dichteFaktor(s: vec4f, theta: f32, x: vec3f) -> f32 {
  if (an(FLUESSIG)) { return 1.0; }
  return dichte(theta, s, hoehe(x)) / rhoAmb(0.0);
}
// Temperatur des heißen Produktgases (FORMELWERK P8a): aus T̄ = p·T_p + (1−p)·T_Luft (Massenmischung bei gleichem c_p, wie P8)
// → T_p = (T̄ − (1−p) T_Luft)/p. Ruß entsteht nur im Produktgas, deshalb leuchtet und strahlt er mit T_p, nicht mit T̄.
fn produktT(Tm: f32, p: f32, Tl: f32) -> f32 {
  if (p < 0.02) { return Tm; }
  let Tp = clamp((Tm - (1.0 - p) * Tl) / p, Tm, max(P.fe.y, Tm));
  return mix(Tm, Tp, smoothstep(0.02, 0.15, p));     // weich: 1/p verstärkt Rauschen bei kleinem p [A, numerische Absicherung]
}
fn sigmaT(s: vec4f, O: Optik, frei: f32, rf: f32) -> vec3f {
  var t = vec3f(0.0);
  for (var k = 0; k < 4; k++) { t += rf * s[k] * (O.sa[k].xyz + O.ss[k].xyz); }
  let grund = frei * select(1.0, max(1.0 - s.y, 0.0), O.sa0.w > 0.5);
  return t + grund * (O.sa0.xyz + O.ss0.xyz);
}

// Schalter in P.n.w
const RADIAL: u32 = 1u;        // Schwerkraft zur Planetenmitte (Planetenszene)
const FLUESSIG: u32 = 2u;      // Zustandsgleichung Flüssigkeit (Wassertabelle) statt ideales Gas (P3)
const KUBISCH: u32 = 4u;       // monotone kubische Interpolation FE01 Anh. B statt trilinear (P10)
const MACCORMACK: u32 = 8u;    // SE08 MacCormack statt Semi-Lagrange 1. Ordnung (P10)
const RUEHREN: u32 = 16u;      // Curl-Noise BR07 im Stofftransport (P12)
const KONFINEMENT: u32 = 32u;  // Vorticity Confinement FE01 (P11)
const KLASSISCH: u32 = 64u;    // Vergleich: ρ = konstant im Druckschritt (Boussinesq wie FE01/HA04) statt P5
const AUSDEHNUNG: u32 = 128u;  // Θ aus P7 im Druckschritt
fn an(b: u32) -> bool { return (P.n.w & b) != 0u; }

// ---------- P0 Gitter (MAC, FE01 Anhang A) ----------
fn nx() -> u32 { return P.n.x; }
fn ny() -> u32 { return P.n.y; }
fn nz() -> u32 { return P.n.z; }
fn h() -> f32 { return P.zt.x; }
fn dt() -> f32 { return P.zt.y; }
fn iC(i: u32, j: u32, k: u32) -> u32 { return i + P.n.x * (j + P.n.y * k); }
fn iU(i: u32, j: u32, k: u32) -> u32 { return i + (P.n.x + 1u) * (j + P.n.y * k); }      // u bei (i h, (j+½)h, (k+½)h)
fn iV(i: u32, j: u32, k: u32) -> u32 { return i + P.n.x * (j + (P.n.y + 1u) * k); }      // v bei ((i+½)h, j h, (k+½)h)
fn iW(i: u32, j: u32, k: u32) -> u32 { return i + P.n.x * (j + P.n.y * k); }             // w bei ((i+½)h, (j+½)h, k h), k ≤ nz
fn mitte(i: u32, j: u32, k: u32) -> vec3f { return (vec3f(f32(i), f32(j), f32(k)) + 0.5) * P.zt.x; }
fn wand(b: u32) -> bool { return (P.rand.x & (1u << b)) != 0u; }

// ---------- P2 Umgebung ----------
// Höhe über Grund: flach = y; Planet = Abstand zur Mitte minus Radius.
fn hoehe(x: vec3f) -> f32 {
  if (an(RADIAL)) { return length(x - P.pl.xyz) - P.pl.w; }
  return x.y;
}
// Schwerevektor: flach konstant; Planet zur Mitte (Betrag konstant wie HB03 g).
fn gvec(x: vec3f) -> vec3f {
  if (an(RADIAL)) { return -normalize(x - P.pl.xyz + vec3f(1e-6)) * P.g.w; }
  return P.g.xyz;
}
// T_amb(z): linear mit Γ bis zur Tropopause, darüber konstant (HB03 §2.4).
fn Tamb(z: f32) -> f32 {
  if (an(FLUESSIG)) { return P.amb.x; }
  return P.amb.x - P.amb.y * clamp(z, 0.0, P.amb.z);
}
// p_amb(z): HB03 Gl. 5; oberhalb der Tropopause Grenzfall Γ→0 (exponentiell, FORMELWERK P2).
fn pAmb(z: f32) -> f32 {
  let T0 = P.amb.x; let G = P.amb.y; let zt = P.amb.z; let p0 = P.amb.w; let Rd = P.amb2.x; let g = P.g.w;
  let zz = clamp(z, 0.0, zt);
  var p = p0;
  if (G > 1e-9) { p = p0 * pow(max(1.0 - zz * G / T0, 1e-4), g / (G * Rd)); }
  else { p = p0 * exp(-g * zz / (Rd * T0)); }
  if (z > zt) { p = p * exp(-g * (z - zt) / (Rd * Tamb(zt))); }
  return p;
}
// Exner-Funktion Π = (p/p̂)^κ (HB03 Gl. 3). Flüssigkeit: Π = 1.
fn exner(z: f32) -> f32 {
  if (an(FLUESSIG)) { return 1.0; }
  return pow(pAmb(z) / P.amb2.z, P.amb2.y);
}
fn thetaAmb(z: f32) -> f32 { return Tamb(z) / exner(z); }
// Wasserdichte nach Tabelle ETB: 20 °C 998,21; 80 °C 971,79 kg/m³ (linear dazwischen, FORMELWERK P3).
fn rhoW(T: f32) -> f32 { return 998.21 + (T - 293.15) * (971.79 - 998.21) / 60.0; }
// Umgebungsdichte: ideales Gas ρ = p/(R_d T) (HB03 §2.3); Flüssigkeit: Wassertabelle.
fn rhoAmb(z: f32) -> f32 {
  if (an(FLUESSIG)) { return rhoW(P.amb.x); }
  return pAmb(z) / (P.amb2.x * Tamb(z));
}

// ---------- P3 Zustandsgleichung der Mischung ----------
// ρ = ρ_amb(z) · Φ(θ,z) · (1 + Σ m_k s_k);  Gas: Φ = θ_amb/θ;  Flüssigkeit: Φ = ρ_W(T)/ρ_W(T0).
fn dichte(theta: f32, s: vec4f, z: f32) -> f32 {
  var phi: f32;
  if (an(FLUESSIG)) { phi = rhoW(theta) / rhoW(P.amb.x); }
  else { phi = thetaAmb(z) / max(theta, 1.0); }
  return rhoAmb(z) * phi * max(1.0 + dot(P.m, s), 1e-3);
}

// ---------- P4 Schwerkraft relativ zur Umgebung ----------
// a = g (ρ − ρ_amb)/ρ  (exakte Form von HB03 Gl. 4, FE01 Gl. 8, HA04 Gl. 21/22)
fn auftrieb(rho: f32, x: vec3f) -> vec3f {
  let ra = rhoAmb(hoehe(x));
  return gvec(x) * (rho - ra) / rho;
}

// ---------- P13 Objekte ----------
// Belegung: Objektnummer+1, 0 = frei.
fn festBei(x: vec3f) -> u32 {
  for (var o = 0u; o < P.rand.w; o++) {
    let ob = P.o[o]; let typ = u32(ob.b.w); let c = ob.a.xyz; let r = ob.a.w;
    if (typ == 1u && length(x - c) < r) { return o + 1u; }
    if (typ == 2u) {
      let hh = ob.c.w; let q = vec3f(x.x, clamp(x.y, c.y - hh, c.y + hh), x.z);
      if (length(x - vec3f(c.x, q.y, c.z)) < r) { return o + 1u; }
    }
    if (typ == 3u && length(x.xz - c.xz) > r) { return o + 1u; }
    if (typ == 4u && length(x - c) < r) { return o + 1u; }
    if (typ == 5u && x.y < hueg(x.xz, ob.d.y, ob.d.z)) { return o + 1u; }
    if (typ == 6u && length(x.xz - c.xz) < r && abs(x.y - c.y) < ob.c.w) { return o + 1u; }
    if (typ == 7u && length(x - c) > r) { return o + 1u; }          // Deckel: Kugelschale oberhalb der Atmosphäre (HB03 §3.1 fester Oberrand)
  }
  return 0u;
}
// Geschwindigkeit eines Objektpunkts: V + Ω × (x − c)  (BR07 Gl. 6, FE01 §4 bewegte Objekte)
fn objektGeschw(id: u32, x: vec3f) -> vec3f {
  let ob = P.o[id - 1u];
  return ob.b.xyz + cross(ob.c.xyz, x - ob.a.xyz);
}

// ---------- Rauschen: Summe zufälliger Fourier-Moden ψ = Σ cos(k_n·x + φ_n) [BR07 Gl. 1; eigene Umsetzung, Streuung gitterfrei, kein Zellraster] ----------
// Für Hügel (P13), Planetenland und Rühren (P12). Richtungen gleichverteilt auf der Kugel, Wellenzahlen 2π·(0,6 … 1,65) je Einheitslänge, Phasen gleichverteilt;
// 12 Moden, Faktor 0,2 gibt ungefähr den Wertebereich ±1 (Standardabweichung 0,2·√6 ≈ 0,5).
// Ganzzahl-Streufunktion (eigene Fassung, wie lib/kern/streu.wgsl)
fn streu_u32(v: u32) -> u32 {
  var h = (v + 0x2f8d5b17u) * 0x7d2b9a4fu;
  h = (h ^ (h >> 15u)) * 0x4e91c6a3u;
  h = (h ^ (h >> 13u)) * 0xb36a8f2du;
  return h ^ (h >> 16u);
}
fn streu_3u(p: vec3u) -> u32 { return streu_u32(p.x + streu_u32(p.y + streu_u32(p.z))); }
fn streu_01(h: u32) -> f32 { return f32(h >> 8u) / 16777216.0; }   // obere 24 Bit → [0, 1), in f32 exakt
fn rk_hash3(n: u32) -> vec3f {
  let h = streu_u32(n);
  return vec3f(streu_01(streu_u32(h + 1u)), streu_01(streu_u32(h + 2u)), streu_01(streu_u32(h + 3u)));
}
fn rauschen(p: vec3f) -> f32 {
  var s = 0.0;
  for (var n = 0u; n < 12u; n++) {
    let h = rk_hash3(n + 17u);
    let ct = 2.0 * h.x - 1.0; let st = sqrt(1.0 - ct * ct);
    let k = vec3f(st * cos(6.2831853 * h.y), st * sin(6.2831853 * h.y), ct) * (6.2831853 * (0.6 + 0.35 * f32(n % 4u)));
    s += cos(dot(k, p) + 6.2831853 * rk_hash3(n + 211u).x);
  }
  return clamp(0.2 * s, -1.0, 1.0);
}
// Hügelboden: Höhe = A · (½ + ½ N(x/L)) – Fourier-Rauschen als Gelände wie „Hills“ in VID.
fn hueg(p: vec2f, A: f32, L: f32) -> f32 { return A * (0.5 + 0.5 * rauschen(vec3f(p.x / L, 0.37, p.y / L))); }
