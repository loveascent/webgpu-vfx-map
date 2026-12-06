// Ninja-Kern 2D: Euler-Strömung auf einem Gitter, das ein 3D-Bild antreibt (Handbuch FluidNinja LIVE-2, Kap. 1 und 4.1: „2D-Simulation treibt 3D-Darstellung“).
// Reihenfolge je Schritt (eigene Umsetzung des Stam-Schemas, Stam 1999; Wirbelverstärkung Fedkiw/Stam/Jensen 2001):
//   curl → kraft (Advektion der Geschwindigkeit, Auftrieb bzw. Gefälle, Wirbelverstärkung, Pinsel) → diverg → Gauß-Seidel rot/schwarz (SOR) → projekt → dichte
// Modi: 0 Spuren (Maler ohne Strömung, Ninja „Simple Painter“), 1 Wasser (dicht: Dichte sammelt sich, Gelände-Gefälle schiebt), 2 Feuer/Rauch (dünn, Auftrieb).
// Geschwindigkeit in uv/s (Gebiet = 1 × 1), Gitter N × N, Zeilenrichtung y: bei Modus 0/1 Welt-z, bei Modus 2 aufwärts.
#include "rausch.wgsl"

struct P {
  a: vec4f,   // N, dt, Zeit, L (Kantenlänge in m)
  b: vec4f,   // Modus, Wirbelverstärkung, Auftrieb (m/s²), Gefälle-Kraft (m/s²)
  c: vec4f,   // Dichte-Anhäufung, Geschwindigkeitsabklang (1/s), Dichteabklang (1/s), Abkühlung (1/s)
  d: vec4f,   // Anzahl Pinselpunkte, Trittiefe (m), Erholung der Spur (1/s), Bettreibung (1/s)
  e: vec4f,   // Quelle uv, Quellstärke, Quellradius (uv)
  f: vec4f,   // Wind m/s (xy), Abfluss, Pinselstärke
  g: vec4f,   // Relaxation ω, Wassertiefe bei Dichte 1 (m), Zufluss (m/s), 0
  pa: array<vec4f, 32>,   // Pinsel: uv, Radius (uv), Dichte/Wärme
  pv: array<vec4f, 32>,   // Pinsel: Geschwindigkeit (uv/s), Graben (0..1: setzt einen Tritt), 0
}
@group(0) @binding(0) var<uniform> p: P;
@group(0) @binding(1) var lin: sampler;
@group(0) @binding(2) var velIn: texture_2d<f32>;
@group(0) @binding(3) var velOut: texture_storage_2d<rgba16float, write>;
@group(0) @binding(4) var densIn: texture_2d<f32>;
@group(0) @binding(5) var densOut: texture_storage_2d<rgba16float, write>;
@group(0) @binding(6) var terrIn: texture_2d<f32>;
@group(0) @binding(7) var<storage, read_write> press: array<f32>;
@group(0) @binding(8) var<storage, read_write> divb: array<f32>;
@group(0) @binding(9) var<storage, read_write> cur: array<f32>;
@group(0) @binding(10) var<storage, read_write> trl: array<f32>;
@group(0) @binding(11) var hfOut: texture_storage_2d<rgba16float, write>;
@group(0) @binding(12) var terrOut: texture_storage_2d<rgba16float, write>;

fn cl(c: vec2i, n: i32) -> vec2i { return clamp(c, vec2i(0), vec2i(n - 1)); }
fn ix(c: vec2i, n: i32) -> u32 { let q = cl(c, n); return u32(q.y * n + q.x); }

