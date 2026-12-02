@echo off
title Zombie Attack
cd /d "C:\Users\m\Documents\zombie-shooter"

echo.
echo   ================================
echo     Zombie Attack is starting...
echo   ================================
echo.
echo   The game will open in your browser in a few seconds.
echo.
echo   KEEP THIS WINDOW OPEN while you play.
echo   Closing it stops the game.
echo.

rem Pinned to 5175 with strictPort: this project's vite has no port of its own
rem and would default to 5173, which Storm Circle already uses. Without
rem strictPort vite would quietly move to 5174 and the URL below would be wrong.
rem Ask over HTTP by hostname - vite listens on IPv6 localhost (::1), so a raw
rem TCP probe against 127.0.0.1 never connects.
start "" /min powershell -NoProfile -Command "$d=(Get-Date).AddSeconds(90); while((Get-Date) -lt $d){ try{ Invoke-WebRequest -Uri 'http://localhost:5175' -UseBasicParsing -TimeoutSec 2 | Out-Null; Start-Process 'http://localhost:5175'; break } catch { Start-Sleep -Milliseconds 500 } }"

call npm run dev -- --port 5175 --strictPort

echo.
echo   Game stopped. Press any key to close.
pause >nul
