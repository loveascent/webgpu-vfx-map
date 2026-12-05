// kompakt.wgsl – Auswahl der sichtbaren Wirbelelemente für die Flüssigkeitsoberfläche auf der GPU (statt CPU-Auslese je Bild).
// Dieselbe Regel wie vorher in zeichneFl: Element zählt, wenn ΔT ≥ 1,2 und Ort endlich; Ausgabe Mk { x: vec4f(Ort, ΔT), m: vec4f(Alter, 0, V/Vm gedeckelt 40, 0) }.
// Anhängen per atomicAdd auf den Instanzzähler eines Indirect-Draw-Puffers [WebGPU-Spezifikation: GPURenderCommandsMixin.drawIndirect; WGSL atomicAdd].
// Reihenfolge der Ausgabe ist beliebig (atomicAdd); die Summenpässe addieren nur (Blend one/one), die Reihenfolge ist egal.
struct Pa { fix: u32, nE: u32, vm: f32, pad: f32 }
@group(0) @binding(0) var<storage, read> E: array<f32>;
@group(0) @binding(1) var<storage, read_write> MD: array<f32>;
@group(0) @binding(2) var<storage, read_write> ind: array<atomic<u32>, 4>;   // [vertexCount, instanceCount, firstVertex, firstInstance]
@group(0) @binding(3) var<uniform> P: Pa;

fn endlich(x: f32) -> bool { return (bitcast<u32>(x) & 0x7f800000u) != 0x7f800000u; }   // Exponent nicht voll = weder NaN noch ∞

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) g: vec3u) {
  let i = P.fix + g.x;
  if (i >= P.nE) { return; }
  let o = i * 24u;
  let x = E[o]; let y = E[o + 1u]; let z = E[o + 2u]; let dT = E[o + 8u];
  if (!endlich(x) || !endlich(y) || !endlich(z) || !endlich(dT) || dT < 1.2) { return; }
  let k = atomicAdd(&ind[1], 1u) * 8u;
  MD[k] = x; MD[k + 1u] = y; MD[k + 2u] = z; MD[k + 3u] = dT;
  MD[k + 4u] = E[o + 9u]; MD[k + 5u] = f32(i); MD[k + 6u] = min(E[o + 7u] / P.vm, 40.0); MD[k + 7u] = 0.0;   // k+5: Quellindex (Mk.m.y wird im Zeichnen nicht benutzt); die CPU ordnet danach, damit Verdecker/Feuerlichter von Bild zu Bild stabil bleiben
}
