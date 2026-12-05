// VFX „Flow“: Teilchenfluid mit MLS-MPM (64³-Gitter, Teilchen als abgerundete Metallquader entlang der Strömung), dunkle Umgebung.
// Eigener Code: Löser lib/mpm/kern.js (Hu et al. 2018, Tait-Zustandsgleichung) mit einem Antriebsfeld aus ebenen Wellen (divergenzfrei) als „Rauschen“;
// Darstellung in metall.wgsl, Quader in quader.js. Von „Flow“ (Holtsetio) stammt nur die Idee (Fluss aus Quadern, Metall, dunkel), kein Code.
// Eingebettet: die Kamera kommt von der Karte, das Bild geht als vormultiplizierte rgba16float-Textur (linear, HDR) mit transparentem Hintergrund zurück.
import { MpmKern, fuelleKugel } from '../../lib/mpm/kern.js';
import { Zeigerpunkt } from '../../lib/mpm/zeiger.js';
import { baueQuader } from './quader.js';
import { persp, lookAt, mul4 } from '../../core/matrix.js';

const FORMAT = 'rgba16float', GITTER = 64, MITTE = GITTER / 2, KUGEL = 0.4 * GITTER, MAX_TEILCHEN = 8192 * 16;   // Anfangskugel: Radius 0.4 des Gitters
const AUFL = { niedrig: 0.5, mittel: 0.7, hoch: 0.85, ultra: 1 };
const C0 = 30, GAMMA = 5, SCHWERE = 10, ANTRIEB = 3, MAUS_R = 9;                  // Schallgeschwindigkeit (Zellen/s), Exponent, Beschleunigungen (Zellen/s²)
const STANDARD = { groesse: 1.2, teilchen: 8192 * 4, groesseTeilchen: 1, tempo: 1, rauschen: 1, dichte: 1, schwerkraft: 0, maus: 1, lauf: 1 };
const VOLUMEN = (4 / 3) * Math.PI * KUGEL ** 3;

export default {
  radius: 1.2, platz: 3, faellt: false,
  standard: STANDARD,
  erzeuge: async (raum, v) => { const f = new Flow(raum, v); await f.laden(); return f; },
};

