// LOCHKAMERA – Blickstrahl und Projektion (beide aus denselben Vektoren, damit Teilchen und Volumen genau passen)
//   Strahl:     r(t) = o + t·d̂,    d̂ = normalize( f·vor + x·(B/H)·rechts + y·oben ),   (x, y) ∈ [−1, 1]
//   Projektion: (x, y) = ( f·(p−o)·rechts / ((B/H)·z),  f·(p−o)·oben / z ),   z = (p−o)·vor

fn kameraStrahl(pix: vec2f) -> vec3f {
  let ndc = vec2f(pix.x / W.bild.x * 2.0 - 1.0, 1.0 - pix.y / W.bild.y * 2.0);
  let asp = W.bild.x / W.bild.y;
  return normalize(W.kamVor.w * W.kamVor.xyz + ndc.x * asp * W.kamRechts.xyz + ndc.y * W.kamOben.xyz);
}

fn projiziere(p: vec3f) -> vec4f {
  let r = p - W.kamPos.xyz;
  let asp = W.bild.x / W.bild.y;
  return vec4f(W.kamVor.w * dot(r, W.kamRechts.xyz) / asp, W.kamVor.w * dot(r, W.kamOben.xyz), 0.0, dot(r, W.kamVor.xyz));
}

// Strahl ∩ Box (Slab-Verfahren, Kay & Kajiya 1986) → (t_ein, t_aus); leer wenn t_ein > t_aus
fn boxSchnitt(o: vec3f, d: vec3f) -> vec2f {
  let inv = 1.0 / d;
  let a = (W.boxMin.xyz - o) * inv;
  let b = (W.boxMax.xyz - o) * inv;
  let lo = min(a, b); let hi = max(a, b);
  return vec2f(max(max(lo.x, lo.y), max(lo.z, 0.0)), min(min(hi.x, hi.y), hi.z));
}
