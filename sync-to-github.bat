@echo off
setlocal EnableExtensions EnableDelayedExpansion
cd /d "%~dp0"

rem Sync the whole workspace to GitHub. Commit message is a timestamp.
rem Nested .git folders make Git treat them as submodules, so hide them during the run.

set "LIST=%TEMP%\vantolaro_gitdirs_%RANDOM%.txt"
if exist "%LIST%" del "%LIST%" >nul 2>&1

echo [1/4] Hiding nested git metadata...
powershell -NoProfile -Command "$root=(Get-Location).Path; $dirs=@(Get-ChildItem -LiteralPath $root -Directory -Force -Recurse -Filter '.git' | Where-Object { $_.Parent.FullName -ne $root }); $dirs | ForEach-Object { Rename-Item -LiteralPath $_.FullName -NewName '.git_off' -ErrorAction SilentlyContinue; $_.FullName } | Set-Content -LiteralPath '%LIST%' -Encoding UTF8"

echo [2/4] Rebuilding index...
git rm --cached -r -f --quiet -- . >nul 2>&1
git add -A

echo [3/4] Committing...
git diff --cached --quiet
if errorlevel 1 (
    for /f %%I in ('powershell -NoProfile -Command "Get-Date -Format yyyy-MM-dd_HHmmss"') do set "TS=%%I"
    git commit -m "auto-sync !TS!"
) else (
    echo No changes to commit.
)

echo [4/4] Pushing to origin/main...
git -c http.curloptIpResolve=4 push origin main
set "RC=%ERRORLEVEL%"

echo Restoring nested git metadata...
if exist "%LIST%" (
    powershell -NoProfile -Command "Get-Content -LiteralPath '%LIST%' -Encoding UTF8 | ForEach-Object { $p=$_ + '_off'; if (Test-Path -LiteralPath $p) { Rename-Item -LiteralPath $p -NewName '.git' -ErrorAction SilentlyContinue } }"
    del "%LIST%" >nul 2>&1
)

echo.
if "%RC%"=="0" (
    echo Sync OK.
) else (
    echo Sync FAILED. Check GitHub login or network.
)
pause
exit /b %RC%
