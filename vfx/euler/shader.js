import { GLAS_WGSL } from './glas.js';

// ---------- gemeinsame WGSL-Teile
export const W_U=/*wgsl*/`
struct U { a: vec4f, b: vec4f, c: vec4f, d: vec4f, e: vec4f, f: vec4f };
// a: G, D, dt, mode(1 Tasse, 0 Kugel)   b: center xyz, Rs (Kugel)   c: Rc, Y0, YT, buoy
// d: jet pos xyz (Kugel: Eintrittspunkt), jetR   e: jet dir xyz, jetV   f: vortEps, srcOn, time, -
@group(0) @binding(0) var<uniform> u: U;
fn inDom(p: vec3f) -> bool {
  if (u.a.w > 0.5) { let q = p.xz - u.b.xz; return dot(q, q) < u.c.x * u.c.x && p.y > u.c.y && p.y < u.c.z; }
  return length(p - u.b.xyz) < u.b.w;
}
fn inJet(p: vec3f) -> bool {
  let d = u.e.xyz; let q = p - u.d.xyz; let t = dot(q, d);
  return t > -0.5 && t < 2.5 && length(q - d * t) < u.d.w;
}
`;
export const W_SIM=W_U+/*wgsl*/`
@group(0) @binding(1) var S0: sampler;
@group(0) @binding(2) var VIN: texture_3d<f32>;
@group(0) @binding(3) var VOUT: texture_storage_3d<rgba16float, write>;
@group(0) @binding(4) var CIN: texture_3d<f32>;
fn gs() -> f32 { return u.a.x; }
@compute @workgroup_size(4, 4, 4) fn advV(@builtin(global_invocation_id) id: vec3u) {
  let g = u32(u.a.x); if (any(id >= vec3u(g))) { return; }
  let p = vec3f(id) + 0.5;
  if (!inDom(p)) { textureStore(VOUT, id, vec4f(0.0)); return; }
  let v0 = textureLoad(VIN, id, 0).xyz;
  let back = p - u.a.z * v0;
  var v = textureSampleLevel(VIN, S0, back / gs(), 0.0).xyz;
  // Boussinesq: Milch schwerer → sinkt (Tasse: −y, Kugel: zur Mitte)
  let c = textureSampleLevel(CIN, S0, p / gs(), 0.0).r;
  if (u.a.w > 0.5) { v.y -= u.a.z * u.c.w * c; } else { v -= u.a.z * u.c.w * c * normalize(p - u.b.xyz + vec3f(1e-4)); }
  if (u.f.y > 0.5 && inJet(p)) { v = u.e.xyz * u.e.w; }
  textureStore(VOUT, id, vec4f(v, 0.0));
}
`;
export const W_CURL=W_U+/*wgsl*/`
@group(0) @binding(2) var VIN: texture_3d<f32>;
@group(0) @binding(3) var WOUT: texture_storage_3d<rgba16float, write>;
fn V(q: vec3i) -> vec3f { let g = i32(u.a.x); return textureLoad(VIN, clamp(q, vec3i(0), vec3i(g - 1)), 0).xyz; }
@compute @workgroup_size(4, 4, 4) fn curl(@builtin(global_invocation_id) id: vec3u) {
  let g = u32(u.a.x); if (any(id >= vec3u(g))) { return; }
  let c = vec3i(id);
  let dx = (V(c + vec3i(1, 0, 0)) - V(c - vec3i(1, 0, 0))) * 0.5;
  let dy = (V(c + vec3i(0, 1, 0)) - V(c - vec3i(0, 1, 0))) * 0.5;
  let dz = (V(c + vec3i(0, 0, 1)) - V(c - vec3i(0, 0, 1))) * 0.5;
  let w = vec3f(dy.z - dz.y, dz.x - dx.z, dx.y - dy.x);
  textureStore(WOUT, id, vec4f(w, length(w)));
}
`;
export const W_CONF=W_U+/*wgsl*/`
@group(0) @binding(2) var VIN: texture_3d<f32>;
@group(0) @binding(3) var VOUT: texture_storage_3d<rgba16float, write>;
@group(0) @binding(4) var WIN: texture_3d<f32>;
fn WL(q: vec3i) -> f32 { let g = i32(u.a.x); return textureLoad(WIN, clamp(q, vec3i(0), vec3i(g - 1)), 0).w; }
@compute @workgroup_size(4, 4, 4) fn conf(@builtin(global_invocation_id) id: vec3u) {
  let g = u32(u.a.x); if (any(id >= vec3u(g))) { return; }
  let c = vec3i(id); var v = textureLoad(VIN, c, 0).xyz;
  let p = vec3f(id) + 0.5;
  if (inDom(p)) {
    let eta = vec3f(WL(c + vec3i(1, 0, 0)) - WL(c - vec3i(1, 0, 0)), WL(c + vec3i(0, 1, 0)) - WL(c - vec3i(0, 1, 0)), WL(c + vec3i(0, 0, 1)) - WL(c - vec3i(0, 0, 1))) * 0.5;
    let el = length(eta);
    if (el > 1e-6) { v += u.a.z * u.f.x * cross(eta / el, textureLoad(WIN, c, 0).xyz); }
  }
  textureStore(VOUT, c, vec4f(v, 0.0));
}
`;
export const W_DIV=W_U+/*wgsl*/`
@group(0) @binding(2) var VIN: texture_3d<f32>;
@group(0) @binding(3) var DOUT: texture_storage_3d<r32float, write>;
fn V(q: vec3i) -> vec3f { let g = i32(u.a.x); let qq = clamp(q, vec3i(0), vec3i(g - 1)); if (!inDom(vec3f(qq) + 0.5)) { return vec3f(0.0); } return textureLoad(VIN, qq, 0).xyz; }
@compute @workgroup_size(4, 4, 4) fn div(@builtin(global_invocation_id) id: vec3u) {
  let g = u32(u.a.x); if (any(id >= vec3u(g))) { return; }
  let c = vec3i(id);
  let d = 0.5 * (V(c + vec3i(1, 0, 0)).x - V(c - vec3i(1, 0, 0)).x + V(c + vec3i(0, 1, 0)).y - V(c - vec3i(0, 1, 0)).y + V(c + vec3i(0, 0, 1)).z - V(c - vec3i(0, 0, 1)).z);
  textureStore(DOUT, c, vec4f(d, 0.0, 0.0, 0.0));
}
`;
export const W_JAC=W_U+/*wgsl*/`
@group(0) @binding(2) var PIN: texture_3d<f32>;
@group(0) @binding(3) var POUT: texture_storage_3d<r32float, write>;
@group(0) @binding(4) var DIN: texture_3d<f32>;
@compute @workgroup_size(4, 4, 4) fn jac(@builtin(global_invocation_id) id: vec3u) {
  let g = i32(u.a.x); if (any(vec3i(id) >= vec3i(g))) { return; }
  let c = vec3i(id); let pc = textureLoad(PIN, c, 0).r;
  if (!inDom(vec3f(c) + 0.5)) { textureStore(POUT, c, vec4f(0.0)); return; }
  var s = 0.0;
  for (var k = 0; k < 6; k++) { var o = vec3i(0); o[k / 2] = select(-1, 1, (k & 1) == 1);
    let q = clamp(c + o, vec3i(0), vec3i(g - 1));
    s += select(pc, textureLoad(PIN, q, 0).r, inDom(vec3f(q) + 0.5)); }
  textureStore(POUT, c, vec4f((s - textureLoad(DIN, c, 0).r) / 6.0, 0.0, 0.0, 0.0));
}
`;
export const W_PROJ=W_U+/*wgsl*/`
@group(0) @binding(2) var VIN: texture_3d<f32>;
@group(0) @binding(3) var VOUT: texture_storage_3d<rgba16float, write>;
@group(0) @binding(4) var PIN: texture_3d<f32>;
@compute @workgroup_size(4, 4, 4) fn proj(@builtin(global_invocation_id) id: vec3u) {
  let g = i32(u.a.x); if (any(vec3i(id) >= vec3i(g))) { return; }
  let c = vec3i(id); let p = vec3f(c) + 0.5;
  if (!inDom(p)) { textureStore(VOUT, c, vec4f(0.0)); return; }
  let pc = textureLoad(PIN, c, 0).r;
  var gp = vec3f(0.0); var v = textureLoad(VIN, c, 0).xyz;
  for (var k = 0; k < 3; k++) {
    var o = vec3i(0); o[k] = 1;
    let qp = clamp(c + o, vec3i(0), vec3i(g - 1)); let qm = clamp(c - o, vec3i(0), vec3i(g - 1));
    let ip = inDom(vec3f(qp) + 0.5); let im = inDom(vec3f(qm) + 0.5);
    gp[k] = 0.5 * (select(pc, textureLoad(PIN, qp, 0).r, ip) - select(pc, textureLoad(PIN, qm, 0).r, im));
    v[k] -= gp[k];
    if (!ip) { v[k] = min(v[k], 0.0); } if (!im) { v[k] = max(v[k], 0.0); }
  }
  textureStore(VOUT, c, vec4f(v, 0.0));
}
`;
// MacCormack-Farbtransport (Selle et al. 2008) auf feinerem Farbgitter D³
export const W_DYE=W_U+/*wgsl*/`
@group(0) @binding(1) var S0: sampler;
@group(0) @binding(2) var VEL: texture_3d<f32>;
@group(0) @binding(3) var A: texture_3d<f32>;
@group(0) @binding(4) var B: texture_3d<f32>;
@group(0) @binding(5) var OUT: texture_storage_3d<rgba16float, write>;
@group(0) @binding(6) var<uniform> SGN: vec4f;
fn uvw(id: vec3u) -> vec3f { return (vec3f(id) + 0.5) / u.a.y; }
@compute @workgroup_size(4, 4, 4) fn dstep(@builtin(global_invocation_id) id: vec3u) {
  let d = u32(u.a.y); if (any(id >= vec3u(d))) { return; }
  let q = uvw(id);
  let v = textureSampleLevel(VEL, S0, q, 0.0).xyz;
  let src = q - SGN.x * u.a.z * v / u.a.x;
  textureStore(OUT, id, textureSampleLevel(A, S0, src, 0.0));
}
@compute @workgroup_size(4, 4, 4) fn corr(@builtin(global_invocation_id) id: vec3u) {
  // A = Original, B = Rückwärts-Ergebnis, OUT ← vorwärts + ½(Original − rückwärts), begrenzt
  let d = u32(u.a.y); if (any(id >= vec3u(d))) { return; }
  let q = uvw(id);
  let v = textureSampleLevel(VEL, S0, q, 0.0).xyz;
  let src = q - u.a.z * v / u.a.x;
  let fw = textureSampleLevel(A, S0, src, 0.0);
  var r = fw + 0.5 * (textureLoad(A, id, 0) - textureLoad(B, id, 0));
  // Grenzen der 8 Nachbarn am Herkunftsort (Stabilität)
  let sp = src * u.a.y - 0.5; let i0 = vec3i(floor(sp)); var lo = vec4f(1e9); var hi = vec4f(-1e9);
  for (var k = 0; k < 8; k++) { let o = vec3i(k & 1, (k >> 1) & 1, (k >> 2) & 1); let s = textureLoad(A, clamp(i0 + o, vec3i(0), vec3i(i32(d) - 1)), 0); lo = min(lo, s); hi = max(hi, s); }
  r = clamp(r, lo, hi);
  let p = q * u.a.x;
  if (!inDom(p)) { r = vec4f(0.0); }
  if (u.f.y > 0.5 && inJet(p)) { r = vec4f(1.0, 0.0, 0.0, 0.0); }
  textureStore(OUT, id, r);
}
`;
export const TEA='vec3f(0.08, 1.6, 4.0)';
export const W_LIGHT=W_U+/*wgsl*/`
@group(0) @binding(1) var S0: sampler;
@group(0) @binding(2) var C: texture_3d<f32>;
@group(0) @binding(3) var LOUT: texture_storage_3d<rgba16float, write>;
@group(0) @binding(4) var<uniform> LP: vec4f; // Lichtrichtung, Milch-Extinktion je Zelle
@group(0) @binding(5) var<uniform> LQ: vec4f; // Tee-Faktor
@compute @workgroup_size(4, 4, 4) fn light(@builtin(global_invocation_id) id: vec3u) {
  let g = u32(u.a.x); if (any(id >= vec3u(g))) { return; }
  var p = vec3f(id) + 0.5; var tau = vec3f(0.0);
  for (var i = 0; i < 40; i++) { p += LP.xyz;
    if (any(p < vec3f(0.0)) || any(p > vec3f(f32(g)))) { break; }
    if (!inDom(p)) { continue; }
    let c = textureSampleLevel(C, S0, p / u.a.x, 0.0).r;
    tau += c * LP.w + (1.0 - c) * LQ.x * LQ.yzw; }
  textureStore(LOUT, id, vec4f(exp(-tau), 1.0));
}
`;
export const W_ADV=W_U+/*wgsl*/`
@group(0) @binding(1) var S0: sampler;
@group(0) @binding(2) var VEL: texture_3d<f32>;
@group(0) @binding(3) var<storage, read_write> TB: array<vec4f>;
@group(0) @binding(4) var<uniform> NT: vec4f;
@compute @workgroup_size(64) fn adv(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= u32(NT.x)) { return; }
  var t = TB[id.x]; if (t.w <= 0.0) { return; }
  let g = u.a.x;
  var v = textureSampleLevel(VEL, S0, t.xyz / g, 0.0).xyz;
  let m = t.xyz + 0.5 * u.a.z * v;
  v = textureSampleLevel(VEL, S0, m / g, 0.0).xyz;
  var x = t.xyz + u.a.z * v;
  if (!inDom(x)) { x = t.xyz; }
  TB[id.x] = vec4f(x, t.w);
}
`;
// ---------- Darstellung
export const W_R=/*wgsl*/`
struct R { view: mat4x4f, proj: mat4x4f, iview: mat4x4f, cam: vec4f, L: vec4f, sun: vec4f, amb: vec4f, k: vec4f, res: vec4f, tea: vec4f, mc: vec4f, gl: vec4f, gl2: vec4f };
// gl: Glas an, Wand, Boden, n_Glas   gl2: Tönung, Randhöhe (yr), -, -
// cam: xyz, mode   L: dir, sunI   sun: rgb, exposure   amb: rgb, M   k: milkExt, teaK, D, NTon   res: w, h, focal, Vt
`;
export const W_FS=/*wgsl*/`
struct FV { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> FV { var p = array<vec2f, 3>(vec2f(-1, -1), vec2f(3, -1), vec2f(-1, 3)); var o: FV; o.pos = vec4f(p[i], 0.0, 1.0); o.uv = vec2f(p[i].x * 0.5 + 0.5, 0.5 - p[i].y * 0.5); return o; }
`;
export const W_GEO=/*wgsl*/`
fn hit(ro: vec3f, rd: vec3f) -> vec2f {
  if (u.a.w > 0.5) {
    let o = ro.xz - u.b.xz; let d = rd.xz; let a = dot(d, d); let b = dot(o, d); let c = dot(o, o) - u.c.x * u.c.x;
    var t0 = -1e9; var t1 = 1e9;
    if (a > 1e-8) { let h = b * b - a * c; if (h < 0.0) { return vec2f(1.0, -1.0); } let s = sqrt(h); t0 = (-b - s) / a; t1 = (-b + s) / a; }
    else if (c > 0.0) { return vec2f(1.0, -1.0); }
    if (abs(rd.y) > 1e-8) { let ta = (u.c.y - ro.y) / rd.y; let tb = (u.c.z - ro.y) / rd.y; t0 = max(t0, min(ta, tb)); t1 = min(t1, max(ta, tb)); }
    else if (ro.y < u.c.y || ro.y > u.c.z) { return vec2f(1.0, -1.0); }
    return vec2f(t0, t1);
  }
  let oc = ro - u.b.xyz; let b = dot(oc, rd); let c = dot(oc, oc) - u.b.w * u.b.w; let h = b * b - c;
  if (h < 0.0) { return vec2f(1.0, -1.0); } let s = sqrt(h); return vec2f(-b - s, -b + s);
}
fn nrmAt(p: vec3f) -> vec3f {
  if (u.a.w > 0.5) {
    let q = p.xz - u.b.xz; let rr = length(q);
    if (abs(p.y - u.c.z) < 0.05 && rr < u.c.x - 0.05) { return vec3f(0.0, 1.0, 0.0); }
    if (abs(p.y - u.c.y) < 0.05 && rr < u.c.x - 0.05) { return vec3f(0.0, -1.0, 0.0); }
    return vec3f(q.x, 0.0, q.y) / max(rr, 1e-4);
  }
  return normalize(p - u.b.xyz);
}
`;
export const W_ENV=/*wgsl*/`
fn softRect(rd: vec3f, c: vec3f, uu: vec3f, vv: vec3f, a: f32, b: f32) -> f32 { let k = dot(rd, c); if (k <= 0.0) { return 0.0; } let q = rd / k; return smoothstep(1.0, 0.92, abs(dot(q, uu)) / a) * smoothstep(1.0, 0.92, abs(dot(q, vv)) / b); }
fn hash3(p: vec3f) -> f32 { return fract(sin(dot(p, vec3f(12.9898, 78.233, 37.719))) * 43758.5453); }
fn env(rd: vec3f) -> vec3f {
  if (u.a.w > 0.5) {
    var c = mix(vec3f(0.40, 0.30, 0.22), vec3f(1.20, 1.05, 0.86), smoothstep(-0.15, 0.6, rd.y));
    let k1 = normalize(vec3f(0.85, 0.35, -0.4)); let u1 = normalize(cross(k1, vec3f(0, 1, 0))); let v1 = cross(u1, k1);
    c += vec3f(1.0, 0.96, 0.9) * 5.0 * softRect(rd, k1, u1, v1, 0.5, 0.4);
    if (r.gl.x > 0.5) {   // Fotostudio-Lichtflächen: lange Streifen geben dem Glas seine Kanten
      let k2 = normalize(vec3f(-0.8, 0.25, 0.55)); let u2 = normalize(cross(k2, vec3f(0, 1, 0))); let v2 = cross(u2, k2);
      c += vec3f(0.95, 1.0, 1.0) * 3.2 * softRect(rd, k2, u2, v2, 0.10, 0.75);
      let k3 = normalize(vec3f(0.1, 0.3, 0.95)); let u3 = normalize(cross(k3, vec3f(0, 1, 0))); let v3 = cross(u3, k3);
      c += vec3f(1.0, 0.92, 0.8) * 1.6 * softRect(rd, k3, u3, v3, 0.9, 0.35);
    }
    return c;
  }
  var c = mix(vec3f(0.16, 0.17, 0.19), vec3f(0.85, 0.88, 0.92), smoothstep(-0.7, 0.8, rd.y));
  let az = atan2(rd.z, rd.x); let el = asin(clamp(rd.y, -1.0, 1.0));
  let gx = abs(fract(az * 3.0 / 3.14159) - 0.5); let gy = abs(fract(el * 4.0 / 3.14159) - 0.5);
  c *= 1.0 - 0.35 * smoothstep(0.47, 0.5, max(gx, gy));
  c = mix(c, c * vec3f(1.15, 0.75, 0.45), smoothstep(0.2, 0.0, abs(az - 0.6)) * smoothstep(0.3, 0.1, abs(el)) * 0.6);
  let k1 = normalize(vec3f(-0.55, 0.65, 0.52)); let u1 = normalize(cross(k1, vec3f(0, 1, 0))); let v1 = cross(u1, k1);
  c += vec3f(1.0, 0.97, 0.92) * 6.0 * softRect(rd, k1, u1, v1, 0.35, 0.22);
  return c;
}
fn scene(ro: vec3f, rd: vec3f) -> vec3f {
  if (u.a.w > 0.5 && rd.y < -1e-3) {
    let ty = u.c.y - select(1.6, r.gl.z, r.gl.x > 0.5); let t = (ty - ro.y) / rd.y;
    if (t > 0.0) { let p = ro + rd * t; let gr = sin(p.x * 0.35 + sin(p.z * 0.07) * 3.0) * 0.5 + 0.5;
      var col = mix(vec3f(0.20, 0.11, 0.055), vec3f(0.34, 0.20, 0.10), gr * 0.7 + 0.3 * hash3(floor(vec3f(p.x * 0.5, 0.0, p.z * 4.0))));
      let r = length(p.xz - u.b.xz); col *= mix(0.4, 1.0, smoothstep(u.c.x, u.c.x + 6.0, r)) * 1.6;
      return mix(env(rd), col, exp(-t * 0.004)); }
  }
  return env(rd);
}
`;
export const W_VIEW=W_FS+W_U+W_R+W_GEO+W_ENV+/*wgsl*/`
@group(0) @binding(1) var S0: sampler;
@group(0) @binding(2) var<uniform> r: R;
@group(0) @binding(3) var CT: texture_3d<f32>;
@group(0) @binding(4) var LT: texture_3d<f32>;
@group(0) @binding(5) var TRC: texture_2d<f32>;
const TEA = vec3f(1.0);
fn fres(c: f32, f0: f32) -> f32 { return f0 + (1.0 - f0) * pow(clamp(1.0 - c, 0.0, 1.0), 5.0); }
fn aces(x: vec3f) -> vec3f { return clamp(x * (vec3f(1.0) + x / 16.0) / (vec3f(1.0) + x), vec3f(0.0), vec3f(1.0)); }   // erweiterte Reinhard-Kurve, Weißpunkt 4 (Reinhard et al. 2002)

// ---- Wirt für den Glas-Baustein: Maße, Umgebung, Flüssigkeit, Sonnenglanz
fn gl_dims() -> GlasMass {
  var g: GlasMass;
  g.c = u.b.xz; g.ri = u.c.x + 0.05; g.ro = u.c.x + r.gl.y;
  g.yi = u.c.y; g.yb = u.c.y - r.gl.z; g.yt = u.c.z; g.yr = r.gl2.y;
  g.ng = r.gl.w; g.nl = 1.333; g.bev = 0.12 * g.ro; g.tint = r.gl2.x;
  g.sig = vec3f(0.09, 0.025, 0.11) / u.c.x;   // Artemisia: Absorption je Radius-Einheit, hier je Zelle
  return g;
}
fn gl_env(o: vec3f, d: vec3f) -> vec3f { return scene(o, d); }
fn gl_spec(n: vec3f, d: vec3f) -> vec3f { let H = normalize(r.L.xyz - d); return vec3f(1.0, 0.97, 0.9) * pow(max(dot(n, H), 0.0), 700.0) * r.L.w * 30.0; }
fn gl_vol(o: vec3f, d: vec3f, len: f32, T: ptr<function, vec3f>, L: ptr<function, vec3f>) {
  let stepL = r.mc.w; let ns = min(i32(len / stepL) + 1, 200); let dl = len / f32(ns);
  let milkOn = r.amb.w < 2.5;
  var Tr = *T; var Lr = *L;
  for (var k = 0; k < ns; k++) {
    let p = o + d * (f32(k) + 0.5) * dl;
    var c = 0.0; if (milkOn) { c = textureSampleLevel(CT, S0, p / u.a.x, 0.0).r; }
    let sig = c * r.k.x * vec3f(1.0) + (1.0 - c) * r.k.y * r.tea.xyz;
    if (c > 0.002) {
      let lt = textureSampleLevel(LT, S0, p / u.a.x, 0.0).rgb;
      let ms = lt + 0.5 * pow(lt, vec3f(0.3)) + 0.25 * pow(lt, vec3f(0.1));
      let S = c * r.k.x * r.mc.xyz * (r.sun.rgb * r.L.w * 0.45 * ms + r.amb.rgb * 1.2 * pow(lt, vec3f(0.25)));
      Lr += Tr * S * (1.0 - exp(-sig * dl)) / max(sig, vec3f(1e-4));
    }
    Tr *= exp(-sig * dl);
    if (max(Tr.x, max(Tr.y, Tr.z)) < 0.003) { break; }
  }
  *T = Tr; *L = Lr;
}
`+GLAS_WGSL+/*wgsl*/`
@fragment fn fs(i: FV) -> @location(0) vec4f {
  let n2 = vec2f(i.uv.x * 2.0 - 1.0, 1.0 - i.uv.y * 2.0);
  let vr = vec3f(n2.x / r.proj[0][0], n2.y / r.proj[1][1], -1.0);
  let ro = r.cam.xyz; let rd = normalize((r.iview * vec4f(vr, 0.0)).xyz);
  // VFX-Karte: Hintergrund transparent. pm = vormultiplizierte Strahldichte, al = Deckung.
  var pm = vec3f(0.0); var al = 0.0;
  if (u.a.w > 0.5 && r.gl.x > 0.5) {
    var c = gl_trace(ro, rd);
    if (gl_hit(ro, rd, 0, gl_dims()).id != 0) {
      if (r.k.w > 0.5) {   // Marker (M3) über das fertige Glasbild
        let ts = 1.0 / vec2f(textureDimensions(TRC)); var acc = vec4f(0.0);
        for (var yy = -1; yy <= 1; yy++) { for (var xx = -1; xx <= 1; xx++) { let w = select(0.5, 1.0, xx == 0) * select(0.5, 1.0, yy == 0); acc += w * textureSampleLevel(TRC, S0, i.uv + vec2f(f32(xx), f32(yy)) * ts * 0.75, 0.0); } }
        acc /= 4.0; if (acc.a > 1e-4) { c = mix(c, acc.rgb / acc.a, 1.0 - exp(-acc.a)); }
      }
      pm = c; al = 1.0;
    }
  } else {
    let h = hit(ro, rd);
    if (h.y > max(h.x, 0.0)) {
      let t0 = max(h.x, 0.0); let pin = ro + rd * t0; let n = nrmAt(pin);
      var r1 = refract(rd, n, 0.75); if (dot(r1, r1) < 0.5) { r1 = rd; }
      let h2 = hit(pin + r1 * 0.01, r1); let len = max(h2.y, 0.0);
      let stepL = r.mc.w; let ns = min(i32(len / stepL) + 1, 200); let dl = len / f32(ns);
      var Tr = vec3f(1.0); var Lr = vec3f(0.0);
      let milkOn = r.amb.w < 2.5;
      for (var k = 0; k < ns; k++) {
        let p = pin + r1 * (f32(k) + 0.5) * dl;
        var c = 0.0; if (milkOn) { c = textureSampleLevel(CT, S0, p / u.a.x, 0.0).r; }
        let sig = c * r.k.x * vec3f(1.0) + (1.0 - c) * r.k.y * r.tea.xyz;
        if (c > 0.002) {
          let lt = textureSampleLevel(LT, S0, p / u.a.x, 0.0).rgb;
          let ms = lt + 0.5 * pow(lt, vec3f(0.3)) + 0.25 * pow(lt, vec3f(0.1));
          let S = c * r.k.x * r.mc.xyz * (r.sun.rgb * r.L.w * 0.45 * ms + r.amb.rgb * 1.2 * pow(lt, vec3f(0.25)));
          Lr += Tr * S * (1.0 - exp(-sig * dl)) / max(sig, vec3f(1e-4));
        }
        Tr *= exp(-sig * dl);
        if (max(Tr.x, max(Tr.y, Tr.z)) < 0.003) { break; }
      }
      let pe = pin + r1 * len; let ne = nrmAt(pe);
      var r2 = refract(r1, -ne, 1.333); if (dot(r2, r2) < 0.5) { r2 = reflect(r1, -ne); }
      var c = Lr + Tr * scene(pe + r2 * 0.05, r2);
      // Marker (M3) über den Tee legen
      if (r.k.w > 0.5) {
        let ts = 1.0 / vec2f(textureDimensions(TRC)); var acc = vec4f(0.0);
        for (var yy = -1; yy <= 1; yy++) { for (var xx = -1; xx <= 1; xx++) { let w = select(0.5, 1.0, xx == 0) * select(0.5, 1.0, yy == 0); acc += w * textureSampleLevel(TRC, S0, i.uv + vec2f(f32(xx), f32(yy)) * ts * 0.75, 0.0); } }
        acc /= 4.0; if (acc.a > 1e-4) { c = mix(c, acc.rgb / acc.a, 1.0 - exp(-acc.a)); }
      }
      let F = fres(clamp(dot(-rd, n), 0.0, 1.0), 0.02);
      let H = normalize(r.L.xyz - rd);
      pm = mix(c, scene(pin + n * 0.1, reflect(rd, n)), F) + pow(max(dot(n, H), 0.0), 900.0) * r.L.w * 40.0 * F; al = 1.0;
    }
    // Glaswand (Tasse), dünn: nur Fresnel-Reflex vorn; als dünne Schicht über dem Hintergrund (vormultipliziert)
    if (u.a.w > 0.5) {
      let o = ro.xz - u.b.xz; let d = rd.xz; let a = dot(d, d); let b = dot(o, d); let Ro = u.c.x + 1.6; let cc = dot(o, o) - Ro * Ro; let hh = b * b - a * cc;
      if (hh > 0.0 && a > 1e-8) { let tg = (-b - sqrt(hh)) / a; let pg = ro + rd * tg; if (tg > 0.0 && pg.y > u.c.y - 1.6 && pg.y < r.gl2.y) {
        let ng = normalize(vec3f(pg.x - u.b.x, 0.0, pg.z - u.b.z)); let F = fres(abs(dot(rd, ng)), 0.04);
        pm = pm * (1.0 - F) * 0.97 + env(reflect(rd, ng)) * F; al = al * (1.0 - F) * 0.97 + F; } }
    }
  }
  if (al <= 0.0) { return vec4f(0.0); }
  // Anzeigewerte (ACES + Gamma wie im Labor, ohne Vignette: das Bild liegt auf der Karte)
  let o = pow(aces(pm / al * r.sun.w), vec3f(1.0 / 2.2));
  return vec4f(o * al, al);
}
`;
export const W_TRC=W_U+W_R+W_GEO+/*wgsl*/`
@group(0) @binding(1) var S0: sampler;
@group(0) @binding(2) var<uniform> r: R;
@group(0) @binding(3) var<storage, read> TB: array<vec4f>;
@group(0) @binding(4) var LT: texture_3d<f32>;
const TEA = vec3f(1.0);
struct VO { @builtin(position) pos: vec4f, @location(0) @interpolate(flat) c: vec4f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> VO {
  var o: VO; o.pos = vec4f(2.0, 2.0, 2.0, 1.0); o.c = vec4f(0.0);
  let t = TB[i]; if (t.w <= 0.0) { return o; }
  let vp = (r.view * vec4f(t.xyz, 1.0)).xyz; let cl = r.proj * vec4f(vp, 1.0);
  if (vp.z > -0.5) { return o; }
  let ro = r.cam.xyz; let dv = t.xyz - ro; let dist = length(dv); let rd = dv / dist;
  let h = hit(ro, rd); let tea = max(dist - max(h.x, 0.0), 0.0);
  let Tf = exp(-tea * r.k.y * r.tea.xyz);
  let lt = textureSampleLevel(LT, S0, t.xyz / u.a.x, 0.0).rgb;
  // Mehrfachstreuung: dichte Milch bleibt hell (Oktaven), vorderste Marker zählen am meisten
  let ms = lt + 0.5 * pow(lt, vec3f(0.3)) + 0.3 * pow(lt, vec3f(0.08)) + 0.12;
  let lit = r.mc.xyz * (r.sun.rgb * r.L.w * 0.45 * ms + r.amb.rgb * 1.2 * (0.35 + 0.65 * pow(lt, vec3f(0.25)))) * Tf;
  let fz = pow(clamp((max(h.x, 0.0) + 1.5) / dist, 0.0, 1.0), 8.0);
  let dp = -vp.z; let w = r.res.w * r.k.x * r.res.z * r.res.z / (dp * dp);
  o.pos = cl; o.c = vec4f(lit * w * fz, w * fz); return o;
}
@fragment fn fs(i: VO) -> @location(0) vec4f { return i.c; }
`;
