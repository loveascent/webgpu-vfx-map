export default {
  id: 'verbrennung',
  titel: 'Verbrennung',
  formel: 'T > T_z:  b = F·(1 − e^(−rΔt)),  F −= b,  θ += H·b,  ρ += s·b,  ∇·u = E·b/Δt',
  quelle: 'Nguyen, Fedkiw, Jensen 2002, „Physically Based Modeling and Animation of Fire“ (vereinfacht) · Blender: Flame Ignition/Max Temp/Smoke',
  wo: 'Skalar-Pass (F, θ, ρ) + Druck-Pass (Ausdehnung) · jede Zelle',
  erklaerung: 'Die Kettenreaktion: Wärme zündet Brennstoff, der wieder Wärme macht. E ist der Explosions-Knopf: '
    + 'Gas dehnt sich beim Verbrennen aus und drückt alles weg (Feuerball, Pilzwolke, Mündungsblitz).',
  regler: [
    ['tZuend', 'T_z', 300, 1500, 600, 'Zündtemperatur [K] – darunter bleibt Brennstoff liegen', 1],
    ['r', 'r', 0, 20, 6, 'Brenngeschwindigkeit [1/s] – hoch = Verpuffung, niedrig = langsames Lodern', 0.1],
    ['h', 'H', 0, 4000, 2500, 'Heizwert [K je Brennstoff-Einheit] – adiabate Flammentemperatur θ_ad ≈ H·F', 10],
    ['s', 's', 0, 3, 0.6, 'Rußausbeute – wie viel Rauch pro verbranntem Brennstoff', 0.01],
    ['e', 'E', 0, 4, 1, 'Ausdehnung – Volumenzunahme je Brennrate (0 = kein Puff, 3 = Explosion)', 0.01],
  ],
};
