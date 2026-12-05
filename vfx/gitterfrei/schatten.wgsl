// schatten.wgsl – Beleuchtung der Flüssigkeitsoberfläche je Bildpunkt, gitterfrei: optische Tiefe als Summe analytischer Gauß-Linienintegrale (FE01 §5.1),
// Oberfläche undurchsichtig, matt (Lambert), Eigenleuchten nach Planck mit der Temperatur der Oberfläche (NG02 Gl. 22).
struct Li { n: vec4u, k: vec4f, pos: vec4f, vor: vec4f, re: vec4f, ho: vec4f, opt: vec4f, bo: vec4f, lut: vec4f, li: array<vec4f, 64>, lf: array<vec4f, 64> }
// n: Verdecker, Zeile von, Zeile bis, Lichter · k: σ_t·M je Verdecker, s, Versatz, Albedo · opt: Emissionsfaktor, -, -, - · bo: Bodenalbedo · lut: dT, n
@group(0) @binding(0) var<storage, read> L: Li;
@group(0) @binding(1) var<storage, read> V: array<vec4f>;
@group(0) @binding(2) var T: texture_2d<f32>;
@group(0) @binding(3) var A: texture_2d<f32>;
@group(0) @binding(4) var B: texture_2d<f32>;
@group(0) @binding(5) var<storage, read> LUT: array<vec4f>;
@group(0) @binding(6) var H: texture_storage_2d<rgba16float, write>;
@group(0) @binding(7) var<uniform> KA: vec4u;                 // Kachel: x, y
fn erf_(x: f32) -> f32 { let t = 1.0 / (1.0 + 0.47047 * abs(x)); let y = 1.0 - t * (0.3480242 + t * (-0.0958798 + t * 0.7478556)) * exp(-x * x); return select(-y, y, x >= 0.0); } // Abramowitz/Stegun 7.1.25
fn leucht(T_: f32) -> vec3f { let f = T_ / L.lut.x; let i = u32(clamp(f, 0.0, L.lut.y - 2.0)); return mix(LUT[i].xyz, LUT[i + 1u].xyz, clamp(f - f32(i), 0.0, 1.0)); }
@compute @workgroup_size(8, 8) fn licht(@builtin(global_invocation_id) id: vec3u) {
  let gr = textureDimensions(T); let px = id.xy + KA.xy; if (px.x >= gr.x || px.y >= gr.y) { return; }
  let q = vec2f((f32(px.x) + 0.5) / f32(gr.x) * 2.0 - 1.0, 1.0 - (f32(px.y) + 0.5) / f32(gr.y) * 2.0);
  let d = normalize(L.vor.xyz + q.x * L.re.xyz * L.vor.w * L.re.w + q.y * L.ho.xyz * L.vor.w);
  // feste Körper analytisch (Kugelverfolgung entlang der Abstandsformeln aus fest.wgsl)
  var tf = -1.0; var nf = vec3f(0, 1, 0); var ts = 0.5; var albf = vec3f(0.0);
  if (FEST > 0.5) {
    for (var i = 0; i < 160; i++) {
      let xx = L.pos.xyz + d * ts; if (xx.y < -0.1 || ts > length(L.pos.xyz) + 400.0) { break; }
      var n1 = vec3f(0.0); var n2 = vec3f(0.0); var n3 = vec3f(0.0);
      let a = keil(xx, &n1); let b = ring(xx, &n2); let cc = rumpf(xx, &n3); let m = min(a, min(b, cc));
      if (m < 0.02) { tf = ts; if (m == a) { nf = n1; albf = vec3f(0.12); } else if (m == b) { nf = n2; albf = vec3f(0.22, 0.2, 0.18); } else { nf = n3; albf = vec3f(0.5); } break; }
      ts += max(m * 0.7, 0.02);
    }
  }
  let c = textureLoad(T, px, 0); var x: vec3f; var n = vec3f(0, 1, 0); var alb = vec3f(0.0); var em = vec3f(0.0);
  if (tf > 0.0 && (c.y < 0.5 || tf < c.x)) { x = L.pos.xyz + d * tf; n = nf; alb = albf; }
  else if (c.y > 0.5) {
    let a = textureLoad(A, px, 0); let b = textureLoad(B, px, 0);
    x = L.pos.xyz + d * c.x; n = -b.xyz / max(length(b.xyz), 1e-6); if (dot(n, d) > 0.0) { n = normalize(n - 1.02 * dot(n, d) * d); }
    alb = vec3f(L.k.w); em = (1.0 - L.k.w) * L.opt.x * leucht(a.z / max(a.x, 1e-4) * 1000.0 + 290.0);
  } else { textureStore(H, px, vec4f(0.0)); return; }          // eingebettet: Boden und Himmel gehören der Karte (Deckung 0)
  let xs = x + n * L.k.z; let nl = L.n.w;
  var Lo = em;
  for (var l = 0u; l < nl; l++) {
    var D = L.li[l].xyz; var len = 1e6; var E = L.lf[l].xyz;
    if (L.li[l].w > 0.5) { let v = L.li[l].xyz - xs; len = length(v); D = v / max(len, 1e-3); E = E / (len * len + L.lf[l].w * L.lf[l].w); }
    var nd = dot(n, D); if (c.y > 0.5) { nd = (nd + L.opt.y) / (1.0 + L.opt.y); } if (nd <= 0.0) { continue; }   // Streulicht in der Haut: Licht läuft um die Kante (Unterflächenstreuung, opt.y = mittlere Streulänge / Krümmungsradius)
    var tau = 0.0;
    // Hüll-Ellipsoid der Flüssigkeit: Lichtstrahlen, die es verfehlen, brauchen keine Summe
    let ry = L.opt.w; let sk = vec3f(1.0, L.opt.z / ry, 1.0); let oe = (xs - vec3f(0.0, ry, 0.0)) * sk; let de = D * sk; let aa = dot(de, de); let bb = dot(oe, de); let cc2 = dot(oe, oe) - L.opt.z * L.opt.z; let di = bb * bb - aa * cc2;
    if (cc2 > 0.0 && (di < 0.0 || bb > 0.0)) { Lo += alb * 0.3183098862 * E * nd; continue; }
    for (var j = 0u; j < L.n.x; j++) {
      let v = V[j]; let dd = v.xyz - xs; let p = dot(dd, D); let q2 = dot(dd, dd) - p * p; let s2 = v.w * v.w;
      if (q2 < 9.0 * s2 && p > -2.0 * v.w && p < len + 2.0 * v.w) {
        let is = 1.0 / v.w; tau += L.k.x * 0.1591549431 * is * is * exp(-0.5 * q2 * is * is) * 0.5 * (erf_((len - p) * is * 0.70710678) + erf_(p * is * 0.70710678));
        if (tau > 12.0) { break; }
      }
    }
    Lo += alb * 0.3183098862 * E * nd * exp(-tau);
  }
  textureStore(H, px, vec4f(Lo, 1));
}
