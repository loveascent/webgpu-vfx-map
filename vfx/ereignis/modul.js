// VFX „Ereignisse auf dem Planeten“: Vulkan, Bombe, Einschlag auf einer Planetenkugel (Träger-Physik im Achsenschnitt, Marker-Partikel, Narben im Boden).
// Eigener Code aus planet-3d-labor/ereignis-labor (Formeln aus der Literatur: Pike, Sedov-Taylor; siehe formeln.js), hier eingebettet:
// die Kamera kommt von der Karte, das Bild geht als rgba16float-Textur (Anzeigewerte) zurück. Planetenradius 1 = Effekt-Radius.
// Empfängt und meldet noch nichts (kein Reiz-Anschluss).
import { BAUSTEINE } from './bausteine.js';
import { erzeugeEreignisse } from './ereignisse.js';
import { erzeugeTraegerAchse } from './traeger/achse.js';
import { erzeugeMarker } from './sichtbar/marker.js';
import { erzeugeBoden } from './sichtbar/boden.js';
import { SLOT_N, F } from './gemeinsam.js';

const FORMAT = 'rgba16float';
const AUFL = { niedrig: 0.5, mittel: 0.7, hoch: 0.9, ultra: 1 };
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const kreuz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const punkt = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function mal(a, b) { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; }

const STANDARD = { groesse: 1, ereignis: 'vulkan', tempo: 1, auto: 20, ereignisGroesse: 1 };
const SCHALTER = Object.fromEntries(BAUSTEINE.map((b) => [b.schluessel, b.an]));

export default {
  radius: 1, platz: 2.6, faellt: false,
  standard: STANDARD,
  erzeuge: async (raum, v) => { const e = new Ereignis(raum, v); await e.baue(); return e; },
};

