// GAS-LÖSER (Euler-Gitter) – nur die REIHENFOLGE der Pässe; jede Rechnung steht in formeln/.
// Ein Zeitschritt Δt:
//   1 Skalare     q ← Advektion → Verbrennung → Abklingen → Quellen          (ρ, θ, F, ẇ)
//   2 Advektion-U u ← (u·∇)u, Dämpfung
//   3 Rotation    ω = ∇×u
//   4 Kräfte      u += Δt·(Auftrieb + Wirbel + Turbulenz + Coriolis) + Quellen
//   5 Divergenz   d = ∇·u − E·ẇ
//   6 Jacobi ×n   ∇²p = d
//   7 Projektion  u ← u − ∇p
// Danach je Bild: Schatten (T_Sonne je Zelle).
import { feld3, Rechenpass } from '../kern/gpu.js';
import { wgsl } from '../kern/wgsl.js';

const KOPF = ['uni', 'uni', 'samp'];

export class GasLoeser {
  static async bauen(device, n, kopfWgsl, puffer) {
    const p = (datei, einstieg, arten) => wgsl(datei).then(c => new Rechenpass(device, kopfWgsl + c, einstieg, [...KOPF, ...arten]));
    const [maske, skalare, advU, rot, kraefte, div, jac, proj, schatten] = await Promise.all([
      p('loeser/maske.wgsl', 'maskePass', ['sto3:r32float']),
      p('loeser/skalare.wgsl', 'skalarPass', ['tex3', 'tex3', 'utex3', 'sto3:rgba16float']),
      p('loeser/advektion-u.wgsl', 'advektionUPass', ['tex3', 'utex3', 'sto3:rgba16float']),
      p('loeser/rotation.wgsl', 'rotationPass', ['tex3', 'sto3:rgba16float']),
      p('loeser/kraefte.wgsl', 'kraeftePass', ['tex3', 'tex3', 'tex3', 'utex3', 'sto3:rgba16float']),
      p('loeser/druck-paesse.wgsl', 'divergenzPass', ['tex3', 'tex3', 'utex3', 'sto3:r32float']),
      p('loeser/druck-paesse.wgsl', 'jacobiPass', ['utex3', 'utex3', 'utex3', 'sto3:r32float']),
      p('loeser/projektion.wgsl', 'projektionPass', ['tex3', 'utex3', 'utex3', 'sto3:rgba16float']),
      p('loeser/schatten.wgsl', 'schattenPass', ['tex3', 'utex3', 'sto3:rgba16float']),
    ]);
    return new GasLoeser(device, n, puffer, { maske, skalare, advU, rot, kraefte, div, jac, proj, schatten });
  }

  constructor(device, n, puffer, paesse) {
    this.device = device; this.puffer = puffer; this.P = paesse;
    this.neu(n);
  }

  /** Felder (neu) anlegen – WebGPU liefert sie mit 0 gefüllt; das ist gleichzeitig „Zurücksetzen“. */
  neu(n) {
    for (const t of Object.values(this.F || {}).flat()) t.destroy();
    const d = this.device;
    this.n = n;
    this.F = {
      u: [feld3(d, n, 'rgba16float', 'u A'), feld3(d, n, 'rgba16float', 'u B')],
      q: [feld3(d, n, 'rgba16float', 'q A'), feld3(d, n, 'rgba16float', 'q B')],
      p: [feld3(d, n, 'r32float', 'p A'), feld3(d, n, 'r32float', 'p B')],
      w: [feld3(d, n, 'rgba16float', 'ω')],
      d: [feld3(d, n, 'r32float', 'd')],
      m: [feld3(d, n, 'r32float', 'Maske')],
      s: [feld3(d, n, 'rgba16float', 'T_Sonne')],
    };
    for (const pass of Object.values(this.P)) pass.gruppen.clear();
    this.i = 0;          // welches u/q gerade gilt
    this.j = 0;          // welches p gerade gilt
    this.maskeFehlt = true;
  }

  get q() { return this.F.q[this.i]; }
  get maske() { return this.F.m[0]; }
  get schatten() { return this.F.s[0]; }

  schritt(enc, druckIter) {
    const { R, W, lin } = this.puffer, F = this.F, P = this.P, n = this.n, a = this.i, b = 1 - a;
    const k = [R, W, lin];
    if (this.maskeFehlt) { P.maske.gitter(enc, P.maske.gruppe([...k, F.m[0]], 'm'), n); this.maskeFehlt = false; }
    P.skalare.gitter(enc, P.skalare.gruppe([...k, F.q[a], F.u[a], F.m[0], F.q[b]], 'q' + a), n);
    P.advU.gitter(enc, P.advU.gruppe([...k, F.u[a], F.m[0], F.u[b]], 'u' + a), n);
    P.rot.gitter(enc, P.rot.gruppe([...k, F.u[b], F.w[0]], 'w' + b), n);
    P.kraefte.gitter(enc, P.kraefte.gruppe([...k, F.u[b], F.q[b], F.w[0], F.m[0], F.u[a]], 'f' + a), n);
    P.div.gitter(enc, P.div.gruppe([...k, F.u[a], F.q[b], F.m[0], F.d[0]], 'd' + a), n);
    for (let it = 0; it < druckIter; it++) {
      const j = this.j;
      P.jac.gitter(enc, P.jac.gruppe([...k, F.p[j], F.d[0], F.m[0], F.p[1 - j]], 'p' + j), n);
      this.j = 1 - j;
    }
    P.proj.gitter(enc, P.proj.gruppe([...k, F.u[a], F.p[this.j], F.m[0], F.u[b]], 'P' + a + this.j), n);
    this.i = b;
  }

  licht(enc) {
    const { R, W, lin } = this.puffer;
    this.P.schatten.gitter(enc, this.P.schatten.gruppe([R, W, lin, this.q, this.F.m[0], this.F.s[0]], 's' + this.i), this.n);
  }
}
