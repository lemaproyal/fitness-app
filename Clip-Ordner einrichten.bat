@echo off
title Fit mit 90 - Clip-Ordner einrichten
cd /d "%~dp0"
powershell.exe -NoProfile -Command "$ErrorActionPreference = 'Stop'; $start = [Environment]::GetFolderPath('Startup'); $wsh = New-Object -ComObject WScript.Shell; $link = $wsh.CreateShortcut((Join-Path $start 'Fit mit 90 - Clip-Ordner.lnk')); $link.TargetPath = (Get-Command node.exe).Source; $link.Arguments = 'werkzeuge/clip-ordner.js'; $link.WorkingDirectory = (Get-Location).Path; $link.WindowStyle = 7; $link.Save()"
if errorlevel 1 goto ende
node werkzeuge/clip-ordner.js
:ende
pause
