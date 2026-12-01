@echo off
title Fit mit 90 - Clips aufs Handy
cd /d "%~dp0"
node werkzeuge/clips-uebertragen.js
if errorlevel 1 goto fehler
timeout /t 10
exit /b
:fehler
pause
