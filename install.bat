@echo off
REM Install/repair the Premiere panel - runs repair.ps1 via PowerShell
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0repair.ps1"
echo.
pause
