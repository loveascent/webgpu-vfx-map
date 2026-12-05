export default {
  id: 'coriolis',
  titel: 'Coriolis (Drehung)',
  formel: 'f = −2·Ω × u,   Rossby: Ro = U / (2Ω·L)',
  quelle: 'Lehrbuch-Strömungsmechanik rotierender Systeme (z. B. Vallis, „Atmospheric and Oceanic Fluid Dynamics“, Kap. 2)',
  wo: 'Kräfte-Pass · jede Zelle · lenkt u seitlich ab',
  erklaerung: 'Eine einzige Zusatzkraft macht aus einer aufsteigenden Wärmesäule einen Wirbelsturm: das einströmende Gas '
    + 'wird abgelenkt und beginnt zu kreisen. Auf Gasriesen erzeugt sie die Bänder.',
  regler: [
    ['omega', 'Ω', -6, 6, 0, 'Drehrate [rad/s] des Bezugssystems; Vorzeichen = Drehsinn (Nord-/Südhalbkugel)', 0.05],
  ],
};
