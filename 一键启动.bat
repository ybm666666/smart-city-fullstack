@echo off
chcp 65001 >nul
cd /d "%~dp0"

echo ============================================
echo   智慧大屏全栈 · 一键启动
echo   后端 http://localhost:3000
echo   前端 http://localhost:5173
echo ============================================
echo.

if not exist "node_modules" (
    echo [1/2] 首次运行，正在安装依赖...
    call npm install
    if errorlevel 1 (
        echo.
        echo [失败] 依赖安装失败，请检查 Node.js 是否已安装。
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
