export default {
  id: 'turbulenz',
  titel: 'Turbulenz (Curl-Noise)',
  formel: 'f = A · (G_θ·θ̂ + G_ρ·ρ̂) · ∇×Ψ( k·x − s·t·ê_oben )',
  quelle: 'Bridson, Hourihan, Nordenstam 2007, „Curl-Noise for Procedural Fluid Flow“ · Niagara: Turbulence (Gain, Frequency, Speed)',
  wo: 'Kräfte-Pass · nur wo es heiß oder rauchig ist · beschleunigt u',
  erklaerung: 'Feine Unruhe unterhalb der Gitterauflösung. Weil ∇·(∇×Ψ) = 0 ist, bleibt die Strömung quellenfrei. '
    + 'Für Hintergrund-Effekte (Nebel, Gasriesen-Bänder) reicht Curl-Noise sogar ganz OHNE Löser.',
  regler: [
    ['a', 'A', 0, 30, 8, 'Stärke [m/s²] der Störung', 0.1],
    ['k', 'k', 0.2, 12, 3, 'Frequenz [1/m] – klein = große Schwaden, groß = feines Kräuseln', 0.05],
    ['s', 's', 0, 5, 1, 'Wandergeschwindigkeit [m/s] des Musters entlang ê_oben', 0.05],
    ['gTheta', 'G_θ', 0, 1, 1, 'Maske Hitze – Turbulenz dort, wo es heiß ist (Flammen züngeln)', 0.01],
    ['gRho', 'G_ρ', 0, 1, 0.3, 'Maske Rauch – Turbulenz im kalten Rauch (Schwaden zerfasern)', 0.01],
  ],
};
