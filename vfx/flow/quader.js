// Abgerundeter Quader als Teilchenkörper (eigener Code): ein Würfelmantel mit ungleichmäßig verteilten Gitterpunkten p ∈ [−1,1]³. Die Rundung macht der
// Vertex-Shader aus der Halbkante: innen = clamp(p·halb, −(halb − r), halb − r), Normale = normalisiert(p·halb − innen), Ort = innen + Normale·r.
// Die Gitterpunkte liegen dort dichter, wo die Rundung beginnt (|p| = 1 − r/halb), damit wenige Dreiecke genügen.
const XY = [-1, -0.88, -0.65, 0, 0.65, 0.88, 1];
const Z = [-1, -0.96, -0.92, 0, 0.92, 0.96, 1];

export function baueQuader() {
  const achsen = [XY, XY, Z], daten = [], index = [];
  for (let a = 0; a < 3; a++) for (const seite of [-1, 1]) {
    const b = (a + 1) % 3, c = (a + 2) % 3, nb = achsen[b].length, nc = achsen[c].length, start = daten.length / 3;
    for (let i = 0; i < nb; i++) for (let j = 0; j < nc; j++) { const p = [0, 0, 0]; p[a] = seite; p[b] = achsen[b][i]; p[c] = achsen[c][j]; daten.push(...p); }
    for (let i = 0; i < nb - 1; i++) for (let j = 0; j < nc - 1; j++) {
      const v = [i * nc + j, (i + 1) * nc + j, (i + 1) * nc + j + 1, i * nc + j + 1].map((x) => start + x);
      // Umlaufsinn so, dass die Dreiecke von außen gegen den Uhrzeigersinn laufen: Kreuzprodukt der ersten Kante gegen die Seitennormale prüfen
      const P = (k) => daten.slice(v[k] * 3, v[k] * 3 + 3), e1 = P(1).map((x, k) => x - P(0)[k]), e2 = P(2).map((x, k) => x - P(0)[k]);
      const kz = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      const richtig = kz[a] * seite > 0;
      const tri = richtig ? [[v[0], v[1], v[2]], [v[0], v[2], v[3]]] : [[v[0], v[2], v[1]], [v[0], v[3], v[2]]];
      for (const t of tri) index.push(...t);
    }
  }
  return { daten: new Float32Array(daten), index: new Uint16Array(index) };
}
