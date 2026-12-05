// bild.wgsl – GITTERFREI. Gauß-Teilchen von hinten nach vorn: α = 1 − exp(−τ), τ = σ_t M/(2π s²) e^{−d²/2s²} (analytisches Linienintegral),
// Farbe = Albedo·Streulicht + (1−Albedo)·Planck (NG02 Gl. 20–22).
struct Mk { x: vec4f, m: vec4f }
struct Ka { pos: vec4f, vor: vec4f, re: vec4f, ho: vec4f, par: vec4f, opt: vec4f, bo: vec4f, f: array<vec4f, 80>, fl: array<vec4f, 4>, fc: array<vec4f, 4> }
// vor.w tan(fov/2), re.w Seitenverhältnis · par: LUT-Schritt, LUT-Länge, Emissionsfaktor, Albedo · opt: σ_t·M, s, -, - · bo: Bodenalbedo, n Feuerpunkte
@group(0) @binding(0) var<storage, read> K: Ka;
@group(0) @binding(1) var<storage, read> M: array<Mk>;
@group(0) @binding(2) var<storage, read> R: array<vec4f>;
@group(0) @binding(3) var<storage, read> I: array<u32>;
@group(0) @binding(4) var<storage, read> LUT: array<vec4f>;
struct VA { @builtin(position) p: vec4f, @location(0) q: vec2f, @location(1) @interpolate(flat) c: vec3f, @location(2) @interpolate(flat) t: f32 }
fn leucht(T: f32) -> vec3f { let f = T / K.par.x; let i = u32(clamp(f, 0.0, K.par.y - 2.0)); return mix(LUT[i].xyz, LUT[i + 1u].xyz, clamp(f - f32(i), 0.0, 1.0)); }
@vertex fn vs(@builtin(vertex_index) v: u32, @builtin(instance_index) n: u32) -> VA {
  let i = I[n]; let m = M[i]; var o: VA;
  let e = array<vec2f, 4>(vec2f(-1, -1), vec2f(1, -1), vec2f(-1, 1), vec2f(1, 1))[v] * 3.0;
  let s = K.opt.y;
  let dd = m.x.xyz + (K.re.xyz * e.x + K.ho.xyz * e.y) * s - K.pos.xyz; let zz = dot(dd, K.vor.xyz);
  o.p = vec4f(dot(dd, K.re.xyz) / (K.vor.w * K.re.w), dot(dd, K.ho.xyz) / K.vor.w, zz - 0.1, zz);
  o.q = e;
  o.t = K.opt.x * 0.1591549431 / (s * s);
  o.c = R[i].xyz + (1.0 - K.par.w) * K.par.z * leucht(m.x.w + 290.0);
  if (zz < 0.5) { o.p = vec4f(0, 0, -1, 1); }
  return o;
}
@fragment fn fs(v: VA) -> @location(0) vec4f {
  let r2 = dot(v.q, v.q); if (r2 > 9.0) { discard; }
  let a = 1.0 - exp(-v.t * exp(-0.5 * r2));
  return vec4f(v.c * a, a);
}
