export default {
  id: 'auftrieb',
  titel: 'Auftrieb (Boussinesq)',
  formel: 'f = ( β·θ − α·ρ ) · ê_oben',
  quelle: 'Fedkiw, Stam, Jensen 2001, „Visual Simulation of Smoke“ – Gl. 8 · Niagara: Temperature/Density Buoyancy · Blender: Buoyancy Heat/Density',
  wo: 'Kräfte-Pass · jede Zelle · beschleunigt u',
  erklaerung: 'Heißes Gas ist leichter und steigt, Ruß macht es schwerer. ê_oben ist auf der Erde „nach oben“, '
    + 'auf einem Planeten „vom Mittelpunkt weg“ – dieselbe Formel, nur eine andere Richtung.',
  regler: [
    ['beta', 'β', 0, 0.15, 0.033, 'Wärme-Auftrieb [m/(s²K)] – wie schnell heißes Gas steigt; 0,033 ≈ g/T_umg (Luft)', 0.001],
    ['alpha', 'α', 0, 20, 2, 'Rauchgewicht [m/s²] – schwerer Ruß sackt ab und rollt am Boden', 0.1],
  ],
};
