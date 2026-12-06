"""Beweis „jeder Effekt ist einzeln nutzbar“: jeden Effekt in einen leeren Ordner exportieren, NUR diesen Ordner ausliefern und in
Chrome auf der RTX 5080 laden. Erfolg = Effekt läuft, keine Fehler, keine fehlende Datei. Aufruf: python werkzeug/export_pruefen.py"""
import sys, subprocess, pathlib, tempfile, shutil, os, time, urllib.request
from playwright.sync_api import sync_playwright
try: sys.stdout.reconfigure(encoding="utf-8")
except Exception: pass
W = pathlib.Path(__file__).resolve().parent.parent
ARGS = ["--enable-unsafe-webgpu", "--force_high_performance_gpu", "--ignore-gpu-blocklist", "--mute-audio"]
ARTEN = "angriff feuer rauch flammenwerfer napalm explosion rakete atompilz vulkan nebel wolkenplanet milch laser laserwand gitterfrei ereignis gasriese euler formelbuehne wasser ozean partikel wasserkugel flow feuerstrahl tasse gras nebelstroemung felsplanet mond wand wuerfel".split()
flags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
schlecht = 0
with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome", headless=True, args=ARGS)
    for n, art in enumerate(ARTEN):
        ziel = pathlib.Path(tempfile.mkdtemp(prefix="vfx_"))
        aus = subprocess.run(["node", str(W / "werkzeug/export.mjs"), art, str(ziel)], capture_output=True, text=True, encoding="utf-8", creationflags=flags)
        if aus.returncode: print(art, "EXPORT FEHLER", aus.stderr[-400:]); schlecht += 1; continue
        port = 5500 + n   # 5357 ist unter Windows reserviert (excludedportrange)
        srv = subprocess.Popen(["node", "server.mjs"], cwd=ziel, env={**os.environ, "PORT": str(port)}, stdout=subprocess.DEVNULL, creationflags=flags)
        try:
            for _ in range(50):
                try: urllib.request.urlopen(f"http://127.0.0.1:{port}/", timeout=1); break
                except Exception: time.sleep(0.1)
            pg = b.new_page(viewport={"width": 960, "height": 540}); fehler = []
            pg.on("pageerror", lambda e: fehler.append(str(e)[:250]))
            pg.on("response", lambda r: fehler.append(f"{r.status} {r.url}") if r.status >= 400 else None)
            pg.goto(f"http://127.0.0.1:{port}/")
            try:
                pg.wait_for_function(f"!!window.__welt && window.__welt.instanzen.length === {2 if art in ('angriff', 'laser', 'laserwand') else 1}", timeout=60000)
                if "nvidia" not in pg.evaluate("window.__welt.geraet.name").lower(): sys.exit("keine NVIDIA")
                pg.wait_for_timeout(3000)
                fehler += pg.evaluate("window.__welt.geraet.fehler.slice(0, 3)")
                info = pg.evaluate("window.__welt.instanzen[0]?.stats?.() ?? ''")
            except Exception as e: fehler.append(str(e)[:250]); info = ""
            ok = not fehler; schlecht += 0 if ok else 1
            anzahl = sum(1 for f in ziel.rglob("*") if f.is_file())
            print(f"{art:14} {'läuft' if ok else 'FEHLER'} · {anzahl} Dateien · {info} {'' if ok else fehler[:3]}")
            pg.close()
        finally:
            srv.terminate(); srv.wait(timeout=10); shutil.rmtree(ziel, ignore_errors=True)
    b.close()
print("Ergebnis:", len(ARTEN) - schlecht, "von", len(ARTEN), "einzeln lauffähig")
