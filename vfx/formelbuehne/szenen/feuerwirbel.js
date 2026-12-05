// Feuerwirbel: Wärmequelle am Boden + Coriolis Ω. Prinzip Wirbelsturm (Ro = U/(2ΩL) klein → Drehung dominiert).
export default {
  name: 'Wirbel',
  text: 'Dieselbe Wärmesäule, nur mit Ω ≠ 0: Einströmendes Gas wird abgelenkt und kreist – Prinzip Hurrikan/Feuertornado.',
  box: [-2.5, 0, -2.5], kante: 5,
  boden: 0, kugel: [0, 0, 0, 0], kegel: [0, 0, 0, 0],
  sonne: [0.3, 0.5, 0.6, 1.6], himmel: [0.18, 0.22, 0.32], weltraum: false,
  schwere: 'gleich',
  kamera: { ziel: [0, 1.7, 0], abstand: 8, gier: 0.3, nick: 0.1 },
  strahl: { an: false, von: [0, 0, 0], ziel: [0, 0, 0], schwenk: [0, 0, 0], tempo: 0, farbton: 0 },
  quelle: { ort: [0, 0.15, 0], zuenden: false },
  regler: {
    'quelle.dauer': 1, 'quelle.r': 0.55, 'quelle.sRho': 0.6, 'quelle.sTheta': 600, 'quelle.sF': 1.2, 'quelle.v': 2,
    'coriolis.omega': 2.2, 'auftrieb.beta': 0.04, 'wirbel.eps': 18, 'verbrennung.e': 0.4,
    'funken.rate': 120, 'funken.v0': 3, 'funken.s': 1.5, 'funken.k': 0.4,
  },
};
