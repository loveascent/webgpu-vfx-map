//#import "kamera.wgsl"
//#import "../formeln/teilchen/ballistik.wgsl"
//#import "../formeln/licht/schwarzkoerper.wgsl"
// FUNKEN ZEICHNEN – jedes Teilchen als Lichtstreifen (Bewegungsunschärfe einer Kamera mit Δt_B = 1/60 s):
//   Streifen von x − ½·v·Δt_B bis x + ½·v·Δt_B,  Querprofil e^(−3q²),  Farbe = Schwarzkörper(T_umg + θ)
// Addiert ins HDR-Bild; verdeckt, wenn eine Fläche näher liegt (Abstand aus dem Bild-Pass).
// Bindungen: 0 R, 1 W, 2 Teilchen (nur lesen), 3 Abstands-Bild
@group(0) @binding(2) var<storage, read> T: array<Teilchen>;
@group(0) @binding(3) var tiefe: texture_2d<f32>;

struct FunkeAus { @builtin(position) pos: vec4f, @location(0) farbe: vec3f, @location(1) q: f32, @location(2) abst: f32 }

@vertex fn funkeVert(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> FunkeAus {
  var a: FunkeAus;
  let t = T[ii];
  if (t.alter > R.funken.leben) { a.pos = vec4f(0.0, 0.0, 2.0, 1.0); return a; }
  let zuKam = normalize(W.kamPos.xyz - t.x);
  var achse = t.v * (1.0 / 60.0);
  if (length(achse) < R.funken.groesse) { achse = normalize(cross(zuKam, vec3f(0.3, 1.0, 0.1))) * R.funken.groesse; }
  let quer = normalize(cross(achse, zuKam)) * R.funken.groesse;
  var ecke = array<vec2f, 6>(vec2f(-0.5, -1.0), vec2f(0.5, -1.0), vec2f(0.5, 1.0), vec2f(-0.5, -1.0), vec2f(0.5, 1.0), vec2f(-0.5, 1.0));
  let e = ecke[vi];
  let p = t.x + e.x * achse + e.y * quer;
  a.pos = projiziere(p);
  if (a.pos.w < 0.05) { a.pos = vec4f(0.0, 0.0, 2.0, 1.0); return a; }
  let ausblenden = 1.0 - smoothstep(0.75, 1.0, t.alter / R.funken.leben);
  a.farbe = schwarzkoerper(R.umgebung.tUmg + t.theta) * ausblenden;
  a.q = e.y;
  a.abst = length(p - W.kamPos.xyz);
  return a;
}

@fragment fn funkeFrag(v: FunkeAus) -> @location(0) vec4f {
  if (v.abst > textureLoad(tiefe, vec2i(v.pos.xy), 0).x) { discard; }
  return vec4f(v.farbe * exp(-3.0 * v.q * v.q), 0.0);
}
