export default {
  id: 'druck',
  titel: 'Druck-Projektion',
  formel: 'd = ∇·u* − E·ẇ,   ∇²p = d  (Jacobi: p = (Σ₆p − h²d)/6),   u = u* − ∇p',
  quelle: 'Chorin 1968 · Stam 1999, Abschn. 2.3 · Harris 2004, GPU Gems Kap. 38 · Niagara: Pressure Solve Iterations, Pressure Relaxation',
  wo: 'Divergenz-Pass → n × Jacobi-Pass → Projektions-Pass · ganzes Gitter',
  erklaerung: 'Erzwingt „Gas wird nicht zusammengedrückt“. Daraus entstehen Ausweichen, Rollen, Pilzköpfe und Wirbelringe. '
    + 'Mehr Iterationen = steifer, echter; weniger = weicher und billiger.',
  regler: [
    ['iter', 'n', 4, 120, 40, 'Jacobi-Iterationen je Schritt (Rechenaufwand ∝ n)', 1],
    ['omega', 'ω', 0.5, 1, 1, 'Relaxation – 1 = reines Jacobi; kleiner dämpft Schwingen', 0.01],
  ],
};
