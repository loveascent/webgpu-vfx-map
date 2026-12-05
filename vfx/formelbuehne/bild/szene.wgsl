//#import "kamera.wgsl"
//#import "flaechen.wgsl"
//#import "../loeser/kopf.wgsl"
//#import "../formeln/gas/gitter.wgsl"
//#import "../formeln/szene/schwere.wgsl"
//#import "../formeln/szene/strahl.wgsl"
//#import "../formeln/licht/schwarzkoerper.wgsl"
//#import "../formeln/licht/volumen.wgsl"
// BILD-PASS je Pixel (eingebettet in die Karte, Hintergrund durchsichtig):
//   1) Körper (Kugel, Vulkankegel) per Kugelverfolgung, Sonne, Feuerlicht, Glut. Boden, Himmel und Sterne gehören der Karte und werden nicht gezeichnet.
//   2) Volumen-Strahlmarsch durch die Box bis zum Körper (Formeln in volumen.wgsl)
//   3) Laser-Leuchten (Linienintegral), verdeckt durch Rauch davor
// Ausgabe: HDR-Farbe VORMULTIPLIZIERT, Alpha = 1 − Durchlässigkeit des Volumens (1 auf Körpern); Leuchten (Feuer, Laser) addiert Farbe ohne Alpha.
// Zweites Ziel: Abstand zum Körper (r32float, für die Funken).
// Bindungen: 0 R, 1 W, 2 lin, 3 q-Feld (ρ, θ, F, ẇ), 4 T_Sonne-Feld
@group(0) @binding(3) var qFeld: texture_3d<f32>;
@group(0) @binding(4) var sFeld: texture_3d<f32>;

//#import "vollbild.wgsl"
struct Aus { @location(0) farbe: vec4f, @location(1) tiefe: vec4f }

fn feuerLichtOrt() -> vec3f {
  if (W.strahlA.w > 0.5) { return W.strahlB.xyz + W.strahlN.xyz * 0.15; }
  return W.quelle.xyz + obenRichtung(W.quelle.xyz) * 0.3;
}

// Feuer als Punktlicht, so hell wie es dort heiß ist:  E_F(x) = L_e(T_L) / (1 + |x − x_L|²/r₀²),  r₀² = 0,3 m²
fn feuerLicht(x: vec3f, xL: vec3f, farbeL: vec3f) -> vec3f {
  let d = x - xL;
  return farbeL / (1.0 + dot(d, d) / 0.3);
}

fn inBox(p: vec3f) -> bool { let u = weltZuUvw(p); return all(u >= vec3f(0.0)) && all(u <= vec3f(1.0)); }

@fragment fn szeneFrag(@builtin(position) fc: vec4f) -> Aus {
  let o = W.kamPos.xyz;
  let d = kameraStrahl(fc.xy);
  let sL = normalize(W.sonne.xyz);
  let sE = W.sonne.w * vec3f(1.0, 0.95, 0.88);
  let tUmg = R.umgebung.tUmg;
  let xL = feuerLichtOrt();
  let farbeL = R.volumen.feuerLicht * schwarzkoerper(tUmg + feldBei(qFeld, xL).y);

  // 1) Körper (der Boden zählt als Rand der Karte, nicht als Bild)
  let tr = kugelverfolgung(o, d, 80.0);
  var tF = 1e6;
  var farbe = vec3f(0.0);
  var deckt = false;
  if (tr.x > 0.0) {
    let p = o + d * tr.x;
    let boden = tr.y < 0.5 || (tr.y > 1.5 && p.y < W.kegel.y + 0.0025 * (1.0 + tr.x) + 0.02);   // Ebene des Kegel-SDF = Boden
    if (!boden) {
      deckt = true;
      tF = tr.x;
      let n = sdfNormale(p);
      let pn = p + n * W.gitter.y;
      let tRauch = select(1.0, feldBei(sFeld, pn).x, inBox(pn));
      let sonne = sE * max(dot(n, sL), 0.0) * weicherSchatten(p + n * 0.01, sL) * tRauch;
      let himmel = W.himmel.xyz * (0.55 + 0.45 * dot(n, obenRichtung(p))) * (1.0 - 0.9 * W.himmel.w);
      let feuer = feuerLicht(p, xL, farbeL) * max(dot(n, normalize(xL - p)), 0.0);
      let glut = schwarzkoerper(tUmg + feldBei(qFeld, pn).y) * 0.35;
      farbe = albedo(p, tr.y) * (sonne + himmel * 0.6 + feuer) + glut;
    }
  }

  // 2) Volumen
  let tb = boxSchnitt(o, d);
  let t0 = tb.x;
  let t1 = min(tb.y, tF);
  var L = vec3f(0.0);
  var Tr = 1.0;
  let strahl = strahlLeuchten(o, d);
  var TrStrahl = select(1.0, 0.0, strahl.w > tF);
  var erfasst = strahl.w < t0 || strahl.w > tF;
  if (t1 > t0) {
    let n = R.volumen.schritte;
    let ds = (t1 - t0) / n;
    let zitter = fract(sin(dot(fc.xy, vec2f(12.9898, 78.233)) + W.zeit.z * 0.618) * 43758.5453);
    let phase = henyeyGreenstein(dot(d, sL), R.volumen.g);
    let himmelE = W.himmel.xyz * R.volumen.himmel * (1.0 - 0.8 * W.himmel.w);
    for (var k = 0.0; k < n; k += 1.0) {
      let t = t0 + (k + zitter) * ds;
      if (!erfasst && t > strahl.w) { TrStrahl = Tr; erfasst = true; }
      let x = o + d * t;
      let q = feldBei(qFeld, x);
      let sigT = R.volumen.sigma * q.x;
      let Le = schwarzkoerper(tUmg + q.y);
      if (sigT < 1e-5 && Le.x < 1e-5) { continue; }
      let S = R.volumen.albedo * sigT * (phase * sE * feldBei(sFeld, x).x + feuerLicht(x, xL, farbeL) + himmelE) + Le;
      L += Tr * S * schrittGewicht(sigT, ds);
      Tr *= exp(-sigT * ds);
      if (Tr < 0.003) { break; }
    }
  }
  if (!erfasst) { TrStrahl = Tr; }

  var aus: Aus;
  aus.farbe = vec4f(farbe * Tr + L + strahl.rgb * TrStrahl, select(1.0 - Tr, 1.0, deckt));
  aus.tiefe = vec4f(tF, 0.0, 0.0, 0.0);
  return aus;
}
