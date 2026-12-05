// VFX „Tasse (Kaffee und Sahne)“: echte 3D-Strömung (Sahne sinkt, rollt sich ein, vermischt sich) in einem Glas, reines WebGPU.
// Eigener Code: Fable52-Demos/kaffee-sahne-3d.html (WebGL2, MIT, Lizenz in LICENSE). Der Rechenweg ist unverändert (Advektion, Wirbelstärke,
// Wirbelverstärkung, Auftrieb der Sahne, Eingießen, Löffel, Druck-Projektion mit 16 Jacobi-Durchgängen auf einem 64x40x64-Gitter); nur die Sprache
// ist übersetzt: GLSL-Fragment-Durchgänge je Schicht -> WGSL-Compute-Durchgänge über das ganze Gitter, Konstante TOP (Füllhöhe) -> Uniform.
// Das Glas liefert statt des Tassenkörpers der Quelle der Glas-Baustein aus loveascent/Liquid (glas.js, MIT, hier mit durchsichtigem Hintergrund).
// Die Kamera kommt von der Karte, das Bild geht als vormultiplizierte rgba16float-Textur (linear, HDR) zurück; Tisch und Himmel der Quelle entfallen.
import { GLAS_WGSL } from './glas.js';

const FORMAT = 'rgba16float';
const NX = 64, NY = 40, NZ = 64, ITER = 16;
const MITTE_Y = 0.69;                       // Mitte des Glases (Boden -0.12 bis Rand 1.5) in Glas-Einheiten
const AUFL = { niedrig: 0.5, mittel: 0.7, hoch: 0.85, ultra: 1 };
const FL = 2, TOP_VOLL = 36;                // Boden und Deckel der Strömung in Zellen (wie die Quelle)
const STANDARD = { groesse: 1, fuellstand: 100, fluessigkeit: 'kaffee' };
const FLUESSIGKEIT = { kaffee: { sc: 1.7, farbe: [0.085, 0.045, 0.022] }, wasser: { sc: 0, farbe: [0.085, 0.045, 0.022] } };   // Kaffee: Zahlen der Quelle

