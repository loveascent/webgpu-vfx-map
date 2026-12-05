// VFX „Gras“: Kugel voll Gras, Halm-Formeln aus GrassTiles (eigenes Projekt, TSL) nach WGSL: verjüngter Streifen, Streuung, zweilagiges Böen-Rauschen,
// Biegung y²/Steifigkeit mit Längenausgleich, Wrap-Diffuse + Durchscheinen; Halme auf Fibonacci-Kugel.
// WECHSELWIRKUNG (core/reize.js): empfängt Wind/Druck → Halme biegen sich · Hitze über der Zündtemperatur → Brand mit Ausbreitung (Brandgitter)
//                                 · Wasser → löscht. meldet fester Körper + beim Brennen Hitze mit Aufwind (zündet Gas, schmilzt Schnee).
import { instanzKamera } from '../../core/matrix.js';
import { abstand } from '../../core/reize.js';
import { Brand, BRAND_NX, BRAND_NY } from './brand.js';

const SEGS = 4;   // Segmente je Halm (GrassTiles: detail 1–4)

const KOPF = /* wgsl */`
const BNX: i32 = ${BRAND_NX}; const BNY: i32 = ${BRAND_NY};
struct U { vp: mat4x4f, auge: vec4f, sonne: vec4f, p0: vec4f, p1: vec4f, p2: vec4f, p3: vec4f, wa: array<vec4f, 4>, wb: array<vec4f, 4> }
// auge.xyz Auge (Kugeleinheiten, Radius 1) · sonne.xyz Richtung zur Sonne, .w Zeit (s)
// p0 = (Halmhöhe, Halmbreite, Wind, Ruheneigung) in Kugeleinheiten · p1 = (Drehwinkel, Licht, Halmzahl, Steifigkeit) · p2 = (Windrichtung rad, Farbstreuung, Radius in m, Höhenstreuung)
@group(0) @binding(0) var<uniform> u: U;
// p3.x = Zahl der Windquellen · wa = (Mitte in Kugeleinheiten, Radius) · wb = (Wind m/s, -)
@group(0) @binding(1) var<storage, read> brand: array<vec2f>;   // je Gitterzelle der unverdrehten Kugel: (Glut, verkohlt)
fn brandBei(d: vec3f) -> vec2f {
  let gx = (atan2(d.z, d.x) / 6.2831853 + 0.5) * f32(BNX) - 0.5; let gy = acos(clamp(d.y, -1.0, 1.0)) / 3.14159265 * f32(BNY) - 0.5;
  let ix = floor(gx); let iy = floor(gy); let fx = gx - ix; let fy = gy - iy;
  var s = vec2f(0.0);
  for (var k = 0; k < 4; k++) {
    let x = (i32(ix) + (k & 1) + BNX) % BNX; let y = clamp(i32(iy) + (k >> 1), 0, BNY - 1);
    s += brand[y * BNX + x] * select(1.0 - fx, fx, (k & 1) == 1) * select(1.0 - fy, fy, (k >> 1) == 1);
  }
  return s;
}
fn rotY(v: vec3f) -> vec3f { let c = cos(u.p1.x); let s = sin(u.p1.x); return vec3f(c * v.x + s * v.z, v.y, -s * v.x + c * v.z); }
// Ganzzahl-Streufunktion (eigene Fassung, wie lib/kern/streu.wgsl)
fn streu_u32(v: u32) -> u32 {
  var h = (v + 0x2f8d5b17u) * 0x7d2b9a4fu;
  h = (h ^ (h >> 15u)) * 0x4e91c6a3u;
  h = (h ^ (h >> 13u)) * 0xb36a8f2du;
  return h ^ (h >> 16u);
}
fn streu_3u(p: vec3u) -> u32 { return streu_u32(p.x + streu_u32(p.y + streu_u32(p.z))); }
fn streu_01(h: u32) -> f32 { return f32(h >> 8u) / 16777216.0; }   // obere 24 Bit → [0, 1), in f32 exakt
fn h31(p: vec3f) -> f32 { return streu_01(streu_3u(bitcast<vec3u>(vec3i(round(p))))); }   // p = ganzzahlige Gitterecke
fn vn(p: vec3f) -> f32 {   // Wertrauschen −1…1 (an Stelle von mx_noise_float)
  let i = floor(p); let f = fract(p); let w = f * f * (3.0 - 2.0 * f);
  let a = mix(mix(h31(i), h31(i + vec3f(1, 0, 0)), w.x), mix(h31(i + vec3f(0, 1, 0)), h31(i + vec3f(1, 1, 0)), w.x), w.y);
  let b = mix(mix(h31(i + vec3f(0, 0, 1)), h31(i + vec3f(1, 0, 1)), w.x), mix(h31(i + vec3f(0, 1, 1)), h31(i + vec3f(1, 1, 1)), w.x), w.y);
  return mix(a, b, w.z) * 2.0 - 1.0;
}
fn rnd(i: u32, k: u32) -> f32 { return streu_01(streu_u32(i * 5u + k)); }
`;

