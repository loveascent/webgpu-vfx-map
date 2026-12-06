# Zielbild Laser: Niagara „Heat Laser“ (RedefineFX)

Vorlage: [Niagara Fluids 5.8 Heat Laser](https://www.youtube.com/watch?v=FPGCS8xxiV4) (13-s-Teaser; die Anleitung dazu ist im
RedefineFX-Kurs, nicht frei lesbar). Gelesen wurden die Bilder des Teasers, keine Anleitung. Diese Liste ist das feste Ziel:
**sie wird abgehakt, nicht umgeworfen.** Wer etwas ändert, misst vorher und nachher mit `werkzeug/`-Skripten bzw. denselben Nahaufnahmen.

| # | Merkmal im Vorbild | Stand |
|---|---|---|
| 1 | Strahl: dick, weißgelber Kern, oranger Saum, weiter Hof (Bloom) | erledigt (`core/bildkette.js` STRAHLBILD, `vfx/laser`) |
| 2 | Glühende Schmelzspur hinter dem Strahl, kühlt über Rot nach Schwarz | teilweise: Schnittfläche glüht (Planck), Spur noch zu kurz und zu schwach |
| 3 | Einschlag: helle, wabernde Flammen | erledigt als Teilchenflammen (`lib/teilchen`), noch keine Flüssigkeitssimulation |
| 4 | Viele helle Funken | erledigt (520/s bei Stärke 1) |
| 5 | Hell sandfarbener Staub, lichtdurchflutet | erledigt (Staubfarbe, Menge ×3) |
| 6 | Glühender Krater, Brocken fliegen und rollen | offen |
| 7 | Hitzeflimmern | offen |

Maßstab: Welteinheit ist 1 Meter. Planeten, Pilzwolke, Vulkansäule, Raketenstrahl sind Modelle (Katalog: „Modell“); die Maßlatte
(Welt & Grafik) zeigt 1,8 m neben dem gewählten Effekt.