// ---------- Strömung (WGSL, aus den GLSL-Durchgängen der Quelle) ----------
const SIM_KOPF = /* wgsl */`
struct SU { dt: f32, time: f32, pour: f32, stir: f32, src: vec2f, top: f32, pad: f32 };
@group(0) @binding(0) var<uniform> u: SU;
const N = vec3f(${NX}.0, ${NY}.0, ${NZ}.0);
const RC = 30.0; const FL = ${FL}.0;
fn solid(c: vec3i) -> bool {
  if (f32(c.y) < FL || f32(c.y) >= u.top) { return true; }
  let d = vec2f(f32(c.x), f32(c.z)) + 0.5 - N.xz * 0.5;
  return dot(d, d) > RC * RC;
}
const X = vec3i(1, 0, 0); const Y = vec3i(0, 1, 0); const Z = vec3i(0, 0, 1);
`;
const KOPF_C = '@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) g: vec3u) { let c = vec3i(g);';
const SIM = {
  adv: SIM_KOPF + /* wgsl */`
@group(0) @binding(1) var F: texture_3d<f32>;
@group(0) @binding(2) var smp: sampler;
@group(0) @binding(3) var out: texture_storage_3d<rgba16float, write>;
${KOPF_C}
  if (solid(c)) { textureStore(out, c, vec4f(0.0)); return; }
  let v = textureLoad(F, c, 0);
  let back = vec3f(c) - u.dt * v.xyz;
  var r = textureSampleLevel(F, smp, (back + 0.5) / N, 0.0);
  r = vec4f(r.xyz * exp(-u.dt * 0.35), r.w);
  textureStore(out, c, r);
}`,
  curl: SIM_KOPF + /* wgsl */`
@group(0) @binding(1) var F: texture_3d<f32>;
@group(0) @binding(3) var out: texture_storage_3d<rgba16float, write>;
fn V(c: vec3i) -> vec3f { if (solid(c)) { return vec3f(0.0); } return textureLoad(F, c, 0).xyz; }
${KOPF_C}
  if (solid(c)) { textureStore(out, c, vec4f(0.0)); return; }
  let cu = 0.5 * vec3f(V(c + Y).z - V(c - Y).z - (V(c + Z).y - V(c - Z).y),
                       V(c + Z).x - V(c - Z).x - (V(c + X).z - V(c - X).z),
                       V(c + X).y - V(c - X).y - (V(c + Y).x - V(c - Y).x));
  textureStore(out, c, vec4f(cu, length(cu)));
}`,
  force: SIM_KOPF + /* wgsl */`
@group(0) @binding(1) var F: texture_3d<f32>;
@group(0) @binding(2) var C: texture_3d<f32>;
@group(0) @binding(3) var out: texture_storage_3d<rgba16float, write>;
fn h(p: vec3f) -> f32 { return fract(sin(dot(p, vec3f(12.9898, 78.233, 37.719))) * 43758.5453); }
fn cm(q: vec3i) -> f32 { if (solid(q)) { return 0.0; } return textureLoad(C, q, 0).w; }
${KOPF_C}
  if (solid(c)) { textureStore(out, c, vec4f(0.0)); return; }
  var v = textureLoad(F, c, 0); let cu = textureLoad(C, c, 0).xyz;
  let gr = 0.5 * vec3f(cm(c + X) - cm(c - X), cm(c + Y) - cm(c - Y), cm(c + Z) - cm(c - Z));
  let nn = gr / (length(gr) + 1e-5);
  v = vec4f(v.xyz + u.dt * 4.5 * cross(nn, cu), v.w);          // Wirbelverstärkung
  v.y -= u.dt * 11.0 * v.w;                                      // Sahne ist schwerer: sinkt
  let p = vec3f(c) + 0.5;
  // Eingießen
  let dd = p.xz - u.src; let fr = exp(-dot(dd, dd) / 7.0); let vb = smoothstep(u.top - 9.0, u.top - 2.0, p.y);
  let k = u.pour * fr * vb;
  let nz = (vec3f(h(p + u.time), h(p + u.time + 1.0), h(p + u.time + 2.0)) - 0.5) * 30.0;
  v = vec4f(mix(v.xyz, vec3f(0.0, -21.0, 0.0) + nz, clamp(k * 0.55, 0.0, 1.0)), v.w);
  v.w = min(v.w + k * u.dt * 10.0, 1.0);
  // Löffel
  if (u.stir > 0.0) {
    let a = u.time * 3.2; let sp = N.xz * 0.5 + 0.45 * RC * vec2f(cos(a), sin(a)); let d2 = p.xz - sp;
    let f2 = exp(-dot(d2, d2) / 14.0) * smoothstep(7.0, 16.0, p.y) * u.stir;
    let m = mix(vec2f(v.x, v.z), vec2f(-sin(a), cos(a)) * 42.0, clamp(f2 * 0.5, 0.0, 1.0));
    v.x = m.x; v.z = m.y;
  }
  textureStore(out, c, v);
}`,
  div: SIM_KOPF + /* wgsl */`
@group(0) @binding(1) var F: texture_3d<f32>;
@group(0) @binding(3) var out: texture_storage_3d<rgba16float, write>;
fn V(c: vec3i) -> vec3f { if (solid(c)) { return vec3f(0.0); } return textureLoad(F, c, 0).xyz; }
${KOPF_C}
  if (solid(c)) { textureStore(out, c, vec4f(0.0)); return; }
  let d = 0.5 * (V(c + X).x - V(c - X).x + V(c + Y).y - V(c - Y).y + V(c + Z).z - V(c - Z).z);
  textureStore(out, c, vec4f(d, 0.0, 0.0, 0.0));
}`,
  press: SIM_KOPF + /* wgsl */`
@group(0) @binding(1) var Pp: texture_3d<f32>;
@group(0) @binding(2) var D: texture_3d<f32>;
@group(0) @binding(3) var out: texture_storage_3d<rgba16float, write>;
${KOPF_C}
  if (solid(c)) { textureStore(out, c, vec4f(0.0)); return; }
  let pc = textureLoad(Pp, c, 0).x;
  var s = 0.0;
  var q = c + X; s += select(textureLoad(Pp, q, 0).x, pc, solid(q));
  q = c - X; s += select(textureLoad(Pp, q, 0).x, pc, solid(q));
  q = c + Y; s += select(textureLoad(Pp, q, 0).x, pc, solid(q));
  q = c - Y; s += select(textureLoad(Pp, q, 0).x, pc, solid(q));
  q = c + Z; s += select(textureLoad(Pp, q, 0).x, pc, solid(q));
  q = c - Z; s += select(textureLoad(Pp, q, 0).x, pc, solid(q));
  textureStore(out, c, vec4f((s - textureLoad(D, c, 0).x) / 6.0, 0.0, 0.0, 0.0));
}`,
  proj: SIM_KOPF + /* wgsl */`
@group(0) @binding(1) var F: texture_3d<f32>;
@group(0) @binding(2) var Pp: texture_3d<f32>;
@group(0) @binding(3) var out: texture_storage_3d<rgba16float, write>;
fn Q(q: vec3i, pc: f32) -> f32 { if (solid(q)) { return pc; } return textureLoad(Pp, q, 0).x; }
${KOPF_C}
  if (solid(c)) { textureStore(out, c, vec4f(0.0)); return; }
  var v = textureLoad(F, c, 0); let pc = textureLoad(Pp, c, 0).x;
  let gr = 0.5 * vec3f(Q(c + X, pc) - Q(c - X, pc), Q(c + Y, pc) - Q(c - Y, pc), Q(c + Z, pc) - Q(c - Z, pc));
  v = vec4f(v.xyz - gr, v.w);
  textureStore(out, c, v);
}`,
  leer: /* wgsl */`
@group(0) @binding(3) var out: texture_storage_3d<rgba16float, write>;
${KOPF_C} textureStore(out, c, vec4f(0.0)); }`,
};

