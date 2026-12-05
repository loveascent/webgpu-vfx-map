// Baustein Himmel AUS: schwarzer Hintergrund (die Karte zeichnet den Himmel selbst). Einhängepunkt: hook_himmel.
export const HIMMEL_AUS = /* wgsl */`
fn hook_himmel(dir: vec3f, pix: f32, n: f32, neb: f32, stars: f32) -> vec3f { return vec3f(0.0); }
`;
