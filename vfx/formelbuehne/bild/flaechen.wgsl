//#import "../formeln/szene/hindernis.wgsl"
//#import "../formeln/gas/rauschen.wgsl"
// KÖRPER – Kugel und Vulkankegel um das Gas herum (keine Simulation, nur Aussehen; Himmel und Sterne gibt es hier nicht, das Bild ist durchsichtig)
//   Kugelverfolgung (Hart 1996):   t ← t + d(o + t·d̂)
//   Weicher Schatten (Quilez):     s = min_k ( κ · d(p + t_k·l̂) / t_k )
//   Lambert:                       E = E_Sonne · max(n̂·l̂, 0) · s · T_Rauch

fn kugelverfolgung(o: vec3f, d: vec3f, tMax: f32) -> vec2f {
  var t = 0.0;
  for (var i = 0; i < 160; i++) {
    let h = sdfArt(o + t * d);
    if (h.x < 0.0015 * (1.0 + t)) { return vec2f(t, h.y); }
    t += h.x;
    if (t > tMax) { break; }
  }
  return vec2f(-1.0, -1.0);
}

fn weicherSchatten(p: vec3f, l: vec3f) -> f32 {
  var s = 1.0; var t = 0.03;
  for (var i = 0; i < 48; i++) {
    let h = sdfSzene(p + t * l);
    s = min(s, 10.0 * h / t);
    t += clamp(h, 0.02, 0.5);
    if (s < 0.01 || t > 25.0) { break; }
  }
  return clamp(s, 0.0, 1.0);
}

fn albedo(p: vec3f, art: f32) -> vec3f {
  let n1 = fbm(p * 3.0, 4) * 0.5 + 0.5;
  let n2 = rauschen(p * 22.0) * 0.5 + 0.5;
  if (art < 0.5) { return mix(vec3f(0.36, 0.29, 0.21), vec3f(0.62, 0.52, 0.38), n1) * (0.85 + 0.3 * n2); }   // Sand
  if (art < 1.5) { return mix(vec3f(0.30, 0.28, 0.26), vec3f(0.55, 0.50, 0.44), n1) * (0.8 + 0.4 * n2); }   // Fels/Mond
  return mix(vec3f(0.08, 0.07, 0.07), vec3f(0.22, 0.18, 0.16), n1) * (0.8 + 0.4 * n2);                       // Basalt
}
