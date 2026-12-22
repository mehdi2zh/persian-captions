@echo off
REM ============================================
REM  Persian Captions - Publish to GitHub
REM  Pushes this folder to mehdi2zh/persian-captions
REM  The PAT lives in token.txt (gitignored).
REM ============================================
setlocal enabledelayedexpansion
cd /d "%~dp0"

if not exist token.txt (
    echo [publish] token.txt not found. Create it with your GitHub token inside.
    pause
    exit /b 1
)
set /p GH_TOKEN=<token.txt

echo [publish] Setting up git repo...
if not exist .git (
    git init -b main
)

echo [publish] Committing...
git add -A
git commit -m "Update plugin (publish.bat %date% %time%)"
if errorlevel 1 echo [publish] Nothing new to commit - pushing anyway.

echo [publish] Pushing to GitHub...
git remote remove origin >nul 2>&1
git remote add origin https://x-access-token:%GH_TOKEN%@github.com/mehdi2zh/persian-captions.git
git push -u origin main --force
if errorlevel 1 (
    echo.
    echo [publish] PUSH FAILED. Check the repo exists and the token is valid.
) else (
    echo.
    echo [publish] DONE - https://github.com/mehdi2zh/persian-captions
)
pause
