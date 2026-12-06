"""Prüft den Ninja-Kern 2D (Spuren, Bach, Feuer) in Chrome auf der RTX 5080 (headless, stumm). Server vorher: node server.mjs (Port 5320).
Aufruf:  python werkzeug/ninja_pruefen.py [art,art] [stufe] [sekunden]
Bilder: werkzeug/bilder/ninja_<art>_<stufe>_<n>.png; gemessen wird die GPU-Zeit der Instanz (timestamp-query) in ms."""
import sys, json, pathlib, os
from playwright.sync_api import sync_playwright
try: sys.stdout.reconfigure(encoding="utf-8")
except Exception: pass
URL = os.environ.get("VFX_URL", "http://127.0.0.1:5320/")
OUT = pathlib.Path(__file__).parent / "bilder"; OUT.mkdir(exist_ok=True)
ARGS = ["--enable-unsafe-webgpu", "--force_high_performance_gpu", "--ignore-gpu-blocklist", "--mute-audio"]
arten = (sys.argv[1] if len(sys.argv) > 1 else "ninja-spuren,ninja-wasser,ninja-feuer").split(",")
stufe = sys.argv[2] if len(sys.argv) > 2 else "mittel"
dauer = int(sys.argv[3]) if len(sys.argv) > 3 else 8
konsole = []
with sync_playwright() as p:
    IGPU = os.environ.get("IGPU") == "1"
    if IGPU: b = p.chromium.launch(executable_path="E:/Claude/Tools/chrome-igpu/chrome.exe", headless=True, args=["--enable-unsafe-webgpu", "--ignore-gpu-blocklist", "--enable-webgpu-developer-features", "--mute-audio"])
    else: b = p.chromium.launch(channel="chrome", headless=True, args=ARGS)
    pg = b.new_page(viewport={"width": 1600, "height": 900})
    pg.on("console", lambda m: konsole.append(m.text[:600]) if m.type == "error" else None)
    pg.on("pageerror", lambda e: konsole.append("pageerror: " + str(e)[:600]))
    pg.goto(URL + "?jedegpu"); pg.wait_for_function("!!window.__vfx", timeout=30000)
    name = pg.evaluate("window.__vfx.geraet.name"); print("Adapter:", name)
    if not IGPU and "nvidia" not in name.lower(): sys.exit("Abbruch: keine NVIDIA")
    if IGPU and "nvidia" in name.lower(): sys.exit("Abbruch: iGPU gewünscht, Adapter ist NVIDIA")
    if os.environ.get("SKALA"): pg.evaluate(f"window.__vfx.welt.einstellungen.skala = {os.environ['SKALA']}")
    if IGPU: pg.evaluate("window.__vfx.welt.einstellungen.maxFps = 8")   # iGPU schonen: wenige Bilder, Pausen dazwischen
    for art in arten:
        konsole.clear(); pg.evaluate("window.__vfx.welt.geraet.fehler.length = 0")
        pg.evaluate(f"() => {{ const w = window.__vfx.welt; w.einstellungen.stufe = '{stufe}'; }}")
        r = pg.evaluate("([a]) => window.__vfx.welt.spawn(a).then(i => i.name).catch(e => 'FEHLER ' + e.message)", [art]); print(art, "→", r)
        if str(r).startswith("FEHLER"): print(konsole[:3]); continue
        pg.evaluate("() => { const w = window.__vfx.welt; Object.assign(w.kam, { ziel: [0, 0.2, 0], abstand: 9, gier: 0.5, neigung: 0.55, flug: null }); w.gewaehlt = null; w.schmutz(); }")
        proben = []
        for n in range(3):
            for _ in range(8):
                pg.wait_for_timeout(dauer * 1000 // 24)
                proben.append(pg.evaluate("() => { const w = window.__vfx.welt, i = w.instanzen[0]; return i && w.gpuMs.has(i.id) ? w.gpuMs.get(i.id) : null }"))
            st = pg.evaluate("() => { const w = window.__vfx.welt; return { fps: +w.fps.toFixed(1), fehler: w.geraet.fehler.slice(0,3), e: w.instanzen.map(i => ({ n: i.name, ms: w.gpuMs.has(i.id) ? +w.gpuMs.get(i.id).toFixed(2) : null, i: i.stats?.() })) } }")
            pg.screenshot(path=str(OUT / f"ninja_{art}_{stufe}_{n}.png"))
            print(json.dumps(st, ensure_ascii=False))
        pr = sorted(x for x in proben if x is not None); print(f"GPU-ms Mittel {sum(pr)/max(len(pr),1):.2f} · Median {pr[len(pr)//2] if pr else None:.2f} · Spanne {pr[0] if pr else 0:.2f}–{pr[-1] if pr else 0:.2f} (n={len(pr)}) · Gerät {name}")
        if konsole: print("KONSOLE", " || ".join(konsole[:4]))
        pg.evaluate("window.__vfx.welt.leeren()"); pg.wait_for_timeout(500)
    b.close()
