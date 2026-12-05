// Feuerstrahl: Funken als Ballistik. Am Aufprallpunkt werden glühende Teilchen ausgeworfen:
//   Anfangsgeschwindigkeit  v0 = u_s · (a·n·(0.5 + ξ) + b·ζ_tangential + c·r),  r = am Körper gespiegelte Strahlrichtung
//   Bewegung                dv/dt = g + k_w (u_gas − v),  Stoß am Boden und an Körpern mit Dämpfung
//   Lebensdauer             0,5 … 2,3 s; die Temperatur sinkt mit der Restlebenszeit (Farbe: Planck, im Zeichner)
// Zufall: eigene Ganzzahl-Streufunktion (lib/kern/streu.wgsl), je Funke und Zeitschritt neu.
#include "../../lib/kern/raum.wgsl"
#include "../../lib/kern/streu.wgsl"
#include "feuerstrahl_gemeinsam.wgsl"

const ANZAHL = 1000u;
@group(0) @binding(1) var<uniform> V: Volumen;
@group(0) @binding(2) var<storage, read_write> pos: array<vec4f>;     // xyz, w = Restlebenszeit
@group(0) @binding(3) var<storage, read_write> vel: array<vec4f>;     // xyz, w = Größenfaktor
@group(0) @binding(4) var gasvel: texture_3d<f32>;
@group(0) @binding(5) var lin: sampler;

fn zufall(i: u32, tick: u32, k: u32) -> f32 { return streu_01(streu_u32(i + streu_u32(tick * 0x9e3779b1u + k * 0x85ebca6bu))); }

@compute @workgroup_size(64)
fn funken(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= ANZAHL) { return; }
  var P = pos[i];
  var v4 = vel[i];
  P.w -= W.dt;
  if (P.y < -5.0 && P.w > 0.0) { pos[i] = P; return; }          // geparkt, wartet auf seine Zeit
  if (P.w <= 0.0) {
    let tick = u32(W.zeit * 60.0);
    let r = vec3f(zufall(i, tick, 1u), zufall(i, tick, 2u), zufall(i, tick, 3u)) * 2.0 - 1.0;
    let n = W.treffN;
    let tang = r - n * dot(r, n);
    let spiegel = W.richtung - 2.0 * n * dot(W.richtung, n);
    P = vec4f(W.treff - n * 0.2 + tang * W.streuung, 0.5 + 1.8 * zufall(i, tick, 4u));
    let v = W.tempo * (0.14 * n * (0.5 + zufall(i, tick, 5u)) + 0.12 * tang + 0.08 * spiegel + 0.06 * r);
    v4 = vec4f(v, zufall(i, tick, 6u));
    if (W.an < 0.5 || W.treff.y < -40.0 || f32(i) / f32(ANZAHL) >= W.funken) { P.y = -10.0; }
  } else {
    let u = textureSampleLevel(gasvel, lin, welt_zu_zelle(V, P.xyz) / vec3f(V.n.xyz), 0.0).xyz * V.mitte.w;
    var v = v4.xyz + (vec3f(0.0, -7.0, 0.0) + (u - v4.xyz) * 1.6) * W.dt;
    P = vec4f(P.xyz + v * W.dt, P.w);
    if (P.y < 0.04) { P.y = 0.04; v.y = abs(v.y) * 0.35; }
    if (P.z < V.mitte.z - V.az.w + 0.1) { v.z = abs(v.z) * 0.3; }
    let nr = naechster_koerper(P.xyz);
    if (nr.w < 0.0) {
      P = vec4f(P.xyz - nr.xyz * nr.w, P.w);
      v -= nr.xyz * min(dot(v, nr.xyz), 0.0) * 1.5;
    }
    v4 = vec4f(v, v4.w);
  }
  pos[i] = P;
  vel[i] = v4;
}
