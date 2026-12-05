// BILD – Reihenfolge: Szene (Körper + Volumen + Laser) → Funken (additiv) → Bloom-Pyramide → Ausgabetextur (HDR, vormultipliziert, durchsichtiger Hintergrund).
import { layoutAus } from '../kern/gpu.js';
import { wgsl } from '../kern/wgsl.js';

const VF = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
const ADD = { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: { srcFactor: 'one', dstFactor: 'one' } };
const STUFEN = 5;

export class Renderer {
  static async bauen(device, format, kopfWgsl, puffer) {
    const [szene, funken, nach] = await Promise.all(['bild/szene.wgsl', 'bild/funken.wgsl', 'bild/nach.wgsl'].map(p => wgsl(p)));
    return new Renderer(device, format, puffer, kopfWgsl, { szene, funken, nach });
  }

  constructor(device, format, puffer, kopf, code) {
    this.device = device; this.puffer = puffer;
    const modul = (c, n) => {
      const m = device.createShaderModule({ label: n, code: kopf + c });
      m.getCompilationInfo().then(i => i.messages.filter(x => x.type === 'error').forEach(x => console.error(`[${n}] Zeile ${x.lineNum}: ${x.message}`)));
      return m;
    };
    const mS = modul(code.szene, 'szene'), mF = modul(code.funken, 'funken'), mN = modul(code.nach, 'nach');
    const pipe = (m, vs, fs, arten, ziele, extra = {}) => {
      const layout = layoutAus(device, arten, VF);
      return { layout, p: device.createRenderPipeline({
        layout: device.createPipelineLayout({ bindGroupLayouts: [layout] }),
        vertex: { module: m, entryPoint: vs }, fragment: { module: m, entryPoint: fs, targets: ziele }, ...extra }) };
    };
    const hdr = 'rgba16float';
    this.szene = pipe(mS, 'vollbild', 'szeneFrag', ['uni', 'uni', 'samp', 'tex3', 'tex3'], [{ format: hdr }, { format: 'r32float' }]);
    this.funken = pipe(mF, 'funkeVert', 'funkeFrag', ['uni', 'uni', 'rbuf', 'utex2'], [{ format: hdr, blend: ADD }]);
    const n2 = ['uni', 'uni', 'samp', 'tex2'];
    this.hell = pipe(mN, 'vollbild', 'hellFrag', n2, [{ format: hdr }]);
    this.runter = pipe(mN, 'vollbild', 'runterFrag', n2, [{ format: hdr }]);
    this.hoch = pipe(mN, 'vollbild', 'hochFrag', n2, [{ format: hdr, blend: ADD }]);
    this.ausgabe = pipe(mN, 'vollbild', 'ausgabeFrag', [...n2, 'tex2'], [{ format: hdr }]);
    this.groesse = [0, 0];
  }

  /** Ziel-Texturen passend zur Rechenauflösung (neu, wenn sich die Größe ändert; Rückgabe true = neu, die alte Ausgabetextur ist zerstört). */
  ziele(b, h) {
    if (this.groesse[0] === b && this.groesse[1] === h) return false;
    for (const t of [this.hdr, this.tiefe, this.aus, ...(this.bloom || [])]) t?.destroy();
    const d = this.device, U = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING;
    this.hdr = d.createTexture({ size: [b, h], format: 'rgba16float', usage: U });
    this.tiefe = d.createTexture({ size: [b, h], format: 'r32float', usage: U });
    this.aus = d.createTexture({ size: [b, h], format: 'rgba16float', usage: U });
    this.bloom = [];
    for (let k = 1; k <= STUFEN; k++) {
      this.bloom.push(d.createTexture({ size: [Math.max(1, b >> k), Math.max(1, h >> k)], format: 'rgba16float', usage: U }));
    }
    this.groesse = [b, h];
    return true;
  }

  pass(enc, ziel, pipe, ressourcen, laden = false, ecken = 3, instanzen = 1) {
    const r = enc.beginRenderPass({ colorAttachments: (Array.isArray(ziel) ? ziel : [ziel]).map(t => ({
      view: t.createView ? t.createView() : t, loadOp: laden ? 'load' : 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] })) });
    r.setPipeline(pipe.p);
    r.setBindGroup(0, this.device.createBindGroup({ layout: pipe.layout,
      entries: ressourcen.map((x, binding) => ({ binding, resource: x instanceof GPUBuffer ? { buffer: x } : x instanceof GPUTexture ? x.createView() : x })) }));
    r.draw(ecken, instanzen);
    r.end();
  }

  zeichnen(enc, gas, teilchen, teilchenMax) {
    const { R, W, lin } = this.puffer;
    this.pass(enc, [this.hdr, this.tiefe], this.szene, [R, W, lin, gas.q, gas.schatten]);
    this.pass(enc, this.hdr, this.funken, [R, W, teilchen.buf, this.tiefe], true, 6, teilchenMax);
    this.pass(enc, this.bloom[0], this.hell, [R, W, lin, this.hdr]);
    for (let k = 1; k < STUFEN; k++) this.pass(enc, this.bloom[k], this.runter, [R, W, lin, this.bloom[k - 1]]);
    for (let k = STUFEN - 1; k > 0; k--) this.pass(enc, this.bloom[k - 1], this.hoch, [R, W, lin, this.bloom[k]], true);
    this.pass(enc, this.aus, this.ausgabe, [R, W, lin, this.hdr, this.bloom[0]]);
  }
}
