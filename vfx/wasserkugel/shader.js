// Wasserkugel-Labor (eigener Code des Auftraggebers, MLS-MPM nach Hu et al. 2018 und dem Vorbild matsuoka-601/Splash und WaterBall, MIT, siehe LICENSE).
// ERZEUGT von bauen.mjs aus planet-3d-labor/wasserkugel-labor/index.html – Zeilen unverändert, Änderungen dort als Ersetzungen.
export const W_COMMON=/*wgsl*/`
struct P { x: vec3f, k: u32, v: vec3f, b: u32, d: vec4f, C: mat3x3f };
struct Prm { g0: vec4f, g1: vec4f, g2: vec4f, g3: vec4f, g4: vec4f, mo: vec4f, mv: vec4f, g5: vec4f, b0: vec4f, b1: vec4f, cen: vec4f, g6: vec4f, g7: vec4f, g8: vec4f, g9: vec4f, g10: vec4f, g11: vec4f };
const FP: f32 = 100000.0;
fn enc(f: f32) -> i32 { return i32(round(clamp(f, -20000.0, 20000.0) * FP)); }
fn dec(i: i32) -> f32 { return f32(i) / FP; }
fn wts(fx: vec3f) -> array<vec3f,3> { return array<vec3f,3>(0.5*(0.5-fx)*(0.5-fx), 0.75-fx*fx, 0.5*(0.5+fx)*(0.5+fx)); }
`;
export const W_PLAN=/*wgsl*/`
fn plSig(s: vec4f, os: f32) -> vec3f { let n = s.r; let rock = clamp(s.g / 8.0, 0.0, n); let gas = clamp(s.b, 0.0, n); let oc = max(n - rock - gas, 0.0);
  return rock * vec3f(3.0) + oc * vec3f(0.55, 0.22, 0.12) * os + gas * vec3f(0.02, 0.045, 0.10) * os; }
fn glow(t: f32) -> vec3f { return RU.ex6.w * (vec3f(1.0, 0.30, 0.05) * smoothstep(0.35, 0.9, t) * 1.0 + vec3f(0.2, 0.45, 0.3) * smoothstep(0.9, 1.8, t) * 2.0 + vec3f(0.3, 0.35, 0.5) * smoothstep(1.6, 2.6, t) * 2.6); }
`;
export const W_SIM=W_COMMON+/*wgsl*/`
@group(0) @binding(0) var<uniform> U: Prm;
@group(0) @binding(1) var<storage, read_write> PS: array<P>;
@group(0) @binding(2) var<storage, read_write> GR: array<atomic<i32>>;
@group(0) @binding(3) var<storage, read_write> ST: array<atomic<i32>>;
fn GS() -> i32 { return i32(U.g0.x); }
fn NP() -> u32 { return u32(U.g0.y); }
fn cb(c: vec3i) -> i32 { let g = GS(); return ((c.x * g + c.y) * g + c.z) * 8; }
fn scatOf(p: P) -> f32 { let k = p.k; var s = p.d.x; if (k >= 2u && k != 6u) { s = 8.0; } return s; }

var<workgroup> sA: array<vec4f, 256>;
var<workgroup> sB: array<vec4f, 256>;
@compute @workgroup_size(256) fn reduce(@builtin(global_invocation_id) gid: vec3u, @builtin(local_invocation_index) li: u32) {
  var a = vec4f(0.0); var b = vec4f(0.0);
  if (gid.x < NP()) { let p = PS[gid.x]; let m = p.d.w; let r = (p.x - U.cen.xyz) * m;
    if (p.b == 0u) { a = vec4f(r, m); } else { b = vec4f(r, m); } }
  sA[li] = a; sB[li] = b; workgroupBarrier();
  for (var s = 128u; s > 0u; s = s >> 1u) { if (li < s) { sA[li] += sA[li + s]; sB[li] += sB[li + s]; } workgroupBarrier(); }
  if (li == 0u) {
    let x = sA[0] * 16.0; let y = sB[0] * 16.0;
    if (x.w > 0.0) { atomicAdd(&ST[0], i32(round(x.x))); atomicAdd(&ST[1], i32(round(x.y))); atomicAdd(&ST[2], i32(round(x.z))); atomicAdd(&ST[3], i32(round(x.w))); }
    if (y.w > 0.0) { atomicAdd(&ST[4], i32(round(y.x))); atomicAdd(&ST[5], i32(round(y.y))); atomicAdd(&ST[6], i32(round(y.z))); atomicAdd(&ST[7], i32(round(y.w))); }
  }
}

@compute @workgroup_size(64) fn p2g1(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= NP()) { return; }
  let p = PS[id.x];
  let ci = floor(p.x); let fx = p.x - (ci + 0.5); let w = wts(fx);
  let m = p.d.w; let oil = select(0.0, 1.0, p.k == 1u); let sc = scatOf(p); var ab = select(0.0, p.d.y, p.k == 0u); if (p.k == 6u) { ab = 1.0; }
  let full = U.g2.w > 0.5;
  for (var gx = 0; gx < 3; gx++) { for (var gy = 0; gy < 3; gy++) { for (var gz = 0; gz < 3; gz++) {
    let wt = w[gx].x * w[gy].y * w[gz].z;
    let c = vec3i(ci) + vec3i(gx - 1, gy - 1, gz - 1);
    let d = vec3f(c) + 0.5 - p.x;
    let mv = wt * m * (p.v + p.C * d);
    let b = cb(c);
    atomicAdd(&GR[b], enc(mv.x)); atomicAdd(&GR[b + 1], enc(mv.y)); atomicAdd(&GR[b + 2], enc(mv.z));
    atomicAdd(&GR[b + 3], enc(wt * m)); atomicAdd(&GR[b + 4], enc(wt));
    if (u32(U.g2.z) == 2u) { atomicAdd(&GR[b + 5], enc(wt * p.d.z)); } else if (oil > 0.0) { atomicAdd(&GR[b + 5], enc(wt)); }
    if (full) { if (sc > 0.0) { atomicAdd(&GR[b + 6], enc(wt * sc)); } if (ab > 0.0) { atomicAdd(&GR[b + 7], enc(wt * ab)); } }
  } } }
}

@compute @workgroup_size(64) fn p2g2(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= NP()) { return; }
  let p = PS[id.x];
  let ci = floor(p.x); let fx = p.x - (ci + 0.5); let w = wts(fx);
  var n = 0.0;
  for (var gx = 0; gx < 3; gx++) { for (var gy = 0; gy < 3; gy++) { for (var gz = 0; gz < 3; gz++) {
    let wt = w[gx].x * w[gy].y * w[gz].z;
    let c = vec3i(ci) + vec3i(gx - 1, gy - 1, gz - 1);
    n += dec(atomicLoad(&GR[cb(c) + 4])) * wt;
  } } }
  let rho0 = U.g1.x; let k = U.g0.w;
  let nn = max(n, 0.25 * rho0);
  let V = 1.0 / nn;
  var pr = k * (nn / rho0 - 1.0);
  let cohOk = select(0.0, 1.0, n > 0.7 * rho0);
  pr = max(pr, -U.g1.y * k * cohOk);
  var mu = U.g1.z; if (p.k == 1u) { mu = U.g1.w; } if (p.k >= 2u && p.k != 6u) { mu = U.g3.z; }
  let S = mat3x3f(-pr, 0.0, 0.0, 0.0, -pr, 0.0, 0.0, 0.0, -pr) + mu * (p.C + transpose(p.C));
  let t0 = -V * 4.0 * U.g0.z * S;
  for (var gx = 0; gx < 3; gx++) { for (var gy = 0; gy < 3; gy++) { for (var gz = 0; gz < 3; gz++) {
    let wt = w[gx].x * w[gy].y * w[gz].z;
    let c = vec3i(ci) + vec3i(gx - 1, gy - 1, gz - 1);
    let d = vec3f(c) + 0.5 - p.x;
    let f = wt * (t0 * d);
    let b = cb(c);
    atomicAdd(&GR[b], enc(f.x)); atomicAdd(&GR[b + 1], enc(f.y)); atomicAdd(&GR[b + 2], enc(f.z));
  } } }
}

fn bodyG(pos: vec3f, i: u32) -> vec3f {
  let o = i * 4u;
  let m = f32(atomicLoad(&ST[o + 3u])) / 16.0;
  if (m <= 0.0) { return vec3f(0.0); }
  let c = U.cen.xyz + vec3f(f32(atomicLoad(&ST[o])), f32(atomicLoad(&ST[o + 1u])), f32(atomicLoad(&ST[o + 2u]))) / 16.0 / m;
  let R = select(U.b0.x, U.b1.x, i == 1u);
  let d = pos - c; let r = max(length(d), R);
  return -U.g5.x * m * d / (r * r * r);
}

fn cupSD(p: vec3f) -> f32 {
  let cupR = U.g4.x; let y0 = U.g4.y; let top = y0 + U.g4.z; let wl = U.g4.w;
  let r = length(p.xz - U.cen.xz);
  let shell = max(abs(r - (cupR + 0.5 * wl)) - 0.5 * wl, abs(p.y - 0.5 * (top + y0 - wl)) - 0.5 * (top - y0 + wl));
  let disk = max(r - (cupR + wl), abs(p.y - (y0 - 0.5 * wl)) - 0.5 * wl);
  return min(shell, disk);
}
fn cupN(p: vec3f) -> vec3f {
  let e = 0.25;
  return normalize(vec3f(cupSD(p + vec3f(e, 0, 0)) - cupSD(p - vec3f(e, 0, 0)), cupSD(p + vec3f(0, e, 0)) - cupSD(p - vec3f(0, e, 0)), cupSD(p + vec3f(0, 0, e)) - cupSD(p - vec3f(0, 0, e))) + vec3f(0.0, 1e-5, 0.0));
}
@compute @workgroup_size(64) fn grid(@builtin(global_invocation_id) id: vec3u) {
  let g = GS(); let gc = g * g * g;
  if (i32(id.x) >= gc) { return; }
  let b = i32(id.x) * 8;
  let m = dec(atomicLoad(&GR[b + 3]));
  if (m <= 1e-6) { return; }
  var v = vec3f(dec(atomicLoad(&GR[b])), dec(atomicLoad(&GR[b + 1])), dec(atomicLoad(&GR[b + 2]))) / m;
  let iz = i32(id.x) % g; let iy = (i32(id.x) / g) % g; let ix = i32(id.x) / (g * g);
  let pos = vec3f(f32(ix), f32(iy), f32(iz)) + 0.5;
  let dt = U.g0.z; let mode = u32(U.g2.z);
  if (mode == 0u) { v += dt * U.g3.y * (U.cen.xyz - pos); }
  if (mode == 1u) { v.y -= dt * U.g3.x; }
  if (mode == 2u) { v += dt * (bodyG(pos, 0u) + bodyG(pos, 1u)); }
  // Maus: Stab entlang des Blickstrahls
  if (U.mv.w > 0.5) {
    let ro = U.mo.xyz; let rd = U.g6.xyz;
    let q = pos - ro; let t = dot(q, rd); let dd = length(q - rd * t);
    let r = U.mo.w;
    if (dd < r && t > 0.0) { let f = 1.0 - dd / r; v = mix(v, U.mv.xyz, 0.35 * f * f); }
  }
  // Löffel (Tasse)
  if (mode == 1u && U.g3.w > 0.5) {
    let rp = vec2f(U.g7.x, U.g7.y); let dq = pos.xz - rp;
    let rr = length(dq);
    if (rr < 2.2 && pos.y > U.g4.y + 2.0) { let f = clamp(2.2 - rr, 0.0, 1.0); let vr = vec3f(U.g7.z, v.y, U.g7.w); v = mix(v, vr, f); }
  }
  // Tasse (Signed Distance: Glaswand + Boden)
  if (mode == 1u) {
    let d = cupSD(pos);
    if (d < 0.0) { v = vec3f(0.0); }
    else if (d < 1.5) { let n = cupN(pos); let vn = dot(v, n); if (vn < 0.0) { v -= vn * n; v *= 0.985; } }
  }
  // Kasten
  let lo = 2.0; let hi = f32(g) - 3.0;
  if (pos.x < lo) { v.x = max(v.x, 0.0); } if (pos.x > hi) { v.x = min(v.x, 0.0); }
  if (pos.y < lo) { v.y = max(v.y, 0.0); v.x *= 0.9; v.z *= 0.9; } if (pos.y > hi) { v.y = min(v.y, 0.0); }
  if (pos.z < lo) { v.z = max(v.z, 0.0); } if (pos.z > hi) { v.z = min(v.z, 0.0); }
  atomicStore(&GR[b], enc(v.x)); atomicStore(&GR[b + 1], enc(v.y)); atomicStore(&GR[b + 2], enc(v.z));
}


// ---- Wirbel-Verstärkung (Vorticity Confinement, Fedkiw/Stam/Jensen 2001)
@group(0) @binding(4) var<storage, read_write> VB: array<vec4f>;
fn gv(c: vec3i) -> vec3f { let g = GS(); let q = clamp(c, vec3i(0), vec3i(g - 1)); let b = cb(q); if (atomicLoad(&GR[b + 3]) <= 0) { return vec3f(0.0); }
  return vec3f(dec(atomicLoad(&GR[b])), dec(atomicLoad(&GR[b + 1])), dec(atomicLoad(&GR[b + 2]))); }
fn cid(i: u32) -> vec3i { let g = GS(); let ii = i32(i); return vec3i(ii / (g * g), (ii / g) % g, ii % g); }
@compute @workgroup_size(64) fn vort(@builtin(global_invocation_id) id: vec3u) {
  let g = GS(); if (i32(id.x) >= g * g * g) { return; }
  let c = cid(id.x);
  let dx = (gv(c + vec3i(1, 0, 0)) - gv(c - vec3i(1, 0, 0))) * 0.5;
  let dy = (gv(c + vec3i(0, 1, 0)) - gv(c - vec3i(0, 1, 0))) * 0.5;
  let dz = (gv(c + vec3i(0, 0, 1)) - gv(c - vec3i(0, 0, 1))) * 0.5;
  let w = vec3f(dy.z - dz.y, dz.x - dx.z, dx.y - dy.x);
  VB[id.x] = vec4f(w, length(w));
}
fn hh(p: vec3f) -> f32 { return fract(sin(dot(p, vec3f(127.1, 311.7, 74.7))) * 43758.5453); }
fn vn3(p: vec3f) -> f32 { let i = floor(p); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hh(i), hh(i + vec3f(1, 0, 0)), u.x), mix(hh(i + vec3f(0, 1, 0)), hh(i + vec3f(1, 1, 0)), u.x), u.y),
             mix(mix(hh(i + vec3f(0, 0, 1)), hh(i + vec3f(1, 0, 1)), u.x), mix(hh(i + vec3f(0, 1, 1)), hh(i + vec3f(1, 1, 1)), u.x), u.y), u.z); }
fn pot(p: vec3f) -> vec3f { return vec3f(vn3(p), vn3(p + vec3f(31.4, 7.1, 3.3)), vn3(p + vec3f(-5.2, 17.9, 11.1))); }
fn curlN(p: vec3f) -> vec3f { let e = 0.2;
  let dx = (pot(p + vec3f(e, 0, 0)) - pot(p - vec3f(e, 0, 0))) / (2.0 * e);
  let dy = (pot(p + vec3f(0, e, 0)) - pot(p - vec3f(0, e, 0))) / (2.0 * e);
  let dz = (pot(p + vec3f(0, 0, e)) - pot(p - vec3f(0, 0, e))) / (2.0 * e);
  return vec3f(dy.z - dz.y, dz.x - dx.z, dx.y - dy.x); }
fn wl(c: vec3i) -> f32 { let g = GS(); let q = clamp(c, vec3i(0), vec3i(g - 1)); return VB[(q.x * g + q.y) * g + q.z].w; }
@compute @workgroup_size(64) fn conf(@builtin(global_invocation_id) id: vec3u) {
  let g = GS(); if (i32(id.x) >= g * g * g) { return; }
  let b = i32(id.x) * 8; if (atomicLoad(&GR[b + 3]) <= 0) { return; }
  let c = cid(id.x); let pos = vec3f(c) + 0.5;
  if (u32(U.g2.z) == 1u) { if (cupSD(pos) < 1.5) { return; } }
  // nur im Inneren (kein Energieeintrag an der freien Oberfläche → keine Gischt)
  let n0 = dec(atomicLoad(&GR[b + 4]));
  if (n0 < 0.85 * U.g1.x) { return; }
  for (var k = 0; k < 6; k++) { var o = vec3i(0); o[k / 2] = select(-2, 2, (k & 1) == 1);
    let q = clamp(c + o, vec3i(0), vec3i(g - 1)); if (dec(atomicLoad(&GR[cb(q) + 4])) < 0.5 * U.g1.x) { return; } }
  let eta = vec3f(wl(c + vec3i(1, 0, 0)) - wl(c - vec3i(1, 0, 0)), wl(c + vec3i(0, 1, 0)) - wl(c - vec3i(0, 1, 0)), wl(c + vec3i(0, 0, 1)) - wl(c - vec3i(0, 0, 1))) * 0.5;
  let el = length(eta); if (el < 1e-5) { return; }
  let N = eta / el; let w = VB[id.x].xyz;
  var f = U.g10.x * cross(N, w);
  // Untergitter-Turbulenz (Kim et al. 2008, Wavelet Turbulence – hier als Curl-Noise): Energie ∝ |ω|
  if (U.g10.z > 0.0) { f += U.g10.z * min(length(w), 1.5) * curlN(pos * 0.15 + vec3f(0.0, U.g10.w * 0.03, 0.0)); }
  atomicAdd(&GR[b], enc(f.x * U.g0.z)); atomicAdd(&GR[b + 1], enc(f.y * U.g0.z)); atomicAdd(&GR[b + 2], enc(f.z * U.g0.z));
}

@compute @workgroup_size(64) fn inject(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= NP() || U.g8.w < 0.5) { return; }
  var p = PS[id.x];
  if (p.k != 0u) { return; }
  let q = p.x.xz - U.g8.xy;
  if (dot(q, q) < U.g8.z * U.g8.z && p.x.y < U.g9.x && p.x.y > U.g9.y) {
    p.d.x = 1.0; p.d.y = 0.0; p.d.w = U.g9.w;
    p.v = vec3f(p.v.x * 0.3, -U.g9.z, p.v.z * 0.3); p.C = mat3x3f(vec3f(0.0), vec3f(0.0), vec3f(0.0));
    PS[id.x] = p;
  }
}

@compute @workgroup_size(64) fn g2p(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= NP()) { return; }
  var p = PS[id.x];
  let ci = floor(p.x); let fx = p.x - (ci + 0.5); let w = wts(fx);
  var v = vec3f(0.0); var B = mat3x3f(vec3f(0.0), vec3f(0.0), vec3f(0.0));
  var gphi = vec3f(0.0); var sm = 0.0; var sa = 0.0; var sn = 0.0;
  for (var gx = 0; gx < 3; gx++) { for (var gy = 0; gy < 3; gy++) { for (var gz = 0; gz < 3; gz++) {
    let wt = w[gx].x * w[gy].y * w[gz].z;
    let c = vec3i(ci) + vec3i(gx - 1, gy - 1, gz - 1);
    let d = vec3f(c) + 0.5 - p.x;
    let b = cb(c);
    let gv = vec3f(dec(atomicLoad(&GR[b])), dec(atomicLoad(&GR[b + 1])), dec(atomicLoad(&GR[b + 2])));
    let wv = wt * gv;
    v += wv; B += mat3x3f(wv * d.x, wv * d.y, wv * d.z);
    let n = dec(atomicLoad(&GR[b + 4]));
    if (n > 1e-4) { gphi += 4.0 * wt * (dec(atomicLoad(&GR[b + 5])) / n) * d; }
    sm += wt * dec(atomicLoad(&GR[b + 6])); sa += wt * dec(atomicLoad(&GR[b + 7])); sn += wt * n;
  } } }
  let dt = U.g0.z;
  p.v = v; p.C = B * 4.0;
  // Entmischung (Öl/Wasser): Drift entlang des Ölanteil-Gradienten
  let dm = U.g2.x;
  if (dm > 0.0 && p.k <= 1u) {
    let s = select(-1.0, 1.0, p.k == 1u);
    let gl = length(gphi);
    if (gl > 1e-4) { p.x += s * dm * dt * gphi / max(gl, 1.0) * min(gl * 4.0, 1.0); }
  }
  // Farbstoff-Diffusion (Milch/Tee) zum Gitter-Mittel
  if (p.k == 0u && sn > 1e-3 && U.g2.w > 0.5) {
    let Sx = p.C + transpose(p.C); let sn2 = sqrt(0.5 * (dot(Sx[0], Sx[0]) + dot(Sx[1], Sx[1]) + dot(Sx[2], Sx[2])));
    let r = clamp((U.g2.y + U.g10.y * sn2) * dt, 0.0, 1.0);
    p.d.x = mix(p.d.x, clamp(sm / sn, 0.0, 1.0), r);
    p.d.y = mix(p.d.y, clamp(sa / sn, 0.0, 1.0), r);
  }
  // Stoßerwärmung (Kosmos)
  if (U.g5.y > 0.0) {
    let dv = p.C[0][0] + p.C[1][1] + p.C[2][2];
    let E = p.C + transpose(p.C);
    let sh = dot(E[0], E[0]) + dot(E[1], E[1]) + dot(E[2], E[2]);
    p.d.z += dt * U.g5.y * (max(-dv, 0.0) + 0.25 * sh);
    p.d.z -= dt * U.g5.z * max(p.d.z - 0.15, 0.0);
  }
  p.x += v * dt;
  // Tasse: aus dem Glas herausprojizieren
  if (u32(U.g2.z) == 1u) {
    let d = cupSD(p.x);
    if (d < 0.08) { let n = cupN(p.x); p.x += n * (0.08 - d); let vn = dot(p.v, n); if (vn < 0.0) { p.v -= vn * n; } }
  }
  let g = f32(GS());
  p.x = clamp(p.x, vec3f(1.0), vec3f(g - 2.0));
  // Wandvorhersage (WaterBall)
  let xn = p.x + p.v * dt * 3.0; let wmin = vec3f(3.0); let wmax = vec3f(g - 4.0);
  p.v += select(vec3f(0.0), wmin - xn, xn < wmin) + select(vec3f(0.0), wmax - xn, xn > wmax);
  PS[id.x] = p;
}
`;
export const W_CAST=W_COMMON+/*wgsl*/`
@group(0) @binding(0) var<uniform> U: Prm;
@group(0) @binding(1) var<storage, read> GR: array<i32>;
@group(0) @binding(2) var VOL: texture_storage_3d<rgba16float, write>;
@group(0) @binding(3) var VEL: texture_storage_3d<rgba16float, write>;
@compute @workgroup_size(4, 4, 4) fn castv(@builtin(global_invocation_id) id: vec3u) {
  let g = u32(U.g0.x); if (any(id >= vec3u(g))) { return; }
  let b = ((id.x * g + id.y) * g + id.z) * 8u;
  let r0 = U.g1.x;
  textureStore(VOL, id, vec4f(dec(GR[b + 4u]), dec(GR[b + 6u]), dec(GR[b + 7u]), dec(GR[b + 5u])) / r0);
  let nf = min(dec(GR[b + 4u]) / r0, 1.5);
  textureStore(VEL, id, vec4f(vec3f(dec(GR[b]), dec(GR[b + 1u]), dec(GR[b + 2u])) * nf, nf));
}
`;
export const W_ADV=W_COMMON+/*wgsl*/`
@group(0) @binding(0) var<uniform> U: Prm;
@group(0) @binding(1) var<storage, read_write> TB: array<vec4f>;
@group(0) @binding(2) var VELT: texture_3d<f32>;
@group(0) @binding(3) var SM: sampler;
`+W_SIM.slice(W_SIM.indexOf('fn cupSD'),W_SIM.indexOf('@compute @workgroup_size(64) fn grid('))+W_SIM.slice(W_SIM.indexOf('fn hh('),W_SIM.indexOf('fn wl('))+/*wgsl*/`
fn velAt(x: vec3f) -> vec4f { return textureSampleLevel(VELT, SM, x / U.g0.x, 0.0); }
@compute @workgroup_size(64) fn adv(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= u32(U.g11.x)) { return; }
  var t = TB[id.x]; if (t.w <= 0.0) { return; }
  let dt = U.g11.y; if (dt <= 0.0) { return; }
  let s0 = velAt(t.xyz);
  var v = s0.xyz / max(s0.w, 1e-3);
  let thr = select(0.3, 0.04, u32(U.g2.z) == 2u);
  if (s0.w < thr) { v = vec3f(0.0, select(0.0, -3.5, u32(U.g2.z) == 1u), 0.0); }
  // Mittelpunktregel (RK2) durch das Gitterfeld
  let s1 = velAt(t.xyz + 0.5 * dt * v);
  if (s1.w >= thr) { v = s1.xyz / max(s1.w, 1e-3); }
  if (U.g11.z > 0.0 && s0.w >= 0.3) { v += U.g11.z * min(length(v), 1.0) * curlN(t.xyz * 0.6 + vec3f(0.0, U.g10.w * 0.04, 0.0)); }
  t = vec4f(t.xyz + v * dt, t.w);
  if (u32(U.g2.z) == 1u) { let d = cupSD(t.xyz); if (d < 0.1) { t = vec4f(t.xyz + cupN(t.xyz) * (0.1 - d), t.w); } }
  let g = U.g0.x;
  t = vec4f(clamp(t.xyz, vec3f(1.0), vec3f(g - 2.0)), t.w);
  TB[id.x] = t;
}
`;
export const W_R=/*wgsl*/`
struct R { view: mat4x4f, proj: mat4x4f, invView: mat4x4f, invProj: mat4x4f,
  cam: vec4f, L: vec4f, sunC: vec4f, amb: vec4f, sig: vec4f, wab: vec4f, res: vec4f, prt: vec4f, cup: vec4f, cen: vec4f, ex: vec4f, ex2: vec4f, ex3: vec4f, ex4: vec4f, ex5: vec4f, ex6: vec4f };
`;
export const W_SHADE=W_COMMON+W_R+/*wgsl*/`
@group(0) @binding(0) var<uniform> RU: R;
@group(0) @binding(1) var<storage, read> PS: array<P>;
@group(0) @binding(2) var VOLT: texture_3d<f32>;
@group(0) @binding(3) var SM: sampler;
@group(0) @binding(4) var<storage, read_write> SH: array<vec2u>;
fn sigT(s: vec4f) -> vec3f {
  return s.g * RU.sig.x * vec3f(1.0) + s.b * RU.sig.y * vec3f(0.08, 1.6, 4.0) + s.a * RU.sig.z * vec3f(0.04, 0.10, 0.45) + s.r * RU.wab.xyz * RU.wab.w;
}
fn vol(p: vec3f) -> vec4f { return textureSampleLevel(VOLT, SM, p / RU.cam.w, 0.0); }
fn march(p0: vec3f, dir: vec3f, n: i32, h: f32) -> vec3f {
  var tau = vec3f(0.0); var p = p0 + dir * (0.6 * h); let g = RU.cam.w;
  for (var i = 0; i < n; i++) {
    if (any(p < vec3f(1.0)) || any(p > vec3f(g - 1.0))) { break; }
    tau += sigT(vol(p)) * h;
    if (min(tau.x, min(tau.y, tau.z)) > 9.0) { break; }
    p += dir * h;
  }
  return tau;
}
fn hg(c: f32, g: f32) -> f32 { let g2 = g * g; return (1.0 - g2) / (12.566 * pow(1.0 + g2 - 2.0 * g * c, 1.5)); }
fn bb(t: f32) -> vec3f {
  let x = clamp((t - 0.35) / 2.0, 0.0, 1.0);
  return vec3f(1.0, 0.32, 0.06) * smoothstep(0.0, 0.25, x) * 1.0 + vec3f(0.0, 0.5, 0.35) * smoothstep(0.3, 1.0, x) * 2.0 + vec3f(0.2, 0.25, 0.4) * smoothstep(0.7, 1.0, x) * 2.6;
}
@compute @workgroup_size(64) fn shade(@builtin(global_invocation_id) id: vec3u) {
  let N = u32(RU.prt.z);
  if (id.x >= N) { return; }
  let p = PS[id.x];
  let mode = u32(RU.sunC.w);
  var amp = 0.0; var alb = vec3f(0.0); var em = vec3f(0.0); var gph = 0.55;
  let V = 1.0 / RU.amb.w;
  if (p.k == 0u) {
    amp = p.d.x * RU.sig.x * V * select(1.0, 0.0, p.d.x >= 0.5 && mode != 2u); alb = vec3f(0.97, 0.95, 0.90);
    if (mode == 2u) { amp = RU.sig.w * 0.05 * V; alb = vec3f(0.06, 0.20, 0.42); gph = 0.3; }
  } else if (p.k == 1u) {
    let e = 0.9; let gx = vol(p.x + vec3f(e, 0, 0)).a - vol(p.x - vec3f(e, 0, 0)).a;
    let gy = vol(p.x + vec3f(0, e, 0)).a - vol(p.x - vec3f(0, e, 0)).a; let gz = vol(p.x + vec3f(0, 0, e)).a - vol(p.x - vec3f(0, 0, e)).a;
    amp = RU.ex2.x * min(length(vec3f(gx, gy, gz)), 1.0) * V; alb = vec3f(1.0, 0.86, 0.45); gph = 0.7;
  } else {
    amp = RU.sig.x * 8.0 * V; gph = 0.1;
    if (p.k == 2u) { alb = vec3f(0.42, 0.20, 0.11); }
    if (p.k == 3u) { alb = vec3f(0.36, 0.34, 0.33); }
    if (p.k == 4u) { alb = vec3f(0.30, 0.31, 0.21); }
    if (p.k == 5u) { alb = vec3f(0.46, 0.45, 0.44); }
    em = bb(p.d.z);
    if (p.k == 6u) { amp = RU.sig.x * 0.06 * V; alb = vec3f(0.35, 0.6, 1.0); gph = 0.6; em = bb(p.d.z) * 0.6; }
  }
  if (amp < 1e-5) { SH[id.x] = vec2u(0u); return; }
  let L = RU.L.xyz; let n = i32(RU.ex.w); let h = RU.ex2.y;
  let tl = march(p.x, L, n, h);
  let vd = normalize(RU.cam.xyz - p.x);
  let tv = march(p.x, vd, n, h);
  let Tv = exp(-tv);
  if (max(Tv.x, max(Tv.y, Tv.z)) < 0.004) { SH[id.x] = vec2u(0u); return; }
  let cs = dot(-vd, L);
  let ph = mix(hg(cs, gph), 0.0796, 0.35);
  // Mehrfachstreuung in Oktaven (Wrenninge 2015)
  var Ls = vec3f(0.0); var a = 1.0; var bq = 1.0;
  for (var o = 0; o < 3; o++) { Ls += a * exp(-tl * bq) * ph * 12.566; a *= 0.5; bq *= 0.6; }
  let ambT = exp(-0.5 * (tl + tv));
  let rad = alb * (RU.sunC.xyz * RU.L.w * Ls + RU.amb.xyz * ambT) + em;
  let c = rad * Tv * amp;
  SH[id.x] = vec2u(pack2x16float(c.xy), pack2x16float(vec2f(c.z, amp * Tv.y)));
}
`;
export const W_DEPTH=W_COMMON+W_R+/*wgsl*/`
@group(0) @binding(0) var<uniform> RU: R;
@group(0) @binding(1) var<storage, read> PS: array<P>;
struct VO { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) vp: vec3f, @location(2) r: f32 };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  var q = array<vec2f, 6>(vec2f(-1, -1), vec2f(1, -1), vec2f(-1, 1), vec2f(-1, 1), vec2f(1, -1), vec2f(1, 1));
  let x = PS[ii].x;
  if (PS[ii].k == 6u) { var o0: VO; o0.pos = vec4f(2.0, 2.0, 2.0, 1.0); o0.uv = vec2f(0.0); o0.vp = vec3f(0.0); o0.r = 0.0; return o0; }
  let r = RU.prt.x;
  let vp = (RU.view * vec4f(x, 1.0)).xyz;
  var o: VO; o.pos = RU.proj * vec4f(vp + vec3f(q[vi] * r, 0.0), 1.0); o.uv = q[vi]; o.vp = vp; o.r = r; return o;
}
@vertex fn vsM(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  var q = array<vec2f, 6>(vec2f(-1, -1), vec2f(1, -1), vec2f(-1, 1), vec2f(-1, 1), vec2f(1, -1), vec2f(1, 1));
  var o: VO;
  let pp = PS[ii];
  if (pp.k != 0u || pp.d.x < 0.5) { o.pos = vec4f(2.0, 2.0, 2.0, 1.0); o.uv = vec2f(0.0); o.vp = vec3f(0.0); o.r = 0.0; return o; }
  let r = RU.prt.x * 1.15;
  let vp = (RU.view * vec4f(pp.x, 1.0)).xyz;
  o.pos = RU.proj * vec4f(vp + vec3f(q[vi] * r, 0.0), 1.0); o.uv = q[vi]; o.vp = vp; o.r = r; return o;
}
struct FO { @location(0) d: vec4f, @builtin(frag_depth) z: f32 };
@fragment fn fs(i: VO) -> FO {
  let r2 = dot(i.uv, i.uv); if (r2 > 1.0) { discard; }
  let vp = i.vp + vec3f(0.0, 0.0, sqrt(1.0 - r2) * i.r);
  let c = RU.proj * vec4f(vp, 1.0);
  var o: FO; o.d = vec4f(-vp.z, 0.0, 0.0, 1.0); o.z = c.z / c.w; return o;
}
`;
export const W_ABS=W_COMMON+W_R+/*wgsl*/`
@group(0) @binding(0) var<uniform> RU: R;
@group(0) @binding(1) var<storage, read> PS: array<P>;
struct VO { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) s: vec4f };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  var q = array<vec2f, 6>(vec2f(-1, -1), vec2f(1, -1), vec2f(-1, 1), vec2f(-1, 1), vec2f(1, -1), vec2f(1, 1));
  let p = PS[ii];
  let a = RU.prt.w;
  var s = RU.wab.xyz * RU.wab.w;
  if (p.k == 0u) { s += p.d.y * RU.sig.y * vec3f(0.08, 1.6, 4.0) + p.d.x * RU.sig.x; }
  if (p.k == 1u) { s = RU.sig.z * vec3f(0.04, 0.10, 0.45); }
  if (p.k >= 2u) { s = vec3f(RU.sig.w); }
  if (p.k == 6u) { s = vec3f(0.004, 0.008, 0.02); }
  let vp = (RU.view * vec4f(p.x, 1.0)).xyz;
  var o: VO; o.pos = RU.proj * vec4f(vp + vec3f(q[vi] * a, 0.0), 1.0); o.uv = q[vi];
  o.s = vec4f(s, 1.0) * (2.0 / (4.18879 * a * a * a)) / RU.amb.w * a; return o;
}
@fragment fn fs(i: VO) -> @location(0) vec4f {
  let r2 = dot(i.uv, i.uv); if (r2 > 1.0) { discard; }
  return i.s * sqrt(1.0 - r2);
}
`;
export const W_SPLAT=W_COMMON+W_R+/*wgsl*/`
@group(0) @binding(0) var<uniform> RU: R;
@group(0) @binding(1) var<storage, read> PS: array<P>;
@group(0) @binding(2) var<storage, read> SH: array<vec2u>;
struct VO { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) c: vec4f };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  var q = array<vec2f, 6>(vec2f(-1, -1), vec2f(1, -1), vec2f(-1, 1), vec2f(-1, 1), vec2f(1, -1), vec2f(1, 1));
  var o: VO;
  let s = SH[ii];
  if (s.x == 0u && s.y == 0u) { o.pos = vec4f(2.0, 2.0, 2.0, 1.0); o.uv = vec2f(0.0); o.c = vec4f(0.0); return o; }
  let h = RU.ex2.z; let e = 2.6 * h;
  let vp = (RU.view * vec4f(PS[ii].x, 1.0)).xyz;
  o.pos = RU.proj * vec4f(vp + vec3f(q[vi] * e, 0.0), 1.0); o.uv = q[vi] * e;
  let a = unpack2x16float(s.x); let b = unpack2x16float(s.y);
  o.c = vec4f(a, b) / (6.2832 * h * h);
  return o;
}
@fragment fn fs(i: VO) -> @location(0) vec4f {
  let h = RU.ex2.z;
  let w = exp(-dot(i.uv, i.uv) / (2.0 * h * h));
  return i.c * w;
}
`;
export const W_TRC=W_R+W_PLAN+/*wgsl*/`
@group(0) @binding(0) var<uniform> RU: R;
@group(0) @binding(1) var<storage, read> TB: array<vec4f>;
@group(0) @binding(2) var VOLT: texture_3d<f32>;
@group(0) @binding(3) var LS: sampler;
@group(0) @binding(4) var DEP: texture_2d<f32>;
@group(0) @binding(5) var LTV: texture_3d<f32>;
@group(0) @binding(6) var<uniform> TF: vec4f;   // x: 1 = Gas-Marker (Farbe aus Gas-Gitter)
@group(0) @binding(7) var GST: texture_3d<f32>;
struct VO { @builtin(position) pos: vec4f, @location(0) @interpolate(flat) c: vec4f, @location(1) uv: vec2f, @location(2) @interpolate(flat) s: f32 };
const TEA = vec3f(0.08, 1.6, 4.0);
// weiche Scheibe statt 1-px-Punkt: Größe = Markerabstand auf dem Schirm (kein Quadratmuster aus der Nähe)
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  var o: VO; o.pos = vec4f(2.0, 2.0, 2.0, 1.0); o.c = vec4f(0.0); o.uv = vec2f(0.0); o.s = 1.0;
  let t = TB[ii]; if (t.w <= 0.0) { return o; }
  var qd = array<vec2f, 6>(vec2f(-1, -1), vec2f(1, -1), vec2f(-1, 1), vec2f(-1, 1), vec2f(1, -1), vec2f(1, 1));
  let vp = (RU.view * vec4f(t.xyz, 1.0)).xyz;
  let cl = RU.proj * vec4f(vp, 1.0);
  let nd = cl.xy / cl.w;
  if (any(abs(nd) > vec2f(1.05)) || vp.z > -0.5) { return o; }
  let sz = vec2f(textureDimensions(DEP));
  let px = vec2i(i32((nd.x * 0.5 + 0.5) * sz.x), i32((0.5 - nd.y * 0.5) * sz.y));
  let ds = textureLoad(DEP, clamp(px, vec2i(0), vec2i(sz) - 1), 0).r;
  let dp = -vp.z;
  let g = RU.cam.w;
  let fh = RU.cen.w * 0.5;                     // Brennweite in Pixeln des halb aufgelösten Ziels
  let spx = max(0.8, select(1.2, RU.ex4.y, u32(RU.sunC.w) == 2u) * pow(max(RU.ex6.x, 1e-6), 1.0 / 3.0) * fh / dp);
  let half = sz * 0.5;
  o.pos = vec4f(cl.xy + qd[vi] * 2.0 * spx * 2.0 / half * cl.w, cl.z, cl.w); o.uv = qd[vi] * 2.0; o.s = spx;
  var lit = vec3f(0.0); var w = 0.0;
  if (TF.x > 0.5) {
    // Gas-Marker: Farbe aus Gas-Gitter (Luft blau, Staub braun, Hitze glüht)
    let gs = textureSampleLevel(GST, LS, t.xyz / g, 0.0); let lt = textureSampleLevel(LTV, LS, t.xyz / g, 0.0).rgb;
    let a = gs.r; let T = gs.g; let d = gs.b;
    let sgm = a * 0.05 + d * 1.2 + T * 0.4;
    if (sgm < 0.01) { o.pos = vec4f(2.0, 2.0, 2.0, 1.0); return o; }
    let al = (a * 0.05 * vec3f(0.45, 0.65, 1.0) + d * 1.2 * vec3f(0.42, 0.36, 0.30) + T * 0.4 * vec3f(0.6)) / sgm;
    lit = al * (RU.sunC.xyz * RU.L.w * lt + RU.amb.xyz * 2.0) + glow(T) * 0.6;
    w = RU.ex6.y * sgm * fh * fh / (dp * dp);
  } else if (u32(RU.sunC.w) == 2u) {
    let sv = textureSampleLevel(VOLT, LS, t.xyz / g, 0.0); let Tm = sv.a / max(sv.r, 0.03);
    let lt = textureSampleLevel(LTV, LS, t.xyz / g, 0.0).rgb;
    var al = vec3f(0.46, 0.45, 0.44); var sgm = 3.0; let kc = u32(t.w + 0.5);
    if (kc == 3u) { al = vec3f(0.36, 0.34, 0.33); } if (kc == 4u) { al = vec3f(0.42, 0.20, 0.11); } if (kc == 5u) { al = vec3f(0.30, 0.31, 0.21); }
    if (kc == 6u) { al = vec3f(0.05, 0.18, 0.38); sgm = 0.8; } if (kc == 7u) { al = vec3f(0.45, 0.65, 1.0); sgm = 0.04; }
    lit = al * (RU.sunC.xyz * RU.L.w * lt + RU.amb.xyz * 2.0) + glow(Tm);
    w = RU.ex6.x * sgm * fh * fh / (dp * dp) * exp(-max(dp - ds, 0.0) / 1.2);
  } else {
    let Tf = exp(-max(dp - ds, 0.0) * 1.05 * RU.sig.y * TEA);
    var tau = vec3f(0.0); var q = t.xyz;
    for (var k = 0; k < 10; k++) { q += RU.L.xyz * 1.6;
      if (any(q < vec3f(1.0)) || any(q > vec3f(g - 1.0))) { break; }
      let sv = textureSampleLevel(VOLT, LS, q / g, 0.0);
      tau += (sv.g * RU.sig.x * vec3f(1.0) + sv.b * RU.sig.y * TEA) * 1.6; }
    let Tl = exp(-tau);
    let amb = RU.amb.xyz * exp(-RU.sig.y * TEA * 3.0) * 1.8;
    var alb = vec3f(0.96, 0.93, 0.87);
    if (t.w > 1.5) { alb = vec3f(1.0, 0.82, 0.38); }
    lit = alb * (RU.sunC.xyz * RU.L.w * 0.75 * Tl + amb) * Tf;
    w = RU.ex6.x * RU.sig.x * fh * fh / (dp * dp);
  }
  o.c = vec4f(lit * w, w);
  return o;
}
@fragment fn fs(i: VO) -> @location(0) vec4f {
  let k = exp(-2.0 * dot(i.uv, i.uv)) / (1.5708 * i.s * i.s);
  return i.c * k;
}
`;
export const W_LV=W_R+W_PLAN+/*wgsl*/`
@group(0) @binding(0) var<uniform> RU: R;
@group(0) @binding(1) var VOLT: texture_3d<f32>;
@group(0) @binding(2) var LS: sampler;
@group(0) @binding(3) var LOUT: texture_storage_3d<rgba16float, write>;
@compute @workgroup_size(4, 4, 4) fn lv(@builtin(global_invocation_id) id: vec3u) {
  let g = u32(RU.cam.w); if (any(id >= vec3u(g))) { return; }
  let os = 96.0 / RU.cam.w; var p = vec3f(id) + 0.5; var tau = vec3f(0.0);
  for (var i = 0; i < 64; i++) { p += RU.L.xyz; if (any(p < vec3f(0.0)) || any(p > vec3f(f32(g)))) { break; }
    tau += plSig(textureSampleLevel(VOLT, LS, p / RU.cam.w, 0.0), os); if (min(tau.x, min(tau.y, tau.z)) > 12.0) { break; } }
  textureStore(LOUT, id, vec4f(exp(-tau), 1.0));
}
`;
export const W_FS=/*wgsl*/`
struct FV { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> FV {
  var p = array<vec2f, 3>(vec2f(-1, -1), vec2f(3, -1), vec2f(-1, 3));
  var o: FV; o.pos = vec4f(p[i], 0.0, 1.0); o.uv = vec2f(p[i].x * 0.5 + 0.5, 0.5 - p[i].y * 0.5); return o;
}
`;
export const W_BIL=W_FS+W_R+/*wgsl*/`
@group(0) @binding(0) var<uniform> RU: R;
@group(0) @binding(1) var SRC: texture_2d<f32>;
@group(0) @binding(2) var<uniform> DIR: vec4f;
@fragment fn fs(i: FV) -> @location(0) vec4f {
  let ip = vec2i(i.pos.xy);
  let d = textureLoad(SRC, ip, 0).r;
  if (d >= 1e5) { return vec4f(d, 0, 0, 1); }
  let ms = max(DIR.w, 1.0);
  let fsz = min(i32(DIR.z), i32(ceil(RU.cen.w * RU.prt.x * 3.0 * ms / d)));
  let sig = max(f32(fsz) / 2.0, 0.5); let is2 = 1.0 / (2.0 * sig * sig);
  let thr = RU.prt.x * 6.0 * ms; let mu = RU.prt.x * 2.0 * ms;
  var sum = d; var ws = 1.0;
  var lo = d - thr; var hi = d + thr;
  let dm = vec2i(i32(DIR.x), i32(DIR.y)); let sz = vec2i(textureDimensions(SRC));
  for (var r = 1; r <= fsz; r++) {
    let gw = exp(-f32(r * r) * is2);
    for (var s = -1; s <= 1; s += 2) {
      let q = clamp(ip + dm * r * s, vec2i(0), sz - 1);
      var sd = textureLoad(SRC, q, 0).r;
      if (sd < lo) { continue; }
      if (sd > hi) { sd = d + mu; } else { lo = min(lo, sd - thr); hi = max(hi, sd + thr); }
      sum += sd * gw; ws += gw;
    }
  }
  return vec4f(sum / ws, 0, 0, 1);
}
`;
export const W_COMP=W_FS+W_R+W_PLAN+/*wgsl*/`
@group(0) @binding(0) var<uniform> RU: R;
@group(0) @binding(1) var DEP: texture_2d<f32>;
@group(0) @binding(2) var ABS: texture_2d<f32>;
@group(0) @binding(3) var SPL: texture_2d<f32>;
@group(0) @binding(4) var LS: sampler;
@group(0) @binding(5) var MDEP: texture_2d<f32>;
@group(0) @binding(6) var VOLT: texture_3d<f32>;
@group(0) @binding(7) var TRC: texture_2d<f32>;
@group(0) @binding(8) var LTV: texture_3d<f32>;
@group(0) @binding(9) var GST: texture_3d<f32>;
@group(0) @binding(10) var TRC2: texture_2d<f32>;
fn hash3(p: vec3f) -> f32 { return fract(sin(dot(p, vec3f(12.9898, 78.233, 37.719))) * 43758.5453); }
fn softRect(rd: vec3f, c: vec3f, u: vec3f, v: vec3f, a: f32, b: f32) -> f32 {
  let k = dot(rd, c); if (k <= 0.0) { return 0.0; }
  let q = rd / k; let x = abs(dot(q, u)) / a; let y = abs(dot(q, v)) / b;
  return smoothstep(1.0, 0.92, x) * smoothstep(1.0, 0.92, y);
}
fn env(rd: vec3f) -> vec3f {
  let mode = u32(RU.sunC.w);
  if (mode == 0u) {
    // heller Raum (wie ISS-Modul): Verlauf + Paneelfugen, damit Durchsicht und Linsen-Umkehrbild sichtbar sind
    var c = mix(vec3f(0.16, 0.17, 0.19), vec3f(0.85, 0.88, 0.92), smoothstep(-0.7, 0.8, rd.y));
    let az = atan2(rd.z, rd.x); let el = asin(clamp(rd.y, -1.0, 1.0));
    let gx = abs(fract(az * 3.0 / 3.14159) - 0.5); let gy = abs(fract(el * 4.0 / 3.14159) - 0.5);
    c *= 1.0 - 0.35 * smoothstep(0.47, 0.5, max(gx, gy));
    c = mix(c, c * vec3f(1.15, 0.75, 0.45), smoothstep(0.2, 0.0, abs(az - 0.6)) * smoothstep(0.3, 0.1, abs(el)) * 0.6);
    let k1 = normalize(vec3f(-0.55, 0.65, 0.52)); let u1 = normalize(cross(k1, vec3f(0, 1, 0))); let v1 = cross(u1, k1);
    c += vec3f(1.0, 0.97, 0.92) * 6.0 * softRect(rd, k1, u1, v1, 0.35, 0.22);
    return c;
  }
  if (mode == 1u) {
    var c = mix(vec3f(0.40, 0.30, 0.22), vec3f(1.20, 1.05, 0.86), smoothstep(-0.15, 0.6, rd.y));
    let k1 = normalize(vec3f(0.85, 0.35, -0.4)); let u1 = normalize(cross(k1, vec3f(0, 1, 0))); let v1 = cross(u1, k1);
    c += vec3f(1.0, 0.96, 0.9) * 5.0 * softRect(rd, k1, u1, v1, 0.5, 0.4);
    let k2 = normalize(vec3f(-0.3, 0.9, 0.3)); let u2 = normalize(cross(k2, vec3f(1, 0, 0))); let v2 = cross(u2, k2);
    c += vec3f(1.0, 0.95, 0.88) * 1.5 * softRect(rd, k2, u2, v2, 0.5, 0.5);
    return c;
  }
  var c = vec3f(0.0008, 0.0009, 0.0016);
  let s = rd * 220.0; let cell = floor(s); let h = hash3(cell);
  if (h > 0.985) { let f = fract(s) - 0.5; let b = (h - 0.985) / 0.015; c += vec3f(0.8 + 0.4 * b, 0.85, 1.0 - 0.3 * b) * 1.4 * b * smoothstep(0.35, 0.0, length(f)); }
  let nb = 0.5 + 0.5 * sin(rd.x * 3.0 + sin(rd.y * 5.0) * 1.5) * sin(rd.z * 2.0 + rd.y * 4.0);
  c += vec3f(0.012, 0.006, 0.018) * nb * nb;
  let sd = dot(rd, RU.L.xyz); c += vec3f(1.0, 0.92, 0.8) * (smoothstep(0.9995, 0.9998, sd) * 60.0 + pow(max(sd, 0.0), 300.0) * 1.5);
  return c;
}
fn tableY() -> f32 { return RU.cup.y - RU.cup.w; }
fn scene(ro: vec3f, rd: vec3f) -> vec3f {
  let mode = u32(RU.sunC.w);
  if (mode == 1u && rd.y < -1e-3) {
    let t = (tableY() - ro.y) / rd.y;
    if (t > 0.0) {
      let p = ro + rd * t;
      let q = p.xz - RU.cen.xz;
      let gr = sin(p.x * 0.35 + sin(p.z * 0.07) * 3.0 + sin(p.x * 0.05) * 2.0) * 0.5 + 0.5;
      var col = mix(vec3f(0.20, 0.11, 0.055), vec3f(0.34, 0.20, 0.10), gr * 0.7 + 0.3 * hash3(floor(vec3f(p.x * 0.5, 0.0, p.z * 4.0))));
      let r = length(q); let Ro = RU.cup.x + RU.cup.w;
      let L = RU.L.xyz;
      // Schatten der Tasse (Zylinder in Lichtrichtung)
      let sl = q + L.xz / max(L.y, 0.15) * 0.0;
      let lq = q - (-L.xz) * 0.0;
      var sh = 1.0;
      let lp = vec2f(-L.x, -L.z) / max(L.y, 0.2);
      let tt = clamp(dot(q, -lp) / max(dot(lp, lp), 1e-3), 0.0, RU.cup.z);
      let cl = length(q + lp * tt);
      sh = mix(0.45, 1.0, smoothstep(Ro - 2.0, Ro + 4.0, cl));
      let ao = mix(0.35, 1.0, smoothstep(Ro - 1.0, Ro + 6.0, r));
      col *= (RU.sunC.xyz * RU.L.w * max(L.y, 0.0) * 0.3 * sh + RU.amb.xyz * 2.2) * ao;
      // Tee-Kaustik
      let cq = q + lp * (RU.cup.z * 0.35);
      col += vec3f(1.0, 0.55, 0.22) * RU.ex.z * 0.6 * smoothstep(Ro * 0.85, Ro * 0.2, length(cq)) * sh;
      let fog = exp(-t * 0.004);
      return mix(env(rd), col, fog);
    }
  }
  return env(rd);
}
fn viewRay(uv: vec2f) -> vec3f { let n = vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0); return vec3f(n.x / RU.proj[0][0], n.y / RU.proj[1][1], -1.0); }
fn vpos(ip: vec2i) -> vec3f {
  let sz = vec2i(textureDimensions(DEP)); let q = clamp(ip, vec2i(0), sz - 1);
  let d = textureLoad(DEP, q, 0).r; let uv = (vec2f(q) + 0.5) / vec2f(sz);
  return viewRay(uv) * d;
}
fn vposM(ip: vec2i) -> vec3f {
  let sz = vec2i(textureDimensions(MDEP)); let q = clamp(ip, vec2i(0), sz - 1);
  let d = textureLoad(MDEP, q, 0).r; let uv = (vec2f(q) + 0.5) / vec2f(sz);
  return viewRay(uv) * d;
}
const TEA = vec3f(0.08, 1.6, 4.0);
fn lightT(p0: vec3f) -> vec3f {
  var tau = vec3f(0.0); var p = p0; let g = RU.cam.w;
  for (var i = 0; i < 28; i++) { p += RU.L.xyz;
    if (any(p < vec3f(1.0)) || any(p > vec3f(g - 1.0))) { break; }
    let s = textureSampleLevel(VOLT, LS, p / g, 0.0);
    tau += s.g * RU.sig.x * vec3f(1.0) + s.b * RU.sig.y * TEA; }
  return exp(-tau);
}
fn cyl(ro: vec3f, rd: vec3f, R: f32) -> vec2f {
  let o = ro.xz - RU.cen.xz; let d = rd.xz;
  let a = dot(d, d); let b = dot(o, d); let c = dot(o, o) - R * R;
  let h = b * b - a * c; if (h < 0.0 || a < 1e-8) { return vec2f(-1.0); }
  let s = sqrt(h); return vec2f((-b - s) / a, (-b + s) / a);
}
fn fres(c: f32, f0: f32) -> f32 { return f0 + (1.0 - f0) * pow(clamp(1.0 - c, 0.0, 1.0), 5.0); }
fn glassAt(ro: vec3f, rd: vec3f, t: f32, inward: bool, col: vec3f, R: f32) -> vec3f {
  let p = ro + rd * t; var n = vec3f(p.x - RU.cen.x, 0.0, p.z - RU.cen.z) / R;
  if (inward) { n = -n; }
  let c = abs(dot(rd, n));
  let F = fres(c, 0.04);
  let rf = env(reflect(rd, n));
  return col * (1.0 - F) * vec3f(0.97, 0.985, 0.98) + rf * F;
}
@fragment fn fs(i: FV) -> @location(0) vec4f {
  let mode = u32(RU.sunC.w);
  let sz = vec2i(textureDimensions(DEP));
  let ip = vec2i(i.pos.xy);
  let vr = viewRay(i.uv);
  let ro = RU.cam.xyz;
  let rd = normalize((RU.invView * vec4f(vr, 0.0)).xyz);
  let d = textureLoad(DEP, ip, 0).r;
  let hasF = d < 1e5;
  var alpha = 0.0;
  var col = select(scene(ro, rd), vec3f(0.0), mode != 1u && !hasF);   // ÄNDERUNG: kein eigener Hintergrund im Bild
  let tF = select(1e9, d * length(vr), hasF);
  // Tasse: Zylinder-Schnittpunkte
  var cupO = vec2f(-1.0); var cupI = vec2f(-1.0);
  let Ri = RU.cup.x; let Ro = RU.cup.x + RU.cup.w; let y0 = RU.cup.y; let top = RU.cup.y + RU.cup.z;
  if (mode == 1u) { cupO = cyl(ro, rd, Ro); cupI = cyl(ro, rd, Ri); }
  let inY = vec4f((ro + rd * cupO.x).y, (ro + rd * cupO.y).y, (ro + rd * cupI.x).y, (ro + rd * cupI.y).y);
  let yb = y0 - RU.cup.w;
  // hintere Glaswand (wenn nicht von Flüssigkeit verdeckt)
  if (mode == 1u) {
    if (cupO.y > 0.0 && inY.y > yb && inY.y < top && cupO.y < tF) { col = glassAt(ro, rd, cupO.y, true, col, Ro); }
    if (cupI.y > 0.0 && inY.w > y0 && inY.w < top && cupI.y < tF) { col = glassAt(ro, rd, cupI.y, false, col, Ri); }
    // Boden
    if (rd.y < 0.0) { let tb = (y0 - ro.y) / rd.y; let pb = ro + rd * tb; if (tb > 0.0 && tb < tF && length(pb.xz - RU.cen.xz) < Ri) { col = col * vec3f(0.86, 0.9, 0.88) + env(reflect(rd, vec3f(0, 1, 0))) * 0.04; } }
  }
  if (hasF) {
    let vp = vpos(ip);
    var ddx = vpos(ip + vec2i(1, 0)) - vp; var ddy = vpos(ip + vec2i(0, 1)) - vp;
    let ddx2 = vp - vpos(ip - vec2i(1, 0)); let ddy2 = vp - vpos(ip - vec2i(0, 1));
    ddx = select(ddx, ddx2, abs(ddx.z) > abs(ddx2.z)); ddy = select(ddy, ddy2, abs(ddy.z) > abs(ddy2.z));
    var nv = -normalize(cross(ddx, ddy));
    var n = normalize((RU.invView * vec4f(nv, 0.0)).xyz);
    let p = ro + rd * tF;
    if (mode == 1u) {
      let q = p.xz - RU.cen.xz; let rp = length(q);
      let wallW = smoothstep(Ri - 1.6, Ri - 0.4, rp);
      n = normalize(mix(n, vec3f(q.x, 0.0, q.y) / max(rp, 1e-3), wallW));
      let topW = smoothstep(RU.ex5.z - 1.5, RU.ex5.z, p.y) * (1.0 - wallW);
      n = normalize(mix(n, vec3f(0.0, 1.0, 0.0), topW * 0.85));
      nv = normalize((RU.view * vec4f(n, 0.0)).xyz);
    }
    let ab = textureSampleLevel(ABS, LS, i.uv, 0.0);
    let sp = textureSampleLevel(SPL, LS, i.uv, 0.0).rgb;
    let cs = clamp(dot(-rd, n), 0.0, 1.0);
    var F = fres(cs, 0.02);
    let r1 = refract(rd, n, 0.75);
    let thick = max(ab.a, 0.0);
    let pe = p + r1 * thick;
    let nb = normalize((RU.invView * vec4f(nv.x, nv.y, -nv.z, 0.0)).xyz);
    var r2 = refract(r1, -nb, 1.333);
    if (dot(r2, r2) < 0.5) { r2 = reflect(r1, -nb); }
    var tr = scene(pe, normalize(mix(rd, r2, 0.85)));
    if (mode == 1u) { tr *= 0.9; }
    let Tt = exp(-ab.rgb);
    var c = tr * Tt + sp;
    // Milch-Oberfläche (eigener SSFR-Pass): scharfe Wolkenbeulen, hinter Tee
    let dmk = textureLoad(MDEP, ip, 0).r;
    if (dmk < 1e5 && mode != 2u && RU.ex5.w < 0.5) {
      let mp = vposM(ip);
      var mdx = vposM(ip + vec2i(1, 0)) - mp; var mdy = vposM(ip + vec2i(0, 1)) - mp;
      let mdx2 = mp - vposM(ip - vec2i(1, 0)); let mdy2 = mp - vposM(ip - vec2i(0, 1));
      mdx = select(mdx, mdx2, abs(mdx.z) > abs(mdx2.z)); mdy = select(mdy, mdy2, abs(mdy.z) > abs(mdy2.z));
      let nm = normalize((RU.invView * vec4f(-normalize(cross(mdx, mdy)), 0.0)).xyz);
      let tm = dmk * length(vr);
      let pm = ro + rd * tm;
      let Tf = exp(-max(tm - tF, 0.0) * RU.sig.y * TEA);
      let Tl = lightT(pm + nm * 0.7);
      let nl = dot(nm, RU.L.xyz);
      let dif = mix(max(nl, 0.0), 0.5 + 0.5 * nl, 0.45);
      let amb = RU.amb.xyz * (0.55 + 0.45 * nm.y) * exp(-RU.sig.y * TEA * 1.5);
      let milk = vec3f(0.96, 0.93, 0.87) * (RU.sunC.xyz * RU.L.w * 0.7 * dif * Tl + amb * 2.4);
      c = milk * Tf + sp;
    }
    if (RU.ex5.w > 0.5 && mode != 2u) {
      // Marker: 3×3 Zelt glättet 1-px-Punkte zu Wolken, Fäden bleiben fein
      let ts = 1.0 / vec2f(textureDimensions(TRC));
      var acc = vec4f(0.0);
      for (var yy = -1; yy <= 1; yy++) { for (var xx = -1; xx <= 1; xx++) {
        let wgt = select(0.5, 1.0, xx == 0) * select(0.5, 1.0, yy == 0);
        acc += wgt * textureSampleLevel(TRC, LS, i.uv + vec2f(f32(xx), f32(yy)) * ts * 0.75, 0.0); } }
      acc /= 4.0;
      if (acc.a > 1e-4) { let op = 1.0 - exp(-acc.a); c = mix(c, acc.rgb / acc.a, op); }
    }
    let rf = scene(p + n * 0.5, reflect(rd, n));
    let H = normalize(RU.L.xyz - rd);
    let spec = pow(max(dot(n, H), 0.0), 900.0) * RU.L.w * 40.0 * RU.sunC.xyz;
    if (mode == 2u) { F *= 0.15; }
    c = mix(c, rf, F) + spec * F * 8.0;
    col = c; alpha = 1.0;
  }
  // vordere Glaswand
  if (mode == 1u) {
    if (cupI.x > 0.0 && inY.z > y0 && inY.z < top && cupI.x < tF) { col = glassAt(ro, rd, cupI.x, true, col, Ri); }
    if (cupO.x > 0.0 && inY.x > yb && inY.x < top && cupO.x < tF + 2.0) { col = glassAt(ro, rd, cupO.x, false, col, Ro); }
    // Rand
    let tr0 = (top - ro.y) / rd.y; let pr = ro + rd * tr0; let rr = length(pr.xz - RU.cen.xz);
    if (tr0 > 0.0 && rr > Ri && rr < Ro && tr0 < tF + 1.0) { col = col * 0.85 + env(reflect(rd, vec3f(0, 1, 0))) * 0.12; }
    // Löffel
    if (RU.ex2.w > 0.5) {
      let o = ro.xz - RU.ex.xy; let dd = rd.xz; let a = dot(dd, dd); let b = dot(o, dd); let cc = dot(o, o) - 0.9 * 0.9;
      let hh = b * b - a * cc;
      if (hh > 0.0) { let ts = (-b - sqrt(hh)) / a; let ps = ro + rd * ts;
        if (ts > 0.0 && ps.y > y0 + 3.0 && ps.y < top + 40.0 && ts < tF + 0.6) {
          let ns = normalize(vec3f(ps.x - RU.ex.x, 0.0, ps.z - RU.ex.y));
          col = env(reflect(rd, ns)) * vec3f(0.85, 0.86, 0.88) + vec3f(0.02);
        } }
    }
  }
  // Milchstrahl über der Oberfläche (Düse speist darunter die Simulation)
  if (mode == 1u && RU.ex4.w > 0.5) {
    let o = ro.xz - RU.ex4.xy; let dd = rd.xz; let a = dot(dd, dd); let b = dot(o, dd); let rr = RU.ex4.z; let cc = dot(o, o) - rr * rr;
    let hh = b * b - a * cc;
    if (hh > 0.0 && a > 1e-6) { let ts = (-b - sqrt(hh)) / a; let ps = ro + rd * ts;
      if (ts > 0.0 && ps.y > RU.ex5.x && ps.y < RU.ex5.y && ts < tF + 0.5) {
        let ns = normalize(vec3f(ps.x - RU.ex4.x, 0.0, ps.z - RU.ex4.y));
        let lam = max(dot(ns, RU.L.xyz), 0.0) * 0.8 + 0.2;
        let F = fres(abs(dot(rd, ns)), 0.03);
        col = mix(vec3f(0.95, 0.93, 0.88) * (RU.sunC.xyz * RU.L.w * 0.35 * lam + RU.amb.xyz * 1.6), env(reflect(rd, ns)), F);
      } }
  }
  // Planeten: M2 = Volumen-Raymarching mit Lichtvolumen, M3 = Marker
  let rm = u32(RU.ex6.z);
  if (mode == 2u && rm == 2u) {
    let g = RU.cam.w; let os = 96.0 / g; let inv = 1.0 / rd;
    let ta = (vec3f(1.0) - ro) * inv; let tb = (vec3f(g - 1.0) - ro) * inv;
    let tmn = max(max(min(ta.x, tb.x), min(ta.y, tb.y)), min(ta.z, tb.z)); let tmx = min(min(max(ta.x, tb.x), max(ta.y, tb.y)), max(ta.z, tb.z));
    var bgc = vec3f(0.0); alpha = 0.0;   // ÄNDERUNG: Volumen ohne Himmel
    if (tmx > max(tmn, 0.0)) {
      var t = max(tmn, 0.0); let dl = 0.45; var Tr = vec3f(1.0); var Lr = vec3f(0.0);
      for (var k = 0; k < 420; k++) { if (t > tmx) { break; }
        let q = ro + rd * t; let sv = textureSampleLevel(VOLT, LS, q / g, 0.0);
        if (sv.r > 0.004) {
          let sg = plSig(sv, os); let n = sv.r; let rock = clamp(sv.g / 8.0, 0.0, n); let gas = clamp(sv.b, 0.0, n); let oc = max(n - rock - gas, 0.0);
          let lt = textureSampleLevel(LTV, LS, q / g, 0.0).rgb; let Tm = sv.a / max(n, 0.03);
          let cs = dot(-rd, RU.L.xyz);
          let alb = (rock * 3.0 * vec3f(0.40, 0.30, 0.22) + oc * os * vec3f(0.55, 0.22, 0.12) * vec3f(0.08, 0.35, 0.8) + gas * os * vec3f(0.02, 0.045, 0.10) * (0.6 + 0.8 * cs * cs)) / max(sg, vec3f(1e-4));
          let S = sg * alb * (RU.sunC.xyz * RU.L.w * lt + RU.amb.xyz * 2.0) + (rock * 3.0 + gas * os * 0.2) * glow(Tm);
          Lr += Tr * S * (1.0 - exp(-sg * dl)) / max(sg, vec3f(1e-4));
          Tr *= exp(-sg * dl);
          if (max(Tr.x, max(Tr.y, Tr.z)) < 0.003) { break; }
        }
        t += dl;
      }
      bgc = Lr + Tr * bgc; alpha = 1.0 - dot(Tr, vec3f(1.0 / 3.0));
    }
    col = bgc;
  }
  if (mode == 2u && rm >= 3u) {
    var c3 = env(rd);
    let ts = 1.0 / vec2f(textureDimensions(TRC)); var acc = vec4f(0.0); var acc2 = vec4f(0.0);
    for (var yy = -1; yy <= 1; yy++) { for (var xx = -1; xx <= 1; xx++) { let wgt = select(0.5, 1.0, xx == 0) * select(0.5, 1.0, yy == 0);
      let uo = i.uv + vec2f(f32(xx), f32(yy)) * ts * 0.75;
      acc += wgt * textureSampleLevel(TRC, LS, uo, 0.0); acc2 += wgt * textureSampleLevel(TRC2, LS, uo, 0.0); } }
    acc /= 4.0; acc2 /= 4.0;
    if (acc.a > 1e-4) { c3 = mix(c3, acc.rgb / acc.a, 1.0 - exp(-acc.a)); }
    if (rm >= 4u) {
      // Gas vor dem Fels: V4 aus Teilchen-Gas (Volumen), V5/V6 aus Gitter-Gas
      let g = RU.cam.w; let os = 96.0 / g; let inv = 1.0 / rd;
      let ta = (vec3f(1.0) - ro) * inv; let tb = (vec3f(g - 1.0) - ro) * inv;
      let tmn = max(max(min(ta.x, tb.x), min(ta.y, tb.y)), min(ta.z, tb.z)); let tmx = min(min(max(ta.x, tb.x), max(ta.y, tb.y)), max(ta.z, tb.z));
      let tEnd = min(tmx, tF);
      let dl = 0.5; var t = max(tmn, 0.0) + dl * hash3(vec3f(i.pos.xy, 1.0)); var Tr = vec3f(1.0); var Lr = vec3f(0.0); let cs = dot(-rd, RU.L.xyz);
      let air3 = vec3f(0.02, 0.045, 0.10) * os * 0.35 * RU.ex4.x;
      for (var k = 0; k < 360; k++) { if (t > tEnd) { break; }
        let q = ro + rd * t; var air = 0.0; var Tg = 0.0; var dust = 0.0;
        if (rm == 4u) { let sv = textureSampleLevel(VOLT, LS, q / g, 0.0); let n = sv.r; let rock = sv.g / 8.0;
          air = clamp(sv.b, 0.0, 1.5); let Tm = sv.a / max(n, 0.03);
          if (rock < 0.45) { dust = rock; Tg = select(0.0, Tm - 0.3, Tm > 0.45 && n > 0.02); } }
        else { let gs = textureSampleLevel(GST, LS, q / g, 0.0); air = gs.r; Tg = gs.g; dust = gs.b; }
        if (air + Tg + dust > 0.002) {
          let sg = air * air3 + vec3f(dust * 1.2 + Tg * 0.25);
          let lt = textureSampleLevel(LTV, LS, q / g, 0.0).rgb;
          let S = (air * air3 * (0.6 + 0.8 * cs * cs) + dust * 1.2 * vec3f(0.42, 0.36, 0.30) + Tg * 0.25 * vec3f(0.55)) * (RU.sunC.xyz * RU.L.w * lt + RU.amb.xyz * 2.0) + glow(Tg + 0.3) * Tg * 0.8;
          Lr += Tr * S * (1.0 - exp(-sg * dl)) / max(sg, vec3f(1e-4));
          Tr *= exp(-sg * dl);
          if (max(Tr.x, max(Tr.y, Tr.z)) < 0.004) { break; }
        }
        t += dl;
      }
      c3 = Lr + Tr * c3;
    }
    if (rm == 6u && acc2.a > 1e-4) { c3 = mix(c3, acc2.rgb / acc2.a, 1.0 - exp(-acc2.a)); }
    col = c3;
  }
  // Atmosphärensaum (Kosmos, nur M1)
  if (mode == 2u && rm == 1u) {
    let c0 = RU.cen.xyz + RU.ex3.xyz; let R0 = RU.ex3.w;
    let oc = ro - c0; let b = dot(oc, rd); let cc = dot(oc, oc) - b * b;
    let dmin = sqrt(max(cc, 0.0));
    let tmin = -b;
    if (tmin > 0.0 && (!hasF || tmin < tF + R0)) {
      let x = (dmin - R0) / (R0 * 0.12);
      let lit = clamp(dot(normalize(ro + rd * tmin - c0), RU.L.xyz) * 0.8 + 0.35, 0.0, 1.0);
      let saum = vec3f(0.30, 0.55, 1.0) * 1.2 * exp(-abs(x) * 2.2) * lit * select(1.0, 0.5, x < 0.0);
      col += saum; alpha = clamp(alpha + max(saum.x, max(saum.y, saum.z)), 0.0, 1.0);
    }
  }
  return vec4f(col, alpha);
}
`;
export const W_FINAL=W_FS+W_R+/*wgsl*/`
@group(0) @binding(0) var<uniform> RU: R;
@group(0) @binding(1) var HDR: texture_2d<f32>;
@group(0) @binding(2) var LS: sampler;
fn aces(x: vec3f) -> vec3f { let a = 2.51; let b = 0.03; let c = 2.43; let d = 0.59; let e = 0.14; return clamp((x * (a * x + b)) / (x * (c * x + d) + e), vec3f(0.0), vec3f(1.0)); }
@fragment fn fs(i: FV) -> @location(0) vec4f {
  let h0 = textureSampleLevel(HDR, LS, i.uv, 0.0); var c = h0.rgb; let al = h0.a;
  // billige Blüte: 8 Proben auf Ring
  var bl = vec3f(0.0); let px = RU.res.zw * 6.0;
  for (var k = 0; k < 8; k++) { let a = f32(k) * 0.785; let s = textureSampleLevel(HDR, LS, i.uv + vec2f(cos(a), sin(a)) * px, 0.0).rgb; bl += max(s - vec3f(1.2), vec3f(0.0)); }
  c += bl * 0.04;
  c = aces(c * RU.prt.y);
  c = pow(c, vec3f(1.0 / 2.2));
  let g = fract(sin(dot(i.pos.xy, vec2f(12.9898, 78.233)) + RU.cam.w) * 43758.5453);
  c += (g - 0.5) / 255.0 * al;
  return vec4f(c, al);
}
`;


