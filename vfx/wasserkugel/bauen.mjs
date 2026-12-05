// Erzeugt shader.js und kern.js aus dem Inline-Skript des Wasserkugel-Labors (eigener Code, planet-3d-labor/wasserkugel-labor/index.html):
// Zeilenbereiche werden unverändert übernommen, nur die unten stehenden Ersetzungen (Bild transparent, kein Canvas, Kamera und Encoder von der Karte).
// Aufruf:  node vfx/wasserkugel/bauen.mjs [pfad/zur/index.html]
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const QUELLE = process.argv[2] ?? 'E:/Claude/planet-3d-labor/wasserkugel-labor/index.html';
const HIER = dirname(fileURLToPath(import.meta.url));
const z = readFileSync(QUELLE, 'utf8').split(/\r?\n/);
const von = (a, b) => z.slice(a - 1, b).join('\n');          // Zeilen a..b (1-basiert, einschließlich)
const ersetze = (s, alt, neu, name) => { if (!s.includes(alt)) throw new Error('Ersetzung nicht gefunden: ' + name); return s.replace(alt, () => neu); };

const KOPF = `// Wasserkugel-Labor (eigener Code des Auftraggebers, MLS-MPM nach Hu et al. 2018 und dem Vorbild matsuoka-601/Splash und WaterBall, MIT, siehe LICENSE).
// ERZEUGT von bauen.mjs aus planet-3d-labor/wasserkugel-labor/index.html – Zeilen unverändert, Änderungen dort als Ersetzungen.
`;

// ---------- shader.js: alle WGSL-Texte (Zeilen 117–1118), W_COMP und W_FINAL für transparenten Hintergrund angepasst ----------
let sh = von(117, 1118).replace(/^const (W_[A-Z0-9]+)=/gm, 'export const $1=');
// W_COMP: Hintergrund nur noch für Spiegelung und Brechung, das Bild selbst bekommt Alpha (Körper = 1, Volumen = 1 − Transmission, Atmosphärensaum = Helligkeit)
sh = ersetze(sh, '  var col = scene(ro, rd);\n  let hasF = d < 1e5;', '  let hasF = d < 1e5;\n  var alpha = 0.0;\n  var col = select(scene(ro, rd), vec3f(0.0), mode != 1u && !hasF);   // ÄNDERUNG: kein eigener Hintergrund im Bild', 'comp col');
sh = ersetze(sh, '    col = c;\n  }\n  // vordere Glaswand', '    col = c; alpha = 1.0;\n  }\n  // vordere Glaswand', 'comp alpha');
sh = ersetze(sh, '    var bgc = env(rd);', '    var bgc = vec3f(0.0); alpha = 0.0;   // ÄNDERUNG: Volumen ohne Himmel', 'comp bgc');
sh = ersetze(sh, '      bgc = Lr + Tr * bgc;', '      bgc = Lr + Tr * bgc; alpha = 1.0 - dot(Tr, vec3f(1.0 / 3.0));', 'comp tr');
sh = ersetze(sh, '      col += vec3f(0.30, 0.55, 1.0) * 1.2 * exp(-abs(x) * 2.2) * lit * select(1.0, 0.5, x < 0.0);',
  '      let saum = vec3f(0.30, 0.55, 1.0) * 1.2 * exp(-abs(x) * 2.2) * lit * select(1.0, 0.5, x < 0.0);\n      col += saum; alpha = clamp(alpha + max(saum.x, max(saum.y, saum.z)), 0.0, 1.0);', 'comp saum');
sh = ersetze(sh, '  return vec4f(col, 1.0);\n}\n`;\nexport const W_FINAL', '  return vec4f(col, alpha);\n}\n`;\nexport const W_FINAL', 'comp return');
// W_FINAL: Alpha durchreichen, keine Vignette, Rauschen nur auf dem Körper
sh = ersetze(sh, '  var c = textureSampleLevel(HDR, LS, i.uv, 0.0).rgb;', '  let h0 = textureSampleLevel(HDR, LS, i.uv, 0.0); var c = h0.rgb; let al = h0.a;', 'final h0');
sh = ersetze(sh, '  let v = i.uv - 0.5; c *= 1.0 - dot(v, v) * 0.45;\n', '', 'final vignette');
sh = ersetze(sh, '  c += (g - 0.5) / 255.0;\n  return vec4f(c, 1.0);', '  c += (g - 0.5) / 255.0 * al;\n  return vec4f(c, al);', 'final return');
writeFileSync(join(HIER, 'shader.js'), KOPF + sh + '\n');

