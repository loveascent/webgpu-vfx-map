// Shader-Modul anlegen und Übersetzungsfehler in die Konsole melden. Das Gerät kommt von der Karte.
export const modul = (device, code, name) => {
  const m = device.createShaderModule({ code, label: name });
  m.getCompilationInfo().then((i) => { for (const x of i.messages) if (x.type === 'error') console.error(`WGSL ${name} Zeile ${x.lineNum}: ${x.message}`); });
  return m;
};
