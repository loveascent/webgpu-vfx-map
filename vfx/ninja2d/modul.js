// VFX „Ninja-Kern 2D“: eine 2D-Euler-Strömung treibt eine 3D-Darstellung. Drei Einträge, ein Kern:
//   SPUREN  Maler ohne Strömung (Sand, Schnee, Matsche): Tritte graben Mulden mit Wulst, die Spur erholt sich
//   WASSER  Bach im Gelände: dichte Einstellung (Dichte sammelt sich), Gefälle schiebt, Felsen und Ufer sind Wand, Pinsel = Beine/Gegenstände
//   FEUER   Kamerafläche: Auftrieb, Wirbelverstärkung, Planck-Farbe, Fließrauschen für das Feindetail
// Idee und Aufbau nach dem FluidNinja-LIVE-2-Handbuch (Kap. 1, 4.1, 4.9, 4.10, 6.1, 8.4, 12): 2D-Simulation → Puffer (Geschwindigkeit, Dichte, Höhe) → Darstellung.
// Code und Formeln sind eigen (Stam 1999, Fedkiw/Stam/Jensen 2001); Werte der Regler sind eigene Abstimmung, nicht aus Ninja kopiert.
// WECHSELWIRKUNG (core/reize.js):
//   empfängt  jeden Reiz im Gebiet als Pinsel (Ort, Radius, Geschwindigkeit aus der Bewegung) – Gegenstände und Spieler hinterlassen Spuren und Wellen
//   meldet    Wasser: Kapsel entlang des Bachs, nass (löscht Feuer, Gras) · Feuer: heißer Kern mit Aufwind
import { modul, rechnen, uniform, speicher, binden } from '../../lib/kern/gpu.js';
import { schwarzkoerperTabelle } from '../../lib/licht/schwarzkoerper.js';

const hier = (d) => new URL(d, import.meta.url).href;
const GITTER = { niedrig: 128, mittel: 192, hoch: 256, ultra: 384 };
const MAXP = 32, FMT = 'rgba16float';
const TU = GPUTextureUsage;

