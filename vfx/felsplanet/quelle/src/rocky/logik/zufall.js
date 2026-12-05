// Zufall und Planet-Parameter aus dem Seed (Seed als Text). Reine Funktionen, kein Zustand.

// ------------------------------------------------------------------ Zufall (eigene Fassung)
// Zeichenkette -> 32 Bit: FNV-1a (Fowler, Noll, Vo; Versatz und Primzahl aus der Verfahrensbeschreibung).
export function textHash(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}
// Ganzzahl-Streufunktion, Spiegel von streu_u32 in shader/common.js (Versatz, dreimal multiplizieren, obere Bits nach unten falten)
export function streu32(v) {
  let h = Math.imul((v + 0x2f8d5b17) >>> 0, 0x7d2b9a4f);
  h = Math.imul(h ^ (h >>> 15), 0x4e91c6a3);
  h = Math.imul(h ^ (h >>> 13), 0xb36a8f2d);
  return (h ^ (h >>> 16)) >>> 0;
}
export const streu01 = (v) => (streu32(v) >>> 8) / 16777216;
// Zählerbasierter Zufallsstrom: n-te Zahl = streu32(Seed + n·Weyl-Schritt), gleich nach Seed, in [0, 1)
export function rng(seed) {
  const s = streu32(textHash(String(seed)));
  let n = 0;
  return () => streu01((s + Math.imul(++n, 0x9e3779b9)) >>> 0);
}
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
// Planet-Parameter aus dem Seed. Aus dem Seed gewürfelt; nur der Meeresspiegel ist von außen einstellbar.
export function planetParams(seed) {
  const R = rng(seed + '|planet');
  const rr = (a, b) => a + (b - a) * R();
  const field = () => ({ res1: rr(0.35, 1.2), res2: rr(0.2, 1.0), resMix: rr(0.3, 1.1), mixScale: rr(0.5, 1.0), type: Math.floor(rr(0, 4)) });
  return {
    noiseSeed: rr(0, 400),
    h: field(),
    m: field(),
    water: rr(0.3, 0.72),        // Wasseranteil
    cloudSeed: rr(0, 400),
    cloudCover: rr(0.16, 0.36),
    nebSeed: rr(0, 400),
    nebHue: R(), nebHue2: R(), nebSat: rr(0.45, 0.9), nebBright: rr(0.5, 1.2),
    moistM: rr(0.8, 1.2),
    mountains: rr(0.18, 0.34),
    beltFreq: rr(1.1, 1.9),
  };
}
