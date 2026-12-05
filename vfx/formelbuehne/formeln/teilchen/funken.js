export default {
  id: 'funken',
  titel: 'Funken / Brocken (Ballistik)',
  formel: 'dv/dt = a_g(x) − k·|v|·v,   Stoß: v_n ← −e·v_n, v_t ← (1−μ)·v_t,   θ ← θ·e^(−k_TΔt)',
  quelle: 'Newton II mit quadratischem Luftwiderstand · Stoßzahl e (Newton) · Coulomb-Reibung μ',
  wo: 'Teilchen-Pass · jedes Teilchen einzeln (Lagrange) · stößt an derselben SDF wie das Gas',
  erklaerung: 'Die zweite Sicht auf Materie: nicht Zellen, sondern Körner. Funken, Lavabomben, Mondtrümmer, Saitamas '
    + 'Gesteinsfontäne – alles diese eine Gleichung. Gekoppelt ans Gas sind sie nur über Ort und Farbe.',
  regler: [
    ['rate', 'Rate', 0, 4000, 900, 'neue Teilchen pro Sekunde am Treffpunkt/Schlot', 10],
    ['v0', 'v₀', 0, 40, 9, 'Austrittstempo [m/s]', 0.1],
    ['s', 's', 0, 2, 0.8, 'Streuung um die Normale (0 = Strahl, 2 = fast Halbkugel)', 0.01],
    ['theta0', 'θ₀', 0, 3000, 1900, 'Start-Übertemperatur [K] – bestimmt die Farbe beim Austritt', 10],
    ['k', 'k', 0, 2, 0.15, 'Luftwiderstand [1/m] – 0 im Vakuum', 0.005],
    ['e', 'e', 0, 1, 0.35, 'Stoßzahl – 1 = voll elastisch, 0 = bleibt liegen', 0.01],
    ['mu', 'μ', 0, 1, 0.3, 'Reibung beim Aufprall', 0.01],
    ['kT', 'k_T', 0, 6, 1.4, 'Abkühlrate [1/s] – wie schnell Funken dunkelrot werden', 0.05],
    ['leben', 'Leben', 0.2, 8, 2.5, 'Lebensdauer [s]', 0.1],
    ['groesse', 'Größe', 0.002, 0.08, 0.008, 'Darstellungsgröße [m]; Streifenlänge = |v|·Δt_Belichtung', 0.001],
  ],
};
