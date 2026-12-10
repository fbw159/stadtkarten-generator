@echo off
rem Startet den Stadtkarten-Generator im Browser (kleiner Webserver nur fuer diesen Rechner).
rem Falls PowerShell gesperrt ist, wird die Seite direkt geoeffnet (dann mit basemap.de-Hintergrundkarte).
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0server.ps1"
if errorlevel 1 start "" "%~dp0index.html"
