// Baustein Blendenflecke: eingebettet gibt es keine (die Karte zeichnet den Himmel und die Sonne selbst). Einhängepunkt: hook_blende.
export const FLARE_AUS = /* wgsl */`
fn hook_blende(c: vec3f, uv: vec2f) -> vec3f { return c; }
`;
export const FLARE = FLARE_AUS;