const BODEN = KOPF + /* wgsl */`
struct VO { @builtin(position) pos: vec4f, @location(0) n: vec3f, @location(1) w: vec3f, @location(2) d0: vec3f }
@vertex fn vs(@location(0) p: vec3f) -> VO {
  let w = rotY(p);
  return VO(u.vp * vec4f(w, 1.0), w, w, p);
}
@fragment fn fs(v: VO) -> @location(0) vec4f {
  let n = normalize(v.n); let l = normalize(u.sonne.xyz);
  let erde = mix(vec3f(0.012, 0.008, 0.004), vec3f(0.03, 0.05, 0.006), 0.5 + 0.5 * vn(v.w * 40.0));
  let licht = max(0.0, (dot(n, l) + 0.3) / 1.3) * 1.8 * u.p1.y + vec3f(0.02, 0.03, 0.05);
  let br = brandBei(normalize(v.d0));
  var c = mix(erde, vec3f(0.006, 0.005, 0.004), br.y) * licht * 0.8;
  c += vec3f(1.6, 0.32, 0.03) * br.x * (0.4 + 0.6 * max(vn(v.w * 22.0 + vec3f(0, u.sonne.w * 3.0, 0)), 0.0));
  return vec4f(c, 1.0);   // dunkel: darüber steht das Gras, der Grund scheint nur zwischen den Halmen durch
}`;

