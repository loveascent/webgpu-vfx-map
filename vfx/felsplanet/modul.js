// VFX „Felsplanet“: Gesteinsplanet aus dem Seed mit den Vorlagen Gestein, Eis, Lava und Mond (Höhen-, Feuchte-, Fluss- und Wolkenkarten, Terrain-Kacheln, Wasser, Luft, Wolken).
// Eigener Code (procedural-planets, src/rocky), mit werkzeug/planet_bauen.mjs aus quelle/ zu fels.js gebaut. Verfahren (Dateiköpfe in quelle/src/rocky/shader):
//   Gitter-Gradientenrauschen nach Perlin (1985/2002), fBm und Grat-Multifraktal nach Musgrave (1994), Einschlagkrater für den Mond nach Pike (1977) und Melosh (1989),
//   Erosionsrinnen als Näherung des Stream-Power-Gesetzes (Howard & Kerby 1983; Hack 1957), Priority-Flood (Barnes 2014), Lambert + GGX, Luft nach Rayleigh/Mie (Bruneton 2017),
//   Lava als Planck-Strahler (Planck 1900) an drei Wellenlängen, Tonwertkurve nach Reinhard (2002). Kein fremder Quelltext.
// Eingebettet über run({ kopflos }): die Karte gibt Kamera, Sonne und Drehung vor, der Planet liefert eine Textur; die Maske unten setzt das Alpha.
import { run, invert, lookAt, multiply, perspective } from './fels.js';

// Der Planet liefert kein Alpha. Diese Schicht setzt es: Kugel = deckend, Rand und Saum nach Helligkeit (wie die Einblendung der Welt).
const MASKE = /* wgsl */`
struct U { invVp: mat4x4f, auge: vec4f }
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var tex: texture_2d<f32>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { var p = array<vec2f, 3>(vec2f(-1, -1), vec2f(3, -1), vec2f(-1, 3)); return vec4f(p[i], 0, 1); }
@fragment fn fs(@builtin(position) fp: vec4f) -> @location(0) vec4f {
  let sz = vec2f(textureDimensions(tex));
  let s = textureLoad(tex, vec2u(fp.xy), 0);
  let q = u.invVp * vec4f(fp.x / sz.x * 2.0 - 1.0, 1.0 - fp.y / sz.y * 2.0, 1.0, 1.0);
  let d = normalize(q.xyz / q.w - u.auge.xyz);
  let c = -u.auge.xyz; let b = dot(c, d);
  let treffer = b * b - dot(c, c) + 1.0 > 0.0 && b > 0.0;
  return vec4f(s.rgb, select(clamp(max(s.r, max(s.g, s.b)), 0.0, 1.0), 1.0, treffer));
}`;
const AUFL = { niedrig: 0.5, mittel: 0.7, hoch: 0.85, ultra: 1 };
// Vorlagen: Code im Shader (0 Gestein, 1 Eis, 2 Lava), Flüsse (3 = Linien mit Wasser, 0 = keine), Wolkenbedeckung (null = Mond: keine Wolken), Luftdicke und Dunst (Faktoren der Erdluft)
const VORLAGEN = {
  gestein: { code: 0, fluesse: 3, wolken: 0.5, atmo: 1, dunst: 1 },
  eis: { code: 1, fluesse: 0, wolken: 0.3, atmo: 0.8, dunst: 1 },
  lava: { code: 2, fluesse: 0, wolken: 0.08, atmo: 0.3, dunst: 1.5 },
  mond: { code: 0, fluesse: 0, wolken: null, atmo: 1, dunst: 1 },
};
const STANDARD = { groesse: 1.2, drehen: 1, seed: 7, vorlage: 'gestein' };

export default {
  radius: 1.2, platz: 3.4, faellt: false,
  standard: STANDARD,
  erzeuge: async (raum, v) => new Felsplanet(raum, v),
};

