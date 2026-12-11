@echo off
setlocal EnableExtensions EnableDelayedExpansion
cd /d "%~dp0"

rem Sync the whole workspace to GitHub. Commit message is a timestamp.
rem Nested .git folders make Git treat them as submodules, so hide them during the run.

set "LIST=%TEMP%\vantolaro_gitdirs_%RANDOM%.txt"
if exist "%LIST%" del "%LIST%" >nul 2>&1

echo [1/4] Hiding nested git metadata...
for /d /r "%~dp0" %%D in (*) do (
    if /i "%%~nxD"==".git" (
        if /i not "%%~fD"=="%~dp0.git" (
            ren "%%D" ".git_off" >nul 2>&1
            if not errorlevel 1 echo %%D>>"%LIST%"
        )
    )
)

echo [2/4] Staging...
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
git push origin main
set "RC=%ERRORLEVEL%"

echo Restoring nested git metadata...
if exist "%LIST%" (
    for /f "usebackq delims=" %%D in ("%LIST%") do (
        if exist "%%D_off" ren "%%D_off" ".git" >nul 2>&1
    )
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
