// druck.wgsl – Schritt 8 (FORMELWERK P5): Druck mit veränderlicher Dichte und Projektion.
//   ∇·(∇p/ρ) = (∇·u* − Θ)/Δt,   u = u* − Δt ∇p/ρ        (NG02 Gl. 8–11; Θ aus P7)
// Löser: Rot-Schwarz-Gauß-Seidel (HB03 §5.3; ST03 Gauß-Seidel), Startwert = letzter Druck.
// Ränder: feste Objekte/Wände Neumann, Flächengeschwindigkeit = Objektgeschwindigkeit (FE01 §4); offene Ränder p = 0 (Dirichlet, FE01 §2).
// Schalter KLASSISCH: ρ = konstant (Boussinesq wie FE01 „arbitrarily set the constant density to one“) – nur zum Vergleich (P6).
@group(0) @binding(1) var<storage, read_write> U: array<f32>;
@group(0) @binding(2) var<storage, read_write> V: array<f32>;
@group(0) @binding(3) var<storage, read_write> W: array<f32>;
@group(0) @binding(4) var<storage, read> RHO: array<f32>;
@group(0) @binding(5) var<storage, read> FEST: array<f32>;
@group(0) @binding(6) var<storage, read> AUS: array<f32>;
@group(0) @binding(7) var<storage, read_write> PR: array<f32>;
@group(0) @binding(8) var<storage, read_write> RHS: array<f32>;
@group(0) @binding(9) var<storage, read_write> MAXV: array<atomic<u32>>;

override KOMP: u32 = 0u;
override FARBE: u32 = 0u;

fn innen(q: vec3i) -> bool { return all(q >= vec3i(0)) && all(q < vec3i(i32(P.n.x), i32(P.n.y), i32(P.n.z))); }
fn ci(q: vec3i) -> u32 { return iC(u32(q.x), u32(q.y), u32(q.z)); }
fn rho(q: vec3i) -> f32 {
  if (an(KLASSISCH)) { return rhoAmb(0.0); }
  return RHO[ci(q)];
}
fn achse() -> vec3i { return select(select(vec3i(0,0,1), vec3i(0,1,0), KOMP == 1u), vec3i(1,0,0), KOMP == 0u); }
// Wandbit für die Fläche: KOMP-Achse, Seite (0 = minus, 1 = plus)
fn wandBit(seite: u32) -> bool { return wand(KOMP * 2u + seite); }
fn flaecheGueltig(id: vec3u) -> bool {
  let e = vec3u(achse());
  return all(id < vec3u(P.n.x, P.n.y, P.n.z) + e);
}
fn flIdx(id: vec3u) -> u32 {
  if (KOMP == 0u) { return iU(id.x, id.y, id.z); }
  if (KOMP == 1u) { return iV(id.x, id.y, id.z); }
  return iW(id.x, id.y, id.z);
}
fn flOrt(id: vec3u) -> vec3f { return (vec3f(id) + 0.5 - 0.5 * vec3f(achse())) * P.zt.x; }
fn lese(id: vec3u) -> f32 {
  if (KOMP == 0u) { return U[flIdx(id)]; } if (KOMP == 1u) { return V[flIdx(id)]; } return W[flIdx(id)];
}
fn schreibe(id: vec3u, v: f32) {
  if (KOMP == 0u) { U[flIdx(id)] = v; } else if (KOMP == 1u) { V[flIdx(id)] = v; } else { W[flIdx(id)] = v; }
}

// Randflächen vor der Divergenz: Objektflächen = Objektgeschwindigkeit, Wand = 0, offen = Nachbarfläche (Ausströmen ohne Gradient).
@compute @workgroup_size(4, 4, 4)
fn randFlaechen(@builtin(global_invocation_id) id: vec3u) {
  if (!flaecheGueltig(id)) { return; }
  let e = achse(); let q = vec3i(id); let a = q - e; let b = q;
  let n = vec3i(i32(P.n.x), i32(P.n.y), i32(P.n.z));
  let k = i32(dot(vec3i(id), e)); let nk = dot(n, e);
  if (k == 0 || k == nk) {
    let seite = select(1u, 0u, k == 0);
    if (wandBit(seite)) { schreibe(id, 0.0); }
    else { let inn = select(vec3u(q - e), vec3u(q + e), k == 0); if (flaecheGueltig(inn)) { schreibe(id, lese(inn)); } }
    return;
  }
  let fa = u32(FEST[ci(a)]); let fb = u32(FEST[ci(b)]);
  if (fa > 0u || fb > 0u) {
    let ob = select(fb, fa, fa > 0u);
    let v = objektGeschw(ob, flOrt(id));
    schreibe(id, dot(v, vec3f(e)));
  }
}

