export default {
  id: 'tonemap',
  titel: 'Bildausgabe (HDR → Schirm)',
  formel: "L' = L·2^EV  + b·Σ G∗max(L'−L_s,0);  Filmkurve der Karte: y = x(1+x/w²)/(1+x)",
  quelle: 'Reinhard, Stark, Shirley, Ferwerda 2002 (erweiterte Reinhard-Kurve, macht die Karte) · Jimenez 2014, „Next Generation Post Processing in Call of Duty“ (Bloom)',
  wo: 'Nachbearbeitungs-Pass · jedes Pixel',
  erklaerung: 'Der dritte Grund für die Optik: Werte über 1 werden von der Filmkurve der Karte nicht abgeschnitten, sondern bleichen zu Weiß. '
    + 'Ohne das sähe jedes Feuer wie flache orange Pappe aus.',
  regler: [
    ['ev', 'EV', -6, 6, 0, 'Belichtung in Blendenstufen – +1 = doppelt so hell', 0.1],
    ['bloom', 'b', 0, 2, 0.35, 'Bloom-Stärke – Leuchtsaum um helle Stellen', 0.01],
    ['schwelle', 'L_s', 0, 4, 1, 'Bloom-Schwelle – ab welcher Helligkeit es überstrahlt', 0.05],
    ['aufl', 'Auflösung', 0.3, 1, 0.75, 'Rechenauflösung des Bildes (Anteil der Fenstergröße)', 0.05],
  ],
};
