// Feuerstrahl: Nachbearbeitung, alles eigene Formeln.
//   hdr     Szene und Gasvolumen übereinander: c = Szene · T + L (Volumen ist vormultipliziert), Alpha nach Durchlässigkeit.
//   hell    Helligkeitsüberschreitung: nur der Anteil der Leuchtdichte über der Schwelle, mit erhaltener Farbe.
//   blur    Separabler Gauß-Weichzeichner, G(x) = exp(−x² / 2σ²) / Σ G, je Achse ein Durchgang; drei Stufen (1/2, 1/4, 1/8 Auflösung).
//   abschluss Summe der Stufen (Gewicht q^i, q aus dem Radius) als Bloom, Belichtung, erweitertes Reinhard (Reinhard u. a. 2002,
//           Weißpunkt 4: x · (1 + x / 16) / (1 + x)), dann sRGB-Kodierung nach IEC 61966-2-1 (linear 12,92 x bis 0,0031308, sonst 1,055 x^(1/2,4) − 0,055).
struct VO { @builtin(position) pos: vec4f, @location(0) uv: vec2f }
@vertex fn vs(@builtin(vertex_index) i: u32) -> VO {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  var o: VO;
  o.pos = vec4f(p * 2.0 - 1.0, 0.0, 1.0);
  o.uv = vec2f(p.x, 1.0 - p.y);
  return o;
}
fn leuchtdichte(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }

@group(0) @binding(0) var lin: sampler;
@group(0) @binding(1) var tex0: texture_2d<f32>;
@group(0) @binding(2) var tex1: texture_2d<f32>;
@group(0) @binding(3) var tex2: texture_2d<f32>;
@group(0) @binding(4) var tex3: texture_2d<f32>;
@group(0) @binding(5) var<uniform> U: vec4f;

@fragment fn hdr(in: VO) -> @location(0) vec4f {
  let szene = textureLoad(tex0, vec2i(in.pos.xy), 0);
  let vol = textureSampleLevel(tex1, lin, in.uv, 0.0);
  let T = 1.0 - vol.a;
  return vec4f(szene.rgb * T + vol.rgb, 1.0 - (1.0 - szene.a) * T);
}

// U.x = Schwelle
@fragment fn hell(in: VO) -> @location(0) vec4f {
  let c = min(textureSampleLevel(tex0, lin, in.uv, 0.0).rgb, vec3f(60.0));
  let l = leuchtdichte(c);
  return vec4f(c * (max(l - U.x, 0.0) / max(l, 1e-4)), 1.0);
}

// U.xy = Richtung (1,0) oder (0,1), U.zw = Texelgröße der Quelle
@fragment fn blur(in: VO) -> @location(0) vec4f {
  let sigma = 3.0;
  var summe = vec3f(0.0);
  var gewicht = 0.0;
  for (var i = -9; i <= 9; i++) {
    let x = f32(i);
    let g = exp(-0.5 * x * x / (sigma * sigma));
    summe += textureSampleLevel(tex0, lin, in.uv + U.xy * U.zw * x, 0.0).rgb * g;
    gewicht += g;
  }
  return vec4f(summe / gewicht, 1.0);
}

// U.x = Belichtung, U.y = Stärke, U.z = q (Gewichtsverhältnis der Stufen)
fn srgb_kodieren(c: vec3f) -> vec3f {
  return select(1.055 * pow(c, vec3f(1.0 / 2.4)) - 0.055, 12.92 * c, c <= vec3f(0.0031308));
}
@fragment fn abschluss(in: VO) -> @location(0) vec4f {
  let h = textureLoad(tex0, vec2i(in.pos.xy), 0);
  let w1 = U.z; let w2 = U.z * U.z;
  let bloom = (textureSampleLevel(tex1, lin, in.uv, 0.0).rgb + textureSampleLevel(tex2, lin, in.uv, 0.0).rgb * w1
    + textureSampleLevel(tex3, lin, in.uv, 0.0).rgb * w2) * (U.y / (1.0 + w1 + w2));
  let x = max((h.rgb + bloom) * U.x, vec3f(0.0));
  let r = x * (1.0 + x / 16.0) / (1.0 + x);
  return vec4f(srgb_kodieren(clamp(r, vec3f(0.0), vec3f(1.0))), h.a);
}
