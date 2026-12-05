export default {
  id: 'abklingen',
  titel: 'Abklingen',
  formel: 'ρ·e^(−k_ρΔt),   dθ/dt = −k_N·θ − c_S·(T⁴ − T_umg⁴),   u·e^(−k_uΔt)',
  quelle: 'Newtonsches Abkühlungsgesetz · Stefan-Boltzmann-Gesetz · Niagara: Dissipation · Blender: Dissolve',
  wo: 'Skalar-Pass (ρ, θ) und Kräfte-Pass (u) · jede Zelle',
  erklaerung: 'Bestimmt die LEBENSDAUER: Wie lange Rauch steht, wie schnell Feuer zu Rauch wird (θ fällt unter die Glühgrenze), '
    + 'wie lange eine Explosion nachrollt.',
  regler: [
    ['kRho', 'k_ρ', 0, 2, 0.08, 'Rauch-Abklingrate [1/s] – klein = Rauch bleibt lange stehen', 0.005],
    ['kN', 'k_N', 0, 5, 0.4, 'Newton-Abkühlung [1/s] – Wärmeabgabe durch Vermischen', 0.01],
    ['cS', 'c_S', 0, 20, 0.8, 'Strahlungskühlung [K/s je (1000 K)⁴] – T⁴: weißglühend kühlt am schnellsten', 0.05],
    ['kU', 'k_u', 0, 2, 0.05, 'Geschwindigkeits-Dämpfung [1/s] – Zähigkeit der Bühne', 0.005],
  ],
};