// Gelände in Metern über dem Boden. Wasser: Bachbett mit Mäander, Ufer und vier Felsen; Spuren: sanfte Dünen.
fn gefaelle(x: f32) -> f32 { return 0.12 * (1.0 - x); }
fn rinne(x: f32) -> f32 { return 0.5 + 0.12 * sin(x * 5.0 + 1.0); }
fn felsen(uv: vec2f) -> f32 {
  var h = 0.0;
  for (var k = 0; k < 4; k++) {
    let kf = f32(k);
    let cx = 0.27 + 0.17 * kf; let side = select(-0.035, 0.03, (k & 1) == 1);
    let r = length(uv - vec2f(cx, rinne(cx) + side)) / 0.03;
    h = max(h, 0.34 * sqrt(max(0.0, 1.0 - r * r)));
  }
  return h;
}
fn gelaende(uv: vec2f, modus: u32) -> f32 {
  if (modus == 1u) {
    let m = rinne(uv.x); let d = abs(uv.y - m);
    let h = gefaelle(uv.x) + 0.30 * smoothstep(0.07, 0.22, d) + 0.025 * rs_vn(uv * 14.0) * smoothstep(0.04, 0.2, d) + 0.008 * rs_vn(uv * 40.0);
    return max(h, gefaelle(uv.x) + felsen(uv));
  }
  if (modus == 0u) { return 0.012 * (rs_vn(uv * 7.0) + 0.5 * rs_vn(uv * 19.0)); }
  return 0.0;
}

@compute @workgroup_size(8, 8)
fn terrain(@builtin(global_invocation_id) id: vec3u) {
  let n = u32(p.a.x); if (id.x >= n || id.y >= n) { return; }
  let uv = (vec2f(id.xy) + 0.5) / p.a.x; let modus = u32(p.b.x);
  let h = gelaende(uv, modus);
  let fest = select(0.0, 1.0, modus == 1u && (h - gefaelle(uv.x)) > 0.2);   // Felsen und hohes Ufer sind Wand
  textureStore(terrOut, id.xy, vec4f(h, fest, select(0.0, clamp(felsen(uv) / 0.08, 0.0, 1.0), modus == 1u), 0.0));
}

@compute @workgroup_size(8, 8)
fn curl(@builtin(global_invocation_id) id: vec3u) {
  let n = i32(p.a.x); let c = vec2i(id.xy); if (c.x >= n || c.y >= n) { return; }
  let vl = textureLoad(velIn, cl(c + vec2i(-1, 0), n), 0).xy; let vr = textureLoad(velIn, cl(c + vec2i(1, 0), n), 0).xy;
  let vb = textureLoad(velIn, cl(c + vec2i(0, -1), n), 0).xy; let vt = textureLoad(velIn, cl(c + vec2i(0, 1), n), 0).xy;
  cur[ix(c, n)] = 0.5 * ((vr.y - vl.y) - (vt.x - vb.x));
}

@compute @workgroup_size(8, 8)
fn kraft(@builtin(global_invocation_id) id: vec3u) {
  let n = i32(p.a.x); let c = vec2i(id.xy); if (c.x >= n || c.y >= n) { return; }
  let nf = p.a.x; let dt = p.a.y; let L = p.a.w; let modus = u32(p.b.x);
  let uv = (vec2f(id.xy) + 0.5) / nf;
  let t = textureLoad(terrIn, c, 0);
  if (t.y > 0.5) { textureStore(velOut, id.xy, vec4f(0.0)); return; }
  let v0 = textureSampleLevel(velIn, lin, uv, 0.0).xy;
  var v = textureSampleLevel(velIn, lin, uv - v0 * dt, 0.0).xy;           // halb-lagrangesch: zurückverfolgen
  v *= exp(-p.c.y * dt);
  // Wirbelverstärkung: gibt dem Gitter die Kleinwirbel zurück, die die Advektion glättet (Kraft = ε · N × ω)
  if (p.b.y > 0.0) {
    let wl = abs(cur[ix(c + vec2i(-1, 0), n)]); let wr = abs(cur[ix(c + vec2i(1, 0), n)]);
    let wb = abs(cur[ix(c + vec2i(0, -1), n)]); let wt = abs(cur[ix(c + vec2i(0, 1), n)]);
    let g = 0.5 * vec2f(wr - wl, wt - wb); let nn = g / (length(g) + 1e-6); let w0 = cur[ix(c, n)];
    v += p.b.y * vec2f(nn.y * w0, -nn.x * w0) * dt;
  }
  let d0 = textureSampleLevel(densIn, lin, uv, 0.0);
  if (modus == 2u) {
    v.y += p.b.z / L * d0.y * dt;                                          // Auftrieb: heißes Gas steigt
    v += (p.f.xy / L - v) * (0.6 * dt);                                    // Wind als Widerstand
    let q = (uv - p.e.xy); let w = exp(-dot(q, q) / (p.e.w * p.e.w));
    v.y += p.e.z * 6.0 / L * w * dt;                                       // Strahl der Quelle
  }
  if (modus == 1u) {
    let hl = textureLoad(terrIn, cl(c + vec2i(-1, 0), n), 0).x + textureLoad(densIn, cl(c + vec2i(-1, 0), n), 0).x * p.g.y;
    let hr = textureLoad(terrIn, cl(c + vec2i(1, 0), n), 0).x + textureLoad(densIn, cl(c + vec2i(1, 0), n), 0).x * p.g.y;
    let hb = textureLoad(terrIn, cl(c + vec2i(0, -1), n), 0).x + textureLoad(densIn, cl(c + vec2i(0, -1), n), 0).x * p.g.y;
    let ht = textureLoad(terrIn, cl(c + vec2i(0, 1), n), 0).x + textureLoad(densIn, cl(c + vec2i(0, 1), n), 0).x * p.g.y;
    let hang = 0.5 * nf / L * vec2f(hr - hl, ht - hb);                     // Neigung der Wasseroberfläche (m/m)
    v -= p.b.w * hang / L * dt * smoothstep(0.0, 0.05, d0.x);              // Gefälle schiebt das Wasser, nur wo Wasser ist
    v *= exp(-p.d.w * dt);                                                 // Bettreibung
    if (uv.x < 0.04) { v.x = mix(v.x, p.g.z / L, 0.5); }                   // Zufluss
  }
  // Pinsel: bewegte Gegenstände ziehen die Strömung mit (Ninja: „Velocity from Brush Motion“)
  for (var k = 0u; k < u32(p.d.x); k++) {
    let q = uv - p.pa[k].xy; let r = p.pa[k].z; let w = exp(-dot(q, q) / (r * r));
    v += (p.pv[k].xy - v) * (1.0 - exp(-w * p.f.w * dt));
  }
  textureStore(velOut, id.xy, vec4f(v, 0.0, 0.0));
}

