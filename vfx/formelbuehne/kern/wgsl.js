// WGSL-Lader: holt .wgsl-Dateien und löst Zeilen  //#import "pfad.wgsl"  auf (Pfad relativ zur Datei).
// Jede Datei wird pro Shader nur einmal eingefügt. So bleibt jede Formel eine eigene, lesbare Datei.

const roh = new Map();
const WURZEL = new URL('../', import.meta.url);   // Modulordner: Pfade zeigen von hier aus (nicht von der Seite)

async function hole(url) {
  if (!roh.has(url)) roh.set(url, fetch(url).then(r => {
    if (!r.ok) throw new Error(`WGSL fehlt: ${url}`);
    return r.text();
  }));
  return roh.get(url);
}

async function aufloesen(url, schon) {
  if (schon.has(url)) return '';
  schon.add(url);
  const text = await hole(url);
  let aus = '';
  for (const zeile of text.split('\n')) {
    const m = zeile.match(/^\s*\/\/#import\s+"([^"]+)"/);
    if (m) aus += await aufloesen(new URL(m[1], url).href, schon);
    else aus += zeile + '\n';
  }
  return `// ── ${url.replace(location.origin, '')} ──\n` + aus;
}

/** Lädt eine oder mehrere Dateien (relativ zum Modulordner) und setzt sie zu einem Shader zusammen. */
export async function wgsl(...pfade) {
  const schon = new Set();
  let code = '';
  for (const p of pfade) code += await aufloesen(new URL(p, WURZEL).href, schon);
  return code;
}
