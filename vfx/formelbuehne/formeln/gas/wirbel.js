export default {
  id: 'wirbel',
  titel: 'Wirbelverstärkung',
  formel: 'ω = ∇×u,   N = ∇|ω| / |∇|ω||,   f = ε·h·(N × ω)',
  quelle: 'Fedkiw, Stam, Jensen 2001 – Gl. 9–11 · Niagara: Vorticity Confinement · Blender: Vorticity',
  wo: 'Rotations-Pass (ω) + Kräfte-Pass (f) · jede Zelle · beschleunigt u',
  erklaerung: 'Der Hauptgrund, warum Rauch „fluffig“ und detailreich aussieht: Kleine Wirbel, die das Gitter '
    + 'wegglätten würde, werden zurückgedreht. Dieselbe Formel macht Wolkentürme, Rauchringe und Sturmränder lebendig.',
  regler: [
    ['eps', 'ε', 0, 40, 14, 'Wirbelstärke [1/s] – 0 = glatte Schlieren, hoch = viele Locken. Stabil nur bei ε·Δt ≲ 0,25: die Kraft ist explizit, u wächst je Schritt ≈ (1 + ε·Δt)', 0.1],
  ],
};
