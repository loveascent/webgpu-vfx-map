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

// ---------- PE02 Perlin Improved Noise (Referenzcode Ken Perlin 2002), für Hügel (P13) und Rühren (P12) ----------
const PERM = array<u32, 256>(151u,160u,137u,91u,90u,15u,131u,13u,201u,95u,96u,53u,194u,233u,7u,225u,140u,36u,103u,30u,69u,142u,8u,99u,37u,240u,21u,10u,23u,190u,6u,148u,247u,120u,234u,75u,0u,26u,197u,62u,94u,252u,219u,203u,117u,35u,11u,32u,57u,177u,33u,88u,237u,149u,56u,87u,174u,20u,125u,136u,171u,168u,68u,175u,74u,165u,71u,134u,139u,48u,27u,166u,77u,146u,158u,231u,83u,111u,229u,122u,60u,211u,133u,230u,220u,105u,92u,41u,55u,46u,245u,40u,244u,102u,143u,54u,65u,25u,63u,161u,1u,216u,80u,73u,209u,76u,132u,187u,208u,89u,18u,169u,200u,196u,135u,130u,116u,188u,159u,86u,164u,100u,109u,198u,173u,186u,3u,64u,52u,217u,226u,250u,124u,123u,5u,202u,38u,147u,118u,126u,255u,82u,85u,212u,207u,206u,59u,227u,47u,16u,58u,17u,182u,189u,28u,42u,223u,183u,170u,213u,119u,248u,152u,2u,44u,154u,163u,70u,221u,153u,101u,155u,167u,43u,172u,9u,129u,22u,39u,253u,19u,98u,108u,110u,79u,113u,224u,232u,178u,185u,112u,104u,218u,246u,97u,228u,251u,34u,242u,193u,238u,210u,144u,12u,191u,179u,162u,241u,81u,51u,145u,235u,249u,14u,239u,107u,49u,192u,214u,31u,181u,199u,106u,157u,184u,84u,204u,176u,115u,121u,50u,45u,127u,4u,150u,254u,138u,236u,205u,93u,222u,114u,67u,29u,24u,72u,243u,141u,128u,195u,78u,66u,215u,61u,156u,180u);
fn pp(i: u32) -> u32 { return PERM[i & 255u]; }
fn fade(t: f32) -> f32 { return t * t * t * (t * (t * 6.0 - 15.0) + 10.0); }
fn grad(hs: u32, x: f32, y: f32, z: f32) -> f32 {
  let hh = hs & 15u;
  let u = select(y, x, hh < 8u);
  let v = select(select(z, x, hh == 12u || hh == 14u), y, hh < 4u);
  return select(-u, u, (hh & 1u) == 0u) + select(-v, v, (hh & 2u) == 0u);
}
fn rauschen(p: vec3f) -> f32 {
  let fl = floor(p); let X = u32(i32(fl.x) & 255); let Y = u32(i32(fl.y) & 255); let Z = u32(i32(fl.z) & 255);
  let x = p.x - fl.x; let y = p.y - fl.y; let z = p.z - fl.z;
  let u = fade(x); let v = fade(y); let w = fade(z);
  let A = pp(X) + Y; let AA = pp(A) + Z; let AB = pp(A + 1u) + Z;
  let B = pp(X + 1u) + Y; let BA = pp(B) + Z; let BB = pp(B + 1u) + Z;
  return mix(mix(mix(grad(pp(AA), x, y, z), grad(pp(BA), x - 1.0, y, z), u),
                 mix(grad(pp(AB), x, y - 1.0, z), grad(pp(BB), x - 1.0, y - 1.0, z), u), v),
             mix(mix(grad(pp(AA + 1u), x, y, z - 1.0), grad(pp(BA + 1u), x - 1.0, y, z - 1.0), u),
                 mix(grad(pp(AB + 1u), x, y - 1.0, z - 1.0), grad(pp(BB + 1u), x - 1.0, y - 1.0, z - 1.0), u), v), w);
}
// Hügelboden: Höhe = A · (½ + ½ N(x/L)) – Perlin-Rauschen als Gelände wie „Hills“ in VID.
fn hueg(p: vec2f, A: f32, L: f32) -> f32 { return A * (0.5 + 0.5 * rauschen(vec3f(p.x / L, 0.37, p.y / L))); }
