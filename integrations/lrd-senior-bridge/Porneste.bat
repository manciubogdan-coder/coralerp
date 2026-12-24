@echo off
title LRD Senior Bridge
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 goto nonode

if exist ".env" goto haveenv
copy ".env.example" ".env" >nul
echo Am creat fisierul .env si il deschid in Notepad.
echo Completeaza serverul, baza, userul, parola si BRIDGE_TOKEN, salveaza cu Ctrl+S,
echo inchide Notepad si porneste din nou acest fisier.
start "" notepad ".env"
goto end

:haveenv
findstr /b /c:"BRIDGE_TOKEN=" ".env" >nul
if errorlevel 1 (echo.& echo BRIDGE_TOKEN=)>>".env"
if exist "node_modules\mssql" goto run
echo Instalez componentele necesare (o singura data, 1-2 minute)...
call npm install --omit=dev --no-audit --no-fund
if errorlevel 1 goto npmfail

:run
echo.
echo Legatura ruleaza continuu. Lasa aceasta fereastra deschisa (o poti minimiza).
node src\index.js
goto end

:nonode
echo Node.js nu este instalat pe acest calculator.
echo Descarca versiunea LTS de la https://nodejs.org, instaleaza (next-next-finish),
echo apoi porneste din nou acest fisier.
goto end

:npmfail
echo Instalarea componentelor a esuat. Verifica internetul si incearca din nou.

:end
echo.
echo Fereastra ramane deschisa. Apasa o tasta pentru a o inchide.
pause >nul