@compute @workgroup_size(8, 8)
fn diverg(@builtin(global_invocation_id) id: vec3u) {
  let n = i32(p.a.x); let c = vec2i(id.xy); if (c.x >= n || c.y >= n) { return; }
  let vl = textureLoad(velIn, cl(c + vec2i(-1, 0), n), 0).x; let vr = textureLoad(velIn, cl(c + vec2i(1, 0), n), 0).x;
  let vb = textureLoad(velIn, cl(c + vec2i(0, -1), n), 0).y; let vt = textureLoad(velIn, cl(c + vec2i(0, 1), n), 0).y;
  divb[ix(c, n)] = 0.5 * (vr - vl + vt - vb);
}

fn gsSchritt(id: vec3u, par: u32) {
  let n = i32(p.a.x); let c = vec2i(id.xy); if (c.x >= n || c.y >= n) { return; }
  if (u32((c.x + c.y) & 1) != par) { return; }
  let i = ix(c, n);
  let s = press[ix(c + vec2i(-1, 0), n)] + press[ix(c + vec2i(1, 0), n)] + press[ix(c + vec2i(0, -1), n)] + press[ix(c + vec2i(0, 1), n)];
  press[i] = mix(press[i], (s - divb[i]) * 0.25, p.g.x);                     // rot-schwarz, überrelaxiert (SOR)
}
@compute @workgroup_size(8, 8) fn gsRot(@builtin(global_invocation_id) id: vec3u) { gsSchritt(id, 0u); }
@compute @workgroup_size(8, 8) fn gsSchwarz(@builtin(global_invocation_id) id: vec3u) { gsSchritt(id, 1u); }

@compute @workgroup_size(8, 8)
fn projekt(@builtin(global_invocation_id) id: vec3u) {
  let n = i32(p.a.x); let c = vec2i(id.xy); if (c.x >= n || c.y >= n) { return; }
  let pl = press[ix(c + vec2i(-1, 0), n)]; let pr = press[ix(c + vec2i(1, 0), n)];
  let pb = press[ix(c + vec2i(0, -1), n)]; let pt = press[ix(c + vec2i(0, 1), n)];
  var v = textureLoad(velIn, c, 0).xy - 0.5 * vec2f(pr - pl, pt - pb);
  if (textureLoad(terrIn, c, 0).y > 0.5) { v = vec2f(0.0); }
  textureStore(velOut, id.xy, vec4f(v, 0.0, 0.0));
}

