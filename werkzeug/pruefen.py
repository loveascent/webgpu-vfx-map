"""Prüft die VFX-Karte in Chrome auf der RTX 5080 (headless, stumm). Server vorher: node server.mjs (Port 5320).
Aufruf:  python werkzeug/pruefen.py einzeln [art,art]   jeden Effekt allein: Fehler, Bild, GPU-ms, Freigabe
         python werkzeug/pruefen.py ruhe                 leere Karte: GPU-Übergaben je Sekunde müssen 0 sein
         python werkzeug/pruefen.py wirkung              Wechselwirkung: gleiche Anordnung mit und ohne Kopplung, Messwerte aus den Effekten
         python werkzeug/pruefen.py alle                 alle Effekte gleichzeitig auf der Karte
Bilder: werkzeug/bilder/. Bricht ab, wenn der Adapter keine NVIDIA ist."""
import sys, json, pathlib, os
from playwright.sync_api import sync_playwright

try: sys.stdout.reconfigure(encoding="utf-8")
except Exception: pass
URL = os.environ.get("VFX_URL", "http://127.0.0.1:5320/")
OUT = pathlib.Path(__file__).parent / "bilder"; OUT.mkdir(exist_ok=True)
ARGS = ["--enable-unsafe-webgpu", "--force_high_performance_gpu", "--ignore-gpu-blocklist", "--mute-audio"]
konsole = []

def seite(b):
    pg = b.new_page(viewport={"width": 1600, "height": 900})
    pg.on("console", lambda m: konsole.append(m.text[:700]) if m.type == "error" or (m.type == "warning" and "powerPreference" not in m.text) else None)
    pg.on("pageerror", lambda e: konsole.append("pageerror: " + str(e)[:700]))
    pg.goto(URL + "?jedegpu")
    pg.wait_for_function("!!window.__vfx", timeout=30000)
    name = pg.evaluate("window.__vfx.geraet.name")
    if "nvidia" not in name.lower(): sys.exit("Abbruch: Adapter ist keine NVIDIA: " + name)
    return pg, name

STAND = """() => { const w = window.__vfx.welt; return { fps: +w.fps.toFixed(1), uebergaben: w.uebergabenJeSekunde, fehler: w.geraet.fehler.slice(0, 4),
  effekte: w.instanzen.map(i => ({ name: i.name, ms: w.gpuMs.has(i.id) ? +w.gpuMs.get(i.id).toFixed(2) : null, info: i.stats?.(), empfaengt: i.empfaengt })) } }"""

def spawn(pg, art, pos=None, werte=None):
    return pg.evaluate("([a,p,s]) => window.__vfx.welt.spawn(a,p,s).then(i => i.name).catch(e => 'FEHLER ' + e.message)", [art, pos, werte])

def kamera(pg, **k):
    pg.evaluate("(k) => { Object.assign(window.__vfx.welt.kam, k, {flug:null}); window.__vfx.welt.schmutz(); }", k)

with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome", headless=True, args=ARGS)
    modus = sys.argv[1] if len(sys.argv) > 1 else "einzeln"
    pg, gpu = seite(b); print("Adapter:", gpu)
    if modus == "einzeln":
        arten = sys.argv[2].split(",") if len(sys.argv) > 2 else pg.evaluate("window.__vfx.welt.katalog.map(k => k.art)")
        dauer = int(sys.argv[3]) if len(sys.argv) > 3 else 5
        for art in arten:
            konsole.clear(); pg.evaluate("window.__vfx.welt.geraet.fehler.length = 0")
            r = spawn(pg, art)
            if r.startswith("FEHLER"): print(art, r, konsole[:3]); continue
            pg.evaluate("() => { const w = window.__vfx.welt, i = w.instanzen[0]; if (!i) return; Object.assign(w.kam, { ziel: [...i.pos], abstand: Math.max(i.radius * 4.4, 3.2), gier: 0.35, neigung: 0.2, flug: null }); w.schmutz(); }")
            pg.wait_for_timeout(dauer * 1000)
            st = pg.evaluate(STAND); pg.screenshot(path=str(OUT / f"{art}.png"))
            print(art, json.dumps(st, ensure_ascii=False), ("KONSOLE " + " || ".join(konsole[:3])) if konsole else "")
            pg.evaluate("window.__vfx.welt.leeren()"); pg.wait_for_timeout(600)
    elif modus == "ruhe":
        pg.wait_for_timeout(3000); print("leer, 0 Effekte:", pg.evaluate("window.__vfx.welt.uebergabenJeSekunde"), "Übergaben/s;", "Module geladen:", pg.evaluate("window.__vfx.welt.module.size"))
        geladen = pg.evaluate("performance.getEntriesByType('resource').map(r => r.name).filter(n => n.includes('/vfx/') || n.includes('/lib/physik/'))")
        print("geladene Effekt-Dateien vor dem ersten Spawn:", [n.split('5320/')[1] for n in geladen])
        spawn(pg, "gras"); pg.wait_for_timeout(2500); print("1 Effekt läuft:", pg.evaluate("window.__vfx.welt.uebergabenJeSekunde"), "Übergaben/s")
        pg.evaluate("window.__vfx.welt.instanzen[0].physik = false"); pg.wait_for_timeout(2500); print("Effekt angehalten, Kamera ruht:", pg.evaluate("window.__vfx.welt.uebergabenJeSekunde"), "Übergaben/s")
        pg.evaluate("window.__vfx.welt.leeren()"); pg.wait_for_timeout(2500); print("wieder leer:", pg.evaluate("window.__vfx.welt.uebergabenJeSekunde"), "Übergaben/s")
    elif modus == "wirkung":
        for v in (sys.argv[2].split(",") if len(sys.argv) > 2 else ["brand", "laser", "druck"]):
            konsole.clear(); pg.evaluate("window.__vfx.welt.geraet.fehler.length = 0")
            pg.evaluate(f"window.__vfx.vorlage('{v}')")
            for t in (3, 8, 14):
                pg.wait_for_timeout((t - {3: 0, 8: 3, 14: 8}[t]) * 1000)
                print(v, f"t={t}s", json.dumps(pg.evaluate(STAND), ensure_ascii=False)); pg.screenshot(path=str(OUT / f"wirkung_{v}_{t:02d}.png"))
            if konsole: print("KONSOLE", " || ".join(konsole[:4]))
    elif modus == "alle":
        arten = pg.evaluate("window.__vfx.welt.katalog.map(k => k.art)")
        kamera(pg, ziel=[0, 2, 0], abstand=26, neigung=0.5, gier=0.3)
        for art in arten: print(art, "→", spawn(pg, art))
        pg.wait_for_timeout(12000); print(json.dumps(pg.evaluate(STAND), ensure_ascii=False)); pg.screenshot(path=str(OUT / "alle.png"))
        if konsole: print("KONSOLE", " || ".join(konsole[:6]))
        pg.evaluate("window.__vfx.welt.leeren()"); pg.wait_for_timeout(2500); print("nach 'Karte leeren':", json.dumps(pg.evaluate(STAND), ensure_ascii=False))
    b.close()
