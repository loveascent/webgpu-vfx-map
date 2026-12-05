// panel.js – baut aus der Beschreibung eines Moduls (Gruppen mit Schaltern, Wahllisten, Reglern, Knöpfen) die Bedienung im Atrium-Kit-Stil.
// Nur eingehängte Module bekommen ein Panel (raum.js hängt es beim Aushängen ab). Jede Änderung geht über modul.inst.set(k, v).
//
// Beschreibung (modul.inst.gruppen):
//   { id, titel, info?, quelle?, offen?,
//     schalter?: { k, an },                                     Haken in der Kopfzeile, set(k, 0|1)
//     wahl?:   [{ k, name, optionen: [[wert, text], …], wert }],  set(k, wert)
//     regler?: [{ k, name, min, max, schritt?, wert, log?, info?, neu? }],  set(k, zahl); neu = wirkt erst nach „Neu“
//     knoepfe?: [{ name, tat }] }
// Vorlagen (modul.inst.vorlagen): [{ name, werte: {k: v} }] – setzt viele Schlüssel auf einmal.

const el = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) { if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'html') e.innerHTML = v; else e.setAttribute(k, v); }
  e.append(...kids); return e;
};
const fmt = (v, r) => { const a = Math.abs(v); const d = r.schritt && r.schritt >= 1 ? 0 : a >= 100 ? 1 : a >= 10 ? 2 : a >= 1 ? 3 : 4; return String(+(+v).toFixed(d)); };