@compute @workgroup_size(8, 8)
fn dichte(@builtin(global_invocation_id) id: vec3u) {
  let n = i32(p.a.x); let c = vec2i(id.xy); if (c.x >= n || c.y >= n) { return; }
  let nf = p.a.x; let dt = p.a.y; let L = p.a.w; let modus = u32(p.b.x);
  let uv = (vec2f(id.xy) + 0.5) / nf;
  let v = textureSampleLevel(velIn, lin, uv, 0.0).xy;
  var d = textureSampleLevel(densIn, lin, uv - v * dt, 0.0);
  d.x *= exp(-p.c.z * dt); d.y *= exp(-p.c.w * dt);
  if (modus == 1u) {
    if (p.c.x > 1.0) { d.x = min(1.0, d.x * pow(p.c.x, dt * 60.0)); }      // dichte Einstellung: Dichte sammelt sich, die Flüssigkeit breitet sich aus
    if (uv.x < 0.04) { d.x = 1.0; }                                         // Zufluss
    d.x *= exp(-p.f.z * dt * max(uv.x - 0.93, 0.0) * 14.0);                // Abfluss am Rand
  }
  if (modus == 2u) {
    let q = uv - p.e.xy; let w = exp(-dot(q, q) / (p.e.w * p.e.w));
    d.y = max(d.y, clamp(p.e.z, 0.0, 1.0) * w);                            // Quelle: heiß
    d.x += p.e.z * w * dt * 5.0;                                           // und rauchend
    let senke = smoothstep(0.62, 1.0, max(abs(uv.x - 0.5) * 2.0, uv.y));  // offener Rand oben und seitlich: Gas verlässt das Gebiet, es staut sich nicht
    d.x *= exp(-5.0 * senke * dt); d.y *= exp(-5.0 * senke * dt);
  }
  for (var k = 0u; k < u32(p.d.x); k++) {
    let q = uv - p.pa[k].xy; let r = p.pa[k].z; let w = exp(-dot(q, q) / (r * r));
    d.y = max(d.y, p.pa[k].w * w * select(0.0, 1.0, modus == 2u));
  }
  if (textureLoad(terrIn, c, 0).y > 0.5) { d.x = 0.0; }
  d.x = clamp(d.x, 0.0, select(4.0, 1.0, modus == 1u)); d.y = clamp(d.y, 0.0, 1.0);
  textureStore(densOut, id.xy, d);
}

// Spur-Maler (Ninja „Simple Painter“): Tritte graben eine Mulde mit Wulst, die Spur erholt sich langsam (Schnee füllt sich, Sand weht zu).
@compute @workgroup_size(8, 8)
fn spur(@builtin(global_invocation_id) id: vec3u) {
  let n = i32(p.a.x); let c = vec2i(id.xy); if (c.x >= n || c.y >= n) { return; }
  let uv = (vec2f(id.xy) + 0.5) / p.a.x; let i = ix(c, n);
  var s = trl[i] * exp(-p.d.z * p.a.y);
  for (var k = 0u; k < u32(p.d.x); k++) {
    let g = p.pv[k].z; if (g <= 0.0) { continue; }
    let r = length(uv - p.pa[k].xy) / p.pa[k].z;
    if (r < 1.0) { s = max(s, g * p.d.y * (1.0 - r * r)); }
    else if (r < 1.7) { s = min(s, -0.2 * g * p.d.y * sin((r - 1.0) / 0.7 * 3.14159)); }   // Wulst um den Tritt
  }
  trl[i] = s;
}

// Höhenfeld für die Darstellung: r = Boden (Gelände − Spur), g = Wassertiefe, b = Spurtiefe
@compute @workgroup_size(8, 8)
fn fertig(@builtin(global_invocation_id) id: vec3u) {
  let n = i32(p.a.x); let c = vec2i(id.xy); if (c.x >= n || c.y >= n) { return; }
  let t = textureLoad(terrIn, c, 0).x; let s = trl[ix(c, n)];
  let d = textureLoad(densIn, c, 0).x;
  textureStore(hfOut, id.xy, vec4f(t - s, d * p.g.y, s, textureLoad(terrIn, c, 0).z));
}
