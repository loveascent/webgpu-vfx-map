//#import "vollbild.wgsl"
//#import "../loeser/kopf.wgsl"
//#import "../formeln/licht/tonemap.wgsl"
// NACHBEARBEITUNG (Formeln in tonemap.wgsl), nur auf dem Effekt-Bild (Hintergrund durchsichtig, also glüht nur der Effekt):
//   hellFrag:    Belichtung 2^EV, weiche Schwelle  w = max(L − L_s, 0)/L       (½ Auflösung)
//   runterFrag:  Mittel aus 4 bilinearen Abtastungen → ½ Auflösung, 5 Stufen    (≈ Gaußpyramide)
//   hochFrag:    Zeltfilter 3×3 (1 2 1 / 2 4 2 / 1 2 1)/16, additiv eine Stufe höher
//   ausgabeFrag: L·2^EV + b·Bloom, Alpha unverändert (HDR, vormultipliziert; die Filmkurve macht die Karte)
// Bindungen: 0 R, 1 W, 2 lin, 3 Quelle, 4 Bloom (nur Ausgabe)
@group(0) @binding(3) var quelle: texture_2d<f32>;
@group(0) @binding(4) var bloomTex: texture_2d<f32>;

fn hole(uv: vec2f) -> vec3f { return textureSampleLevel(quelle, lin, uv, 0.0).rgb; }
fn texel() -> vec2f { return 1.0 / vec2f(textureDimensions(quelle)); }

fn vierer(uv: vec2f) -> vec3f {
  let e = texel();
  return 0.25 * (hole(uv + e * vec2f(-1.0, -1.0)) + hole(uv + e * vec2f(1.0, -1.0)) + hole(uv + e * vec2f(-1.0, 1.0)) + hole(uv + e * vec2f(1.0, 1.0)));
}

@fragment fn hellFrag(v: VollAus) -> @location(0) vec4f {
  let c = belichte(vierer(v.uv));
  let hell = max(c.r, max(c.g, c.b));
  return vec4f(c * max(hell - R.tonemap.schwelle, 0.0) / max(hell, 1e-4), 1.0);
}

@fragment fn runterFrag(v: VollAus) -> @location(0) vec4f { return vec4f(vierer(v.uv), 1.0); }

@fragment fn hochFrag(v: VollAus) -> @location(0) vec4f {
  let e = texel();
  var s = 4.0 * hole(v.uv);
  s += 2.0 * (hole(v.uv + vec2f(e.x, 0.0)) + hole(v.uv - vec2f(e.x, 0.0)) + hole(v.uv + vec2f(0.0, e.y)) + hole(v.uv - vec2f(0.0, e.y)));
  s += hole(v.uv + e) + hole(v.uv - e) + hole(v.uv + vec2f(e.x, -e.y)) + hole(v.uv + vec2f(-e.x, e.y));
  return vec4f(s / 16.0, 1.0);
}

@fragment fn ausgabeFrag(v: VollAus) -> @location(0) vec4f {
  let s = textureSampleLevel(quelle, lin, v.uv, 0.0);
  let B = textureSampleLevel(bloomTex, lin, v.uv, 0.0).rgb;
  return vec4f(belichte(s.rgb) + R.tonemap.bloom * B, s.a);
}
