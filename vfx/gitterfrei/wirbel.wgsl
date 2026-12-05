// wirbel.wgsl – GITTERFREI. Ersetzt P0 (Gitter), P5 (Druck-Poisson) und P10 (Transport) aus FORMELWERK durch Summen über Stoffteilchen.
// Quellen je Zeile: RV = Alvarez & Ning 2022 (arXiv 2206.03658) und deren Code FLOWVPM.jl (MIT), BR12 = Brochu u. a. 2012,
// SE05 = Selle u. a. 2005, BR07 = Bridson u. a. 2007, FW Pn = FORMELWERK.md Abschnitt n, [A] = hier abgeleitet.
struct El { x: vec4f, g: vec4f, t: vec4f, a: vec4f, v: vec4f, f: vec4f }
// x: Ort, Kern σ · g: Wirbelstärke Γ [m³/s], Volumen V · t: ΔT [K], Alter, Quellstärke Q [m³/s], Austauschrate [1/s]
// a: Beschleunigung, fest (1 = Düsenquelle) · v: u des letzten Schritts, gültig
struct Ab { u: vec4f, jx: vec4f, jy: vec4f, jz: vec4f, e: vec4f, h: vec4f } // u, E · Zeilen von J = ∂u_i/∂x_j, w = ∇E · e: Φ
struct Pa { n: vec4u, z: vec4f, g: vec4f, s: vec4f, konf: vec4f, mi: vec4f }   // mi: Z_st, Mischrate, ΔT Strahl, ΔT adiabat
// n: N Elemente, Start Ziel, Anzahl Ziele, Schalter · z: dt, Zeit, T0, Spiegel · g: Schwerkraft, σ0 · s: C_s, rVPM g, c_T, T_max
@group(0) @binding(0) var<uniform> P: Pa;
@group(0) @binding(1) var<storage, read> Q: array<El>;
@group(0) @binding(2) var<storage, read_write> A: array<Ab>;
struct Mk { x: vec4f, m: vec4f }                               // Stoffteilchen: Ort, ΔT · Alter, Zufall, Ruß, Φ
@group(0) @binding(3) var<storage, read> M0: array<Mk>;        // Schrittanfang
@group(0) @binding(4) var<storage, read> MH: array<Mk>;        // Auswerteort
@group(0) @binding(5) var<storage, read_write> MN: array<Mk>;
override ANTEIL: f32 = 1.0;
const VP = 0.0795774715;                                       // 1/4π

fn paar(xp: vec3f, xq: vec3f, sg: f32, G: vec3f, V: f32, dT: f32, qq: f32, F: vec3f, r: ptr<function, Ab>) {
  let X = xp - xq; let r2 = dot(X, X); let s2 = sg * sg; let ia = 1.0 / (r2 + s2); let i25 = ia * ia * sqrt(ia);
  // Biot-Savart, hochordentlicher algebraischer Kern (Winckelmans): g(ρ) = ρ³(ρ²+5/2)/(ρ²+1)^{5/2}  [FLOWVPM_kernel.jl g_wnklmns]
  let K = VP * (r2 + 2.5 * s2) * i25;
  let dK = VP * i25 * (1.0 - 2.5 * (r2 + 2.5 * s2) * ia);      // dK/d(r²)  [A]
  let c = cross(G, X);                                         // u = K Γ×X  [RV; BR12 Gl. 6]
  let D = 2.0 * dK * (c + qq * X);                             // + Quelle Q·K·X: Ausdehnung FW P7, Düsenmonopol [A]
  // J_ij = ∂u_i/∂x_j: Γ×e_x = (0,Γz,−Γy), Γ×e_y = (−Γz,0,Γx), Γ×e_z = (Γy,−Γx,0)  [A]
  (*r).u += vec4f(K * (c + qq * X), 0.0);
  (*r).jx += vec4f(D.x * X + K * vec3f(qq, -G.z, G.y), 0.0);
  (*r).jy += vec4f(D.y * X + K * vec3f(G.z, qq, -G.x), 0.0);
  (*r).jz += vec4f(D.z * X + K * vec3f(-G.y, G.x, qq), 0.0);
  // Glättungskern ζ_σ = (15/8π) σ⁴/(r²+σ²)^{7/2}  [FLOWVPM_kernel.jl zeta_wnklmns]
  let vz = V * 0.5968310366 * s2 * s2 * i25 * ia;
  (*r).u.w += dT * vz;                                         // Wärmefeld E(x) = Σ V ΔT ζ  [FW P3]
  let gE = -7.0 * ia * dT * vz * X;
  (*r).jx.w += gE.x; (*r).jy.w += gE.y; (*r).jz.w += gE.z;
  (*r).e.x += vz;
  // Wirbelverstärkung FE01 Gl. 9–11 gitterfrei: ∇|ω| = Σ |Γ_q| ∇ζ, ∇×f = Σ ∇ζ × (f_q V_q)  [A: Kernableitung statt Zelldifferenz]
  let gz = -7.0 * ia * 0.5968310366 * s2 * s2 * i25 * ia * X;
  (*r).h += vec4f(length(G) * gz, 0.0);
  (*r).e += vec4f(0.0, cross(gz, F));
}
@compute @workgroup_size(64) fn elemente(@builtin(global_invocation_id) id: vec3u) {
  let p = id.x + P.n.y; if (id.x >= P.n.z) { return; }
  let xp = Q[p].x.xyz; var r: Ab;
  for (var q = 0u; q < P.n.x; q++) {
    let x = Q[q].x; let g = Q[q].g; let t = Q[q].t;
    let F = Q[q].f.xyz; paar(xp, x.xyz, x.w, g.xyz, g.w, t.x, t.z, F, &r);
    // Bodenwand y = 0 als Spiegelbild (reibungsfrei, exakt): ω ist Pseudovektor → (−ωx, ωy, −ωz)  [A; Randbedingung BR12 Gl. 3]
    if (P.z.w > 0.5) { paar(xp, vec3f(x.x, -x.y, x.z), x.w, vec3f(-g.x, g.y, -g.z), g.w, t.x, t.z, vec3f(F.x, -F.y, F.z), &r); }
  }
  A[p] = r;
}


