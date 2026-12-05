export default {
  id: 'advektion',
  titel: 'Advektion (Transport)',
  formel: 'q(x, t+Δt) = q( x − Δt·u(x_m), t ),   x_m = x − ½Δt·u(x)',
  quelle: 'Stam 1999, „Stable Fluids“, SIGGRAPH – Abschn. 2.2 (Semi-Lagrange)',
  wo: 'Skalar-Pass und Geschwindigkeits-Pass · jede Zelle · trägt ρ, θ, Brennstoff und u selbst mit',
  erklaerung: 'Der Term (u·∇)q steckt in JEDER Strömungsgleichung: Rauch, Wolken, Asche, Planetenatmosphäre. '
    + 'Er ist der Grund, warum Strukturen gestreckt, gefaltet und eingerollt werden.',
  regler: [
    ['ordnung', 'Ordnung', 1, 2, 2, '1 = Euler-Rückschritt (weicher), 2 = Mittelpunkt-Verfahren (schärfere Kurven, kaum teurer)', 1],
  ],
};
