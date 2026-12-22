@echo off
REM ============================================
REM  Persian Captions - Update from GitHub
REM  Downloads the latest version automatically.
REM  Models are NEVER re-downloaded.
REM ============================================
setlocal
powershell -ExecutionPolicy Bypass -NoProfile -File "%~dp0update.ps1"
if errorlevel 1 (
    echo.
    echo [persian-captions] Update FAILED - see messages above.
) else (
    echo.
    echo [persian-captions] Update complete. Reopen Premiere Pro.
)
pause
