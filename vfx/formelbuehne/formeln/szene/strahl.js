export default {
  id: 'strahl',
  titel: 'Strahl (Laser / Todesstern)',
  formel: 'I(r) = I₀·e^(−2r²/w²),   (θ̇, ρ̇, Ḟ) = (P_θ, S_ρ, S_F)·e^(−|x−H|²/r_h²),   ∫I ds = I₀·w·√(π/2)/|sin φ|·e^(−2d²/w²)',
  quelle: 'Gaußstrahl TEM₀₀ (Siegman, „Lasers“, Kap. 17) · Energiebilanz P = ρ·c_p·V·θ̇',
  wo: 'Skalar-Pass (Wärme, Ruß) + Kräfte-Pass (Dampfstrahl) + Bild-Pass (Leuchten)',
  erklaerung: 'Der Strahl ist nur eine WÄRMEQUELLE an einem Punkt – den Rest (Feuer, Rauch, Aufsteigen) macht der Gas-Löser. '
    + 'Todesstern = gleicher Baustein, andere Farbe, mehr Leistung, Ziel ein Mond im Vakuum.',
  regler: [
    ['p', 'P_θ', 0, 40000, 20000, 'Heizrate [K/s] im Zentrum – Leistung des Strahls', 50],
    ['rh', 'r_h', 0.02, 0.6, 0.12, 'Wärmeradius [m] am Treffpunkt – Brennfleckgröße', 0.005],
    ['sRho', 'S_ρ', 0, 20, 6, 'Rußrate [1/s] – wie viel verdampftes Material als Rauch aufsteigt', 0.1],
    ['sF', 'S_F', 0, 60, 30, 'Dampf als Brennstoff [1/s] – brennt in der Säule nach (Flammenlänge)', 0.1],
    ['vd', 'v_d', 0, 60, 10, 'Dampfstrahl [m/s²] entlang der Flächennormalen n̂', 0.5],
    ['w', 'w', 0.005, 0.3, 0.035, 'Strahltaille [m] – Dicke des sichtbaren Kerns', 0.001],
    ['i0', 'I₀', 0, 400, 60, 'Leuchtdichte des Strahls (HDR, >1 blüht über)', 1],
    ['halo', 'Halo', 0, 1, 0.25, 'Streulicht-Saum: zweite Gaußkurve mit 6·w', 0.01],
  ],
};