class Felsplanet {
  constructor(raum, v) {
    this.raum = raum; this.name = v.name; this.pos = [...v.pos]; this.vel = [0, 0, 0]; this.anzeigeWerte = true;
    this.standard = { ...STANDARD }; this.S = { ...STANDARD, ...v.S }; this.radius = this.S.groesse; this.drehung = 0; this.budget = 1.5e6;
    this.motor = null;       // { art: 'planet' | 'mond', inst, laedt }
    this.fehler = null;
  }
  get motorArt() { return this.S.vorlage === 'mond' ? 'mond' : 'planet'; }
  starte(B, H) {
    const art = this.motorArt, m = { art, inst: null, laedt: true };
    this.motor = m;
    const V = VORLAGEN[this.S.vorlage];
    const q = art === 'mond' ? {} : { vorlage: V.code, rivers: V.fluesse };
    Promise.resolve(run({ kopflos: { device: this.raum.gpu.device, breite: B, hoehe: H, seed: this.S.seed, aufloesung: 1024, mond: art === 'mond', q } }))
      .then((i) => { if (this.motor === m) { m.inst = i; m.vorlage = this.S.vorlage; this.deckung(); } else i.freigeben(); })
      .catch((e) => { this.fehler = String(e?.message || e); console.error('felsplanet:', e); });
  }
  // Wolken und Luft der Vorlage (nach jedem neuen Seed erneut, weil der Seed die Bedeckung neu setzt)
  deckung() {
    const i = this.motor?.inst, V = VORLAGEN[this.S.vorlage];
    if (!i || this.motorArt !== 'planet') return;
    if (V.wolken !== null) i.S.cover = V.wolken;
    i.S.atmo = V.atmo; i.S.haze = V.dunst;
  }
  zeichne(enc, k, W, H) {
    this.enc = enc;
    const a = AUFL[this.raum.stufe] ?? 0.7, B = Math.max(64, Math.round(W * a)), Hh = Math.max(64, Math.round(H * a));
    this.radius = this.S.groesse;
    if (this.motor && this.motor.art !== this.motorArt) { const alt = this.motor; this.motor = null; alt.inst?.freigeben(); }   // Wechsel Planet <-> Mond: anderer Rechenweg (Kratern statt Vulkanen)
    if (!this.motor) this.starte(B, Hh);
    const m = this.motor, i = m.inst;
    if (!i) return null;
    if (m.vorlage !== this.S.vorlage) this.vorlageSetzen(m);
    i.setzeGroesse(B, Hh);
    if (!i.bereit) { this.budget = this.raum.dt > 0.025 ? Math.max(2e5, this.budget * 0.7) : Math.min(6e6, this.budget * 1.1); i.arbeite(this.budget); return null; }
    const R = this.radius, real = this.physik ? Math.min(this.raum.dt, 0.1) : 0;
    if (real > 0) this.drehung += real * 0.05 * this.S.drehen;
    const c = [this.pos[0] - k.pos[0], this.pos[1] - k.pos[1], this.pos[2] - k.pos[2]];
    const auge = c.map((x) => -x / R), dist = Math.hypot(...auge);
    const fov = 2 * Math.atan(k.tanHalbFov), nah = Math.max(0.0008, (dist - 1.05) * 0.5), fern = dist + 8;
    const vp = multiply(perspective(fov, W / H, nah, fern), lookAt(auge, auge.map((x, n) => x + k.vor[n]), k.oben));
    const s = this.raum.sonne, roh = i.zeichne({ auge, vp, sonne: [s[0] * 100, s[1] * 100, s[2] * 100], drehung: this.drehung, helligkeit: 1 }, real);
    return this.maskiere(roh, invert(vp), auge);
  }
  // Vorlage wechseln (Gestein, Eis, Lava teilen den Planeten-Rechenweg): Shader-Schalter, Flüsse neu, Wolken
  vorlageSetzen(m) {
    const V = VORLAGEN[this.S.vorlage], i = m.inst; m.vorlage = this.S.vorlage;
    if (m.art !== 'planet') return;
    i.S.vorlage = V.code;
    if (i.S.rivers !== V.fluesse) i.setze('rivers', V.fluesse);
    this.deckung();
  }
  maskiere(roh, invVp, auge) {
    const d = this.raum.gpu.device, b = roh.width, h = roh.height;
    if (!this.pipe) {
      const m = d.createShaderModule({ code: MASKE });
      this.pipe = d.createRenderPipeline({ layout: 'auto', vertex: { module: m, entryPoint: 'vs' }, fragment: { module: m, entryPoint: 'fs', targets: [{ format: 'rgba16float' }] } });
      this.ub = d.createBuffer({ size: 80, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    }
    if (!this.aus || this.aus.width !== b || this.aus.height !== h) {
      this.raum.kette.vergiss(this.aus); this.aus?.destroy();
      this.aus = d.createTexture({ size: [b, h], format: 'rgba16float', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
    }
    d.queue.writeBuffer(this.ub, 0, new Float32Array([...invVp, ...auge, 0]));
    const enc = this.enc, pass = enc.beginRenderPass({ colorAttachments: [{ view: this.aus.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }] });
    pass.setPipeline(this.pipe);
    pass.setBindGroup(0, d.createBindGroup({ layout: this.pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: this.ub } }, { binding: 1, resource: roh.createView() }] }));
    pass.draw(3); pass.end();
    return this.aus;
  }

  get gruppen() {
    const d = this.standard, r = (k, name, min, max, schritt, info) => ({ k, name, min, max, schritt, wert: d[k], info });
    return [{ id: 'felsplanet', titel: 'Effekt', offen: true,
      wahl: [{ k: 'vorlage', name: 'Vorlage', optionen: [['gestein', 'Gestein (Erde)'], ['eis', 'Eis'], ['lava', 'Lava'], ['mond', 'Mond']], wert: this.S.vorlage }],
      regler: [r('groesse', 'Radius (m)', 0.4, 3, 0.05), r('drehen', 'Drehtempo (x)', 0, 10, 0.1)] }];
  }
  set(k, v) { this.S[k] = k === 'vorlage' ? String(v) : +v; }
  get aktionen() { return [{ name: 'Neuer Planet', tat: () => { this.S.seed = 1 + Math.floor(Math.random() * 1e6); this.neuAufsetzen(); } }]; }
  neuAufsetzen() { const i = this.motor?.inst; if (i) { i.setzeSeed(this.S.seed); this.deckung(); } }
  stats() { return this.fehler ? 'Fehler: ' + this.fehler : this.motor?.inst ? (this.motor.inst.bereit ? 'live' : 'erzeugt Karten') : 'lädt'; }
  frei() {
    this.raum.kette.vergiss(this.aus); this.aus?.destroy(); this.aus = null; this.ub?.destroy(); this.ub = null;
    const m = this.motor; this.motor = null; m?.inst?.freigeben();
  }
}