class Ereignis {
  constructor(raum, v) {
    this.raum = raum; this.name = v.name; this.pos = [...v.pos]; this.vel = [0, 0, 0]; this.anzeigeWerte = true;
    this.standard = { ...STANDARD }; this.S = { ...STANDARD, ...v.S }; this.radius = this.S.groesse;
    this.schalter = { ...SCHALTER }; this.zeit = 0; this.bild = 0; this.rest = 0; this.seit = 0; this.B = 0; this.H = 0;
  }
  async baue() {
    const d = this.dev = this.raum.gpu.device;
    this.blickPuffer = d.createBuffer({ size: 128, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.blick = new Float32Array(32);
    this.ereignisse = erzeugeEreignisse(d);
    this.traeger = erzeugeTraegerAchse(d, this.ereignisse.puffer);
    this.boden = await erzeugeBoden(d, FORMAT, this.blickPuffer, 128);
    this.marker = erzeugeMarker(d, FORMAT, this.blickPuffer, this.ereignisse.puffer, this.traeger, 300000);
    this.ereignisse.verbinde(this.traeger, this.boden);
    this.zuende(this.S.ereignis, [0.46, 0.63, 0.63]);
  }
  zuLokal(w) { return w.map((x, i) => (x - this.pos[i]) / this.radius); }
  zuende(name, up) { this.ereignisse.starte(name, norm(up), { groesse: this.S.ereignisGroesse }); this.seit = 0; }
  /** Ort auf der Kugel, der der Kamera zugewandt ist (mit Streuung), damit man das Ereignis sieht */
  zugewandt(k) {
    const z = norm(this.zuLokal(k.pos)), a = Math.abs(z[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], e1 = norm(kreuz(a, z)), e2 = kreuz(z, e1);
    const w = Math.random() * 6.283, r = 0.55 * Math.sqrt(Math.random());
    return z.map((x, i) => x + r * (Math.cos(w) * e1[i] + Math.sin(w) * e2[i]));
  }
  blickSchreiben(k, B, H, dt) {
    const e = this.zuLokal(k.pos), f = 1 / k.tanHalbFov, nah = 0.01, fern = 200;
    const P = [f / (B / H), 0, 0, 0, 0, f, 0, 0, 0, 0, fern / (nah - fern), -1, 0, 0, fern * nah / (nah - fern), 0];
    const V = [k.rechts[0], k.oben[0], -k.vor[0], 0, k.rechts[1], k.oben[1], -k.vor[1], 0, k.rechts[2], k.oben[2], -k.vor[2], 0,
      -punkt(k.rechts, e), -punkt(k.oben, e), punkt(k.vor, e), 1];
    const b = this.blick, s = this.schalter;
    b.set(mal(P, V), 0); b.set(e, 16); b[19] = this.zeit; b.set(norm(this.raum.sonne), 20); b[23] = dt;
    b[24] = B; b[25] = H; b[26] = this.bild;
    b[27] = (s.turbulenz ? 1 : 0) | (s.schatten ? 2 : 0) | (s.ballistik ? 4 : 0) | (s.staub ? 8 : 0) | (s.wind ? 16 : 0);
    b[28] = this.boden.tStempel; b[29] = 1.3; b[30] = this.marker.anzahl; b[31] = (H / 2) * f;
    this.dev.queue.writeBuffer(this.blickPuffer, 0, b);
  }
  zeichne(enc, k, W, H) {
    this.letzteKamera = k;
    const d = this.dev, a = AUFL[this.raum.stufe] ?? 0.7;
    const B = Math.max(16, Math.round(W * a)), Hh = Math.max(16, Math.round(H * a));
    this.radius = this.S.groesse;
    if (B !== this.B || Hh !== this.H) {
      this.raum.kette.vergiss(this.aus); this.aus?.destroy(); this.tiefe?.destroy();
      this.aus = d.createTexture({ size: [B, Hh], format: FORMAT, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
      this.tiefe = d.createTexture({ size: [B, Hh], format: 'depth24plus', usage: GPUTextureUsage.RENDER_ATTACHMENT });
      this.B = B; this.H = Hh;
    }
    let dt = 0;
    if (this.physik && this.raum.dt > 0) {
      this.rest += Math.min(this.raum.dt, 0.1);
      let n = 0;
      while (this.rest >= 1 / 60 && n < 2) {
        dt = (1 / 60) * this.S.tempo; this.zeit += dt; this.bild++; this.seit += 1 / 60; this.rest -= 1 / 60; n++;
        this.boden.an = this.schalter.narben; this.boden.setzeZeit(this.zeit);
        this.ereignisse.schritt(dt);
        if (this.S.auto > 0 && this.seit > this.S.auto) this.zuende(this.S.ereignis, this.zugewandt(k));
        this.blickSchreiben(k, B, Hh, dt);
        const h = this.ereignisse.hoechster();
        if (h >= 0) {
          if (this.schalter.traeger) this.traeger.schritt(enc, h);
          if (this.schalter.marker) this.marker.schritt(enc);
        }
        this.ereignisse.nachSchritt();
      }
      if (this.rest > 0.05) this.rest = 0;
    }
    this.blickSchreiben(k, B, Hh, dt);
    const pass = enc.beginRenderPass({
      colorAttachments: [{ view: this.aus.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }],
      depthStencilAttachment: { view: this.tiefe.createView(), depthLoadOp: 'clear', depthStoreOp: 'store', depthClearValue: 1 },
    });
    this.boden.zeichne(pass);
    if (this.schalter.marker) this.marker.zeichne(pass);
    pass.end();
    return this.aus;
  }

  get gruppen() {
    const d = this.standard, r = (k, name, min, max, schritt, info) => ({ k, name, min, max, schritt, wert: d[k], info });
    return [{ id: 'ereignis', titel: 'Effekt', offen: true,
      wahl: [{ k: 'ereignis', name: 'Auto-Ereignis', optionen: [['vulkan', 'Vulkan'], ['bombe', 'Bombe'], ['einschlag', 'Einschlag']], wert: d.ereignis }],
      regler: [r('tempo', 'Zeit je Sekunde (x)', 0.2, 4, 0.1), r('auto', 'Neu zünden alle ... s (0 = nie)', 0, 60, 1), r('ereignisGroesse', 'Ereignisgröße (x)', 0.3, 3, 0.1),
        r('groesse', 'Planetenradius (m)', 0.4, 2, 0.05)] }];
  }
  set(k, v) { this.S[k] = k === 'ereignis' ? v : +v; }
  get aktionen() {
    return ['vulkan', 'bombe', 'einschlag'].map((n) => ({ name: n[0].toUpperCase() + n.slice(1), tat: () => this.zuende(n, this.zugewandt(this.letzteKamera ?? { pos: [this.pos[0], this.pos[1] + 3, this.pos[2] + 3] })) }));
  }
  neuAufsetzen() { this.ereignisse.alleSchlafen(); this.zuende(this.S.ereignis, [0.46, 0.63, 0.63]); }
  stats() { return `${this.ereignisse?.wach() ?? 0} wach · ${((this.marker?.anzahl ?? 0) / 1000).toFixed(0)}k Marker`; }
  frei() { this.raum.kette.vergiss(this.aus); }
}
