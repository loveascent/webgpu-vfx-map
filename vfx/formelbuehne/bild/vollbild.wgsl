// Ein Dreieck, das den ganzen Schirm bedeckt (3 Ecken, kein Vertex-Puffer); uv ∈ [0,1], y nach unten.
struct VollAus { @builtin(position) pos: vec4f, @location(0) uv: vec2f }

@vertex fn vollbild(@builtin(vertex_index) i: u32) -> VollAus {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  var a: VollAus;
  a.pos = vec4f(p * 2.0 - 1.0, 0.0, 1.0);
  a.uv = vec2f(p.x, 1.0 - p.y);
  return a;
}
