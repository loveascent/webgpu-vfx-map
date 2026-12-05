// CPU-Zwilling von hindernis.wgsl (gleiche Formeln) – damit der Laser weiß, wo er auftrifft.
// geo = { boden: [y0, an], kugel: [cx, cy, cz, r], kegel: [fx, fy, fz, H] }

function sdfKegel(x, k) {
  const H = k[3]; if (H <= 0) return 1e9;
  const rF = 1.7 * H, rK = 0.16 * rF, t = 0.22 * H;
  const rho = Math.hypot(x[0] - k[0], x[2] - k[2]);
  const rand = H * (1 - rK / rF);
  let h = Math.max(H * (1 - rho / rF), 0);
  if (rho < rK) h = rand - t * (1 - (rho / rK) ** 2);
  return 0.8 * (x[1] - k[1] - h);
}

export function sdfSzene(x, geo) {
  let d = 1e9;
  if (geo.boden[1] > 0.5) d = x[1] - geo.boden[0];
  const k = geo.kugel;
  if (k[3] > 0) d = Math.min(d, Math.hypot(x[0] - k[0], x[1] - k[1], x[2] - k[2]) - k[3]);
  return Math.min(d, sdfKegel(x, geo.kegel));
}

export function sdfNormale(x, geo) {
  const e = 1e-3, f = (dx, dy, dz) => sdfSzene([x[0] + dx, x[1] + dy, x[2] + dz], geo);
  const n = [f(e, 0, 0) - f(-e, 0, 0), f(0, e, 0) - f(0, -e, 0), f(0, 0, e) - f(0, 0, -e)];
  const l = Math.hypot(...n) || 1;
  return n.map(v => v / l);
}

/** Kugelverfolgung (Sphere Tracing): t ← t + d(A + t·r̂), bis d < ε. Gibt Treffpunkt + Normale oder null. */
export function strahlTreffer(A, r, geo, tMax = 60) {
  let t = 0;
  for (let i = 0; i < 256 && t < tMax; i++) {
    const p = [A[0] + t * r[0], A[1] + t * r[1], A[2] + t * r[2]];
    const d = sdfSzene(p, geo);
    if (d < 1e-3) return { p, n: sdfNormale(p, geo), t };
    t += d;
  }
  return null;
}
