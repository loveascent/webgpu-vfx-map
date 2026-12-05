// Metall-Teilchen für „Flow“ (eigener Code): abgerundete Quader entlang der Strömung (Rundung im Vertex-Shader, siehe quader.js).
// Beleuchtung als eigene Näherung: dunkle Umgebung mit zwei weichen Lichtflächen (Sonne der Karte und kühles Gegenlicht), Spiegelung der Umgebung
// mit der Rauigkeit als Breite der Lichtkeulen, Schlick-Fresnel (Schlick 1994); Grundfarbe von Stahl zu Kupfer mit dem Tempo.
struct U {
  vp: mat4x4f,
  auge: vec4f,       // xyz Kameraort (Löser-Zellen)
  sonne: vec4f,      // xyz Richtung zur Sonne, w Stärke
  farbe: vec4f,      // rgb Sonnenfarbe, w Rauigkeit
  groesse: vec4f,    // x halbe Breite, y halbe Länge, z Rundung (Zellen), w Streckung je Zelle/s Tempo
  tempo: vec4f,      // x Tempo bei voller Farbänderung, y größte Streckung
}
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read> ort: array<vec4f>;
@group(0) @binding(2) var<storage, read> tempo: array<vec4f>;

struct VO { @builtin(position) pos: vec4f, @location(0) n: vec3f, @location(1) w: vec3f, @location(2) t: f32 }

@vertex fn vs(@location(0) p: vec3f, @builtin(instance_index) ii: u32) -> VO {
  let x = ort[ii].xyz;
  let v = tempo[ii].xyz;
  let sp = length(v);
  var f = vec3f(0.0, 0.0, 1.0);
  if (sp > 0.05) { f = v / sp; }
  var auf = vec3f(0.0, 1.0, 0.0);
  if (abs(f.y) > 0.95) { auf = vec3f(1.0, 0.0, 0.0); }
  let r = normalize(cross(auf, f));
  let q = cross(f, r);
  let halb = vec3f(u.groesse.x, u.groesse.x, u.groesse.y * min(1.0 + u.groesse.w * sp, u.tempo.y));
  let rad = u.groesse.z;
  let s = p * halb;
  let innen = clamp(s, -(halb - rad), halb - rad);
  let nl = normalize(s - innen);
  let lokal = innen + nl * rad;
  var o: VO;
  o.w = x + r * lokal.x + q * lokal.y + f * lokal.z;
  o.n = r * nl.x + q * nl.y + f * nl.z;
  o.t = clamp(sp / u.tempo.x, 0.0, 1.0);
  o.pos = u.vp * vec4f(o.w, 1.0);
  return o;
}

// Umgebung: sehr dunkel, nur zwei weiche Lichtflächen; rau = Breite der Keulen
fn umgebung(d: vec3f, rau: f32) -> vec3f {
  let s = normalize(u.sonne.xyz);
  let gegen = normalize(vec3f(-s.x, 0.25, -s.z));
  let kappa = 1.0 / (rau * rau * 2.0 + 0.02);
  let key = u.farbe.rgb * u.sonne.w * exp((dot(d, s) - 1.0) * kappa) * 1.6;
  let rim = vec3f(0.25, 0.42, 1.0) * exp((dot(d, gegen) - 1.0) * kappa) * 0.9;
  let himmel = mix(vec3f(0.004, 0.003, 0.003), vec3f(0.03, 0.04, 0.06), d.y * 0.5 + 0.5);
  return himmel + key + rim;
}

@fragment fn fs(i: VO) -> @location(0) vec4f {
  let n = normalize(i.n);
  let v = normalize(u.auge.xyz - i.w);
  let c = clamp(dot(n, v), 0.0, 1.0);
  let F0 = mix(vec3f(0.60, 0.64, 0.72), vec3f(0.95, 0.52, 0.22), i.t);
  let F = F0 + (vec3f(1.0) - F0) * pow(1.0 - c, 5.0);
  let rau = u.farbe.w;
  let refl = umgebung(reflect(-v, n), rau);
  // dazu ein wenig diffuses Streulicht der Lichtflächen (Metall ist nie ganz spiegelnd), sonst bleiben die Flanken schwarz
  let streu = F0 * 0.12 * umgebung(n, 0.9);
  return vec4f(F * refl + streu, 1.0);
}