const GEMEINSAM = [
  ['groesse', 'Größe (m)', 1.5, 12, 0.5, 6, 'Kantenlänge des simulierten Gebiets. Das Gitter bleibt gleich groß, größer heißt gröber.'],
  ['licht', 'Licht', 0.2, 3, 0.05, 1, 'Sonnenhelligkeit auf der Fläche.'],
  ['zeiger', 'Zeiger malt', 0, 1, 1, 1, '1 = die Maus ist ein Pinsel (Fußtritt, Hand, Welle).'],
  ['laeufer', 'Testläufer', 0, 1, 1, 1, '1 = ein Läufer geht durch das Gebiet (zum Ausprobieren und Messen).'],
];
const REGLER = {
  spuren: [
    ['material', 'Material (0 Sand, 1 Schnee, 2 Matsche)', 0, 2, 1, 0, 'Farbe und Tiefe der Fläche.'],
    ['tiefe', 'Trittiefe (m)', 0.005, 0.12, 0.005, 0.04, 'Wie tief ein Tritt eindrückt (Ninja: Pinseltiefe).'],
    ['erholung', 'Erholung (1/s)', 0, 0.5, 0.005, 0.02, 'Wie schnell sich die Spur wieder füllt. 0 = bleibt für immer.'],
    ['pinsel', 'Trittgröße (m)', 0.05, 0.6, 0.01, 0.16, 'Radius eines Trittes.'],
  ],
  wasser: [
    ['zufluss', 'Zufluss (m/s)', 0.05, 1.5, 0.01, 0.55, 'Strömungsgeschwindigkeit am Einlass.'],
    ['hang', 'Gefälle-Kraft (m/s²)', 0, 20, 0.5, 9.8, 'Wie stark die Neigung der Wasseroberfläche das Wasser schiebt (Erdbeschleunigung = 9,8).'],
    ['reibung', 'Bettreibung (1/s)', 0, 6, 0.1, 1.6, 'Bremst das Wasser am Grund.'],
    ['dichtesumme', 'Dichte-Anhäufung', 0.95, 1.1, 0.005, 1.03, 'Über 1 = „dichte“ Einstellung: das Wasser füllt das Bett und breitet sich aus (Ninja: DensityAccumulation).'],
    ['wirbel', 'Wirbelverstärkung', 0, 8, 0.1, 1.2, 'Kleinwirbel hinter Felsen und Beinen.'],
    ['tiefe', 'Wassertiefe (m)', 0.01, 0.2, 0.005, 0.07, 'Tiefe bei Dichte 1.'],
    ['truebung', 'Trübung', 0, 3, 0.05, 1, 'Wie schnell das Wasser mit der Tiefe undurchsichtig wird.'],
    ['schaum', 'Schaum', 0, 2, 0.05, 0.5, 'Gischt in schneller Strömung und am Ufer.'],
    ['fliessen', 'Fließrauschen', 0, 2, 0.05, 1, 'Wellenmuster, das die Strömung mitträgt.'],
    ['druck', 'Druckschritte', 2, 40, 2, 10, 'Rot-Schwarz-Schritte je Bild. Mehr = genauer, teurer.'],
    ['relax', 'Relaxation ω', 1, 1.95, 0.05, 1.7, 'Überrelaxation (SOR). 1 = Gauß-Seidel.'],
  ],
  feuer: [
    ['staerke', 'Quellstärke', 0, 2, 0.05, 1, 'Wärme und Rauch der Quelle am Boden.'],
    ['auftrieb', 'Auftrieb (m/s²)', 0, 40, 1, 12, 'Wie stark heißes Gas steigt.'],
    ['kuehl', 'Abkühlung (1/s)', 0.2, 4, 0.05, 2.2, 'Wie schnell das Gas abkühlt: bestimmt die Flammenhöhe.'],
    ['rauch', 'Rauchabklang (1/s)', 0, 2, 0.05, 0.8, 'Wie schnell der Rauch verschwindet.'],
    ['wirbel', 'Wirbelverstärkung', 0, 12, 0.1, 3, 'Gibt dem Gas die Kleinwirbel zurück.'],
    ['wind', 'Wind (m/s)', -4, 4, 0.1, 0.4, 'Seitenwind.'],
    ['detail', 'Feindetail', 0, 1, 0.05, 0.6, 'Fließrauschen über der Gitterauflösung (kostet fast nichts).'],
    ['glut', 'Helligkeit der Glut', 0.2, 4, 0.05, 1.8, 'Maßstab des Planck-Leuchtens.'],
    ['dicht', 'Deckkraft', 0.5, 12, 0.1, 4, 'Wie schnell der Rauch das Bild abdeckt.'],
    ['druck', 'Druckschritte', 2, 40, 2, 10, 'Rot-Schwarz-Schritte je Bild.'],
    ['relax', 'Relaxation ω', 1, 1.95, 0.05, 1.7, 'Überrelaxation (SOR).'],
  ],
};
const reglerFuer = (art) => [...GEMEINSAM.slice(0, 2), ...REGLER[art], ...GEMEINSAM.slice(2).filter((r) => art !== 'feuer' || r[0] === 'zeiger')];
const standardFuer = (art) => ({ ...Object.fromEntries(reglerFuer(art).map((r) => [r[0], r[5]])), ...(art === 'feuer' ? { groesse: 3 } : {}) });
const MODUS = { spuren: 0, wasser: 1, feuer: 2 };

const eintrag = (modus, art, name, extra = {}) => ({
  art, name, modus, faellt: false, radius: 0.1, platz: 7, verfahren: 'V-NINJA2D (Euler-Strömung 2D → 3D-Darstellung)', ...extra,
  regler: reglerFuer(modus), standard: standardFuer(modus),
  erzeuge(raum, vorgabe) { return new Ninja2D(raum, vorgabe, this, art); },
});
export const SPUREN = eintrag('spuren', 'ninja-spuren', 'Spuren (Sand, Schnee, Matsche)');
export const WASSER = eintrag('wasser', 'ninja-wasser', 'Bach im Gelände');
export const FEUER = eintrag('feuer', 'ninja-feuer', 'Feuer (Kamerafläche)', { platz: 4 });

