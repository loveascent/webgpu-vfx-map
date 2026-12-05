// Quellen: Stream-Power-Gesetz E = K·A^m·S^n (Howard & Kerby 1983; Whipple & Tucker 1999), Einzugsgebiet nach Hack (1957: Länge L ∝ A^0.6),
// ausgerichtete Wellen mit zufälliger Phase je Gitterecke nach dem Prinzip des Gabor-Rauschens (Lagae, Lefebvre, Drettakis, Dutré 2009). Alles eigene Umsetzung auf der Kugel.
// Baustein Erosion: Rinnen aus Gefälle. Karte (gen, beim Erzeugen) und Nahbereich (scene, beim Heranzoomen). Einhängepunkte: hook_erosion_karte, hook_erosion_nah.
export const EROSION = /* wgsl */`
// Näherung des Stream-Power-Gesetzes im Rauschraum. Eine Rinnen-Oktave mit Wellenlänge ℓ sammelt Wasser aus A ∝ ℓ^(1/0.6) (Hack), schneidet also ∝ A^m
// ein (m = 0.5): die Tiefe fällt je Oktave um 2^(−m/0.6) ≈ 0.56. Die Neigung S^n (n = 1) geht als gesättigte Dämpfung tanh ein: auf flachem Grund gibt es keine
// Rinne, an steilen Hängen schneidet sie voll. Die Fließrichtung ist das steilste Gefälle der bis dahin erodierten Fläche; die Wellenfronten stehen
// quer zur Höhenlinie, die Rinnen laufen also hangabwärts und knicken in die schon gegrabenen Rinnen der gröberen Oktave (Zuflüsse).
const ERO_STUFE: f32 = 0.56;
// Acht Gitterecken, je eine Welle cos(2π(k·(q−c)) + 2πφc) mit zufälliger Phase φc, quintisch gewichtet (Summe der Gewichte 1): stetig,
// an den Zellgrenzen verschieben sich die Streifen gegeneinander (Verzweigung). Rückgabe: (Wert, Gradient nach q).
fn rinnenFeld(q: vec3f, k: vec3f) -> vec4f {
  let ip = floor(q);
  let f = q - ip;
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let du = 30.0 * f * f * (f - 1.0) * (f - 1.0);
  var acc = vec4f(0.0);
  for (var j = 0; j < 8; j++) {
    let o = vec3f(f32(j & 1), f32((j >> 1) & 1), f32((j >> 2) & 1));
    let c = ip + o;
    let ph = 6.2831853 * (dot(k, q - c) + streu_01(streu_zelle(c)));
    let wv = mix(1.0 - u, u, o);
    let dw = (2.0 * o - 1.0) * du;
    let w = wv.x * wv.y * wv.z;
    let gw = vec3f(dw.x * wv.y * wv.z, wv.x * dw.y * wv.z, wv.x * wv.y * dw.z);
    let cs = cos(ph);
    let sn = sin(ph);
    acc += vec4f(w * cs, gw * cs - w * sn * 6.2831853 * k);
  }
  return acc;
}
fn octRot(o: i32) -> mat3x3f {
  let a = f32(o) * 2.39996 + 0.7;
  let b = f32(o) * 1.1 + 0.3;
  let ca = cos(a); let sa = sin(a); let cb = cos(b); let sb = sin(b);
  return mat3x3f(ca, sa, 0.0, -sa, ca, 0.0, 0.0, 0.0, 1.0) * mat3x3f(1.0, 0.0, 0.0, 0.0, cb, sb, 0.0, -sb, cb);
}
struct ErosionOut { h: f32, g: vec3f }
// Ero = (Stärke K, Startfrequenz, Neigungsverstärkung, Rückkopplung der gegrabenen Rinnen auf die Fließrichtung)
fn hook_erosion_karte(d: vec3f, h0: f32, gh0: vec3f, gDir: vec3f, belt: f32, sea: f32, Ero: vec4f, nOct: f32, mode: f32) -> ErosionOut {
  var h = h0;
  var gh = gh0;
  if (mode > 0.5 && Ero.x > 0.0) {
    var a = Ero.x * 0.015 * smoothstep(sea - 0.06, sea + 0.12, h) * (0.6 + 0.8 * belt);
    var f = 1.0;
    var gAcc = vec3f(0.0);
    for (var o = 0; o < 8; o++) {
      if (f32(o) >= nOct) { break; }
      let cr = cross(d, gDir + Ero.w * gAcc);
      let sl = length(cr);
      if (sl > 1e-5) {
        let t = cr / sl;
        let R = octRot(o);
        let fq = Ero.y * f;
        let e = rinnenFeld(R * (d * fq) + f32(o) * 19.19, R * t);
        let ao = a * tanh(sl * Ero.z * 0.25);
        h += ao * (e.x - 1.0);
        let ge = ao * fq * (transpose(R) * e.yzw);
        let gt = ge - d * dot(ge, d);
        gh += gt;
        gAcc += gt;
      }
      a *= ERO_STUFE;
      f *= 2.0;
    }
  }
  return ErosionOut(h, gh);
}
// Erosion geht beim Heranzoomen weiter: zwei weitere Rinnen-Oktaven entlang des örtlichen Gefälles
fn hook_erosion_nah(d: vec3f, h0: f32, g0: vec3f, sea: f32, calm: f32, pix: f32, Ero: vec2f) -> ErosionOut {
  var h = h0;
  var g = g0;
  if (Ero.x > 0.0 && h > sea) {
    var f = Ero.y;
    var a = Ero.x * 0.015 * smoothstep(sea, sea + 0.08, h) * calm;
    for (var o = 0; o < 2; o++) {
      let fade = smoothstep(3.0, 7.0, 1.0 / (f * pix));
      if (fade <= 0.0) { break; }
      let cr = cross(d, g);
      let sl = length(cr);
      if (sl > 1e-5) {
        let e = rinnenFeld(d * f + f32(o) * 7.77, cr / sl);
        let ao = a * fade * tanh(sl * 0.225);
        h += ao * (e.x - 1.0);
        let ge = ao * f * e.yzw;
        g += ge - d * dot(ge, d);
      }
      a *= ERO_STUFE;
      f *= 2.0;
    }
  }
  return ErosionOut(h, g);
}
`;

// Erosion AUS: keine Rinnen, kein rinnenFeld und keine Oktaven-Drehung. Wird statt EROSION mitkompiliert.
export const EROSION_AUS = /* wgsl */`
struct ErosionOut { h: f32, g: vec3f }
fn hook_erosion_karte(d: vec3f, h0: f32, gh0: vec3f, gDir: vec3f, belt: f32, sea: f32, Ero: vec4f, nOct: f32, mode: f32) -> ErosionOut { return ErosionOut(h0, gh0); }
fn hook_erosion_nah(d: vec3f, h0: f32, g0: vec3f, sea: f32, calm: f32, pix: f32, Ero: vec2f) -> ErosionOut { return ErosionOut(h0, g0); }
`;
