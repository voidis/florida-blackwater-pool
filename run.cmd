@echo off
setlocal
cd /d "%~dp0"
title Florida Blackwater Pool

rem Start the pool with one double-click.
rem Set NO_OPEN=1 to start it without opening a browser.

rem If the pool is already up, open it again and stop here, so a second
rem double-click never tries to start another server on the next port.
powershell -NoProfile -Command "try{$r=Invoke-WebRequest -UseBasicParsing 'http://127.0.0.1:5173/' -TimeoutSec 2; if($r.StatusCode -eq 200){exit 0}}catch{}; exit 1"
if not errorlevel 1 (
  echo The pool is already running at http://127.0.0.1:5173/
  if "%NO_OPEN%"=="1" exit /b 0
  start "" http://127.0.0.1:5173/
  timeout /t 3 >nul
  exit /b 0
)

rem Find a runtime. Bun first, then Node. Some editors ship Bun inside their
rem own folder, so those usual places are checked too.
set "RUN="
where bun >nul 2>nul && set RUN=bun
if defined RUN goto haveRun
if exist "%USERPROFILE%\.bun\bin\bun.exe" set RUN="%USERPROFILE%\.bun\bin\bun.exe"
if defined RUN goto haveRun
if exist "%LOCALAPPDATA%\Programs\bun\bun.exe" set RUN="%LOCALAPPDATA%\Programs\bun\bun.exe"
if defined RUN goto haveRun
if exist "%LOCALAPPDATA%\Programs\@codebufffreebuff-desktop\resources\bun\bun.exe" set RUN="%LOCALAPPDATA%\Programs\@codebufffreebuff-desktop\resources\bun\bun.exe"
if defined RUN goto haveRun
where npm >nul 2>nul
if not errorlevel 1 set RUN=npm
if not defined RUN goto none

:haveRun
if not exist node_modules (
  echo Installing packages. This can take a minute...
  call %RUN% install
  if errorlevel 1 goto failed
)

echo Starting the pool at http://127.0.0.1:5173/
echo Close this window or press Ctrl+C to stop it.
if "%NO_OPEN%"=="1" goto run
start "" powershell -NoProfile -WindowStyle Hidden -Command "for($i=0;$i -lt 120;$i++){try{(Invoke-WebRequest -UseBasicParsing 'http://127.0.0.1:5173/' -TimeoutSec 1)|Out-Null; Start-Process 'http://127.0.0.1:5173/'; break}catch{Start-Sleep -Milliseconds 500}}"

:run
call %RUN% run dev
goto :eof

:none
echo.
echo This scene needs Bun or Node.js.
echo   Bun:  https://bun.sh
echo   Node: https://nodejs.org
echo.
echo Or just open the live scene:
echo   https://voidis.github.io/florida-blackwater-pool/
echo.
pause
exit /b 1

:failed
echo.
echo Install failed. Check that Bun or Node is on your PATH.
pause
exit /b 1
