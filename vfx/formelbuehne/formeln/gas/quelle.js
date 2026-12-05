export default {
  id: 'quelle',
  titel: 'Punktquelle',
  formel: 'G = e^(−|x−x_q|²/r_q²),   q̇ = S·G (dauerhaft)  bzw.  q += M·S·G (Stoß)',
  quelle: 'Quellterm der Transportgleichung ∂q/∂t + (u·∇)q = S',
  wo: 'Skalar-Pass (ρ, θ, F) + Kräfte-Pass (Aufwärtsstrahl) · Zellen um x_q',
  erklaerung: 'Dauerhaft = Schlot, Kamin, Brand. Stoß = alles kommt auf einmal: Explosion, Asteroiden-Feuerball. '
    + 'Mit Brennstoff F und Ausdehnung E (Verbrennung) entsteht die Pilzwolke ganz von selbst.',
  regler: [
    ['r', 'r_q', 0.05, 1, 0.25, 'Quellradius [m]', 0.01],
    ['dauer', 'Dauer', 0, 1, 0, '1 = ständiger Nachschub (Schlot), 0 = nur beim Zünden', 1],
    ['stoss', 'M', 0, 3, 1, 'Stoßmenge [s Vorrat] beim Zünden', 0.05],
    ['sRho', 'S_ρ', 0, 20, 2, 'Rauch-/Ascherate [1/s]', 0.1],
    ['sTheta', 'S_θ', 0, 8000, 1500, 'Heizrate [K/s]', 10],
    ['sF', 'S_F', 0, 10, 2, 'Brennstoffrate [1/s] – erst mit Verbrennung wird daraus Feuer', 0.05],
    ['v', 'v_q', 0, 80, 12, 'Aufwärtsstrahl [m/s²] entlang ê_oben', 0.5],
  ],
};
