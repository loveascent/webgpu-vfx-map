export default {
  id: 'schwarzkoerper',
  titel: 'Schwarzkörper (Planck)',
  formel: 'B(λ,T) = 2hc²/λ⁵ · 1/(e^(c₂/λT) − 1),   L_e = k_e·(T/1500K)ⁿ·Farbart(T)',
  quelle: 'Planck 1900 · Stefan-Boltzmann · Draper-Punkt · Blender: Blackbody-Knoten · Nguyen et al. 2002 (Feuerfarbe)',
  wo: 'Bild-Pass (Feuer im Volumen, Glut auf Flächen, Funken, Feuerlicht) · überall wo T vorkommt',
  erklaerung: 'Warum es „echt heiß“ aussieht: Rot → Orange → Gelb → Weiß folgt allein aus T. Weil Flamme, Funken und Glut '
    + 'DIESELBE Funktion benutzen, passen ihre Farben immer zusammen.',
  regler: [
    ['ke', 'k_e', 0, 40, 4, 'Leuchtstärke – Umrechnung Strahldichte → Bildhelligkeit', 0.05],
    ['n', 'n', 0, 8, 4, 'Helligkeits-Exponent – 4 = Stefan-Boltzmann (T⁴), kleiner = weichere Flammen', 0.1],
    ['tGlueh', 'T_g', 500, 1500, 800, 'Glühgrenze [K] – ab hier sichtbar (Draper-Punkt ≈ 798 K)', 1],
  ],
};
