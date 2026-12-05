// Holt EINEN Effekt für ein anderes Projekt heraus: genau seine Dateien (Importe, Shader, #include, Lizenzen) plus eine kleine
// lauffähige Beispielseite. Aufruf:  node werkzeug/export.mjs <art> <zielordner>      z. B.  node werkzeug/export.mjs gras ../mein-gras
//                    node werkzeug/export.mjs liste                                    zeigt je Effekt Dateien und Zeilen
import { readFile, writeFile, mkdir, copyFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const WURZEL = resolve(fileURLToPath(new URL('..', import.meta.url)));
const rel = (p) => relative(WURZEL, p).replaceAll('\\', '/');
// art → [Moduldatei, Ausdruck, der aus dem Import das Modul macht]
const pyro = (s) => ['vfx/pyro/modul.js', `m.pyroModul('${s}')`];
export const EFFEKTE = {
  feuer: ['vfx/feuer/modul.js', 'm.FEUERBALL'], rauch: ['vfx/feuer/modul.js', 'm.RAUCHBALL'],
  flammenwerfer: pyro('flammenwerfer'), napalm: pyro('napalm'), explosion: pyro('explosion'), rakete: pyro('rakete'), atompilz: pyro('atompilz'),
  vulkan: pyro('vulkan'), nebel: pyro('nebel'), wolkenplanet: pyro('planet'), milch: pyro('tee'),
  laser: ['vfx/laser/modul.js', 'm.default'], gasriese: ['vfx/gasriese/modul.js', 'm.default'], euler: ['vfx/euler/modul.js', 'm.default'], formelbuehne: ['vfx/formelbuehne/modul.js', 'm.default'], wasser: ['vfx/wasser/modul.js', 'm.default'], ozean: ['vfx/ozean/modul.js', 'm.default'], partikel: ['vfx/partikel/modul.js', 'm.default'], wasserkugel: ['vfx/wasserkugel/modul.js', 'm.default'], flow: ['vfx/flow/modul.js', 'm.default'], feuerstrahl: ['vfx/feuerstrahl/modul.js', 'm.default'], tasse: ['vfx/tasse/modul.js', 'm.default'], ereignis: ['vfx/ereignis/modul.js', 'm.default'], laserwand: ['vfx/laserwand/modul.js', 'm.default'], gitterfrei: ['vfx/gitterfrei/modul.js', 'm.default'], gras: ['vfx/gras/modul.js', 'm.default'], nebelstroemung: ['vfx/nebelstroemung/modul.js', 'm.default'], felsplanet: ['vfx/felsplanet/modul.js', 'm.default'],
};
// Gerüst, in dem das Beispiel läuft (Gerät, Karte, Kamera, Reizbus)
const GERUEST = ['core/geraet.js', 'core/welt.js'];
const MUSTER = [
  /(?:^|\n)\s*(?:import|export)\b[^;'"]*?from\s*['"](\.[^'"]+)['"]/g,
  /(?:^|\n)\s*import\s*['"](\.[^'"]+)['"]/g,
  /\bimport\(\s*['"](\.[^'"]+)['"]\s*\)/g,
  /\bhier\(\s*['"]([^'"]+\.(?:wgsl|js))['"]\s*\)/g,
  /new URL\(\s*['"]([^'"$]+\.(?:wgsl|js))['"]\s*,\s*import\.meta\.url/g,
  /(?:^|\n)\s*#include\s+"([^"]+)"/g,
];

export async function huelle(start) {
  const dateien = new Set(), offen = start.map((s) => join(WURZEL, s));
  while (offen.length) {
    const p = resolve(offen.pop());
    if (dateien.has(p)) continue;
    if (!existsSync(p)) throw new Error('Datei fehlt: ' + rel(p));
    dateien.add(p);
    const text = (await readFile(p, 'utf8')).replace(/^\s*\/\/(?!\s*#).*$/gm, '');
    for (const m of MUSTER) for (const t of text.matchAll(m)) offen.push(join(dirname(p), t[1]));
    // PyroLiquid setzt seine Shader zur Laufzeit zusammen (wgsl.js: lade(datei)): ganzer Ordner
    if (rel(p) === 'vfx/pyro/wgsl.js') for (const f of await readdir(join(WURZEL, 'vfx/pyro/wgsl'))) offen.push(join(WURZEL, 'vfx/pyro/wgsl', f));
  }
  // Die Formel-Bühne lädt ihre Shader über kern/wgsl.js mit berechnetem Pfad: ganzer Ordner mitnehmen
  if ([...dateien].some((d) => rel(d).startsWith('vfx/formelbuehne/'))) {
    const gehe = async (d) => { for (const e of await readdir(d, { withFileTypes: true })) { const q = join(d, e.name); if (e.isDirectory()) await gehe(q); else dateien.add(q); } };
    await gehe(join(WURZEL, 'vfx/formelbuehne'));
  }
  // Der MLS-MPM-Kern (lib/mpm) lädt seine Himmelsbilder zur Laufzeit per Name: ganzer Ordner mitnehmen
  if ([...dateien].some((d) => rel(d).startsWith('lib/mpm/')))
    for (const f of await readdir(join(WURZEL, 'lib/mlsmpm/cubemap')).catch(() => [])) dateien.add(join(WURZEL, 'lib/mlsmpm/cubemap', f));   // CC0-Bilder nur lokal
  return [...dateien].sort();
}

const beispiel = (art, datei, ausdruck) => `<!doctype html>
<meta charset="utf-8">
<title>VFX „${art}“ einzeln</title>
<style>html,body{margin:0;height:100%;background:#05070b}canvas{width:100%;height:100%;display:block}</style>
<canvas id="c"></canvas>
<script type="module">
  import { geraetStarten } from './core/geraet.js';
  import { weltStarten } from './core/welt.js';
  const canvas = document.getElementById('c');
  const geraet = await geraetStarten(canvas);
  const welt = weltStarten(geraet, canvas, [{ art: '${art}', name: '${art}', laden: () => import('./${datei}').then((m) => ${ausdruck}) }]);
  const effekt = await welt.spawn('${art}');
  Object.assign(welt.kam, { ziel: [...effekt.pos], abstand: Math.max(effekt.radius * 4.4, 3.2), flug: null });
  let z = null;
  canvas.onpointerdown = (e) => { z = [e.clientX, e.clientY]; }; onpointerup = () => { z = null; };
  onpointermove = (e) => { if (z) { welt.kam.drehe(e.clientX - z[0], e.clientY - z[1]); z = [e.clientX, e.clientY]; } };
  canvas.onwheel = (e) => welt.kam.zoom(e.deltaY);
  window.__welt = welt;
</script>
`;

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [art, ziel] = process.argv.slice(2);
  if (art === 'liste') {
    for (const [a, [datei]] of Object.entries(EFFEKTE)) {
      const alle = await huelle([datei]), eigen = alle.filter((f) => /\.(js|wgsl)$/.test(f));
      let zeilen = 0; for (const f of eigen) zeilen += (await readFile(f, 'utf8')).split('\n').length;
      const fremd = [...new Set(eigen.map((f) => rel(f).split('/').slice(0, -1).join('/')))];
      console.log(a.padEnd(14), String(eigen.length).padStart(3), 'Dateien', String(zeilen).padStart(5), 'Zeilen ·', fremd.join(' '));
    }
  } else if (EFFEKTE[art] && ziel) {
    const [datei, ausdruck] = EFFEKTE[art], dateien = await huelle([datei, ...GERUEST]), aus = resolve(ziel);
    for (const f of dateien) { const z = join(aus, rel(f)); await mkdir(dirname(z), { recursive: true }); await copyFile(f, z); }
    await copyFile(join(WURZEL, 'server.mjs'), join(aus, 'server.mjs'));
    await copyFile(join(WURZEL, 'LICENSE'), join(aus, 'LICENSE')); await copyFile(join(WURZEL, 'NOTICE.md'), join(aus, 'NOTICE.md'));
    await writeFile(join(aus, 'index.html'), beispiel(art, datei, ausdruck));
    console.log(`${art}: ${dateien.length} Dateien → ${aus}\nStart:  node server.mjs   (im Zielordner)`);
  } else {
    console.log('Aufruf: node werkzeug/export.mjs <' + Object.keys(EFFEKTE).join('|') + '> <zielordner>   oder: liste');
    process.exit(1);
  }
}
