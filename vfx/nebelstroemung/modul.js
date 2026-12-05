// VFX „Nebelströmung“: dunkelgrüner Nebel, der einer langsamen Strömung folgt und dem Zeiger ausweicht – als durchsichtiger Vorhang über der Karte
// (Alpha aus der Nebeldichte), Nebelfarbe als Regler.
// Herkunft: eigene Arbeit des Auftraggebers, E:\Claude\Artemisia-Glas\gpu.js (Hintergrund-Strömung der Artemisia-Seite: Fluid-Shader, Farbfeld, Staub).
// Nur der Teil aus gpu.js, nicht die Seite. Verfahren: Stable Fluids (Stam 1999, „Stable Fluids“, SIGGRAPH). Shader und Änderungen: shader.js.
// Hier nur der Klebecode: Gerät kommt von der Karte, das Bild geht als rgba16float-Textur (Anzeigewerte, vormultipliziert) zurück.
import { ADV, DIV, JAC, PROJ, STAUB_CS, STAUB, NEBEL } from './shader.js';

const FORMAT = 'rgba16float';
const BU = GPUBufferUsage, TU = GPUTextureUsage;
// Qualitätsstufe der Karte → Breite des Strömungsgitters, Jacobi-Schritte (gerade!), Staubkörner, Bildauflösung (das Bild ist weich)
const STUFE = { niedrig: { sw: 96, jac: 6, n: 900, a: 0.5 }, mittel: { sw: 128, jac: 10, n: 1600, a: 0.6 }, hoch: { sw: 192, jac: 14, n: 2200, a: 0.75 }, ultra: { sw: 224, jac: 14, n: 2600, a: 0.9 } };
const NMAX = 2600;
const STANDARD = { farbR: 0.10, farbG: 0.235, farbB: 0.178, dichte: 0.8, hell: 1, tempo: 1, zeiger: 1, staub: 1, gelb: 1 };
const REGLER = [
  ['farbR', 'Nebelfarbe Rot', 0, 0.6, 0.005, 'Farbe der hellen Nebelschwaden; die dunklen Schwaden sind 30 % davon. Standard: dunkles Grün.'],
  ['farbG', 'Nebelfarbe Grün', 0, 0.6, 0.005],
  ['farbB', 'Nebelfarbe Blau', 0, 0.6, 0.005],
  ['dichte', 'Dichte', 0, 1.5, 0.01, 'Alpha der Schwaden: 0 = durchsichtig, 1 = fast deckend (dünne Stellen bleiben heller durchsichtig).'],
  ['hell', 'Helligkeit', 0.3, 2, 0.01],
  ['tempo', 'Strömungstempo', 0, 3, 0.05, 'Zeitraffer der Strömung.'],
  ['zeiger', 'Zeigerkraft', 0, 3, 0.05, 'Wie stark die Maus die Strömung verwirbelt und Farbe einträgt.'],
  ['staub', 'Staub', 0, 2, 0.05, 'Helligkeit der Staubkörner (sie folgen der Strömung nur träge).'],
  ['gelb', 'Gelbstich der Quellen', 0, 1, 0.05, 'Wie stark die langsamen Farbquellen ins Gelbliche ziehen (0 = nur die Nebelfarbe).'],
];

export default {
  radius: 1, platz: 2.2, faellt: false,
  standard: STANDARD,
  erzeuge: async (raum, v) => { const e = new Nebelstroemung(raum, v); await e.baue(); return e; },
};

