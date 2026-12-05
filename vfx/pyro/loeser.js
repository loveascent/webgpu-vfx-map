// loeser.js – führt die Rechenkette eines Zeitschritts auf der GPU aus (FORMELWERK P15) und zeichnet das Bild (P14).
// Reihenfolge je Schritt: Quellen → Hindernisse → Transport → Reaktion → Dichte/Wirbel → Kräfte → Druck/Projektion.
import { baue } from './wgsl.js';
import { SCHALTER } from './szenen.js';
import { leuchtTabelle, farbeVon } from './planck.js';

const WG = 4;
const zell = (n) => Math.ceil(n / WG);

// ---------- Hilfen: Module mit expliziter Bindungsliste (aus dem WGSL-Text gelesen) ----------
async function modul(device, datei, felder, ersetze = {}, sicht = GPUShaderStage.COMPUTE) {
  let code = await baue(datei, felder);
  for (const [k, v] of Object.entries(ersetze)) code = code.replaceAll(k, v);
  const mod = device.createShaderModule({ code, label: datei });
  const info = await mod.getCompilationInfo();
  const fehler = info.messages.filter((m) => m.type === 'error');
  if (fehler.length) {
    const zeilen = code.split('\n');
    throw new Error(`${datei}: ` + fehler.map((m) => `Z.${m.lineNum}: ${m.message} → ${zeilen[m.lineNum - 1]?.trim()}`).join(' | '));
  }
  const bind = [];
  for (const m of code.matchAll(/@group\(0\)\s*@binding\((\d+)\)\s*var<([^>]+)>\s*(\w+)/g)) {
    const art = m[2].replace(/\s/g, '');
    bind.push({ binding: +m[1], name: m[3], typ: art === 'uniform' ? 'uniform' : art === 'storage,read' ? 'read-only-storage' : 'storage' });
  }
  const layout = device.createBindGroupLayout({
    label: datei,
    entries: bind.map((b) => ({ binding: b.binding, visibility: b.typ === 'uniform' ? sicht | (sicht & GPUShaderStage.FRAGMENT ? GPUShaderStage.VERTEX : 0) : sicht, buffer: { type: b.typ } })),
  });
  return { mod, bind, layout, pl: device.createPipelineLayout({ bindGroupLayouts: [layout] }) };
}

const ARTFN = {
  c: 'fn gueltig(id: vec3u) -> bool { return all(id < vec3u(P.n.x, P.n.y, P.n.z)); }\nfn ort(id: vec3u) -> vec3f { return mitte(id.x, id.y, id.z); }\nfn ix(id: vec3u) -> u32 { return iC(id.x, id.y, id.z); }',
  u: 'fn gueltig(id: vec3u) -> bool { return id.x <= P.n.x && id.y < P.n.y && id.z < P.n.z; }\nfn ort(id: vec3u) -> vec3f { return vec3f(f32(id.x), f32(id.y) + 0.5, f32(id.z) + 0.5) * P.zt.x; }\nfn ix(id: vec3u) -> u32 { return iU(id.x, id.y, id.z); }',
  v: 'fn gueltig(id: vec3u) -> bool { return id.x < P.n.x && id.y <= P.n.y && id.z < P.n.z; }\nfn ort(id: vec3u) -> vec3f { return vec3f(f32(id.x) + 0.5, f32(id.y), f32(id.z) + 0.5) * P.zt.x; }\nfn ix(id: vec3u) -> u32 { return iV(id.x, id.y, id.z); }',
  w: 'fn gueltig(id: vec3u) -> bool { return id.x < P.n.x && id.y < P.n.y && id.z <= P.n.z; }\nfn ort(id: vec3u) -> vec3f { return vec3f(f32(id.x) + 0.5, f32(id.y) + 0.5, f32(id.z)) * P.zt.x; }\nfn ix(id: vec3u) -> u32 { return iW(id.x, id.y, id.z); }',
};

