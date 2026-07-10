@echo off
chcp 65001 >nul
title Grok Code WebUI - 不要关闭本窗口
cd /d "%~dp0"

echo ========================================
echo   Grok Code WebUI  v1.6
echo   http://127.0.0.1:5200/
echo   请保持此窗口打开，关掉服务就停
echo ========================================
echo.

where node >nul 2>&1
if errorlevel 1 (
  echo [错误] 未找到 Node.js，请先安装: https://nodejs.org
  pause
  exit /b 1
)

if not exist "web\dist\index.html" (
  echo [构建] 前端资源不存在，正在 build...
  call npm run build -w web
  if errorlevel 1 (
    echo [错误] 构建失败
    pause
    exit /b 1
  )
)

REM 若 5200 已被占用，先尝试用现有服务
curl.exe -s -m 2 http://127.0.0.1:5200/api/health | findstr "ok" >nul 2>&1
if not errorlevel 1 (
  echo [提示] 服务已在运行
  start "" "http://127.0.0.1:5200/"
  echo 按任意键退出本窗口（不会停止已运行的服务）...
  pause >nul
  exit /b 0
)

echo [启动] 正在启动服务...
start "" "http://127.0.0.1:5200/"
set PORT=5200
cd /d "%~dp0server"
call npx tsx src/index.ts
echo.
echo [退出] 服务已停止
pause
