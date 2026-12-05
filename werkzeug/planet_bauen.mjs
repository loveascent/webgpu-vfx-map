// Baut einen Planeten-Effekt (eigener Code, TypeScript/JS mit Shader-Dateien) zu einer einzigen lesbaren JS-Datei: vfx/<ziel>/<datei>.js
// Aufruf:  node werkzeug/planet_bauen.mjs gasriese                    baut aus der mitgelieferten Kopie vfx/<ziel>/quelle
//          node werkzeug/planet_bauen.mjs gasriese <ordner> --kopieren   baut aus <ordner> (Wurzel mit src/) und kopiert nur die benutzten Quelldateien nach quelle/
import { build } from '../../procedural-planets-vorab/node_modules/esbuild/lib/main.js';
import { readFile, mkdir, copyFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ARTEN = {
  gasriese: { datei: 'gas.js', eintritt: ["export { GasInstanz } from './src/gas/einbettung';", "export { invert, lookAt, multiply, perspective } from './src/math';"] },
};
ARTEN.felsplanet = { datei: 'fels.js', eintritt: ["export { run } from './src/rocky/main.js';", "export { invert, lookAt, multiply, perspective } from './src/math';"] };
const HIER = dirname(fileURLToPath(import.meta.url)), art = ARTEN[process.argv[2]];
if (!art) throw new Error('Ziel: ' + Object.keys(ARTEN).join(' | '));
const ZIEL = join(HIER, '..', 'vfx', process.argv[2]);
const kopieren = process.argv.includes('--kopieren');
const wurzel = resolve(process.argv[3] && !process.argv[3].startsWith('--') ? process.argv[3] : join(ZIEL, 'quelle'));
const roh = { name: 'roh', setup(b) {            // „datei.wgsl?raw“ wie in Vite: Dateiinhalt als Text
  b.onResolve({ filter: /\?raw$/ }, (a) => ({ path: resolve(a.resolveDir, a.path.replace(/\?raw$/, '')), namespace: 'roh' }));
  b.onLoad({ filter: /.*/, namespace: 'roh' }, async (a) => ({ contents: `export default ${JSON.stringify(await readFile(a.path, 'utf8'))};`, loader: 'js' }));
} };
const eintritt = join(wurzel, 'karte.ts');
if (kopieren) await writeFile(eintritt, art.eintritt.join(String.fromCharCode(10)) + String.fromCharCode(10));
const r = await build({ entryPoints: [eintritt], bundle: true, format: 'esm', outfile: join(ZIEL, art.datei), metafile: true, plugins: [roh], logLevel: 'warning', target: 'es2022' });
if (kopieren) {
  const alle = Object.keys(r.metafile.inputs).filter((p) => !p.startsWith('roh:'));
  const rohe = Object.keys(r.metafile.inputs).filter((p) => p.startsWith('roh:')).map((p) => p.slice(4));
  for (const p of [...alle.map((x) => resolve(x)), ...rohe.map((x) => resolve(x))]) {
    const rel = relative(wurzel, p); if (rel.startsWith('..')) continue;
    const z = join(ZIEL, 'quelle', rel); await mkdir(dirname(z), { recursive: true }); await copyFile(p, z);
  }
}
console.log(art.datei, 'gebaut,', Object.keys(r.metafile.inputs).length, 'Eingaben');
