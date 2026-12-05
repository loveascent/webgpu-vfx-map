// VOLUMEN-LICHT – wie Rauch/Feuer im Bild erscheinen (Strahlungstransport, nur Einfachstreuung)
//   Beer-Lambert:      T_r(s) = e^(−∫ σ_t ds),      σ_t = σ_ρ · ρ           (Ruß löscht Licht aus)
//   Henyey-Greenstein: p(γ) = (1 − g²) / (4π·(1 + g² − 2g·cos γ)^(3/2))    (g > 0 Vorwärtsstreuung: Gegenlicht leuchtet)
//   Quelle je Länge:   S = σ_s·[ p(γ)·E_Sonne·T_Sonne(x) + E_Feuer(x) + E_Himmel ] + L_e(T)   mit σ_s = a·σ_t
//   Schritt Δs (Hillaire 2015, energieerhaltend):
//       L  += T_r · S · (1 − e^(−σ_t·Δs)) / σ_t
//       T_r *= e^(−σ_t·Δs)

fn henyeyGreenstein(cosG: f32, g: f32) -> f32 {
  let g2 = g * g;
  return (1.0 - g2) / (12.566371 * pow(max(1.0 + g2 - 2.0 * g * cosG, 1e-4), 1.5));
}

// Anteil (1 − e^(−σΔs))/σ, stetig bei σ → 0 (dann = Δs)
fn schrittGewicht(sigma: f32, ds: f32) -> f32 {
  if (sigma < 1e-4) { return ds; }
  return (1.0 - exp(-sigma * ds)) / sigma;
}