class Ninja2D {
  constructor(raum, vorgabe, modulDef, art) {
    this.raum = raum; this.gpu = raum.gpu; this.dev = raum.gpu.device; this.modul = modulDef; this.art = vorgabe.art ?? art;
    this.modus = modulDef.modus; this.m = MODUS[this.modus];
    this.name = vorgabe.name; this.id = vorgabe.id; this.pos = [...vorgabe.pos]; this.start = [...vorgabe.pos]; this.vel = [0, 0, 0];
    this.radius = 0.1; this.S = { ...modulDef.standard, ...vorgabe.S };
    this.stufe = 'global'; this.physik = true; this.anzeigeWerte = false;
    this.bereit = false; this.baut = false; this.N = 0; this.par = 0; this.zeit = 0; this.ruhig = 0;
    this.lastZeiger = null; this.alt = new Map(); this.sonne = 0;
    this.halb = [3, 0.5, 3];
  }
  get stufenName() { return this.stufe === 'global' ? this.raum.stufe : this.stufe; }

  async baue(N) {
    this.baut = true;
    try {
      const { gpu, dev } = this;
      this.sim ??= await modul(gpu, hier('sim.wgsl'), 'ninja2d.sim');
      this.bild ??= await modul(gpu, hier('bild.wgsl'), 'ninja2d.bild');
      this.planck ??= this.m === 2 ? await schwarzkoerperTabelle(gpu) : null;
      const e = (n) => rechnen(gpu, this.sim, n);
      this.pl ??= Object.fromEntries(['terrain', 'curl', 'kraft', 'diverg', 'gsRot', 'gsSchwarz', 'projekt', 'dichte', 'spur', 'fertig'].map((n) => [n, e(n)]));
      this.rp ??= dev.createRenderPipeline({ layout: 'auto', vertex: { module: this.bild, entryPoint: 'vollbild' },
        fragment: { module: this.bild, entryPoint: this.m === 2 ? 'feuer' : 'boden', targets: [{ format: FMT }] } });
      this.alles?.forEach((o) => o.destroy());
      const tex = (l) => dev.createTexture({ label: 'ninja2d.' + l, size: [N, N], format: FMT, usage: TU.TEXTURE_BINDING | TU.STORAGE_BINDING });
      const buf = (l) => speicher(gpu, N * N * 4, 'ninja2d.' + l);
      const T = { velA: tex('velA'), velB: tex('velB'), dA: tex('dA'), dB: tex('dB'), terr: tex('terr'), hf: tex('hf') };
      const B = { press: buf('press'), divb: buf('div'), cur: buf('curl'), trl: buf('spur') };
      this.alles = [...Object.values(T), ...Object.values(B)];
      this.T = T; this.B = B; this.N = N; this.par = 0;
      this.uP ??= uniform(gpu, 1152, 'ninja2d.P'); this.uC ??= uniform(gpu, 80, 'ninja2d.kamera'); this.uR ??= uniform(gpu, 80, 'ninja2d.R');
      const p = this.pl, D = [T.dA, T.dB], sm = gpu.lineareSampler, u = this.uP;
      this.g = {
        terrain: binden(gpu, p.terrain, 0, { 0: u, 12: T.terr }),
        curl: binden(gpu, p.curl, 0, { 0: u, 2: T.velA, 9: B.cur }),
        kraft: [0, 1].map((k) => binden(gpu, p.kraft, 0, { 0: u, 1: sm, 2: T.velA, 3: T.velB, 4: D[k], 6: T.terr, 9: B.cur })),
        diverg: binden(gpu, p.diverg, 0, { 0: u, 2: T.velB, 8: B.divb }),
        gsRot: binden(gpu, p.gsRot, 0, { 0: u, 7: B.press, 8: B.divb }),
        gsSchwarz: binden(gpu, p.gsSchwarz, 0, { 0: u, 7: B.press, 8: B.divb }),
        projekt: binden(gpu, p.projekt, 0, { 0: u, 2: T.velB, 3: T.velA, 6: T.terr, 7: B.press }),
        dichte: [0, 1].map((k) => binden(gpu, p.dichte, 0, { 0: u, 1: sm, 2: T.velA, 4: D[k], 5: D[1 - k], 6: T.terr })),
        spur: binden(gpu, p.spur, 0, { 0: u, 10: B.trl }),
        fertig: [0, 1].map((k) => binden(gpu, p.fertig, 0, { 0: u, 4: D[1 - k], 6: T.terr, 10: B.trl, 11: T.hf })),
        bild: [0, 1].map((k) => binden(gpu, this.rp, 0, this.m === 2
          ? { 0: this.uC, 1: this.uR, 2: sm, 4: T.velA, 5: D[k], 6: this.planck }
          : { 0: this.uC, 1: this.uR, 2: sm, 3: T.hf, 4: T.velA })),
      };
      this.terrainFertig = false; this.bereit = true; this.ruhig = 0;
      this.raum.menueNeu?.();
    } catch (err) { console.error('Ninja2D:', err); this.bereit = false; }
    finally { this.baut = false; }
  }