class Nebelstroemung {
  constructor(raum, v) {
    this.raum = raum; this.name = v.name; this.pos = [...v.pos]; this.vel = [0, 0, 0]; this.anzeigeWerte = true;
    this.S = { ...STANDARD, ...v.S }; this.standard = { ...STANDARD }; this.radius = 1;
    this.t = 0; this.par = 0; this.bild = 0; this.B = 0; this.H = 0; this.sw = 0; this.sh = 0; this.pv = [0, 0]; this.lz = null; this.sim = null; this.tex = [];
  }
  async baue() {
    const d = this.dev = this.raum.gpu.device;
    const mod = async (code, l) => { const m = d.createShaderModule({ code }); const ci = await m.getCompilationInfo(); for (const x of ci.messages) if (x.type === 'error') console.error(l + ': ' + x.message + ' @' + x.lineNum + ' ' + code.split('\n')[x.lineNum - 1]); return m; };
    const cp = async (code, l, e = 'main') => d.createComputePipeline({ layout: 'auto', compute: { module: await mod(code, l), entryPoint: e } });
    const [adv, div, jac, proj, staubCs] = await Promise.all([cp(ADV, 'adv'), cp(DIV, 'div'), cp(JAC, 'jac'), cp(PROJ, 'proj'), cp(STAUB_CS, 'staub-rechnen', 'cs')]);
    const mS = await mod(STAUB, 'staub'), mN = await mod(NEBEL, 'nebel');
    const ueber = { color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' } };
    this.p = { adv, div, jac, proj, staubCs,
      staub: d.createRenderPipeline({ layout: 'auto', vertex: { module: mS, entryPoint: 'vs' }, fragment: { module: mS, entryPoint: 'fs', targets: [{ format: FORMAT, blend: ueber }] }, primitive: { topology: 'triangle-list' } }),
      nebel: d.createRenderPipeline({ layout: 'auto', vertex: { module: mN, entryPoint: 'vs' }, fragment: { module: mN, entryPoint: 'fs', targets: [{ format: FORMAT }] }, primitive: { topology: 'triangle-list' } }) };
    this.smp = d.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge' });
    const ub = (n) => d.createBuffer({ size: n, usage: BU.UNIFORM | BU.COPY_DST });
    this.sBuf = ub(64); this.stBuf = ub(16); this.sdBuf = ub(32); this.nBuf = ub(48);
    // Staub: gleichverteilt über das Bild (uv), Anfangsgeschwindigkeit 0
    const init = new Float32Array(NMAX * 4); for (let i = 0; i < NMAX; i++) { init[i * 4] = Math.random(); init[i * 4 + 1] = Math.random(); }
    this.pBuf = d.createBuffer({ size: init.byteLength, usage: BU.STORAGE | BU.COPY_DST, mappedAtCreation: true });
    new Float32Array(this.pBuf.getMappedRange()).set(init); this.pBuf.unmap();
  }

  // ---------- Strömungsgitter (neu bei anderer Größe oder „Neu aufsetzen“)
  gitterBauen(sw, sh) {
    const d = this.dev; for (const t of this.tex) t.destroy();
    this.sw = sw; this.sh = sh;
    const tex = () => d.createTexture({ size: [sw, sh], format: FORMAT, usage: TU.TEXTURE_BINDING | TU.STORAGE_BINDING });
    const velA = tex(), velB = tex(), dyeA = tex(), dyeB = tex(), div = tex(), p0 = tex(), p1 = tex();
    this.tex = [velA, velB, dyeA, dyeB, div, p0, p1]; this.velA = velA; this.dyeT = [dyeB, dyeA];
    const V = (t) => t.createView(), { p, smp } = this;
    const bind = (pipe, list) => d.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: list.map(([binding, resource]) => ({ binding, resource })) });
    const S0 = [[0, { buffer: this.sBuf }], [1, smp]];
    this.g = {
      adv: [bind(p.adv, [...S0, [2, V(velA)], [3, V(dyeA)], [4, V(velB)], [5, V(dyeB)]]), bind(p.adv, [...S0, [2, V(velA)], [3, V(dyeB)], [4, V(velB)], [5, V(dyeA)]])],
      div: bind(p.div, [...S0, [2, V(velB)], [3, V(div)]]),
      jac: [bind(p.jac, [...S0, [2, V(p0)], [3, V(div)], [4, V(p1)]]), bind(p.jac, [...S0, [2, V(p1)], [3, V(div)], [4, V(p0)]])],
      proj: bind(p.proj, [...S0, [2, V(velB)], [3, V(p0)], [4, V(velA)]]),
      staubCs: bind(p.staubCs, [[0, { buffer: this.stBuf }], [1, { buffer: this.pBuf }], [2, V(velA)], [3, smp]]),
      staub: bind(p.staub, [[0, { buffer: this.sdBuf }], [1, { buffer: this.pBuf }]]),
      nebel: [dyeB, dyeA].map((dy) => bind(p.nebel, [[0, { buffer: this.nBuf }], [1, smp], [2, V(dy)], [3, V(velA)]])),   // Index = Parität des Schritts (0: Ausgabe dyeB)
    };
    this.par = 0;
  }
  bildGroesse(B, H) {
    this.raum.kette.vergiss(this.aus); this.aus?.destroy();
    this.aus = this.dev.createTexture({ size: [B, H], format: FORMAT, usage: TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING });
    this.B = B; this.H = H;
  }

  zeichne(enc, k, W, H) {
    const d = this.dev, q = STUFE[this.raum.stufe] ?? STUFE.mittel, S = this.S;
    const B = Math.max(16, Math.round(W * q.a)), Hh = Math.max(16, Math.round(H * q.a));
    if (B !== this.B || Hh !== this.H) this.bildGroesse(B, Hh);
    const asp = B / Hh, sw = q.sw, sh = Math.max(54, Math.round(sw / asp));
    if (sw !== this.sw || sh !== this.sh) this.gitterBauen(sw, sh);
    const F = [S.farbR, S.farbG, S.farbB];
    const dt = this.physik ? Math.min(this.raum.dt, 0.05) * S.tempo : 0;
    // Zeiger (uv) und seine geglättete Geschwindigkeit (uv/s)
    const z = this.raum.zeiger, mx = z.x, my = z.y;
    if (dt > 0) {
      if (this.lz && this.raum.dt > 0) { const v = (a, b) => Math.max(-2, Math.min(2, (a - b) / this.raum.dt)); this.pv = [this.pv[0] * 0.8 + v(mx, this.lz[0]) * 0.2, this.pv[1] * 0.8 + v(my, this.lz[1]) * 0.2]; }
      else this.pv = this.pv.map((x) => x * 0.85);
      this.lz = [mx, my]; this.t += dt;
    }
    const q4 = (a) => new Float32Array(a);
    d.queue.writeBuffer(this.sBuf, 0, q4([this.sw, this.sh, dt, this.t, mx, my, this.pv[0], this.pv[1], 1, asp, Math.exp(-0.5 * dt), S.zeiger, ...F, S.gelb]));
    d.queue.writeBuffer(this.stBuf, 0, q4([asp, dt, this.t, 0]));
    d.queue.writeBuffer(this.sdBuf, 0, q4([asp, S.staub, 0, 0, ...F, 0]));
    d.queue.writeBuffer(this.nBuf, 0, q4([B, Hh, this.t, asp, ...F, S.dichte, S.hell, mx, my, this.bild]));
    const { p, g } = this;
    if (dt > 0) {
      const gx = Math.ceil(this.sw / 8), gy = Math.ceil(this.sh / 8), c = enc.beginComputePass();
      c.setPipeline(p.adv); c.setBindGroup(0, g.adv[this.par]); c.dispatchWorkgroups(gx, gy);
      c.setPipeline(p.div); c.setBindGroup(0, g.div); c.dispatchWorkgroups(gx, gy);
      c.setPipeline(p.jac); for (let i = 0; i < q.jac; i++) { c.setBindGroup(0, g.jac[i & 1]); c.dispatchWorkgroups(gx, gy); }
      c.setPipeline(p.proj); c.setBindGroup(0, g.proj); c.dispatchWorkgroups(gx, gy);
      c.setPipeline(p.staubCs); c.setBindGroup(0, g.staubCs); c.dispatchWorkgroups(Math.ceil(NMAX / 64));
      c.end();
      this.par ^= 1; this.bild++;
    }
    const pass = enc.beginRenderPass({ colorAttachments: [{ view: this.aus.createView(), clearValue: [0, 0, 0, 0], loadOp: 'clear', storeOp: 'store' }] });
    pass.setPipeline(p.nebel); pass.setBindGroup(0, g.nebel[this.par ^ 1]); pass.draw(3);
    pass.setPipeline(p.staub); pass.setBindGroup(0, g.staub); pass.draw(6, q.n);
    pass.end();
    return this.aus;
  }

  // ---------- Regler
  get gruppen() {
    const r = ([k, name, min, max, schritt, info]) => ({ k, name, min, max, schritt, wert: STANDARD[k], info });
    return [
      { id: 'farbe', titel: 'Nebelfarbe', offen: true, regler: REGLER.slice(0, 3).map(r) },
      { id: 'nebel', titel: 'Nebel und Strömung', offen: true, regler: REGLER.slice(3).map(r) },
    ];
  }
  set(k, v) { this.S[k] = +v; }
  reize() { return []; }
  neuAufsetzen() { this.t = 0; this.sw = 0; }      // Gitter wird im nächsten Bild leer neu gebaut
  stats() { return this.sw ? `Strömung ${this.sw}×${this.sh} · ${(STUFE[this.raum.stufe] ?? STUFE.mittel).n} Körner` : ''; }
  frei() { this.raum.kette.vergiss(this.aus); }
}
