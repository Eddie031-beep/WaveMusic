@echo off
title WaveMusic
cd /d "%~dp0"
echo Iniciando WaveMusic (servidor de musica + app)...
echo No cierres esta ventana mientras escuchas musica. Minimizala si quieres.
echo.
node scripts\start.mjs --open
pause
