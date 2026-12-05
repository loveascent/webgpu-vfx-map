// VFX „Wasserkugel (Euler-Gas)“: Gitterströmung (Stam 1999 „Stable Fluids“ in 3D, MacCormack-Farbtransport, Wirbelverstärkung Fedkiw 2001) mit
// Milch in Tee in einer Tasse oder einer Wasserkugel; die Tasse lässt sich als dickes Glas (Strahlverfolgung, Artemisia-Glasbau) schalten.
// Eigener Code des Auftraggebers: loveascent/Liquid, fluessigkeiten/wasserkugel/euler.html (Stand 25.11., enthält das Glas; älter: planet-3d-labor/
// wasserkugel-labor/euler.html, ohne Glas) und module/glas/glas.js (MIT, siehe LICENSE). Die Rechen- und Bildshader stehen unverändert in shader.js
// (Änderungen für die Karte: Hintergrund transparent und vormultipliziert, keine Vignette, Randhöhe des Glases als eigener Wert für den Füllstand).
// Hier nur der Klebecode: Gerät und Kamera kommen von der Karte, das Bild geht als rgba16float-Textur (Anzeigewerte) zurück.
import { W_SIM, W_CURL, W_CONF, W_DIV, W_JAC, W_PROJ, W_DYE, W_LIGHT, W_ADV, W_VIEW, W_TRC } from './shader.js';
import { PAR } from './regler.js';
import { GLAS_REGLER } from './glas.js';

const FORMAT = 'rgba16float';
// Gittergrößen des Labors (TIERS in euler.html); die Qualitätsstufe der Karte wählt eine davon
const TIERS = { potato: { G: 56, D: 80, nt: 300000, jac: 24 }, phone: { G: 72, D: 112, nt: 800000, jac: 30 },
  laptop: { G: 96, D: 160, nt: 2000000, jac: 40 }, gaming: { G: 128, D: 224, nt: 4000000, jac: 60 } };
const STUFE = { niedrig: 'phone', mittel: 'laptop', hoch: 'gaming', ultra: 'gaming' };
const AUFL = { niedrig: 0.5, mittel: 0.7, hoch: 0.85, ultra: 1 };
// Werte je Szene wie in setScene() des Labors; alles andere gilt für beide
const SZENE = {
  tasse: { buoy: 0.012, jV: 0.9, jR: 1.5, eps: 0.25 },
  kugel: { buoy: 0.004, jV: 0.8, jR: 1.6, eps: 0.25 },
};
const STANDARD = { groesse: 1, szene: 'tasse', darstellung: 2, glas: 1, fuell: 1, wand: 1.9, boden: 4, ng: 1.52, tint: 1,
  milkK: 1, ambK: 1, expo: 1, teaK: 1, teaR: 0.08, teaG: 1.6, teaB: 4, mr: 0.96, mg: 0.93, mb: 0.87, step: 0.45, sunI: 2, ...SZENE.tasse };

export default {
  radius: 1, platz: 2.2, faellt: false,
  standard: STANDARD,
  erzeuge: async (raum, v) => { const e = new Euler(raum, v); await e.baue(); return e; },
};

// ---- kleine Vektor-/Matrixhelfer, 1:1 aus euler.html
const nrm = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const persp = (fy, a, n, f) => { const t = 1 / Math.tan(fy / 2); return [t / a, 0, 0, 0, 0, t, 0, 0, 0, 0, f / (n - f), -1, 0, 0, n * f / (n - f), 0]; };
function lookAt(e, c, up) { const z = nrm(sub(e, c)), x = nrm(crs(up, z)), y = crs(z, x); return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, e), -dot(y, e), -dot(z, e), 1]; }
function invRT(m) { const r = [m[0], m[4], m[8], 0, m[1], m[5], m[9], 0, m[2], m[6], m[10], 0, 0, 0, 0, 1]; const t = [m[12], m[13], m[14]]; r[12] = -(r[0] * t[0] + r[4] * t[1] + r[8] * t[2]); r[13] = -(r[1] * t[0] + r[5] * t[1] + r[9] * t[2]); r[14] = -(r[2] * t[0] + r[6] * t[1] + r[10] * t[2]); return r; }

const ADD = { color: { srcFactor: 'one', dstFactor: 'one', operation: 'add' }, alpha: { srcFactor: 'one', dstFactor: 'one', operation: 'add' } };
const BU = GPUBufferUsage, TU = GPUTextureUsage;

