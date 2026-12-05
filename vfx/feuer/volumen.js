// Volumenbild eines Gasballs: eigener Renderer, angepasste Kopie von lib/licht/volumen.js.
// Hier ohne Strahl, festen Körper und Szenentiefe: Lichtgitter (Durchlässigkeit zur Sonne) + Strahlverfolgung durch das Gasgitter.
// Alles im Rahmen des Balls. Ausgabe: lineares HDR, vormultipliziert (L, 1 − Durchlässigkeit).
import { modul, rechnen, uniform, textur3d, binden, verteilen } from '../../lib/kern/gpu.js';

// Dynamischer Aufruf (kein Literal), damit ein Bündler die Shader-Dateien nicht in umbenannte Assets verwandelt.
const hier = (d) => new URL(d, import.meta.url).href;

export class FeuerVolumen {
  static async erstellen(gpu, gas, planck) { const v = new FeuerVolumen(gpu, gas, planck); await v.bauen(); return v; }
  constructor(gpu, gas, planck) {
    this.gpu = gpu; this.gas = gas; this.planck = planck;
    this.p = { kond: [0.75, 0.72, 0.68], sigmaKond: 22, staub: [0.55, 0.45, 0.36], sigmaStaub: 22,
      dampfGluehen: 0, planckSkala: 0, g: 0.4, randZellen: 8, umgebung: 0.02 };
  }
  async bauen() {
    const { gpu, gas } = this;
    this.uK = uniform(gpu, 80, 'feuer.kamera');
    this.uB = uniform(gpu, 96, 'feuer.volumenBild');
    this.lichtN = gas.n.map((x) => Math.max(1, x >> 1));
    this.licht = textur3d(gpu, this.lichtN, 'rgba16float', 'feuer.licht');
    // Der Gaslöser schreibt die Gitterlage erst beim ersten Rechenschritt; angehalten gebaut braucht das Bild sie sofort
    gpu.device.queue.writeBuffer(gas.uVol, 0, gas.volumenDaten());
    const [mL, mV] = await Promise.all([modul(gpu, hier('feuer_volumen_licht.wgsl')), modul(gpu, hier('feuer_volumen.wgsl'))]);
    this.plL = rechnen(gpu, mL, 'licht');
    this.plV = gpu.device.createRenderPipeline({ label: 'feuer.bild', layout: 'auto', vertex: { module: mV, entryPoint: 'vollbild' },
      fragment: { module: mV, entryPoint: 'bild', targets: [{ format: 'rgba16float' }] } });
    this.bgL = binden(gpu, this.plL, 0, [gas.uVol, this.uB, gas.skal, gpu.lineareSampler, this.licht]);
    this.bgV = binden(gpu, this.plV, 0, [this.uK, gas.uVol, this.uB, gas.skal, this.licht, gpu.lineareSampler, this.planck]);
  }
  setzen(p) { Object.assign(this.p, p); }
  /** k = { pos (im Rahmen des Balls), vor, rechts, oben, tanHalbFov }; b × h = Bildgröße */
  kamera(k, b, h, zeit) {
    this.gpu.device.queue.writeBuffer(this.uK, 0, new Float32Array([...k.pos, k.tanHalbFov, ...k.vor, 0, ...k.rechts, 0, ...k.oben, 0, b, h, zeit, 1]));
  }
  /** sonne = [x, y, z (Einheitsvektor), Stärke]; Aufbau wie struct VolumenBild (ohne Tyndall, Treffpunkt-Licht, Schattenkugel) */
  schreiben(sonne) {
    const p = this.p;
    this.gpu.device.queue.writeBuffer(this.uB, 0, new Float32Array([...sonne, ...p.kond, p.sigmaKond, ...p.staub, p.sigmaStaub,
      p.dampfGluehen, 0, p.planckSkala, p.g, p.randZellen, p.umgebung, 0, 0, 0, 0, 0, 0]));
  }
  lichtRechnen(enc) {
    const pass = enc.beginComputePass({ label: 'feuer.licht' });
    verteilen(pass, this.plL, [this.bgL], this.lichtN, [4, 4, 4]);
    pass.end();
  }
  zeichnen(enc, ansicht) {
    const r = enc.beginRenderPass({ label: 'feuer.bild', colorAttachments: [{ view: ansicht, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }] });
    r.setPipeline(this.plV); r.setBindGroup(0, this.bgV); r.draw(3); r.end();
  }
}