// ---------- Bild (WGSL: Volumen-Marsch der Quelle, Glas aus dem Baustein) ----------
const BILD = /* wgsl */`
struct R { ro: vec4f, fw: vec4f, rt: vec4f, up: vec4f, a: vec4f, b: vec4f, base: vec4f, c: vec4f };
@group(0) @binding(0) var<uniform> r: R;
@group(0) @binding(1) var F: texture_3d<f32>;
@group(0) @binding(2) var smp: sampler;
const N = vec3f(${NX}.0, ${NY}.0, ${NZ}.0);
const RC = 30.0; const FL = ${FL}.0;
const LD = vec3f(-0.45, 0.8, 0.5) / 1.0;       // Richtung zum Licht der Quelle (normiert unten)
var<private> px: vec2f;
fn lichtR() -> vec3f { return normalize(LD); }
fn env(d: vec3f) -> vec3f {
  let w = smoothstep(0.6, 0.92, dot(d, normalize(vec3f(-0.5, 0.55, 0.65))));
  let w2 = smoothstep(0.75, 0.95, dot(d, normalize(vec3f(0.7, 0.35, -0.4)))) * 0.35;
  let base = mix(vec3f(0.03, 0.03, 0.035), vec3f(0.22, 0.24, 0.28), clamp(d.y * 0.5 + 0.5, 0.0, 1.0));
  return base + vec3f(1.6, 1.5, 1.35) * w + vec3f(0.8, 0.9, 1.0) * w2;
}
fn cyl(ro: vec3f, rd: vec3f, R: f32) -> vec2f {
  let a = dot(rd.xz, rd.xz) + 1e-6; let b = dot(ro.xz, rd.xz); let c = dot(ro.xz, ro.xz) - R * R; var h = b * b - a * c;
  if (h < 0.0) { return vec2f(1e9, -1e9); }
  h = sqrt(h); return vec2f((-b - h) / a, (-b + h) / a);
}
fn dens(q: vec3f) -> f32 {
  let cp = vec3f(q.x * RC + 32.0, q.y * RC + FL, q.z * RC + 32.0);
  return textureSampleLevel(F, smp, cp / N, 0.0).w;
}
fn hash(p: vec2f) -> f32 { return fract(sin(dot(p, vec2f(12.9898, 78.233))) * 43758.5453); }

// ---- Wirt für den Glas-Baustein (Maße: Quelle, Glas-Eigenschaften: Liquid/euler.html)
fn gl_dims() -> GlasMass {
  var g: GlasMass;
  g.c = vec2f(0.0); g.ri = 1.0; g.ro = 1.07;          // Flüssigkeit R = 1, Glas bis 1,07 (Quelle)
  g.yi = 0.0; g.yb = -0.12; g.yt = r.up.w; g.yr = 1.5; // Tischhöhe -0,12 und Glashöhe GH = 1,5 (Quelle)
  g.ng = 1.52; g.nl = 1.333; g.bev = 0.12 * g.ro; g.tint = 1.0;
  g.sig = vec3f(0.09, 0.025, 0.11);
  return g;
}
fn gl_env(o: vec3f, d: vec3f) -> vec3f { return env(d); }
fn gl_spec(n: vec3f, d: vec3f) -> vec3f { return vec3f(0.0); }
fn gl_vol(o: vec3f, d: vec3f, len: f32, T: ptr<function, vec3f>, L: ptr<function, vec3f>) {
  let Ld = lichtR(); let LH = r.up.w;
  let ns = min(i32(len / 0.024) + 1, 100); let st = len / f32(ns); let jit = hash(px + fract(r.ro.w));
  var Tv = *T; var vol = *L;
  for (var i = 0; i < ns; i++) {
    let q = o + d * ((f32(i) + jit) * st);
    let dn = clamp(dens(q), 0.0, 1.2);
    let sd = 8.5 * dn; let sc = r.b.z; let sig = max(sc + sd, 1e-5);
    let Ls = dens(q + Ld * 0.09) + dens(q + Ld * 0.22);
    var lit = exp(-Ls * 3.2);
    lit *= mix(0.5, 1.0, smoothstep(0.0, LH, q.y));
    let mw = sd / sig;
    let Sc = mix(r.base.xyz * (0.45 + 0.55 * lit), vec3f(1.1, 0.97, 0.8) * (0.25 + 0.85 * lit), mw);
    let a = exp(-sig * st); vol += Tv * (1.0 - a) * Sc; Tv *= a;
    if (max(Tv.x, max(Tv.y, Tv.z)) < 0.01) { break; }
  }
  *T = Tv; *L = vol;
}
`+GLAS_WGSL+/* wgsl */`
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return vec4f(p * 2.0 - 1.0, 0.0, 1.0);
}
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  px = fc.xy;
  let nd = vec2f(fc.x / r.c.x * 2.0 - 1.0, 1.0 - fc.y / r.c.y * 2.0);
  let ro = r.ro.xyz;
  let rd = normalize(r.fw.xyz + nd.x * (r.fw.w * r.rt.w) * r.rt.xyz + nd.y * r.fw.w * r.up.xyz);
  let bb = cyl(ro, rd, 1.12);
  if (bb.y < 0.0) { return vec4f(0.0); }
  let LH = r.up.w; let Ld = lichtR();
  gl_T = vec3f(0.0);
  var col = gl_trace(ro, rd);
  var al = 1.0 - clamp((gl_T.x + gl_T.y + gl_T.z) / 3.0, 0.0, 1.0);
  // Eintritt in das Volumen (für Strahl und Löffel, wie die Quelle)
  let tc = cyl(ro, rd, 1.0);
  var tyv = vec2f((0.0 - ro.y) / rd.y, (LH - ro.y) / rd.y); if (tyv.x > tyv.y) { tyv = tyv.yx; }
  let t0 = max(max(tc.x, tyv.x), 0.0); let t1 = min(tc.y, tyv.y);
  var tEnter = 1e9; if (t1 > t0 && tc.y > 0.0) { tEnter = t0; }
  let pour = r.a.x; let stir = r.a.y; let srcW = r.a.zw; let spoonW = r.b.xy;
  // Sahne-Strahl
  if (pour > 0.02) {
    let ts = cyl(ro - vec3f(srcW.x, 0.0, srcW.y), rd, 0.04 + 0.02 * pour);
    if (ts.y > 0.0) {
      let t = select(ts.y, ts.x, ts.x > 0.0); let q = ro + rd * t;
      if (q.y > LH && q.y < 4.0 && t < tEnter) {
        let n = normalize(vec3f(q.x - srcW.x, 0.0, q.z - srcW.y));
        let lit = 0.5 + 0.6 * max(dot(n, Ld), 0.0);
        let sc = vec3f(0.96, 0.9, 0.78) * lit + env(reflect(rd, n)) * 0.25;
        let m = clamp(pour * 1.2, 0.0, 1.0);
        col = mix(col, sc, m); al = mix(al, 1.0, m);
      }
    }
  }
  // Löffel
  if (stir > 0.02) {
    let ts = cyl(ro - vec3f(spoonW.x, 0.0, spoonW.y), rd, 0.05);
    if (ts.y > 0.0) {
      let t = select(ts.y, ts.x, ts.x > 0.0); let q = ro + rd * t;
      if (q.y > 0.35 && q.y < 2.4) {
        let n = normalize(vec3f(q.x - spoonW.x, 0.0, q.z - spoonW.y));
        let sc = env(reflect(rd, n)) * 0.9 + vec3f(0.12);
        let vis = select(0.3, select(0.0, 1.0, t < tEnter), q.y > LH);
        let m = vis * clamp(stir, 0.0, 1.0);
        col = mix(col, sc, m); al = mix(al, 1.0, m);
      }
    }
  }
  return vec4f(min(col, vec3f(60.0)), al);
}
`;