  texturen(b, h) {
    if (this.b === b && this.h === h) return;
    this.raum.kette.vergiss(this.aus); this.aus?.destroy();
    this.aus = this.dev.createTexture({ label: 'ninja2d.bild', size: [b, h], format: FMT, usage: TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING });
    this.b = b; this.h = h;
  }

  /** Pinselpunkte dieses Bildes: Läufer, Zeiger, Reize anderer Effekte. Rückgabe: Liste { u, v, r (uv), w, vx, vy (uv/s), graben } */
  pinsel(dt, k) {
    const S = this.S, L = S.groesse, pts = [], uvVon = (x, z) => [(x - this.pos[0]) / L + 0.5, (z - this.pos[2]) / L + 0.5];
    if (this.m === 2) {
      const z = this.raum.zeiger?.strahl;
      if (S.zeiger > 0 && z) {
        const n = [-k.vor[0], 0, -k.vor[2]], ln = Math.hypot(n[0], n[2]) || 1; n[0] /= ln; n[2] /= ln;
        const c = [this.pos[0], this.pos[1] + L / 2, this.pos[2]], dn = z.d[0] * n[0] + z.d[2] * n[2];
        if (Math.abs(dn) > 1e-4) {
          const t = ((c[0] - z.o[0]) * n[0] + (c[2] - z.o[2]) * n[2]) / dn;
          if (t > 0) {
            const p = [z.o[0] + z.d[0] * t, z.o[1] + z.d[1] * t, z.o[2] + z.d[2] * t], rg = [n[2], 0, -n[0]];
            const u = ((p[0] - c[0]) * rg[0] + (p[2] - c[2]) * rg[2]) / L + 0.5, v = (p[1] - c[1]) / L + 0.5;
            if (u > 0 && u < 1 && v > 0 && v < 1) {
              const l = this.lastZeiger, vx = l && dt > 0 ? (u - l[0]) / dt : 0, vy = l && dt > 0 ? (v - l[1]) / dt : 0;
              pts.push({ u, v, r: 0.07, w: 0.9, vx: clamp(vx, -3, 3), vy: clamp(vy, -3, 3), graben: 0 }); this.lastZeiger = [u, v];
            } else this.lastZeiger = null;
          }
        }
      }
      return pts;
    }
    const BODEN = this.raum.BODEN ?? 0;
    // Läufer: geht auf einer Schleife durch das Gebiet; Spuren: ein Tritt alle 0,45 s abwechselnd links/rechts; Wasser: zwei Beine, die dauernd im Wasser stehen
    if (S.laeufer > 0) {
      const w = (2 * Math.PI) / (this.m === 1 ? 14 : 10), t = this.zeit * w;
      const cx = this.pos[0] + L * (this.m === 1 ? 0.18 * Math.cos(t) - 0.02 : 0.30 * Math.cos(t));
      const cz = this.pos[2] + L * (this.m === 1 ? 0.22 * Math.sin(t) : 0.26 * Math.sin(1.3 * t));
      const vx = -L * (this.m === 1 ? 0.18 : 0.30) * Math.sin(t) * w, vz = L * (this.m === 1 ? 0.22 : 0.26 * 1.3) * Math.cos(this.m === 1 ? t : 1.3 * t) * w;
      const sp = Math.hypot(vx, vz) || 1, qx = -vz / sp, qz = vx / sp;
      if (this.m === 1) {
        for (const s of [-1, 1]) { const [u, v] = uvVon(cx + qx * 0.12 * s, cz + qz * 0.12 * s); pts.push({ u, v, r: 0.1 / L, w: 1, vx: vx / L, vy: vz / L, graben: 0 }); }
      } else {
        const schritt = Math.floor(this.zeit / 0.45);
        if (schritt !== this.letzterSchritt) {
          this.letzterSchritt = schritt; const s = schritt & 1 ? 1 : -1;
          const [u, v] = uvVon(cx + qx * 0.11 * s, cz + qz * 0.11 * s);
          pts.push({ u, v, r: S.pinsel / L, w: 0, vx: 0, vy: 0, graben: 1 });
        }
      }
    }
    if (S.zeiger > 0 && this.raum.zeiger?.strahl) {
      const z = this.raum.zeiger.strahl;
      if (Math.abs(z.d[1]) > 1e-4) {
        const t = (BODEN - z.o[1]) / z.d[1];
        if (t > 0) {
          const x = z.o[0] + z.d[0] * t, zz = z.o[2] + z.d[2] * t, [u, v] = uvVon(x, zz);
          if (u > 0.02 && u < 0.98 && v > 0.02 && v < 0.98) {
            const l = this.lastZeiger, vx = l && dt > 0 ? (u - l[0]) / dt : 0, vy = l && dt > 0 ? (v - l[1]) / dt : 0;
            const bew = Math.hypot(vx, vy) * L;
            if (this.m === 1) pts.push({ u, v, r: 0.12 / L, w: 1, vx: clamp(vx, -4, 4), vy: clamp(vy, -4, 4), graben: 0 });
            else if (bew > 0.4 && (!this.zTritt || this.zeit - this.zTritt > 0.18)) { this.zTritt = this.zeit; pts.push({ u, v, r: S.pinsel / L, w: 0, vx: 0, vy: 0, graben: 1 }); }
            this.lastZeiger = [u, v];
          } else this.lastZeiger = null;
        }
      }
    }
    const r = this.raum.reizeFuer?.([this.pos[0], BODEN, this.pos[2]], [L / 2, 1.2, L / 2], 8) ?? [];
    for (const z of r) {
      const [u, v] = uvVon(z.a[0], z.a[2]);
      if (u < -0.1 || u > 1.1 || v < -0.1 || v > 1.1 || z.a[1] - z.r > BODEN + 0.9) continue;
      const key = z.von ?? z.art, l = this.alt.get(key); this.alt.set(key, [u, v]);
      const vx = l && dt > 0 ? (u - l[0]) / dt : 0, vy = l && dt > 0 ? (v - l[1]) / dt : 0;
      pts.push({ u, v, r: Math.max(0.1, z.r) / L, w: 0.8, vx: clamp(vx, -4, 4), vy: clamp(vy, -4, 4), graben: this.m === 0 ? Math.min(1, Math.hypot(vx, vy) * L / 0.3) * (z.fest ? 1 : 0.6) : 0 });
    }
    return pts;
  }

