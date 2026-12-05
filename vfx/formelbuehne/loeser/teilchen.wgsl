//#import "../formeln/teilchen/ballistik.wgsl"
// TEILCHEN-PÄSSE (Lagrange) – Ringpuffer: neue Teilchen überschreiben die ältesten.
//   ausstossPass:  J.anzahl neue Teilchen ab Index J.kopf, am Laser-Treffpunkt (sonst an der Punktquelle)
//   bewegungPass:  jedes lebende Teilchen einen Ballistik-Schritt weiter
// Bindungen: 0 = R, 1 = W, 2 = Auftrag J, 3 = Teilchen
struct Auftrag { kopf: u32, anzahl: u32, keim: u32, nMax: u32 }
@group(0) @binding(2) var<uniform> J: Auftrag;
@group(0) @binding(3) var<storage, read_write> T: array<Teilchen>;

@compute @workgroup_size(64)
fn ausstossPass(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= J.anzahl) { return; }
  var ort = W.quelle.xyz;
  var n = obenRichtung(W.quelle.xyz);
  if (W.strahlA.w > 0.5) { ort = W.strahlB.xyz; n = W.strahlN.xyz; }
  T[(J.kopf + id.x) % J.nMax] = ausstoss(ort, n, (J.keim + id.x) * 6u, R.funken.v0, R.funken.s, R.funken.theta0);
}

@compute @workgroup_size(64)
fn bewegungPass(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= J.nMax) { return; }
  let t = T[id.x];
  if (t.alter > R.funken.leben) { return; }
  T[id.x] = ballistikSchritt(t, W.zeit.y, R.funken.k, R.funken.e, R.funken.mu, R.funken.kT);
}
