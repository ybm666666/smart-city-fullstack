@echo off
chcp 65001 >nul
cd /d "%~dp0"

echo ============================================
echo   智慧大屏全栈 · 一键启动
echo   后端 http://localhost:3000
echo   前端 http://localhost:5173
echo ============================================
echo.

rem ===== [0/2] Node 版本自检 =====
rem 后端用的是 Node 内置的 node:sqlite（不再依赖 better-sqlite3 原生模块），需要 Node 22.5 以上
where node >nul 2>nul
if errorlevel 1 (
    echo [失败] 没有检测到 Node.js，请先安装 Node 22 或更高版本：https://nodejs.org
    pause
    exit /b 1
)

set "NODE_VER="
for /f "delims=" %%v in ('node -v') do set "NODE_VER=%%v"
set "NODE_MAJOR="
for /f "tokens=1 delims=v." %%a in ("%NODE_VER%") do set "NODE_MAJOR=%%a"
if not defined NODE_MAJOR set "NODE_MAJOR=0"

if %NODE_MAJOR% LSS 22 (
    echo [失败] 当前 Node 版本是 %NODE_VER%，版本太低。
    echo        后端使用 Node 内置的 node:sqlite，需要 Node 22.5 及以上。
    echo        请到 https://nodejs.org 下载新版安装后重试。
    pause
    exit /b 1
)
echo [0/2] Node 版本 %NODE_VER% 检查通过

rem ===== [1/2] 依赖检查 =====
rem 上次 npm install 中途失败（装了半个 node_modules）时自动重装，避免“看起来装好了实际缺包”
set "NEED_INSTALL="
if not exist "node_modules" set "NEED_INSTALL=1"
if not exist "node_modules\express" set "NEED_INSTALL=1"
if not exist "node_modules\vite" set "NEED_INSTALL=1"

if defined NEED_INSTALL (
    echo [1/2] 正在安装依赖（首次运行或上次没装完）...
    call npm install
    if errorlevel 1 (
        echo.
        echo [失败] 依赖安装失败，请把上面的报错发我。
        pause
        exit /b 1
    )
) else (
    echo [1/2] 依赖已就绪
)

echo [2/2] 正在启动前后端服务...
echo.
echo 提示：关闭本窗口即可停止服务 Ctrl+C
echo.

call npm run dev

pause
