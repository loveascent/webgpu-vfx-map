// Vulkanschlot: Punktquelle dauerhaft im Krater; Asche = Rauch mit hoher Auslöschung, Lavabomben = Funken.
export default {
  name: 'Vulkan',
  text: 'Punktquelle im Krater (dauerhaft): heiße Asche steigt per Auftrieb, Lavabomben fliegen ballistisch.',
  box: [-3, 0, -3], kante: 6,
  boden: 0, kugel: [0, 0, 0, 0], kegel: [0, 0, 0, 1.6],
  sonne: [0.4, 0.6, -0.5, 2.6], himmel: [0.30, 0.36, 0.48], weltraum: false,
  schwere: 'gleich',
  kamera: { ziel: [0, 1.8, 0], abstand: 9, gier: 0.4, nick: 0.18 },
  strahl: { an: false, von: [0, 0, 0], ziel: [0, 0, 0], schwenk: [0, 0, 0], tempo: 0, farbton: 0 },
  quelle: { ort: [0, 1.35, 0], zuenden: false },
  regler: {
    'quelle.dauer': 1, 'quelle.r': 0.22, 'quelle.sRho': 6, 'quelle.sTheta': 2600, 'quelle.sF': 0, 'quelle.v': 40,
    'auftrieb.beta': 0.02, 'auftrieb.alpha': 1.2, 'abklingen.kRho': 0.02, 'abklingen.kN': 0.35,
    'volumen.sigma': 26, 'volumen.albedo': 0.38, 'turbulenz.a': 9, 'turbulenz.k': 1.6,
    'funken.rate': 160, 'funken.v0': 13, 'funken.s': 0.45, 'funken.groesse': 0.03, 'funken.leben': 5, 'funken.kT': 0.5, 'funken.e': 0.15, 'funken.theta0': 1300,
  },
};
