// BILDAUSGABE – aus Strahldichte wird ein HDR-Wert für die Karte (die Filmkurve selbst macht die Karte: erweiterte Reinhard-Kurve, Reinhard u. a. 2002)
//   Belichtung:   L' = L · 2^EV
//   Bloom:        L'' = L' + b · Σₖ wₖ · (Gₖ ∗ max(L' − L_s, 0))   (Überstrahlen heller Stellen, Linse/Auge), nur auf dem Effekt

fn belichte(c: vec3f) -> vec3f { return c * exp2(R.tonemap.ev); }
