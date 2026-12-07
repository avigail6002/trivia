@echo off
REM ============================================================
REM  7-BOOM - game night launcher (double-click to start)
REM  - builds the screens once
REM  - opens TWO separate windows: game server + ngrok tunnel
REM  - no --watch: file changes / OneDrive sync never restart the server
REM  - each window restarts its process automatically if it crashes,
REM    and a tunnel crash does not take the server down (and vice versa)
REM  To stop: close both windows.
REM ============================================================
setlocal
cd /d "%~dp0"

if /i "%~1"=="server" goto server
if /i "%~1"=="tunnel" goto tunnel

title 7-BOOM launcher
set "PORT=3000"
for /f "usebackq eol=# tokens=1,* delims==" %%a in (".env") do if /i "%%a"=="PORT" set "PORT=%%b"

netstat -ano | findstr /r /c:":%PORT% .*LISTENING" >nul
if not errorlevel 1 (
  echo.
  echo  Port %PORT% is already in use - the game server is probably already running.
  echo  Close the old server window first, then run this again.
  echo.
  pause
  exit /b 1
)

echo.
echo  Building the screens...
call npm run build
if errorlevel 1 (
  echo.
  echo  BUILD FAILED - see the error above.
  pause
  exit /b 1
)

start "7-BOOM server" "%~f0" server
timeout /t 3 /nobreak >nul
start "7-BOOM ngrok" "%~f0" tunnel
echo.
echo  Started. Two windows are open: "7-BOOM server" and "7-BOOM ngrok".
echo  Keep them open during the game. This window can be closed.
timeout /t 8 >nul
exit /b 0

:server
title 7-BOOM server
:srvloop
node server.js
echo.
echo  [%time%] Server stopped. Restarting in 3 seconds...  (close this window to stop)
timeout /t 3 /nobreak >nul
goto srvloop

:tunnel
title 7-BOOM ngrok
:tunloop
node tunnel.js
echo.
echo  [%time%] Tunnel stopped. Restarting in 5 seconds...  (close this window to stop)
timeout /t 5 /nobreak >nul
goto tunloop
