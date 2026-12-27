@echo off
title Fit mit 90 im Heimnetz
cd /d "%~dp0"
node werkzeuge/heimnetz.js --oeffnen
if errorlevel 1 pause
