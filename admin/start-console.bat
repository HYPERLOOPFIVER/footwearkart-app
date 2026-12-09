@echo off
setlocal
cd /d "%~dp0"
echo Starting the FootwearKart admin console at http://127.0.0.1:8765
start "" /min node "%~dp0server.cjs"
timeout /t 2 /nobreak >nul
start "" "http://127.0.0.1:8765/"
endlocal