export class Loeser {
  constructor(device, sz, ui) {
    this.d = device; this.sz = sz; this.ui = ui;
    [this.nx, this.ny, this.nz] = sz.n; this.h = sz.h;
    this.zeit = 0; this.schritte = 0; this.umax = 0; this.paritaet = 0; this.lesend = false; this.bild = 0;
  }

  puffer(name, bytes, nutz = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC) {
    const b = this.d.createBuffer({ label: name, size: Math.max(16, Math.ceil(bytes / 16) * 16), usage: nutz });
    this.alle.push(b); return b;
  }

  async init(format) {
    const { nx, ny, nz } = this, d = this.d;
    const N = nx * ny * nz, NU = (nx + 1) * ny * nz, NV = nx * (ny + 1) * nz, NW = nx * ny * (nz + 1);
    const NL = N;                                          // Lichtvolumen bis zur vollen Auflösung (Teiler in P.rand.y)
    this.N = N; this.alle = [];
    const f3 = (n, s) => ['A', 'B', 'H'].map((x) => this.puffer(s + x, n * 4));
    this.U = f3(NU, 'U'); this.V = f3(NV, 'V'); this.W = f3(NW, 'W');
    this.S = ['A', 'B', 'H'].map((x) => this.puffer('S' + x, N * 16));
    this.T = f3(N, 'T');
    this.PRD = f3(N, 'PRD');
    this.FL = ['A', 'B'].map((x) => this.puffer('FL' + x, N * 4));   // Flammenmerker, wechselt je Schritt (Parität)
    this.SUBV = this.puffer('SUBV', N * 16);                           // Curl-Noise-Zusatzgeschwindigkeit je Zelle (P12), einmal je Schritt
    this.FEST = this.puffer('FEST', N * 4); this.RHO = this.puffer('RHO', N * 4); this.AUS = this.puffer('AUS', N * 4);
    this.PR = this.puffer('PR', N * 4); this.RHS = this.puffer('RHS', N * 4); this.OM = this.puffer('OM', N * 16);
    this.LS = this.puffer('LS', NL * 16); this.LH = this.puffer('LH', NL * 16);
    this.MAXV = this.puffer('MAXV', 16);
    this.LESEN = d.createBuffer({ size: 16, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    const U = GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST;
    this.PB = this.puffer('P', 720, U); this.OB = this.puffer('Optik', 208, U); this.KB = this.puffer('Kamera', 128, U);

    // Farbtabelle Eigenleuchten (NG02 Gl. 22/23)
    const opt = this.sz.optik(this.sz.umg);
    const lut = leuchtTabelle(opt.weiss);
    this.lutN = lut.n; this.lutDT = lut.dT;
    this.LUT = this.puffer('LUT', lut.daten.byteLength); d.queue.writeBuffer(this.LUT, 0, lut.daten);

    // ---------- Module ----------
    const c = (n, b, a, t = 'f32') => [n, b, a, t];
    const vel = [c('su', 'U0', 'u'), c('sv', 'V0', 'v'), c('sw', 'W0', 'w'), c('sfest', 'FEST', 'c'), c('som', 'OM', 'c', 'vec4f')];
    // ruehr = false: der Curl-Noise-Pfad (P12: Fourier-Moden-Rauschen, 6 psi-Aufrufe) wird gar nicht erst übersetzt. Als Laufzeitzweig
    // (an(RUEHREN)) bläht er den ganzen Kernel auf (Register/Lokalspeicher) und macht die Advektion auch bei ausgeschaltetem Rühren 10–17× langsamer
    // (gemessen 24.11.2026, werkzeug/pyro_variante.py: Nebel 192×48×192, rueck+vor 40 ms → 3 ms).
    const advMod = async (art, typ, stoff, diss, ruehr = false) => {
      const m = await modul(d, 'advektion.wgsl', [...vel, c('sq', 'Q0', art, typ), c('sqh', 'QH', art, typ)],
        { TYP: typ, 'STOFF &&': stoff ? 'true &&' : 'false &&', '(STOFF)': stoff ? '(true)' : '(false)', '(DISS)': diss ? '(true)' : '(false)', 'an(RUEHREN)': ruehr ? 'an(RUEHREN)' : 'false', RUEHR_WERT: ruehr ? 'SUBV[ix(vec3u(floor(x / P.zt.x)))].xyz' : 'vec3f(0.0)',
          '// RUEHR_BINDUNG': '@group(0) @binding(9) var<storage, read_write> SUBV: array<vec4f>;',   // immer gebunden: gleiches Layout für beide Pipeline-Sätze
          '// RUEHR_KERNEL': ruehr ? '@compute @workgroup_size(4, 4, 4)\nfn ruehr(@builtin(global_invocation_id) id: vec3u) { if (!gueltig(id)) { return; } SUBV[ix(id)] = vec4f(vsub(ort(id)), 0.0); }' : '', '// Rückverfolgung RK2': ARTFN[art] + '\n// Rückverfolgung RK2' });
      return m;
    };
    this.advMod = advMod;
    this.m = {
      quellen: await modul(d, 'quellen.wgsl', []),
      hindernis: await modul(d, 'hindernis.wgsl', []),
      advU: await advMod('u', 'f32', false, false), advV: await advMod('v', 'f32', false, false), advW: await advMod('w', 'f32', false, false),
      advS: await advMod('c', 'vec4f', true, true), advT: await advMod('c', 'f32', true, false), advP: await advMod('c', 'f32', true, false),
      reaktion: await modul(d, 'reaktion.wgsl', []),
      kraefte: await modul(d, 'kraefte.wgsl', []),
      druck: await modul(d, 'druck.wgsl', []),
      licht: await modul(d, 'licht.wgsl', [c('sS', 'S', 'c', 'vec4f'), c('sTH', 'TH', 'c'), c('sfest', 'FEST', 'c')]),
      bild: await modul(d, 'bild.wgsl', [c('sS', 'S', 'c', 'vec4f'), c('sTH', 'TH', 'c'), c('sfest', 'FEST', 'c'), c('sLS', 'LS', 'l', 'vec4f'), c('sLH', 'LH', 'l', 'vec4f'), c('sPRD', 'PRD', 'c')], {}, GPUShaderStage.FRAGMENT),
    };
    const cp = (m, e, k) => d.createComputePipeline({ layout: m.pl, compute: { module: m.mod, entryPoint: e, constants: k } });
    this.p = {
      quellen: cp(this.m.quellen, 'quellen'), belegung: cp(this.m.hindernis, 'belegung'), randwerte: cp(this.m.hindernis, 'randwerte'),
      reaktion: cp(this.m.reaktion, 'reaktion'), dichte: cp(this.m.kraefte, 'dichtePass'), wirbel: cp(this.m.kraefte, 'wirbel'),
      kraft: [0, 1, 2].map((k) => cp(this.m.kraefte, 'kraft', { KOMP: k })),
      rand: [0, 1, 2].map((k) => cp(this.m.druck, 'randFlaechen', { KOMP: k })),
      proj: [0, 1, 2].map((k) => cp(this.m.druck, 'projektion', { KOMP: k })),
      div: cp(this.m.druck, 'divergenz'), rb: [0, 1].map((f) => cp(this.m.druck, 'rbgs', { FARBE: f })), maxv: cp(this.m.druck, 'maxGeschw'),
      sonne: cp(this.m.licht, 'sonne'), himmel: cp(this.m.licht, 'himmel'),
    };
    for (const a of ['advU', 'advV', 'advW', 'advS', 'advT', 'advP']) this.p[a] = [cp(this.m[a], 'vor'), cp(this.m[a], 'rueck')];
    this.cp = cp; this.pR = null; this.rLaedt = false;
    this.p.bild = d.createRenderPipeline({
      layout: this.m.bild.pl, vertex: { module: this.m.bild.mod, entryPoint: 'vs' },
      fragment: { module: this.m.bild.mod, entryPoint: 'fs', targets: [{ format }] }, primitive: { topology: 'triangle-list' },
    });
    this.bauBindungen();
    this.anfang();
  }

  // Advektion der Stoffe MIT Curl-Noise: eigene Pipelines, erst bei Bedarf (siehe advMod)
  async baueRuehren() {
    this.rLaedt = true;
    try {
      const r = {};
      for (const [k, art, typ, diss] of [['advS', 'c', 'vec4f', true], ['advT', 'c', 'f32', false], ['advP', 'c', 'f32', false]]) {
        const m = await this.advMod(art, typ, true, diss, true);
        r[k] = [this.cp(m, 'vor'), this.cp(m, 'rueck')];
        if (k === 'advS') r.ruehr = this.cp(m, 'ruehr');
      }
      this.pR = r;
    } catch (e) { console.error('Rühren: ', e); }
    this.rLaedt = false;
  }

  gruppe(m, karte) {
    return this.d.createBindGroup({
      layout: m.layout,
      entries: m.bind.map((b) => {
        const buf = b.name === 'P' ? this.PB : b.name === 'O' ? this.OB : b.name === 'K' ? this.KB : karte[b.name];
        if (!buf) throw new Error(`Bindung ${b.name} fehlt`);
        return { binding: b.binding, resource: { buffer: buf } };
      }),
    });
  }

  // zwei Bindungssätze: Geschwindigkeit A→B (gerade) und B→A (ungerade)
  bauBindungen() {
    const [SA, SB, SH] = this.S, [TA, TB, TH] = this.T, g = (m, k) => this.gruppe(this.m[m], k);
    this.bg = [0, 1].map((par) => {
      const cur = par ? 1 : 0, nxt = par ? 0 : 1;
      const v = { U0: this.U[cur], V0: this.V[cur], W0: this.W[cur], FEST: this.FEST, OM: this.OM, SUBV: this.SUBV };
      return {
        quellen: g('quellen', { U: this.U[cur], V: this.V[cur], W: this.W[cur], S: SA, TH: TA }),
        hind: g('hindernis', { FEST: this.FEST, S: SA, TH: TA }),
        advU: g('advU', { ...v, Q0: this.U[cur], QH: this.U[2], QN: this.U[nxt] }),
        advV: g('advV', { ...v, Q0: this.V[cur], QH: this.V[2], QN: this.V[nxt] }),
        advW: g('advW', { ...v, Q0: this.W[cur], QH: this.W[2], QN: this.W[nxt] }),
        advS: g('advS', { ...v, Q0: SA, QH: SH, QN: SB }),
        advT: g('advT', { ...v, Q0: TA, QH: TH, QN: TB }),
        advP: g('advP', { ...v, Q0: this.PRD[0], QH: this.PRD[2], QN: this.PRD[1] }),
        reaktion: g('reaktion', { S0: SB, T0: TB, SN: SA, TN: TA, AUS: this.AUS, FEST: this.FEST, PR0: this.PRD[1], PRN: this.PRD[0], FL0: this.FL[cur], FLN: this.FL[nxt] }),
        kraefte: g('kraefte', { U: this.U[nxt], V: this.V[nxt], W: this.W[nxt], S: SA, TH: TA, RHO: this.RHO, OM: this.OM, FEST: this.FEST }),
        druck: g('druck', { U: this.U[nxt], V: this.V[nxt], W: this.W[nxt], RHO: this.RHO, FEST: this.FEST, AUS: this.AUS, PR: this.PR, RHS: this.RHS, MAXV: this.MAXV }),
      };
    });
    this.bgLicht = this.gruppe(this.m.licht, { S: SA, TH: TA, FEST: this.FEST, LS: this.LS, LH: this.LH });
    this.bgBild = this.gruppe(this.m.bild, { S: SA, TH: TA, FEST: this.FEST, LS: this.LS, LH: this.LH, LUT: this.LUT, PRD: this.PRD[0] });
  }

  // Anfangszustand (CPU) hochladen
  anfang() {
    const { nx, ny, nz, h, sz } = this;
    const f = { nx, ny, nz, h, amb: sz.umg, ui: this.ui, S: new Float32Array(this.N * 4), T: new Float32Array(this.N) };
    sz.init(f, sz);
    const q = this.d.queue;
    for (const b of this.alle) if (![this.PB, this.OB, this.KB, this.LUT].includes(b)) q.writeBuffer(b, 0, new Uint8Array(b.size));
    q.writeBuffer(this.S[0], 0, f.S); q.writeBuffer(this.T[0], 0, f.T);
    if (f.drehung) {                                       // Anfangsgeschwindigkeit (Planet: Mitrotation)
      const fl = (n, ort, k) => { const a = new Float32Array(n.reduce((x, y) => x * y)); let c = 0;
        for (let kk = 0; kk < n[2]; kk++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) a[c++] = f.drehung(ort(i, j, kk))[k]; return a; };
      q.writeBuffer(this.U[0], 0, fl([nx + 1, ny, nz], (i, j, k) => [i * h, (j + 0.5) * h, (k + 0.5) * h], 0));
      q.writeBuffer(this.V[0], 0, fl([nx, ny + 1, nz], (i, j, k) => [(i + 0.5) * h, j * h, (k + 0.5) * h], 1));
      q.writeBuffer(this.W[0], 0, fl([nx, ny, nz + 1], (i, j, k) => [(i + 0.5) * h, (j + 0.5) * h, k * h], 2));
    }
    // |u|max vor dem ersten Rückmelden der GPU: aus Anfangsfeld und Quellen (sonst wäre der erste Δt beliebig groß, P15)
    let u0 = 0;
    if (f.drehung) for (const x of [[0, 0, 0], [nx * h, 0, nx * h], [0, ny * h, nz * h], [nx * h, ny * h, nz * h], [nx * h, 0, 0], [0, 0, nz * h]]) u0 = Math.max(u0, Math.hypot(...f.drehung(x)));
    for (const q of sz.quellen(0, this.ui, sz)) u0 = Math.max(u0, Math.hypot(...q.vel));
    this.zeit = 0; this.schritte = 0; this.paritaet = 0; this.umax = u0;
  }

  schalter() {
    let s = this.ui.schalter ?? this.sz.schalter;
    if (this.sz.fluessig) s |= SCHALTER.FLUESSIG;
    if (this.sz.radial) s |= SCHALTER.RADIAL;
    return s;
  }

  // Parameterblock P (Layout = struct Param in kopf.wgsl)
  schreibeP(dt) {
    const sz = this.sz, ab = new ArrayBuffer(720), u = new Uint32Array(ab), f = new Float32Array(ab);
    const qs = sz.quellen(this.zeit, this.ui, sz).slice(0, 4), os = sz.objekte(this.zeit, this.ui, sz).slice(0, 4);
    u.set([this.nx, this.ny, this.nz, this.schalter()], 0);
    u.set([sz.rand, this.ui.lichtTeiler ?? 1, qs.length, os.length], 4);                     // rand: Wandbits, Lichtteiler, Anzahl Quellen, Anzahl Objekte
    const fe = sz.feuer ?? { Tz: 1e9, Tmax: 3000, S: 0, vorgemischt: 0, Y: 0, cT: 0, AFR: 14.7 };
    const pl = sz.planet ?? { c: [0, 0, 0], R: 0 };
    const sonne = sz.optik(sz.umg).sonne;
    f.set([this.h, dt, this.zeit, this.schritte], 8);
    f.set([0, -sz.gBetrag, 0, sz.gBetrag], 12);
    f.set([...pl.c, pl.R], 16);
    f.set([sz.amb.T0, sz.amb.Gamma, sz.amb.zT, sz.amb.p0], 20);
    f.set([287, 0.286, 100000, 0], 24);
    f.set(sz.m, 28);
    f.set([fe.Tz, fe.Tmax, fe.S, fe.vorgemischt], 32);
    f.set([fe.Y, fe.cT, fe.AFR ?? 14.7, 0], 36);
    f.set([sz.konf.Ck, sz.konf.Ch, sz.konf.U, this.ui.ruehren ?? 1], 40);
    f.set([2.501e6, 1003.5, sz.kond ? 1 : 0, 0], 44);                     // L_v [B: HB03 §2.7], c_p = R_d/κ [A]
    f.set([...sonne, 0], 48);
    qs.forEach((q, i) => { const o = 52 + i * 16;
      f.set([...q.pos, q.r, ...q.vel, q.an, ...q.stoff, q.T ?? 0, q.form ?? 0, q.halb ?? 0, 0], o); });
    os.forEach((ob, i) => { const o = 52 + 64 + i * 16;
      f.set([...ob.c, ob.r, ...(ob.v ?? [0, 0, 0]), ob.typ, ...(ob.w ?? [0, 0, 0]), ob.halbH ?? 0, ob.T ?? 0, ob.hHoehe ?? ob.dT ?? 0, ob.hWelle ?? 1, ob.nass ?? 0], o); });
    this.d.queue.writeBuffer(this.PB, 0, ab);
    this.objekte = os;
  }

  schreibeOptik() {
    const o = this.sz.optik(this.sz.umg), f = new Float32Array(52);
    o.stoffe.forEach((s, k) => { f.set([...s.sa, 0], k * 4); f.set([...s.ss, s.g], 16 + k * 4); });
    const g = o.grund ?? { sa: [0, 0, 0], ss: [0, 0, 0], g: 0 };
    f.set([...g.sa, g.verdraengt ? 1 : 0], 32); f.set([...g.ss, g.g], 36);
    const s = o.sonne, l = Math.hypot(...s);
    f.set([s[0] / l, s[1] / l, s[2] / l, o.lx], 40);
    f.set([...farbeVon(5772, o.weiss), o.himmelCd], 44);                // Sonne 5772 K [L: Wikipedia „Sun“ nicht geladen]
    f.set([...farbeVon(o.himmelT ?? 12000, o.weiss), 1], 48);           // Himmelsfarbe: draußen ≈ 12 000 K [L], Fensterlicht 6500 K [L]
    this.d.queue.writeBuffer(this.OB, 0, f);
    this.opt = o;
  }

  /** ein Zeitschritt (eigene Übergabe an die GPU, weil writeBuffer vor dem ganzen Encoder läuft) */
  schritt(dt, iter) {
    const d = this.d, par = this.paritaet, b = this.bg[par], { nx, ny, nz } = this;
    this.schreibeP(dt);
    const ruehren = (this.schalter() & SCHALTER.RUEHREN) !== 0;
    if (ruehren && !this.pR && !this.rLaedt) this.baueRuehren();       // Rühren-Pipelines erst bei Bedarf, asynchron (bis dahin ohne Rühren)
    const p = ruehren && this.pR ? { ...this.p, ...this.pR } : this.p;
    d.queue.writeBuffer(this.MAXV, 0, new Uint32Array(4));
    const e = d.createCommandEncoder(), c = e.beginComputePass();
    const run = (pipe, bg, x, y, z) => { c.setPipeline(pipe); c.setBindGroup(0, bg); c.dispatchWorkgroups(zell(x), zell(y), zell(z)); };
    const X = nx + 1, Y = ny + 1, Z = nz + 1;
    run(p.quellen, b.quellen, X, Y, Z);                                  // 1 Quellen
    run(p.belegung, b.hind, nx, ny, nz);                                 // 2 Hindernisse
    run(p.randwerte, b.hind, nx, ny, nz);
    if (ruehren && this.pR) run(p.ruehr, b.advS, nx, ny, nz);          // 3a Curl-Noise einmal je Zelle (P12)
    for (const [k, n] of [['advU', [X, ny, nz]], ['advV', [nx, Y, nz]], ['advW', [nx, ny, Z]], ['advS', [nx, ny, nz]], ['advT', [nx, ny, nz]], ['advP', [nx, ny, nz]]]) {
      run(p[k][0], b[k], ...n); run(p[k][1], b[k], ...n);              // 3 Transport (vor, rueck)
    }
    run(p.reaktion, b.reaktion, nx, ny, nz);                             // 4 Reaktion, Kühlung, Kondensation, Θ
    run(p.dichte, b.kraefte, nx, ny, nz);                                // 5 Dichte
    run(p.wirbel, b.kraefte, nx, ny, nz);                                // 6 Wirbelstärke
    for (let k = 0; k < 3; k++) run(p.kraft[k], b.kraefte, X, Y, Z);     // 7 Kräfte → u*
    for (let k = 0; k < 3; k++) run(p.rand[k], b.druck, X, Y, Z);        // 8 Druck
    run(p.div, b.druck, nx, ny, nz);
    const hx = Math.ceil(nx / 2); for (let i = 0; i < iter; i++) { run(p.rb[0], b.druck, hx, ny, nz); run(p.rb[1], b.druck, hx, ny, nz); }
    for (let k = 0; k < 3; k++) run(p.proj[k], b.druck, X, Y, Z);
    for (let k = 0; k < 3; k++) run(p.rand[k], b.druck, X, Y, Z);
    run(p.maxv, b.druck, nx, ny, nz);
    c.end();
    if (!this.lesend) e.copyBufferToBuffer(this.MAXV, 0, this.LESEN, 0, 16);
    d.queue.submit([e.finish()]);
    if (!this.lesend) {
      this.lesend = true;
      this.LESEN.mapAsync(GPUMapMode.READ).then(() => {
        this.umax = new Float32Array(this.LESEN.getMappedRange().slice(0))[0]; this.LESEN.unmap(); this.lesend = false;
      }).catch(() => { this.lesend = false; });
    }
    this.paritaet ^= 1;
    this.zeit += dt; this.schritte++;
  }

  zeichne(ctx, kam, mitLicht) {
    const d = this.d, o = this.opt;
    this.schreibeP(this.letztesDt ?? 0);
    const e = d.createCommandEncoder();
    if (mitLicht) {
      const c = e.beginComputePass(), t = this.ui.lichtTeiler ?? 1, lx = Math.max(Math.floor(this.nx / t), 1), ly = Math.max(Math.floor(this.ny / t), 1), lz = Math.max(Math.floor(this.nz / t), 1);
      c.setBindGroup(0, this.bgLicht);
      c.setPipeline(this.p.sonne); c.dispatchWorkgroups(zell(lx), zell(ly), zell(lz));
      c.setPipeline(this.p.himmel); c.dispatchWorkgroups(zell(lx), zell(ly), zell(lz));
      c.end();
    }
    const sz = this.sz, bo = sz.boden;
    const k = new Float32Array(32);
    k.set(kam.pos, 0); k.set([...kam.vor, 0], 4); k.set([...kam.rechts, 0], 8); k.set([...kam.hoch, Math.tan((kam.fov * Math.PI) / 360)], 12);
    k.set([kam.aspekt, (sz.belichtung) * (this.ui.belichtung ?? 1), this.lutDT, this.lutN], 16);
    k.set([...(bo.farbe ?? [0.3, 0.3, 0.3]), bo.an ? 1 : 0], 20);
    k.set([...o.hint, o.hintL], 24);
    k.set([this.bild++, this.ui.schrittweite ?? 1, this.ui.ansicht ?? 0, bo.kachel ?? 1], 28);
    k[3] = kam.eingebettet?.() ?? 0;   // erst jetzt: schreibeP() oben hat die eigenen Objekte gezählt
    d.queue.writeBuffer(this.KB, 0, k);
    const r = e.beginRenderPass({ colorAttachments: [{ view: ctx.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }] });
    r.setPipeline(this.p.bild); r.setBindGroup(0, this.bgBild); r.draw(3); r.end();
    d.queue.submit([e.finish()]);
  }

  zerstoere() { for (const b of this.alle) b.destroy(); this.LESEN.destroy(); }
}
