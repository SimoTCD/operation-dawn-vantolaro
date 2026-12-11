@echo off
chcp 936 >nul
cd /d "%~dp0"
title 梵托拉诺 · 构建

echo.
echo   梵托拉诺 · 构建
echo   ────────────────────────────────────────────
echo   这一步会连着做四件事：
echo     1. 读数据表  → rules.json
echo     2. 读文案 md → 产出\沙盒-梵托拉诺-裁判器.html
echo     3. 体检（缺键／死键／面板／id）
echo     4. 跑对局测试（有 node 才跑）
echo.

rem ── 找一个真的能跑的 Python ───────────────────────────────────
rem 不能只靠 where python：Windows 自带一个「应用执行别名」，
rem 执行时什么也不干、直接返回非零，看起来就是「没有报错但构建失败」。
rem 所以每个候选都要用 `-c "import sys"` 实测一遍，能跑才算数。
set "PY="
set "PYCMD="
set "TRIED="

for /d %%V in ("%USERPROFILE%\.workbuddy\binaries\python\versions\*") do (
    if exist "%%~fV\python.exe" (
        "%%~fV\python.exe" -c "import sys" >nul 2>nul
        if not errorlevel 1 if not defined PY set "PY=%%~fV\python.exe"
    )
)
if defined PY set "TRIED=%TRIED% [WorkBuddy 自带]"

if not defined PY (
    for /f "delims=" %%P in ('where python 2^>nul') do (
        if not defined PY (
            "%%~fP" -c "import sys" >nul 2>nul
            if not errorlevel 1 set "PY=%%~fP"
        )
    )
)
if defined PY if not defined TRIED set "TRIED=[PATH 里的 python]"

if not defined PY (
    for /d %%V in ("%LOCALAPPDATA%\Programs\Python\Python3*") do (
        if exist "%%~fV\python.exe" (
            "%%~fV\python.exe" -c "import sys" >nul 2>nul
            if not errorlevel 1 if not defined PY set "PY=%%~fV\python.exe"
        )
    )
)
if defined PY if not defined TRIED set "TRIED=[已安装的 Python]"

if not defined PY (
    py -3 -c "import sys" >nul 2>nul
    if not errorlevel 1 set "PYCMD=py -3"
)
if defined PYCMD if not defined TRIED set "TRIED=[py -3]"

if not defined PY if not defined PYCMD goto nopy
echo   Python：%TRIED%
echo.

rem ── 1/4 数据表 → rules.json ───────────────────────────────────
echo   [1/4] 导出数据表 …
call :run "_构建\_export_rules.py"
if errorlevel 1 goto fail

rem ── 2/4 文案 + 代码 → 单文件 html ─────────────────────────────
echo.
echo   [2/4] 构建裁判器 …
call :run "_构建\_play_build.py"
if errorlevel 1 goto fail

rem ── 3/4 体检 ─────────────────────────────────────────────────
echo.
echo   [3/4] 体检 …
call :run "_构建\check_all.py"
if errorlevel 1 goto fail

rem ── 4/4 测试（没装 node 就跳过，不算失败）────────────────────
echo.
where node >nul 2>nul
if errorlevel 1 (
    echo   [4/4] 跳过对局测试：这台机器上没有 node
    goto done
)
echo   [4/4] 跑对局测试 …
node "_构建\_test_play.js"
if errorlevel 1 goto fail

:done
echo.
echo   构建完成。正在打开裁判器……
start "" "产出\沙盒-梵托拉诺-裁判器.html"
echo.
pause
exit /b 0

rem ── 用找到的那个 Python 跑一个脚本 ───────────────────────────
:run
if defined PY (
    "%PY%" %~1
) else (
    %PYCMD% %~1
)
exit /b %errorlevel%

:fail
echo.
echo   ────────────────────────────────────────────
echo   构建失败。上面那几行就是原因：
echo     · 写着「FAIL」的，是体检点名 —— 照它改就行；
echo     · 只有一个 Python Traceback、没有中文说明，
echo       多半是 _构建 目录里某个 .py 写错了。
echo.
pause
exit /b 1

:nopy
echo   没找到能运行的 Python（试过 WorkBuddy 自带的、PATH 里的、已安装的、py -3）。
echo   要么装一个（python.org，安装时勾 Add Python to PATH），要么叫我处理。
echo.
pause
exit /b 1
