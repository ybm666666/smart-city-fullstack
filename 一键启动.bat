@echo off
chcp 65001 >nul
cd /d "%~dp0"

echo ============================================
echo   Smart City Dashboard - one click start
echo   Server : http://localhost:3000
echo   Web    : http://localhost:5173
echo ============================================
echo.

rem ===== [0/2] Node version check =====
rem Backend uses Node built-in node:sqlite (no better-sqlite3 native module), needs Node 22.12+
where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js not found. Please install Node 22 or later: https://nodejs.org
    pause
    exit /b 1
)

set "NODE_VER="
for /f "delims=" %%v in ('node -v') do set "NODE_VER=%%v"
set "NODE_MAJOR="
for /f "tokens=1 delims=v." %%a in ("%NODE_VER%") do set "NODE_MAJOR=%%a"
if not defined NODE_MAJOR set "NODE_MAJOR=0"

if %NODE_MAJOR% LSS 22 (
    echo [ERROR] Node %NODE_VER% is too old.
    echo         Backend uses built-in node:sqlite, needs Node 22.12 or later.
    echo         Please install a newer Node from https://nodejs.org
    pause
    exit /b 1
)
echo [0/2] Node %NODE_VER% OK

rem ===== [1/2] Dependency check =====
rem Reinstall when node_modules is missing or half installed (last npm install interrupted)
set "NEED_INSTALL="
if not exist "node_modules" set "NEED_INSTALL=1"
if not exist "node_modules\express" set "NEED_INSTALL=1"
if not exist "node_modules\vite" set "NEED_INSTALL=1"

if defined NEED_INSTALL (
    echo [1/2] Installing dependencies ...
    call npm install
    if errorlevel 1 (
        echo.
        echo [ERROR] npm install failed. Please copy the output above and send it back.
        pause
        exit /b 1
    )
) else (
    echo [1/2] Dependencies ready
)

echo [2/2] Starting server and web ...
echo.
echo Press Ctrl+C to stop.
echo.

call npm run dev

pause