class Euler {
  constructor(raum, v) {
    this.raum = raum; this.name = v.name; this.pos = [...v.pos]; this.vel = [0, 0, 0]; this.anzeigeWerte = true;
    this.S = { ...STANDARD, ...v.S }; this.standard = { ...STANDARD, ...SZENE[this.S.szene] }; this.radius = this.S.groesse;
    this.rest = 0; this.B = 0; this.H = 0; this.tier = null; this.seed = 3;
  }
  async baue() {
    const d = this.dev = this.raum.gpu.device;
    const mod = async (code, l) => { const m = d.createShaderModule({ code }); const ci = await m.getCompilationInfo(); for (const x of ci.messages) if (x.type === 'error') console.error(l + ': ' + x.message + ' @' + x.lineNum + ' ' + code.split('\n')[x.lineNum - 1]); return m; };
    const cp = (m, e) => d.createComputePipeline({ layout: 'auto', compute: { module: m, entryPoint: e } });
    const [mSim, mCurl, mConf, mDiv, mJac, mProj, mDye, mLight, mAdv, mView, mTrc] = await Promise.all([[W_SIM, 'sim'], [W_CURL, 'curl'], [W_CONF, 'conf'], [W_DIV, 'div'], [W_JAC, 'jac'],
      [W_PROJ, 'proj'], [W_DYE, 'dye'], [W_LIGHT, 'light'], [W_ADV, 'adv'], [W_VIEW, 'view'], [W_TRC, 'trc']].map(([c, l]) => mod(c, l)));
    this.p = { advV: cp(mSim, 'advV'), curl: cp(mCurl, 'curl'), conf: cp(mConf, 'conf'), div: cp(mDiv, 'div'), jac: cp(mJac, 'jac'), proj: cp(mProj, 'proj'),
      step: cp(mDye, 'dstep'), corr: cp(mDye, 'corr'), light: cp(mLight, 'light'), adv: cp(mAdv, 'adv'),
      view: d.createRenderPipeline({ layout: 'auto', vertex: { module: mView, entryPoint: 'vs' }, fragment: { module: mView, entryPoint: 'fs', targets: [{ format: FORMAT }] }, primitive: { topology: 'triangle-list' } }),
      trc: d.createRenderPipeline({ layout: 'auto', vertex: { module: mTrc, entryPoint: 'vs' }, fragment: { module: mTrc, entryPoint: 'fs', targets: [{ format: FORMAT, blend: ADD }] }, primitive: { topology: 'point-list' } }) };
    this.lin = d.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge', addressModeW: 'clamp-to-edge' });
  }