const HALME = KOPF + /* wgsl */`
const SEGS: u32 = ${SEGS}u;
struct VO { @builtin(position) pos: vec4f, @location(0) y: f32, @location(1) r: f32, @location(2) w: vec3f, @location(3) n: vec3f, @location(4) face: vec3f, @location(5) br: vec2f }
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  var tri = array<u32, 6>(0u, 1u, 2u, 1u, 3u, 2u);
  let id = (vi / 6u) * 2u + tri[vi % 6u];
  let y = f32(id / 2u) / f32(SEGS);
  let wq = 0.5 * (1.0 - y * y * 0.92);                  // zur Spitze verjüngt (GrassTiles _geometry)
  let sx = select(-wq, wq, (id % 2u) == 1u);
  let N = u.p1.z;
  // Fibonacci-Kugel, je Halm verrückt (Zufall r1, r2)
  let r1 = rnd(ii, 0u); let r2 = rnd(ii, 1u); let r3 = rnd(ii, 2u); let r4 = rnd(ii, 3u);
  let fi = f32(ii) + 0.5; let yy = 1.0 - 2.0 * fi / N; let rr = sqrt(max(0.0, 1.0 - yy * yy)); let phi = fi * 2.3999632;
  let n0 = rotY(vec3f(cos(phi) * rr, yy, sin(phi) * rr));
  let a1 = normalize(cross(n0, select(vec3f(0, 1, 0), vec3f(1, 0, 0), abs(n0.y) > 0.99))); let a2 = cross(n0, a1);
  let abst = sqrt(4.0 * 3.14159265 / N);
  let n = normalize(n0 + (a1 * (r1 - 0.5) + a2 * (r2 - 0.5)) * abst);
  let t1 = normalize(cross(n, select(vec3f(0, 1, 0), vec3f(1, 0, 0), abs(n.y) > 0.99))); let t2 = cross(n, t1);
  let br = brandBei(normalize(vec3f(cos(phi) * rr, yy, sin(phi) * rr)));
  let yaw = r1 * 6.2831853;
  let seite = t1 * cos(yaw) + t2 * sin(yaw); let front = cross(n, seite);
  let hoehe = u.p0.x * (1.0 + (r3 - 0.5) * u.p2.w) * (1.0 - 0.72 * br.y); let breite = u.p0.y * (1.0 + (r4 - 0.5) * 0.5);
  // Wind (Weltvektor, auf die Tangentialebene), Böe aus zwei Rauschlagen wie in GrassTiles
  let t = u.sonne.w; let wd = vec3f(cos(u.p2.x), 0.0, sin(u.p2.x));
  let pm = n * u.p2.z;
  let wp = pm * 0.25 - wd * t * 1.0;
  let n1 = vn(wp + vec3f(0, 0, t * 0.3)); let n2 = vn(wp * 2.7 + vec3f(n1, 0, t * 0.5));
  let boe = n1 * 0.7 + n2 * 0.3;
  let wind = u.p0.z;
  let push = boe * wind + wind * 0.35;
  let wt = wd - n * dot(wd, n);
  let bend = y * y / u.p1.w;
  let lean = u.p0.w * (r2 - 0.5) * 2.0;
  var fremd = vec3f(0.0);
  for (var k = 0u; k < u32(u.p3.x); k++) {
    let d = n - u.wa[k].xyz; let g = 1.0 - smoothstep(u.wa[k].w, u.wa[k].w + 0.8, length(d));
    var w = u.wb[k].xyz;
    if (u.wb[k].w > 0.0) { w += normalize(d + vec3f(1e-5)) * u.wb[k].w; }
    fremd += (w - n * dot(w, n)) * g * (0.75 + 0.25 * sin(u.sonne.w * 11.0 + r3 * 6.28));
  }
  let fl = length(fremd); if (fl > 1e-4) { fremd *= min(fl * 0.22, 1.6) / fl; }
  let seit = (wt * push + fremd) * bend * hoehe + front * lean * bend * hoehe;
  let py = y * hoehe - bend * length(seit) * 0.35;      // Längenausgleich wie GrassTiles: Halm wird beim Biegen nicht länger
  let wpos = n + seite * (sx * breite) + n * py + seit;
  return VO(u.vp * vec4f(wpos, 1.0), y, r3, wpos, n, front, br);
}
@fragment fn fs(v: VO) -> @location(0) vec4f {
  let y = v.y;
  var col = mix(vec3f(0.036, 0.074, 0.006), vec3f(0.223, 0.527, 0.002), y);               // Fuß #354d12 → Spitze #82c007 (linear)
  let nz = vn(v.w * 5.0) * 0.5 + 0.5;
  col = mix(col, vec3f(0.0065, 0.366, 0.0), nz * u.p2.y * 0.9);                             // Farbstreuung #13a300
  col *= mix(0.55, 1.0, y) * (0.75 + v.r * 0.5);                                           // AO am Fuß, Helligkeit je Halm
  let V = normalize(u.auge.xyz - v.w); let L = normalize(u.sonne.xyz);
  var f = normalize(v.face); if (dot(f, V) < 0.0) { f = -f; }
  let nn = normalize(mix(f, normalize(v.n), 0.45));
  let wrap = max(0.0, (dot(nn, L) + 0.5) / 1.5);
  let sonne = 1.4 * u.p1.y;
  let durch = pow(clamp(dot(V, -L), 0.0, 1.0), 4.0) * y * 0.6;                              // Durchscheinen gegen das Licht
  let hell = max(dot(normalize(v.n), L) + 0.25, 0.0);                                       // Nachtseite bleibt dunkel
  col = mix(col, vec3f(0.008, 0.006, 0.004), clamp(v.br.y * 1.2, 0.0, 1.0));
  var c = col * (vec3f(0.03, 0.045, 0.07) + sonne * wrap * clamp(hell * 2.0, 0.0, 1.0)) + col * sonne * durch * hell;
  let flacker = 0.55 + 0.45 * sin(u.sonne.w * 17.0 + v.r * 40.0 + y * 9.0);
  // Glutnester statt gleichmäßig gelber Fläche: wanderndes Rauschen, dazwischen verkohlte Halme
  let nest = smoothstep(0.02, 0.55, vn(v.w * 7.0 + vec3f(0.0, -u.sonne.w * 2.4, u.sonne.w * 0.9)));
  c += mix(vec3f(1.6, 0.18, 0.008), vec3f(4.2, 1.25, 0.08), y * nest) * v.br.x * flacker * nest * smoothstep(0.1, 1.0, y + v.r * 0.4);
  return vec4f(c, 1.0);
}`;

