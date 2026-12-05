// bild.wgsl – Schritt 9b (FORMELWERK P14): Strahlmarsch durch das Volumen.
// Je Abschnitt n (NG02 Gl. 21, ohne Monte-Carlo-Mehrfachstreuung; FE01 §5.1):
//   L += T_cam · [ σ_s p_HG E_Sonne T_L  +  σ_s L_Himmel/2 · T_H  +  σ_a L_e(T) ] Δx,   T_cam *= exp(−σ_t Δx)
// Ort im Abschnitt zufällig versetzt (NG02 Gl. 13/21: „x'_n is a randomly chosen location in the nth segment“).
// Einheiten: Leuchtdichte cd/m² (Sonne in lx, Planck-Tabelle in cd/m²), danach Belichtung und sRGB-Kennlinie (IEC 61966-2-1).
@group(0) @binding(1) var<storage, read> S: array<vec4f>;
@group(0) @binding(2) var<storage, read> TH: array<f32>;
@group(0) @binding(3) var<storage, read> FEST: array<f32>;
@group(0) @binding(4) var<storage, read> LS: array<vec4f>;
@group(0) @binding(5) var<storage, read> LH: array<vec4f>;
@group(0) @binding(6) var<storage, read> LUT: array<vec4f>;
@group(0) @binding(7) var<uniform> O: Optik;
struct Kamera { pos: vec4f, vor: vec4f, rechts: vec4f, hoch: vec4f, par: vec4f, boden: vec4f, hint: vec4f, extra: vec4f }
// par: Seitenverhältnis, Belichtung, LUT-Schritt [K], LUT-Länge · hoch.w = tan(fov/2) · boden: Farbe rgb, Boden an
// hint: Hintergrundfarbe rgb, Hintergrund-Leuchtdichte [cd/m²] · extra: Bildzähler, Schrittweite-Faktor, Ansicht (0 Bild, 1 Dichte, 2 Temperatur, 3 Wirbel), -
@group(0) @binding(8) var<uniform> K: Kamera;
@group(0) @binding(9) var<storage, read> PRD: array<f32>;             // Produktanteil p für T_p (P8a)

struct VA { @builtin(position) p: vec4f, @location(0) uv: vec2f }
@vertex fn vs(@builtin(vertex_index) i: u32) -> VA {
  let q = array<vec2f, 3>(vec2f(-1, -1), vec2f(3, -1), vec2f(-1, 3));
  var o: VA; o.p = vec4f(q[i], 0, 1); o.uv = q[i]; return o;
}

fn gross() -> vec3f { return vec3f(f32(P.n.x), f32(P.n.y), f32(P.n.z)) * P.zt.x; }
fn hgPhase(c: f32, g: f32) -> f32 { return (1.0 - g * g) / (12.566371 * pow(1.0 + g * g - 2.0 * g * c, 1.5)); }   // NG02 Gl. 19
fn leucht(T: f32) -> vec3f {                                                                                          // NG02 Gl. 22/23 Tabelle
  let f = T / K.par.z; let i = u32(clamp(f, 0.0, K.par.w - 2.0));
  return mix(LUT[i].xyz, LUT[i + 1u].xyz, clamp(f - f32(i), 0.0, 1.0));
}
fn hash(p: vec2f) -> f32 { return streu_01(streu_3u(vec3u(bitcast<vec2u>(p), bitcast<u32>(K.extra.x)))); }   // je Pixel und Bild neu
fn kasten(o: vec3f, d: vec3f, lo: vec3f, hi: vec3f) -> vec2f {
  let inv = 1.0 / select(d, vec3f(1e-9), abs(d) < vec3f(1e-9));
  let a = (lo - o) * inv; let b = (hi - o) * inv;
  return vec2f(max(max(min(a.x, b.x), min(a.y, b.y)), min(a.z, b.z)), min(min(max(a.x, b.x), max(a.y, b.y)), max(a.z, b.z)));
}
fn kugel(o: vec3f, d: vec3f, c: vec3f, r: f32) -> f32 {
  let oc = o - c; let b = dot(oc, d); let q = dot(oc, oc) - r * r; let D = b * b - q;
  if (D < 0.0) { return 1e30; }
  let t = -b - sqrt(D);
  return select(1e30, t, t > 0.0);
}