// ---- Gitter-Gas um den Teilchen-Planeten (V5/V6): „umgedrehte Tasse“ – heiß steigt radial auf, Staub sinkt
export const W_EG=/*wgsl*/`
struct EU { a: vec4f, b: vec4f, c: vec4f, d: vec4f };   // a: G, dt, eps, buoy  b: c0, Rs  c: cool, H, -, -  d: sgn
@group(0) @binding(0) var<uniform> E: EU;
@group(0) @binding(1) var SM: sampler;
@group(0) @binding(2) var VOLT: texture_3d<f32>;
@group(0) @binding(3) var VELT: texture_3d<f32>;
@group(0) @binding(4) var AIN: texture_3d<f32>;
@group(0) @binding(5) var AOUT: texture_storage_3d<rgba16float, write>;
@group(0) @binding(6) var BIN: texture_3d<f32>;
@group(0) @binding(7) var POUT: texture_storage_3d<r32float, write>;
@group(0) @binding(8) var CIN: texture_3d<f32>;
fn gi() -> i32 { return i32(E.a.x); }
fn cl3(q: vec3i) -> vec3i { return clamp(q, vec3i(0), vec3i(gi() - 1)); }
fn solid(q: vec3i) -> bool { return textureLoad(VOLT, cl3(q), 0).g / 8.0 > 0.4; }
fn vsol(q: vec3i) -> vec3f { let v = textureLoad(VELT, cl3(q), 0); return v.xyz / max(v.w, 1e-3); }
@compute @workgroup_size(4, 4, 4) fn egInit(@builtin(global_invocation_id) id: vec3u) {
  if (any(vec3i(id) >= vec3i(gi()))) { return; }
  let r = length(vec3f(id) + 0.5 - E.b.xyz);
  let a = select(0.0, exp(-max(r - E.b.w, 0.0) / E.c.y), r > E.b.w - 0.8);
  textureStore(AOUT, id, vec4f(a, 0.0, 0.0, 0.0));
}
@compute @workgroup_size(4, 4, 4) fn egAdv(@builtin(global_invocation_id) id: vec3u) {
  let c = vec3i(id); if (any(c >= vec3i(gi()))) { return; }
  if (solid(c)) { textureStore(AOUT, id, vec4f(vsol(c), 0.0)); return; }
  let p = vec3f(id) + 0.5; let g = E.a.x;
  let v0 = textureLoad(AIN, c, 0).xyz;
  var v = textureSampleLevel(AIN, SM, (p - E.a.y * v0) / g, 0.0).xyz;
  let sc = textureLoad(CIN, c, 0);
  let up = normalize(p - E.b.xyz + vec3f(1e-4));
  v += E.a.y * E.a.w * (sc.g - 0.5 * sc.b) * up;
  if (length(p - E.b.xyz) > 2.3 * E.b.w) { v *= 0.97; }
  textureStore(AOUT, id, vec4f(v, 0.0));
}
@compute @workgroup_size(4, 4, 4) fn egCurl(@builtin(global_invocation_id) id: vec3u) {
  let c = vec3i(id); if (any(c >= vec3i(gi()))) { return; }
  let dx = (textureLoad(AIN, cl3(c + vec3i(1, 0, 0)), 0).xyz - textureLoad(AIN, cl3(c - vec3i(1, 0, 0)), 0).xyz) * 0.5;
  let dy = (textureLoad(AIN, cl3(c + vec3i(0, 1, 0)), 0).xyz - textureLoad(AIN, cl3(c - vec3i(0, 1, 0)), 0).xyz) * 0.5;
  let dz = (textureLoad(AIN, cl3(c + vec3i(0, 0, 1)), 0).xyz - textureLoad(AIN, cl3(c - vec3i(0, 0, 1)), 0).xyz) * 0.5;
  let w = vec3f(dy.z - dz.y, dz.x - dx.z, dx.y - dy.x);
  textureStore(AOUT, id, vec4f(w, length(w)));
}
@compute @workgroup_size(4, 4, 4) fn egConf(@builtin(global_invocation_id) id: vec3u) {
  let c = vec3i(id); if (any(c >= vec3i(gi()))) { return; }
  var v = textureLoad(AIN, c, 0).xyz;
  if (!solid(c)) {
    let eta = vec3f(textureLoad(BIN, cl3(c + vec3i(1, 0, 0)), 0).w - textureLoad(BIN, cl3(c - vec3i(1, 0, 0)), 0).w,
                    textureLoad(BIN, cl3(c + vec3i(0, 1, 0)), 0).w - textureLoad(BIN, cl3(c - vec3i(0, 1, 0)), 0).w,
                    textureLoad(BIN, cl3(c + vec3i(0, 0, 1)), 0).w - textureLoad(BIN, cl3(c - vec3i(0, 0, 1)), 0).w) * 0.5;
    let el = length(eta); if (el > 1e-6) { v += E.a.y * E.a.z * cross(eta / el, textureLoad(BIN, c, 0).xyz); }
  }
  textureStore(AOUT, id, vec4f(v, 0.0));
}
fn vAt(q: vec3i) -> vec3f { let qq = cl3(q); if (solid(qq)) { return vsol(qq); } return textureLoad(AIN, qq, 0).xyz; }
@compute @workgroup_size(4, 4, 4) fn egDiv(@builtin(global_invocation_id) id: vec3u) {
  let c = vec3i(id); if (any(c >= vec3i(gi()))) { return; }
  let d = 0.5 * (vAt(c + vec3i(1, 0, 0)).x - vAt(c - vec3i(1, 0, 0)).x + vAt(c + vec3i(0, 1, 0)).y - vAt(c - vec3i(0, 1, 0)).y + vAt(c + vec3i(0, 0, 1)).z - vAt(c - vec3i(0, 0, 1)).z);
  textureStore(POUT, id, vec4f(select(d, 0.0, solid(c)), 0.0, 0.0, 0.0));
}
@compute @workgroup_size(4, 4, 4) fn egJac(@builtin(global_invocation_id) id: vec3u) {
  let c = vec3i(id); if (any(c >= vec3i(gi()))) { return; }
  let pc = textureLoad(BIN, c, 0).r;
  if (solid(c)) { textureStore(POUT, id, vec4f(pc, 0.0, 0.0, 0.0)); return; }
  var sum = 0.0;
  for (var k = 0; k < 6; k++) { var o = vec3i(0); o[k / 2] = select(-1, 1, (k & 1) == 1); let q = cl3(c + o);
    sum += select(textureLoad(BIN, q, 0).r, pc, solid(q)); }
  textureStore(POUT, id, vec4f((sum - textureLoad(CIN, c, 0).r) / 6.0, 0.0, 0.0, 0.0));
}
@compute @workgroup_size(4, 4, 4) fn egProj(@builtin(global_invocation_id) id: vec3u) {
  let c = vec3i(id); if (any(c >= vec3i(gi()))) { return; }
  if (solid(c)) { textureStore(AOUT, id, vec4f(vsol(c), 0.0)); return; }
  let pc = textureLoad(BIN, c, 0).r; var v = textureLoad(AIN, c, 0).xyz;
  for (var k = 0; k < 3; k++) { var o = vec3i(0); o[k] = 1; let qp = cl3(c + o); let qm = cl3(c - o);
    v[k] -= 0.5 * (select(textureLoad(BIN, qp, 0).r, pc, solid(qp)) - select(textureLoad(BIN, qm, 0).r, pc, solid(qm))); }
  textureStore(AOUT, id, vec4f(v, 0.0));
}
@compute @workgroup_size(4, 4, 4) fn egStep(@builtin(global_invocation_id) id: vec3u) {
  // Skalare (Luft a, Hitze T, Staub d) semi-Lagrange; d.x = Richtung (+1 vor, −1 zurück)
  let c = vec3i(id); if (any(c >= vec3i(gi()))) { return; }
  let p = vec3f(id) + 0.5; let v = textureLoad(BIN, c, 0).xyz;
  textureStore(AOUT, id, textureSampleLevel(AIN, SM, (p - E.d.x * E.a.y * v) / E.a.x, 0.0));
}
@group(0) @binding(9) var<storage, read_write> TBG: array<vec4f>;
@compute @workgroup_size(64) fn egMark(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= u32(E.d.y)) { return; }
  var t = TBG[id.x]; if (t.w <= 0.0) { return; }
  let g = E.a.x; let dt = E.a.y;
  var v = textureSampleLevel(AIN, SM, t.xyz / g, 0.0).xyz;
  v = textureSampleLevel(AIN, SM, (t.xyz + 0.5 * dt * v) / g, 0.0).xyz;
  TBG[id.x] = vec4f(clamp(t.xyz + dt * v, vec3f(1.0), vec3f(g - 2.0)), t.w);
}
@compute @workgroup_size(4, 4, 4) fn egCorr(@builtin(global_invocation_id) id: vec3u) {
  // MacCormack + Quellen aus dem Teilchen-Planeten (heiße Zellen → Hitze, dünner Fels → Staub)
  let c = vec3i(id); if (any(c >= vec3i(gi()))) { return; }
  let p = vec3f(id) + 0.5; let v = textureLoad(BIN, c, 0).xyz; let src = (p - E.a.y * v) / E.a.x;
  var r = textureSampleLevel(AIN, SM, src, 0.0) + 0.5 * (textureLoad(AIN, c, 0) - textureLoad(CIN, c, 0));
  let sp = src * E.a.x - 0.5; let i0 = vec3i(floor(sp)); var lo = vec4f(1e9); var hi = vec4f(-1e9);
  for (var k = 0; k < 8; k++) { let o = vec3i(k & 1, (k >> 1) & 1, (k >> 2) & 1); let s = textureLoad(AIN, cl3(i0 + o), 0); lo = min(lo, s); hi = max(hi, s); }
  r = clamp(r, lo, hi);
  let m = textureLoad(VOLT, c, 0); let n = m.r; let rock = m.g / 8.0; let Tm = m.a / max(n, 0.05);
  if (rock > 0.4) { r = vec4f(0.0); }
  else {
    if (Tm > 0.45 && n > 0.02) { r.g = max(r.g, (Tm - 0.3) * E.c.w); }
    if (rock > 0.03) { r.b = max(r.b, rock * E.c.z); }
  }
  r.g *= 1.0 - E.c.x; r.b *= 0.998;
  textureStore(AOUT, id, r);
}
`;
