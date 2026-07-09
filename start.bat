@echo off
chcp 65001 >nul
title Grok Code WebUI
cd /d "%~dp0"

echo [Grok WebUI] starting...
where node >nul 2>&1
if errorlevel 1 (
  echo ERROR: Node.js not found. Install from https://nodejs.org
  pause
  exit /b 1
)

if not exist "web\dist\index.html" (
  echo [Grok WebUI] building frontend...
  call npm run build -w web
  if errorlevel 1 (
    echo BUILD FAILED
    pause
    exit /b 1
  )
)

echo [Grok WebUI] http://127.0.0.1:5200/
start "" "http://127.0.0.1:5200/"
call npm run dev -w server
echo.
echo Server exited. Press any key to close.
pause >nul