  zeichne(enc, k, W, H) {
    const n = GITTER[this.stufenName] ?? 192;
    if ((n !== this.N || !this.bereit) && !this.baut) this.baue(n);
    if (!this.bereit) return null;
    const S = this.S, dev = this.dev, L = S.groesse, m = this.m;
    const dt = this.physik ? Math.min(this.raum.dt, 1 / 30) : 0;
    this.halb = m === 2 ? [L / 2, L / 2, 0.5] : [L / 2, 0.45, L / 2];
    this.radius = 0.1;
    const rg = this.raum.sonne, BODEN = this.raum.BODEN ?? 0;
    const e = [0.5, 0.5, 0, 0];
    let teile = this.pinsel(dt, k);
    if (dt > 0) this.zeit += dt;
    this.ruhig = teile.length || m !== 0 ? 0 : this.ruhig + dt;
    const pts = teile.slice(0, MAXP);
    const f = new Float32Array(288);
    const fire = m === 2;
    f.set([this.N, dt, this.zeit, L], 0);
    f.set([m, S.wirbel ?? 0, fire ? S.auftrieb : 0, m === 1 ? S.hang : 0], 4);
    f.set([m === 1 ? S.dichtesumme : 1, 0.25, fire ? S.rauch : 0, fire ? S.kuehl : 0], 8);
    f.set([pts.length, S.tiefe ?? 0.04, m === 0 ? S.erholung : 0, m === 1 ? S.reibung : 0], 12);
    f.set(fire ? [0.5, 0.05, S.staerke, 0.075] : e, 16);
    f.set([fire ? S.wind : 0, 0, 0.5, 14], 20);
    f.set([S.relax ?? 1.7, m === 1 ? S.tiefe : 0.07, m === 1 ? S.zufluss : 0, 0], 24);
    pts.forEach((q, i) => { f.set([q.u, q.v, q.r, q.w], 28 + i * 4); f.set([q.vx, q.vy, q.graben, 0], 28 + 128 + i * 4); });
    dev.queue.writeBuffer(this.uP, 0, f);
    const g = this.g, p = this.pl, gx = Math.ceil(this.N / 8);
    if (!this.terrainFertig) {
      const c = enc.beginComputePass({ label: 'ninja2d.gelaende' }); c.setPipeline(p.terrain); c.setBindGroup(0, g.terrain); c.dispatchWorkgroups(gx, gx); c.end();
      this.terrainFertig = true;
    }
    const schlaeft = m === 0 && this.ruhig > 4;                              // Spuren erholt: nichts mehr zu rechnen (Ninja: Sleep/Wake)
    this.schlaeft = schlaeft;
    if (dt > 0 && !schlaeft) {
      const c = enc.beginComputePass({ label: 'ninja2d.schritt' });
      const gehe = (pl, bg) => { c.setPipeline(pl); c.setBindGroup(0, bg); c.dispatchWorkgroups(gx, gx); };
      if (m !== 0) {
        gehe(p.curl, g.curl); gehe(p.kraft, g.kraft[this.par]); gehe(p.diverg, g.diverg);
        for (let i = 0; i < Math.round(S.druck ?? 10) / 2; i++) { gehe(p.gsRot, g.gsRot); gehe(p.gsSchwarz, g.gsSchwarz); gehe(p.gsRot, g.gsRot); gehe(p.gsSchwarz, g.gsSchwarz); }
        gehe(p.projekt, g.projekt); gehe(p.dichte, g.dichte[this.par]);
        this.par ^= 1;
      }
      if (m !== 2) { if (m === 0) gehe(p.spur, g.spur); gehe(p.fertig, g.fertig[this.par ^ 1]); }
      c.end();
    }
    // Bild
    const a = { niedrig: 0.5, mittel: 0.75, hoch: 1, ultra: 1 }[this.stufenName] ?? 0.75;
    this.texturen(Math.max(16, Math.round(W * a)), Math.max(16, Math.round(H * a)));
    dev.queue.writeBuffer(this.uC, 0, new Float32Array([...k.pos, k.tanHalbFov, ...k.vor, 0, ...k.rechts, 0, ...k.oben, 0, this.b, this.h, this.zeit, 1]));
    const mitte = fire ? [this.pos[0], this.pos[1] + L / 2, this.pos[2]] : [this.pos[0], BODEN, this.pos[2]];
    dev.queue.writeBuffer(this.uR, 0, new Float32Array([...mitte, L, ...rg, 1.3 * S.licht, m, S.material ?? 0, this.zeit, 0.55,
      S.truebung ?? 1, S.schaum ?? 1, S.fliessen ?? 1, 1.0, 5e-6 * (S.glut ?? 1.8), S.dicht ?? 4, S.detail ?? 0.6, S.tiefe ?? 0.07]));
    const r = enc.beginRenderPass({ label: 'ninja2d.bild', colorAttachments: [{ view: this.aus.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }] });
    r.setPipeline(this.rp); r.setBindGroup(0, g.bild[this.par]); r.draw(3); r.end();
    return this.aus;
  }

