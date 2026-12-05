// Inhaltsverzeichnis aller Formeln. Reihenfolge = Reihenfolge im Panel und im Uniform-Puffer.
// Neue Formel: Datei-Paar (x.wgsl + x.js) anlegen, hier eintragen, in einem Pass aufrufen. Mehr ist nicht nötig.
import ablauf from './ablauf.js';
import umgebung from './szene/umgebung.js';
import strahl from './szene/strahl.js';
import quelle from './gas/quelle.js';
import advektion from './gas/advektion.js';
import auftrieb from './gas/auftrieb.js';
import wirbel from './gas/wirbel.js';
import turbulenz from './gas/turbulenz.js';
import coriolis from './gas/coriolis.js';
import verbrennung from './gas/verbrennung.js';
import abklingen from './gas/abklingen.js';
import druck from './gas/druck.js';
import funken from './teilchen/funken.js';
import schwarzkoerper from './licht/schwarzkoerper.js';
import volumen from './licht/volumen.js';
import tonemap from './licht/tonemap.js';

export const GRUPPEN = [
  { titel: 'Quellen – was Energie hineinbringt', briefe: [strahl, quelle, verbrennung] },
  { titel: 'Gas-Löser – Euler-Gitter (Navier-Stokes)', briefe: [advektion, auftrieb, wirbel, turbulenz, coriolis, abklingen, druck] },
  { titel: 'Teilchen – Lagrange (Newton)', briefe: [funken] },
  { titel: 'Licht – wie es aussieht', briefe: [schwarzkoerper, volumen, tonemap] },
  { titel: 'Rahmen', briefe: [umgebung, ablauf] },
];

export const STECKBRIEFE = GRUPPEN.flatMap(g => g.briefe);
