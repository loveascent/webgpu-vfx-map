// TEILCHEN-SYSTEM (Funken/Brocken) – nur Verwaltung: Ringpuffer-Kopf, wie viele pro Bild entstehen.
// Rechnung: formeln/teilchen/ballistik.wgsl
import { Rechenpass } from '../kern/gpu.js';
import { wgsl } from '../kern/wgsl.js';

export const TEILCHEN_MAX = 32768;          // 32 Byte je Teilchen → 1 MB
const ARTEN = ['uni', 'uni', 'uni', 'buf'];

export class Teilchen {
  static async bauen(device, kopfWgsl, puffer) {
    const code = kopfWgsl + await wgsl('loeser/teilchen.wgsl');
    return new Teilchen(device, puffer,
      new Rechenpass(device, code, 'ausstossPass', ARTEN), new Rechenpass(device, code, 'bewegungPass', ARTEN));
  }

  constructor(device, puffer, aus, bew) {
    this.device = device; this.puffer = puffer; this.aus = aus; this.bew = bew;
    this.buf = device.createBuffer({ size: TEILCHEN_MAX * 32, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    this.jobA = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.jobB = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.leeren();
  }

  /** Alle Teilchen „tot“: alter = 10⁹ (Feld 7 von 8). */
  leeren() {
    const f = new Float32Array(TEILCHEN_MAX * 8);
    for (let i = 7; i < f.length; i += 8) f[i] = 1e9;
    this.device.queue.writeBuffer(this.buf, 0, f);
    this.kopf = 0; this.rest = 0; this.keim = 1;
  }

  /** rate [1/s]·Δt neue Teilchen + optional ein Stoß (Explosion). */
  schritt(enc, dt, rate, stoss = 0) {
    const { R, W } = this.puffer, q = this.device.queue;
    this.rest += rate * dt + stoss;
    const anzahl = Math.min(Math.floor(this.rest), TEILCHEN_MAX);
    this.rest -= anzahl;
    if (anzahl > 0) {
      q.writeBuffer(this.jobA, 0, new Uint32Array([this.kopf, anzahl, this.keim, TEILCHEN_MAX]));
      this.aus.lauf(enc, this.aus.gruppe([R, W, this.jobA, this.buf], 'a'), Math.ceil(anzahl / 64));
      this.kopf = (this.kopf + anzahl) % TEILCHEN_MAX;
      this.keim = (this.keim + anzahl * 6 + 7919) >>> 0;
    }
    q.writeBuffer(this.jobB, 0, new Uint32Array([0, 0, 0, TEILCHEN_MAX]));
    this.bew.lauf(enc, this.bew.gruppe([R, W, this.jobB, this.buf], 'b'), TEILCHEN_MAX / 64);
  }
}
