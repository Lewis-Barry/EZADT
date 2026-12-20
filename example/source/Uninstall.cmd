@echo off
setlocal
set "dest=%ProgramData%\IntuneAppPackager-PoC\installed-v1.txt"
if not exist "%dest%" exit /b 0
fc /b "%dest%" "%~dp0Files\marker.txt" >nul 2>&1 || exit /b 1
del "%dest%"
if exist "%dest%" exit /b 1
exit /b 0
