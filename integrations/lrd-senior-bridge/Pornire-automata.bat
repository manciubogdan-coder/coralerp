@echo off
cd /d "%~dp0"
set "TINTA=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\LRD-Senior-Bridge.bat"
> "%TINTA%" echo @echo off
>> "%TINTA%" echo start "LRD Senior Bridge" /min cmd /c "%~dp0Porneste.bat"
if errorlevel 1 goto fail
echo Gata. Legatura va porni singura de fiecare data cand te conectezi pe acest calculator.
echo Pentru a o porni acum, dublu click pe Porneste.bat.
goto end
:fail
echo Nu am putut crea pornirea automata.
:end
echo.
pause
