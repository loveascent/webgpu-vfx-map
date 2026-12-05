export default {
  id: 'volumen',
  titel: 'Volumen-Licht',
  formel: 'T_r = e^(−∫σ_t ds),  p(γ) = (1−g²)/(4π(1+g²−2g·cosγ)^1,5),  L += T_r·S·(1−e^(−σ_tΔs))/σ_t',
  quelle: 'Beer-Lambert · Henyey & Greenstein 1941 · Hillaire 2015, „Physically Based and Unified Volumetric Rendering“ (Frostbite) · Blender: Principled Volume (Density, Anisotropy)',
  wo: 'Schatten-Pass (T_Sonne je Zelle) + Bild-Pass (Strahlmarsch je Pixel)',
  erklaerung: 'Der zweite große Grund für die Optik: Selbstschatten. Dicker Rauch ist innen dunkel, sonnenseitig hell, '
    + 'und vom Feuer orange angestrahlt. Mit a ≈ 0,95 und g ≈ 0,5 wird aus Ruß eine Wolke – gleiche Formel.',
  regler: [
    ['sigma', 'σ_ρ', 0, 80, 18, 'Auslöschung [1/m je Dichte] – wie undurchsichtig Rauch ist', 0.5],
    ['albedo', 'a', 0, 1, 0.5, 'Streualbedo – 0,2 Ruß, 0,5 Asche/Staub, 0,95 Wasserwolke', 0.01],
    ['g', 'g', -0.9, 0.9, 0.35, 'Anisotropie – >0 Vorwärtsstreuung (Silberrand im Gegenlicht)', 0.01],
    ['feuerLicht', 'E_F', 0, 5, 0.35, 'Feuer beleuchtet Rauch und Umgebung (Punktlicht am Hitzezentrum)', 0.01],
    ['himmel', 'E_H', 0, 2, 0.35, 'Himmelslicht (Umgebung) auf Rauch', 0.01],
    ['schritte', 'Schritte', 32, 256, 128, 'Strahlmarsch-Schritte je Pixel (Qualität ↔ Tempo)', 1],
    ['schatten', 'Schatten', 8, 64, 24, 'Schritte zur Sonne je Zelle (Selbstschatten)', 1],
  ],
};