// ---------- kern.js: Puffer, Pipelines, Bildziele, Zustand, Szenen, Schritt – als Fabrik je Instanz ----------
const A = von(1120, 1191);                                                    // Puffer und Pipelines
let B = von(1194, 1227);                                                      // Bildziele
B = ersetze(B, "  const dpr=Math.min(devicePixelRatio||1,2);\n  const bb=canvas.getBoundingClientRect();const cw=Math.max(2,Math.floor(bb.width*dpr)), ch=Math.max(2,Math.floor(bb.height*dpr));\n  canvas.width=cw; canvas.height=ch;\n", '  const cw=OUT.cw, ch=OUT.ch;   // ÄNDERUNG: Größe von der Karte statt Canvas\n', 'makeRT canvas');
B = ersetze(B, '  r.list=[r.dRaw,', "  r.out=tx(w,h,'rgba16float',RA|TB);   // ÄNDERUNG: Ausgabe der Karte (transparent)\n  r.list=[r.out,r.dRaw,", 'makeRT list');
B = ersetze(B, "makeRT(); addEventListener('resize',()=>{clearTimeout(makeRT.t);makeRT.t=setTimeout(makeRT,120);});", 'makeRT();', 'makeRT resize');
const C = von(1229, 1239);                                                    // Mathe
const D = von(1241, 1341);                                                    // Zustand und Szenen
let E = von(1448, 1542);                                                      // writeU, writeR, frame
E = ersetze(E, 'function frame(dtw){', 'function frame(dtw,enc){', 'frame');
E = ersetze(E, '  camera(dtw);writeU();writeR();\n  const enc=device.createCommandEncoder();\n', '  writeU();writeR();   // ÄNDERUNG: Kamera setzt die Karte (setzeKamera), Befehlspuffer kommt von der Karte\n', 'frame camera');
E = ersetze(E, '  if(S.skipRender){device.queue.submit([enc.finish()]);return;}\n', '', 'frame skip');
E = ersetze(E, "{view:RT.hdr.createView(),loadOp:'clear',clearValue:[0,0,0,1],storeOp:'store'}", "{view:RT.hdr.createView(),loadOp:'clear',clearValue:[0,0,0,0],storeOp:'store'}", 'hdr clear');
E = ersetze(E, "view:ctx.getCurrentTexture().createView(),loadOp:'clear',clearValue:[0,0,0,1]", 'view:RT.out.createView(),loadOp:\'clear\',clearValue:[0,0,0,0]', 'final ziel');
E = ersetze(E, '  device.queue.submit([enc.finish()]);\n}', '}', 'frame submit');

const KERN = `${KOPF}import { ${[...sh.matchAll(/^export const (W_[A-Z0-9]+)=/gm)].map((m) => m[1]).join(', ')} } from './shader.js';

/** Eine Wasserkugel-Instanz: T = Stufe (Teilchen, Gitter, Auflösung), OUT = {cw,ch} Bildgröße. Rückgabe: Zustand und Schritt-/Zeichenfunktionen. */
export async function baueKern(device, T, OUT) {
const qs = new URLSearchParams(''), TEST = false, toast = () => {}, buildUI = () => {}, FMT = 'rgba16float', canvas = {};
const G=T.G, MAXT=T.nt, MAXP=T.n, PPC=4, SP=Math.pow(PPC,-1/3), PW=24;
let view,proj,iv,ip,eye,push=null;
// ---------------- Puffer, Pipelines ----------------
${A}
${B}
${C}
${D}
S.gmul=1;
${E}
/** Kamera der Karte: Auge, Blickpunkt, Oben in Gitterkoordinaten; near/far in Gitterzellen */
function setzeKamera(auge, ziel, oben, fov, far) {
  eye = auge; view = lookAt(eye, ziel, oben); proj = persp(fov, RT.w / RT.h, .5, far); iv = inv4(view); ip = inv4(proj);
}
function neuGroesse(cw, ch, vergiss) { OUT.cw = cw; OUT.ch = ch; vergiss(RT.out); makeRT(); }
return { S, T, G, C0, SCENES, setScene, frame, setzeKamera, neuGroesse, get RT() { return RT; } };
}
`;
writeFileSync(join(HIER, 'kern.js'), KERN);
console.log('shader.js', sh.length, 'Zeichen; kern.js', KERN.length, 'Zeichen');
