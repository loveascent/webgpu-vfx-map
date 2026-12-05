// Regler des Labors (Name, Schlüssel, von, bis, Schritt, Formel/Erklärung), unverändert aus Liquid/fluessigkeiten/wasserkugel/euler.html
export const PAR = [
 ['Milch-Schwere','buoy',0,.04,.001,'Auftrieb (Boussinesq): a = −β·c·ŷ. β = (ρ_Milch−ρ_Tee)/ρ·g. Höher → Milch sinkt schneller, mehr Rayleigh-Taylor-Beulen.'],
 ['Wirbel','eps',0,1,.01,'Wirbelverstärkung (Fedkiw 2001): f = ε·(N×ω), N = ∇|ω|/|∇|ω||. Höher → mehr kleine Wirbel, zu hoch → Rauschen.'],
 ['Strahl-Tempo','jV',.2,2,.05,'Einström-Geschwindigkeit v_j (Zellen/Schritt). Impuls ~ ρ·v_j²·A.'],
 ['Strahl-Breite','jR',.6,4,.1,'Strahlradius R_j in Zellen. Volumenstrom Q = π·R_j²·v_j.'],
 ['Teestärke','teaK',.1,3,.05,'Beer-Lambert: T = exp(−k·σ·s), s = Weg im Tee. Skaliert alle drei Farbkanäle.'],
 ['Tee Rot','teaR',0,1,.01,'Absorption σ_R des Tees (rot). Klein = Tee lässt Rot durch → bernstein.'],
 ['Tee Grün','teaG',.2,4,.05,'Absorption σ_G (grün). Bestimmt, wie orange/rot der Tee wirkt.'],
 ['Tee Blau','teaB',.5,8,.1,'Absorption σ_B (blau). Hoch → Blau verschwindet, warmer Ton.'],
 ['Milch-Dichte','milkK',.2,3,.05,'Streukoeffizient σ_s der Milch: dünne Milch durchscheinend, dicke deckend.'],
 ['Milch R','mr',.5,1,.01,'Albedo der Milch (Rotanteil). Weißgrad der Wolken.'],
 ['Milch G','mg',.5,1,.01,'Albedo Grün.'],['Milch B','mb',.4,1,.01,'Albedo Blau – kleiner = cremig-gelber.'],
 ['Sonne','sunI',.2,5,.05,'Direktes Licht E_sun. Milchwolken: L = σ_s·albedo·(E·T_Licht·Φ + E_amb).'],
 ['Umgebung','ambK',0,3,.05,'Himmels-/Raumlicht E_amb (Mehrfachstreuung in dicker Milch).'],
 ['Belichtung','expo',.3,3,.05,'Kamera-Belichtung vor ACES-Tonemapping.'],
 ['Raymarch-Schritt','step',.2,1.2,.02,'Schrittweite Δs (Zellen) beim Volumen-Rendern. Kleiner = schärfer, langsamer.'],
 ['Druck-Iterationen','jac',8,80,1,'Jacobi-Schritte für ∇²p = ∇·v. Mehr = inkompressibler, langsamer.'],
];
