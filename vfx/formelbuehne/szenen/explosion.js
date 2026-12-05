// Explosion / Einschlag-Feuerball: Stoß aus Brennstoff + Ausdehnung → Feuerball → Pilzwolke (Auftrieb + Druck).
export default {
  name: 'Explosion',
  text: 'Einmaliger Stoß: Brennstoff zündet, E drückt die Front nach außen, Auftrieb rollt sie zur Pilzwolke ein.',
  box: [-3, 0, -3], kante: 6,
  boden: 0, kugel: [0, 0, 0, 0], kegel: [0, 0, 0, 0],
  sonne: [0.5, 0.7, 0.4, 3.0], himmel: [0.33, 0.46, 0.68], weltraum: false,
  schwere: 'gleich',
  kamera: { ziel: [0, 2, 0], abstand: 10, gier: 0.5, nick: 0.12 },
  strahl: { an: false, von: [0, 0, 0], ziel: [0, 0, 0], schwenk: [0, 0, 0], tempo: 0, farbton: 0 },
  quelle: { ort: [0, 0.45, 0], zuenden: true },
  regler: {
    'quelle.dauer': 0, 'quelle.stoss': 1, 'quelle.r': 0.45, 'quelle.sRho': 1.5, 'quelle.sTheta': 900, 'quelle.sF': 3, 'quelle.v': 8,
    'verbrennung.e': 2.6, 'verbrennung.r': 6, 'verbrennung.h': 2000, 'verbrennung.s': 1.4,
    'auftrieb.beta': 0.03, 'wirbel.eps': 16, 'abklingen.kRho': 0.03,
    'funken.rate': 0, 'funken.v0': 16, 'funken.s': 2, 'funken.leben': 3,
  },
};
