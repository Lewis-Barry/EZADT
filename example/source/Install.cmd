@echo off
setlocal
set "dest=%ProgramData%\IntuneAppPackager-PoC\installed-v1.txt"
if not exist "%ProgramData%\IntuneAppPackager-PoC\" mkdir "%ProgramData%\IntuneAppPackager-PoC" || exit /b 1
if not exist "%dest%" copy /y "%~dp0Files\marker.txt" "%dest%" >nul
fc /b "%dest%" "%~dp0Files\marker.txt" >nul 2>&1 || exit /b 1
exit /b 0
