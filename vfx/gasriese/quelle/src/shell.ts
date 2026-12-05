import { t } from './i18n';

// Gemeinsame Kopfzeile aller Planeten-Seiten: Planetentyp-Umschalter und Sprache.
// Jeder Planetentyp ist ein Modul mit eigener Seite; Menü, Stil und Bedienung sind dieselben.
export type PlanetKind = 'gas' | 'rocky' | 'moon' | 'welt';

// Alle Körper laufen in einer Seite (index.html?body=…). Noch nicht gebaute Typen stehen ausgegraut da,
// mit dem Plan, welche Module sie bekommen.
const PAGES: { kind: string; file: string; de: string; en: string; soon?: [string, string] }[] = [
  { kind: 'gas', file: 'index.html', de: 'Gasriese', en: 'Gas giant' },
  { kind: 'rocky', file: 'index.html?body=rocky', de: 'Gesteinsplanet', en: 'Rocky planet' },
  { kind: 'moon', file: 'index.html?body=moon', de: 'Mond', en: 'Moon' },
  { kind: 'asteroid', file: '', de: 'Asteroid', en: 'Asteroid', soon: [
    'Kommt später. Module: unregelmäßige Form + Krater + Seed + Gesteinsfarbe. Keine Atmosphäre.',
    'Coming later. Modules: irregular shape + craters + seed + rock colour. No atmosphere.'] },
  { kind: 'lava', file: '', de: 'Lavaplanet', en: 'Lava planet', soon: [
    'Kommt später. Module: Gelände + Vulkane aus dem Gesteinsplaneten, Lava statt Meer, glühende Risse, dünne Atmosphäre.',
    'Coming later. Modules: terrain + volcanoes from the rocky planet, lava instead of sea, glowing cracks, thin atmosphere.'] },
  { kind: 'welt', file: 'index.html?body=welt', de: 'Sonnensystem', en: 'Solar system' },
  { kind: 'galaxy', file: '', de: 'Galaxie', en: 'Galaxy', soon: [
    'Kommt später. Viele Sonnensysteme in einer Karte; ein System wird erst geöffnet, wenn man hineinfliegt.',
    'Coming later. Many solar systems in one map; a system only opens when you fly into it.'] },
];

/** Welcher Körper diese Seite zeigt (?body=rocky bzw. welt, sonst Gasriese). */
export function currentBody(): PlanetKind {
  const b = (window as unknown as { __body?: string }).__body ?? new URLSearchParams(location.search).get('body');
  return b === 'rocky' || b === 'welt' || b === 'moon' ? b : 'gas';
}
// Eingefrorene Versionen: ['' = aktuell] + Dateien in demo/
const VERSIONS: [string, string, string][] = [
  ['', 'aktuell', 'current'],
  ['gas-v0.1.html', 'Gasriese v0.1 (eingefroren)', 'Gas giant v0.1 (frozen)'],
  ['gas-v0.4.html', 'Gasriese v0.4 (eingefroren)', 'Gas giant v0.4 (frozen)'],
  ['planets-v21.html', 'Gesteinsplanet v21: Wolken an Bergen (eingefroren)', 'Rocky planet v21: clouds at mountains (frozen)'],
  ['planets-v22.html', 'Gesteinsplanet v22: Kantenfix/Quadtree (eingefroren)', 'Rocky planet v22: edge fix/quadtree (frozen)'],
  ['planets-v23.html', 'Gesteinsplanet v23: erste Flüsse + Vulkane (eingefroren)', 'Rocky planet v23: first rivers + volcanoes (frozen)'],
  ['planets-v24.html', 'Gesteinsplanet v24 (eingefroren)', 'Rocky planet v24 (frozen)'],
  ['planets-v25.html', 'Gesteinsplanet v25 (eingefroren)', 'Rocky planet v25 (frozen)'],
  // Verfahren (Vorab): eingefrorene Stände unter demo/verfahren/<Gruppe>/, Gruppe · Verfahren vX – Verfahrensname. Beschreibung: demo/verfahren/LIESMICH.md
  ['coffee.html', 'Tasse · Sahne im Kaffee v0.1 – Stable Fluids 2D', 'Cup · Cream in coffee v0.1 – Stable Fluids 2D'],
  ['verfahren/tassen/kaffee-sahne-3d.html', 'Tasse · Kaffee und Sahne v0.2 – 3D-Strömung (Vorab)', 'Cup · Coffee and cream v0.2 – 3D flow (preview)'],
  ['verfahren/rauch-feuer/laser/laser-wand/index.html?szene=wand&q=pc', 'Rauch · Laser trifft Wand v0.1 – Mehrgitter-Druck, Abtrag, Glut (Vorab)', 'Smoke · Laser hits wall v0.1 – multigrid pressure, ablation, glow (preview)'],
  ['verfahren/rauch-feuer/laser/laser-wand/index.html?szene=mond&q=pc', 'Laser · Mond zerschneiden v0.1 – Gas + fester Körper, Schnitt, Glut (Vorab)', 'Laser · Cutting a moon v0.1 – gas + solid, cut, glow (preview)'],
  ['verfahren/rauch-feuer/rakete-gaskern/index.html?preset=rakete', 'Feuer · Raketenstart v0.1 – Euler-Gas nach Niagara-Fluids-HLSL (Vorab)', 'Fire · Rocket launch v0.1 – Euler gas after Niagara Fluids HLSL (preview)'],
  ['verfahren/rauch-feuer/pyroliquid/index.html?szene=rakete', 'Feuer · Raketenstart v0.2 – PyroLiquid, ρ im Druckschritt, Gitter (Vorab)', 'Fire · Rocket launch v0.2 – PyroLiquid, ρ in the pressure step, grid (preview)'],
  ['verfahren/rauch-feuer/pyroliquid/frei.html?live=1', 'Feuer · v0.3 – gitterfrei, Wirbelteilchen, Vermengung = Feuer (Vorab)', 'Fire · v0.3 – grid-free, vortex particles, mixing = fire (preview)'],
  ['verfahren/raum/index.html', 'Raum · Ball-Raum v0.1 – Bälle mit Verfahren in einem Raum (Vorab)', 'Room · Ball room v0.1 – balls with their own methods in one room (preview)'],
  ['verfahren/wasser/planet.html', 'Wasser · Planeten-Labor v0.1 – Teilchen/Volumen/Marker, Einschläge (Vorab)', 'Water · Planet lab v0.1 – particles/volume/marker, impacts (preview)'],
  ['verfahren/wasser/euler.html', 'Wasser · Euler-Gas v0.1 – Gitterlöser (Vorab)', 'Water · Euler gas v0.1 – grid solver (preview)'],
  ['verfahren/formel-buehne/index.html', 'Formel · Bühne v0.1 – Formel-Bausteine mit Reglern: Laser, Todesstern, Vulkan, Explosion, Wirbel (Vorab)', 'Formula · Stage v0.1 – formula building blocks with controls: laser, Death Star, volcano, explosion, vortex (preview)'],
];
const ONLINE = 'https://loveascent.github.io/procedural-planets/';