  // ---------- Gitter-Ressourcen je Qualitätsstufe (euler.html: „Ressourcen“)
  ressourcen(tierKey) {
    const d = this.dev, T = TIERS[tierKey], G = T.G, D = T.D;
    for (const t of this.tex ?? []) t.destroy();
    this.tBuf?.destroy();
    this.tierKey = tierKey; this.T = T; this.G = G; this.D = D; this.MAXT = T.nt; this.TQ = Math.floor(T.nt / (G * G * G * 0.05 * 4));
    const tex3 = (n, f) => d.createTexture({ size: [n, n, n], dimension: '3d', format: f, usage: TU.TEXTURE_BINDING | TU.STORAGE_BINDING | TU.COPY_SRC | TU.COPY_DST });
    const V0 = tex3(G, FORMAT), V1 = tex3(G, FORMAT), W = tex3(G, FORMAT), P0 = tex3(G, 'r32float'), P1 = tex3(G, 'r32float'), DV = tex3(G, 'r32float'), LT = tex3(G, FORMAT);
    const C0 = tex3(D, FORMAT), C1 = tex3(D, FORMAT), C2 = tex3(D, FORMAT), C3 = tex3(D, FORMAT);
    this.t = { V0, V1, W, P0, P1, DV, LT, C0, C1, C2, C3 }; this.tex = Object.values(this.t);
    const ub = (n) => d.createBuffer({ size: n, usage: BU.UNIFORM | BU.COPY_DST });
    if (!this.uBuf) {
      this.uBuf = ub(96); this.rBuf = ub(64 * 3 * 4 + 8 * 16); this.sgnF = ub(16); this.sgnB = ub(16); this.lpB = ub(16); this.lqB = ub(16); this.ntB = ub(16);
      d.queue.writeBuffer(this.sgnF, 0, new Float32Array([1, 0, 0, 0])); d.queue.writeBuffer(this.sgnB, 0, new Float32Array([-1, 0, 0, 0]));
    }
    this.tBuf = d.createBuffer({ size: T.nt * 16, usage: BU.STORAGE | BU.COPY_DST | BU.COPY_SRC });
    const { p, lin } = this, Bf = (b) => ({ buffer: b }), v = (t) => t.createView();
    const BG = (pl, ents) => d.createBindGroup({ layout: pl.getBindGroupLayout(0), entries: ents.map(([binding, resource]) => ({ binding, resource })) });
    const { uBuf } = this;
    this.g = {
      advV: BG(p.advV, [[0, Bf(uBuf)], [1, lin], [2, v(V0)], [3, v(V1)], [4, v(C0)]]), curl: BG(p.curl, [[0, Bf(uBuf)], [2, v(V1)], [3, v(W)]]),
      conf: BG(p.conf, [[0, Bf(uBuf)], [2, v(V1)], [3, v(V0)], [4, v(W)]]), div: BG(p.div, [[0, Bf(uBuf)], [2, v(V0)], [3, v(DV)]]),
      j01: BG(p.jac, [[0, Bf(uBuf)], [2, v(P0)], [3, v(P1)], [4, v(DV)]]), j10: BG(p.jac, [[0, Bf(uBuf)], [2, v(P1)], [3, v(P0)], [4, v(DV)]]),
      proj: BG(p.proj, [[0, Bf(uBuf)], [2, v(V0)], [3, v(V1)], [4, v(P0)]]),
      fwd: BG(p.step, [[0, Bf(uBuf)], [1, lin], [2, v(V1)], [3, v(C0)], [5, v(C1)], [6, Bf(this.sgnF)]]),
      back: BG(p.step, [[0, Bf(uBuf)], [1, lin], [2, v(V1)], [3, v(C1)], [5, v(C2)], [6, Bf(this.sgnB)]]),
      corr: BG(p.corr, [[0, Bf(uBuf)], [1, lin], [2, v(V1)], [3, v(C0)], [4, v(C2)], [5, v(C3)]]),
      light: BG(p.light, [[0, Bf(uBuf)], [1, lin], [2, v(C0)], [3, v(LT)], [4, Bf(this.lpB)], [5, Bf(this.lqB)]]),
      adv: BG(p.adv, [[0, Bf(uBuf)], [1, lin], [2, v(V1)], [3, Bf(this.tBuf)], [4, Bf(this.ntB)]]),
    };
    this.B = 0;                                // Bildgröße neu anlegen (Bindgruppen der Darstellung hängen an LT und tBuf)
    this.szeneSetzen();
  }
  async leere(t) {
    const n = t.width, bpp = t.format === 'r32float' ? 4 : 8, bpr = Math.ceil(n * bpp / 256) * 256, z = new Uint8Array(bpr * n);
    for (let k = 0; k < n; k++) this.dev.queue.writeTexture({ texture: t, origin: [0, 0, k] }, z, { bytesPerRow: bpr, rowsPerImage: n }, [n, n, 1]);
  }

