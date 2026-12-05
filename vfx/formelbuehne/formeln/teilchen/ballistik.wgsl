//#import "../szene/schwere.wgsl"
//#import "../szene/hindernis.wgsl"
// BALLISTIK – Lagrange-Sicht: jedes Teilchen trägt Ort x, Geschwindigkeit v, Übertemperatur θ selbst.
//   dv/dt = a_Schwere(x) − k·|v|·v              quadratischer Luftwiderstand, k = ½·ρ_Luft·c_w·A / m
//   semi-implizit (symplektisch):  v ← v + Δt·a,   x ← x + Δt·v
//   Stoß an der SDF (d(x) < 0):     x ← x − d·n̂,   v_n ← −e·v_n,   v_t ← (1 − μ)·v_t
//   Abkühlen:                       θ ← θ·e^(−k_T·Δt)        (Farbe dann über Schwarzkörper(T_umg + θ))
// Funken, glühende Lavabomben, Gesteinsbrocken, Trümmer im All: dieselbe Rechnung, andere Regler.

struct Teilchen { x: vec3f, theta: f32, v: vec3f, alter: f32 }

fn ballistikSchritt(t0: Teilchen, dt: f32, k: f32, e: f32, mu: f32, kT: f32) -> Teilchen {
  var t = t0;
  let a = schwereBeschl(t.x) - k * length(t.v) * t.v;
  t.v += dt * a;
  t.x += dt * t.v;
  let d = sdfSzene(t.x);
  if (d < 0.0) {
    let n = sdfNormale(t.x);
    t.x -= d * n;
    let vn = dot(t.v, n);
    if (vn < 0.0) {
      let vt = t.v - vn * n;
      t.v = (1.0 - mu) * vt - e * vn * n;
    }
  }
  t.theta *= exp(-kT * dt);
  t.alter += dt;
  return t;
}

// Zufall ohne Textur: PCG-Hash (O'Neill 2014) → [0,1)
fn pcg(v: u32) -> u32 {
  let s = v * 747796405u + 2891336453u;
  let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}
fn zufall(i: u32) -> f32 { return f32(pcg(i)) / 4294967296.0; }

// Ausstoß-Kegel um n̂: Richtung = normalize(n̂ + s·z), z gleichverteilt in der Einheitskugel
fn ausstoss(ort: vec3f, n: vec3f, keim: u32, v0: f32, s: f32, theta0: f32) -> Teilchen {
  let u = vec3f(zufall(keim), zufall(keim + 1u), zufall(keim + 2u));
  let z = normalize(vec3f(u.x * 2.0 - 1.0, u.y * 2.0 - 1.0, u.z * 2.0 - 1.0) + 1e-4) * pow(zufall(keim + 3u), 1.0 / 3.0);
  let dir = normalize(n + s * z * 2.0);
  let tempo = v0 * (0.35 + 0.65 * zufall(keim + 4u));
  return Teilchen(ort + n * 0.02, theta0 * (0.6 + 0.4 * zufall(keim + 5u)), dir * tempo, 0.0);
}
