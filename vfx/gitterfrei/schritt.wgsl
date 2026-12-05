// schritt.wgsl – GITTERFREI. Zeitschritt der Elemente (Mittelpunktregel RK2, ST99 §3.2) – jede Zeile eine Formel.
struct El { x: vec4f, g: vec4f, t: vec4f, a: vec4f, v: vec4f, f: vec4f }
struct Ab { u: vec4f, jx: vec4f, jy: vec4f, jz: vec4f, e: vec4f, h: vec4f }
struct Pa { n: vec4u, z: vec4f, g: vec4f, s: vec4f, konf: vec4f, mi: vec4f }   // mi: Z_st, Mischrate, ΔT Strahl, ΔT adiabat
@group(0) @binding(0) var<uniform> P: Pa;
@group(0) @binding(1) var<storage, read> E0: array<El>;        // Zustand am Schrittanfang
@group(0) @binding(2) var<storage, read> EH: array<El>;        // Zustand, an dem A ausgewertet wurde
@group(0) @binding(3) var<storage, read> A: array<Ab>;
@group(0) @binding(4) var<storage, read_write> EN: array<El>;
override ANTEIL: f32 = 1.0;                                    // 0,5 = Halbschritt, 1 = ganzer Schritt
const STRECK = 1u; const RVPM = 2u; const BAROG = 4u; const BAROA = 8u; const AUSD = 16u; const PSEW = 32u; const PSEG = 64u;
const ERHALT = 128u; const STRAHL = 256u; const TRANS = 512u; const AUSRICHT = 1024u;
fn an(b: u32) -> bool { return (P.n.w & b) != 0u; }


