// Katalog aller Effekte. `laden` ist ein dynamischer Import: der Code (und seine Shader) kommt erst beim ersten Spawn.
const pyro = (szene) => () => import('./pyro/modul.js').then((m) => m.pyroModul(szene));
const fest = (pfad, name = 'default') => () => import(pfad).then((m) => m[name]);

export const KATALOG = [
  { art: 'feuer', name: 'Feuer', gruppe: 'Feuer und Rauch', info: '3D-Gas mit Planck-Glühen', laden: fest('./feuer/modul.js', 'FEUERBALL') },
  { art: 'rauch', name: 'Rauch', gruppe: 'Feuer und Rauch', info: '3D-Gas mit Mehrfachstreuung', laden: fest('./feuer/modul.js', 'RAUCHBALL') },
  { art: 'flammenwerfer', name: 'Flammenwerfer', gruppe: 'Feuer und Rauch', info: 'PyroLiquid-Gitter', laden: pyro('flammenwerfer') },
  { art: 'napalm', name: 'Napalm', gruppe: 'Feuer und Rauch', info: 'PyroLiquid-Gitter', laden: pyro('napalm') },
  { art: 'explosion', name: 'Explosion', gruppe: 'Explosion und Wetter', info: 'Zündung mit Druckwelle', laden: pyro('explosion') },
  { art: 'rakete', name: 'Raketenstart', gruppe: 'Explosion und Wetter', info: 'PyroLiquid-Gitter', laden: pyro('rakete') },
  { art: 'atompilz', name: 'Atompilz', gruppe: 'Explosion und Wetter', info: 'Pilzwolke an der Tropopause', laden: pyro('atompilz') },
  { art: 'vulkan', name: 'Vulkan', gruppe: 'Explosion und Wetter', info: 'Eruptionssäule', laden: pyro('vulkan') },
  { art: 'nebel', name: 'Bodennebel', gruppe: 'Explosion und Wetter', info: 'mit laufender Figur', laden: pyro('nebel') },
  { art: 'wolkenplanet', name: 'Wolkenplanet', gruppe: 'Explosion und Wetter', info: 'Atmosphäre mit Wolken', laden: pyro('planet') },
  { art: 'angriff', name: 'Laser + 4-m-Würfel', gruppe: 'Energie', info: 'schneiden, zeichnen, angreifen: Brocken kippen und fallen', laden: fest('./laser/modul.js'), hoehe: 3.2, dazu: [{ art: 'wuerfel', versatz: [3.5, 0, -6], werte: { groesse: 2 } }], blick: { abstand: 13, gier: 0.55, neigung: 0.24 } },
  { art: 'laser', name: 'Laser + Mond', gruppe: 'Energie', info: 'Todesstern und Gesteinsmond; L = zielen', laden: fest('./laser/modul.js'), dazu: [{ art: 'mond', versatz: [2.8, 1.6, 0] }] },
  { art: 'mond', name: 'Mond', gruppe: 'Schneidbare Körper', info: 'Gestein, schwebt', laden: fest('./koerper/modul.js', 'MOND') },
  { art: 'wand', name: 'Betonwand', gruppe: 'Schneidbare Körper', info: 'abgetrennte Teile fallen', laden: fest('./koerper/modul.js', 'WAND') },
  { art: 'wuerfel', name: 'Würfel', gruppe: 'Schneidbare Körper', info: 'abgetrennte Teile fallen', laden: fest('./koerper/modul.js', 'WUERFEL') },
  { art: 'ereignis', name: 'Vulkan, Bombe, Einschlag', gruppe: 'Planet', info: 'Ereignisse auf der Planetenkugel', laden: fest('./ereignis/modul.js') },
  { art: 'gasriese', name: 'Gasriese + Argh', gruppe: 'Planet', info: 'Strömung auf der Kugel, Argh-Volumen schaltbar', laden: fest('./gasriese/modul.js') },
  { art: 'laserwand', name: 'Laser trifft Wand', gruppe: 'Energie', info: 'Todesstern und Betonwand; L = zielen', laden: fest('./laser/modul.js'), dazu: [{ art: 'wand', versatz: [2.8, 0, 0] }] },
  { art: 'gitterfrei', name: 'PyroLiquid gitterfrei', gruppe: 'Feuer und Rauch', info: 'Wirbelteilchen ohne Gitter', laden: fest('./gitterfrei/modul.js') },
  { art: 'milch', name: 'Milch in Tee', gruppe: 'Natur und Flüssigkeit', info: 'PyroLiquid als Flüssigkeit', laden: pyro('tee') },
  { art: 'gras', name: 'Gras', gruppe: 'Natur und Flüssigkeit', info: 'Wind, Brand, Löschen', laden: fest('./gras/modul.js') },
  { art: 'euler', name: 'Wasserkugel (Euler-Gas)', gruppe: 'Natur und Flüssigkeit', info: 'Gitterströmung mit Glas', laden: fest('./euler/modul.js') },
  { art: 'formelbuehne', name: 'Formel-Bühne', gruppe: 'Energie', info: 'Formeln als Bausteine, 5 Szenen', laden: fest('./formelbuehne/modul.js') },
  { art: 'wasser', name: 'Wasser (WaterBall)', gruppe: 'Natur und Flüssigkeit', info: 'MLS-MPM-Wasserball (eigener Code)', laden: fest('./wasser/modul.js') },
  { art: 'ozean', name: 'Ozean', gruppe: 'Natur und Flüssigkeit', info: 'MLS-MPM-Wasserbecken (eigener Code)', laden: fest('./ozean/modul.js') },
  { art: 'partikel', name: 'Particles4All', gruppe: 'Natur und Flüssigkeit', info: 'Teilchenphysik (MIT, matsuoka-601)', laden: fest('./partikel/modul.js'), nurLokal: './partikel/modul.js' },
  { art: 'wasserkugel', name: 'Wasserkugel (Teilchen)', gruppe: 'Natur und Flüssigkeit', info: 'Flüssigkeit auf dem Planeten', laden: fest('./wasserkugel/modul.js') },
  { art: 'flow', name: 'Flow', gruppe: 'Natur und Flüssigkeit', info: 'MLS-MPM-Fluss aus Metallquadern (eigener Code)', laden: fest('./flow/modul.js') },
  { art: 'feuerstrahl', name: 'Feuerstrahl', gruppe: 'Feuer und Rauch', info: 'Düse und Körper per Maus: Gasstrahl mit Verbrennung', laden: fest('./feuerstrahl/modul.js') },
  { art: 'tasse', name: 'Tasse (Kaffee und Sahne)', gruppe: 'Natur und Flüssigkeit', info: 'befüllbare Tasse, 3D-Strömung', laden: fest('./tasse/modul.js') },
  { art: 'nebelstroemung', name: 'Nebelströmung', gruppe: 'Natur und Flüssigkeit', info: 'Strömungs-Nebel, folgt dem Zeiger, transparent', laden: fest('./nebelstroemung/modul.js') },
  { art: 'felsplanet', name: 'Felsplanet', gruppe: 'Planet', info: 'Gestein, Eis, Lava, Mond aus dem Seed', laden: fest('./felsplanet/modul.js') },
  { art: 'ninja-spuren', name: 'Spuren (Sand, Schnee, Matsche)', gruppe: 'Ninja-Kern 2D', info: '2D-Maler: Tritte mit Wulst, Spur erholt sich', laden: fest('./ninja2d/modul.js', 'SPUREN') },
  { art: 'ninja-wasser', name: 'Bach im Gelände', gruppe: 'Ninja-Kern 2D', info: '2D-Strömung im Gelände, Felsen, Beine, Fließrauschen', laden: fest('./ninja2d/modul.js', 'WASSER') },
  { art: 'ninja-feuer', name: 'Feuer (Kamerafläche)', gruppe: 'Ninja-Kern 2D', info: '2D-Gas als Kamerafläche, Planck-Farbe', laden: fest('./ninja2d/modul.js', 'FEUER') },
];

// Modelle: im Bild nur wenige Meter groß, in Wirklichkeit viel größer (Planeten, Pilzwolke, Vulkansäule, Raketenstrahl). Die Maßlatte zeigt es.
const MODELLE = new Set(['atompilz', 'vulkan', 'rakete', 'wolkenplanet', 'ereignis', 'gasriese', 'felsplanet', 'mond', 'laser']);
for (const k of KATALOG) if (MODELLE.has(k.art)) k.modell = true;
