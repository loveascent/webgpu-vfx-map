// szene.js – Bild des Feuerstrahls in reinem WebGPU: Körper, Düse, Funken (Raster), Gasvolumen (Strahlverfolgung), Bloom, Filmkurve.
// Alle Shader stehen in feuerstrahl_szene.wgsl, feuerstrahl_volumen.wgsl, feuerstrahl_post.wgsl (eigene Formeln, Köpfe nennen die Verfahren).
// Eingebettet in die VFX-Karte: Hintergrund transparent, Ausgabe vormultipliziert mit Alpha; die Griffe zeichnet die Karte.
import { modul, uniform } from '../../lib/kern/gpu.js';
import { FUNKEN } from './sim.js';

const hier = (d) => new URL(d, import.meta.url).href;
const U = GPUTextureUsage;
const COLOR = 'rgba16float';
const STUFEN = 3;           // Bloom: 1/2, 1/4, 1/8 der Bildauflösung

// ---- Netze (eigene Kugel und eigener Quader mit Normalen) ----
function kugelNetz(seg = 36, ringe = 22) {
  const v = [], idx = [];
  for (let i = 0; i <= ringe; i++) for (let j = 0; j <= seg; j++) {
    const ph = (i / ringe) * Math.PI, th = (j / seg) * Math.PI * 2;
    const x = Math.sin(ph) * Math.cos(th), y = Math.cos(ph), z = Math.sin(ph) * Math.sin(th);
    v.push(x, y, z, x, y, z);
  }
  for (let i = 0; i < ringe; i++) for (let j = 0; j < seg; j++) {
    const a = i * (seg + 1) + j, b = a + seg + 1;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  return { v: new Float32Array(v), idx: new Uint16Array(idx) };
}
function wuerfelNetz() {
  const v = [], idx = [];
  const seiten = [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [0, 0, 1], [1, 0, 0]],
    [[0, -1, 0], [1, 0, 0], [0, 0, 1]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [0, 1, 0], [1, 0, 0]]];
  seiten.forEach(([n, a, b], k) => {
    for (const [s, t] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) v.push(n[0] + a[0] * s + b[0] * t, n[1] + a[1] * s + b[1] * t, n[2] + a[2] * s + b[2] * t, ...n);
    const o = k * 4; idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
  });
  return { v: new Float32Array(v), idx: new Uint16Array(idx) };
}

const ADD = { color: { srcFactor: 'one', dstFactor: 'one', operation: 'add' }, alpha: { srcFactor: 'one', dstFactor: 'one', operation: 'add' } };