// P18 MISCHUNGSBRUCH: Z = V0/V ist der Anteil Strahlflüssigkeit. Burke-Schumann-Flammenfläche (1928): unendlich schnelle Reaktion →
// T ist eine reine Funktion von Z: fett (Z > Z_st) heizt jede eingemischte Luft, mager (Z < Z_st) verdünnt sie nur noch.  [A: Enthalpiebilanz; Z_st der Abgase s. szene]
fn bs(Z: f32) -> f32 { return select(P.mi.w * Z / P.mi.x, P.mi.z + (P.mi.w - P.mi.z) * (1.0 - Z) / (1.0 - P.mi.x), Z >= P.mi.x); }
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let p = id.x; if (p >= P.n.x) { return; }
  let e0 = E0[p];
  if (e0.a.w > 1.5) {                                           // Randpunkt eines festen Körpers: Einfachschicht σ_i, u·n = 0 (BR12 Gl. 11–16)
    // (BR12 Gl. 16)  f_i = −σ_i/2 + Σ σ_j ∂G/∂n A_j ; hier als Quelle Q = σA: Rest r = u·n + Q/(2A), Nachführung Q ← Q − 1,6·A·r (Jacobi, Startwert = voriger Schritt)
    var w = e0; let nn = e0.v.xyz; let Ar = e0.v.w; let r = dot(A[p].u.xyz, nn) + EH[p].t.z / (2.0 * Ar);
    w.t.z = EH[p].t.z - 0.7 * 2.0 * Ar * r; EN[p] = w; return;
  }
  if (e0.a.w > 0.5) { EN[p] = e0; return; }                     // feste Quelle (Düse)
  let h = EH[p]; let a = A[p]; let dt = P.z.x * ANTEIL;
  var o = e0;
  var u = a.u.xyz; let G = h.g.xyz; let sg = h.x.w; let V = h.g.w; let T0 = P.z.z;
  o.x = vec4f(raus(e0.x.xyz + dt * u), e0.x.w);                // dx/dt = u  [RV Gl. 40], Körper: SE05 §4
  let jx = a.jx.xyz; let jy = a.jy.xyz; let jz = a.jz.xyz;
  let sxy = 0.5 * (jx.y + jy.x); let sxz = 0.5 * (jx.z + jz.x); let syz = 0.5 * (jy.z + jz.y);
  let SB = sqrt(2.0 * (jx.x * jx.x + jy.y * jy.y + jz.z * jz.z + 2.0 * (sxy * sxy + sxz * sxz + syz * syz)));  // |S| = √(2 S_mn S_mn) [RV §V.A]
  // ν_t = (C_s σ)²|S| [RV §V.A]; Teilchenaustausch ν∇²f ≈ (2ν/(m₂σ²)) Σ V_q ζ (f_q − f_p), m₂ = ∫x²ζ/σ² = ½ für diesen Kern [A]
  let rate = min(4.0 * P.s.x * P.s.x * SB, 0.5 / P.z.x / max(a.e.x, 1.0));
  if (an(2048u)) { u += feinwirbel(h.x.xyz, P.z.y, P.s.x * SB * sg, sg) * clamp(a.e.x, 0.0, 1.0); o.x = vec4f(raus(e0.x.xyz + dt * u), e0.x.w); }   // P12 Stir: u_σ = C_s|S|σ, u_l ~ l^{1/3}  [BR07 Gl. 1]
  var dG = vec3f(0.0); var ds = 0.0;
  if (an(STRECK)) {
    var M = vec3f(dot(jx, G), dot(jy, G), dot(jz, G));         // (Γ·∇)u
    if (an(TRANS)) { M = jx * G.x + jy * G.y + jz * G.z; }     // transponiert (∇u)ᵀΓ  [FLOWVPM_timeintegration.jl Z. 133–140]
    M *= min(1.0, 0.2 * length(G) / max(P.z.x * length(M), 1e-20));   // höchstens 20 % Streckung je Schritt (Zeitschritt-Schranke |S|Δt) [A]
    let G2 = max(dot(G, G), 1e-30);
    if (an(RVPM)) { let Zz = P.s.y * dot(M, G) / G2; dG += M - 3.0 * Zz * G; ds -= sg * Zz; }  // Z = (f+g)/(1+3f) M·Γ/|Γ|², f = 0, g = 1/5  [RV Gl. 41/42]
    else if (an(ERHALT)) { dG += M - dot(M, G) / G2 * G; }     // Betrag bleibt  [SE05 §4]
    else { dG += M; }                                          // klassisch
  }
  // Druckwirbel FW P6: Dω/Dt ∋ (∇ρ×∇p)/ρ² = ∇lnρ × (g − a), weil ∇p = ρ(g − a); lnρ = −ln(1 + E/T0)  [FW P3, P6; BR12 hat nur den g-Teil]
  let Ph = max(a.e.x, 1.0);                                    // Φ > 1: Teilchen überlappen mehr als ihr Volumen → Summe durch Φ (Zerlegung der Eins) [A]
  let En = max(a.u.w, 0.0) / Ph;
  let gl = -vec3f(a.jx.w, a.jy.w, a.jz.w) / Ph / (T0 + En);
  var gg = vec3f(0.0); if (an(BAROG)) { gg += vec3f(0.0, P.g.y, 0.0); }
  if (an(BAROA)) { gg -= h.a.xyz; }
  dG += V / max(a.e.x, 0.5) * cross(gl, gg);            // Φ < 1 am Rand: fehlende Außenhälfte der Grenzschicht  [A: Normierung der Summe]
  let om = vec3f(jz.y - jy.z, jx.z - jz.x, jy.x - jx.y);       // ω = ∇×u aus J
  if (an(PSEG)) { dG += rate * (V * om - a.e.x * G); }         // ν_t∇²ω als Teilchenaustausch: Σ ζ (V_p Γ_q − V_q Γ_p) = V ω(x) − Φ Γ; paarweise antisymmetrisch → ΣΓ bleibt  [A]
  // Wirbelverstärkung FE01 Gl. 11: f = ε h (N×ω), N = ∇|ω|/|∇|ω||, h → σ; Wirkung auf die Wirbelgleichung: dω = ∇×f (aus der Summe, einen Teilschritt verzögert)
  if (an(16384u)) { dG += V * a.e.yzw; let N = a.h.xyz / max(length(a.h.xyz), 1e-9); o.f = vec4f(P.konf.x * sg * V * cross(N, om), o.f.w); }
  var dT = 0.0; var dTs = 0.0;
  if (an(PSEW)) { dT += rate / 0.85 * (En - h.t.x); }       // Wärme ebenso, Umgebung ΔT = 0 füllt die fehlende Summe; Pr_t = 0,85 [L]
  if (an(STRAHL)) { dTs = -select(1.0, clamp(2.0 * (1.0 - a.e.x), 0.0, 1.0), an(4096u)) * P.s.z * pow(clamp(h.t.x / P.s.w, 0.0, 1.5), 4.0); }   // NG02 Gl. 17
  dT += dTs;
  // P16 Rate: ungelöste Mischung = Wirbelumlauf ε/k der Feinskala: ε = ν_t|S|², k = (C_I σ|S|)² → C_φ ε/k = 2·C_s²/C_I²·|S| ≈ 0,9|S| (C_s = 0,2, C_I = 0,3; IEM, Dopazo & O'Brien 1974)  [A]
  let entr = min(P.mi.y * SB * max(1.0 - a.e.x, 0.0), 12.0);              // Anteil der fehlenden Summe = Luft: eingemischtes Volumen, V·ΔT bleibt erhalten [A: Wärmebilanz]
  let Th = dTs / (T0 + h.t.x);                                 // Θ = (1/θ)∂θ/∂t  [FW P7]
  var Vn = e0.g.w;
  if (an(AUSD)) { Vn = e0.g.w * exp(dt * Th); o.t.z = V * Th; }
  if (an(PSEW)) { Vn *= exp(min(dt * entr, 0.1)); dT = dTs + rate / 0.85 * (a.u.w - a.e.x * h.t.x) - entr * h.t.x; }   // P16 Vermengung: V wächst, V·ΔT bleibt
  var Gn = e0.g.xyz + dt * dG;
  if (an(AUSRICHT)) {                                          // Ausrichtung Γ ∥ ω (Pedrizzetti) [FLOWVPM_relaxation.jl]
    let w = length(om); if (w > 1e-9) { let fr = clamp(0.3 * SB * dt, 0.0, 0.3); Gn = (1.0 - fr) * Gn + fr * length(Gn) * om / w; }
  }
  o.g = vec4f(Gn, Vn);
  o.x.w = clamp(e0.x.w + dt * ds + e0.x.w * (pow(Vn / max(e0.g.w, 1e-9), 1.0 / 3.0) - 1.0), P.g.x * P.g.w, 3.0 * P.g.w);   // untere Kernschranke (Auflösung h) [A]
  o.t.x = max(e0.t.x + dt * dT, 0.0);
  if (an(8192u) && e0.t.x > 1.0) {                              // P18: Dichte, Auftrieb, Feuer und Rauch aus demselben Mischungsbruch Z = V0/V
    let V0 = pow(P.g.w / 1.4, 3.0); let Z = clamp(V0 / Vn, 0.0, 1.0);
    o.f.w = max((e0.f.w - dt * dTs) * e0.g.w / Vn, 0.0);        // Strahlungsverlust (Haut), mitverdünnt
    o.t.x = max(bs(Z) - o.f.w, 1.5);
  }
  if (ANTEIL < 0.75) {                                         // Beschleunigung entlang der Bahn (gitterfrei): a = Δu/Δt, halb gedämpft [A: verzögerter Festpunkt]
    if (e0.v.w > 0.5) { o.a = vec4f(0.5 * e0.a.xyz + 0.5 * (u - e0.v.xyz) / P.z.x, 0.0); }
    o.v = vec4f(u, 1.0);
  } else { o.a = h.a; o.v = h.v; }
  EN[p] = o;
}
