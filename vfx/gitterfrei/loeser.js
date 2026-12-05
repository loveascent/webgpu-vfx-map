// Kopie aus PyroLiquid public/pyro/frei/loeser.js für die VFX-Karte. Geändert: kein Warten im Bildpfad (alle CPU-Auslesen im Hintergrund),
// ohne eigenen Boden/Himmel, Ausgabe rgba16float, Puffer/Texturen werden wiederverwendet, Shader-Pfade für werkzeug/export.mjs ausgeschrieben.
// loeser.js (gitterfrei) – Schrittfolge: Einströmen → Wirbel-Summe → Halbschritt → Wirbel-Summe → ganzer Schritt; Stoffteilchen mit derselben Summe.
// Kein Gitter, keine Zellen, keine Suchraster: alle Summen laufen über alle Teilchen (O(N²) auf der GPU).
import { leuchtTabelle } from '../pyro/planck.js';

export const S = { STRECK: 1, RVPM: 2, BAROG: 4, BAROA: 8, AUSD: 16, PSEW: 32, PSEG: 64, ERHALT: 128, STRAHL: 256, TRANS: 512, AUSRICHT: 1024, FEIN: 2048, HAUT: 4096, FLAMME: 8192, KONF: 16384 };
const DATEIEN = {
  'wirbel.wgsl': new URL('./wirbel.wgsl', import.meta.url), 'schritt.wgsl': new URL('./schritt.wgsl', import.meta.url), 'fest.wgsl': new URL('./fest.wgsl', import.meta.url),
  'licht.wgsl': new URL('./licht.wgsl', import.meta.url), 'bild.wgsl': new URL('./bild.wgsl', import.meta.url), 'post.wgsl': new URL('./post.wgsl', import.meta.url),
  'flaeche.wgsl': new URL('./flaeche.wgsl', import.meta.url), 'schatten.wgsl': new URL('./schatten.wgsl', import.meta.url), 'kompakt.wgsl': new URL('./kompakt.wgsl', import.meta.url),
};
const lade = async (n) => { const r = await fetch(DATEIEN[n]); if (!r.ok) throw new Error(n); return r.text(); };
// wiederholbarer Zufall (Rechenfolge = mulberry32, gemeinfrei: fremde Vorlage)
export const zufall = (s) => () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const kreuz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };

