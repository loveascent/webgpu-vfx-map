// post.wgsl – eingebettet in die VFX-Karte: Glanz (Gauß) + Belichtung. Ausgabe HDR linear, vormultipliziert, Alpha = Deckung; ACES + Gamma macht die Karte.
@group(0) @binding(0) var H: texture_2d<f32>;
@group(0) @binding(1) var<uniform> P: vec4f;   // Belichtung, Glanz, Richtung, Schritt
@group(0) @binding(2) var B: texture_2d<f32>;
@group(0) @binding(3) var sm: sampler;
struct VB { @builtin(position) p: vec4f, @location(0) uv: vec2f }
@vertex fn vb(@builtin(vertex_index) i: u32) -> VB { let q = array<vec2f, 3>(vec2f(-1, -1), vec2f(3, -1), vec2f(-1, 3))[i]; var o: VB; o.p = vec4f(q, 0, 1); o.uv = vec2f(0.5 + 0.5 * q.x, 0.5 - 0.5 * q.y); return o; }
@fragment fn blur(v: VB) -> @location(0) vec4f {
  let d = vec2f(textureDimensions(H)); let st = select(vec2f(0, 1), vec2f(1, 0), P.z < 0.5) * P.w / d; var c = vec3f(0.0); var s = 0.0;
  for (var i = -24; i <= 24; i++) { let w = exp(-f32(i * i) / 162.0); c += w * min(textureSampleLevel(H, sm, v.uv + st * f32(i), 0.0).xyz, vec3f(60.0)); s += w; }
  return vec4f(c / s, 1);
}
@fragment fn fs(v: VB) -> @location(0) vec4f {
  let a = textureSampleLevel(H, sm, v.uv, 0.0);
  let c = a.xyz * (1.0 - P.y) + P.y * textureSampleLevel(B, sm, v.uv, 0.0).xyz;
  return vec4f(max(c * P.x, vec3f(0.0)), clamp(a.w, 0.0, 1.0));   // Glanz außerhalb der Deckung = reines Leuchten (Alpha 0)
}
