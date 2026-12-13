@echo off
setlocal
cd /d "%~dp0"
title Florida Blackwater Pool

rem The launcher finds Bun first, then Node. Bun ships with some editors, so
rem check that known folder as well as PATH.

set "BUN=bun"
where bun >nul 2>nul
if errorlevel 1 set BUN=

if not defined BUN if exist "%LOCALAPPDATA%\Programs\@codebufffreebuff-desktop\resources\bun\bun.exe" set BUN="%LOCALAPPDATA%\Programs\@codebufffreebuff-desktop\resources\bun\bun.exe"

if not defined BUN goto trynpm

echo Using Bun.
if not exist node_modules (
  echo Installing packages. This can take a minute...
  call %BUN% install
  if errorlevel 1 goto failed
)
call :open
call %BUN% run dev
goto :eof

:trynpm
set "NPM=npm"
where npm >nul 2>nul
if errorlevel 1 set NPM=
if not defined NPM goto none

echo Using Node.
if not exist node_modules (
  echo Installing packages. This can take a minute...
  call %NPM% install
  if errorlevel 1 goto failed
)
call :open
call %NPM% run dev
goto :eof

:open
if "%NO_OPEN%"=="1" goto :eof
start "" powershell -NoProfile -WindowStyle Hidden -Command "for($i=0;$i -lt 120;$i++){try{(Invoke-WebRequest -UseBasicParsing 'http://127.0.0.1:5173/' -TimeoutSec 1)|Out-Null; Start-Process 'http://127.0.0.1:5173/'; break}catch{Start-Sleep -Milliseconds 500}}"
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