export class Frei {
  constructor(d, p) {
    this.d = d; this.p = p; this.nE = 0; this.nM = 0; this.zeit = 0; this.schritte = 0; this.rest = p.duesen.map(() => 0);
    this.r = zufall(p.saat ?? 1);
    // Einström-Turbulenz: Zufalls-Fourier-Moden, divergenzfrei (BR07 Gl. 1, gitterfrei)
    const r = zufall((p.saat ?? 1) * 7919 + 13);
    this.moden = p.duesen.map((du) => Array.from({ length: 28 }, (_, n) => {
      const ct = 2 * r() - 1, st = Math.sqrt(1 - ct * ct), ph = 2 * Math.PI * r(), k = [st * Math.cos(ph), st * Math.sin(ph), ct];
      const a = norm(kreuz(k, [r() - 0.5, r() - 0.5, r() - 0.5])), l = du.a * (p.turbL ?? 1) * 2 ** (0.5 - (n % 7) * 0.4);
      return { k: k.map((v) => (2 * Math.PI * v) / l), a, l, f: 2 * Math.PI * r(), A: (l / du.a) ** (1 / 3) };
    }));
  }
  frei() { for (const b of this.alle ?? []) b.destroy(); for (const t of [...Object.values(this.G ?? {}).flat(), this.H, this.B1, this.B2]) t?.destroy?.(); this.UB?.destroy(); }
  puffer(n, b) { const q = this.d.createBuffer({ label: n, size: Math.ceil(b / 16) * 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC }); (this.alle ??= []).push(q); return q; }
  async init(fmt) {
    const d = this.d, p = this.p; this.maxE = p.maxE; this.maxM = p.maxM;
    this.E = [0, 1, 2].map((i) => this.puffer('E' + i, p.maxE * 96)); this.A = this.puffer('A', p.maxE * 96);
    this.M = [0, 1, 2].map((i) => this.puffer('M' + i, p.maxM * 32)); this.RB = this.puffer('R', p.maxM * 16); this.IB = this.puffer('I', p.maxM * 4);
    this.VB = this.puffer('V', Math.max(p.verdecker ?? 40000, 12000) * 16); this.LB = this.puffer('L', 48 + 2048); this.KB = this.puffer('K', 112 + 80 * 16 + 128);
    const lut = leuchtTabelle(p.weiss ?? 5772); this.lut = lut; this.LUT = this.puffer('LUT', lut.daten.byteLength);
    // Emission auf Leuchtdichte 1 bei T_ref normiert (nur relative Helligkeit zählt)
    const ref = lut.daten[Math.round((p.Tref ?? 2000) / lut.dT) * 4 + 3]; const nd = lut.daten.map((v) => v / ref); d.queue.writeBuffer(this.LUT, 0, nd);
    const fest = await lade('fest.wgsl'), FK = p.fest ?? { FEST: 0 };
    const mod = async (n) => { const m = d.createShaderModule({ code: (['wirbel.wgsl', 'schritt.wgsl', 'schatten.wgsl'].includes(n) ? fest : '') + await lade(n), label: n }); const i = await m.getCompilationInfo(); const f = i.messages.filter((x) => x.type === 'error'); if (f.length) throw new Error(n + ': ' + f.map((x) => x.lineNum + ' ' + x.message).join(' | ')); return m; };
    const [W, T, L, B, Po, Fl, Sc, Ko] = await Promise.all(['wirbel.wgsl', 'schritt.wgsl', 'licht.wgsl', 'bild.wgsl', 'post.wgsl', 'flaeche.wgsl', 'schatten.wgsl', 'kompakt.wgsl'].map(mod));
    this.kompaktAnlegen(Ko);
    { // Flüssigkeitsoberfläche
      const VF = 3, tx = { sampleType: 'unfilterable-float' };
      this.lf = d.createBindGroupLayout({ entries: [{ binding: 0, visibility: VF, buffer: { type: 'read-only-storage' } }, { binding: 1, visibility: VF, buffer: { type: 'read-only-storage' } }, { binding: 2, visibility: VF, texture: tx }, { binding: 3, visibility: 2, texture: tx }, { binding: 4, visibility: 2, texture: tx }] });
      const pl = d.createPipelineLayout({ bindGroupLayouts: [this.lf] }), add = { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: { srcFactor: 'one', dstFactor: 'one' } }, strip = { topology: 'triangle-strip' };
      const rp = (v, f, t, x = {}) => d.createRenderPipeline({ layout: pl, vertex: { module: Fl, entryPoint: v }, fragment: { module: Fl, entryPoint: f, targets: t }, ...x });
      this.fA = rp('vs', 'start', [{ format: 'rgba32float' }], { primitive: strip, depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' } });
      this.fB = rp('vb3', 'summe', [{ format: 'rgba16float', blend: add }, { format: 'rgba16float', blend: add }], { primitive: strip });
      this.fN = rp('vv', 'newton', [{ format: 'rgba32float' }]); this.fS = rp('vv', 'schicht', [{ format: 'rgba32float' }]); this.fM = rp('vv', 'misch', [{ format: 'rgba32float' }]);
      this.ls = d.createBindGroupLayout({ entries: [{ binding: 0, visibility: 4, buffer: { type: 'read-only-storage' } }, { binding: 1, visibility: 4, buffer: { type: 'read-only-storage' } }, { binding: 2, visibility: 4, texture: tx }, { binding: 3, visibility: 4, texture: tx }, { binding: 4, visibility: 4, texture: tx }, { binding: 5, visibility: 4, buffer: { type: 'read-only-storage' } }, { binding: 6, visibility: 4, storageTexture: { format: 'rgba16float', access: 'write-only' } }, { binding: 7, visibility: 4, buffer: { type: 'uniform', hasDynamicOffset: true } }] });
      this.pS = d.createComputePipeline({ layout: d.createPipelineLayout({ bindGroupLayouts: [this.ls] }), compute: { module: Sc, entryPoint: 'licht', constants: FK } });
      this.KF = this.puffer('KF', 80); this.SB = this.puffer('SB', 144 + 2048);
    }
    const bl = (typen, v = GPUShaderStage.COMPUTE) => d.createBindGroupLayout({ entries: typen.map((t, i) => ({ binding: i, visibility: v, buffer: { type: t === 'u' ? 'uniform' : t === 'r' ? 'read-only-storage' : 'storage', hasDynamicOffset: t === 'u' } })) });
    this.lw = bl(['u', 'r', 'w', 'r', 'r', 'w']); this.lt = bl(['u', 'r', 'r', 'r', 'w']); this.ll = bl(['r', 'r', 'r', 'w']);
    const cp = (l, m, e, k) => d.createComputePipeline({ layout: d.createPipelineLayout({ bindGroupLayouts: [l] }), compute: { module: m, entryPoint: e, constants: m.label === 'licht.wgsl' ? k : { ...k, ...(e === 'elemente' ? {} : FK) } } });
    this.pE = cp(this.lw, W, 'elemente'); this.pM = [0.5, 1].map((a) => cp(this.lw, W, 'stoff', { ANTEIL: a })); this.pT = [0.5, 1].map((a) => cp(this.lt, T, 'main', { ANTEIL: a })); this.pL = cp(this.ll, L, 'licht');
    this.lb = bl(['r', 'r', 'r', 'r', 'r'], GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT);
    const pl = d.createPipelineLayout({ bindGroupLayouts: [this.lb] }), hdr = 'rgba16float';
    const bo = { color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' } };
    const ds = (w) => ({ format: 'depth32float', depthWriteEnabled: w, depthCompare: 'always' });
    this.rS = d.createRenderPipeline({ layout: pl, vertex: { module: B, entryPoint: 'vs' }, fragment: { module: B, entryPoint: 'fs', targets: [{ format: hdr, blend: bo }] }, primitive: { topology: 'triangle-strip' } });
    this.lp = d.createBindGroupLayout({ entries: [{ binding: 0, visibility: 2, texture: {} }, { binding: 1, visibility: 2, buffer: {} }, { binding: 2, visibility: 2, texture: {} }, { binding: 3, visibility: 2, sampler: {} }] });
    const plp = d.createPipelineLayout({ bindGroupLayouts: [this.lp] });
    this.rBl = d.createRenderPipeline({ layout: plp, vertex: { module: Po, entryPoint: 'vb' }, fragment: { module: Po, entryPoint: 'blur', targets: [{ format: hdr }] } });
    this.rP = d.createRenderPipeline({ layout: plp, vertex: { module: Po, entryPoint: 'vb' }, fragment: { module: Po, entryPoint: 'fs', targets: [{ format: fmt }] } });
    this.sam = d.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    this.UB = d.createBuffer({ size: 256 * 8192, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    // Düsenmonopol: abgeschnittene Wirbelröhre = fehlende Quelle Q = U π a² am Austritt, auf Vogel-Punkte verteilt [A: Ende einer halbunendlichen Röhre ist ein Monopol]
    const f = []; for (const du of p.duesen) { const n = 60, { e1, e2 } = this.achsen(du); for (let i = 0; i < n; i++) { const q = du.a * Math.sqrt((i + 0.5) / n), w = i * 2.39996323; f.push([...du.c.map((c, k) => c + q * (Math.cos(w) * e1[k] + Math.sin(w) * e2[k])), du, n]); } }
    this.nQ = f.length; this.quellen = f; const a = new Float32Array(f.length * 24);
    f.forEach(([x, y, z], i) => a.set([x, y, z, p.h * 1.5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1], i * 24));
    for (const e of this.E) d.queue.writeBuffer(e, 0, a); this.nE = f.length;
    if (p.fest?.FEST) { const r = randpunkte(p.fest, p.randabstand ?? 0.6), b = new Float32Array(r.length * 24); r.forEach((q, i) => b.set([...q.x, 0.6 * Math.sqrt(q.A), 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, ...q.n, q.A], i * 24)); for (const e of this.E) d.queue.writeBuffer(e, this.nE * 96, b); this.nE += r.length; this.nR = r.length; }
    if (p.fest?.FEST) { // Messpunkte an den Abrisskanten (feste Elemente ohne Wirkung; ihre Geschwindigkeit u steht nach jedem Schritt im Puffer A)
      this.kanten = kanten(p.fest, p.h); const b = new Float32Array(this.kanten.length * 24); this.kanten.forEach((q, i) => b.set([...q.mess, p.h, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0], i * 24));
      this.kStart = this.nE; for (const e of this.E) d.queue.writeBuffer(e, this.nE * 96, b); this.nE += this.kanten.length; }
    this.fix = this.nE;
  }
  achsen(du) { const d = norm(du.d), e1 = norm(kreuz(Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], d)); return { d, e1, e2: kreuz(d, e1) }; }
  U(du, t) { const r = this.p.rampe ?? 0.05; return du.U * Math.min(1, t / r) * (t < (du.ende ?? 1e9) ? 1 : 0); }
  // Einströmen: je Scheibe der Dicke h ein Vogel-Muster (gitterfrei), Γ = V·U'(r) (e_r×d) (Rotation des Strahlprofils), Wärme ΔT, Einström-Turbulenz
  einstroemen(dt) {
    const p = this.p, h = p.h, els = [], mks = [];
    p.duesen.forEach((du, j) => {
      const Uj = this.U(du, this.zeit), { d, e1, e2 } = this.achsen(du), dl = (p.schichtdicke ?? 0.7) * h;
      this.rest[j] += (Uj * dt) / h;
      while (this.rest[j] >= 1) {
        this.rest[j] -= 1;
        const R = du.a + 1.5 * h, n = Math.round((Math.PI * R * R) / (h * h)), w0 = this.r() * 6.2832;
        for (let i = 0; i < n; i++) {
          const q = R * Math.sqrt((i + 0.5) / n), w = w0 + i * 2.39996323, er = [0, 1, 2].map((k) => Math.cos(w) * e1[k] + Math.sin(w) * e2[k]);
          const s = Math.tanh((q - du.a) / dl), prof = 0.5 * (1 - s), dU = (-0.5 * Uj * (1 - s * s)) / dl;         // U(r) = U/2 (1 − tanh((r−a)/δ))
          const ax = (this.rest[j] + (this.r() - 0.5) * 0.9) * h, x = du.c.map((c, k) => c + q * er[k] + ax * d[k]);
          if (x[1] < 0.02) continue;
          const V = h * h * h * Math.max(prof, 0.15), g = kreuz(er, d).map((v) => v * dU * h * h * h);
          // ω' = ∇×u' der Einström-Turbulenz, u' = I·U·Σ A a sin(k·x − k·d U t)
          const I = p.turb ?? 0.1;
          for (const m of this.moden[j]) { const ph = m.k[0] * x[0] + m.k[1] * x[1] + m.k[2] * x[2] - (m.k[0] * d[0] + m.k[1] * d[1] + m.k[2] * d[2]) * this.weg[j] + m.f, c = Math.cos(ph) * I * Uj * m.A * 0.35 * prof * h ** 3, ka = kreuz(m.k, m.a); for (let k = 0; k < 3; k++) g[k] += ka[k] * c; }
          els.push(...x, p.sigma * h, ...g, V, du.dT * prof, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
        }
        const nm = p.markerJeScheibe || 1e-9, lagen = p.markerJeScheibe ? Math.max(1, Math.round(h / (Math.PI * du.a * du.a * h / nm) ** (1 / 3))) : 0, nl = lagen ? Math.round(nm / lagen) : 0;
        for (let la = 0; la < lagen; la++) { const wl = this.r() * 6.2832;
          for (let i = 0; i < nl; i++) { const q = du.a * Math.sqrt((i + 0.5) / nl), w = wl + i * 2.39996323, ax = (this.rest[j] + (la + 0.5) / lagen - 0.5) * h;
            const x = du.c.map((c, k) => c + q * (Math.cos(w) * e1[k] + Math.sin(w) * e2[k]) + ax * d[k]); if (x[1] < 0.02) continue; mks.push(...x, du.dT, 0, this.r(), 1, 0); } }
        this.weg[j] += h;
      }
    });
    const d = this.d;
    if (els.length && this.nE + els.length / 24 <= this.maxE) { const a = new Float32Array(els); for (const e of this.E) d.queue.writeBuffer(e, this.nE * 96, a); this.nE += els.length / 24; }
    if (mks.length && this.nM + mks.length / 8 <= this.maxM) { const a = new Float32Array(mks); for (const m of this.M) d.queue.writeBuffer(m, this.nM * 32, a); this.nM += mks.length / 8; }
    // Monopolstärke folgt U(t)
    const q = new Float32Array(this.nQ * 24); this.quellen.forEach(([x, y, z, du, n], i) => q.set([x, y, z, p.h * 1.5, 0, 0, 0, 0, 0, 0, (this.U(du, this.zeit) * Math.PI * du.a ** 2 * (p.monopol ?? 1)) / n, 0, 0, 0, 0, 1], i * 24));
    for (const e of this.E) d.queue.writeBuffer(e, 0, q);
  }
  bg(l, u, bufs) { return this.d.createBindGroup({ layout: l, entries: bufs.map((b, i) => ({ binding: i, resource: b === 'u' ? { buffer: this.UB, size: 96 } : { buffer: b } })) }); }
  // Parametersatz Nr. k in den Uniform-Ring schreiben
  par(k, start, anzahl, dt) { const p = this.p, b = new ArrayBuffer(96), u = new Uint32Array(b), f = new Float32Array(b);
    u.set([this.nE, start, anzahl, p.schalter], 0); f.set([dt, this.zeit, p.T0 ?? 290, p.boden === false ? 0 : 1], 4); f.set([p.sigMin ?? 0.6, -(p.g ?? 9.81), 0, p.sigma * p.h], 8); f.set([p.Cs ?? 0.17, 0.2, p.cT ?? 3000, p.Tmax ?? 1900, (p.konf ?? 0.5), 0, 0, 0, p.Zst ?? 0.35, p.misch ?? 0.9, p.dTstrahl ?? 1750, p.dTadiabat ?? 2150], 12); this.d.queue.writeBuffer(this.UB, k * 256, b); return k * 256; }
  // P17 ABRISS (Kutta-Bedingung): an scharfen Kanten fließt Zirkulation mit dΓ/dt = ½U² ab (Schlauchmodell, Didden 1979; wie am Düsenrand U'(r) → ½U²), Richtung = Kante
  abriss(T) {
    // nicht auf die GPU warten – Auslese läuft im Hintergrund, Kantenwerte stammen aus dem vorigen fertigen Auslesen; T = Zeit seit der letzten Auswertung (Integral bleibt gleich)
    const n = this.kanten.length, d = this.d; if (!this.kSt) { this.kSt = { b: d.createBuffer({ label: 'kanten', size: n * 96, usage: 1 | 8 }), busy: false, fertig: null }; (this.alle ??= []).push(this.kSt.b); }
    const K = this.kSt, a = K.fertig; K.fertig = null;
    if (!K.busy) { K.busy = true; const e = d.createCommandEncoder(); e.copyBufferToBuffer(this.A, this.kStart * 96, K.b, 0, n * 96); d.queue.submit([e.finish()]);
      K.b.mapAsync(1).then(() => { K.fertig = new Float32Array(K.b.getMappedRange().slice(0)); K.b.unmap(); K.busy = false; }).catch(() => { K.busy = false; }); }
    if (!a) return;
    T = Math.min(this.zeit - (this.tAbr ?? this.zeit - T), 0.5); this.tAbr = this.zeit;
    const els = [], h = this.p.h;
    this.kanten.forEach((k, i) => { const U = Math.min(Math.max(a[i * 24] * k.t[0] + a[i * 24 + 1] * k.t[1] + a[i * 24 + 2] * k.t[2], 0), 2 * this.p.duesen[0].U); if (U < 2) return;
      const C = 0.5 * (this.p.kutta ?? 1) * U * U * T * k.len; els.push(k.x[0] + 0.5 * U * T * k.t[0], k.x[1], k.x[2] + 0.5 * U * T * k.t[2], this.p.sigma * h, k.r[0] * C, k.r[1] * C, k.r[2] * C, 0.02 * h ** 3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0); });
    const f = new Float32Array(els); if (els.length && this.nE + els.length / 24 < this.maxE) { for (const b of this.E) this.d.queue.writeBuffer(b, this.nE * 96, f); this.nE += els.length / 24; this.nAbriss = (this.nAbriss ?? 0) + els.length / 24; }
  }
  schritt(dt) {
    const d = this.d; this.weg ??= this.p.duesen.map(() => 0);
    this.einstroemen(dt); if (this.nE <= this.fix) { this.zeit += dt; this.schritte++; return; }
    const [E0, E1, E2] = this.E, [M0, M1, M2] = this.M;
    const par = (N, proDispatch) => { const r = []; for (let s = 0; s < N; s += proDispatch) r.push([s, Math.min(proDispatch, N - s)]); return r; };
    // live (Raum, Live-Seite): ein Dispatch über alle Elemente statt 32-Gruppen-Häppchen (Häppchen lasten die RTX 5080 nur zu ~10 % aus, gemessen 24.11.2026); Prüfläufe behalten die kleinen Übergaben
    const stueck = Math.max(64, Math.floor((this.p.live ? 4e9 : (this.p.budget ?? 1e8)) / (2 * this.nE) / 64) * 64);
    let k = 0; const eT = par(this.nE, stueck).map(([s, n]) => [this.par(k++, s, n, dt), n]), mT = par(this.nM, stueck).map(([s, n]) => [this.par(k++, s, n, dt), n]); const o0 = this.par(k++, 0, this.nE, dt);
    if (k > 8190) throw new Error('Uniform-Ring voll');
    const wg = (n) => Math.ceil(n / 64), jeUe = this.p.jeUebergabe ?? 2; let e = null, c = null, z = 0;
    const raus = () => { if (!c) return; c.end(); d.queue.submit([e.finish()]); c = null; z = 0; };
    const tue = (pipe, b, o, n) => { if (!c) { e = d.createCommandEncoder(); c = e.beginComputePass(); } c.setPipeline(pipe); c.setBindGroup(0, b, [o]); c.dispatchWorkgroups(wg(n)); if (++z >= jeUe) raus(); };
    const stufe = (Eq, En, Mq, Mn, i) => {
      const bw = this.bg(this.lw, 1, ['u', Eq, this.A, M0, Mq, Mn]), bt = this.bg(this.lt, 1, ['u', E0, Eq, this.A, En]);
      for (const [o, n] of eT) tue(this.pE, bw, o, n);
      for (const [o, n] of mT) tue(this.pM[i], bw, o, n);
      tue(this.pT[i], bt, o0, this.nE);
    };
    stufe(E0, E1, M0, M1, 0);                            // Halbschritt
    stufe(E1, E2, M1, M2, 1);                            // ganzer Schritt mit Ableitungen aus der Mitte
    raus();
    this.E = [E2, E1, E0]; this.M = [M2, M1, M0];
    this.zeit += dt; this.schritte++;
    if (this.kanten && this.p.kutta !== 0 && this.schritte % 4 === 0) this.abriss(4 * dt);
  }
  // GPU-Auswahl der sichtbaren Elemente (kompakt.wgsl) + Hintergrund-Auslese für die CPU-Teile (Verdecker, Feuerlichter): CPU sieht den Stand des vorigen Bildes, die GPU zeichnet den aktuellen
  kompaktAnlegen(m) {
    const d = this.d, p = this.p, S = GPUShaderStage.COMPUTE;
    this.lk = d.createBindGroupLayout({ entries: [{ binding: 0, visibility: S, buffer: { type: 'read-only-storage' } }, { binding: 1, visibility: S, buffer: { type: 'storage' } }, { binding: 2, visibility: S, buffer: { type: 'storage' } }, { binding: 3, visibility: S, buffer: { type: 'uniform' } }] });
    this.pK = d.createComputePipeline({ layout: d.createPipelineLayout({ bindGroupLayouts: [this.lk] }), compute: { module: m, entryPoint: 'main' } });
    this.MD = this.puffer('MD', p.maxE * 32);
    this.IND = d.createBuffer({ label: 'IND', size: 16, usage: GPUBufferUsage.INDIRECT | GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST });
    this.KP = d.createBuffer({ label: 'KP', size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.stage = [0, 1].map(() => ({ b: d.createBuffer({ label: 'stage', size: 16 + p.maxE * 32, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }), busy: false }));
    this.alle.push(this.IND, this.KP, ...this.stage.map((s) => s.b));
  }
  kompakt(Vm) {
    const d = this.d;
    const n = this.nE - this.fix;
    d.queue.writeBuffer(this.IND, 0, new Uint32Array([4, 0, 0, 0]));
    const pa = new ArrayBuffer(16); new Uint32Array(pa).set([this.fix, this.nE]); new Float32Array(pa).set([Vm], 2); d.queue.writeBuffer(this.KP, 0, pa);
    const bgk = d.createBindGroup({ layout: this.lk, entries: [this.E[0], this.MD, this.IND, this.KP].map((b, i) => ({ binding: i, resource: { buffer: b } })) });
    const e = d.createCommandEncoder();
    if (n > 0) { const c = e.beginComputePass(); c.setPipeline(this.pK); c.setBindGroup(0, bgk); c.dispatchWorkgroups(Math.ceil(n / 64)); c.end(); }
    const st = n > 0 ? this.stage.find((s) => !s.busy) : null, bytes = 16 + n * 32;
    if (st) { st.busy = true; e.copyBufferToBuffer(this.IND, 0, st.b, 0, 16); e.copyBufferToBuffer(this.MD, 0, st.b, 16, n * 32); }
    d.queue.submit([e.finish()]);
    if (st) st.b.mapAsync(GPUMapMode.READ, 0, bytes).then(() => { const a = st.b.getMappedRange(0, bytes), N = new Uint32Array(a, 0, 4)[1], raw = new Float32Array(a.slice(16, 16 + N * 32)), slot = new Int32Array(n).fill(-1), mk = new Float32Array(N * 8); for (let j = 0; j < N; j++) slot[raw[j * 8 + 5] - this.fix] = j; let c = 0; for (let q = 0; q < n; q++) if (slot[q] >= 0) mk.set(raw.subarray(slot[q] * 8, slot[q] * 8 + 8), 8 * c++); this.pre = { N, mk }; st.b.unmap(); st.busy = false; }).catch(() => { st.busy = false; });
    return this.pre ?? { N: 0, mk: new Float32Array(8) };
  }
  // Stoffteilchen im Hintergrund auslesen: die CPU sieht den letzten fertigen Stand, die GPU zeichnet den aktuellen
  markerAuslese() {
    const d = this.d; this.mA ??= { b: null, busy: false, fertig: null }; const A = this.mA, n = this.nM;
    if (!A.busy && n > 0) { A.busy = true; if (!A.b) { A.b = d.createBuffer({ label: 'marker-auslese', size: this.maxM * 32, usage: 1 | 8 }); this.alle.push(A.b); }
      const e = d.createCommandEncoder(); e.copyBufferToBuffer(this.M[0], 0, A.b, 0, n * 32); d.queue.submit([e.finish()]);
      A.b.mapAsync(1, 0, n * 32).then(() => { A.fertig = { N: n, mk: new Float32Array(A.b.getMappedRange(0, n * 32).slice(0)) }; A.b.unmap(); A.busy = false; }).catch(() => { A.busy = false; }); }
    return A.fertig ?? { N: 0, mk: new Float32Array(8) };
  }
  // 16-Byte-Uniforms der Nachbearbeitung: je Platz ein Puffer, wiederverwendet
  klein(i, a) { const d = this.d; this.uP ??= []; if (!this.uP[i]) { this.uP[i] = d.createBuffer({ size: 16, usage: 64 | 8 }); this.alle.push(this.uP[i]); } d.queue.writeBuffer(this.uP[i], 0, new Float32Array(a)); return this.uP[i]; }

  // ---------- Bild ----------
  zeichne(ctx, kam, opt) {
    const d = this.d, p = this.p, W = ctx.canvas.width, H = ctx.canvas.height;
    const { mk, N } = this.markerAuslese();
    const tiefe = new Float32Array(N), vor = kam.vor; for (let i = 0; i < N; i++) tiefe[i] = (mk[i * 8] - kam.pos[0]) * vor[0] + (mk[i * 8 + 1] - kam.pos[1]) * vor[1] + (mk[i * 8 + 2] - kam.pos[2]) * vor[2];
    const ix = radix(tiefe); d.queue.writeBuffer(this.IB, 0, ix);
    // Volumen je Stoffteilchen aus der Einströmung: Scheibenvolumen / Anzahl; s ≈ Abstand der Teilchen
    const du = p.duesen[0], Vm = (Math.PI * du.a ** 2 * p.h * (du.halb ? 1 : 1)) / p.markerJeScheibe, s = (p.sMarker ?? 0.75) * Vm ** (1 / 3), st = opt.sigmaT;
    // Verdecker: Zufallsauswahl der Stoffteilchen mit entsprechend größerem Gewicht
    const nV = Math.min(p.verdecker ?? 40000, N), schr = N / Math.max(nV, 1), v = new Float32Array(nV * 4), sV = (p.sVerd ?? 0.6) * (Vm * schr) ** (1 / 3);
    for (let i = 0; i < nV; i++) { const j = Math.floor((i + this.r()) * schr); v.set([mk[j * 8], mk[j * 8 + 1], mk[j * 8 + 2], sV], i * 4); }
    d.queue.writeBuffer(this.VB, 0, v);
    // Feuerpunkte: heiße Stoffteilchen zu wenigen Punktlichtern zusammengefasst (k-Mittel, gitterfrei), Stärke = Σ Emission
    const feuer = this.feuer(mk, N, opt.nFeuer ?? 24, opt, Vm);
    const lichter = [...opt.lichter, ...feuer];
    const L = new ArrayBuffer(48 + 2048), lu = new Uint32Array(L), lf = new Float32Array(L);
    const schreibeL = (start, n) => { lu.set([nV, start, n, lichter.length], 0); lf.set([st * Vm * schr, sV, opt.hg ?? 0.2, opt.albedo], 4); lf.set([...kam.pos, 0], 8);
      lichter.forEach((l, i) => { lf.set([...l.x, l.punkt ? 1 : 0], 12 + i * 4); lf.set([...l.f, l.r ?? 3], 12 + 256 + i * 4); }); d.queue.writeBuffer(this.LB, 0, L); };
    const bl = d.createBindGroup({ layout: this.ll, entries: [this.LB, this.VB, this.M[0], this.RB].map((b, i) => ({ binding: i, resource: { buffer: b } })) });
    const stueck = Math.max(2048, Math.floor(6e9 / Math.max(nV, 1) / lichter.length * 4));
    for (let o = 0; o < N; o += stueck) { const n = Math.min(stueck, N - o); schreibeL(o, n); const e = d.createCommandEncoder(), c = e.beginComputePass(); c.setPipeline(this.pL); c.setBindGroup(0, bl); c.dispatchWorkgroups(Math.ceil(n / 64)); c.end(); d.queue.submit([e.finish()]); }
    const K = new Float32Array(28 + 320 + 32), tf = Math.tan((kam.fov * Math.PI) / 360);
    K.set([...kam.pos, 0, ...kam.vor, tf, ...kam.rechts, kam.aspekt ?? W / H, ...kam.hoch, 0, this.lut.dT, this.lut.n, opt.emission, opt.albedo, st * Vm, s, 0, 0, ...opt.boden, feuer.length], 0);
    feuer.forEach((f, i) => { K.set([...f.x, 0, ...f.f, 3], 28 + i * 8); });
    opt.lichter.filter((l) => l.punkt).slice(0, 4).forEach((l, i) => { K.set([...l.x, 0], 28 + 320 + i * 4); K.set([...l.f, 0], 28 + 320 + 16 + i * 4); });
    d.queue.writeBuffer(this.KB, 0, K);
    if (!this.H || this.H.width !== W || this.H.height !== H) { for (const x of [this.H, this.B1, this.B2]) x?.destroy(); const t = (w, h) => d.createTexture({ size: [w, h], format: 'rgba16float', usage: 16 | 4 }); this.H = t(W, H); this.B1 = t(W >> 2, H >> 2); this.B2 = t(W >> 2, H >> 2); }
    const bb = d.createBindGroup({ layout: this.lb, entries: [this.KB, this.M[0], this.RB, this.IB, this.LUT].map((b, i) => ({ binding: i, resource: { buffer: b } })) });
    let platz = 0; const ub = (a) => this.klein(platz++, a);
    const pg = (t, u, b) => d.createBindGroup({ layout: this.lp, entries: [{ binding: 0, resource: t.createView() }, { binding: 1, resource: { buffer: ub(u) } }, { binding: 2, resource: b.createView() }, { binding: 3, resource: this.sam }] });
    const e = d.createCommandEncoder(), rp = (z) => e.beginRenderPass({ colorAttachments: [{ view: z, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }] });
    let r = rp(this.H.createView()); r.setBindGroup(0, bb); if (N) { r.setPipeline(this.rS); r.draw(4, N); } r.end();
    const gl = opt.glanz ?? 0.06;
    r = rp(this.B1.createView()); r.setPipeline(this.rBl); r.setBindGroup(0, pg(this.H, [1, 0, 0, 4], this.H)); r.draw(3); r.end();
    r = rp(this.B2.createView()); r.setPipeline(this.rBl); r.setBindGroup(0, pg(this.B1, [1, 0, 1, 1], this.H)); r.draw(3); r.end();
    r = rp(ctx.getCurrentTexture().createView()); r.setPipeline(this.rP); r.setBindGroup(0, pg(this.H, [opt.belichtung, gl, 0, 1], this.B2)); r.draw(3); r.end();
    d.queue.submit([e.finish()]);
  }
  // ---------- Flüssigkeit: scharfe Oberfläche ----------
  zeichneFl(ctx, kam, opt) {
    const d = this.d, p = this.p, W = ctx.canvas.width, H = ctx.canvas.height, mark = opt.quelle === 'marker' && this.nM > 0, du = p.duesen[0];
    const Vm = mark ? (Math.PI * du.a ** 2 * p.h) / Math.max(p.markerJeScheibe, 1) : p.h ** 3, ab = Vm ** (1 / 3); let mk, N, MD = this.M[0];
    let NN = null;   // Instanzzahl der Zeichenpässe; 'ind' = Indirect-Draw aus dem Zähler der GPU-Auswahl
    if (mark) { const v = this.markerAuslese(); mk = v.mk; N = v.N; NN = this.nM; }   // GPU zeichnet alle aktuellen, die CPU-Teile nehmen den letzten fertigen Stand
    else { const v = this.kompakt(Vm); mk = v.mk; N = v.N; MD = this.MD; NN = 'ind'; }
    const s = (opt.kern ?? 0.95) * ab, phi0 = (2 * Math.PI) ** 1.5 * (s / ab) ** 3, tf = Math.tan((kam.fov * Math.PI) / 360);   // φ im Innern = (2π)^{3/2} s³/V [A: Summe über gleichmäßige Dichte]
    d.queue.writeBuffer(this.KF, 0, new Float32Array([...kam.pos, 0, ...kam.vor, tf, ...kam.rechts, kam.aspekt ?? W / H, ...kam.hoch, 0, s, (opt.iso ?? 0.5) * phi0, opt.r0 ?? 1.5, 0]));
    if (!this.G || this.G.w !== W || this.G.h !== H) { for (const x of Object.values(this.G ?? {}).flat()) x?.destroy?.(); const t = (f, u = 16 | 4) => d.createTexture({ size: [W, H], format: f, usage: u }); this.G = { w: W, h: H, t: [t('rgba32float'), t('rgba32float')], n: t('rgba32float'), a: t('rgba16float'), b: t('rgba16float'), c: t('rgba16float'), z: t('depth32float', 16), H: t('rgba16float', 16 | 4 | 8), B1: d.createTexture({ size: [W >> 2, H >> 2], format: 'rgba16float', usage: 20 }), B2: d.createTexture({ size: [W >> 2, H >> 2], format: 'rgba16float', usage: 20 }) }; }
    const g = this.G; let cur = 0;
    const bg = (t, a, n) => d.createBindGroup({ layout: this.lf, entries: [{ binding: 0, resource: { buffer: this.KF } }, { binding: 1, resource: { buffer: MD } }, { binding: 2, resource: t.createView() }, { binding: 3, resource: a.createView() }, { binding: 4, resource: n.createView() }] });
    const pass = (ziele, pipe, bind, n, z, inst = 1) => { const e = d.createCommandEncoder(), r = e.beginRenderPass({ colorAttachments: ziele.map((v) => ({ view: v.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] })), ...(z ? { depthStencilAttachment: { view: z.createView(), depthLoadOp: 'clear', depthStoreOp: 'store', depthClearValue: 1 } } : {}) }); r.setPipeline(pipe); r.setBindGroup(0, bind); if (inst === 'ind') r.drawIndirect(this.IND, 0); else r.draw(n, inst); r.end(); d.queue.submit([e.finish()]); };
    { const e = d.createCommandEncoder(); e.beginRenderPass({ colorAttachments: [{ view: g.t[0].createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }] }).end(); d.queue.submit([e.finish()]); }
    const summe = () => pass([g.a, g.b], this.fB, bg(g.t[cur], g.c, g.c), 4, null, NN ?? N);
    const voll = (pipe) => { pass([g.t[1 - cur]], pipe, bg(g.t[cur], g.a, g.n), 3); cur = 1 - cur; };
    for (let sch = 0; sch < (opt.schichten ?? 3); sch++) {
      pass([g.n], this.fA, bg(g.t[cur], g.c, g.c), 4, g.z, NN ?? N); voll(this.fM);
      for (let k = 0; k < (opt.newton ?? 9); k++) { summe(); voll(this.fN); }
      summe(); voll(this.fS);
    }
    summe();
    // Licht je Bildpunkt
    const nV = Math.min(p.verdecker ?? 40000, N), schr = N / Math.max(nV, 1), v = new Float32Array(nV * 4), sV = (p.sVerd ?? 0.6) * (Vm * schr) ** (1 / 3);
    for (let i = 0; i < nV; i++) { const j = Math.floor((i + 0.5) * schr); v.set([mk[j * 8], mk[j * 8 + 1], mk[j * 8 + 2], sV * Math.cbrt(mk[j * 8 + 6])], i * 4); } d.queue.writeBuffer(this.VB, 0, v);
    let huR = 1, huY = 1; for (let i = 0; i < nV; i++) { huR = Math.max(huR, Math.hypot(v[i * 4], v[i * 4 + 2]) + 3 * v[i * 4 + 3]); huY = Math.max(huY, (v[i * 4 + 1] + 3 * v[i * 4 + 3]) / 2); }
    const feuer = this.feuer(mk, N, opt.nFeuer ?? 20, opt, Vm), lichter = [...opt.lichter, ...feuer].slice(0, 48), B = new ArrayBuffer(144 + 2048), bu = new Uint32Array(B), bf = new Float32Array(B);
    const bs = d.createBindGroup({ layout: this.ls, entries: [{ binding: 0, resource: { buffer: this.SB } }, { binding: 1, resource: { buffer: this.VB } }, { binding: 2, resource: g.t[cur].createView() }, { binding: 3, resource: g.a.createView() }, { binding: 4, resource: g.b.createView() }, { binding: 5, resource: { buffer: this.LUT } }, { binding: 6, resource: g.H.createView() }, { binding: 7, resource: { buffer: this.UB, size: 16 } }] });
    bu.set([nV, 0, H, lichter.length], 0); bf.set([opt.sigmaT * Vm * schr, sV, opt.versatz ?? 1.2 * sV, opt.albedo, ...kam.pos, 0, ...kam.vor, tf, ...kam.rechts, kam.aspekt ?? W / H, ...kam.hoch, 0, opt.emission, opt.streu ?? 0.3, huR * 1.3, Math.max(huY * 1.3, 1), ...opt.boden, 0, this.lut.dT, this.lut.n, 0, 0], 4);
    lichter.forEach((l, i) => { bf.set([...l.x, l.punkt ? 1 : 0], 36 + i * 4); bf.set([...l.f, l.r ?? 3], 36 + 256 + i * 4); }); d.queue.writeBuffer(this.SB, 0, B);
    // live: Streifen über die ganze Bildbreite (280+ Gruppen je Dispatch) statt 64×8-Kacheln (8 Gruppen je Dispatch, 125 Dispatches hintereinander)
    const kw = p.live ? Math.ceil(W / 8) * 8 : 64, kh = p.live ? 64 : 8, kx = Math.ceil(W / kw), ky = Math.ceil(H / kh), proH = Math.max(1, Math.min(400, Math.floor((p.budgetLicht ?? 1.5e9) / (kw * kh * nV * lichter.length))));
    const kacheln = []; for (let y = 0; y < ky; y++) for (let x = 0; x < kx; x++) kacheln.push([x * kw, y * kh]);
    for (let i = 0; i < kacheln.length; i += 8000) { const teil = kacheln.slice(i, i + 8000), u = new Uint32Array(teil.length * 64); teil.forEach(([x, y], j) => u.set([x, y, 0, 0], j * 64)); d.queue.writeBuffer(this.UB, 0, u);
      for (let j = 0; j < teil.length; j += proH) { const e = d.createCommandEncoder(), c = e.beginComputePass(); c.setPipeline(this.pS); for (let q = j; q < Math.min(j + proH, teil.length); q++) { c.setBindGroup(0, bs, [q * 256]); c.dispatchWorkgroups(kw / 8, kh / 8); } c.end(); d.queue.submit([e.finish()]); } }
    let platz = 0; const ub = (a) => this.klein(platz++, a);
    const pg = (t, u, b) => d.createBindGroup({ layout: this.lp, entries: [{ binding: 0, resource: t.createView() }, { binding: 1, resource: { buffer: ub(u) } }, { binding: 2, resource: b.createView() }, { binding: 3, resource: this.sam }] });
    const e = d.createCommandEncoder(), rp = (z) => e.beginRenderPass({ colorAttachments: [{ view: z, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }] });
    let r = rp(g.B1.createView()); r.setPipeline(this.rBl); r.setBindGroup(0, pg(g.H, [1, 0, 0, 4], g.H)); r.draw(3); r.end();
    r = rp(g.B2.createView()); r.setPipeline(this.rBl); r.setBindGroup(0, pg(g.B1, [1, 0, 1, 1], g.H)); r.draw(3); r.end();
    r = rp(ctx.getCurrentTexture().createView()); r.setPipeline(this.rP); r.setBindGroup(0, pg(g.H, [opt.belichtung, opt.glanz ?? 0.03, 0, 1], g.B2)); r.draw(3); r.end();
    d.queue.submit([e.finish()]);
  }
  feuer(mk, N, k, opt, Vm) {
    if (!k) return [];
    const p = []; const nm = this.lut; const em = (T) => { const i = Math.min(Math.floor((T + 290) / nm.dT), nm.n - 1) * 4; return [nm.daten[i], nm.daten[i + 1], nm.daten[i + 2]]; };
    const ref = nm.daten[Math.round((this.p.Tref ?? 2000) / nm.dT) * 4 + 3], st = Math.max(1, Math.floor(N / 40000));
    for (let i = 0; i < N; i += st) { const c = em(mk[i * 8 + 3]), y = (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / ref; if (y > 0.02) p.push([mk[i * 8], mk[i * 8 + 1], mk[i * 8 + 2], c[0] / ref, c[1] / ref, c[2] / ref]); }
    if (p.length < k) return [];
    const z = Array.from({ length: k }, (_, i) => p[Math.floor(((i + 0.5) / k) * p.length)].slice(0, 3)), zu = new Int32Array(p.length); let sum;
    for (let it = 0; it < 6; it++) { sum = z.map(() => [0, 0, 0, 0, 0, 0, 0]); p.forEach((q, n) => { let b = 0, bd = 1e30; z.forEach((c, j) => { const D = (q[0] - c[0]) ** 2 + (q[1] - c[1]) ** 2 + (q[2] - c[2]) ** 2; if (D < bd) { bd = D; b = j; } }); zu[n] = b; const s = sum[b]; s[0] += q[0]; s[1] += q[1]; s[2] += q[2]; s[3]++; s[4] += q[3]; s[5] += q[4]; s[6] += q[5]; }); z.forEach((c, j) => { if (sum[j][3]) for (let m = 0; m < 3; m++) c[m] = sum[j][m] / sum[j][3]; }); }
    // Strahlungsstärke I = σ_a·V·L_e, aber nur die sichtbare Oberfläche strahlt: Fluchtanteil [A: optisch dichter Körper] → opt.feuerI
    const f = (opt.feuerI ?? 1) * opt.emission * (1 - opt.albedo) * opt.sigmaT * Vm * st; return z.map((c, j) => ({ x: [c[0], Math.max(c[1], 0.5), c[2]], punkt: true, r: 2, f: [sum[j][4] * f, sum[j][5] * f, sum[j][6] * f] })).filter((q) => q.f[0] > 0);
  }
}
// absteigend nach Tiefe (von hinten nach vorn), 16-Bit-Radix auf 2 Durchgänge
function radix(t) {
  const N = t.length; let mi = Infinity, ma = -Infinity; for (let i = 0; i < N; i++) { if (t[i] < mi) mi = t[i]; if (t[i] > ma) ma = t[i]; }
  const k = new Uint32Array(N), s = 4294967040 / Math.max(ma - mi, 1e-9); for (let i = 0; i < N; i++) k[i] = (ma - t[i]) * s; let a = new Uint32Array(N), b = new Uint32Array(N); for (let i = 0; i < N; i++) a[i] = i;
  for (const sh of [0, 16]) { const c = new Uint32Array(65537); for (let i = 0; i < N; i++) c[((k[a[i]] >>> sh) & 65535) + 1]++; for (let i = 0; i < 65536; i++) c[i + 1] += c[i]; for (let i = 0; i < N; i++) b[c[(k[a[i]] >>> sh) & 65535]++] = a[i]; [a, b] = [b, a]; }
  return a;
}

/** Randpunkte der festen Körper, gitterfrei (R2-Folge, Roberts 2018: gleichverteilt ohne Raster): Ort, Normale nach außen, Fläche */
export function randpunkte(k, ab) {
  const out = [], g1 = 0.7548776662, g2 = 0.5698402910;
  const flaeche = (A, ort, nor) => { const n = Math.max(4, Math.round(A / (ab * ab))); for (let i = 0; i < n; i++) { const u = (0.5 + g1 * (i + 1)) % 1, v = (0.5 + g2 * (i + 1)) % 1; out.push({ x: ort(u, v), n: nor(u, v), A: A / n }); } };
  const { NB, RI, RA, HY, HT, K0, K1, KW } = k, L = Math.hypot(K1 - K0, KW);
  for (let b = 0; b < NB; b++) { const w = (2 * Math.PI * (b + 0.5)) / NB, er = [Math.cos(w), 0, Math.sin(w)], eq = [-Math.sin(w), 0, Math.cos(w)], P = (r, q, y) => [er[0] * r + eq[0] * q, y, er[2] * r + eq[2] * q];
    for (const s of [1, -1]) flaeche(L * HY, (u, v) => P(K0 + u * (K1 - K0), s * u * KW, 0.05 + v * (HY - 0.1)), () => [0, 1, 2].map((i) => (er[i] * -KW + eq[i] * s * (K1 - K0)) / L));
    flaeche(2 * KW * HY, (u, v) => P(K1, (2 * u - 1) * KW, 0.05 + v * (HY - 0.1)), () => er); }
  const Ar = Math.PI * (RA * RA - RI * RI), rr = (u) => Math.sqrt(RI * RI + u * (RA * RA - RI * RI)), c = (v) => [Math.cos(2 * Math.PI * v), 0, Math.sin(2 * Math.PI * v)];
  flaeche(Ar, (u, v) => [rr(u) * c(v)[0], HY, rr(u) * c(v)[2]], () => [0, -1, 0]); flaeche(Ar, (u, v) => [rr(u) * c(v)[0], HY + HT, rr(u) * c(v)[2]], () => [0, 1, 0]);
  flaeche(2 * Math.PI * RI * HT, (u, v) => [RI * c(v)[0], HY + u * HT, RI * c(v)[2]], (u, v) => c(v).map((z) => -z)); flaeche(2 * Math.PI * RA * HT, (u, v) => [RA * c(v)[0], HY + u * HT, RA * c(v)[2]], (u, v) => c(v));
  return out;
}
/** Abrisskanten: 2 senkrechte Hinterkanten je Keil und die untere Außenkante des Startrings. x Kante, mess Messpunkt in der Strömung, t Strömungsrichtung, r Wirbelrichtung, len Länge */
export function kanten(k, h) {
  const out = [], { NB, RA, HY, K0, K1, KW } = k, L = Math.hypot(K1 - K0, KW), nz = Math.max(2, Math.round(HY / h));
  for (let b = 0; b < NB; b++) { const w = (2 * Math.PI * (b + 0.5)) / NB, er = [Math.cos(w), 0, Math.sin(w)], eq = [-Math.sin(w), 0, Math.cos(w)];
    for (const s of [1, -1]) { const t = [0, 1, 2].map((i) => (er[i] * (K1 - K0) + eq[i] * s * KW) / L), n = [0, 1, 2].map((i) => (er[i] * -KW + eq[i] * s * (K1 - K0)) / L);
      for (let i = 0; i < nz; i++) { const y = ((i + 0.5) / nz) * HY, x = [0, 1, 2].map((j) => er[j] * K1 + eq[j] * s * KW + n[j] * 0.1); x[1] = y; const m = [0, 1, 2].map((j) => x[j] + n[j] * 0.4 * h - t[j] * 0.5 * h); m[1] = y; out.push({ x, mess: m, t, r: [0, s, 0], len: HY / nz }); } } }
  const na = Math.round((2 * Math.PI * RA) / h); for (let i = 0; i < na; i++) { const w = (2 * Math.PI * (i + 0.5)) / na, er = [Math.cos(w), 0, Math.sin(w)], eq = [-Math.sin(w), 0, Math.cos(w)]; out.push({ x: [er[0] * RA, HY - 0.1, er[2] * RA], mess: [er[0] * (RA - 0.4 * h), HY - 0.5 * h, er[2] * (RA - 0.4 * h)], t: er, r: eq, len: (2 * Math.PI * RA) / na }); }
  return out;
}
