// Quellen: Planck-Gesetz B(λ,T) = 2hc²/λ⁵ · 1/(e^(hc/λkT) − 1) an drei Wellenlängen (R 610 nm, G 550 nm, B 465 nm) statt der vollen Spektralfaltung;
// Lavakruste als Platten aus den Nullstellen von Gradientenrauschen (Risse), Abkühlung vom Riss weg; Temperaturen 1000–1550 K für basaltische Schmelze (Literaturwerte um 1400–1500 K).
// Baustein Vorlagen: Lava-Planet. Wird für Gestein, Eis und Mond nicht gebraucht (U.Br.y = 2 schaltet ihn ein).
export const VORLAGE = /* wgsl */`
struct LavaOut { alb: vec3f, glut: vec3f }
// relative Strahldichte der Schmelze bei T (Kelvin), 1 = grüner Kanal bei 1500 K
fn planckRGB(T: f32) -> vec3f {
  let l = vec3f(610e-9, 550e-9, 465e-9);
  let c1 = 1.191042972e-16;
  let c2 = 1.438776877e-2;
  let l5 = l * l * l * l * l;
  let b = c1 / (l5 * (exp(min(c2 / (l * T), vec3f(80.0))) - 1.0));
  let bRef = c1 / (l5.y * (exp(c2 / (l.y * 1500.0)) - 1.0));
  return b / bRef;
}
fn vorlageLava(d: vec3f, tm: f32, pix: f32) -> LavaOut {
  let fluss = vec3f(tm * 0.004, 0.0, tm * 0.003);
  let f2 = smoothstep(2.0, 5.0, 1.0 / (23.0 * pix));
  let f3 = smoothstep(2.0, 5.0, 1.0 / (71.0 * pix));
  let n1 = rausch(d * 7.0 + fluss);
  let n2 = rausch(d * 23.0 - fluss * 2.0 + 5.0);
  let n3 = rausch(d * 71.0 + 9.0);
  let riss1 = 1.0 - smoothstep(0.0, 0.07, abs(n1));
  let riss2 = (1.0 - smoothstep(0.0, 0.1, abs(n2))) * f2 * 0.75;
  let riss = max(riss1, riss2);
  let T = 1000.0 + 550.0 * pow(riss, 1.5);
  let kruste = vec3f(0.036, 0.031, 0.030) * (0.75 + 0.5 * mix(0.0, n3, f3));
  return LavaOut(kruste, planckRGB(T) * 4.0 * smoothstep(0.02, 0.2, riss));
}
`;