  ruht() { return this.m === 0 && this.schlaeft === true; }
  reize() {
    if (!this.bereit) return [];
    const L = this.S.groesse, [x, y, z] = this.pos;
    if (this.m === 1) return [{ a: [x - L * 0.4, y + 0.05, z], b: [x + L * 0.4, y + 0.05, z], r: 0.5, nass: 0.8, art: this.name }];
    if (this.m === 2) return [{ a: [x, y + 0.3 * L, z], r: 0.25 * L, T: 1500, wind: [0, 3, 0], art: this.name }];
    return [];
  }
  neuAufsetzen() { this.pos = [...this.start]; this.zeit = 0; this.N = 0; this.bereit = false; this.lastZeiger = null; this.alt.clear(); this.letzterSchritt = undefined; }
  setze() { /* Regler wirken beim nächsten Bild */ }
  stats() { return this.bereit ? `Gitter ${this.N}² · ${this.m === 0 ? 'Maler' : `${this.S.druck ?? 10} Druckschritte`}${this.schlaeft ? ' · schläft' : ''}` : 'lädt …'; }
  frei() { this.alles?.forEach((o) => o.destroy()); this.uP?.destroy(); this.uC?.destroy(); this.uR?.destroy(); this.aus?.destroy(); this.raum.kette.vergiss(this.aus); this.bereit = false; }
}
function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
