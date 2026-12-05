// Gitter-Geometrie (Euler-Sicht): Zelle (i,j,k) ↔ Weltort x [m].
// Zellmitte:  x = boxMin + (i + ½)·h      h = Zellgröße = W.gitter.y      N = W.gitter.x
// Braucht: W (Welt-Uniform), lin (linearer Sampler).

fn zelleZuWelt(c: vec3i) -> vec3f { return W.boxMin.xyz + (vec3f(c) + 0.5) * W.gitter.y; }
fn weltZuUvw(x: vec3f) -> vec3f { return (x - W.boxMin.xyz) / (W.boxMax.xyz - W.boxMin.xyz); }
fn imGitter(c: vec3i) -> bool { let n = i32(W.gitter.x); return all(c >= vec3i(0)) && all(c < vec3i(n)); }
fn klemme(c: vec3i) -> vec3i { let n = i32(W.gitter.x); return clamp(c, vec3i(0), vec3i(n - 1)); }

// Trilinear lesen am Weltort; außerhalb der Box = leer (offener Rand: Rauch darf hinausströmen).
fn feldBei(tex: texture_3d<f32>, x: vec3f) -> vec4f {
  let uvw = weltZuUvw(x);
  if (any(uvw < vec3f(0.0)) || any(uvw > vec3f(1.0))) { return vec4f(0.0); }
  return textureSampleLevel(tex, lin, uvw, 0.0);
}