export default {
  radius: 0.81, platz: 2.8, faellt: false,
  standard: STANDARD,
  erzeuge: async (raum, v) => new Tasse(raum, v),
};

let zaehler = 0;
const kennung = (o) => (o.__kennung ??= ++zaehler);

class Tasse {
  constructor(raum, v) {
    this.raum = raum; this.name = v.name; this.pos = [...v.pos]; this.vel = [0, 0, 0]; this.anzeigeWerte = false;
    this.standard = { ...STANDARD }; this.S = { ...STANDARD, ...v.S }; this.radius = 0.81 * this.S.groesse;
    this.B = 0; this.H = 0; this.rest = 0; this.bgs = new Map();
    this.zeit = 0; this.pour = 0; this.stir = 0; this.giesse = 3.2; this.ruehr = 0; this.neu = false;   // Quelle: die ersten 3,2 s gießt es von selbst
    this.d = raum.gpu.device;
    const d = this.d;
    const tex3 = (label) => { const t = d.createTexture({ label: `${this.name}: ${label}`, dimension: '3d', size: [NX, NY, NZ], format: FORMAT, usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING }); return { t, v: t.createView() }; };
    this.F = [tex3('Feld A'), tex3('Feld B')]; this.P = [tex3('Druck A'), tex3('Druck B')]; this.DV = tex3('Divergenz'); this.CU = tex3('Wirbel');
    this.ubo = [0, 1].map(() => d.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }));
    this.rubo = d.createBuffer({ size: 128, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.smp = d.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge', addressModeW: 'clamp-to-edge' });
    this.pl = {};
    for (const [n, code] of Object.entries(SIM)) {
      const modul = d.createShaderModule({ label: `Tasse ${n}`, code });
      this.pl[n] = d.createComputePipeline({ label: `Tasse ${n}`, layout: 'auto', compute: { module: modul, entryPoint: 'main' } });
      this.pl[n].__n = n;
    }
    const bm = d.createShaderModule({ label: 'Tasse Bild', code: BILD });
    this.bildPl = d.createRenderPipeline({ label: 'Tasse Bild', layout: 'auto', vertex: { module: bm, entryPoint: 'vs' }, fragment: { module: bm, entryPoint: 'fs', targets: [{ format: FORMAT }] }, primitive: { topology: 'triangle-list' } });
    this.bildBGs = new Map();
  }
  bg(pl, paare) {
    const key = pl.__n + ':' + paare.map(([b, r]) => b + '=' + kennung(r)).join(',');
    let g = this.bgs.get(key);
    if (!g) {
      g = this.d.createBindGroup({ layout: pl.getBindGroupLayout(0), entries: paare.map(([binding, r]) => ({ binding, resource: r instanceof GPUBuffer ? { buffer: r } : r })) });
      this.bgs.set(key, g);
    }
    return g;
  }
  lauf(cp, n, paare) { cp.setPipeline(this.pl[n]); cp.setBindGroup(0, this.bg(this.pl[n], paare)); cp.dispatchWorkgroups(NX / 4, NY / 4, NZ / 4); }
  top() { return FL + (TOP_VOLL - FL) * this.S.fuellstand / 100; }

  /** ein Rechenschritt der Quelle (simStep) mit der Schrittnummer s (eigener Uniform-Puffer je Schritt) */
  schritt(cp, s) {
    const dt = 1 / 60;
    this.pour += ((this.giesse > 0 || this.halten ? 1 : 0) - this.pour) * 0.12;
    if (this.ruehr > 0) this.ruehr -= dt;
    this.stir += ((this.ruehr > 0 ? 1 : 0) - this.stir) * 0.1;
    if (this.giesse > 0) this.giesse -= dt;
    this.zeit += dt;
    const a = this.zeit * 0.35;
    this.d.queue.writeBuffer(this.ubo[s], 0, new Float32Array([dt, this.zeit, this.pour, this.stir, 32 + 30 * 0.34 * Math.cos(a), 32 + 30 * 0.34 * Math.sin(a) * 0.7, this.top(), 0]));
    const u = this.ubo[s], F = this.F, P = this.P;
    this.lauf(cp, 'adv', [[0, u], [1, F[0].v], [2, this.smp], [3, F[1].v]]); [F[0], F[1]] = [F[1], F[0]];
    this.lauf(cp, 'curl', [[0, u], [1, F[0].v], [3, this.CU.v]]);
    this.lauf(cp, 'force', [[0, u], [1, F[0].v], [2, this.CU.v], [3, F[1].v]]); [F[0], F[1]] = [F[1], F[0]];
    this.lauf(cp, 'div', [[0, u], [1, F[0].v], [3, this.DV.v]]);
    for (let i = 0; i < ITER; i++) { this.lauf(cp, 'press', [[0, u], [1, P[0].v], [2, this.DV.v], [3, P[1].v]]); [P[0], P[1]] = [P[1], P[0]]; }
    this.lauf(cp, 'proj', [[0, u], [1, F[0].v], [2, P[0].v], [3, F[1].v]]); [F[0], F[1]] = [F[1], F[0]];
  }
  leeren(cp) {
    for (const t of [...this.F, ...this.P, this.DV, this.CU]) this.lauf(cp, 'leer', [[3, t.v]]);
    this.zeit = 0; this.pour = 0; this.stir = 0; this.giesse = 3.2; this.ruehr = 0; this.neu = false;
  }

  zeichne(enc, k, W, H) {
    const d = this.d, a = AUFL[this.raum.stufe] ?? 0.7;
    const B = Math.max(16, Math.round(W * a)), Hh = Math.max(16, Math.round(H * a));
    const s = this.S.groesse; this.radius = 0.81 * s;
    if (B !== this.B || Hh !== this.H) {
      this.raum.kette.vergiss(this.aus); this.aus?.destroy();
      this.aus = d.createTexture({ label: `${this.name}: Bild`, size: [B, Hh], format: FORMAT, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
      this.B = B; this.H = Hh;
    }
    if (this.physik || this.neu) {
      let n = 0;
      if (this.physik && this.raum.dt > 0) {
        this.rest += Math.min(this.raum.dt, 0.1);
        while (this.rest >= 1 / 60 && n < 2) { this.rest -= 1 / 60; n++; }
        if (this.rest > 0.05) this.rest = 0;
      }
      if (n > 0 || this.neu) {
        const cp = enc.beginComputePass({ label: `${this.name}: Strömung` });
        if (this.neu) this.leeren(cp);
        for (let i = 0; i < n; i++) this.schritt(cp, i);
        cp.end();
      }
    }
    // Uniform des Bildes: Kamera in Glas-Einheiten (1 = Innenradius), Ursprung = Flüssigkeitsboden
    const ro = [0, 1, 2].map((i) => (k.pos[i] - this.pos[i]) / s + (i === 1 ? MITTE_Y : 0));
    const fl = FLUESSIGKEIT[this.S.fluessigkeit] ?? FLUESSIGKEIT.kaffee, LH = (this.top() - FL) / 30;
    const sa = this.zeit * 3.2, qa = this.zeit * 0.35;
    d.queue.writeBuffer(this.rubo, 0, new Float32Array([
      ...ro, performance.now() / 1000, ...k.vor, k.tanHalbFov, ...k.rechts, B / Hh, ...k.oben, LH,
      this.pour, this.stir, 0.34 * Math.cos(qa), 0.34 * Math.sin(qa) * 0.7, 0.45 * Math.cos(sa), 0.45 * Math.sin(sa), fl.sc, 0,
      ...fl.farbe, 0, B, Hh, 0, 0]));
    const bg = this.bildBGfuer(this.F[0].v);
    const pass = enc.beginRenderPass({ colorAttachments: [{ view: this.aus.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }] });
    pass.setPipeline(this.bildPl); pass.setBindGroup(0, bg); pass.draw(3); pass.end();
    return this.aus;
  }
  bildBGfuer(v) {
    let g = this.bildBGs.get(v);
    if (!g) {
      g = this.d.createBindGroup({ layout: this.bildPl.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: this.rubo } }, { binding: 1, resource: v }, { binding: 2, resource: this.smp }] });
      this.bildBGs.set(v, g);
    }
    return g;
  }

  get gruppen() {
    const d = this.standard, r = (k, name, min, max, schritt, info) => ({ k, name, min, max, schritt, wert: d[k], info });
    return [{ id: 'tasse', titel: 'Effekt', offen: true,
      wahl: [{ k: 'fluessigkeit', name: 'Flüssigkeit', optionen: [['kaffee', 'Kaffee'], ['wasser', 'Wasser (klar)']], wert: d.fluessigkeit }],
      regler: [r('fuellstand', 'Füllstand (%)', 30, 100, 1, 'Höhe der Flüssigkeit im Glas; die Strömung rechnet nur bis dort.'), r('groesse', 'Glasradius (m)', 0.4, 2, 0.05)],
      knoepfe: [] }];
  }
  set(k, v) { this.S[k] = k === 'fluessigkeit' ? String(v) : +v; }
  get aktionen() {
    return [
      { name: 'Sahne eingießen', tat: () => { this.giesse = 3.2; } },
      { name: 'Umrühren', tat: () => { this.ruehr = this.ruehr > 0 ? 0 : 8; } },
      { name: 'Neuer Kaffee', tat: () => { this.neu = true; } },
    ];
  }
  neuAufsetzen() { this.neu = true; }
  stats() { return `Strömung ${NX}×${NY}×${NZ}, ${ITER} Druckschritte · Sahne ${this.giesse > 0 ? 'gießt' : 'ruht'}`; }
  frei() { this.raum.kette.vergiss(this.aus); }
}
