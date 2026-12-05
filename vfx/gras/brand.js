// Brandgitter des Grases (CPU, 24 × 12 Zellen auf der Kugel): Erhitzen → Entzünden → Ausbreiten → verkohlen; Wasser löscht.
// Ein kleines Zustandsmodell (zellulärer Automat), 288 Zellen je Bild; kein Gasmodell.
export const BRAND_NX = 24, BRAND_NY = 12;
const N = BRAND_NX * BRAND_NY;
const RICHTUNG = Array.from({ length: N }, (_, i) => {
  const th = ((Math.floor(i / BRAND_NX) + 0.5) / BRAND_NY) * Math.PI, ph = (((i % BRAND_NX) + 0.5) / BRAND_NX - 0.5) * 2 * Math.PI;
  return [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)];
});
const NACHBARN = Array.from({ length: N }, (_, i) => {
  const x = i % BRAND_NX, y = Math.floor(i / BRAND_NX), l = [y * BRAND_NX + ((x + 1) % BRAND_NX), y * BRAND_NX + ((x + BRAND_NX - 1) % BRAND_NX)];
  if (y > 0) l.push(i - BRAND_NX); else l.push((x + BRAND_NX / 2) % BRAND_NX);
  if (y < BRAND_NY - 1) l.push(i + BRAND_NX); else l.push(y * BRAND_NX + ((x + BRAND_NX / 2) % BRAND_NX));
  return l;
});

export class Brand {
  constructor() { this.neu(); }
  neu() {
    this.hitze = new Float32Array(N); this.brennstoff = new Float32Array(N).fill(1); this.brennt = new Uint8Array(N); this.nass = new Float32Array(N);
    this.bild = new Float32Array(N * 2);
  }
  zuende(zelle = 2 * BRAND_NX + 5) { for (const i of [zelle, ...NACHBARN[zelle]]) if (this.brennstoff[i] > 0) { this.brennt[i] = 1; this.nass[i] = 0; } }

  /** welt(d) = Weltlage der Zelle; R = Kugelradius; abstand = Abstandsfunktion des Reizbusses */
  schritt(dt, reize, welt, S, R, abstand) {
    const zelle = (Math.PI * R) / BRAND_NY;
    const wirksam = reize.filter((z) => !z.fest && (z.nass || z.T >= S.zuend));
    if (wirksam.length) for (let i = 0; i < N; i++) {
      const p = welt(RICHTUNG[i]);
      for (const z of wirksam) {
        if (abstand(p, z) > zelle) continue;
        if (z.nass) { this.brennt[i] = 0; this.hitze[i] = 0; this.nass[i] = 4; }
        else if (this.nass[i] <= 0) this.hitze[i] += dt * (1 + (z.T - S.zuend) / 600) * 1.5;
      }
    }
    const springt = [];
    for (let i = 0; i < N; i++) {
      this.nass[i] = Math.max(0, this.nass[i] - dt);
      if (!this.brennt[i]) {
        this.hitze[i] = Math.max(0, this.hitze[i] - dt * 0.25);
        if (this.hitze[i] >= 1 && this.brennstoff[i] > 0 && this.nass[i] <= 0) this.brennt[i] = 1;
      } else {
        this.brennstoff[i] -= dt / S.brenndauer;
        for (const j of NACHBARN[i]) if (!this.brennt[j] && this.nass[j] <= 0 && this.brennstoff[j] > 0) springt.push(j);
        if (this.brennstoff[i] <= 0) { this.brennstoff[i] = 0; this.brennt[i] = 0; this.hitze[i] = 0; }
      }
    }
    for (const j of springt) this.hitze[j] += dt * 0.55 * S.ausbreitung * (0.6 + 0.8 * Math.random());
    for (let i = 0; i < N; i++) {
      const ziel = this.brennt[i] ? Math.min(1, this.brennstoff[i] * 3) : 0;
      this.bild[i * 2] += (ziel - this.bild[i * 2]) * Math.min(1, dt * 4);
      this.bild[i * 2 + 1] = 1 - this.brennstoff[i];
    }
  }

  /** bis zu 3 Brandherde (nach Längen-Dritteln gebündelt): { d: Richtung, zellen } */
  herde() {
    const s = [0, 1, 2].map(() => ({ d: [0, 0, 0], zellen: 0 }));
    for (let i = 0; i < N; i++) if (this.brennt[i]) {
      const h = s[Math.floor((i % BRAND_NX) / (BRAND_NX / 3))];
      for (let k = 0; k < 3; k++) h.d[k] += RICHTUNG[i][k];
      h.zellen++;
    }
    return s.filter((h) => h.zellen).map((h) => { const l = Math.hypot(...h.d) || 1; return { d: h.d.map((x) => x / l), zellen: h.zellen }; });
  }
  zahlen() {
    let brennt = 0, kohle = 0;
    for (let i = 0; i < N; i++) { brennt += this.brennt[i]; kohle += 1 - this.brennstoff[i]; }
    return { brennt, kohle: Math.round((100 * kohle) / N) };
  }
}
