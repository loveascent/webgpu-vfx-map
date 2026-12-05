// Umgebung: Größen, die mehrere Formeln teilen (Temperatur der Luft, Schwerebeschleunigung).
// Keine eigene Rechnung → keine .wgsl; die Werte stehen in R.umgebung.*
export default {
  id: 'umgebung',
  titel: 'Umgebung',
  formel: 'T = T_umg + θ,   |g| = Schwerebeschleunigung',
  quelle: 'Definitionen',
  wo: 'gelesen von Abklingen, Verbrennung, Schwarzkörper, Teilchen',
  erklaerung: 'θ ist überall die ÜBERtemperatur. Erst T = T_umg + θ geht in Planck und Stefan-Boltzmann ein.',
  regler: [
    ['tUmg', 'T_umg', 3, 400, 293, 'Umgebungstemperatur [K] – 293 K Erde, 3 K Weltraum', 1],
    ['g', '|g|', 0, 30, 9.81, 'Schwerebeschleunigung [m/s²] für Funken/Brocken – 9,81 Erde, 1,62 Mond, 24,8 Jupiter', 0.01],
  ],
};
