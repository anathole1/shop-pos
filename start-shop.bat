@echo off
rem Starts the shop system and opens it in the default browser.
rem A shortcut to this file in the Windows Startup folder runs it every time the computer is switched on and signed in.
setlocal
cd /d "%~dp0"
set "PORT=4000"
set "URL=http://localhost:%PORT%"
set "LOG=%~dp0shop-server.log"

rem Already running (for example this file was started twice)? Then only open the browser.
curl.exe -s -o nul --max-time 2 %URL%/api/auth/shop
if not errorlevel 1 goto open

rem Right after power-on the MySQL database can still be starting: wait for it (up to 2 minutes).
echo Waiting for the database...
powershell -NoProfile -Command "for ($i = 0; $i -lt 60; $i++) { try { $c = New-Object Net.Sockets.TcpClient('127.0.0.1', 3306); $c.Close(); exit 0 } catch { Start-Sleep -Seconds 2 } }; exit 1"
if errorlevel 1 echo The database did not answer. Trying to start anyway...

rem Prepare the screens (the "frontend") so that the latest version is shown. If this fails the previous version is used.
echo Preparing the screens...
call npm run build --prefix frontend > "%LOG%" 2>&1

rem Start the server (the "backend"). It also serves the screens. It runs in its own minimized window.
echo Starting the server...
start "Feza business server - do not close" /min cmd /c "cd /d "%~dp0backend" && node src\server.js >> "%LOG%" 2>&1"

rem Wait until the server answers (up to 1 minute), then open the browser.
for /l %%i in (1,1,30) do (
  curl.exe -s -o nul --max-time 2 %URL%/api/auth/shop
  if not errorlevel 1 goto open
  ping -n 3 127.0.0.1 > nul
)
echo.
echo The system did not start. Open this file to see why:
echo   %LOG%
pause
exit /b 1

:open
start "" "%URL%"
exit /b 0