/** Baut das Panel eines Moduls. wert(k) liest den aktuellen Wert, setzen(k, v) schreibt (und merkt ihn), Rückgabe: { wurzel, aktualisieren() } */
export function panelBauen(modul, { gemerkt, merken, neuBauen }) {
  const inst = modul.inst, steuer = new Map();       // k → { zeigen(v) }
  const wurzel = el('details', { class: 'mod-panel', open: '' }, el('summary', {}, el('span', { class: 'mod-punkt' }), modul.def.name));
  const koerper = el('div', { class: 'mod-koerper' }); wurzel.append(koerper);

  const setzen = (k, v) => { const r = inst.set(k, v); if (!String(k).startsWith('~')) merken(k, v); Promise.resolve(r).then((x) => { if ((x === 'panel' || x === 'panel!') && neuBauen) neuBauen(x === 'panel!'); }); };   // '~k' = nicht merken; set() = 'panel' (auch als Promise) → Panel neu aufbauen, 'panel!' → dazu gemerkte Werte verwerfen (Szenen-/Voreinstellungswechsel)
  const lesen = (k, vor) => (k in gemerkt ? gemerkt[k] : vor);

  if (inst.vorlagen?.length) {
    const box = el('div', { class: 'vorlagen' });
    for (const vl of inst.vorlagen) box.append(el('button', { class: 'knopf klein', onclick: () => { for (const [k, v] of Object.entries(vl.werte)) { setzen(k, v); steuer.get(k)?.zeigen(v); } } }, vl.name));
    koerper.append(box);
  }
  if (inst.aktionen?.length) {
    const box = el('div', { class: 'vorlagen' });
    for (const a of inst.aktionen) box.append(el('button', { class: 'knopf klein', onclick: () => a.tat() }, a.name));
    koerper.append(box);
  }

  for (const g of inst.gruppen) {
    const kopf = el('summary', {});
    let haken = null;
    if (g.schalter) {
      haken = el('input', { type: 'checkbox', class: 'haken' });
      haken.checked = !!lesen(g.schalter.k, g.schalter.an);
      haken.addEventListener('click', (e) => e.stopPropagation());
      haken.addEventListener('change', () => setzen(g.schalter.k, haken.checked ? 1 : 0));
      steuer.set(g.schalter.k, { zeigen: (v) => { haken.checked = v > 0.5; } });
      kopf.append(haken);
    }
    kopf.append(el('span', {}, g.titel));
    const det = el('details', { class: 'gruppe' }, kopf);
    if (g.offen) det.open = true;
    const body = el('div', { class: 'gruppe-koerper' });
    if (g.info) body.append(el('div', { class: 'info' }, g.info));
    if (g.quelle) body.append(el('div', { class: 'quelle' }, 'Quelle: ' + g.quelle));
    for (const w of g.wahl ?? []) {
      const sel = el('select', { class: 'wahl' }, ...w.optionen.map(([v, t]) => el('option', { value: String(v) }, t)));
      const start = lesen(w.k, w.wert); sel.value = String(start);
      sel.addEventListener('change', () => setzen(w.k, isNaN(+sel.value) ? sel.value : +sel.value));
      steuer.set(w.k, { zeigen: (v) => { sel.value = String(v); } });
      body.append(el('label', { class: 'zeile' }, el('span', {}, w.name), sel));
    }
    for (const h of g.haken ?? []) {                 // mehrere Haken in einer Gruppe (z. B. Formel-Schalter)
      const box = el('input', { type: 'checkbox', class: 'haken' }); box.checked = !!lesen(h.k, h.an);
      box.addEventListener('change', () => setzen(h.k, box.checked ? 1 : 0));
      steuer.set(h.k, { zeigen: (v) => { box.checked = v > 0.5; } });
      body.append(el('label', { class: 'zeile', style: 'justify-content:flex-start' }, box, el('span', { html: h.name + (h.info ? `<br><small style="color:var(--text-2)">${h.info}</small>` : '') })));
    }
    for (const r of g.regler ?? []) {
      const zuW = (s) => (r.log ? r.min * Math.pow(r.max / r.min, s / 1000) : r.min + (r.max - r.min) * s / 1000);
      const zuS = (v) => (r.log ? 1000 * Math.log(v / r.min) / Math.log(r.max / r.min) : 1000 * (v - r.min) / (r.max - r.min));
      const aus = el('output', {}), ein = el('input', { type: 'range', min: 0, max: 1000, step: 1 });
      // Nachvollziehbarkeit: geänderte Regler bekommen einen Punkt und einen Knopf, der nur diesen Regler auf den Ausgangswert setzt
      const zurueck = el('button', { class: 'zurueck', type: 'button', title: `zurück auf ${fmt(r.wert, r)}`, onclick: (e) => { e.preventDefault(); setzen(r.k, r.wert); zeigen(r.wert); } }, '↺');
      let lab = null;
      const zeigen = (v) => { ein.value = zuS(v); aus.textContent = fmt(v, r); lab?.classList.toggle('geaendert', fmt(v, r) !== fmt(r.wert, r)); };
      ein.addEventListener('input', () => { let v = zuW(+ein.value); if (r.schritt) v = Math.round(v / r.schritt) * r.schritt; aus.textContent = fmt(v, r); lab.classList.toggle('geaendert', fmt(v, r) !== fmt(r.wert, r)); setzen(r.k, v); });
      lab = el('label', { class: 'regler' }, el('span', { title: r.info ?? '' }, r.name + (r.neu ? ' ●' : '')), zurueck, aus, ein);
      zeigen(lesen(r.k, r.wert));
      steuer.set(r.k, { zeigen });
      body.append(lab);
    }
    if (g.knoepfe?.length) { const box = el('div', { class: 'vorlagen' }); for (const k of g.knoepfe) box.append(el('button', { class: 'knopf klein', onclick: () => k.tat() }, k.name)); body.append(box); }
    det.append(body); koerper.append(det);
  }
  if (inst.menueElement) koerper.append(inst.menueElement);   // Module mit eigenem vollem Menü (Gasriese): unverändert einhängen
  const reset = el('button', { class: 'knopf klein', onclick: () => {
    for (const g of inst.gruppen) {
      if (g.schalter) { setzen(g.schalter.k, g.schalter.an ? 1 : 0); steuer.get(g.schalter.k)?.zeigen(g.schalter.an ? 1 : 0); }
      for (const r of g.regler ?? []) { setzen(r.k, r.wert); steuer.get(r.k)?.zeigen(r.wert); }
      for (const h of g.haken ?? []) { setzen(h.k, h.an ? 1 : 0); steuer.get(h.k)?.zeigen(h.an ? 1 : 0); }
      for (const w of g.wahl ?? []) { setzen(w.k, w.wert); steuer.get(w.k)?.zeigen(w.wert); }
    }
  } }, 'Regler dieses Moduls zurücksetzen');
  koerper.append(reset);
  return { wurzel, aktualisieren() { for (const g of inst.gruppen) for (const r of g.regler ?? []) steuer.get(r.k)?.zeigen(lesen(r.k, r.wert)); } };
}

export { el };