// Eingebettet in die VFX-Karte (K.pos.w > 0): nur die EIGENEN Objekte der Szene zeichnen (K.pos.w − 1 Stück). Fremde Körper aus dem Reizbus
// stehen auch in P.o, werden aber von ihrem eigenen Effekt gezeichnet.
fn eigeneObjekte() -> u32 { return select(P.rand.w, min(P.rand.w, u32(max(K.pos.w - 1.0, 0.0))), K.pos.w > 0.5); }
// Feste Körper analytisch schneiden: Abstand, Normale, Albedo
struct Treffer { t: f32, n: vec3f, alb: vec3f }
fn koerper(o: vec3f, d: vec3f) -> Treffer {
  var tr: Treffer; tr.t = 1e30; tr.n = vec3f(0, 1, 0); tr.alb = K.boden.xyz;
  if (K.boden.w > 0.5 && !an(RADIAL) && d.y < 0.0) {                 // Boden y = 0
    let t = -o.y / d.y;
    if (t > 0.0) {
      tr.t = t; let p = o + d * t;
      let ch = (i32(floor(p.x / K.extra.w)) + i32(floor(p.z / K.extra.w))) & 1;    // Kachelboden wie VID
      tr.alb = K.boden.xyz * select(1.0, 0.72, ch == 1);
    }
  }
  for (var k = 0u; k < eigeneObjekte(); k++) {
    let ob = P.o[k]; let typ = u32(ob.b.w);
    if (typ == 1u || typ == 4u) {
      let t = kugel(o, d, ob.a.xyz, ob.a.w);
      if (t < tr.t) { tr.t = t; tr.n = normalize(o + d * t - ob.a.xyz); tr.alb = select(vec3f(0.55, 0.45, 0.25), vec3f(0.08, 0.16, 0.3), typ == 4u);
        if (typ == 4u) { let p = normalize(o + d * t - ob.a.xyz); let land = rauschen(p * 3.1 + 7.0) + 0.5 * rauschen(p * 7.3);
          tr.alb = select(vec3f(0.03, 0.08, 0.2), vec3f(0.18, 0.2, 0.08), land > 0.12); } }
    }
    if (typ == 2u) {                                                   // Kapsel als Kugelstapel (Figur)
      for (var s = -2; s <= 2; s++) {
        let c = ob.a.xyz + vec3f(0.0, f32(s) * ob.c.w * 0.5, 0.0);
        let t = kugel(o, d, c, ob.a.w);
        if (t < tr.t) { tr.t = t; tr.n = normalize(o + d * t - c); tr.alb = vec3f(0.85, 0.6, 0.12); }
      }
    }
  }
  return tr;
}
fn hoehenfeld(p: vec3f) -> bool {
  for (var k = 0u; k < P.rand.w; k++) { let ob = P.o[k]; if (u32(ob.b.w) == 5u && p.y < hueg(p.xz, ob.d.y, ob.d.z)) { return true; } }
  return false;
}
fn srgb(c: f32) -> f32 { return select(1.055 * pow(c, 1.0 / 2.4) - 0.055, 12.92 * c, c <= 0.0031308); }   // SRGB-Kennlinie

