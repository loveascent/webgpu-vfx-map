// Todesstern → Mond: derselbe Strahl-Baustein, aber Vakuum (kein Auftrieb), radiale Schwere, viel Leistung.
export default {
  name: 'Todesstern',
  text: 'Vakuum: β = α = 0 (kein Umgebungsgas), Schwere radial g(r) = g·(R/r)². Es zählt nur Ausdehnung E und Ballistik.',
  box: [-2.2, -2.2, -2.2], kante: 4.4,
  boden: null, kugel: [0, 0, 0, 1.25], kegel: [0, 0, 0, 0],
  sonne: [-0.6, 0.35, 0.7, 4.0], himmel: [0.0, 0.0, 0.0], weltraum: true,
  schwere: 'radial',
  kamera: { ziel: [0, 0, 0], abstand: 7.5, gier: 1.9, nick: 0.15 },
  strahl: { an: true, von: [30, 6, -8], ziel: [0.9, 0.55, -0.4], schwenk: [0, 0.05, 0.05], tempo: 0.5, farbton: 0.33 },
  quelle: { ort: [0, 0, 0], zuenden: false },
  regler: {
    'umgebung.tUmg': 3, 'umgebung.g': 1.62,
    'auftrieb.beta': 0, 'auftrieb.alpha': 0, 'turbulenz.a': 3, 'turbulenz.gTheta': 0.5,
    'strahl.p': 26000, 'strahl.rh': 0.18, 'strahl.sRho': 9, 'strahl.vd': 45, 'strahl.w': 0.06, 'strahl.i0': 120,
    'abklingen.kRho': 0.02, 'abklingen.kU': 0.0, 'abklingen.kN': 0.25,
    'volumen.albedo': 0.7, 'volumen.g': 0.2, 'volumen.himmel': 0,
    'funken.rate': 2500, 'funken.v0': 7, 'funken.k': 0, 'funken.s': 1.2, 'funken.leben': 6, 'funken.e': 0.2, 'funken.groesse': 0.012,
  },
};
