// Glas-Baustein, Kopie von loveascent/Liquid module/glas/glas.js (MIT, eigener Code des Auftraggebers, Lizenz in LICENSE), Ursprung: Teeglas-Shader des Artemisia-Glasbaus.
// Einzige Änderung für die VFX-Karte (Hintergrund durchsichtig): Strahlen, die das Glas verlassen, addieren keine Umgebung mehr, sondern ihr Gewicht
// landet in gl_T (Durchlass); der Wirt macht daraus die Alpha. Spiegelungen (gl_env beim Eintritt) bleiben.
// Baustein „Glas“ (WGSL): ein dickes Trinkglas mit Strahlverfolgung – Brechung nach Snell, Fresnel, Totalreflexion,
// Farbabsorption im Glas, abgerundeter Rand und Boden. Übernommen aus dem Teeglas-Shader des Artemisia-Glasbaus
// (Artemisia-Glas/tasse.js, Zeilen 86–330: Hit-Struct, Zylinder-/Boden-/Randschnitt, nextMedium, trace-Schleife),
// hier verallgemeinert: die Flüssigkeit im Glas liefert der Wirt über gl_vol(), die Umgebung über gl_env().
//
// Der Wirt (die Flüssigkeitsseite) muss VOR diesem Text drei WGSL-Funktionen definieren:
//   fn gl_dims() -> GlasMass                      Maße des Glases in Zelleneinheiten des Wirts
//   fn gl_env(o: vec3f, d: vec3f) -> vec3f        Licht, das ein Strahl aus dem Glas heraus sieht (Raum, Boden)
//   fn gl_vol(o: vec3f, d: vec3f, len: f32, T: ptr<function, vec3f>, L: ptr<function, vec3f>)
//                                                 Flüssigkeit auf der Strecke len: Durchlass T mal verrechnen, Eigenlicht L addieren
//   fn gl_spec(n: vec3f, d: vec3f) -> vec3f       Sonnenglanz an einer spiegelnden Fläche (darf 0 sein)
// Aufruf: gl_trace(ro, rd) liefert die Strahldichte (linear, vor Tonemapping).