/** Link auf die Seite eines Planetentyps. Alle Seiten liegen im selben Ordner (Build, demo/, Entwicklung).
 *  Eine einzeln gespeicherte Datei (file://, z. B. im Download-Ordner) hat keine Nachbarn: dann die Online-Fassung. */
export function pageHref(file: string): string {
  const lone = location.protocol === 'file:' && !/procedural-planets\//.test(location.pathname);
  return lone ? ONLINE + file : file;
}

/** Kopfzeile füllen (bei jedem Sprachwechsel erneut aufrufen). */
export function initShell(current: PlanetKind) {
  const nav = document.getElementById('ptype');
  if (nav) {
    nav.setAttribute('aria-label', t('Planetentyp', 'Planet type'));
    nav.innerHTML = '';
    for (const p of PAGES) {
      if (p.soon) {
        const g = document.createElement('span');
        g.textContent = t(p.de, p.en);
        g.className = 'soon';
        g.title = t(...p.soon);
        g.setAttribute('aria-disabled', 'true');
        nav.append(g);
        continue;
      }
      const a = document.createElement('a');
      a.textContent = t(p.de, p.en);
      a.href = pageHref(p.file);
      if (p.kind === current) a.setAttribute('aria-current', 'page');
      nav.append(a);
    }
  }
  // Versionsschalter: eingefrorene Stände, die gut waren (fertige Einzeldateien in demo/, werden nie neu gebaut)
  const head = nav?.parentElement;
  if (head && !document.getElementById('ver-switch')) {
    const sel = document.createElement('select');
    sel.id = 'ver-switch';
    sel.setAttribute('aria-label', t('Version', 'Version'));
    sel.style.cssText = 'width: auto; flex: 0 1 7.5em; min-width: 0;';
    head.insertBefore(sel, document.getElementById('lang'));
    sel.addEventListener('change', () => { if (sel.value) location.href = pageHref(sel.value); });
  }
  const vs = document.getElementById('ver-switch') as HTMLSelectElement | null;
  if (vs) {
    vs.innerHTML = '';
    for (const [file, de, en] of VERSIONS) {
      const o = document.createElement('option');
      o.value = file; o.textContent = t(de, en);
      vs.append(o);
    }
    vs.value = '';
  }
  const lb = document.getElementById('lang');
  if (lb) lb.textContent = t('EN', 'DE');
}
