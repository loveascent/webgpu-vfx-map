//#import "gitter.wgsl"
// Feste Zellen (Hindernisse) im Gitter. Die Maske enthält je Zelle den SDF-Wert d(x) aus hindernis.wgsl
// (einmal je Szene berechnet, Pass „maske“). d < 0 → Zelle liegt im Fels/Boden.
// Braucht die globale Textur:  maske : texture_3d<f32>  (r32float)

fn festBei(c: vec3i) -> bool { return textureLoad(maske, klemme(c), 0).x < 0.0; }
