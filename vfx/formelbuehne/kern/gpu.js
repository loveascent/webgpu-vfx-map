// GPU-Werkzeug ohne Physik: 3D-Felder anlegen (das Gerät kommt von der Karte), Rechen-Pässe mit ausdrücklichem Bindungs-Layout.
// Bindungsarten (Kurzschrift):
//   'uni'            Uniform-Puffer           'samp'           linearer Sampler
//   'tex3'  'tex2'   Textur, filterbar        'utex3' 'utex2'  Textur, nur textureLoad (r32float)
//   'sto3:FMT'       3D-Speichertextur (schreiben)   'sto2:FMT'  2D-Speichertextur (schreiben)
//   'buf'            Speicherpuffer lesen+schreiben   'rbuf'      Speicherpuffer nur lesen

export function feld3(device, n, format = 'rgba16float', name = '') {
  return device.createTexture({
    label: name, size: [n, n, n], dimension: '3d', format,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC,
  });
}

export function feld2(device, b, h, format = 'rgba16float', name = '') {
  return device.createTexture({
    label: name, size: [b, h], format,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_DST,
  });
}

export function layoutAus(device, arten, sichtbar = GPUShaderStage.COMPUTE) {
  const entries = arten.map((art, binding) => {
    const [a, fmt] = art.split(':');
    const e = { binding, visibility: sichtbar };
    if (a === 'uni') e.buffer = { type: 'uniform' };
    else if (a === 'buf') e.buffer = { type: 'storage' };
    else if (a === 'rbuf') e.buffer = { type: 'read-only-storage' };
    else if (a === 'samp') e.sampler = { type: 'filtering' };
    else if (a === 'tex3') e.texture = { sampleType: 'float', viewDimension: '3d' };
    else if (a === 'utex3') e.texture = { sampleType: 'unfilterable-float', viewDimension: '3d' };
    else if (a === 'tex2') e.texture = { sampleType: 'float', viewDimension: '2d' };
    else if (a === 'utex2') e.texture = { sampleType: 'unfilterable-float', viewDimension: '2d' };
    else if (a === 'sto3') e.storageTexture = { access: 'write-only', format: fmt, viewDimension: '3d' };
    else if (a === 'sto2') e.storageTexture = { access: 'write-only', format: fmt, viewDimension: '2d' };
    else throw new Error(`Bindungsart unbekannt: ${art}`);
    return e;
  });
  return device.createBindGroupLayout({ entries });
}

/** Ressource → GPUBindingResource (Puffer, Textur, Sampler werden erkannt). */
function alsBindung(r) {
  if (r instanceof GPUBuffer) return { buffer: r };
  if (r instanceof GPUTexture) return r.createView();
  return r;   // Sampler oder fertige View
}

/** Ein Compute-Pass: WGSL-Code + Einstieg + Bindungsarten. Bindgruppen werden je Ressourcen-Satz gemerkt. */
export class Rechenpass {
  constructor(device, code, einstieg, arten, name = einstieg) {
    this.device = device;
    this.layout = layoutAus(device, arten);
    const module = device.createShaderModule({ label: name, code });
    module.getCompilationInfo().then(i => i.messages.filter(m => m.type === 'error')
      .forEach(m => console.error(`[${name}] Zeile ${m.lineNum}: ${m.message}`)));
    this.pipeline = device.createComputePipeline({
      label: name, layout: device.createPipelineLayout({ bindGroupLayouts: [this.layout] }),
      compute: { module, entryPoint: einstieg },
    });
    this.gruppen = new Map();
    this.name = name;
  }
  gruppe(ressourcen, schluessel) {
    let g = this.gruppen.get(schluessel);
    if (!g) {
      g = this.device.createBindGroup({ layout: this.layout, entries: ressourcen.map((r, binding) => ({ binding, resource: alsBindung(r) })) });
      this.gruppen.set(schluessel, g);
    }
    return g;
  }
  /** Läuft über ein N³-Gitter mit Arbeitsgruppen 4×4×4. */
  gitter(enc, gruppe, n) { this.lauf(enc, gruppe, Math.ceil(n / 4), Math.ceil(n / 4), Math.ceil(n / 4)); }
  lauf(enc, gruppe, x, y = 1, z = 1) {
    const p = enc.beginComputePass({ label: this.name });
    p.setPipeline(this.pipeline);
    p.setBindGroup(0, gruppe);
    p.dispatchWorkgroups(x, y, z);
    p.end();
  }
}
