// Bildkette der VFX-Karte (aus dem Ball-Raum): ein HDR-Bild für alle Effekte, endliche Karte mit Raster, eine einstellbare Sonne.
//   1. Himmel + Karte bei y = 0
//   2. jeder Ball zeichnet in sein EIGENES Bild (eigene Auflösung = Qualitätsstufe des Balls) und wird von fern nach nah darübergelegt
//   3. Filmkurve (erweiterte Reinhard-Kurve, w = 4; Reinhard u. a. 2002) + Gamma 2,2 auf die Leinwand
// Die Bälle selbst rechnen und zeichnen mit dem vorhandenen Code ihrer Verfahren (siehe baelle/); hier steht nur die gemeinsame Ebene.

const HIMMEL = /* wgsl */`
struct U { rechts: vec4f, oben: vec4f, vor: vec4f, auge: vec4f, sonne: vec4f, farbe: vec4f, zenit: vec4f, horizont: vec4f }
// rechts.w = tan(fov/2), oben.w = Seitenverhältnis, vor.w = Breite, auge.w = Höhe · sonne.xyz Richtung, .w Stärke
@group(0) @binding(0) var<uniform> u: U;
const KARTE: f32 = 30.0;   // halbe Kantenlänge der Karte (m): eine endliche Platte statt eines Rasters bis ins Unendliche
@vertex fn vs(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f {
  var p = array<vec2f, 3>(vec2f(-1, -1), vec2f(3, -1), vec2f(-1, 3));
  return vec4f(p[vi], 0.5, 1.0);
}
@fragment fn fs(@builtin(position) fp: vec4f) -> @location(0) vec4f {
  let ndc = vec2f(fp.x / u.vor.w * 2.0 - 1.0, 1.0 - fp.y / u.auge.w * 2.0);
  let d = normalize(u.vor.xyz + u.rechts.xyz * ndc.x * u.rechts.w * u.oben.w + u.oben.xyz * ndc.y * u.rechts.w);
  // Ableitungen außerhalb jeder Bedingung (WGSL verlangt einheitlichen Ablauf)
  let t = (0.0 - u.auge.y) / select(d.y, -0.0005, abs(d.y) < 0.0005);
  let p = u.auge.xz + d.xz * t;
  let fw1 = fwidth(p); let fw5 = fw1 / 5.0;
  var c = mix(u.horizont.rgb, u.zenit.rgb, pow(clamp(d.y, 0.0, 1.0), 0.55));
  if (d.y < 0.0) { c = u.horizont.rgb * mix(1.0, 0.35, clamp(-d.y * 3.0, 0.0, 1.0)); }
  let s = normalize(u.sonne.xyz);
  let cs = max(dot(d, s), 0.0);
  c += u.farbe.rgb * u.sonne.w * (pow(cs, 1800.0) * 6.0 + pow(cs, 24.0) * 0.035);
  if (d.y < 0.0 && u.auge.y > 0.0 && t > 0.0) {
    // Kastenfilter je Linie: dünne Linien werden in der Ferne grau statt zu flimmern
    let g1 = abs(fract(p - 0.5) - 0.5); let g5 = abs(fract(p / 5.0 - 0.5) - 0.5);
    let l1v = (1.0 - smoothstep(vec2f(0.0), fw1 * 1.5, g1)) * (1.0 - smoothstep(vec2f(0.12), vec2f(0.45), fw1));
    let l5v = (1.0 - smoothstep(vec2f(0.0), fw5 * 1.5, g5)) * (1.0 - smoothstep(vec2f(0.08), vec2f(0.4), fw5));
    let l1 = max(l1v.x, l1v.y); let l5 = max(l5v.x, l5v.y);
    let rand = max(abs(p.x), abs(p.y));
    let drin = 1.0 - smoothstep(KARTE - 1.5, KARTE, rand);
    let licht = u.farbe.rgb * u.sonne.w * max(s.y, 0.0) * 0.045 + u.zenit.rgb * 0.5 + u.horizont.rgb * 0.25;
    var b = vec3f(0.55, 0.57, 0.62) * licht;
    b = mix(b, b * 2.1 + vec3f(0.006, 0.01, 0.018), l1 * 0.45);
    b = mix(b, b * 2.6 + vec3f(0.02, 0.045, 0.08), l5 * 0.7);
    let saum = (1.0 - smoothstep(0.0, 0.12 + fw1.x + fw1.y, abs(rand - KARTE + 1.5)));
    b += vec3f(0.03, 0.09, 0.17) * saum;
    c = mix(c, b, drin * exp(-max(t - 40.0, 0.0) / 90.0));
  }
  return vec4f(c, 1.0);
}`;

