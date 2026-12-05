export default {
  id: 'ablauf',
  titel: 'Zeit & Gitter',
  formel: 'Δt = min(Δt_real, Δt_max)·z,   CFL: C = |u|·Δt / h,   Sicherung: |u| ≤ C_max·h/Δt',
  quelle: 'Courant, Friedrichs, Lewy 1928 (CFL-Zahl)',
  wo: 'Hauptschleife (start.js) · bestimmt Δt aller Pässe',
  erklaerung: 'Semi-Lagrange bleibt auch bei C > 1 stabil (Stam), wird aber ungenau. Feineres Gitter (kleineres h) = '
    + 'mehr Detail, Rechenaufwand ∝ N³ · Jacobi-Iterationen.',
  regler: [
    ['z', 'z', 0, 2, 1, 'Zeitfaktor – 0 = Standbild, 0,25 = Zeitlupe', 0.01],
    ['dtMax', 'Δt_max', 0.005, 0.05, 0.033, 'größter Zeitschritt [s] – kleiner = genauer, aber langsamer im Ablauf', 0.001],
    ['n', 'N', 48, 160, 96, 'Gitterzellen je Achse (N³ Zellen) – wirkt beim Zurücksetzen', 16],
    ['cMax', 'C_max', 1, 20, 6, 'Höchste Courant-Zahl – kappt |u|, falls eine explizite Kraft (ε, A) aufschwingt', 0.5],
  ],
};