export async function baueSzene(gpu, planck, uW) {
  const d = gpu.device, lin = gpu.lineareSampler;
  const [mSz, mVol, mPost] = await Promise.all([
    modul(gpu, hier('feuerstrahl_szene.wgsl')), modul(gpu, hier('feuerstrahl_volumen.wgsl')), modul(gpu, hier('feuerstrahl_post.wgsl'))]);
  const buf = (data, usage) => { const b = d.createBuffer({ size: data.byteLength, usage: usage | GPUBufferUsage.COPY_DST }); d.queue.writeBuffer(b, 0, data); return b; };
  const mesh = (m) => ({ vb: buf(m.v, GPUBufferUsage.VERTEX), ib: buf(m.idx, GPUBufferUsage.INDEX), n: m.idx.length });
  const meshK = mesh(kugelNetz()), meshW = mesh(wuerfelNetz());
  const uC = uniform(gpu, 80, 'feuerstrahl.cam');       // Raster: vp, Auge
  const uK = uniform(gpu, 80, 'feuerstrahl.kamera');    // Volumen: Kamera (lib/kern/kamera.wgsl)

  // Raster: eine gemeinsame Layout-Beschreibung für alle Szenen-Pipelines
  const VF = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, F = GPUShaderStage.FRAGMENT, Vx = GPUShaderStage.VERTEX;
  const bgl = d.createBindGroupLayout({ entries: [
    { binding: 0, visibility: VF, buffer: { type: 'uniform' } },
    { binding: 1, visibility: VF, buffer: { type: 'uniform' } },
    { binding: 2, visibility: VF, buffer: { type: 'uniform' } },
    { binding: 3, visibility: F, texture: { viewDimension: '3d', sampleType: 'float' } },
    { binding: 4, visibility: F, texture: { viewDimension: '3d', sampleType: 'float' } },
    { binding: 5, visibility: F, sampler: { type: 'filtering' } },
    { binding: 6, visibility: Vx, buffer: { type: 'read-only-storage' } },
    { binding: 7, visibility: Vx, buffer: { type: 'read-only-storage' } },
    { binding: 8, visibility: F, texture: { viewDimension: '1d', sampleType: 'unfilterable-float' } },
  ] });
  const layout = d.createPipelineLayout({ bindGroupLayouts: [bgl] });
  const meshBuffers = [{ arrayStride: 24, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }, { shaderLocation: 1, offset: 12, format: 'float32x3' }] }];
  // zweites Ziel (Abstand) wird bei additiven Pipelines nicht beschrieben (r32float ist nicht mischbar)
  const raster = (vs, fs, { vbuf = false, art, write = true, add = false, depth = 'less' } = {}) => d.createRenderPipelineAsync({
    label: fs, layout,
    vertex: { module: mSz, entryPoint: vs, buffers: vbuf ? meshBuffers : [], constants: art ? { ART: art } : {} },
    fragment: { module: mSz, entryPoint: fs, targets: [{ format: COLOR, ...(add ? { blend: ADD } : {}) }, { format: 'r32float', writeMask: add ? 0 : 0xF }] },
    primitive: { topology: 'triangle-list', cullMode: 'none' },
    depthStencil: { format: 'depth24plus', depthWriteEnabled: write, depthCompare: depth },
  });
  const [pBoden, pKugel, pWuerfel, pDuese, pFunken] = await Promise.all([
    raster('vs_boden', 'fs_boden', { add: true, write: false, depth: 'always' }),
    raster('vs_koerper', 'fs_koerper', { vbuf: true, art: 1 }),
    raster('vs_koerper', 'fs_koerper', { vbuf: true, art: 2 }),
    raster('vs_duese', 'fs_duese'),
    raster('vs_funken', 'fs_funken', { add: true, write: false }),
  ]);
  // Volumen und Nachbearbeitung
  const pVol = d.createRenderPipeline({ label: 'feuerstrahl.volumen', layout: 'auto', vertex: { module: mVol, entryPoint: 'vollbild' },
    fragment: { module: mVol, entryPoint: 'bild', targets: [{ format: COLOR }] } });
  const post = (fs) => d.createRenderPipeline({ label: `feuerstrahl.${fs}`, layout: 'auto', vertex: { module: mPost, entryPoint: 'vs' },
    fragment: { module: mPost, entryPoint: fs, targets: [{ format: COLOR }] } });
  const pHdr = post('hdr'), pHell = post('hell'), pBlur = post('blur'), pFinal = post('abschluss');
  const u4 = (v) => { const b = uniform(gpu, 16, 'feuerstrahl.u4'); d.queue.writeBuffer(b, 0, new Float32Array(v)); return b; };
  const uHell = u4([1.5, 0, 0, 0]), uFinal = u4([1, 0.3, 0.5, 0]);
  const uBlur = Array.from({ length: STUFEN }, () => [u4([1, 0, 0, 0]), u4([0, 1, 0, 0])]);
  const bg = (p, liste) => d.createBindGroup({ layout: p.getBindGroupLayout(0), entries: Object.entries(liste).map(([i, r]) => ({ binding: +i, resource: r instanceof GPUBuffer ? { buffer: r } : r })) });

  // Verbindet die Szene mit einer Bildgröße; Rückgabe zeichnet ein Bild.
  async function verbinde(sim, B, H, march) {
    const T = [];
    const mk = (w, h, f, usage, label) => { const t = d.createTexture({ label, size: [w, h], format: f, usage }); T.push(t); return t; };
    const RT = U.RENDER_ATTACHMENT | U.TEXTURE_BINDING;
    const sceneC = mk(B, H, COLOR, RT, 'szeneFarbe'), sceneD = mk(B, H, 'r32float', RT, 'szeneAbstand');
    const tiefe = mk(B, H, 'depth24plus', U.RENDER_ATTACHMENT, 'tiefe');
    const mw = Math.max(8, Math.round(B * march)), mh = Math.max(8, Math.round(H * march));
    const vol = mk(mw, mh, COLOR, RT, 'volumen'), hdr = mk(B, H, COLOR, RT, 'hdr');
    const hw = Math.max(1, B >> 1), hh = Math.max(1, H >> 1);
    const hell = mk(hw, hh, COLOR, RT, 'hell');
    const stufen = [];
    for (let i = 0, w = hw, h = hh; i < STUFEN; i++, w = Math.max(1, w >> 1), h = Math.max(1, h >> 1)) stufen.push({ w, h, H: mk(w, h, COLOR, RT, `blurH${i}`), V: mk(w, h, COLOR, RT, `blurV${i}`) });
    const V = (t) => t.createView();
    const bgR = d.createBindGroup({ layout: bgl, entries: [
      { binding: 0, resource: { buffer: uW } }, { binding: 1, resource: { buffer: uC } }, { binding: 2, resource: { buffer: sim.gas.uVol } },
      { binding: 3, resource: sim.licht.createView() }, { binding: 4, resource: sim.fluss.createView() }, { binding: 5, resource: lin },
      { binding: 6, resource: { buffer: sim.sparkPos } }, { binding: 7, resource: { buffer: sim.sparkVel } }, { binding: 8, resource: planck.createView() },
    ] });

    const bgVol = bg(pVol, { 0: uW, 1: uK, 2: sim.gas.uVol, 3: V(sim.gas.skal), 4: V(sim.licht), 5: lin, 6: V(planck), 7: V(sceneD) });
    const bgHdr = bg(pHdr, { 0: lin, 1: V(sceneC), 2: V(vol) });
    const bgHell = bg(pHell, { 0: lin, 1: V(hdr), 5: uHell });
    const bgBlur = stufen.map((s, i) => [bg(pBlur, { 0: lin, 1: V(i === 0 ? hell : stufen[i - 1].V), 5: uBlur[i][0] }), bg(pBlur, { 0: lin, 1: V(s.H), 5: uBlur[i][1] })]);
    stufen.forEach((s, i) => {      // Texelgröße der Quelle je Durchgang
      const q = i === 0 ? { w: hw, h: hh } : stufen[i - 1];
      d.queue.writeBuffer(uBlur[i][0], 0, new Float32Array([1, 0, 1 / q.w, 1 / q.h]));
      d.queue.writeBuffer(uBlur[i][1], 0, new Float32Array([0, 1, 1 / s.w, 1 / s.h]));
    });
    const bgFinal = bg(pFinal, { 0: lin, 1: V(hdr), 2: V(stufen[0].V), 3: V(stufen[1].V), 4: V(stufen[2].V), 5: uFinal });
    const views = { sceneC: V(sceneC), sceneD: V(sceneD), tiefe: V(tiefe), vol: V(vol), hdr: V(hdr), hell: V(hell), stufen: stufen.map((s) => ({ H: V(s.H), V: V(s.V) })) };

    return {
      frei() { T.forEach((t) => t.destroy()); },
      /** m = { vp, auge } in Kastenmetern, k = Kamerarichtungen (Welt = Kasten bis auf Verschiebung und Maßstab) */
      kamera(m, k, zeit) {
        const c = new Float32Array(20); c.set(m.vp, 0); c.set([...m.auge, 1], 16);
        d.queue.writeBuffer(uC, 0, c);
        d.queue.writeBuffer(uK, 0, new Float32Array([...m.auge, k.tanHalbFov, ...k.vor, 0, ...k.rechts, 0, ...k.oben, 0, B, H, zeit, 1]));
      },
      nachbild(S) {
        d.queue.writeBuffer(uHell, 0, new Float32Array([S.bloomSchwelle, 0, 0, 0]));
        d.queue.writeBuffer(uFinal, 0, new Float32Array([S.belichtung, S.bloomStaerke, 0.35 + 0.65 * S.bloomRadius, 0]));
      },
      zeichne(enc, ziel) {
        const sp = enc.beginRenderPass({ label: 'Feuerstrahl Szene',
          colorAttachments: [
            { view: views.sceneC, clearValue: [0, 0, 0, 0], loadOp: 'clear', storeOp: 'store' },
            { view: views.sceneD, clearValue: [1e6, 0, 0, 0], loadOp: 'clear', storeOp: 'store' }],
          depthStencilAttachment: { view: views.tiefe, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'discard' } });
        sp.setBindGroup(0, bgR);
        sp.setPipeline(pBoden); sp.draw(6);
        for (const [p, m] of [[pKugel, meshK], [pWuerfel, meshW]]) { sp.setPipeline(p); sp.setVertexBuffer(0, m.vb); sp.setIndexBuffer(m.ib, 'uint16'); sp.drawIndexed(m.n, 4); }
        sp.setPipeline(pDuese); sp.draw(28 * 6 + 28 * 3 * 2);
        sp.setPipeline(pFunken); sp.draw(6, FUNKEN);
        sp.end();
        const pass = (label, view, pipe, grp) => {
          const p = enc.beginRenderPass({ label, colorAttachments: [{ view, loadOp: 'clear', clearValue: [0, 0, 0, 0], storeOp: 'store' }] });
          p.setPipeline(pipe); p.setBindGroup(0, grp); p.draw(3); p.end();
        };
        pass('volumen', views.vol, pVol, bgVol);
        pass('hdr', views.hdr, pHdr, bgHdr);
        pass('hell', views.hell, pHell, bgHell);
        stufen.forEach((s, i) => { pass(`blurH${i}`, views.stufen[i].H, pBlur, bgBlur[i][0]); pass(`blurV${i}`, views.stufen[i].V, pBlur, bgBlur[i][1]); });
        pass('final', ziel, pFinal, bgFinal);
      },
    };
  }
  return { verbinde, frei() { [meshK, meshW].forEach((m) => { m.vb.destroy(); m.ib.destroy(); }); uC.destroy(); uK.destroy(); uHell.destroy(); uFinal.destroy(); uBlur.flat().forEach((b) => b.destroy()); } };
}