const EINBLENDEN = /* wgsl */`
@group(0) @binding(0) var tex: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;
@vertex fn vs(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f {
  var p = array<vec2f, 3>(vec2f(-1, -1), vec2f(3, -1), vec2f(-1, 3));
  return vec4f(p[vi], 0.5, 1.0);
}
@fragment fn fs(@builtin(position) fp: vec4f) -> @location(0) vec4f {
  let dim = vec2f(textureDimensions(tex));
  let uv = fp.xy / vec2f(f32(ZIEL_B), f32(ZIEL_H));
  return textureSampleLevel(tex, samp, uv, 0.0);   // vormultipliziert, Mischung „eins, eins − Quell-Alpha“
}
// Bälle aus den Planeten-Editoren (Gestein, Mond, Gasriese) liefern ANZEIGEWERTE: ihre eigene Bildkette hat schon Bloom, Filmkurve und
// Gamma 2,2 angewandt. Ohne Rückrechnung liefen sie hier ein zweites Mal durch Filmkurve + Gamma (doppelte Belichtung). Rückweg: Gamma 2,2
// lösen, dann die Filmkurve der Ausgabe unten nach x auflösen: x²/w² + (1−y)x − y = 0, positive Wurzel
// x = w²/2 · ((y−1) + √((1−y)² + 4y/w²)). Die Ausgabe bildet damit genau den Editor-Pixel ab.
const FILM_W2: f32 = 16.0;   // muss zum Wert in AUSGABE passen
fn filmInv(y: vec3f) -> vec3f {
  let v = clamp(y, vec3f(0.0), vec3f(1.0));
  let a = v - 1.0;
  return 0.5 * FILM_W2 * (a + sqrt(a * a + 4.0 * v / FILM_W2));
}
@fragment fn fsAnzeige(@builtin(position) fp: vec4f) -> @location(0) vec4f {
  let s = textureSampleLevel(tex, samp, fp.xy / vec2f(f32(ZIEL_B), f32(ZIEL_H)), 0.0);
  // auf dem vormultiplizierten Wert: Saum und Dunst sind „Leuchten über Schwarz“ (Alpha ≈ Helligkeit, felsball.js MASKE);
  // durch Alpha teilen würde jeden Saum-Pixel auf Weiß heben (gemessen 24.11.: Körner und blauer Ring)
  return vec4f(filmInv(pow(clamp(s.rgb, vec3f(0.0), vec3f(1.0)), vec3f(2.2))), s.a);
}`;

const AUSGABE = /* wgsl */`
@group(0) @binding(0) var hdr: texture_2d<f32>;
@vertex fn vs(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f {
  var p = array<vec2f, 3>(vec2f(-1, -1), vec2f(3, -1), vec2f(-1, 3));
  return vec4f(p[vi], 0.5, 1.0);
}
// Filmkurve je Kanal: erweiterte Reinhard-Kurve y = x(1 + x/w²)/(1 + x) mit Weißpunkt w = 4
// (Reinhard, Stark, Shirley, Ferwerda 2002, „Photographic Tone Reproduction for Digital Images“, selbst umgesetzt)
const FILM_W2: f32 = 16.0;
fn film(x: vec3f) -> vec3f {
  let v = max(x, vec3f(0.0));
  return clamp(v * (1.0 + v / FILM_W2) / (1.0 + v), vec3f(0.0), vec3f(1.0));
}
@fragment fn fs(@builtin(position) fp: vec4f) -> @location(0) vec4f {
  let c = textureLoad(hdr, vec2i(fp.xy), 0).rgb;
  return vec4f(pow(film(c), vec3f(1.0 / 2.2)), 1.0);
}`;

