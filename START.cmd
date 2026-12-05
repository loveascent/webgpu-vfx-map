@echo off
rem VFX-Karte starten: Server minimiert, Seite im Standardbrowser. Beenden: Fenster "VFX-Server" schliessen.
cd /d "%~dp0"
start "VFX-Server" /min node server.mjs
timeout /t 1 /nobreak >nul
start "" http://127.0.0.1:5320/