class Flow {
  constructor(raum, v) {
    this.raum = raum; this.dev = raum.gpu.device; this.name = v.name; this.pos = [...v.pos]; this.vel = [0, 0, 0];
    this.standard = { ...STANDARD }; this.S = { ...STANDARD, ...v.S }; this.radius = this.S.groesse;
    this.B = 0; this.H = 0; this.zp = new Zeigerpunkt();
  }
  async laden() {
    const d = this.dev;
    this.kern = await MpmKern.erzeuge(d, { gitter: [GITTER, GITTER, GITTER], kapazitaet: MAX_TEILCHEN, name: this.name });
    Object.assign(this.kern.p, { steif: C0 * C0 / GAMMA, gamma: GAMMA, visk: 0.2, vmax: 30, zug: 0.03 * C0 * C0 / GAMMA, mausRadius: MAUS_R, mausRate: 30 });
    this.kern.setzeAntriebsfeld(26, 1.1, 7);
    this.startwerte();
    // Darstellung
    const q = baueQuader();
    this.indexAnzahl = q.index.length;
    this.ecken = d.createBuffer({ label: `${this.name}: Quader`, size: q.daten.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST }); d.queue.writeBuffer(this.ecken, 0, q.daten);
    this.index = d.createBuffer({ label: `${this.name}: Index`, size: q.index.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST }); d.queue.writeBuffer(this.index, 0, q.index);
    this.blickPuffer = d.createBuffer({ label: `${this.name}: Blick`, size: 144, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.blick = new Float32Array(36);
    const code = await (await fetch(new URL('./metall.wgsl', import.meta.url))).text();
    const modul = d.createShaderModule({ label: `${this.name}: metall.wgsl`, code });
    this.zeichnen = d.createRenderPipeline({
      label: `${this.name}: Metall`, layout: 'auto',
      vertex: { module: modul, entryPoint: 'vs', buffers: [{ arrayStride: 12, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }] }] },
      fragment: { module: modul, entryPoint: 'fs', targets: [{ format: FORMAT }] },
      primitive: { topology: 'triangle-list', cullMode: 'back' },
      depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' },
      multisample: { count: 4 },
    });
    this.zeichenBindung = d.createBindGroup({ layout: this.zeichnen.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: { buffer: this.blickPuffer } }, { binding: 1, resource: { buffer: this.kern.ort } }, { binding: 2, resource: { buffer: this.kern.tempo } }] });
  }

  /** Teilchen in einer Kugel auf einem verwackelten Gitter (ruhiger Start), Ruhe */
  startwerte() {
    const n = Math.round(this.S.teilchen), { orte } = fuelleKugel([MITTE, MITTE, MITTE], KUGEL, n, 0.3);
    this.kern.setzeTeilchen(orte);
    this.nAkt = n; this.zeit = 0;
  }
  /** Abstand der Teilchen (Zellen) bei der gewählten Zahl */
  get abstand() { return Math.cbrt(VOLUMEN / Math.max(1, this.S.teilchen)); }

  rechnen(enc, s, K) {
    const p = this.kern.p, n = this.kern.anzahl, dt = this.raum.dt * s.tempo;
    p.masse = (0.7 * VOLUMEN * s.dichte) / n;                       // mittlere Dichte 0.7 unter der Ruhedichte: kein Druck, solange nichts gepresst wird
    p.antrieb = ANTRIEB * s.rauschen;
    const g = s.schwerkraft;
    if (g === 0) Object.assign(p, { schwereArt: 0, schwere: [0, 0, -1], schwereBetrag: SCHWERE });
    else if (g === 1) Object.assign(p, { schwereArt: 0, schwere: [0, -1, 0], schwereBetrag: SCHWERE });
    else Object.assign(p, { schwereArt: 1, schwere: [MITTE, MITTE, MITTE], schwereBetrag: SCHWERE });
    // Maus: Punkt auf dem Zeigerstrahl (vordere Oberfläche der Anfangskugel), Geschwindigkeit in Zellen/s
    const m = 64 / K, mitte = this.pos;
    const z = s.maus > 0.5 && !this.raum.greift ? this.zp.bestimme(this.raum.zeiger.strahl, mitte, KUGEL / m, this.raum.dt) : (this.zp.alt = null);
    if (z) {
      p.maus = [0, 1, 2].map((i) => MITTE + (z.punkt[i] - this.pos[i]) * m);
      p.mausV = z.v.map((x) => x * m); const l = Math.hypot(...p.mausV); if (l > 40) p.mausV = p.mausV.map((x) => x * 40 / l);
      p.mausStaerke = Math.min(1, l / 8);
    } else p.mausStaerke = 0;
    this.kern.schritt(enc, dt);
  }

  zeichne(enc, k, W, H) {
    const d = this.dev, a = AUFL[this.raum.stufe] ?? 0.7, s = this.S;
    const B = Math.max(16, Math.round(W * a)), Hh = Math.max(16, Math.round(H * a));
    this.radius = s.groesse;
    const K = 2 * s.groesse;                                                // Kantenlänge des Gitters in Metern
    if (B !== this.B || Hh !== this.H) {
      this.raum.kette.vergiss(this.aus); this.aus?.destroy(); this.msaa?.destroy(); this.tiefe?.destroy();
      this.aus = d.createTexture({ label: `${this.name}: Bild`, size: [B, Hh], format: FORMAT, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
      this.msaa = d.createTexture({ size: [B, Hh], format: FORMAT, sampleCount: 4, usage: GPUTextureUsage.RENDER_ATTACHMENT });
      this.tiefe = d.createTexture({ size: [B, Hh], format: 'depth24plus', sampleCount: 4, usage: GPUTextureUsage.RENDER_ATTACHMENT });
      this.B = B; this.H = Hh;
    }
    if (Math.round(s.teilchen) !== this.nAkt) this.startwerte();            // andere Teilchenzahl: Kugel neu füllen
    if (this.physik && this.raum.dt > 0 && s.lauf > 0.5) this.rechnen(enc, s, K);
    // Blick im Raum des Lösers (Zellen): Auge relativ zur Mitte, Maßstab Zellen je Meter
    const m = 64 / K, auge = [0, 1, 2].map((i) => MITTE + (k.pos[i] - this.pos[i]) * m);
    const vor = k.vor, ziel = auge.map((x, i) => x + vor[i]);
    const P = persp(k.fov, B / Hh, 0.05 * m, 4000 * m), V = lookAt(auge, ziel, k.oben), b = this.blick;
    b.set(mul4(P, V), 0);
    const so = this.raum.sonne, li = this.raum.licht ?? {}, ab = this.abstand * s.groesseTeilchen;
    b.set([...auge, 0], 16); b.set([...so, 2.2 * (li.staerke ?? 1)], 20); b.set([...(li.farbe ?? [1, 0.97, 0.92]), 0.3], 24);
    b.set([0.27 * ab, 1.16 * ab, 0.09 * ab, 0.03], 28); b.set([20, 1.9, 0, 0], 32);
    d.queue.writeBuffer(this.blickPuffer, 0, b);
    const pass = enc.beginRenderPass({
      colorAttachments: [{ view: this.msaa.createView(), resolveTarget: this.aus.createView(), loadOp: 'clear', storeOp: 'discard', clearValue: [0, 0, 0, 0] }],
      depthStencilAttachment: { view: this.tiefe.createView(), depthLoadOp: 'clear', depthStoreOp: 'discard', depthClearValue: 1 },
    });
    pass.setPipeline(this.zeichnen); pass.setBindGroup(0, this.zeichenBindung);
    pass.setVertexBuffer(0, this.ecken); pass.setIndexBuffer(this.index, 'uint16');
    pass.drawIndexed(this.indexAnzahl, this.kern.anzahl);
    pass.end();
    return this.aus;
  }

  get gruppen() {
    const d = this.standard, r = (k, name, min, max, schritt, info) => ({ k, name, min, max, schritt, wert: d[k], info });
    return [{ id: 'flow', titel: 'Effekt', offen: true,
      wahl: [{ k: 'schwerkraft', name: 'Schwerkraft', optionen: [[0, 'nach hinten'], [1, 'nach unten'], [2, 'zur Mitte']], wert: d.schwerkraft }],
      haken: [{ k: 'maus', name: 'Maus schiebt', an: d.maus, info: 'Der Zeiger schiebt die Teilchen an (wirkt auch beim Kamera-Ziehen).' },
        { k: 'lauf', name: 'Simulation läuft', an: d.lauf }],
      regler: [r('teilchen', 'Teilchen', 4096, MAX_TEILCHEN, 4096), r('groesseTeilchen', 'Teilchengröße (x)', 0.5, 2, 0.1),
        r('rauschen', 'Rauschen', 0, 2, 0.01), r('tempo', 'Tempo (x)', 0.1, 2, 0.1), r('dichte', 'Dichte (x)', 0.4, 2, 0.1),
        r('groesse', 'Breite des Würfels (m/2)', 0.4, 3, 0.05)] }];
  }
  set(k, v) { this.S[k] = +v; }
  get aktionen() { return [{ name: 'Neu verteilen', tat: () => this.startwerte() }]; }
  neuAufsetzen() { this.startwerte(); }
  stats() { return `${(this.S.teilchen / 1000).toFixed(0)}k Teilchen`; }
  frei() {
    this.raum.kette.vergiss(this.aus); this.aus?.destroy(); this.msaa?.destroy(); this.tiefe?.destroy();
    this.ecken?.destroy(); this.index?.destroy(); this.blickPuffer?.destroy(); this.kern?.frei();
  }
}