@fragment fn fs(v: VA) -> @location(0) vec4f {
  let o = K.pos.xyz;
  let d = normalize(K.vor.xyz + v.uv.x * K.rechts.xyz * K.hoch.w * K.par.x + v.uv.y * K.hoch.xyz * K.hoch.w);
  let sonneR = normalize(O.sonne.xyz);
  var L = vec3f(0.0); var Tc = vec3f(1.0);
  let tr = koerper(o, d);
  var tEnde = tr.t;
  let kb = kasten(o, d, vec3f(0.0), gross());
  let hh = P.zt.x; let ds = hh * K.extra.y;
  var feld = vec4f(0.0);                                              // Diagnoseansichten
  if (kb.x < kb.y && kb.y > 0.0) {
    var t = max(kb.x, 0.0) + ds * hash(v.p.xy);
    let tMax = min(kb.y, tEnde);
    loop {
      if (t >= tMax || all(Tc < vec3f(0.003))) { break; }
      let x = o + d * t;
      if (hoehenfeld(x)) { tEnde = t; break; }
      let fr = select(1.0, 0.0, festBei(x) > 0u);                           // Objekte analytisch (P13): keine Voxeltreppe an Wänden
      let s = sS(x); let thx = sTH(x);
      let rf = dichteFaktor(s, thx, x);
      let st = sigmaT(s, O, fr, rf);
      if (any(st > vec3f(1e-6))) {
        var sa = vec3f(0.0); var ss = vec3f(0.0); var gg = 0.0;
        for (var k = 0; k < 4; k++) { sa += rf * s[k] * O.sa[k].xyz; ss += rf * s[k] * O.ss[k].xyz; gg += rf * s[k] * O.ss[k].w * O.ss[k].y; }
        let grund = fr * select(1.0, max(1.0 - s.y, 0.0), O.sa0.w > 0.5);
        sa += grund * O.sa0.xyz; ss += grund * O.ss0.xyz;
        let ssY = max(dot(ss, vec3f(0.2126, 0.7152, 0.0722)), 1e-9);
        let g = clamp(gg / ssY + grund * O.ss0.w * O.ss0.y / ssY, -0.9, 0.9);
        let TL = sLS(x).xyz; let TH2 = sLH(x).xyz;
        // Mehrfachstreuung nach WR13 Gl. 1–2: L = Σ_i σ_s bⁱ L_Licht p(cⁱ g) e^{−aⁱ τ}, e^{−aⁱ τ} = T_L^{aⁱ}; N = 8, a = b = c = ½ (WR13 Vorgabe)
        var ms = vec3f(0.0); var ai = 1.0; var bi = 1.0; var ci = 1.0;
        let cosS = dot(d, sonneR);
        for (var oct = 0; oct < 8; oct++) {
          ms += bi * (hgPhase(cosS, ci * g) * O.sonne.w * O.sonneF.xyz * pow(TL, vec3f(ai)) + 0.5 * O.sonneF.w * O.himmelF.xyz * pow(TH2, vec3f(ai)));
          ai *= 0.5; bi *= 0.5; ci *= 0.5;
          if (K.extra.z > 1.5) { break; }                                  // Ansicht 2: nur Einfachstreuung (Vergleich)
        }
        let einS = ss * ms;
        let T = thx * exner(hoehe(x));
        let em = sa * leucht(produktT(T, sPRD(x), Tamb(hoehe(x))));     // Planck mit Produkttemperatur (P8a, NG02 Gl. 20/22)
        let tr2 = exp(-st * ds);
        // exakte Integration über den Abschnitt bei konstantem σ_t: (1 − e^{−σΔx})/σ statt Δx
        let w = select((1.0 - tr2) / max(st, vec3f(1e-9)), vec3f(ds), st < vec3f(1e-5));
        L += Tc * (einS + em) * w;
        Tc *= tr2;
        feld += vec4f(s.y, T, length(s), 0.0) * ds * (1.0 - max(feld.w, 0.0));
      }
      t += ds;
    }
  }
  // Hintergrund oder fester Körper
  var hint = O.himmelF.xyz * K.hint.w * K.hint.xyz;
  if (tEnde < 1e29) {
    let p = o + d * tEnde;
    var n = tr.n;
    if (hoehenfeld(p)) { let e = hh; n = normalize(vec3f(-(hueg(p.xz + vec2f(e, 0), P.o[0].d.y, P.o[0].d.z) - hueg(p.xz - vec2f(e, 0), P.o[0].d.y, P.o[0].d.z)) / (2.0 * e), 1.0, -(hueg(p.xz + vec2f(0, e), P.o[0].d.y, P.o[0].d.z) - hueg(p.xz - vec2f(0, e), P.o[0].d.y, P.o[0].d.z)) / (2.0 * e))); }
    let q = clamp(p + n * hh, vec3f(0.0), gross());
    // außerhalb des Gitters gibt es kein Medium: dort volles Licht statt des Randwerts aus dem Lichtvolumen
    let drin = all(p >= vec3f(-hh)) && all(p <= gross() + hh);
    let TL = select(vec3f(1.0), sLS(q).xyz, drin); let TH2 = select(vec3f(1.0), sLH(q).xyz, drin);
    // Lambert: L = ρ/π · E_Sonne cos + ρ · L_Himmel (Himmel isotrop über der Halbkugel)
    hint = tr.alb * (O.sonne.w / 3.14159265 * max(dot(n, sonneR), 0.0) * O.sonneF.xyz * TL + O.sonneF.w * O.himmelF.xyz * TH2);
  }
  let eingebettet = K.pos.w > 0.5;
  if (eingebettet && tEnde >= 1e29) { hint = vec3f(0.0); }            // Himmel gehört der Karte
  L += Tc * hint;
  var c = L * K.par.y;
  if (K.extra.z > 0.5 && K.extra.z < 1.5) { c = vec3f(feld.x, feld.y / 3000.0, feld.z) * K.par.y * 100.0; }
  // eingebettet: vormultipliziert; Deckung = 1 am festen Körper, sonst 1 − durchgelassene Helligkeit
  // eingebettet geht die HDR-Strahldichte an die Karte: dort läuft EINE Filmkurve (core/bildkette.js) über alle Effekte, statt je Kanal hart abzuschneiden
  if (eingebettet) { return vec4f(max(c, vec3f(0.0)), select(1.0 - clamp(dot(Tc, vec3f(0.2126, 0.7152, 0.0722)), 0.0, 1.0), 1.0, tEnde < 1e29)); }
  return vec4f(srgb(clamp(c.x, 0.0, 1.0)), srgb(clamp(c.y, 0.0, 1.0)), srgb(clamp(c.z, 0.0, 1.0)), 1.0);
}
