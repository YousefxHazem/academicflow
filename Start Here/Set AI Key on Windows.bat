@echo off
rem Double-click to save your AI key (Claude or Google Gemini) for content generation.
title Set AI Key
for %%i in ("%~dp0..") do set "APP=%%~fi\"
if exist "%APP%runtime\node\node.exe" set "PATH=%APP%runtime\node;%PATH%"
cd /d "%APP%"
where node >nul 2>nul || (echo Double-click Start on Windows once first, so Node.js is set up. & pause & exit /b 1)
node server\scripts\setkey.js
pause
