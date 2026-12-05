// Quellen: Musgrave, Texturing & Modeling (1994): fBm und Grat-Felder, Mischung zweier Felder durch ein drittes; Erosionsrinnen siehe erosion.js (eigene Umsetzung).
import { JDECL } from './jdecl.js';


// ---------------------------------------------------------------- Karten: Höhe, Feuchte, Gradient (Compute)
// a = Höhe (res1, res2, resMix, mixScale), b = (Typ H, Seed H, Typ F, Seed F), c = Feuchte, d = Erosion,
// e = Gebirge (Höhe, Gürtelfrequenz, Grat-Startfrequenz, fBm-Rest), f = (Modus, Erosions-Oktaven, Meeresspiegel, -)
import { KARTE_FELD } from './karte_feld.js';
import { KARTE_HAUPT } from './karte_haupt.js';

// Karten: Höhe, Feuchte, Gradient (Compute) = Parameter-Layout + Grundfelder + Einstieg.
export const GEN = JDECL + KARTE_FELD + KARTE_HAUPT;
