@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>nul
if errorlevel 1 (
  echo Install Node.js 24 LTS, then open this launcher again.
  pause
  exit /b 1
)
if not exist "node_modules\next\package.json" (
  call npm.cmd ci
  if errorlevel 1 (
    echo Package installation failed. See the npm output above.
    pause
    exit /b 1
  )
)
echo Open the Local URL printed below in your browser.
call npm.cmd run local
if errorlevel 1 pause

