// flaeche.wgsl – FLÜSSIGKEITSOBERFLÄCHE, gitterfrei. Kein Nebel, kein Alpha: eine undurchsichtige, scharfe Grenzfläche.
// Oberfläche = { x : φ(x) = Σ_j exp(−|x−x_j|²/2s²) = φ_iso } – Pegelmenge aus Teilchen (SE08 §1 „level set … particles“, NG02 §4.1 Level Set).
// Je Bildpunkt wird der Schnitt Strahl ∩ Fläche mit dem Newton-Verfahren gelöst: t ← t − (φ−φ_iso)/φ_t; Normale n = −∇φ/|∇φ| exakt (MO26 „Normalen einer Grenzfläche“).
struct Mk { x: vec4f, m: vec4f }
struct Ka { pos: vec4f, vor: vec4f, re: vec4f, ho: vec4f, par: vec4f }   // vor.w tan(fov/2), re.w Seitenverhältnis · par: s, φ_iso, Startradius/s, -
@group(0) @binding(0) var<storage, read> K: Ka;
@group(0) @binding(1) var<storage, read> M: array<Mk>;
@group(0) @binding(2) var T: texture_2d<f32>;                  // Strahllänge t je Bildpunkt (bisher), <0 = kein Treffer
struct VA { @builtin(position) p: vec4f, @location(0) @interpolate(flat) c: vec3f, @location(1) @interpolate(flat) w: vec3f }   // w: ΔT, Alter, s_j = s (V/V0)^{1/3}
fn strahl(px: vec2f, gr: vec2f) -> vec3f {
  let q = vec2f(px.x / gr.x * 2.0 - 1.0, 1.0 - px.y / gr.y * 2.0);
  return normalize(K.vor.xyz + q.x * K.re.xyz * K.vor.w * K.re.w + q.y * K.ho.xyz * K.vor.w);
}
fn ecke(v: u32, x: vec3f, r: f32) -> vec4f {
  let e = array<vec2f, 4>(vec2f(-1, -1), vec2f(1, -1), vec2f(-1, 1), vec2f(1, 1))[v] * r * 1.02;
  let dd = x + K.re.xyz * e.x + K.ho.xyz * e.y - K.pos.xyz; let zz = dot(dd, K.vor.xyz);
  if (zz < 0.5) { return vec4f(0, 0, -1, 1); }
  return vec4f(dot(dd, K.re.xyz) / (K.vor.w * K.re.w), dot(dd, K.ho.xyz) / K.vor.w, zz * 0.5, zz);
}
@vertex fn vs(@builtin(vertex_index) v: u32, @builtin(instance_index) n: u32) -> VA {
  let m = M[n]; let sj = K.par.x * pow(m.m.z, 1.0 / 3.0); var o: VA; o.p = ecke(v, m.x.xyz, sj * K.par.z); o.c = m.x.xyz; o.w = vec3f(m.x.w, m.m.x, sj); return o;
}
// --- A: Startwert = vorderster Kugelschnitt hinter der bisherigen Schranke (Schichten, falls ein Strahl die Fläche verfehlt)
struct FA { @builtin(frag_depth) z: f32, @location(0) t: vec4f }
@fragment fn start(v: VA) -> FA {
  let gr = vec2f(textureDimensions(T)); let d = strahl(v.p.xy, gr); let r = v.w.z * K.par.z;
  let oc = K.pos.xyz - v.c; let b = dot(oc, d); let q = b * b - dot(oc, oc) + r * r; if (q < 0.0) { discard; }
  let t = -b - sqrt(q); let alt = textureLoad(T, vec2i(v.p.xy), 0);
  if (alt.y > 0.5) { discard; }                                // dieser Bildpunkt hat schon einen Treffer
  if (t <= alt.x + 0.01) { discard; }
  var o: FA; o.t = vec4f(t, 0, 0, 1); o.z = t / (t + 400.0); return o;
}
// --- B: Summen am aktuellen Punkt x = o + d t
struct FB { @location(0) a: vec4f, @location(1) b: vec4f }
@vertex fn vb3(@builtin(vertex_index) v: u32, @builtin(instance_index) n: u32) -> VA {
  let m = M[n]; let sj = K.par.x * pow(m.m.z, 1.0 / 3.0); var o: VA; o.p = ecke(v, m.x.xyz, sj * 3.2); o.c = m.x.xyz; o.w = vec3f(m.x.w, m.m.x, sj); return o;
}
@fragment fn summe(v: VA) -> FB {
  let gr = vec2f(textureDimensions(T)); let t = textureLoad(T, vec2i(v.p.xy), 0).x; if (t <= 0.0) { discard; }
  let d = strahl(v.p.xy, gr); let X = K.pos.xyz + d * t - v.c; let i2 = 1.0 / (v.w.z * v.w.z); let r2 = dot(X, X) * i2;
  if (r2 > 10.0) { discard; }
  let w = exp(-0.5 * r2);
  var o: FB; o.a = vec4f(w, -w * dot(X, d) * i2, w * v.w.x * 0.001, w * v.w.y); o.b = vec4f(-w * X * i2, w); return o;
}
// --- C: Newton-/Marschschritt
@group(0) @binding(3) var A: texture_2d<f32>;
@vertex fn vv(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { let q = array<vec2f, 3>(vec2f(-1, -1), vec2f(3, -1), vec2f(-1, 3))[i]; return vec4f(q, 0, 1); }
@fragment fn newton(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let c = textureLoad(T, vec2i(p.xy), 0); if (c.x <= 0.0 || c.y > 0.5) { return c; }
  let a = textureLoad(A, vec2i(p.xy), 0); let s = K.par.x; let f = a.x - K.par.y;
  var dt = 0.45 * s;                                           // außerhalb: vorwärts marschieren
  if (f > 0.0) { dt = -clamp(f / max(a.y, 1e-3), 0.02 * s, 0.6 * s); }                     // innen: zurück
  else if (a.y > 1e-3) { dt = clamp(-f / a.y, 0.0, 0.45 * s); }
  return vec4f(c.x + dt, c.y, f, c.w);
}
// Abschluss einer Schicht: |φ − φ_iso| klein → Treffer, sonst weiter hinten neu starten
@fragment fn schicht(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let c = textureLoad(T, vec2i(p.xy), 0); if (c.x <= 0.0 || c.y > 0.5) { return c; }
  let a = textureLoad(A, vec2i(p.xy), 0);
  if (a.x > 0.8 * K.par.y) { return vec4f(c.x, 1.0, 0, 1); }
  return vec4f(c.x, 0.0, 0, 1);
}
// Schichten zusammenführen: neuer Startwert nur, wo noch kein Treffer ist
@group(0) @binding(4) var TN: texture_2d<f32>;
@fragment fn misch(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let alt = textureLoad(T, vec2i(p.xy), 0); if (alt.y > 0.5) { return alt; }
  let n = textureLoad(TN, vec2i(p.xy), 0); if (n.w > 0.5) { return vec4f(n.x, 0, 0, 1); }
  return vec4f(-1.0, 0, 0, 0);
}