export function erstelleBildkette(gpu) {
  const dev = gpu.device;
  let B = 0, H = 0, hdr = null, hdrAnsicht = null, ausBG = null;
  const himmelU = dev.createBuffer({ size: 128, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const sampler = dev.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge' });
  const fehler = (m, name) => m.getCompilationInfo().then((i) => i.messages.filter((x) => x.type === 'error').forEach((x) => console.error(`${name}:`, x.lineNum, x.message)));

  const mH = dev.createShaderModule({ label: 'VFX-Karte: Himmel', code: HIMMEL }); fehler(mH, 'Himmel');
  const himmelPipe = dev.createRenderPipeline({ label: 'VFX-Karte: Himmel', layout: 'auto', vertex: { module: mH, entryPoint: 'vs' }, fragment: { module: mH, entryPoint: 'fs', targets: [{ format: 'rgba16float' }] } });
  const himmelBG = dev.createBindGroup({ layout: himmelPipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: himmelU } }] });

  const mA = dev.createShaderModule({ label: 'VFX-Karte: Ausgabe', code: AUSGABE }); fehler(mA, 'Ausgabe');
  const ausPipe = dev.createRenderPipeline({ label: 'VFX-Karte: Ausgabe', layout: 'auto', vertex: { module: mA, entryPoint: 'vs' }, fragment: { module: mA, entryPoint: 'fs', targets: [{ format: gpu.format }] } });

  // Einblenden: die Bildgröße steckt als Konstante im Shader (override), eine Pipeline je Größe
  let einPipe = null, einFuer = '';
  const einBG = new Map();   // Textur → Bindgruppe
  function einPipeline() {
    const schl = `${B}x${H}`;
    if (einFuer === schl) return einPipe;
    const code = EINBLENDEN.replaceAll('ZIEL_B', String(B)).replaceAll('ZIEL_H', String(H));
    const m = dev.createShaderModule({ label: 'VFX-Karte: Einblenden', code }); fehler(m, 'Einblenden');
    const pipe = (ep) => dev.createRenderPipeline({ label: 'VFX-Karte: Einblenden ' + ep, layout: 'auto', vertex: { module: m, entryPoint: 'vs' },
      fragment: { module: m, entryPoint: ep, targets: [{ format: 'rgba16float', blend: { color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' } } }] } });
    einPipe = { hdr: pipe('fs'), anzeige: pipe('fsAnzeige') };
    einFuer = schl; einBG.clear();
    return einPipe;
  }

  return {
    /** Größe des gemeinsamen Bildes; bei Änderung neu anlegen */
    groesse(b, h) {
      if (b === B && h === H && hdr) return;
      hdr?.destroy();
      B = b; H = h;
      hdr = dev.createTexture({ label: 'VFX-Karte: HDR', size: [B, H], format: 'rgba16float', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
      hdrAnsicht = hdr.createView();
      ausBG = dev.createBindGroup({ layout: ausPipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: hdrAnsicht }] });
    },
    /** Himmel und Raster; `k` = { auge, rechts, oben, vor, tanHalbFov, aspekt } der freien Kamera */
    himmel(enc, k, licht) {
      dev.queue.writeBuffer(himmelU, 0, new Float32Array([...k.rechts, k.tanHalbFov, ...k.oben, k.aspekt, ...k.vor, B, ...k.auge, H,
        ...licht.richtung, licht.staerke, ...licht.farbe, 0, ...licht.zenit, 0, ...licht.horizont, 0]));
      const p = enc.beginRenderPass({ label: 'VFX-Karte: Himmel', colorAttachments: [{ view: hdrAnsicht, loadOp: 'clear', clearValue: { r: 0, g: 0, b: 0, a: 1 }, storeOp: 'store' }] });
      p.setPipeline(himmelPipe); p.setBindGroup(0, himmelBG); p.draw(3); p.end();
    },
    /** Bild eines Balls (vormultipliziertes RGBA, beliebige Größe) über das gemeinsame Bild legen */
    einblenden(enc, tex, anzeige = false) {   // anzeige: Bild hat schon Filmkurve + Gamma (Planeten-Editoren), siehe fsAnzeige
      const pipe = einPipeline()[anzeige ? 'anzeige' : 'hdr'];
      let bg = einBG.get(tex);
      if (!bg) { bg = dev.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: tex.createView() }, { binding: 1, resource: sampler }] }); einBG.set(tex, bg); }
      const p = enc.beginRenderPass({ label: 'VFX-Karte: Ball einblenden', colorAttachments: [{ view: hdrAnsicht, loadOp: 'load', storeOp: 'store' }] });
      p.setPipeline(pipe); p.setBindGroup(0, bg); p.draw(3); p.end();
    },
    /** Texturen, die nicht mehr gebraucht werden (Ball entfernt, Größe geändert), aus dem Zwischenspeicher nehmen */
    vergiss(tex) { einBG.delete(tex); },
    /** Filmkurve und Gamma auf die Leinwand */
    ausgeben(enc, leinwand) {
      const p = enc.beginRenderPass({ label: 'VFX-Karte: Ausgabe', colorAttachments: [{ view: leinwand, loadOp: 'clear', clearValue: { r: 0, g: 0, b: 0, a: 1 }, storeOp: 'store' }] });
      p.setPipeline(ausPipe); p.setBindGroup(0, ausBG); p.draw(3); p.end();
    },
    get breite() { return B; }, get hoehe() { return H; },
  };
}
