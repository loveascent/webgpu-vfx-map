// sim.js – Rechnung des Feuerstrahls: der eigene Gaslöser der Karte (lib/physik/gas: MacCormack-Advektion nach Selle u. a. 2008, Auftrieb
// des idealen Gases g (1 − T_a / T), Wirbelverstärkung nach Fedkiw, Stam, Jensen 2001, Mehrgitter-Druck, Newton- und Strahlungskühlung,
// Phasenwechsel nach Clausius-Clapeyron) plus die Düse als Gasquelle (feuerstrahl_quelle.wgsl), das Licht der Flamme (feuerstrahl_licht.wgsl)
// und die Funken (feuerstrahl_funken.wgsl). Ein Schritt: Quelle → Gas → Licht → Funken.
import { GasVolumen } from '../../lib/physik/gas/gas.js';
import { modul, rechnen, binden, verteilen, speicher, textur3d } from '../../lib/kern/gpu.js';

const hier = (d) => new URL(d, import.meta.url).href;
const WG = [4, 4, 4];
export const FUNKEN = 1000;
export const KASTEN = { groesse: 24, mitte: [0, 6, 0] };      // Meter: x −12…12, y 0…12, z −6…6
// Zellen je Achse (Vielfache von 16 für das Lichtfeld) und Auflösung des Volumenbildes
export const QUALITAET = {
  low: { res: [128, 64, 64], march: 0.5 },
  med: { res: [192, 96, 96], march: 0.5 },
  high: { res: [256, 128, 128], march: 0.75 },
  ultra: { res: [320, 160, 160], march: 1 },
};

// Baut Gas, Düsenquelle, Lichtfeld und Funken. uW = Uniform W (feuerstrahl_gemeinsam.wgsl), planck = Schwarzkörper-Tabelle.
export async function baueSim(gpu, q, uW, planck) {
  const d = gpu.device, lin = gpu.lineareSampler;
  const gas = await GasVolumen.erstellen(gpu, { n: q.res, ...KASTEN, name: 'feuerstrahl',
    g: 9.8, oben: [0, 1, 0], T0: 290, alpha: 0.05, newton: 1, strahlung: 0.02, wand: 4,
    zerfallKondensat: 0.2, zerfallStaub: 0.25, Tref: 2600, LRv: 40000, tau: 0.05, latent: 300, Tmax: 5000, vZyklen: 2, vmax: 45 });
  d.queue.writeBuffer(gas.uVol, 0, gas.volumenDaten());      // Gitterlage steht vor dem ersten Schritt fest

  const [mQ, mL, mF] = await Promise.all([modul(gpu, hier('feuerstrahl_quelle.wgsl')), modul(gpu, hier('feuerstrahl_licht.wgsl')), modul(gpu, hier('feuerstrahl_funken.wgsl'))]);
  const plQ = rechnen(gpu, mQ, 'quelle'), plS = rechnen(gpu, mL, 'strahlung'), plL = rechnen(gpu, mL, 'leuchten'), plF = rechnen(gpu, mF, 'funken');

  // Lichtfeld: Leistungsblöcke (16³ Zellen) und Lichtzellen (8³ Zellen)
  const nb = gas.n.map((x) => Math.ceil(x / 16)), nl = gas.n.map((x) => Math.ceil(x / 8));
  const leistung = textur3d(gpu, nb, 'rgba16float', 'feuerstrahl.leistung');
  const licht = textur3d(gpu, nl, 'rgba16float', 'feuerstrahl.licht');
  const fluss = textur3d(gpu, nl, 'rgba16float', 'feuerstrahl.fluss');

  const startPos = new Float32Array(FUNKEN * 4);
  for (let i = 0; i < FUNKEN; i++) { startPos[i * 4 + 1] = -10; startPos[i * 4 + 3] = (i / FUNKEN) * 2.3; }   // gestaffelte erste Leben, unter dem Boden geparkt
  const sparkPos = speicher(gpu, startPos.byteLength, 'feuerstrahl.funkenPos');
  const sparkVel = speicher(gpu, startPos.byteLength, 'feuerstrahl.funkenVel');
  d.queue.writeBuffer(sparkPos, 0, startPos);

  const bgQ = binden(gpu, plQ, 0, { 0: uW, 1: gas.uVol, 2: gas.S[0], 3: gas.V[0], 4: gas.quelleS, 5: gas.quelleV, 6: gas.rand });
  const bgS = binden(gpu, plS, 0, { 0: uW, 1: gas.uVol, 2: gas.S[0], 3: lin, 4: planck, 5: leistung });
  const bgL = binden(gpu, plL, 0, { 1: gas.uVol, 6: leistung, 7: licht, 8: fluss });
  const bgF = binden(gpu, plF, 0, { 0: uW, 1: gas.uVol, 2: sparkPos, 3: sparkVel, 4: gas.V[0], 5: lin });

  return {
    gas, licht, fluss, sparkPos, sparkVel, res: q.res, cells: q.res[0] * q.res[1] * q.res[2],
    /** ein Zeitschritt dt; S = Regler (Kühlung, Wirbel), g = Schwerebeschleunigung [m/s²] */
    schritt(enc, dt, S, g) {
      gas.setzen({ g, wirbel: S.wirbel, newton: S.newton, strahlung: S.strahlung, abkuehlung: S.abkuehl });
      let p = enc.beginComputePass({ label: 'Feuerstrahl Quelle' });
      verteilen(p, plQ, [bgQ], gas.n, WG); p.end();
      gas.schritt(enc, dt);
      p = enc.beginComputePass({ label: 'Feuerstrahl Licht und Funken' });
      verteilen(p, plS, [bgS], nb, WG);
      verteilen(p, plL, [bgL], nl, WG);
      p.setPipeline(plF); p.setBindGroup(0, bgF); p.dispatchWorkgroups(Math.ceil(FUNKEN / 64));
      p.end();
    },
    zuruecksetzen() { gas.zuruecksetzen(); d.queue.writeBuffer(sparkPos, 0, startPos); },
    destroy() { [gas.S, gas.V, gas.Sh, gas.Vh, gas.W, gas.rand, gas.quelleS, gas.quelleV, gas.uP, gas.uA, gas.uVol, gas.stufen.flatMap((s) => [s.p, s.b, s.r, ...s.u]),
      leistung, licht, fluss, sparkPos, sparkVel].flat(2).forEach((t) => { try { t.destroy(); } catch { /* schon weg */ } }); },
  };
}
