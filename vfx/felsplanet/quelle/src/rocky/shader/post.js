// Quellen: Reinhard et al. 2002 (Tonwertkurve mit weißem Punkt L·(1+L/Lw²)/(1+L), hier Lw = 4); Jimenez, Bloom (2014) mit Karis-Mittel in der ersten Stufe. Pixelrauschen: eigener Ganzzahl-Hash.

// ---------------------------------------------------------------- Nachbearbeitung: Luftstreuung bzw. Leuchtsaum, Überstrahlung, Filmkurve
export const POST = /* wgsl */`
@group(1) @binding(0) var<uniform> Pp: vec4f;          // Texelgröße, Schwelle, erste Stufe
@group(1) @binding(1) var tSrc: texture_2d<f32>;
@group(1) @binding(2) var tSrc2: texture_2d<f32>;
fn tuvOf(uv: vec2f) -> vec2f { return vec2f(uv.x, 1.0 - uv.y); }
fn flimmer(p: vec2f) -> f32 { return streu_01(streu_3u(vec3u(vec2u(p), 0u))); }   // Pixel-Zufall (eigener Ganzzahl-Hash) für Strahlverschiebung und Ausgabe-Rauschen
@fragment fn fsComp(vin: VO) -> @location(0) vec4f {
  var col = textureSampleLevel(tSrc, samp, tuvOf(vin.uv), 0.0).rgb;
  let w = U.ivp * vec4f(vin.uv * 2.0 - 1.0, 1.0, 1.0);
  let cam = U.cam.xyz;
  let sun = U.sun.xyz;
  let dir = normalize(w.xyz / w.w - cam);
  let b = dot(cam, dir);
  let c2 = dot(cam, cam);
  col = hook_saum(col, cam, dir, b, c2, sun);
  return hook_luft_streuung(col, cam, dir, b, c2, sun, vin.pos.xy);
}
fn filmkurve(x: vec3f) -> vec3f { return x * (1.0 + x / 16.0) / (1.0 + x); }
@fragment fn fsFinal(vin: VO) -> @location(0) vec4f {
  let uv = tuvOf(vin.uv);
  var c = textureSampleLevel(tSrc, samp, uv, 0.0).rgb;
  c = hook_bloom(c, uv);
  c = hook_blende(c, vin.uv);
  c *= U.Fin.x;
  if (U.Fin.z > 0.5) { c = pow(clamp(filmkurve(c), vec3f(0.0), vec3f(1.0)), vec3f(1.0 / 2.2)); }
  else { c = clamp(c, vec3f(0.0), vec3f(1.0)); }
  c += (flimmer(vin.pos.xy + vec2f(0.37)) - 0.5) / 255.0;
  return vec4f(c, 1.0);
}
`;
