@echo off
rem Run inside a window that stays open, so any message can be read.
if /i "%~1"=="--run" goto main
cmd /k ""%~f0" --run"
exit /b
:main
rem Double-click to start AcademicFlow. Nothing to install and no commands to type.
rem The first start downloads Node.js and the libraries AcademicFlow needs (internet needed once).
title AcademicFlow
setlocal
for %%i in ("%~dp0..") do set "APP=%%~fi\"
set "NODE_VERSION=v22.12.0"
if not exist "%APP%server\package.json" goto notextracted
cd /d "%APP%"
echo AcademicFlow is starting. Keep this window open while you use it.
echo.

rem 1. Node.js 20 or newer: a private copy in the AcademicFlow folder, the one on this computer, or download one.
if exist "%APP%runtime\node\node.exe" goto privatenode
set "NODEMAJOR=0"
for /f "tokens=1 delims=v." %%v in ('node -v 2^>nul') do set "NODEMAJOR=%%v"
if %NODEMAJOR% GEQ 20 goto haveNode
echo First start: downloading Node.js, about 30 MB, once only...
if not exist "%APP%runtime" mkdir "%APP%runtime"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ProgressPreference='SilentlyContinue'; [Net.ServicePointManager]::SecurityProtocol='Tls12'; $r=$env:APP+'runtime'; Invoke-WebRequest -UseBasicParsing ('https://nodejs.org/dist/'+$env:NODE_VERSION+'/node-'+$env:NODE_VERSION+'-win-x64.zip') -OutFile ($r+'\node.zip'); Expand-Archive -Force ($r+'\node.zip') $r; Remove-Item ($r+'\node.zip'); Rename-Item ($r+'\node-'+$env:NODE_VERSION+'-win-x64') 'node'"
if not exist "%APP%runtime\node\node.exe" goto downloadfailed
:privatenode
set "PATH=%APP%runtime\node;%PATH%"
:haveNode

rem 2. Libraries and the website, installed and built once.
if not exist server\node_modules goto setup
if not exist client\node_modules goto setup
if exist client\dist\index.html goto ready
:setup
echo First start: installing AcademicFlow, a few minutes...
call npm run setup
if errorlevel 1 goto installfailed
:ready

rem 3. Stop a copy that is still running, then start. The browser opens by itself.
for /f "tokens=5" %%p in ('netstat -ano ^| findstr ":5000" ^| findstr "LISTENING"') do taskkill /PID %%p /F >nul 2>nul
for /f "tokens=5" %%p in ('netstat -ano ^| findstr ":27027" ^| findstr "LISTENING"') do taskkill /PID %%p /F >nul 2>nul
echo.
echo  AcademicFlow will open at http://localhost:5000
echo  Sign in as teacher.asu@academicflow.bh / Password123! (or use the buttons on the login page)
echo  The first start also downloads the built-in database, so it can take a minute.
echo  To stop AcademicFlow, close this window.
echo.
call npm run local
echo.
echo AcademicFlow stopped.
pause
exit /b 0

:notextracted
echo.
echo AcademicFlow cannot start from inside the zip file.
echo Close this window, right-click the zip, choose Extract All, then Extract.
echo Then open the extracted AcademicFlow folder, then Start Here, and double-click this file again.
echo.
pause
exit /b 1

:downloadfailed
echo The Node.js download failed. Check the internet connection and double-click again.
pause
exit /b 1

:installfailed
echo Installing failed. Check the internet connection and double-click again.
pause
exit /b 1