export const GLAS_WGSL = /* wgsl */`
var<private> gl_T: vec3f;
struct GlasMass {
  c: vec2f,        // Mitte (x, z)
  ri: f32, ro: f32,// Innen- und Außenradius
  yi: f32, yb: f32,// Innenboden, Außenboden (yb < yi: dicker Boden)
  yt: f32, yr: f32,// Flüssigkeitsspiegel, Rand oben
  ng: f32, nl: f32,// Brechzahl Glas, Flüssigkeit
  bev: f32, tint: f32,
  sig: vec3f,
};
struct GlasHit { t: f32, n: vec3f, id: i32 };   // id: 1 außen, 2 innen, 3 Außenboden, 4 Innenboden, 5 Rand, 6 Flüssigkeitsspiegel

fn gl_cyl(o: vec3f, d: vec3f, c: vec2f, R: f32) -> vec2f {
  let q = o.xz - c; let a = dot(d.xz, d.xz);
  if (a < 1e-8) { return vec2f(-1.0); }
  let b = dot(q, d.xz); let cc = dot(q, q) - R * R; let ds = b * b - a * cc;
  if (ds < 0.0) { return vec2f(-1.0); }
  let s = sqrt(ds);
  return vec2f((-b - s) / a, (-b + s) / a);
}

fn gl_hit(o: vec3f, d: vec3f, m: i32, G: GlasMass) -> GlasHit {
  var best = GlasHit(1e9, vec3f(0.0), 0);
  let EPS = 1.6e-4 * G.ro;
  let bev = G.bev;
  let ro = gl_cyl(o, d, G.c, G.ro);
  for (var k = 0; k < 2; k++) {
    let t = select(ro.x, ro.y, k == 1);
    if (t > EPS && t < best.t) {
      let p = o + d * t;
      if (p.y >= G.yb && p.y <= G.yr) {
        let rad = vec3f(p.x - G.c.x, 0.0, p.z - G.c.y) / G.ro;
        let tilt = clamp((G.yb + bev - p.y) / bev, 0.0, 1.0) * -0.9 + clamp((p.y - (G.yr - bev * 0.5)) / (bev * 0.5), 0.0, 1.0) * 0.6;
        best = GlasHit(t, normalize(rad + vec3f(0.0, tilt, 0.0)), 1);
      }
    }
  }
  let ri = gl_cyl(o, d, G.c, G.ri);
  for (var k = 0; k < 2; k++) {
    let t = select(ri.x, ri.y, k == 1);
    if (t > EPS && t < best.t) {
      let p = o + d * t;
      if (p.y >= G.yi && p.y <= G.yr) {
        let rad = -vec3f(p.x - G.c.x, 0.0, p.z - G.c.y) / G.ri;
        let tilt = clamp((G.yi + bev * 0.7 - p.y) / (bev * 0.7), 0.0, 1.0) * 0.8 + clamp((p.y - (G.yr - bev * 0.4)) / (bev * 0.4), 0.0, 1.0) * 0.5;
        best = GlasHit(t, normalize(rad + vec3f(0.0, tilt, 0.0)), 2);
      }
    }
  }
  if (abs(d.y) > 1e-6) {
    var t = (G.yb - o.y) / d.y;
    if (t > EPS && t < best.t) { let p = o + d * t; let q = p.xz - G.c; if (dot(q, q) < G.ro * G.ro) { best = GlasHit(t, vec3f(0.0, 1.0, 0.0), 3); } }
    t = (G.yi - o.y) / d.y;
    if (t > EPS && t < best.t) { let p = o + d * t; let q = p.xz - G.c; if (dot(q, q) < G.ri * G.ri) { best = GlasHit(t, vec3f(0.0, 1.0, 0.0), 4); } }
    t = (G.yr - o.y) / d.y;
    if (t > EPS && t < best.t) {
      let p = o + d * t; let q = p.xz - G.c; let r2 = dot(q, q);
      if (r2 > G.ri * G.ri && r2 < G.ro * G.ro) {
        let rr = sqrt(r2); let k = clamp((rr - G.ri) / (G.ro - G.ri), 0.0, 1.0);
        best = GlasHit(t, normalize(vec3f(q.x, 0.0, q.y) / rr * (2.0 * k - 1.0) * 0.95 + vec3f(0.0, 1.0, 0.0)), 5);
      }
    }
    if (m != 1) {
      t = (G.yt - o.y) / d.y;
      if (t > EPS && t < best.t) { let p = o + d * t; let q = p.xz - G.c; if (dot(q, q) < G.ri * G.ri) { best = GlasHit(t, vec3f(0.0, 1.0, 0.0), 6); } }
    }
  }
  return best;
}

// Medium: 0 Luft, 1 Glas, 2 Flüssigkeit
fn gl_next(id: i32, m: i32, p: vec3f, G: GlasMass) -> i32 {
  if (id == 1 || id == 3 || id == 5) { return select(1, 0, m == 1); }
  if (id == 2) { if (m == 1) { return select(0, 2, p.y < G.yt); } return 1; }
  if (id == 4) { return select(1, 2, m == 1); }
  return select(2, 0, m == 2);     // Flüssigkeitsspiegel
}

fn gl_trace(o0: vec3f, d0: vec3f) -> vec3f {
  let G = gl_dims();
  let E = 1.6e-4 * G.ro;   // Abstand gegen Selbstschnitt, mit der Größe des Glases skaliert (Zellen oder Meter)
  var o = o0; var d = d0; var m = 0; var w = vec3f(1.0); var col = vec3f(0.0);
  for (var i = 0; i < 12; i++) {
    let h = gl_hit(o, d, m, G);
    if (h.id == 0) { gl_T += w; return col; }
    if (m == 2) { var T = vec3f(1.0); var L = vec3f(0.0); gl_vol(o, d, h.t, &T, &L); col += w * L; w *= T; }
    else if (m == 1) { w *= exp(-G.sig * G.tint * h.t); }
    let p = o + d * h.t;
    var n = h.n; if (dot(n, d) > 0.0) { n = -n; }
    let m2 = gl_next(h.id, m, p, G);
    let n1 = select(select(1.0, G.ng, m == 1), G.nl, m == 2);
    let n2 = select(select(1.0, G.ng, m2 == 1), G.nl, m2 == 2);
    let cosi = clamp(-dot(n, d), 0.0, 1.0);
    let rf = refract(d, n, n1 / n2);
    let rl = reflect(d, n);
    var F = 1.0;
    if (dot(rf, rf) > 0.0) { let f0 = pow((n1 - n2) / (n1 + n2), 2.0); F = f0 + (1.0 - f0) * pow(1.0 - cosi, 5.0); }
    if (F > 0.999) { d = rl; o = p + n * E; continue; }          // Totalreflexion
    if (n1 < n2) { col += w * F * (gl_env(p, rl) + gl_spec(n, d)); } // Spiegelung nur beim Eintritt in dichteres Medium
    w *= (1.0 - F);
    d = normalize(rf); o = p - n * E; m = m2;
    if (max(w.x, max(w.y, w.z)) < 0.004) { break; }
  }
  gl_T += w; return col;
}
`;

// Voreinstellungen, die der Wirt als Regler anbietet (Name, Beschriftung, von, bis, Schritt, Erklärung)
export const GLAS_REGLER = [
  ['wand', 'Wandstärke', 0.6, 4, 0.05, 'Dicke der Glaswand in Zellen. Dicke Wände brechen stärker und zeigen den hellen Rand.'],
  ['boden', 'Bodenstärke', 0.5, 8, 0.1, 'Dicke des Glasbodens in Zellen: der schwere Boden ist das, was ein Trinkglas „teuer“ aussehen lässt.'],
  ['ng', 'Brechzahl Glas', 1.2, 1.8, 0.01, 'n_Glas nach Snell: sin θ₁ · n₁ = sin θ₂ · n₂. Fenster/Kalknatronglas ≈ 1,52, Blei-Kristall ≈ 1,6.'],
  ['tint', 'Glastönung', 0, 4, 0.05, 'Beer-Lambert im Glas: T = exp(−σ·s). 1 = leicht grünlich wie echtes Glas, 0 = klar.'],
];
