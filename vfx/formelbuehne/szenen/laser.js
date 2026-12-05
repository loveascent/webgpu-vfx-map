// Szene = nur Daten: Geometrie, Licht, Strahl/Quelle und Reglerwerte. Kein eigener Physik-Code.
export default {
  name: 'Laser',
  text: 'Wie im Video: Strahl schwenkt über Kugelfuß und Boden. Wärmequelle → Feuer → Rauch, Funken prallen ab.',
  box: [-2, 0, -2], kante: 4,
  boden: 0, kugel: [0.3, 0.85, 0, 0.85], kegel: [0, 0, 0, 0],
  sonne: [0.55, 0.8, 0.3, 1.15], himmel: [0.24, 0.34, 0.52], weltraum: false,
  schwere: 'gleich',
  kamera: { ziel: [0, 0.9, 0], abstand: 6.2, gier: 0.75, nick: 0.22 },
  strahl: { an: true, von: [5.5, 2.4, -3.5], ziel: [0.75, 0.0, 0.75], schwenk: [-0.45, 0, 0.55], tempo: 0.18, farbton: 0.075 },
  quelle: { ort: [0, 0.2, 0], zuenden: false },
  regler: {},
};