// rechte Seite (∇·u* − Θ)/Δt, FE01 Anhang A Divergenz; Startwert des Drucks bleibt (warm).
@compute @workgroup_size(4, 4, 4)
fn divergenz(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= P.n.x || id.y >= P.n.y || id.z >= P.n.z) { return; }
  let c = iC(id.x, id.y, id.z);
  if (FEST[c] > 0.0) { RHS[c] = 0.0; PR[c] = 0.0; return; }
  let d = (U[iU(id.x + 1u, id.y, id.z)] - U[iU(id.x, id.y, id.z)] + V[iV(id.x, id.y + 1u, id.z)] - V[iV(id.x, id.y, id.z)]
         + W[iW(id.x, id.y, id.z + 1u)] - W[iW(id.x, id.y, id.z)]) / P.zt.x;
  var th = 0.0;
  if (an(AUSDEHNUNG)) { th = AUS[c]; }
  RHS[c] = (d - th) / P.zt.y;
}

// p_c = (Σ p_N/ρ_f − h² RHS) / Σ 1/ρ_f,  ρ_f = Mittel der Nachbarn (FORMELWERK P5)
@compute @workgroup_size(4, 4, 4)
fn rbgs(@builtin(global_invocation_id) id: vec3u) {
  // Rot-Schwarz: jeder Thread bearbeitet eine Zelle der Farbe FARBE (x = 2·gx + ((y+z+FARBE) & 1)); vorher beendete sich die Hälfte aller Threads sofort
  // (gleiche Zellen, gleiche Rechnung; gemessen 24.11.2026 werkzeug/profil.py)
  let xx = id.x * 2u + ((id.y + id.z + FARBE) & 1u);
  if (xx >= P.n.x || id.y >= P.n.y || id.z >= P.n.z) { return; }
  let q = vec3i(vec3u(xx, id.y, id.z)); let c = ci(q);
  if (FEST[c] > 0.0) { return; }
  let rc = rho(q);
  var summe = 0.0; var koef = 0.0;
  let o = array<vec3i, 6>(vec3i(1,0,0), vec3i(-1,0,0), vec3i(0,1,0), vec3i(0,-1,0), vec3i(0,0,1), vec3i(0,0,-1));
  let wb = array<u32, 6>(1u, 0u, 3u, 2u, 5u, 4u);
  for (var m = 0; m < 6; m++) {
    let nq = q + o[m];
    if (!innen(nq)) {
      if (!wand(wb[m])) { koef += 1.0 / rc; }            // offen: p = 0 außen
      continue;                                           // Wand: Neumann, Nachbar entfällt
    }
    if (FEST[ci(nq)] > 0.0) { continue; }                 // Objekt: Neumann
    let kf = 2.0 / (rc + rho(nq));
    summe += kf * PR[ci(nq)]; koef += kf;
  }
  if (koef > 0.0) { PR[c] = (summe - P.zt.x * P.zt.x * RHS[c]) / koef; }
}

// u = u* − Δt ∇p/ρ_f auf freien und offenen Flächen (FE01 Anhang A Gradient)
@compute @workgroup_size(4, 4, 4)
fn projektion(@builtin(global_invocation_id) id: vec3u) {
  if (!flaecheGueltig(id)) { return; }
  let e = achse(); let q = vec3i(id); let a = q - e; let b = q;
  let ia = innen(a); let ib = innen(b);
  if (ia && FEST[ci(a)] > 0.0) { return; }
  if (ib && FEST[ci(b)] > 0.0) { return; }
  var pa = 0.0; var pb = 0.0; var r = 0.0;
  if (ia && ib) { pa = PR[ci(a)]; pb = PR[ci(b)]; r = 0.5 * (rho(a) + rho(b)); }
  else if (ib) { if (wandBit(0u)) { return; } pb = PR[ci(b)]; r = rho(b); }
  else if (ia) { if (wandBit(1u)) { return; } pa = PR[ci(a)]; r = rho(a); }
  else { return; }
  schreibe(id, lese(id) - P.zt.y * (pb - pa) / (P.zt.x * r));
}

// größte Geschwindigkeit für den Zeitschritt (P15); positive f32 vergleichen sich wie u32 (IEEE-754)
@compute @workgroup_size(4, 4, 4)
fn maxGeschw(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= P.n.x || id.y >= P.n.y || id.z >= P.n.z) { return; }
  let v = 0.5 * vec3f(U[iU(id.x, id.y, id.z)] + U[iU(id.x + 1u, id.y, id.z)], V[iV(id.x, id.y, id.z)] + V[iV(id.x, id.y + 1u, id.z)],
                      W[iW(id.x, id.y, id.z)] + W[iW(id.x, id.y, id.z + 1u)]);
  atomicMax(&MAXV[0], bitcast<u32>(length(v)));
}