  // ---------- Szene (euler.html: setScene), Füllstand ableiten
  szeneSetzen() {
    const S = this.S, G = this.G, C = [G / 2, G / 2, G / 2], t = this.t;
    for (const n of ['V0', 'V1', 'P0', 'P1', 'C0', 'C1', 'C2', 'C3']) this.leere(t[n]);
    this.zeit = 0; this.src = 110; this.NT = 0; this.NTw = 0; this.sc = G * 0.3; this.C = C;
    if (S.szene === 'tasse') {
      this.mode = 1; this.Rc = Math.round(G * 0.2) - 0.4; this.Y0 = 5; this.hVoll = Math.round(G * 0.46);
      this.jdir = [0, -1, 0]; this.L = nrm([0.85, 0.45, -0.4]); this.sun = [1, 0.96, 0.9]; this.amb = [0.22, 0.19, 0.16];
      this.zentrum = [C[0], this.Y0 - 4 + this.sc, C[2]];       // Glasboden (Y0 − 4) liegt auf dem Boden der Karte
    } else {
      this.mode = 0; this.Rs = G * 0.3; const d = nrm([-0.6, 0.75, 0.45]); this.jdir = d.map((x) => -x); this.kugelRichtung = d;
      this.L = nrm([-0.55, 0.65, 0.52]); this.sun = [1, 0.97, 0.92]; this.amb = [0.45, 0.47, 0.5]; this.zentrum = [...C];
    }
    this.ableiten();
  }
  ableiten() {
    const S = this.S, C = this.C;
    if (this.mode === 1) {
      this.YT = this.Y0 + S.fuell * this.hVoll * 0.65;                   // Flüssigkeitsspiegel; der Glasrand (Y0 + hVoll) bleibt
      this.jet = [C[0] + this.Rc * 0.12, this.YT - 0.5, C[2] - this.Rc * 0.05];
    } else { const d = this.kugelRichtung; this.jet = [C[0] + d[0] * (this.Rs - 0.6), C[1] + d[1] * (this.Rs - 0.6), C[2] + d[2] * (this.Rs - 0.6)]; }
  }
  rnd() { this.seed = (this.seed * 16807) % 2147483647; return (this.seed - 1) / 2147483646; }
  emitT(n, gen) {
    const { MAXT } = this; n = Math.min(n, MAXT); if (n <= 0) return;
    const a = new Float32Array(n * 4); for (let i = 0; i < n; i++) { const p = gen(); a.set([p[0], p[1], p[2], 1], i * 4); }
    let w = this.NTw, o = 0;
    while (o < n) { const c = Math.min(n - o, MAXT - w); this.dev.queue.writeBuffer(this.tBuf, w * 16, a, o * 4, c * 4); o += c; w = (w + c) % MAXT; }
    this.NTw = w; this.NT = Math.min(MAXT, this.NT + n);
  }

