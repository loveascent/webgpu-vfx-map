// hindernis.wgsl – Schritt 2 (FORMELWERK P13): Objekte ins Gitter rastern.
// FE01 §4: „tag all voxels that intersect an object as being occupied … temperature at the center of the occupied voxels is set
// to the object's temperature … smoke's density is of course equal to zero inside the object … to avoid a sudden drop-off of the
// density near the object's boundary, we set the density at boundary voxels equal to the density of the closest unoccupied voxel.“
@group(0) @binding(1) var<storage, read_write> FEST: array<f32>;
@group(0) @binding(2) var<storage, read_write> S: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> TH: array<f32>;

@compute @workgroup_size(4, 4, 4)
fn belegung(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= P.n.x || id.y >= P.n.y || id.z >= P.n.z) { return; }
  let c = iC(id.x, id.y, id.z);
  FEST[c] = f32(festBei(mitte(id.x, id.y, id.z)));
}

// Randzellen im Objekt: Stoffe = Mittel der freien Nachbarn (nächste unbelegte Zelle), θ = Objekttemperatur oder Nachbarmittel.
@compute @workgroup_size(4, 4, 4)
fn randwerte(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= P.n.x || id.y >= P.n.y || id.z >= P.n.z) { return; }
  let c = iC(id.x, id.y, id.z);
  let ob = u32(FEST[c]);
  if (ob == 0u) { return; }
  var s = vec4f(0.0); var t = 0.0; var n = 0.0;
  let o = array<vec3i, 6>(vec3i(1,0,0), vec3i(-1,0,0), vec3i(0,1,0), vec3i(0,-1,0), vec3i(0,0,1), vec3i(0,0,-1));
  for (var m = 0; m < 6; m++) {
    let q = vec3i(id) + o[m];
    if (any(q < vec3i(0)) || any(q >= vec3i(i32(P.n.x), i32(P.n.y), i32(P.n.z)))) { continue; }
    let cq = iC(u32(q.x), u32(q.y), u32(q.z));
    if (FEST[cq] == 0.0) { s += S[cq]; t += TH[cq]; n += 1.0; }
  }
  if (n > 0.0) { S[c] = s / n; TH[c] = t / n; } else { S[c] = vec4f(0.0); }
  let O = P.o[ob - 1u]; let x = mitte(id.x, id.y, id.z); let z = max(hoehe(x), 0.0);
  var To = O.d.x;
  // Planet: Tagseite wärmer (FE01 §4 „heating up an object“); Erwärmung ∝ Einfallswinkel der Sonne
  if (u32(O.b.w) == 4u && To > 0.0) { To += O.d.y * max(dot(normalize(x - O.a.xyz), normalize(P.sonne.xyz)), 0.0); }
  if (To > 0.0) { TH[c] = To / exner(z); }
  if (n == 0.0 && To <= 0.0) { TH[c] = thetaAmb(z); }
  // nasse Oberfläche: Dampf an der Grenzschicht gesättigt (HB03 Gl. 6 bei Oberflächentemperatur)
  if (O.d.w > 0.5 && n > 0.0) {
    let Tc = TH[c] * exner(z) - 273.15;
    var s2 = S[c]; s2.z = 380.16 / pAmb(z) * exp(17.67 * Tc / (Tc + 243.5)); S[c] = s2;
  }
}