// P18 MISCHUNGSBRUCH: Z = V0/V ist der Anteil Strahlflüssigkeit. Burke-Schumann-Flammenfläche (1928): unendlich schnelle Reaktion →
// T ist eine reine Funktion von Z: fett (Z > Z_st) heizt jede eingemischte Luft, mager (Z < Z_st) verdünnt sie nur noch.  [A: Enthalpiebilanz; Z_st der Abgase s. szene]
fn bs(Z: f32) -> f32 { return select(P.mi.w * Z / P.mi.x, P.mi.z + (P.mi.w - P.mi.z) * (1.0 - Z) / (1.0 - P.mi.x), Z >= P.mi.x); }
// ---------- Stoffteilchen (Rauch/Feuer): Transport exakt entlang der Bahn, keine Gitterdiffusion (ersetzt P10) ----------
@compute @workgroup_size(64) fn stoff(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= P.n.z) { return; } let i = id.x + P.n.y;
  let m0 = M0[i]; let mh = MH[i]; let dt = P.z.x * ANTEIL; let xp = mh.x.xyz;
  var u = vec3f(0.0); var E = 0.0; var Ph = 0.0; var Ra = 0.0; var sm = 0.0;
  for (var q = 0u; q < P.n.x; q++) {
    let x = Q[q].x; let g = Q[q].g; let t = Q[q].t; let s2 = x.w * x.w;
    for (var b = 0u; b < 2u; b++) {
      if (b == 1u && P.z.w < 0.5) { break; }
      let sp = select(1.0, -1.0, b == 1u);
      let X = xp - vec3f(x.x, sp * x.y, x.z); let r2 = dot(X, X); let ia = 1.0 / (r2 + s2); let i25 = ia * ia * sqrt(ia);
      u += VP * (r2 + 2.5 * s2) * i25 * (cross(vec3f(sp * g.x, g.y, sp * g.z), X) + t.z * X);
      let vz = g.w * 0.5968310366 * s2 * s2 * i25 * ia;
      E += t.x * vz; Ph += vz; Ra += t.w * vz; sm += x.w * vz;
    }
  }
  let n = max(Ph, 1e-6); Ra /= n; sm /= n;
  if ((P.n.w & 2048u) != 0u) {                                 // FEIN: u_σ = |S| σ, |S| = R/(4 C_s²)
    u += feinwirbel(xp, P.z.y, Ra / max(4.0 * P.s.x * P.s.x, 1e-6) * sm * P.s.x, sm) * clamp(Ph, 0.0, 1.0);
  }
  var o = m0;
  o.x = vec4f(raus(m0.x.xyz + dt * u), 0.0);
  var dT = 0.0; var dV = 0.0;
  // P16 VERMENGUNG (mischbare Flüssigkeiten): Teilchenaustausch Σ ζ(V_q f_p − V_p f_q) mit der nicht dargestellten Umgebung; der fehlende Anteil (1−Φ) der Zerlegung
  // der Eins IST Umgebungsflüssigkeit → eingemischtes Volumen dV/V = rate/Sc_t (1−Φ) dt, rate = 4ν_t/σ², und Wärme bleibt: V·ΔT = konst → dΔT = −ΔT dV/V  [A]
  if ((P.n.w & 32u) != 0u) { let en = min(Ra / 0.85 * clamp(1.0 - Ph, 0.0, 1.0), 8.0); dV = en; if ((P.n.w & 8192u) == 0u) { dT -= mh.x.w * en; } }
  // Abstrahlung nur an der Haut: undurchsichtige Flüssigkeit strahlt über die Oberfläche, Φ = ½ am Rand, 1 innen [NG02 Gl. 17; A: Hautanteil 2(1−Φ)]
  if ((P.n.w & 256u) != 0u) { let haut = select(1.0, clamp(2.0 * (1.0 - Ph), 0.0, 1.0), (P.n.w & 4096u) != 0u); dT -= haut * P.s.z * pow(clamp(mh.x.w / P.s.w, 0.0, 1.5), 4.0); }
  o.x.w = max(m0.x.w + dt * dT, 0.0);
  o.m.z = min(m0.m.z * exp(dt * dV), 60.0);                     // Volumen des Teilchens / Anfangsvolumen
  if ((P.n.w & 8192u) != 0u) {                                  // FLAMME: ΔT = BS(Z) − Strahlungsverlust; Verlust in m.w gesammelt, Verdünnung verteilt ihn auf V
    o.m.w = max((m0.m.w - dt * dT) * m0.m.z / o.m.z, 0.0); o.x.w = max(bs(1.0 / o.m.z) - o.m.w, 0.0);
  }
  o.m.x = m0.m.x + dt;
  MN[i] = o;
}