  // ---------- Bild
  bildGroesse(B, H) {
    const d = this.dev, v = (t) => t.createView(), Bf = (b) => ({ buffer: b });
    this.raum.kette.vergiss(this.aus); this.aus?.destroy(); this.trcT?.destroy();
    this.aus = d.createTexture({ size: [B, H], format: FORMAT, usage: TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING });
    this.trcT = d.createTexture({ size: [Math.max(2, B >> 1), Math.max(2, H >> 1)], format: FORMAT, usage: TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING });
    const BG = (pl, ents) => d.createBindGroup({ layout: pl.getBindGroupLayout(0), entries: ents.map(([binding, resource]) => ({ binding, resource })) });
    this.g.view = BG(this.p.view, [[0, Bf(this.uBuf)], [1, this.lin], [2, Bf(this.rBuf)], [3, v(this.t.C0)], [4, v(this.t.LT)], [5, v(this.trcT)]]);
    this.g.trc = BG(this.p.trc, [[0, Bf(this.uBuf)], [1, this.lin], [2, Bf(this.rBuf)], [3, Bf(this.tBuf)], [4, v(this.t.LT)]]);
    this.B = B; this.H = H;
  }
  zeichne(enc, k, W, H) {
    const tk = STUFE[this.raum.stufe] ?? 'laptop';
    if (tk !== this.tierKey) this.ressourcen(tk);
    const a = AUFL[this.raum.stufe] ?? 0.7, B = Math.max(16, Math.round(W * a)), Hh = Math.max(16, Math.round(H * a));
    if (B !== this.B || Hh !== this.H) this.bildGroesse(B, Hh);
    this.radius = this.S.groesse;
    const d = this.dev, S = this.S, G = this.G, D = this.D, M = +S.darstellung === 3 ? 3 : 2;
    this.ableiten();
    // Rechenschritt: einer je 1/60 s (das Labor rechnet einen je Bild)
    let schritt = false;
    if (this.physik && this.raum.dt > 0) { this.rest += Math.min(this.raum.dt, 0.1); if (this.rest >= 1 / 60) { schritt = true; this.rest = Math.min(this.rest - 1 / 60, 1 / 60); } }
    const on = this.src > 0 && schritt;
    if (on && M === 3) {
      const dd = this.jdir, uu = nrm(crs(dd, Math.abs(dd[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), ww = crs(dd, uu), jR = S.jR, n = Math.round(Math.PI * jR * jR * S.jV * this.TQ * 4);
      this.emitT(n, () => { const an = this.rnd() * 6.2832, rr = jR * Math.sqrt(this.rnd()), t = this.rnd() * 2;
        return [0, 1, 2].map((i) => this.jet[i] + dd[i] * t + (uu[i] * Math.cos(an) + ww[i] * Math.sin(an)) * rr); });
    }
    const U = new Float32Array(24);
    U.set([G, D, 1, this.mode], 0); U.set([...this.C, this.Rs || 0], 4); U.set([this.Rc || 0, this.Y0 || 0, this.YT || 0, S.buoy], 8);
    U.set([...this.jet, S.jR], 12); U.set([...this.jdir, S.jV], 16); U.set([S.eps, on ? 1 : 0, this.zeit, 0], 20);
    d.queue.writeBuffer(this.uBuf, 0, U);
    const os = 96 / G;
    d.queue.writeBuffer(this.lpB, 0, new Float32Array([this.L[0] * 1.2, this.L[1] * 1.2, this.L[2] * 1.2, 2.4 * os * 1.2 * S.milkK]));
    d.queue.writeBuffer(this.lqB, 0, new Float32Array([(this.mode === 1 ? 0.05 : 0.03) * os * 1.2 * S.teaK, S.teaR, S.teaG, S.teaB]));
    d.queue.writeBuffer(this.ntB, 0, new Float32Array([this.NT, 0, 0, 0]));
    // Kamera der Karte → Gitterkoordinaten: Mitte des Effekts = Mitte des Gitterobjekts, Effektradius = 0,3 G Zellen
    const f = this.sc / this.radius, eye = [0, 1, 2].map((i) => this.zentrum[i] + (k.pos[i] - this.pos[i]) * f);
    const view = lookAt(eye, eye.map((x, i) => x + k.vor[i]), k.oben), proj = persp(2 * Math.atan(k.tanHalbFov), B / Hh, 0.5, f * 500), iv = invRT(view);
    const R = new Float32Array(48 + 32 + 8);
    R.set(view, 0); R.set(proj, 16); R.set(iv, 32); R.set([...eye, this.mode], 48); R.set([...this.L, S.sunI], 52); R.set([...this.sun, S.expo], 56);
    R.set([...this.amb.map((x) => x * S.ambK), M], 60);
    R.set([2.4 * os * S.milkK, (this.mode === 1 ? 0.05 : 0.03) * os * S.teaK, D, M === 3 ? 1 : 0], 64);
    R.set([B, Hh, proj[5] * (Hh >> 1) * 0.5, 1 / (4 * this.TQ)], 68); R.set([S.teaR, S.teaG, S.teaB, 0], 72); R.set([S.mr, S.mg, S.mb, S.step], 76);
    R.set([this.mode === 1 && +S.glas ? 1 : 0, S.wand, S.boden, S.ng], 80); R.set([S.tint, this.mode === 1 ? this.Y0 + this.hVoll : 0, 0, 0], 84);
    d.queue.writeBuffer(this.rBuf, 0, R);
    const wg = Math.ceil(G / 4), wd = Math.ceil(D / 4), g = this.g, p = this.p, t = this.t;
    if (schritt) {
      const c = enc.beginComputePass();
      c.setPipeline(p.advV); c.setBindGroup(0, g.advV); c.dispatchWorkgroups(wg, wg, wg);
      c.setPipeline(p.curl); c.setBindGroup(0, g.curl); c.dispatchWorkgroups(wg, wg, wg);
      c.setPipeline(p.conf); c.setBindGroup(0, g.conf); c.dispatchWorkgroups(wg, wg, wg);
      c.setPipeline(p.div); c.setBindGroup(0, g.div); c.dispatchWorkgroups(wg, wg, wg);
      for (let j = 0; j < this.T.jac; j++) { c.setPipeline(p.jac); c.setBindGroup(0, j % 2 ? g.j10 : g.j01); c.dispatchWorkgroups(wg, wg, wg); }
      c.setPipeline(p.proj); c.setBindGroup(0, g.proj); c.dispatchWorkgroups(wg, wg, wg);
      c.setPipeline(p.step); c.setBindGroup(0, g.fwd); c.dispatchWorkgroups(wd, wd, wd); c.setBindGroup(0, g.back); c.dispatchWorkgroups(wd, wd, wd);
      c.setPipeline(p.corr); c.setBindGroup(0, g.corr); c.dispatchWorkgroups(wd, wd, wd);
      if (this.NT > 0) { c.setPipeline(p.adv); c.setBindGroup(0, g.adv); c.dispatchWorkgroups(Math.ceil(this.NT / 64)); }
      c.end();
      enc.copyTextureToTexture({ texture: t.V1 }, { texture: t.V0 }, [G, G, G]); enc.copyTextureToTexture({ texture: t.C3 }, { texture: t.C0 }, [D, D, D]);
      this.zeit += 1; if (this.src > 0) this.src--;
    }
    if (schritt || !this.lichtFertig) {
      const c = enc.beginComputePass(); c.setPipeline(p.light); c.setBindGroup(0, g.light); c.dispatchWorkgroups(wg, wg, wg); c.end(); this.lichtFertig = true;
    }
    let pass = enc.beginRenderPass({ colorAttachments: [{ view: this.trcT.createView(), clearValue: [0, 0, 0, 0], loadOp: 'clear', storeOp: 'store' }] });
    if (M === 3 && this.NT) { pass.setPipeline(p.trc); pass.setBindGroup(0, g.trc); pass.draw(this.NT); }
    pass.end();
    pass = enc.beginRenderPass({ colorAttachments: [{ view: this.aus.createView(), clearValue: [0, 0, 0, 0], loadOp: 'clear', storeOp: 'store' }] });
    pass.setPipeline(p.view); pass.setBindGroup(0, g.view); pass.draw(3); pass.end();
    return this.aus;
  }

  // ---------- Regler
  get gruppen() {
    const d = this.standard, info = Object.fromEntries(PAR.map(([, k, , , , i]) => [k, i]));
    const r = (k, name, min, max, schritt, i) => ({ k, name, min, max, schritt, wert: d[k], info: i ?? info[k] });
    const par = (k) => { const e = PAR.find((x) => x[1] === k); return r(k, e[0], e[2], e[3], e[4], e[5]); };
    return [
      { id: 'euler', titel: 'Effekt', offen: true,
        wahl: [{ k: 'szene', name: 'Szene', optionen: [['tasse', 'Teetasse'], ['kugel', 'Wasserkugel']], wert: this.S.szene },
          { k: 'darstellung', name: 'Darstellung', optionen: [[2, 'Volumen (M2)'], [3, 'Marker (M3)']], wert: d.darstellung }],
        regler: [r('groesse', 'Größe (m)', 0.4, 2, 0.05), r('fuell', 'Füllstand (Tasse)', 0.2, 1, 0.01, 'Höhe des Flüssigkeitsspiegels in der Tasse (Anteil bis zum Rand). Neue Zellen sind klar, Milch darüber geht verloren.')] },
      { id: 'glas', titel: 'Glas (Tasse)', schalter: { k: 'glas', an: d.glas }, info: 'Aus: dünne Glaswand mit Fresnel-Reflex wie im ersten Labor. An: dickes Glas mit Strahlverfolgung (Artemisia-Glasbau).',
        regler: GLAS_REGLER.map(([k, name, min, max, schritt, i]) => r(k, name, min, max, schritt, i)) },
      { id: 'stroemung', titel: 'Strömung', regler: ['buoy', 'eps', 'jV', 'jR'].map(par) },
      { id: 'milchtee', titel: 'Milch und Tee', regler: ['milkK', 'mr', 'mg', 'mb', 'teaK', 'teaR', 'teaG', 'teaB'].map(par) },
      { id: 'licht', titel: 'Licht und Bild', regler: ['sunI', 'ambK', 'expo', 'step'].map(par) },
    ];
  }
  set(k, v) {
    if (k === 'szene') { this.S.szene = v; this.standard = { ...STANDARD, ...SZENE[v], szene: v }; Object.assign(this.S, SZENE[v]); this.szeneSetzen(); return 'panel'; }
    this.S[k] = +v;
  }
  get aktionen() { return [{ name: 'Milch eingießen', tat: () => { this.src = 110; } }]; }
  neuAufsetzen() { this.szeneSetzen(); }
  stats() { return this.G ? `${this.G}³ · Farbe ${this.D}³${+this.S.darstellung === 3 ? ' · ' + (this.NT / 1e6).toFixed(2) + ' Mio Marker' : ''}` : ''; }
  frei() { this.raum.kette.vergiss(this.aus); }
}