const STUFEN = { niedrig: { n: 60000, skala: 0.5 }, mittel: { n: 250000, skala: 0.75 }, hoch: { n: 600000, skala: 1 }, ultra: { n: 1400000, skala: 1 } };
const MSAA = 4;

export default {
  art: 'gras', name: 'Gras', faellt: true, radius: 1.5, platz: 2.2, verfahren: 'V-GRASS (Halme nach GrassTiles) + V-WIND + V-SSS-FOLIAGE',
  regler: [
    ['hoehe', 'Halmhöhe (m)', 0.05, 1.2, 0.01, 0.28, 'Länge der Halme in Metern (die Streuung je Halm kommt dazu).'],
    ['breite', 'Halmbreite (m)', 0.01, 0.15, 0.005, 0.035, 'Breite eines Halms am Fuß.'],
    ['dichte', 'Dichte', 0.05, 1, 0.05, 1, 'Anteil der Halmzahl der gewählten Qualitätsstufe. Weniger = lichter, schneller.'],
    ['wind', 'Wind', 0, 1.5, 0.05, 0.45, 'Stärke von Dauerwind und Böen (GrassTiles: wind).'],
    ['richtung', 'Windrichtung', 0, 1, 0.01, 0.1, 'Richtung des Windes in Umdrehungen (0…1).'],
    ['biegung', 'Ruheneigung', 0, 1, 0.05, 0.3, 'Wie schief die Halme von selbst stehen (GrassTiles: baseBend).'],
    ['steif', 'Steifigkeit', 0.3, 3, 0.05, 1, 'Höher = die Halme biegen sich weniger (GrassTiles: stiff).'],
    ['farbe', 'Farbstreuung', 0, 1, 0.05, 0.5, 'Wie stark das Grün von Fleck zu Fleck schwankt.'],
    ['licht', 'Licht', 0.2, 3, 0.05, 1, 'Helligkeit der Sonne auf dem Ball.'],
    ['drehung', 'Drehtempo', 0, 4, 0.05, 0.3, 'Wie schnell sich der Ball dreht.'],
    ['zuend', 'Zündtemperatur (K)', 450, 900, 5, 573, 'Ab dieser Temperatur eines Reizes erhitzt sich das Gras bis zum Entzünden (trockenes Pflanzenmaterial etwa 300 °C).'],
    ['ausbreitung', 'Brandausbreitung (×)', 0, 3, 0.1, 1, 'Wie schnell eine brennende Zelle ihre Nachbarn entzündet. 0 = nur direkt getroffene Stellen brennen.'],
    ['brenndauer', 'Brenndauer (s)', 1, 20, 0.5, 6, 'Wie lange eine Stelle brennt, bis nur Kohle bleibt.'],
  ],
  standard: { hoehe: 0.28, breite: 0.035, dichte: 1, wind: 0.45, richtung: 0.1, biegung: 0.3, steif: 1, farbe: 0.5, licht: 1, drehung: 0, zuend: 573, ausbreitung: 1, brenndauer: 6 },
  erzeuge(raum, vorgabe) { return new Grasball(raum, vorgabe, this); },
};

class Grasball {
  constructor(raum, vorgabe, modul) {
    this.brand = new Brand();
    this.raum = raum; this.dev = raum.gpu.device;
    this.art = 'gras'; this.name = vorgabe.name; this.id = vorgabe.id;
    this.pos = [...vorgabe.pos]; this.vel = [0, 0, 0]; this.start = [...vorgabe.pos];
    this.radius = 1.5; this.S = { ...modul.standard, ...vorgabe.S };
    this.stufe = 'global'; this.physik = true; this.t = Math.random() * 100; this.spin = 0; this.zuletzt = performance.now();
    this.bauePipelines();
  }
  bauePipelines() {
    const d = this.dev;
    const modul = (code, label) => { const m = d.createShaderModule({ label, code }); m.getCompilationInfo().then((i) => i.messages.filter((x) => x.type === 'error').forEach((x) => console.error(`${label}:`, x.lineNum, x.message))); return m; };
    const ziel = [{ format: 'rgba16float' }], tiefe = { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' }, ms = { count: MSAA };
    const mB = modul(BODEN, 'Grasball: Boden'), mH = modul(HALME, 'Grasball: Halme');
    this.pipeBoden = d.createRenderPipeline({ label: 'Grasball: Boden', layout: 'auto', multisample: ms, depthStencil: tiefe,
      vertex: { module: mB, entryPoint: 'vs', buffers: [{ arrayStride: 12, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }] }] },
      fragment: { module: mB, entryPoint: 'fs', targets: ziel } });
    this.pipeHalme = d.createRenderPipeline({ label: 'Grasball: Halme', layout: 'auto', multisample: ms, depthStencil: tiefe,
      vertex: { module: mH, entryPoint: 'vs' }, fragment: { module: mH, entryPoint: 'fs', targets: ziel }, primitive: { cullMode: 'none' } });
    this.ub = d.createBuffer({ label: 'Grasball: Werte', size: 288, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.bb = d.createBuffer({ label: 'Grasball: Brand', size: BRAND_NX * BRAND_NY * 8, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    const eintraege = [{ binding: 0, resource: { buffer: this.ub } }, { binding: 1, resource: { buffer: this.bb } }];
    this.bgBoden = d.createBindGroup({ layout: this.pipeBoden.getBindGroupLayout(0), entries: eintraege });
    this.bgHalme = d.createBindGroup({ layout: this.pipeHalme.getBindGroupLayout(0), entries: eintraege });
    // Bodenkugel (Radius 0,992, damit die Halmfüße darin stecken)
    const LON = 96, LAT = 48, v = [], idx = [];
    for (let j = 0; j <= LAT; j++) for (let i = 0; i <= LON; i++) {
      const th = j / LAT * Math.PI, ph = i / LON * Math.PI * 2;
      v.push(0.992 * Math.sin(th) * Math.cos(ph), 0.992 * Math.cos(th), 0.992 * Math.sin(th) * Math.sin(ph));
    }
    for (let j = 0; j < LAT; j++) for (let i = 0; i < LON; i++) { const a = j * (LON + 1) + i, b = a + LON + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    this.vb = d.createBuffer({ label: 'Grasball: Kugel', size: v.length * 4, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST }); d.queue.writeBuffer(this.vb, 0, new Float32Array(v));
    this.ib = d.createBuffer({ label: 'Grasball: Index', size: idx.length * 4, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST }); d.queue.writeBuffer(this.ib, 0, new Uint32Array(idx));
    this.nIdx = idx.length;
  }
  texturen(b, h) {
    const d = this.dev;
    if (this.b === b && this.h === h) return;
    this.aus?.destroy(); this.ms?.destroy(); this.tf?.destroy(); this.raum.kette.vergiss(this.aus);
    const nutz = GPUTextureUsage.RENDER_ATTACHMENT;
    this.aus = d.createTexture({ label: 'Grasball: Bild', size: [b, h], format: 'rgba16float', usage: nutz | GPUTextureUsage.TEXTURE_BINDING });
    this.ms = d.createTexture({ label: 'Grasball: MSAA', size: [b, h], format: 'rgba16float', sampleCount: MSAA, usage: nutz });
    this.tf = d.createTexture({ label: 'Grasball: Tiefe', size: [b, h], format: 'depth24plus', sampleCount: MSAA, usage: nutz });
    this.b = b; this.h = h;
  }
  /** Weltlage eines Punkts der unverdrehten Einheitskugel (gleiche Drehung wie rotY im Shader) */
  weltAus(d, faktor = 1) {
    const c = Math.cos(this.spin), s = Math.sin(this.spin), R = this.radius * faktor;
    return [this.pos[0] + (c * d[0] + s * d[2]) * R, this.pos[1] + d[1] * R, this.pos[2] + (-s * d[0] + c * d[2]) * R];
  }
  reize() {
    const l = [{ a: [...this.pos], r: 0.97 * this.radius, fest: true }];
    for (const h of this.brand.herde()) {
      const p = this.weltAus(h.d, 1.1);
      l.push({ a: p, b: [p[0], p[1] + 0.9, p[2]], r: this.radius * Math.min(0.15 + 0.05 * Math.sqrt(h.zellen), 0.6), T: 1100, wind: [0, 1.5, 0] });
    }
    return l;
  }
  anzuenden() { this.brand.zuende(); this.raum.menueNeu?.(); }
  get aktionen() { return [{ name: 'Anzünden', tat: () => this.anzuenden() }, { name: 'Neues Gras', tat: () => this.brand.neu() }]; }
  stats() { const b = this.brand.zahlen(); return b.brennt ? `brennt: ${b.brennt} Zellen · verkohlt ${b.kohle} %` : b.kohle ? `verkohlt ${b.kohle} %` : 'grün'; }
  neuAufsetzen() { this.brand.neu(); this.pos = [...this.start]; this.vel = [0, 0, 0]; this.t = Math.random() * 100; }
  setze() { /* Regler wirken beim nächsten Bild */ }
  zeichne(enc, k, W, H) {
    const jetzt = performance.now(), dt = Math.min(0.05, (jetzt - this.zuletzt) / 1000); this.zuletzt = jetzt;
    const st = STUFEN[this.stufe === 'global' ? this.raum.stufe : this.stufe], S = this.S, R = this.radius;
    this.texturen(Math.max(16, Math.round(W * st.skala)), Math.max(16, Math.round(H * st.skala)));
    if (this.physik) { this.t += dt; this.spin += dt * 0.15 * S.drehung; }
    const reize = this.physik ? this.raum.reizeFuer(this.pos, [R * 1.5, R * 1.5, R * 1.5], 8) : [];
    if (this.physik) this.brand.schritt(dt, reize, (d) => this.weltAus(d, 1.05), S, R, abstand);
    this.dev.queue.writeBuffer(this.bb, 0, this.brand.bild);
    const winde = reize.filter((z) => !z.fest && (z.druck || z.wind)).slice(0, 4);
    const wf = new Float32Array(36); wf[0] = winde.length;
    winde.forEach((z, i) => {
      const m = z.b ? z.a.map((x, k) => (x + z.b[k]) / 2) : z.a;
      wf.set([(m[0] - this.pos[0]) / R, (m[1] - this.pos[1]) / R, (m[2] - this.pos[2]) / R, z.r / R], 4 + i * 4);
      wf.set([...(z.wind ?? [0, 0, 0]), z.druck ?? 0], 20 + i * 4);
    });
    this.dev.queue.writeBuffer(this.ub, 144, wf);
    const c = [this.pos[0] - k.pos[0], this.pos[1] - k.pos[1], this.pos[2] - k.pos[2]];
    const kam = instanzKamera(c, R, k.vor, k.oben, k.fov, k.aspekt);
    const n = Math.max(1000, Math.round(st.n * S.dichte));
    this.dev.queue.writeBuffer(this.ub, 0, new Float32Array([
      ...kam.vp, ...kam.auge, 0, ...this.raum.sonne, this.t,
      S.hoehe / R, S.breite / R, S.wind, S.biegung,
      this.spin, S.licht, n, S.steif,
      S.richtung * Math.PI * 2, S.farbe, R, 0.5,
    ]));
    const p = enc.beginRenderPass({
      label: 'Grasball',
      colorAttachments: [{ view: this.ms.createView(), resolveTarget: this.aus.createView(), clearValue: { r: 0, g: 0, b: 0, a: 0 }, loadOp: 'clear', storeOp: 'discard' }],
      depthStencilAttachment: { view: this.tf.createView(), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'discard' },
    });
    p.setPipeline(this.pipeBoden); p.setBindGroup(0, this.bgBoden); p.setVertexBuffer(0, this.vb); p.setIndexBuffer(this.ib, 'uint32'); p.drawIndexed(this.nIdx);
    p.setPipeline(this.pipeHalme); p.setBindGroup(0, this.bgHalme); p.draw(SEGS * 6, n);
    p.end();
    return this.aus;
  }
  frei() { this.aus?.destroy(); this.ms?.destroy(); this.tf?.destroy(); this.vb?.destroy(); this.ib?.destroy(); this.ub?.destroy(); this.bb?.destroy(); this.raum.kette.vergiss(this.aus); }
}
